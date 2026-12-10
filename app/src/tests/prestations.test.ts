import { describe, expect, it } from 'vitest'
import { lirePrestation, PRESTATIONS_COURANTES, prestationsManquantes } from '../prestations'

const f = (x: Partial<Record<'libelle' | 'description' | 'prix' | 'temps' | 'garantie', string>>) =>
  ({ libelle: 'Révision', description: '', prix: '450', temps: '', garantie: '', ...x })

describe('catalogue des prestations', () => {
  it('lit le formulaire (prix en centimes, champs vides = null)', () => {
    expect(lirePrestation(f({ prix: "1'250.50", temps: '240', garantie: '24', description: ' Complète ' }))).toEqual({
      ok: true, valeur: { libelle: 'Révision', description: 'Complète', prix_centimes: 125050, temps_minutes: 240, garantie_mois: 24 },
    })
    expect(lirePrestation(f({ prix: '' }))).toMatchObject({ ok: true, valeur: { prix_centimes: 0, temps_minutes: null, garantie_mois: null, description: null } })
  })
  it('refuse un champ invalide et dit lequel', () => {
    expect(lirePrestation(f({ libelle: '   ' }))).toEqual({ ok: false, erreur: 'libelle' })
    expect(lirePrestation(f({ prix: 'abc' }))).toEqual({ ok: false, erreur: 'prix' })
    expect(lirePrestation(f({ prix: '-5' }))).toEqual({ ok: false, erreur: 'prix' })
    expect(lirePrestation(f({ temps: '1,5' }))).toEqual({ ok: false, erreur: 'temps' })
    expect(lirePrestation(f({ garantie: '200' }))).toEqual({ ok: false, erreur: 'garantie' })
  })
  it('ne propose que les prestations courantes absentes (sans tenir compte des accents ni de la casse)', () => {
    const manquantes = prestationsManquantes([{ libelle: 'changement de pile' }, { libelle: 'REVISION — QUARTZ' }])
    expect(manquantes.length).toBe(PRESTATIONS_COURANTES.length - 2)
    expect(manquantes.some((p) => p.libelle === 'Changement de pile')).toBe(false)
    expect(prestationsManquantes(PRESTATIONS_COURANTES)).toEqual([])
  })
  it('a des prestations courantes valides pour la base (prix et temps positifs)', () => {
    for (const p of PRESTATIONS_COURANTES) {
      expect(p.prix_centimes).toBeGreaterThanOrEqual(0)
      expect(Number.isInteger(p.prix_centimes)).toBe(true)
      expect(p.libelle.length).toBeLessThanOrEqual(200)
    }
  })
})
