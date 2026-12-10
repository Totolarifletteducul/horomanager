import { describe, expect, it } from 'vitest'
import {
  construireGrille, grilleVide, importerCsv, lireValeur, PROFILS_DEFAUT, profilsAtelier, synthese, valeurValide, verdictCase, verdicts,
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
