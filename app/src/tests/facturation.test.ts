import { describe, expect, it } from 'vitest'
import {
  ajouterJours, arrondir, choisirBlocPaiement, contenuEpc, csv, estQrIban, etatPaiement, ibanValide, ligneRemisePourcent,
  lignesTravauxReels, montantAPayer, resteAPayer, statutDevisAffiche, totaux, tvaParTaux, type Ligne,
} from '../facturation'

const L = (q: number, pu: number, tva = 8.1, type: Ligne['type'] = 'libre'): Ligne => ({ type, libelle: 'x', quantite: q, prix_unitaire_centimes: pu, taux_tva: tva })

describe('arrondis identiques à PostgreSQL', () => {
  it('la moitié s’éloigne de zéro, aussi pour les remises', () => {
    expect(arrondir(2.5)).toBe(3)
    expect(arrondir(-2.5)).toBe(-3)
    expect(arrondir(267.49999999999997)).toBe(268) // 2.675 * 100
  })
  it('TVA arrondie ligne par ligne, puis additionnée', () => {
    // 3 lignes à 0.15 CHF : TVA 1.215 ct -> 1 ct chacune = 3 ct (et non 4)
    expect(totaux([L(1, 15), L(1, 15), L(1, 15)])).toEqual({ ht: 45, tva: 3, ttc: 48 })
  })
  it('quantité décimale (1.5 h de main-d’œuvre)', () => {
    expect(totaux([L(1.5, 12000)])).toEqual({ ht: 18000, tva: 1458, ttc: 19458 })
  })
  it('remise en pourcentage sur les lignes non remisées', () => {
    const lignes = [L(1, 25000), L(2, 1500, 8.1, 'piece')]
    const remise = ligneRemisePourcent(lignes, 10, 8.1, 'Remise 10 %')
    expect(remise.prix_unitaire_centimes).toBe(-2800)
    expect(totaux([...lignes, remise]).ht).toBe(25200)
  })
  it('TVA détaillée par taux', () => {
    expect(tvaParTaux([L(1, 10000, 8.1), L(1, 10000, 2.6), L(1, 5000, 8.1)])).toEqual([
      { taux: 2.6, base: 10000, tva: 260 }, { taux: 8.1, base: 15000, tva: 1215 },
    ])
  })
})

describe('montant à payer', () => {
  it('CHF arrondi aux 5 centimes, EUR au centime', () => {
    expect(montantAPayer(19458, 'CHF')).toBe(19460)
    expect(montantAPayer(19452, 'CHF')).toBe(19450)
    expect(montantAPayer(19457, 'CHF')).toBe(19455)
    expect(montantAPayer(19458, 'EUR')).toBe(19458)
  })
  it('états de paiement et reste', () => {
    expect(etatPaiement(10000, 0)).toBe('non_payee')
    expect(etatPaiement(10000, 4000)).toBe('partielle')
    expect(etatPaiement(10000, 10000)).toBe('payee')
    expect(etatPaiement(10000, 12000)).toBe('trop_percu')
    expect(resteAPayer(10000, 3000, 2000)).toBe(5000)
    expect(resteAPayer(10000, 12000)).toBe(0)
  })
})

describe('devis', () => {
  it('envoyé et date de validité passée = expiré', () => {
    expect(statutDevisAffiche('envoye', '2026-12-01', '2026-12-09')).toBe('expire')
    expect(statutDevisAffiche('envoye', '2026-12-09', '2026-12-09')).toBe('envoye')
    expect(statutDevisAffiche('accepte', '2026-12-01', '2026-12-09')).toBe('accepte')
    expect(ajouterJours('2026-12-09', 30)).toBe('2027-01-08')
  })
})

describe('travaux réels', () => {
  it('main-d’œuvre au taux horaire + pièces posées au prix de vente', () => {
    const l = lignesTravauxReels([{ piece_id: 'p', designation: 'Couronne', quantite: 1, prix_vente_centimes: 4500 }], 90, 12000, 8.1, 'Main-d’œuvre')
    expect(l.map((x) => [x.type, x.quantite, x.prix_unitaire_centimes])).toEqual([['libre', 1.5, 12000], ['piece', 1, 4500]])
    expect(lignesTravauxReels([], 90, null, 8.1, 'MO')).toEqual([])
  })
})

describe('IBAN et QR de paiement', () => {
  it('contrôle modulo 97', () => {
    expect(ibanValide('CH58 0079 1123 0008 8901 2')).toBe(true)
    expect(ibanValide('CH58 0079 1123 0008 8901 3')).toBe(false)
    expect(ibanValide('FR7630006000011234567890189')).toBe(true)
  })
  it('QR-facture en Suisse, EPC en zone euro, rien sinon', () => {
    expect(choisirBlocPaiement('CH', 'CHF', 'CH5800791123000889012')).toBe('qr_facture')
    expect(choisirBlocPaiement('FR', 'EUR', 'FR7630006000011234567890189')).toBe('epc')
    expect(choisirBlocPaiement('FR', 'EUR', null)).toBe('aucun')
    expect(estQrIban('CH4431999123000889012')).toBe(true)
    expect(choisirBlocPaiement('CH', 'CHF', 'CH4431999123000889012')).toBe('aucun')
  })
  it('contenu EPC', () => {
    expect(contenuEpc({ beneficiaire: 'Atelier', iban: 'FR76 3000 6000 0112 3456 7890 189', montantCentimes: 12345, communication: 'Facture F-1' }))
      .toBe('BCD\n002\n1\nSCT\n\nAtelier\nFR7630006000011234567890189\nEUR123.45\n\n\nFacture F-1')
  })
})

describe('export CSV', () => {
  it('point-virgule, guillemets si besoin, BOM pour Excel', () => {
    expect(csv(['a', 'b'], [['x;y', 'dit "oui"'], [1, null]])).toBe('﻿a;b\r\n"x;y";"dit ""oui"""\r\n1;\r\n')
  })
})
