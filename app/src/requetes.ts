// Requêtes SQL partagées (base locale SQLite).

/** Liste des réparations avec ce qu'il faut pour les alertes et l'affichage. */
export const SQL_REPARATIONS = `
  SELECT r.id, r.numero, r.statut, r.priorite, r.date_promise, r.date_reception, r.demande_client,
         r.horloger_id, r.prix_estime_centimes, r.sous_garantie, r.public_token,
         m.marque, m.modele, m.numero_serie,
         TRIM(COALESCE(c.prenom, '') || ' ' || COALESCE(c.nom, '')) AS client,
         mb.nom_affiche AS horloger,
         COALESCE((SELECT MAX(s.created_at) FROM reparation_statuts s WHERE s.reparation_id = r.id), r.updated_at) AS depuis,
         (SELECT MAX(d.envoye_le) FROM devis d WHERE d.reparation_id = r.id AND d.statut = 'envoye') AS devis_envoye_le
    FROM reparations r
    LEFT JOIN montres m ON m.id = r.montre_id
    LEFT JOIN clients c ON c.id = r.client_id
    LEFT JOIN membres mb ON mb.id = r.horloger_id`

export type LigneReparation = {
  id: string
  numero: string | null
  statut: string
  priorite: string
  date_promise: string | null
  date_reception: string
  demande_client: string | null
  horloger_id: string | null
  prix_estime_centimes: number | null
  sous_garantie: number
  public_token: string | null
  marque: string | null
  modele: string | null
  numero_serie: string | null
  client: string
  horloger: string | null
  depuis: string | null
  devis_envoye_le: string | null
}
