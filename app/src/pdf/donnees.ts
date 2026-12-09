// Rassemble depuis la base locale tout ce qu'il faut pour le PDF d'un document.
import { choisirBlocPaiement, type Ligne } from '../facturation'
import { t } from '../i18n'
import { db } from '../powersync/db'
import type { DonneesDocument, TypeDocument } from './documentPdf'

type Brut = Record<string, string | number | null>

const SQL_ATELIER = `SELECT nom, adresse, code_postal, ville, pays, telephone, email, site_web, numero_tva, iban, mentions_legales, devise FROM ateliers WHERE id = ?`

async function lignes(table: string, cle: string, id: string): Promise<Ligne[]> {
  const typeCol = table === 'avoir_lignes' ? "'libre' AS type" : 'type'
  return db.getAll<Ligne>(`SELECT ${typeCol}, libelle, quantite, prix_unitaire_centimes, taux_tva FROM ${table} WHERE ${cle} = ? ORDER BY ordre`, [id])
}

async function reference(reparationId: string | null): Promise<string | null> {
  if (!reparationId) return null
  const r = await db.getOptional<Brut>(`SELECT r.numero, m.marque, m.modele, m.numero_serie FROM reparations r LEFT JOIN montres m ON m.id = r.montre_id WHERE r.id = ?`, [reparationId])
  if (!r) return null
  const montre = [r.marque, r.modele].filter(Boolean).join(' ') + (r.numero_serie ? `, ${t('montres.numeroSerie')} ${r.numero_serie}` : '')
  return `${t('documents.reparation')} ${r.numero ?? t('commun.provisoire')}${montre ? ` — ${montre}` : ''}`
}

async function client(clientId: string): Promise<DonneesDocument['client']> {
  const c = await db.getOptional<Brut>('SELECT civilite, prenom, nom, adresse, code_postal, ville, pays FROM clients WHERE id = ?', [clientId])
  return {
    nom: [c?.civilite, c?.prenom, c?.nom].filter(Boolean).join(' '), adresse: c?.adresse as string | null,
    code_postal: c?.code_postal as string | null, ville: c?.ville as string | null, pays: c?.pays as string | null,
  }
}

export async function donneesDocument(type: TypeDocument, id: string): Promise<DonneesDocument> {
  let doc: Brut | null
  let clientId: string
  let reparationId: string | null
  let base: Partial<DonneesDocument>
  if (type === 'devis') {
    doc = await db.getOptional<Brut>(`SELECT d.*, r.client_id FROM devis d JOIN reparations r ON r.id = d.reparation_id WHERE d.id = ?`, [id])
    if (!doc) throw new Error('Devis introuvable')
    clientId = String(doc.client_id); reparationId = String(doc.reparation_id)
    base = { date: String(doc.envoye_le ?? doc.created_at), valideJusquAu: doc.valide_jusqu_au as string | null, lignes: await lignes('devis_lignes', 'devis_id', id) }
  } else if (type === 'facture') {
    doc = await db.getOptional<Brut>('SELECT * FROM factures WHERE id = ?', [id])
    if (!doc) throw new Error('Facture introuvable')
    clientId = String(doc.client_id); reparationId = doc.reparation_id as string | null
    const paye = await db.get<{ s: number }>(
      `SELECT COALESCE(SUM(montant_centimes), 0) AS s FROM paiements
        WHERE facture_id = ? OR (facture_id IS NULL AND reparation_id IS NOT NULL AND reparation_id = ?)`, [id, reparationId])
    base = { date: String(doc.emise_le ?? doc.created_at), echeance: doc.echeance as string | null, lignes: await lignes('facture_lignes', 'facture_id', id), dejaPaye: paye.s }
  } else if (type === 'commande') {
    doc = await db.getOptional<Brut>(`SELECT c.*, f.nom AS f_nom, f.adresse AS f_adresse FROM commandes_fournisseurs c
      JOIN fournisseurs f ON f.id = c.fournisseur_id WHERE c.id = ?`, [id])
    if (!doc) throw new Error('Commande introuvable')
    const lc = await db.getAll<Ligne & { ref: string | null }>(`
      SELECT 'piece' AS type, p.designation AS libelle, COALESCE(pf.reference_fournisseur, p.reference) AS ref,
             l.quantite_commandee AS quantite, COALESCE(l.prix_unitaire_centimes, 0) AS prix_unitaire_centimes, 0 AS taux_tva
        FROM commande_lignes l JOIN pieces p ON p.id = l.piece_id
        LEFT JOIN pieces_fournisseurs pf ON pf.piece_id = l.piece_id AND pf.fournisseur_id = ?
       WHERE l.commande_id = ? ORDER BY l.created_at`, [String(doc.fournisseur_id), id])
    const a0 = await db.get<Brut>(SQL_ATELIER, [String(doc.atelier_id)])
    return {
      type, numero: doc.numero as string | null, devise: String(a0.devise ?? 'CHF'), notes: doc.notes as string | null,
      date: String(doc.envoyee_le ?? doc.created_at), blocPaiement: 'aucun',
      atelier: { nom: String(a0.nom), adresse: a0.adresse as string | null, code_postal: a0.code_postal as string | null, ville: a0.ville as string | null,
        pays: String(a0.pays ?? 'CH'), telephone: a0.telephone as string | null, email: a0.email as string | null },
      client: { nom: String(doc.f_nom), adresse: doc.f_adresse as string | null },
      lignes: lc.map((l) => ({ ...l, libelle: l.ref ? `${l.libelle} — ${t('pieces.reference')} ${l.ref}` : l.libelle })),
    }
  } else {
    doc = await db.getOptional<Brut>('SELECT v.*, f.client_id, f.reparation_id, f.devise, f.numero AS facture_numero FROM avoirs v JOIN factures f ON f.id = v.facture_id WHERE v.id = ?', [id])
    if (!doc) throw new Error('Avoir introuvable')
    clientId = String(doc.client_id); reparationId = doc.reparation_id as string | null
    base = { date: String(doc.emis_le ?? doc.created_at), factureOrigine: doc.facture_numero as string | null, motif: doc.motif as string | null, lignes: await lignes('avoir_lignes', 'avoir_id', id) }
  }
  const a = await db.get<Brut>(SQL_ATELIER, [String(doc.atelier_id)])
  const devise = String(doc.devise ?? a.devise ?? 'CHF')
  return {
    type, numero: doc.numero as string | null, devise, notes: doc.notes as string | null,
    atelier: { nom: String(a.nom), adresse: a.adresse as string | null, code_postal: a.code_postal as string | null, ville: a.ville as string | null,
      pays: String(a.pays ?? 'CH'), telephone: a.telephone as string | null, email: a.email as string | null, site_web: a.site_web as string | null,
      numero_tva: a.numero_tva as string | null, iban: a.iban as string | null, mentions_legales: a.mentions_legales as string | null },
    client: await client(clientId),
    reference: await reference(reparationId),
    blocPaiement: type === 'facture' ? choisirBlocPaiement(String(a.pays ?? 'CH'), devise, a.iban as string | null) : 'aucun',
    date: '', lignes: [], ...base,
  } as DonneesDocument
}
