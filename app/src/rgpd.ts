// =====================================================================
// RGPD / nLPD : export de toutes les données d'un client (fichier JSON),
// construit à partir de la base locale (marche hors-ligne).
// =====================================================================
import { db } from './powersync/db'
import { normaliser } from './clients'

export async function donneesClient(clientId: string): Promise<Record<string, unknown>> {
  const client = await db.getOptional('SELECT * FROM clients WHERE id = ?', [clientId])
  if (!client) throw new Error('Client introuvable dans la base locale.')
  const montres = await db.getAll('SELECT * FROM montres WHERE client_id = ?', [clientId])
  const reparations = await db.getAll('SELECT * FROM reparations WHERE client_id = ?', [clientId])
  const idsRep = reparations.map((r) => (r as { id: string }).id)
  const parReparation = async (table: string) =>
    idsRep.length ? db.getAll(`SELECT * FROM ${table} WHERE reparation_id IN (${idsRep.map(() => '?').join(',')})`, idsRep) : []
  const factures = await db.getAll('SELECT * FROM factures WHERE client_id = ?', [clientId])
  const idsFac = factures.map((f) => (f as { id: string }).id)
  const parFacture = async (table: string) =>
    idsFac.length ? db.getAll(`SELECT * FROM ${table} WHERE facture_id IN (${idsFac.map(() => '?').join(',')})`, idsFac) : []

  return {
    export: { genere_le: new Date().toISOString(), application: 'HoroManager Pro', format: 1 },
    client,
    montres,
    reparations,
    historique_statuts: await parReparation('reparation_statuts'),
    devis: await parReparation('devis'),
    factures,
    facture_lignes: await parFacture('facture_lignes'),
    avoirs: await parFacture('avoirs'),
    paiements: await parFacture('paiements'),
    mesures_reglage: await parReparation('mesures_reglage'),
    tests_etancheite: await parReparation('tests_etancheite'),
    photos: await parReparation('photos'),
  }
}

/** Nom de fichier sans caractères spéciaux : client-dupont-jean-2026-12-09.json */
export function nomFichierExport(nom: string, prenom: string | null, date = new Date()): string {
  const base = normaliser(`${nom} ${prenom ?? ''}`).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'client'
  return `client-${base}-${date.toISOString().slice(0, 10)}.json`
}

export async function telechargerExport(clientId: string, nom: string, prenom: string | null): Promise<void> {
  const donnees = await donneesClient(clientId)
  const blob = new Blob([JSON.stringify(donnees, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const lien = document.createElement('a')
  lien.href = url
  lien.download = nomFichierExport(nom, prenom)
  lien.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
