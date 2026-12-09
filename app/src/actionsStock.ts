// =====================================================================
// Stock, fournisseurs, commandes : écritures locales (synchronisées ensuite).
// Le stock ne bouge QUE par des mouvements ajoutés au journal ; la réception
// d'une commande est faite par la base (migration 0016) quand on note la
// quantité reçue : entrée en stock, réservation, réparation débloquée.
// =====================================================================
import { db } from './powersync/db'
import { session } from './session'

const maintenant = () => new Date().toISOString()
const atelier = () => session.value?.atelier.id ?? null
const membre = () => session.value?.utilisateur.membre_id ?? null
const uuid = async () => (await db.get<{ id: string }>('SELECT uuid() AS id')).id

/** Correction manuelle du stock physique (+ ou -) avec une raison. */
export async function corrigerStock(pieceId: string, delta: number, note: string): Promise<void> {
  if (!delta) return
  await db.execute(`INSERT INTO mouvements_stock (id, atelier_id, piece_id, type, quantite, membre_id, note, created_at)
    VALUES (uuid(), ?, ?, 'correction', ?, ?, ?, ?)`, [atelier(), pieceId, delta, membre(), note || null, maintenant()])
}

/** Entrée en stock hors commande (achat au comptoir d'un fournisseur, retour…). */
export async function entreeStock(pieceId: string, quantite: number, note: string): Promise<void> {
  if (quantite <= 0) return
  await db.execute(`INSERT INTO mouvements_stock (id, atelier_id, piece_id, type, quantite, membre_id, note, created_at)
    VALUES (uuid(), ?, ?, 'entree', ?, ?, ?, ?)`, [atelier(), pieceId, quantite, membre(), note || null, maintenant()])
}

/** Inventaire : une correction par pièce dont le compte diffère du stock physique. */
export async function validerInventaire(corrections: readonly { pieceId: string; delta: number }[], note: string): Promise<number> {
  const utiles = corrections.filter((c) => c.delta !== 0)
  await db.writeTransaction(async (tx) => {
    const h = maintenant()
    for (const c of utiles) {
      await tx.execute(`INSERT INTO mouvements_stock (id, atelier_id, piece_id, type, quantite, membre_id, note, created_at)
        VALUES (uuid(), ?, ?, 'correction', ?, ?, ?, ?)`, [atelier(), c.pieceId, c.delta, membre(), note, h])
    }
  })
  return utiles.length
}

// ---------------------------------------------------------------------
// Fournisseurs d'une pièce
// ---------------------------------------------------------------------
export async function ajouterFournisseurPiece(pieceId: string, fournisseurId: string, reference: string, prixCentimes: number | null, delaiJours: number | null): Promise<void> {
  const h = maintenant()
  await db.execute(`INSERT INTO pieces_fournisseurs (id, atelier_id, piece_id, fournisseur_id, reference_fournisseur, prix_achat_centimes, delai_jours, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [await uuid(), atelier(), pieceId, fournisseurId, reference || null, prixCentimes, delaiJours, h, h])
}

export async function retirerFournisseurPiece(id: string): Promise<void> {
  await db.execute('DELETE FROM pieces_fournisseurs WHERE id = ?', [id])
}

// ---------------------------------------------------------------------
// Commandes fournisseurs
// ---------------------------------------------------------------------
export interface LigneCommande { piece_id: string; quantite: number; prix_unitaire_centimes: number | null; reparation_id?: string | null }

/** Prix d'achat chez ce fournisseur (sinon prix d'achat de la pièce). */
async function prixChez(pieceId: string, fournisseurId: string): Promise<number | null> {
  const r = await db.getOptional<{ prix: number | null }>(
    `SELECT COALESCE(pf.prix_achat_centimes, p.prix_achat_centimes) AS prix FROM pieces p
       LEFT JOIN pieces_fournisseurs pf ON pf.piece_id = p.id AND pf.fournisseur_id = ? WHERE p.id = ?`, [fournisseurId, pieceId])
  return r?.prix ?? null
}

export async function creerCommande(fournisseurId: string, lignes: readonly LigneCommande[]): Promise<string> {
  const id = await uuid()
  await db.writeTransaction(async (tx) => {
    const h = maintenant()
    await tx.execute(`INSERT INTO commandes_fournisseurs (id, atelier_id, fournisseur_id, statut, created_at, updated_at) VALUES (?, ?, ?, 'brouillon', ?, ?)`,
      [id, atelier(), fournisseurId, h, h])
    for (const l of lignes) {
      await tx.execute(`INSERT INTO commande_lignes (id, atelier_id, commande_id, piece_id, reparation_id, quantite_commandee, quantite_recue, prix_unitaire_centimes, created_at, updated_at)
        VALUES (uuid(), ?, ?, ?, ?, ?, 0, ?, ?, ?)`, [atelier(), id, l.piece_id, l.reparation_id ?? null, l.quantite, l.prix_unitaire_centimes, h, h])
    }
  })
  return id
}

/** Ajoute une ligne à la commande brouillon de ce fournisseur (créée si besoin). */
export async function ajouterACommande(fournisseurId: string, ligne: LigneCommande): Promise<string> {
  const prix = ligne.prix_unitaire_centimes ?? (await prixChez(ligne.piece_id, fournisseurId))
  const brouillon = await db.getOptional<{ id: string }>(
    "SELECT id FROM commandes_fournisseurs WHERE fournisseur_id = ? AND statut = 'brouillon' ORDER BY created_at DESC LIMIT 1", [fournisseurId])
  if (!brouillon) return creerCommande(fournisseurId, [{ ...ligne, prix_unitaire_centimes: prix }])
  const h = maintenant()
  await db.execute(`INSERT INTO commande_lignes (id, atelier_id, commande_id, piece_id, reparation_id, quantite_commandee, quantite_recue, prix_unitaire_centimes, created_at, updated_at)
    VALUES (uuid(), ?, ?, ?, ?, ?, 0, ?, ?, ?)`, [atelier(), brouillon.id, ligne.piece_id, ligne.reparation_id ?? null, ligne.quantite, prix, h, h])
  return brouillon.id
}

/**
 * Pièce à commander pour une réparation : ligne liée à la réparation (à la
 * réception, la base la réserve pour elle et débloque la réparation), et la
 * réparation passe « en attente de pièces ».
 */
export async function commanderPourReparation(reparationId: string, pieceId: string, quantite: number): Promise<string | null> {
  const p = await db.getOptional<{ fournisseur_id: string | null }>('SELECT fournisseur_id FROM pieces WHERE id = ?', [pieceId])
  if (!p?.fournisseur_id) return null
  const commande = await ajouterACommande(p.fournisseur_id, { piece_id: pieceId, quantite, prix_unitaire_centimes: null, reparation_id: reparationId })
  await db.execute("UPDATE reparations SET statut = 'attente_pieces', commentaire_statut = ?, updated_at = ? WHERE id = ? AND statut IN ('recue', 'diagnostic', 'devis_envoye', 'en_reparation')",
    ['Pièce commandée', maintenant(), reparationId])
  return commande
}

export async function modifierLigneCommande(id: string, quantite: number, prixCentimes: number | null): Promise<void> {
  await db.execute('UPDATE commande_lignes SET quantite_commandee = ?, prix_unitaire_centimes = ?, updated_at = ? WHERE id = ?', [quantite, prixCentimes, maintenant(), id])
}

export async function retirerLigneCommande(id: string): Promise<void> {
  await db.execute('DELETE FROM commande_lignes WHERE id = ?', [id])
}

export async function changerStatutCommande(id: string, statut: 'envoyee' | 'annulee'): Promise<void> {
  const h = maintenant()
  await db.execute(`UPDATE commandes_fournisseurs SET statut = ?, envoyee_le = CASE WHEN ? = 'envoyee' THEN COALESCE(envoyee_le, ?) ELSE envoyee_le END, updated_at = ? WHERE id = ?`,
    [statut, statut, h, h, id])
}

/** Note les quantités reçues (cumulées). La base crée les entrées de stock. */
export async function noterReception(lignes: readonly { id: string; quantite_recue: number }[]): Promise<void> {
  await db.writeTransaction(async (tx) => {
    const h = maintenant()
    for (const l of lignes) await tx.execute('UPDATE commande_lignes SET quantite_recue = ?, updated_at = ? WHERE id = ? AND quantite_recue < ?', [l.quantite_recue, h, l.id, l.quantite_recue])
  })
}
