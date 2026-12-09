-- =====================================================================
-- 0008 — Journal d'audit des actions sensibles
-- =====================================================================

CREATE TABLE audit_log (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  atelier_id         uuid,
  membre_id          uuid,
  action             text NOT NULL,          -- INSERT, UPDATE, DELETE
  table_nom          text NOT NULL,
  enregistrement_id  uuid,
  avant              jsonb,
  apres              jsonb,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_atelier_date ON audit_log (atelier_id, created_at DESC);

CREATE OR REPLACE FUNCTION audit_ecrire() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO audit_log (atelier_id, membre_id, action, table_nom, enregistrement_id, avant, apres)
  VALUES (
    CASE WHEN TG_OP = 'DELETE' THEN OLD.atelier_id ELSE NEW.atelier_id END,
    app_membre_id(),
    TG_OP,
    TG_TABLE_NAME,
    CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END
  );
  RETURN NULL;
END $$;

-- Tables suivies : tout changement (création, modification, suppression)
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON factures  FOR EACH ROW EXECUTE FUNCTION audit_ecrire();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON avoirs    FOR EACH ROW EXECUTE FUNCTION audit_ecrire();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON paiements FOR EACH ROW EXECUTE FUNCTION audit_ecrire();
CREATE TRIGGER audit AFTER INSERT OR UPDATE OR DELETE ON devis     FOR EACH ROW EXECUTE FUNCTION audit_ecrire();
CREATE TRIGGER audit AFTER UPDATE OR DELETE ON clients             FOR EACH ROW EXECUTE FUNCTION audit_ecrire();
CREATE TRIGGER audit AFTER UPDATE OR DELETE ON membres             FOR EACH ROW EXECUTE FUNCTION audit_ecrire();
CREATE TRIGGER audit AFTER DELETE ON reparations                   FOR EACH ROW EXECUTE FUNCTION audit_ecrire();
CREATE TRIGGER audit AFTER DELETE ON photos                        FOR EACH ROW EXECUTE FUNCTION audit_ecrire();
CREATE TRIGGER audit AFTER UPDATE OF prix_achat_centimes, prix_vente_centimes OR DELETE ON pieces
  FOR EACH ROW EXECUTE FUNCTION audit_ecrire();
