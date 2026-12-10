// =====================================================================
// Écritures dans la base locale (elles partent ensuite au serveur toutes seules).
// Règle : en modification, on n'écrit QUE les champs changés. Ainsi deux
// postes qui modifient des champs différents ne s'écrasent pas (test S3).
// =====================================================================
import { db } from './powersync/db'
import { session } from './session'

type Valeurs = Record<string, string | number | null>

const TABLES_AUTORISEES = new Set([
  'clients', 'montres', 'reparations', 'temps_passes', 'ateliers',
  'devis', 'factures', 'avoirs', 'paiements',
  'pieces', 'fournisseurs', 'pieces_fournisseurs', 'commandes_fournisseurs',
  'prestations',
])

function verifierTable(table: string): void {
  if (!TABLES_AUTORISEES.has(table)) throw new Error(`Table non prévue : ${table}`)
}

/** Crée une ligne et renvoie son identifiant (UUID créé sur l'appareil). */
export async function creer(table: string, valeurs: Valeurs): Promise<string> {
  verifierTable(table)
  const { id } = await db.get<{ id: string }>('SELECT uuid() AS id')
  const maintenant = new Date().toISOString()
  const ligne: Valeurs = {
    ...valeurs,
    id,
    atelier_id: session.value?.atelier.id ?? null,   // pour l'affichage local ; le serveur impose le sien
    created_at: maintenant,
    updated_at: maintenant,
  }
  const colonnes = Object.keys(ligne)
  await db.execute(
    `INSERT INTO ${table} (${colonnes.join(', ')}) VALUES (${colonnes.map(() => '?').join(', ')})`,
    colonnes.map((c) => ligne[c]),
  )
  return id
}

/** Champs réellement modifiés entre deux versions (testé dans tests/donnees.test.ts). */
export function champsModifies(avant: Valeurs, apres: Valeurs): Valeurs {
  const diff: Valeurs = {}
  for (const [cle, valeur] of Object.entries(apres)) {
    const ancienne = avant[cle] ?? null
    const nouvelle = valeur === '' ? null : valeur
    if (ancienne !== nouvelle) diff[cle] = nouvelle
  }
  return diff
}

/** Modifie une ligne : seuls les champs qui ont changé sont écrits. */
export async function modifier(table: string, id: string, avant: Valeurs, apres: Valeurs): Promise<number> {
  verifierTable(table)
  const diff = champsModifies(avant, apres)
  const colonnes = Object.keys(diff)
  if (colonnes.length === 0) return 0
  await db.execute(
    `UPDATE ${table} SET ${colonnes.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
    [...colonnes.map((c) => diff[c]), new Date().toISOString(), id],
  )
  return colonnes.length
}
