import { describe, expect, it } from 'vitest'
import {
  aCommander, calculerStock, correctionInventaire, correspondCalibre, proposerCommandes, quantiteProposee, statutReception, valeurStock, type PieceStock,
} from '../stock'

describe('stock calculé depuis le journal', () => {
  it('physique, réservé, disponible (comme la vue stock_pieces)', () => {
    expect(calculerStock([
      { type: 'entree', quantite: 10 }, { type: 'sortie', quantite: 2 }, { type: 'correction', quantite: -1 },
      { type: 'reservation', quantite: 3 }, { type: 'liberation', quantite: 1 },
    ])).toEqual({ physique: 7, reserve: 2, disponible: 5 })
  })
  it('à commander et quantité proposée', () => {
    expect(aCommander(5, 5)).toBe(true)
    expect(aCommander(6, 5)).toBe(false)
    expect(aCommander(3, 5, 10)).toBe(false) // déjà en commande
    expect(aCommander(0, 0)).toBe(false)
    expect(aCommander(-1, 0)).toBe(true)     // réservé pour une réparation mais absent
    expect(quantiteProposee(2, 5)).toBe(8)
    expect(quantiteProposee(-1, 0)).toBe(1)
  })
})

describe('recherche par calibre', () => {
  it('insensible aux espaces, tirets et majuscules', () => {
    expect(correspondCalibre('ETA 2824-2, Sellita SW200-1', '2824')).toBe(true)
    expect(correspondCalibre('ETA 2824-2, Sellita SW200-1', 'sw 200')).toBe(true)
    expect(correspondCalibre('ETA 2824-2', '2892')).toBe(false)
    expect(correspondCalibre(null, '2824')).toBe(false)
  })
})

describe('proposition de commande', () => {
  const p = (id: string, f: string | null, dispo: number, seuil: number, enCommande = 0): PieceStock =>
    ({ id, designation: id, reference: null, seuil_alerte: seuil, disponible: dispo, en_commande: enCommande, fournisseur_id: f, prix_achat_centimes: 100 })
  it('groupée par fournisseur, fournisseur inconnu en dernier', () => {
    const r = proposerCommandes([p('a', null, 0, 2), p('b', 'F1', 1, 3), p('c', 'F1', 10, 3), p('d', 'F2', 0, 1, 5)])
    expect(r.map((g) => [g.fournisseur_id, g.lignes.map((l) => [l.piece.id, l.quantite])])).toEqual([
      ['F1', [['b', 5]]], [null, [['a', 4]]],
    ])
  })
})

describe('inventaire et valeur', () => {
  it('correction = compté - physique', () => {
    expect(correctionInventaire(8, 10)).toBe(-2)
    expect(correctionInventaire(10, 10)).toBe(0)
  })
  it('valeur au prix d’achat, sans les stocks négatifs', () => {
    expect(valeurStock([{ physique: 3, prix_achat_centimes: 850 }, { physique: -1, prix_achat_centimes: 1000 }, { physique: 2, prix_achat_centimes: null }])).toBe(2550)
  })
  it('statut de réception', () => {
    expect(statutReception([{ quantite_commandee: 2, quantite_recue: 0 }])).toBe('aucune')
    expect(statutReception([{ quantite_commandee: 2, quantite_recue: 1 }])).toBe('partielle')
    expect(statutReception([{ quantite_commandee: 2, quantite_recue: 2 }])).toBe('complete')
  })
})
