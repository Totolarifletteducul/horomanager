-- =====================================================================
-- 0019 — Emails aux clients : relances « montre prête » et avis de
-- changement de statut (étape B9). Envoyés par le conteneur « taches »
-- (api/bin/taches.php, toutes les 5 minutes).
--
-- Réglages par atelier :
--   relances_actives : relances de retrait (montre prête non retirée)
--   relances_jours   : après combien de jours, ex. '7,30,90'
--   emails_statut    : avis « devis prêt » et « montre prête »
-- Relances : seulement si le client a donné son consentement et a un email.
-- « Jamais deux fois » : nb_relances est augmenté dans la même transaction
-- que l'envoi ; une 2e exécution simultanée ne voit plus la réparation.
-- =====================================================================

ALTER TABLE ateliers
  ADD COLUMN relances_actives boolean NOT NULL DEFAULT true,
  ADD COLUMN relances_jours   text    NOT NULL DEFAULT '7,30,90' CHECK (relances_jours ~ '^\s*\d{1,3}(\s*,\s*\d{1,3}){0,5}\s*$'),
  ADD COLUMN emails_statut    boolean NOT NULL DEFAULT false;

-- File des avis de statut (côté serveur seulement : pas synchronisée)
CREATE TABLE emails_file (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id     uuid NOT NULL REFERENCES ateliers(id),
  reparation_id  uuid NOT NULL,
  type           text NOT NULL CHECK (type IN ('devis_pret', 'montre_prete')),
  cree_le        timestamptz NOT NULL DEFAULT now(),
  envoye_le      timestamptz,
  tentatives     integer NOT NULL DEFAULT 0,
  erreur         text,
  FOREIGN KEY (atelier_id, reparation_id) REFERENCES reparations (atelier_id, id)
);
CREATE INDEX emails_file_a_envoyer ON emails_file (cree_le) WHERE envoye_le IS NULL;
ALTER TABLE emails_file ENABLE ROW LEVEL SECURITY;   -- aucune politique : invisible sauf via les fonctions ci-dessous

-- Mise en file à la source (triggers), si l'atelier a activé les avis
CREATE OR REPLACE FUNCTION emails_statut_reparation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.statut = 'prete' AND OLD.statut IS DISTINCT FROM 'prete'
     AND EXISTS (SELECT 1 FROM ateliers a WHERE a.id = NEW.atelier_id AND a.emails_statut) THEN
    INSERT INTO emails_file (atelier_id, reparation_id, type) VALUES (NEW.atelier_id, NEW.id, 'montre_prete');
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER emails_statut_reparation AFTER UPDATE OF statut ON reparations
  FOR EACH ROW EXECUTE FUNCTION emails_statut_reparation();

CREATE OR REPLACE FUNCTION emails_statut_devis() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.statut = 'envoye' AND OLD.statut = 'brouillon'
     AND EXISTS (SELECT 1 FROM ateliers a WHERE a.id = NEW.atelier_id AND a.emails_statut) THEN
    INSERT INTO emails_file (atelier_id, reparation_id, type) VALUES (NEW.atelier_id, NEW.reparation_id, 'devis_pret');
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER emails_statut_devis AFTER UPDATE OF statut ON devis
  FOR EACH ROW EXECUTE FUNCTION emails_statut_devis();

-- Ce qu'il faut pour écrire l'email (client, montre, atelier, lien de suivi)
CREATE OR REPLACE VIEW emails_contexte AS
SELECT r.id AS reparation_id, r.atelier_id, r.numero, r.public_token, r.date_promise,
       c.email, c.prenom, c.nom, c.langue, c.consentement_relances,
       m.marque, m.modele,
       a.nom AS atelier, a.adresse, a.code_postal, a.ville, a.telephone, a.email AS atelier_email, a.horaires,
       (SELECT d.total_ttc_centimes FROM devis d WHERE d.reparation_id = r.id AND d.statut = 'envoye' ORDER BY d.created_at DESC LIMIT 1) AS devis_total,
       a.devise
  FROM reparations r
  JOIN clients c  ON c.id = r.client_id
  JOIN montres m  ON m.id = r.montre_id
  JOIN ateliers a ON a.id = r.atelier_id;
REVOKE ALL ON emails_contexte FROM PUBLIC;

/** Prend le prochain avis de statut à envoyer (verrouillé jusqu'à la fin de la transaction). */
CREATE OR REPLACE FUNCTION emails_prendre() RETURNS TABLE (email_id uuid, type text, contexte jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  SELECT f.id, f.type, to_jsonb(x)
    FROM emails_file f JOIN emails_contexte x ON x.reparation_id = f.reparation_id
   WHERE f.envoye_le IS NULL AND f.tentatives < 5
   ORDER BY f.cree_le
   LIMIT 1
   FOR UPDATE OF f SKIP LOCKED;
END $$;

CREATE OR REPLACE FUNCTION emails_terminer(p_id uuid, p_erreur text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE emails_file
     SET envoye_le = CASE WHEN p_erreur IS NULL THEN now() END,
         tentatives = tentatives + 1, erreur = p_erreur
   WHERE id = p_id;
END $$;

/**
 * Prend la prochaine relance due (une réparation « prête » depuis assez de
 * jours pour la relance suivante) et augmente nb_relances. À appeler dans
 * une transaction : si l'envoi échoue, on annule et rien n'est compté.
 */
CREATE OR REPLACE FUNCTION relance_prendre(p_maintenant timestamptz DEFAULT now())
RETURNS TABLE (reparation_id uuid, numero_relance integer, jours integer, contexte jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v record;
BEGIN
  FOR v IN
    SELECT r.id, r.nb_relances, a.relances_jours,
           floor(extract(epoch FROM (p_maintenant - (SELECT max(s.created_at) FROM reparation_statuts s
                                                     WHERE s.reparation_id = r.id AND s.nouveau_statut = 'prete'))) / 86400)::integer AS depuis
      FROM reparations r
      JOIN ateliers a ON a.id = r.atelier_id
      JOIN clients c  ON c.id = r.client_id
     WHERE r.statut = 'prete' AND a.relances_actives AND c.consentement_relances
       AND c.email IS NOT NULL AND c.anonymise_le IS NULL
     ORDER BY r.id
     FOR UPDATE OF r SKIP LOCKED
  LOOP
    CONTINUE WHEN v.depuis IS NULL;
    DECLARE
      seuils integer[] := (SELECT array_agg(trim(x)::integer ORDER BY trim(x)::integer) FROM unnest(string_to_array(v.relances_jours, ',')) x);
    BEGIN
      CONTINUE WHEN v.nb_relances >= coalesce(array_length(seuils, 1), 0);
      CONTINUE WHEN v.depuis < seuils[v.nb_relances + 1];
      UPDATE reparations SET nb_relances = v.nb_relances + 1, relance_envoyee_le = p_maintenant WHERE id = v.id;
      RETURN QUERY SELECT v.id, v.nb_relances + 1, v.depuis, to_jsonb(x) FROM emails_contexte x WHERE x.reparation_id = v.id;
      RETURN;
    END;
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION emails_prendre(), emails_terminer(uuid, text), relance_prendre(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION emails_prendre(), emails_terminer(uuid, text), relance_prendre(timestamptz) TO horo_api;
