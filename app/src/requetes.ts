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

/** Pièces avec leur stock calculé et ce qui est déjà en commande (non reçu). */
export const SQL_PIECES_STOCK = `
  SELECT p.id, p.reference, p.designation, p.marque, p.calibres_compatibles, p.emplacement, p.seuil_alerte,
         p.prix_achat_centimes, p.prix_vente_centimes, p.fournisseur_id, p.actif, f.nom AS fournisseur,
         COALESCE((SELECT SUM(CASE m.type WHEN 'entree' THEN m.quantite WHEN 'sortie' THEN -m.quantite WHEN 'correction' THEN m.quantite ELSE 0 END)
                     FROM mouvements_stock m WHERE m.piece_id = p.id), 0) AS physique,
         COALESCE((SELECT SUM(CASE m.type WHEN 'reservation' THEN m.quantite WHEN 'liberation' THEN -m.quantite ELSE 0 END)
                     FROM mouvements_stock m WHERE m.piece_id = p.id), 0) AS reserve,
         COALESCE((SELECT SUM(l.quantite_commandee - l.quantite_recue) FROM commande_lignes l JOIN commandes_fournisseurs c ON c.id = l.commande_id
                    WHERE l.piece_id = p.id AND c.statut IN ('brouillon', 'envoyee', 'recue_partiellement')), 0) AS en_commande
    FROM pieces p LEFT JOIN fournisseurs f ON f.id = p.fournisseur_id`

export type LignePieceStock = {
  id: string; reference: string | null; designation: string; marque: string | null; calibres_compatibles: string | null
  emplacement: string | null; seuil_alerte: number; prix_achat_centimes: number | null; prix_vente_centimes: number | null
  fournisseur_id: string | null; actif: number; fournisseur: string | null; physique: number; reserve: number; en_commande: number
}
