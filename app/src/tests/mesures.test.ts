import { describe, expect, it } from 'vitest'
import {
  construireGrille, ecart24h, grilleVide, importerCsv, infosClientDefaut, lireHeures, lireValeur, PROFILS_DEFAUT, profilsAtelier,
  synthese, toleranceHeure, valeurValide, verdictCase, verdictReserve, verdicts,
} from '../mesures'

function grille(valeurs: Record<string, [number | null, number | null, number | null]>) {
  const g = grilleVide()
  for (const [p, [m, a, r]] of Object.entries(valeurs)) g[p as keyof typeof g] = { position: p as never, marche: m, amplitude: a, repere: r }
  return g
}

describe('synthèse des mesures', () => {
  const g = grille({ CH: [4, 290, 0.2], CB: [6, 286, 0.3], PH: [-2, 250, 0.4], PB: [8, 246, 0.2], PG: [1, 248, 0.3], PD: [3, 252, 0.5] })
  it('moyenne, écart, amplitudes, chute', () => {
    expect(synthese(g)).toEqual({ marcheMoyenne: 3.3, ecartMax: 10, amplitudePlat: 288, amplitudePendu: 249, chuteAmplitude: 39, repereMax: 0.5, nbPositions: 6 })
  })
  it('positions manquantes ignorées', () => {
    const s = synthese(grille({ CH: [5, 280, null] }))
    expect([s.marcheMoyenne, s.ecartMax, s.chuteAmplitude, s.nbPositions]).toEqual([5, null, null, 1])
  })
  it('tolérances : vert / rouge', () => {
    const v = verdicts(synthese(g), PROFILS_DEFAUT.standard)
    expect(v).toEqual({ marcheMoyenne: 'ok', ecartMax: 'ok', amplitudePlat: 'ok', amplitudePendu: 'ok', chuteAmplitude: 'ok', repereMax: 'ok' })
    // même montre avec PB à +12 : écart 14 s/j, trop pour un chronomètre (10), assez pour l'atelier (20)
    const g2 = { ...g, PB: { ...g.PB, marche: 12 } }
    expect(verdicts(synthese(g2), PROFILS_DEFAUT.chronometre).ecartMax).toBe('hors')
    expect(verdicts(synthese(g2), PROFILS_DEFAUT.standard).ecartMax).toBe('ok')
    expect(verdictCase('marche', 30, 'CH', PROFILS_DEFAUT.standard)).toBe('hors')
    expect(verdictCase('amplitude', 230, 'PH', PROFILS_DEFAUT.standard)).toBe('ok')
    expect(verdictCase('amplitude', 230, 'CH', PROFILS_DEFAUT.standard)).toBe('hors')
    expect(verdictCase('repere', null, 'CH', PROFILS_DEFAUT.standard)).toBeNull()
  })
  it('profils de l’atelier : réglages par-dessus les défauts', () => {
    const p = profilsAtelier('{"standard": {"moyenne_max": 10}, "maison": {"ecart_max": 12}}')
    expect(p.standard.moyenne_max).toBe(10)
    expect(p.standard.moyenne_min).toBe(-5)
    expect(p.maison.ecart_max).toBe(12)
    expect(p.chronometre).toEqual(PROFILS_DEFAUT.chronometre)
    expect(profilsAtelier('pas du json').standard).toEqual(PROFILS_DEFAUT.standard)
  })
})

describe('saisie', () => {
  it('lecture des cases', () => {
    expect(lireValeur('+5')).toBe(5)
    expect(lireValeur('-3,5')).toBe(-3.5)
    expect(lireValeur(' ')).toBeNull()
    expect(Number.isNaN(lireValeur('abc') as number)).toBe(true)
    expect(valeurValide('amplitude', 450)).toBe(false)
    expect(valeurValide('amplitude', 280.5)).toBe(false)
    expect(valeurValide('repere', -1)).toBe(false)
    expect(valeurValide('marche', -12.5)).toBe(true)
  })
  it('la mesure la plus récente gagne', () => {
    const g = construireGrille([
      { position: 'CH', marche_s_j: 10, amplitude_deg: 280, defaut_repere_ms: null, mesure_le: '2026-12-10T08:00:00Z' },
      { position: 'CH', marche_s_j: 4, amplitude_deg: 290, defaut_repere_ms: null, mesure_le: '2026-12-10T09:00:00Z' },
    ])
    expect(g.CH.marche).toBe(4)
  })
})

describe('import CSV', () => {
  it('en-têtes français, point-virgule, virgule décimale', () => {
    const r = importerCsv('﻿Position;Marche (s/j);Amplitude (°);Repère (ms)\nCH;+4,0;290;0,2\nPH;-2;250;0,4\nMoyenne;3;270;0,3\n')
    expect(r.mesures).toEqual([
      { position: 'CH', marche: 4, amplitude: 290, repere: 0.2 },
      { position: 'PH', marche: -2, amplitude: 250, repere: 0.4 },
    ])
    expect(r.ignorees).toBe(1)
  })
  it('en-têtes anglais, noms de positions anglais, tabulation', () => {
    const r = importerCsv('Pos\tRate\tAmplitude\tBeat error\nDU\t5\t285\t0.1\nCrown left\t-1\t240\t0.3\n')
    expect(r.mesures.map((m) => [m.position, m.marche])).toEqual([['CH', 5], ['PG', -1]])
  })
  it('fichier non reconnu', () => {
    expect(importerCsv('a;b\n1;2').erreur).toBe('entetes')
    expect(importerCsv('').erreur).toBe('vide')
  })
})

describe('contrôle 0 h / 24 h', () => {
  const std = PROFILS_DEFAUT.standard
  it('assouplit les amplitudes minimales à 24 h, garde le reste', () => {
    const t24 = toleranceHeure(std, 24)
    expect(t24.amplitude_min_plat).toBe(std.amplitude24_min_plat)
    expect(t24.amplitude_min_pendu).toBe(std.amplitude24_min_pendu)
    expect(t24.moyenne_max).toBe(std.moyenne_max)
    expect(toleranceHeure(std, 0)).toEqual(std)
  })
  it('calcule la variation de marche et la baisse d\'amplitude entre 0 h et 24 h', () => {
    const g0 = grille({ CH: [4, 300, null], CB: [6, 296, null], PH: [2, 270, null], PB: [0, 266, null] })
    const g24 = grille({ CH: [9, 260, null], CB: [11, 250, null], PH: [7, 230, null], PB: [5, 222, null] })
    const e = ecart24h(g0, g24, std)
    expect(e.variationMarche).toBe(5)
    expect(e.baisseAmplitudePlat).toBeGreaterThan(0)
    expect(e.baisseAmplitudePendu).toBeGreaterThan(0)
    expect(e.verdict).toBe(std.variation_24h_max >= 5 ? 'ok' : 'hors')
    expect(ecart24h(g0, grille({ CH: [30, 250, null] }), std).verdict).toBe('hors')
  })
  it('ne juge pas sans mesure à 24 h', () => {
    expect(ecart24h(grille({ CH: [4, 300, null] }), grilleVide(), std)).toMatchObject({ variationMarche: null, verdict: null })
  })
  it('garde les nouvelles valeurs par défaut pour un atelier qui avait déjà réglé ses tolérances', () => {
    const p = profilsAtelier('{"standard":{"moyenne_max":8}}')
    expect(p.standard.moyenne_max).toBe(8)
    expect(p.standard.variation_24h_max).toBe(PROFILS_DEFAUT.standard.variation_24h_max)
    expect(p.standard.reserve_min_pct).toBe(90)
  })
})

describe('réserve de marche', () => {
  it('compare la mesurée à l\'annoncée avec le seuil de 90 %', () => {
    expect(verdictReserve(40, 42, 90)).toEqual({ pourcentage: 95, verdict: 'ok' })
    expect(verdictReserve(36, 42, 90)).toEqual({ pourcentage: 86, verdict: 'hors' })
  })
  it('ne juge pas sans annoncée ou sans mesure', () => {
    expect(verdictReserve(40, null, 90)).toEqual({ pourcentage: null, verdict: null })
    expect(verdictReserve(null, 42, 90)).toEqual({ pourcentage: null, verdict: null })
  })
  it('lit une durée en heures', () => {
    expect(lireHeures('42')).toBe(42)
    expect(lireHeures(' 41,5 ')).toBe(41.5)
    expect(lireHeures('')).toBeNull()
    expect(Number.isNaN(lireHeures('abc'))).toBe(true)
    expect(Number.isNaN(lireHeures('-3'))).toBe(true)
    expect(Number.isNaN(lireHeures('5000'))).toBe(true)
  })
})

describe('infos données au client', () => {
  it('ne montre rien par défaut', () => {
    expect(infosClientDefaut(null)).toEqual({ mesures: false, etancheite: false, reserve: false })
    expect(infosClientDefaut('pas du json')).toEqual({ mesures: false, etancheite: false, reserve: false })
  })
  it('suit le réglage de l\'atelier', () => {
    expect(infosClientDefaut('{"mesures":true,"reserve":true}')).toEqual({ mesures: true, etancheite: false, reserve: true })
  })
})
