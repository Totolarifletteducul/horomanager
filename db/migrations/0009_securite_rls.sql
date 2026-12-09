-- =====================================================================
-- 0009 — Sécurité : Row Level Security, droits, triggers updated_at
-- Règle : l'API ne voit et n'écrit QUE les lignes de l'atelier posé dans
-- app.atelier_id. Sans ce paramètre, elle ne voit rien.
-- =====================================================================

DO $$
DECLARE
  t text;
  tables_crud text[] := ARRAY[
    'membres','clients','montres','prestations','reparations','temps_passes',
    'devis','devis_lignes','factures','facture_lignes','avoirs','avoir_lignes','paiements',
    'fournisseurs','pieces','commandes_fournisseurs','commande_lignes',
    'mesures_reglage','tests_etancheite','photos'];
  tables_journal text[] := ARRAY['reparation_statuts','mouvements_stock'];
BEGIN
  -- Tables métier : lecture / écriture limitées à l'atelier courant
  FOREACH t IN ARRAY tables_crud LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY isolation_atelier ON %I USING (atelier_id = app_atelier_id()) WITH CHECK (atelier_id = app_atelier_id())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO horo_api', t);
    EXECUTE format('GRANT SELECT ON %I TO powersync_role', t);
  END LOOP;

  -- Journaux : on ajoute, on ne modifie pas
  FOREACH t IN ARRAY tables_journal LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY isolation_atelier ON %I USING (atelier_id = app_atelier_id()) WITH CHECK (atelier_id = app_atelier_id())', t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO horo_api', t);
    EXECUTE format('GRANT SELECT ON %I TO powersync_role', t);
  END LOOP;

  -- updated_at automatique sur toutes les tables qui ont cette colonne
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
      JOIN information_schema.tables tb ON tb.table_name = c.table_name AND tb.table_schema = c.table_schema
     WHERE c.table_schema = 'public' AND c.column_name = 'updated_at' AND tb.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('CREATE TRIGGER zz_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t);
  END LOOP;
END $$;

-- Atelier : on ne voit et ne modifie que le sien
ALTER TABLE ateliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolation_atelier ON ateliers USING (id = app_atelier_id()) WITH CHECK (id = app_atelier_id());
GRANT SELECT, UPDATE ON ateliers TO horo_api;
GRANT SELECT ON ateliers TO powersync_role;

-- Utilisateurs : aucun accès direct (fonctions auth_* uniquement)
ALTER TABLE utilisateurs ENABLE ROW LEVEL SECURITY;

-- Audit : lecture seule, limitée à l'atelier
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolation_atelier ON audit_log USING (atelier_id = app_atelier_id());
GRANT SELECT ON audit_log TO horo_api;

-- Vues de stock (elles respectent la RLS grâce à security_invoker)
GRANT SELECT ON stock_pieces, stock_disponible TO horo_api;

-- Le portail n'a accès à aucune table
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM portail_role;
