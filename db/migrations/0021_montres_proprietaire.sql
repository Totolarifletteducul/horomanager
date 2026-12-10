-- =====================================================================
-- 0021 — Étape E2 : changer le propriétaire d'une montre
-- =====================================================================
-- Montre saisie sous le mauvais client, ou vendue / donnée : le propriétaire
-- de l'atelier la déplace vers un autre client, avec son historique.
--  * seul le propriétaire de l'atelier change le client d'une montre ou d'une
--    réparation ;
--  * une réparation terminée (rendue, annulée) ou qui a une facture émise reste
--    au nom de l'ancien client (factures et comptabilité inchangées) ;
--  * le client d'une réparation déplacée est celui de sa montre.
-- La suppression d'une montre reste réservée au propriétaire (API) et refusée
-- par la base dès qu'elle a une réparation (clé étrangère de reparations).
-- Sans membre courant (maintenance par l'administrateur) : tout est autorisé.
-- =====================================================================

CREATE OR REPLACE FUNCTION app_membre_est_proprietaire(p_atelier uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_membre_id() IS NULL
      OR EXISTS (SELECT 1 FROM membres WHERE id = app_membre_id() AND atelier_id = p_atelier AND role = 'proprietaire')
$$;

-- Montre : changer de client ---------------------------------------------
CREATE OR REPLACE FUNCTION montres_changement_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_membre_est_proprietaire(OLD.atelier_id) THEN
    RAISE EXCEPTION 'Seul le propriétaire peut changer le propriétaire d''une montre'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER montres_changement_client
  BEFORE UPDATE OF client_id ON montres
  FOR EACH ROW WHEN (OLD.client_id IS DISTINCT FROM NEW.client_id)
  EXECUTE FUNCTION montres_changement_client();

-- Réparation : suivre sa montre (seulement si encore en cours) ------------
CREATE OR REPLACE FUNCTION reparations_changement_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_membre_est_proprietaire(OLD.atelier_id) THEN
    RAISE EXCEPTION 'Seul le propriétaire peut changer le client d''une réparation'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- l'administrateur (sans membre) peut tout corriger
  IF app_membre_id() IS NULL THEN
    RETURN NEW;
  END IF;
  IF OLD.statut IN ('rendue', 'annulee') THEN
    RAISE EXCEPTION 'Réparation % terminée : elle reste au nom de l''ancien client', coalesce(OLD.numero, '')
      USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM factures f WHERE f.reparation_id = OLD.id AND f.statut = 'emise') THEN
    RAISE EXCEPTION 'Réparation % facturée : elle reste au nom de l''ancien client', coalesce(OLD.numero, '')
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.client_id IS DISTINCT FROM (SELECT m.client_id FROM montres m WHERE m.id = NEW.montre_id) THEN
    RAISE EXCEPTION 'Le client d''une réparation déplacée doit être celui de sa montre'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER reparations_changement_client
  BEFORE UPDATE OF client_id ON reparations
  FOR EACH ROW WHEN (OLD.client_id IS DISTINCT FROM NEW.client_id)
  EXECUTE FUNCTION reparations_changement_client();
