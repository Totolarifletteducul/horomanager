// Fiche montre : supprimer une montre sans réparation, changer de propriétaire.
// Réservé au propriétaire de l'atelier (vérifié aussi par l'API et la base).
import { db } from './powersync/db'
import { STATUTS_TERMINES } from './reparations'

const maintenant = () => new Date().toISOString()

/** Réparations qui suivent la montre : pas terminées et sans facture émise. */
const SQL_EN_COURS = `SELECT r.id FROM reparations r
   WHERE r.montre_id = ? AND r.statut NOT IN (${STATUTS_TERMINES.map(() => '?').join(', ')})
     AND NOT EXISTS (SELECT 1 FROM factures f WHERE f.reparation_id = r.id AND f.statut = 'emise')`

export async function reparationsADeplacer(montreId: string): Promise<string[]> {
  const lignes = await db.getAll<{ id: string }>(SQL_EN_COURS, [montreId, ...STATUTS_TERMINES])
  return lignes.map((l) => l.id)
}

/**
 * Déplace la montre vers un autre client. Avec `avecEnCours`, ses réparations
 * en cours (et leurs factures en brouillon) le suivent ; les réparations
 * terminées ou facturées restent au nom de l'ancien client.
 * Renvoie le nombre de réparations déplacées.
 */
export async function changerProprietaire(montreId: string, clientId: string, avecEnCours: boolean): Promise<number> {
  return db.writeTransaction(async (tx) => {
    const h = maintenant()
    // La montre d'abord : la base exige que le client d'une réparation soit celui de sa montre
    await tx.execute('UPDATE montres SET client_id = ?, updated_at = ? WHERE id = ?', [clientId, h, montreId])
    if (!avecEnCours) return 0
    const lignes = await tx.getAll<{ id: string }>(SQL_EN_COURS, [montreId, ...STATUTS_TERMINES])
    for (const { id } of lignes) {
      await tx.execute('UPDATE reparations SET client_id = ?, updated_at = ? WHERE id = ?', [clientId, h, id])
      await tx.execute("UPDATE factures SET client_id = ?, updated_at = ? WHERE reparation_id = ? AND statut = 'brouillon'", [clientId, h, id])
    }
    return lignes.length
  })
}

/** Supprime une montre qui n'a aucune réparation (sinon la base refuse). */
export async function supprimerMontre(montreId: string): Promise<boolean> {
  const n = await db.get<{ n: number }>('SELECT count(*) AS n FROM reparations WHERE montre_id = ?', [montreId])
  if (n.n > 0) return false
  await db.execute('DELETE FROM montres WHERE id = ?', [montreId])
  return true
}
