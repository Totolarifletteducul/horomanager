// =====================================================================
// Schéma de la base LOCALE (SQLite dans le navigateur), miroir des tables
// synchronisées depuis PostgreSQL (voir powersync/sync-rules.yaml).
// Généré à partir de la base le 09.12.2026 — à régénérer si une migration
// ajoute ou renomme une colonne.
// Types SQLite : text (uuid, dates, json, texte), integer (entiers, booléens 0/1),
// real (décimaux). La colonne « id » est implicite.
// =====================================================================
import { AttachmentTable, column, Schema, Table } from '@powersync/web'

const ateliers = new Table({
  nom: column.text,
  adresse: column.text,
  code_postal: column.text,
  ville: column.text,
  pays: column.text,
  devise: column.text,
  taux_tva: column.real,
  fuseau_horaire: column.text,
  telephone: column.text,
  email: column.text,
  site_web: column.text,
  horaires: column.text,
  mentions_legales: column.text,
  logo_cle_s3: column.text,
  prefixe_reparation: column.text,
  prefixe_devis: column.text,
  prefixe_facture: column.text,
  prefixe_avoir: column.text,
  prefixe_commande: column.text,
  delai_alerte_jours: column.integer,
  garantie_mois_defaut: column.integer,
  iban: column.text,
  numero_tva: column.text,
  taux_horaire_centimes: column.integer,
  delai_paiement_jours: column.integer,
  validite_devis_jours: column.integer,
  profils_tolerance: column.text,
  relances_actives: column.integer,
  relances_jours: column.text,
  emails_statut: column.integer,
  infos_client_defaut: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const avoir_lignes = new Table({
  atelier_id: column.text,
  avoir_id: column.text,
  ordre: column.integer,
  libelle: column.text,
  quantite: column.real,
  prix_unitaire_centimes: column.integer,
  taux_tva: column.real,
  created_at: column.text,
  updated_at: column.text,
})

const avoirs = new Table({
  atelier_id: column.text,
  numero: column.text,
  facture_id: column.text,
  statut: column.text,
  emis_le: column.text,
  motif: column.text,
  total_ht_centimes: column.integer,
  total_tva_centimes: column.integer,
  total_ttc_centimes: column.integer,
  created_at: column.text,
  updated_at: column.text,
})

const clients = new Table({
  atelier_id: column.text,
  civilite: column.text,
  prenom: column.text,
  nom: column.text,
  email: column.text,
  telephone: column.text,
  adresse: column.text,
  code_postal: column.text,
  ville: column.text,
  pays: column.text,
  langue: column.text,
  consentement_relances: column.integer,
  notes: column.text,
  anonymise_le: column.text,
  legacy_id: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const commande_lignes = new Table({
  atelier_id: column.text,
  commande_id: column.text,
  piece_id: column.text,
  reparation_id: column.text,
  quantite_commandee: column.integer,
  quantite_recue: column.integer,
  prix_unitaire_centimes: column.integer,
  created_at: column.text,
  updated_at: column.text,
})

const commandes_fournisseurs = new Table({
  atelier_id: column.text,
  numero: column.text,
  fournisseur_id: column.text,
  statut: column.text,
  envoyee_le: column.text,
  recue_le: column.text,
  notes: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const devis = new Table({
  atelier_id: column.text,
  numero: column.text,
  reparation_id: column.text,
  statut: column.text,
  envoye_le: column.text,
  valide_jusqu_au: column.text,
  accepte_le: column.text,
  refuse_le: column.text,
  mode_reponse: column.text,
  frais_diagnostic_centimes: column.integer,
  total_ht_centimes: column.integer,
  total_tva_centimes: column.integer,
  total_ttc_centimes: column.integer,
  notes: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const devis_lignes = new Table({
  atelier_id: column.text,
  devis_id: column.text,
  ordre: column.integer,
  type: column.text,
  prestation_id: column.text,
  piece_id: column.text,
  libelle: column.text,
  quantite: column.real,
  prix_unitaire_centimes: column.integer,
  taux_tva: column.real,
  created_at: column.text,
  updated_at: column.text,
})

const facture_lignes = new Table({
  atelier_id: column.text,
  facture_id: column.text,
  ordre: column.integer,
  type: column.text,
  prestation_id: column.text,
  piece_id: column.text,
  libelle: column.text,
  quantite: column.real,
  prix_unitaire_centimes: column.integer,
  taux_tva: column.real,
  created_at: column.text,
  updated_at: column.text,
})

const factures = new Table({
  atelier_id: column.text,
  numero: column.text,
  reparation_id: column.text,
  client_id: column.text,
  devis_id: column.text,
  statut: column.text,
  emise_le: column.text,
  echeance: column.text,
  devise: column.text,
  total_ht_centimes: column.integer,
  total_tva_centimes: column.integer,
  total_ttc_centimes: column.integer,
  notes: column.text,
  envoyee_le: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const fournisseurs = new Table({
  atelier_id: column.text,
  nom: column.text,
  contact: column.text,
  email: column.text,
  telephone: column.text,
  site_web: column.text,
  adresse: column.text,
  delai_jours: column.integer,
  notes: column.text,
  actif: column.integer,
  created_at: column.text,
  updated_at: column.text,
})

const membres = new Table({
  atelier_id: column.text,
  utilisateur_id: column.text,
  role: column.text,
  nom_affiche: column.text,
  actif: column.integer,
  created_at: column.text,
  updated_at: column.text,
})

const mesures_reglage = new Table({
  atelier_id: column.text,
  reparation_id: column.text,
  moment: column.text,
  position: column.text,
  marche_s_j: column.real,
  amplitude_deg: column.integer,
  defaut_repere_ms: column.real,
  instrument: column.text,
  heure: column.integer,
  membre_id: column.text,
  mesure_le: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const montres = new Table({
  atelier_id: column.text,
  client_id: column.text,
  marque: column.text,
  modele: column.text,
  reference: column.text,
  numero_serie: column.text,
  calibre: column.text,
  annee: column.integer,
  notes: column.text,
  reserve_marche_h: column.real,
  legacy_id: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const mouvements_stock = new Table({
  atelier_id: column.text,
  piece_id: column.text,
  type: column.text,
  quantite: column.integer,
  reparation_id: column.text,
  commande_id: column.text,
  membre_id: column.text,
  note: column.text,
  created_at: column.text,
})

const paiements = new Table({
  atelier_id: column.text,
  facture_id: column.text,
  reparation_id: column.text,
  mode: column.text,
  montant_centimes: column.integer,
  recu_le: column.text,
  membre_id: column.text,
  note: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const photos = new Table({
  atelier_id: column.text,
  reparation_id: column.text,
  cle_s3: column.text,
  type: column.text,
  legende: column.text,
  taille_octets: column.integer,
  largeur: column.integer,
  hauteur: column.integer,
  membre_id: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const pieces = new Table({
  atelier_id: column.text,
  reference: column.text,
  designation: column.text,
  marque: column.text,
  calibres_compatibles: column.text,
  fournisseur_id: column.text,
  prix_achat_centimes: column.integer,
  prix_vente_centimes: column.integer,
  seuil_alerte: column.integer,
  emplacement: column.text,
  actif: column.integer,
  notes: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const pieces_fournisseurs = new Table({
  atelier_id: column.text,
  piece_id: column.text,
  fournisseur_id: column.text,
  reference_fournisseur: column.text,
  prix_achat_centimes: column.integer,
  delai_jours: column.integer,
  created_at: column.text,
  updated_at: column.text,
})

const prestations = new Table({
  atelier_id: column.text,
  libelle: column.text,
  description: column.text,
  prix_centimes: column.integer,
  temps_minutes: column.integer,
  garantie_mois: column.integer,
  actif: column.integer,
  created_at: column.text,
  updated_at: column.text,
})

const reparation_statuts = new Table({
  atelier_id: column.text,
  reparation_id: column.text,
  ancien_statut: column.text,
  nouveau_statut: column.text,
  membre_id: column.text,
  commentaire: column.text,
  created_at: column.text,
})

const reparations = new Table({
  atelier_id: column.text,
  numero: column.text,
  montre_id: column.text,
  client_id: column.text,
  statut: column.text,
  priorite: column.text,
  horloger_id: column.text,
  date_reception: column.text,
  date_promise: column.text,
  date_rendue: column.text,
  demande_client: column.text,
  etat_reception: column.text,
  diagnostic: column.text,
  prix_estime_centimes: column.integer,
  garantie_mois: column.integer,
  fin_garantie: column.text,
  reparation_origine_id: column.text,
  sous_garantie: column.integer,
  controle_qualite: column.text,
  public_token: column.text,
  commentaire_statut: column.text,
  profil_tolerance: column.text,
  reserve_avant_h: column.real,
  reserve_apres_h: column.real,
  client_voit_mesures: column.integer,
  client_voit_etancheite: column.integer,
  client_voit_reserve: column.integer,
  relance_envoyee_le: column.text,
  nb_relances: column.integer,
  legacy_id: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const temps_passes = new Table({
  atelier_id: column.text,
  reparation_id: column.text,
  membre_id: column.text,
  debut: column.text,
  fin: column.text,
  minutes: column.integer,
  note: column.text,
  created_at: column.text,
  updated_at: column.text,
})

const tests_etancheite = new Table({
  atelier_id: column.text,
  reparation_id: column.text,
  pression_bar: column.real,
  resultat: column.text,
  methode: column.text,
  note: column.text,
  teste_le: column.text,
  created_at: column.text,
  updated_at: column.text,
})

// Table locale de la file des photos (PowerSync : envoi / téléchargement des fichiers)
const attachments = new AttachmentTable()

export const AppSchema = new Schema({
  attachments,
  ateliers,
  avoir_lignes,
  avoirs,
  clients,
  commande_lignes,
  commandes_fournisseurs,
  devis,
  devis_lignes,
  facture_lignes,
  factures,
  fournisseurs,
  membres,
  mesures_reglage,
  montres,
  mouvements_stock,
  paiements,
  photos,
  pieces,
  pieces_fournisseurs,
  prestations,
  reparation_statuts,
  reparations,
  temps_passes,
  tests_etancheite,
})

export type Database = (typeof AppSchema)['types']
