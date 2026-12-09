// =====================================================================
// Devis, factures, avoirs, paiements : écritures locales (synchronisées
// ensuite). La base du serveur attribue les numéros, fige les totaux et
// verrouille les factures émises ; ici on prépare et on enregistre.
// =====================================================================
import { db } from './powersync/db'
import type { Ligne } from './facturation'
import { session } from './session'

const maintenant = () => new Date().toISOString()
const atelier = () => session.value?.atelier.id ?? null

export type TableLignes = 'devis_lignes' | 'facture_lignes' | 'avoir_lignes'
const CLE_PARENT: Record<TableLignes, string> = { devis_lignes: 'devis_id', facture_lignes: 'facture_id', avoir_lignes: 'avoir_id' }

/** Ligne telle qu'elle est en base (avec son identifiant). */
export type LigneEnBase = Ligne & { id: string }

async function nouvelId(): Promise<string> {
  return (await db.get<{ id: string }>('SELECT uuid() AS id')).id
}

/**
 * Enregistre les lignes d'un document : crée les nouvelles, modifie celles
 * qui ont changé, supprime celles qu'on a retirées. Une seule transaction.
 */
export async function enregistrerLignes(table: TableLignes, parentId: string, avant: readonly LigneEnBase[], apres: readonly (Ligne & { id?: string })[]): Promise<void> {
  const parent = CLE_PARENT[table]
  const avoir = table === 'avoir_lignes'
  await db.writeTransaction(async (tx) => {
    const gardes = new Set(apres.map((l) => l.id).filter(Boolean))
    for (const l of avant) if (!gardes.has(l.id)) await tx.execute(`DELETE FROM ${table} WHERE id = ?`, [l.id])
    let ordre = 0
    for (const l of apres) {
      ordre++
      const ancienne = l.id ? avant.find((a) => a.id === l.id) : undefined
      if (ancienne) {
        const change = ancienne.libelle !== l.libelle || ancienne.quantite !== l.quantite
          || ancienne.prix_unitaire_centimes !== l.prix_unitaire_centimes || ancienne.taux_tva !== l.taux_tva
        const ordreChange = (ancienne as LigneEnBase & { ordre?: number }).ordre !== ordre
        if (change || ordreChange) {
          await tx.execute(`UPDATE ${table} SET ordre = ?, libelle = ?, quantite = ?, prix_unitaire_centimes = ?, taux_tva = ?, updated_at = ? WHERE id = ?`,
            [ordre, l.libelle, l.quantite, l.prix_unitaire_centimes, l.taux_tva, maintenant(), l.id])
        }
      } else {
        const id = (await tx.get<{ id: string }>('SELECT uuid() AS id')).id
        const h = maintenant()
        if (avoir) {
          await tx.execute(`INSERT INTO avoir_lignes (id, atelier_id, avoir_id, ordre, libelle, quantite, prix_unitaire_centimes, taux_tva, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [id, atelier(), parentId, ordre, l.libelle, l.quantite, l.prix_unitaire_centimes, l.taux_tva, h, h])
        } else {
          await tx.execute(`INSERT INTO ${table} (id, atelier_id, ${parent}, ordre, type, prestation_id, piece_id, libelle, quantite, prix_unitaire_centimes, taux_tva, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, atelier(), parentId, ordre, l.type, l.prestation_id ?? null, l.piece_id ?? null, l.libelle, l.quantite, l.prix_unitaire_centimes, l.taux_tva, h, h])
        }
      }
    }
  })
}

// ---------------------------------------------------------------------
// Devis
// ---------------------------------------------------------------------
export async function creerDevis(reparationId: string, valideJusquAu: string, lignes: readonly Ligne[]): Promise<string> {
  const id = await nouvelId()
  const h = maintenant()
  await db.execute(`INSERT INTO devis (id, atelier_id, reparation_id, statut, valide_jusqu_au, created_at, updated_at)
    VALUES (?, ?, ?, 'brouillon', ?, ?, ?)`, [id, atelier(), reparationId, valideJusquAu, h, h])
  if (lignes.length) await enregistrerLignes('devis_lignes', id, [], lignes)
  return id
}

/** Passe le devis à « envoyé » (totaux figés par le serveur) et la réparation à « devis envoyé ». */
export async function marquerDevisEnvoye(devisId: string, reparationId: string): Promise<void> {
  const h = maintenant()
  await db.writeTransaction(async (tx) => {
    await tx.execute("UPDATE devis SET statut = 'envoye', envoye_le = ?, updated_at = ? WHERE id = ? AND statut = 'brouillon'", [h, h, devisId])
    await tx.execute("UPDATE reparations SET statut = 'devis_envoye', commentaire_statut = NULL, updated_at = ? WHERE id = ? AND statut IN ('recue', 'diagnostic')", [h, reparationId])
  })
}

export async function accepterDevis(devisId: string, reparationId: string, mode: 'comptoir' | 'email' | 'telephone'): Promise<void> {
  const h = maintenant()
  await db.writeTransaction(async (tx) => {
    await tx.execute("UPDATE devis SET statut = 'accepte', accepte_le = ?, mode_reponse = ?, updated_at = ? WHERE id = ?", [h, mode, h, devisId])
    await tx.execute("UPDATE reparations SET statut = 'en_reparation', commentaire_statut = ?, updated_at = ? WHERE id = ? AND statut IN ('recue', 'diagnostic', 'devis_envoye')",
      [`Devis accepté (${mode})`, h, reparationId])
  })
}

/**
 * Devis refusé : la réparation passe « annulée » (montre rendue sans réparation).
 * Frais de diagnostic facultatifs : une facture brouillon d'une ligne est préparée.
 */
export async function refuserDevis(devisId: string, reparationId: string, clientId: string, mode: 'comptoir' | 'email' | 'telephone',
  fraisCentimes: number | null, tauxTva: number, devise: string, libelleFrais: string): Promise<string | null> {
  const h = maintenant()
  await db.writeTransaction(async (tx) => {
    await tx.execute("UPDATE devis SET statut = 'refuse', refuse_le = ?, mode_reponse = ?, frais_diagnostic_centimes = ?, updated_at = ? WHERE id = ?",
      [h, mode, fraisCentimes, h, devisId])
    await tx.execute("UPDATE reparations SET statut = 'annulee', commentaire_statut = ?, updated_at = ? WHERE id = ? AND statut NOT IN ('rendue', 'annulee')",
      ['Devis refusé', h, reparationId])
  })
  if (!fraisCentimes) return null
  return creerFacture({ reparationId, clientId, devisId: null, devise, echeance: null },
    [{ type: 'libre', libelle: libelleFrais, quantite: 1, prix_unitaire_centimes: fraisCentimes, taux_tva: tauxTva }])
}

// ---------------------------------------------------------------------
// Factures
// ---------------------------------------------------------------------
export async function creerFacture(
  f: { reparationId: string | null; clientId: string; devisId: string | null; devise: string; echeance: string | null },
  lignes: readonly Ligne[],
): Promise<string> {
  const id = await nouvelId()
  const h = maintenant()
  await db.execute(`INSERT INTO factures (id, atelier_id, reparation_id, client_id, devis_id, statut, devise, echeance, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'brouillon', ?, ?, ?, ?)`, [id, atelier(), f.reparationId, f.clientId, f.devisId, f.devise, f.echeance, h, h])
  if (lignes.length) await enregistrerLignes('facture_lignes', id, [], lignes)
  return id
}

/** Émission : définitive. Le serveur donne le numéro et fige les totaux à la synchro. */
export async function emettreFacture(factureId: string): Promise<void> {
  const h = maintenant()
  await db.execute("UPDATE factures SET statut = 'emise', emise_le = ?, updated_at = ? WHERE id = ? AND statut = 'brouillon'", [h, h, factureId])
}

// ---------------------------------------------------------------------
// Avoirs (propriétaire) : correction d'une facture émise
// ---------------------------------------------------------------------
export async function creerEtEmettreAvoir(factureId: string, motif: string, lignes: readonly Ligne[]): Promise<string> {
  const id = await nouvelId()
  const h = maintenant()
  await db.execute(`INSERT INTO avoirs (id, atelier_id, facture_id, statut, motif, created_at, updated_at) VALUES (?, ?, ?, 'brouillon', ?, ?, ?)`,
    [id, atelier(), factureId, motif, h, h])
  await enregistrerLignes('avoir_lignes', id, [], lignes)
  await db.execute("UPDATE avoirs SET statut = 'emis', emis_le = ?, updated_at = ? WHERE id = ?", [h, h, id])
  return id
}

// ---------------------------------------------------------------------
// Paiements (acompte = paiement lié à la réparation, sans facture)
// ---------------------------------------------------------------------
export type ModePaiement = 'especes' | 'carte' | 'virement' | 'twint' | 'autre'
export const MODES_PAIEMENT: ModePaiement[] = ['especes', 'carte', 'twint', 'virement', 'autre']

export async function enregistrerPaiement(p: { factureId: string | null; reparationId: string | null; mode: ModePaiement; montantCentimes: number; recuLe?: string; note?: string }): Promise<void> {
  const id = await nouvelId()
  const h = maintenant()
  await db.execute(`INSERT INTO paiements (id, atelier_id, facture_id, reparation_id, mode, montant_centimes, recu_le, membre_id, note, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, atelier(), p.factureId, p.reparationId, p.mode, p.montantCentimes, p.recuLe ?? h, session.value?.utilisateur.membre_id ?? null, p.note ?? null, h, h])
}

export async function supprimerPaiement(id: string): Promise<void> {
  await db.execute('DELETE FROM paiements WHERE id = ?', [id])
}
