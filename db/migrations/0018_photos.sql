-- =====================================================================
-- 0018 — Photos (étape B7)
--
-- Les photos « réception » prouvent l'état de la montre au dépôt : le rôle
-- comptoir ne peut pas les supprimer (ni changer leur type pour contourner).
-- La clé du fichier suit toujours « atelier/réparation/photo.jpg » : l'app la
-- calcule hors-ligne, l'API signe l'envoi vers exactement cette clé.
-- =====================================================================

CREATE OR REPLACE FUNCTION photos_protection() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_role text;
BEGIN
  SELECT role INTO v_role FROM membres WHERE id = app_membre_id();
  IF v_role = 'comptoir' AND OLD.type = 'reception'
     AND (TG_OP = 'DELETE' OR NEW.type IS DISTINCT FROM OLD.type) THEN
    RAISE EXCEPTION 'Les photos de réception prouvent l''état de la montre au dépôt : seul l''atelier peut les retirer'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER photos_protection
  BEFORE UPDATE OR DELETE ON photos
  FOR EACH ROW EXECUTE FUNCTION photos_protection();

-- Clé cohérente avec l'atelier et la réparation de la ligne
ALTER TABLE photos ADD CONSTRAINT photos_cle_coherente
  CHECK (cle_s3 LIKE atelier_id::text || '/' || reparation_id::text || '/%') NOT VALID;
