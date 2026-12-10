// Export de toutes les données de l'atelier (portabilité RGPD / nLPD) :
// une archive ZIP avec un fichier CSV par table et un fichier JSON complet.
// Les photos elles-mêmes restent dans le stockage (seules leurs clés sont exportées).
import { csv } from './facturation'
import { db } from './powersync/db'
import { creerZip } from './tableauDeBord'

export const TABLES_EXPORT = [
  'ateliers', 'membres', 'clients', 'montres', 'prestations', 'reparations', 'reparation_statuts', 'temps_passes',
  'devis', 'devis_lignes', 'factures', 'facture_lignes', 'avoirs', 'avoir_lignes', 'paiements',
  'fournisseurs', 'pieces', 'pieces_fournisseurs', 'mouvements_stock', 'commandes_fournisseurs', 'commande_lignes',
  'mesures_reglage', 'tests_etancheite', 'photos',
] as const

export async function exporterTout(): Promise<{ blob: Blob; nbLignes: number }> {
  const tables: Record<string, Record<string, unknown>[]> = {}
  let nbLignes = 0
  for (const t of TABLES_EXPORT) {
    tables[t] = await db.getAll<Record<string, unknown>>(`SELECT * FROM ${t}`)
    nbLignes += tables[t].length
  }
  const fichiers = Object.entries(tables).map(([nom, lignes]) => {
    const colonnes = [...new Set(lignes.flatMap((l) => Object.keys(l)))]
    return { nom: `${nom}.csv`, contenu: csv(colonnes, lignes.map((l) => colonnes.map((c) => l[c] as string | number | null))) }
  })
  fichiers.push({ nom: 'donnees.json', contenu: JSON.stringify({ exporte_le: new Date().toISOString(), format: 'HoroManager Pro 1', tables }, null, 1) })
  const zip = creerZip(fichiers)
  return { blob: new Blob([zip as BlobPart], { type: 'application/zip' }), nbLignes }
}
