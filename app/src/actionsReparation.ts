// =====================================================================
// Actions sur une réparation (écritures locales, synchronisées ensuite).
// =====================================================================
import { db } from './powersync/db'
import { construireControle, type PointControle, type EtatPoint } from './reparations'
import type { Statut } from './statuts'
import { session } from './session'

const maintenant = () => new Date().toISOString()

/**
 * Change le statut (+ commentaire facultatif, recopié dans l'historique par
 * la base). À la restitution, la base sort elle-même les pièces réservées
 * du stock (migration 0014) : une seule fois, même depuis deux postes.
 */
export async function changerStatut(reparationId: string, nouveau: Statut, commentaire = ''): Promise<void> {
  await db.execute(
    'UPDATE reparations SET statut = ?, commentaire_statut = ?, updated_at = ? WHERE id = ?',
    [nouveau, commentaire.trim() || null, maintenant(), reparationId],
  )
}

export async function enregistrerControle(
  reparationId: string,
  points: Partial<Record<PointControle, EtatPoint>>,
  note: string,
  raisons: Partial<Record<PointControle, string>> = {},
): Promise<boolean> {
  const controle = construireControle(points, note, raisons)
  await db.execute('UPDATE reparations SET controle_qualite = ?, updated_at = ? WHERE id = ?', [
    JSON.stringify({ ...controle, membre_id: session.value?.utilisateur.membre_id ?? null }), maintenant(), reparationId,
  ])
  return controle.valide
}

// ---------------------------------------------------------------------
// Chronomètre de temps passé
// ---------------------------------------------------------------------
export async function demarrerChrono(reparationId: string): Promise<void> {
  const membre = session.value?.utilisateur.membre_id ?? null
  // Un seul chronomètre à la fois par personne : on arrête celui qui tourne
  const enCours = await db.getAll<{ id: string; debut: string }>(
    'SELECT id, debut FROM temps_passes WHERE membre_id = ? AND debut IS NOT NULL AND fin IS NULL', [membre],
  )
  for (const t of enCours) await arreterChrono(t.id, t.debut)
  const { id } = await db.get<{ id: string }>('SELECT uuid() AS id')
  const h = maintenant()
  await db.execute(
    `INSERT INTO temps_passes (id, atelier_id, reparation_id, membre_id, debut, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, session.value?.atelier.id ?? null, reparationId, membre, h, h, h],
  )
}

export async function arreterChrono(tempsId: string, debut: string): Promise<void> {
  const fin = new Date()
  const minutes = Math.max(0, Math.round((fin.getTime() - new Date(debut).getTime()) / 60_000))
  await db.execute('UPDATE temps_passes SET fin = ?, minutes = ?, updated_at = ? WHERE id = ?', [
    fin.toISOString(), minutes, fin.toISOString(), tempsId,
  ])
}

export async function ajouterTempsManuel(reparationId: string, minutes: number, note: string): Promise<void> {
  const { id } = await db.get<{ id: string }>('SELECT uuid() AS id')
  const h = maintenant()
  await db.execute(
    `INSERT INTO temps_passes (id, atelier_id, reparation_id, membre_id, minutes, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, session.value?.atelier.id ?? null, reparationId, session.value?.utilisateur.membre_id ?? null, minutes, note || null, h, h],
  )
}

// ---------------------------------------------------------------------
// Pièces : réservation à l'usage, sortie du stock à la restitution
// (le stock est un journal de mouvements, jamais une quantité modifiée)
// ---------------------------------------------------------------------
type Executeur = { execute: (sql: string, params?: unknown[]) => Promise<unknown>; getAll: <T>(sql: string, params?: unknown[]) => Promise<T[]> }

async function ajouterMouvement(ex: Executeur, pieceId: string, type: string, quantite: number, reparationId: string, note?: string) {
  await ex.execute(
    `INSERT INTO mouvements_stock (id, atelier_id, piece_id, type, quantite, reparation_id, membre_id, note, created_at)
     VALUES (uuid(), ?, ?, ?, ?, ?, ?, ?, ?)`,
    [session.value?.atelier.id ?? null, pieceId, type, quantite, reparationId, session.value?.utilisateur.membre_id ?? null, note ?? null, maintenant()],
  )
}

export async function reserverPiece(reparationId: string, pieceId: string, quantite: number): Promise<void> {
  await ajouterMouvement(db as unknown as Executeur, pieceId, 'reservation', quantite, reparationId)
}

export async function libererPiece(reparationId: string, pieceId: string, quantite: number): Promise<void> {
  await ajouterMouvement(db as unknown as Executeur, pieceId, 'liberation', quantite, reparationId, 'Pièce non utilisée')
}
