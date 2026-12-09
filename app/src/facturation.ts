// =====================================================================
// Devis, factures, avoirs, paiements : calculs (fonctions pures, testées
// dans tests/facturation.test.ts). Les arrondis sont EXACTEMENT ceux de la
// base (migration 0006) : chaque ligne HT est arrondie, puis sa TVA.
// La base recalcule et fige les totaux à l'envoi du devis et à l'émission
// de la facture : l'app ne fait qu'afficher la même chose à l'avance.
// =====================================================================

export type TypeLigne = 'prestation' | 'piece' | 'libre' | 'remise'

export interface Ligne {
  type: TypeLigne
  libelle: string
  quantite: number
  prix_unitaire_centimes: number // HT ; négatif pour une remise
  taux_tva: number               // ex. 8.1
  prestation_id?: string | null
  piece_id?: string | null
}

/** Ligne en cours d'édition dans l'écran (cle : repère pour l'affichage). */
export type LigneEdition = Ligne & { id?: string; cle: number }

export interface Totaux { ht: number; tva: number; ttc: number }

/** Arrondi comme PostgreSQL round(numeric) : la moitié s'éloigne de zéro. */
export function arrondir(x: number): number {
  // petite marge contre les erreurs binaires (2.675 * 100 = 267.49999…)
  const r = Math.round(Math.abs(x) + 1e-9)
  return x < 0 ? -r : r
}

export function htLigne(l: Pick<Ligne, 'quantite' | 'prix_unitaire_centimes'>): number {
  return arrondir(l.quantite * l.prix_unitaire_centimes)
}

export function tvaLigne(l: Pick<Ligne, 'quantite' | 'prix_unitaire_centimes' | 'taux_tva'>): number {
  return arrondir((htLigne(l) * l.taux_tva) / 100)
}

export function totaux(lignes: readonly Pick<Ligne, 'quantite' | 'prix_unitaire_centimes' | 'taux_tva'>[]): Totaux {
  let ht = 0
  let tva = 0
  for (const l of lignes) {
    ht += htLigne(l)
    tva += tvaLigne(l)
  }
  return { ht, tva, ttc: ht + tva }
}

/** Détail de la TVA par taux (obligatoire sur la facture s'il y a plusieurs taux). */
export function tvaParTaux(lignes: readonly Pick<Ligne, 'quantite' | 'prix_unitaire_centimes' | 'taux_tva'>[]) {
  const parTaux = new Map<number, { base: number; tva: number }>()
  for (const l of lignes) {
    const t = parTaux.get(l.taux_tva) ?? { base: 0, tva: 0 }
    t.base += htLigne(l)
    t.tva += tvaLigne(l)
    parTaux.set(l.taux_tva, t)
  }
  return [...parTaux.entries()].sort((a, b) => a[0] - b[0]).map(([taux, v]) => ({ taux, ...v }))
}

/**
 * Montant à payer : en francs suisses, arrondi aux 5 centimes (les pièces
 * de 1 et 2 centimes n'existent plus) ; en euros, au centime.
 */
export function montantAPayer(ttc: number, devise: string): number {
  return devise === 'CHF' ? arrondir(ttc / 5) * 5 : ttc
}

/** Ligne de remise : pourcentage du sous-total des lignes non remisées. */
export function ligneRemisePourcent(lignes: readonly Ligne[], pourcent: number, tauxTva: number, libelle: string): Ligne {
  const base = lignes.filter((l) => l.type !== 'remise').reduce((s, l) => s + htLigne(l), 0)
  return { type: 'remise', libelle, quantite: 1, prix_unitaire_centimes: -arrondir((base * pourcent) / 100), taux_tva: tauxTva }
}

// ---------------------------------------------------------------------
// Devis
// ---------------------------------------------------------------------
export type StatutDevis = 'brouillon' | 'envoye' | 'accepte' | 'refuse' | 'expire'

/** Un devis envoyé dont la date de validité est passée est « expiré » (affichage). */
export function statutDevisAffiche(statut: string, valideJusquAu: string | null, aujourdhui: string): StatutDevis {
  if (statut === 'envoye' && valideJusquAu && valideJusquAu.slice(0, 10) < aujourdhui) return 'expire'
  return statut as StatutDevis
}

export function ajouterJours(dateIso: string, jours: number): string {
  const d = new Date(`${dateIso.slice(0, 10)}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + jours)
  return d.toISOString().slice(0, 10)
}

// ---------------------------------------------------------------------
// Paiements
// ---------------------------------------------------------------------
export type EtatPaiement = 'non_payee' | 'partielle' | 'payee' | 'trop_percu'

export function etatPaiement(aPayer: number, paye: number): EtatPaiement {
  if (paye <= 0) return 'non_payee'
  if (paye < aPayer) return 'partielle'
  if (paye === aPayer) return 'payee'
  return 'trop_percu'
}

/** Reste à payer après paiements, acomptes et avoirs émis (jamais négatif). */
export function resteAPayer(aPayer: number, paye: number, avoirs = 0): number {
  return Math.max(0, aPayer - paye - avoirs)
}

// ---------------------------------------------------------------------
// Facture « travaux réels » : pièces posées + main-d'œuvre au taux horaire
// ---------------------------------------------------------------------
export interface PieceUtilisee { piece_id: string; designation: string; quantite: number; prix_vente_centimes: number | null }

export function lignesTravauxReels(
  pieces: readonly PieceUtilisee[], minutes: number, tauxHoraireCentimes: number | null, tauxTva: number, libelleMainOeuvre: string,
): Ligne[] {
  const lignes: Ligne[] = []
  if (minutes > 0 && tauxHoraireCentimes) {
    lignes.push({ type: 'libre', libelle: libelleMainOeuvre, quantite: Math.round((minutes / 60) * 100) / 100,
      prix_unitaire_centimes: tauxHoraireCentimes, taux_tva: tauxTva })
  }
  for (const p of pieces) {
    if (p.quantite > 0) lignes.push({ type: 'piece', piece_id: p.piece_id, libelle: p.designation, quantite: p.quantite,
      prix_unitaire_centimes: p.prix_vente_centimes ?? 0, taux_tva: tauxTva })
  }
  return lignes
}

// ---------------------------------------------------------------------
// IBAN et QR de paiement
// ---------------------------------------------------------------------
export function normaliserIban(iban: string): string {
  return iban.replace(/\s+/g, '').toUpperCase()
}

/** Contrôle ISO 13616 (modulo 97). */
export function ibanValide(iban: string): boolean {
  const i = normaliserIban(iban)
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(i)) return false
  const chiffres = (i.slice(4) + i.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55))
  let reste = 0
  for (const c of chiffres) reste = (reste * 10 + Number(c)) % 97
  return reste === 1
}

export function formaterIban(iban: string): string {
  return normaliserIban(iban).replace(/(.{4})/g, '$1 ').trim()
}

/** QR-IBAN suisse (IID 30000-31999) : exige une référence QR, qu'on ne gère pas encore. */
export function estQrIban(iban: string): boolean {
  const i = normaliserIban(iban)
  if (!/^(CH|LI)/.test(i)) return false
  const iid = Number(i.slice(4, 9))
  return iid >= 30000 && iid <= 31999
}

export type BlocPaiement = 'qr_facture' | 'epc' | 'aucun'

/** Quel QR imprimer selon le pays de l'atelier et la devise. */
export function choisirBlocPaiement(pays: string, devise: string, iban: string | null): BlocPaiement {
  if (!iban || !ibanValide(iban)) return 'aucun'
  if ((pays === 'CH' || pays === 'LI') && (devise === 'CHF' || devise === 'EUR') && !estQrIban(iban)) return 'qr_facture'
  if (devise === 'EUR' && !/^(CH|LI)/.test(normaliserIban(iban))) return 'epc'
  return 'aucun'
}

/**
 * Contenu du QR de virement SEPA (« EPC QR », norme EPC069-12, version 002) :
 * lu par les applis bancaires de la zone euro.
 */
export function contenuEpc(p: { beneficiaire: string; iban: string; bic?: string; montantCentimes: number; communication: string }): string {
  return [
    'BCD', '002', '1', 'SCT', p.bic ?? '', p.beneficiaire.slice(0, 70), normaliserIban(p.iban),
    `EUR${(p.montantCentimes / 100).toFixed(2)}`, '', '', p.communication.slice(0, 140),
  ].join('\n')
}

// ---------------------------------------------------------------------
// Export comptable (CSV pour Excel : point-virgule, BOM UTF-8)
// ---------------------------------------------------------------------
export function csv(entetes: string[], lignes: (string | number | null | undefined)[][]): string {
  const cellule = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v)
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + [entetes, ...lignes].map((l) => l.map(cellule).join(';')).join('\r\n') + '\r\n'
}

/** Centimes -> « 1234.50 » (format comptable, sans séparateur de milliers). */
export function montantCsv(centimes: number | null | undefined): string {
  return centimes === null || centimes === undefined ? '' : (centimes / 100).toFixed(2)
}
