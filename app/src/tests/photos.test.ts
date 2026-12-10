import { describe, expect, it } from 'vitest'
import { cleStockage, dimensionsReduites, peutSupprimer, typeParDefaut } from '../photos'

describe('photos', () => {
  it('réduction à 2000 px sur le plus grand côté, jamais agrandie', () => {
    expect(dimensionsReduites(4032, 3024)).toEqual({ largeur: 2000, hauteur: 1500 })
    expect(dimensionsReduites(3000, 4000)).toEqual({ largeur: 1500, hauteur: 2000 })
    expect(dimensionsReduites(1200, 800)).toEqual({ largeur: 1200, hauteur: 800 })
  })
  it('clé de stockage atelier/réparation/photo.jpg', () => {
    expect(cleStockage('a', 'r', 'p')).toBe('a/r/p.jpg')
  })
  it('le comptoir ne retire pas une photo de réception', () => {
    expect(peutSupprimer('comptoir', 'reception')).toBe(false)
    expect(peutSupprimer('comptoir', 'diagnostic')).toBe(true)
    expect(peutSupprimer('horloger', 'reception')).toBe(true)
    expect(peutSupprimer(undefined, 'autre')).toBe(false)
  })
  it('type proposé selon le statut', () => {
    expect(typeParDefaut('recue')).toBe('reception')
    expect(typeParDefaut('en_reparation')).toBe('diagnostic')
    expect(typeParDefaut('prete')).toBe('apres')
  })
})
