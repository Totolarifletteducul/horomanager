-- =====================================================================
-- 0011 — Publication pour PowerSync (réplication logique)
-- Exige wal_level = logical (réglé dans docker-compose.yml).
-- Exclus volontairement : utilisateurs (mots de passe), audit_log, compteurs.
-- =====================================================================

CREATE PUBLICATION powersync FOR TABLE
  ateliers, membres, clients, montres, prestations,
  reparations, reparation_statuts, temps_passes,
  devis, devis_lignes, factures, facture_lignes, avoirs, avoir_lignes, paiements,
  fournisseurs, pieces, mouvements_stock, commandes_fournisseurs, commande_lignes,
  mesures_reglage, tests_etancheite, photos;
