import { describe, expect, it } from 'vitest'
import {
  ajouterJoursOuvres, alertes, blocageStatut, construireControle, delaiJours, etatPoint, formaterDuree,
  jetonDepuisScan, lireEtat, minutesEntre, POINTS_CONTROLE, proposerDatePromise,
} from '../reparations'

describe('contrôle qualité', () => {
  const tousOk = { marche: true, amplitude: true, reserve_marche: true, etancheite: true, proprete: true, fonctions: true } as const
  it('a 6 points, dont la réserve de marche', () => {
    expect(POINTS_CONTROLE).toEqual(['marche', 'amplitude', 'reserve_marche', 'etancheite', 'proprete', 'fonctions'])
  })
  it('valide seulement si chaque point est OK ou non applicable', () => {
    expect(construireControle({ marche: true, amplitude: true, etancheite: true, proprete: true, fonctions: true }).valide).toBe(false)
    expect(construireControle(tousOk).valide).toBe(true)
    expect(construireControle({ ...tousOk, etancheite: 'na', reserve_marche: 'na' }).valide).toBe(true)
    expect(construireControle({ ...tousOk, fonctions: false }).valide).toBe(false)
  })
  it('garde la raison des points non applicables, et seulement d\'eux', () => {
    const c = construireControle({ ...tousOk, etancheite: 'na' }, '', { etancheite: '  vintage non étanche ', marche: 'ignorée' })
    expect(c.etancheite).toBe('na')
    expect(c.raisons).toEqual({ etancheite: 'vintage non étanche' })
    expect(construireControle(tousOk, '', { marche: 'x' }).raisons).toBeUndefined()
  })
  it('lit l\'état d\'un point, y compris dans un ancien contrôle à 5 points', () => {
    const c = construireControle({ ...tousOk, etancheite: 'na' })
    expect(etatPoint(c, 'marche')).toBe('ok')
    expect(etatPoint(c, 'etancheite')).toBe('na')
    expect(etatPoint({ marche: true, valide: true }, 'reserve_marche')).toBeNull()
  })
  it('bloque « prête » et « rendue » sans contrôle valide', () => {
    expect(blocageStatut('prete', null)).toBe('controle_requis')
    expect(blocageStatut('rendue', '{"valide":false}')).toBe('controle_requis')
    expect(blocageStatut('prete', '{"valide":true}')).toBeNull()
    expect(blocageStatut('en_reparation', null)).toBeNull()
  })
})

describe('date promise', () => {
  it('saute les week-ends', () => {
    const vendredi = new Date(2026, 11, 11)   // 11.12.2026, vendredi
    expect(ajouterJoursOuvres(vendredi, 1).getDate()).toBe(14)   // lundi
  })
  it('délai selon le temps de la prestation', () => {
    expect(delaiJours(10)).toBe(1)      // pile
    expect(delaiJours(45)).toBe(5)      // verre
    expect(delaiJours(240)).toBe(15)    // révision
    expect(delaiJours(null)).toBe(10)
  })
  it('propose une date au format AAAA-MM-JJ', () => {
    expect(proposerDatePromise(new Date(2026, 11, 9), 10)).toBe('2026-12-10')
  })
})

describe('alertes', () => {
  const maintenant = new Date(2026, 11, 20, 10)
  it('date promise dépassée', () => {
    expect(alertes({ statut: 'en_reparation', date_promise: '2026-12-18', depuis: '2026-12-19' }, maintenant)).toEqual(['en_retard'])
  })
  it('bloquée dans le même statut plus de N jours', () => {
    expect(alertes({ statut: 'attente_pieces', date_promise: null, depuis: '2026-12-01' }, maintenant, 7)).toEqual(['bloquee'])
    expect(alertes({ statut: 'attente_pieces', date_promise: null, depuis: '2026-12-15' }, maintenant, 7)).toEqual([])
  })
  it('devis sans réponse depuis 7 jours', () => {
    expect(alertes({ statut: 'devis_envoye', date_promise: null, depuis: '2026-12-13', devis_envoye_le: '2026-12-13' }, maintenant))
      .toContain('devis_sans_reponse')
  })
  it('montre prête non retirée', () => {
    expect(alertes({ statut: 'prete', date_promise: '2026-12-01', depuis: '2026-12-05' }, maintenant)).toEqual(['non_retiree'])
  })
  it('aucune alerte sur une réparation rendue', () => {
    expect(alertes({ statut: 'rendue', date_promise: '2026-01-01', depuis: '2026-01-01' }, maintenant)).toEqual([])
  })
})

describe('divers', () => {
  it('lit l’état de réception, même incomplet ou abîmé', () => {
    expect(lireEtat('{"ecrin":true}').ecrin).toBe(true)
    expect(lireEtat('{"ecrin":true}').fonctionne).toBe(true)
    expect(lireEtat('pas du json').maillons).toBe(0)
  })
  it('formate les durées', () => {
    expect(formaterDuree(45)).toBe('45 min')
    expect(formaterDuree(135)).toBe('2 h 15')
    expect(minutesEntre('2026-12-09T10:00:00Z', '2026-12-09T10:42:20Z')).toBe(42)
  })
  it('lit le jeton d’un QR code scanné (URL ou jeton seul)', () => {
    const j = '3f2a8c1e-1111-4222-8333-444455556666'
    expect(jetonDepuisScan(`https://suivi.exemple.ch/suivi/${j}`)).toBe(j)
    expect(jetonDepuisScan(j.toUpperCase())).toBe(j)
    expect(jetonDepuisScan('R-2026-0042')).toBeNull()
  })
})
