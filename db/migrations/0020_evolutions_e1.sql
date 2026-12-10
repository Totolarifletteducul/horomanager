-- =====================================================================
-- 0020 — Évolutions E1 (10.12.2026), demandées par Benjamin après la mise
-- en production :
--   1. mesures de réglage à 0 h et à 24 h (avant et après réparation) ;
--   2. réserve de marche : annoncée (sur la montre), mesurée avant / après ;
--   3. informations montrées au client (portail, bon de restitution) au choix
--      de l'atelier, réparation par réparation (rien par défaut) ;
--   4. une réparation annulée peut être rétablie, par le propriétaire seulement.
-- Le contrôle qualité « non applicable » et le catalogue des prestations ne
-- changent rien à la base (JSON du contrôle ; table prestations existante).
-- =====================================================================

-- 1. Mesures à 0 h (montre remontée) et à 24 h -----------------------------
ALTER TABLE mesures_reglage
  ADD COLUMN heure smallint NOT NULL DEFAULT 0 CHECK (heure IN (0, 24));
DROP INDEX IF EXISTS mesures_rep;
CREATE INDEX mesures_rep ON mesures_reglage (atelier_id, reparation_id, moment, heure);

-- 2. Réserve de marche (heures) ---------------------------------------------
ALTER TABLE montres
  ADD COLUMN reserve_marche_h numeric(5,1) CHECK (reserve_marche_h > 0 AND reserve_marche_h < 2000);
ALTER TABLE reparations
  ADD COLUMN reserve_avant_h numeric(5,1) CHECK (reserve_avant_h >= 0 AND reserve_avant_h < 2000),
  ADD COLUMN reserve_apres_h numeric(5,1) CHECK (reserve_apres_h >= 0 AND reserve_apres_h < 2000);

-- 3. Ce que le client voit (portail et bon de restitution) ------------------
ALTER TABLE reparations
  ADD COLUMN client_voit_mesures    boolean NOT NULL DEFAULT false,
  ADD COLUMN client_voit_etancheite boolean NOT NULL DEFAULT false,
  ADD COLUMN client_voit_reserve    boolean NOT NULL DEFAULT false;
-- Cases cochées d'avance à la réception : {"mesures": true, "etancheite": false, "reserve": true}
ALTER TABLE ateliers ADD COLUMN infos_client_defaut jsonb;

-- 4. Rétablir une réparation annulée : propriétaire seulement, avec commentaire
CREATE OR REPLACE FUNCTION reparations_retablissement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_role text;
BEGIN
  IF OLD.statut = 'annulee' AND NEW.statut IS DISTINCT FROM 'annulee' THEN
    -- Sans membre courant (maintenance par l'administrateur) : autorisé
    IF app_membre_id() IS NOT NULL THEN
      SELECT role INTO v_role FROM membres WHERE id = app_membre_id() AND atelier_id = OLD.atelier_id;
      IF v_role IS DISTINCT FROM 'proprietaire' THEN
        RAISE EXCEPTION 'Seul le propriétaire peut rétablir une réparation annulée'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
    IF NEW.statut = 'rendue' THEN
      RAISE EXCEPTION 'Une réparation annulée se rétablit dans un statut de travail, pas « rendue »'
        USING ERRCODE = 'check_violation';
    END IF;
    -- un commentaire NOUVEAU (pas celui, resté en place, de l'annulation)
    IF coalesce(btrim(NEW.commentaire_statut), '') = ''
       OR NEW.commentaire_statut IS NOT DISTINCT FROM OLD.commentaire_statut THEN
      RAISE EXCEPTION 'Rétablir une réparation annulée demande un commentaire (la raison)'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER reparations_retablissement
  BEFORE UPDATE OF statut ON reparations
  FOR EACH ROW EXECUTE FUNCTION reparations_retablissement();

-- 5. Portail : seulement ce que l'atelier a choisi de montrer ---------------
CREATE OR REPLACE FUNCTION portail_suivi(p_token uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r reparations%ROWTYPE;
  v jsonb;
BEGIN
  SELECT * INTO r FROM reparations WHERE public_token = p_token;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF r.date_rendue IS NOT NULL AND r.date_rendue < now() - interval '180 days' THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'numero',         r.numero,
    'marque',         m.marque,
    'modele',         m.modele,
    'statut',         r.statut,
    'statut_libelle', statut_libelle(r.statut),
    'date_reception', r.date_reception::date,
    'date_promise',   r.date_promise,
    'date_rendue',    r.date_rendue::date,
    'historique', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'statut', s.nouveau_statut,
               'libelle', statut_libelle(s.nouveau_statut),
               'date', s.created_at) ORDER BY s.created_at), '[]'::jsonb)
        FROM reparation_statuts s WHERE s.reparation_id = r.id),
    'devis', (
      SELECT jsonb_build_object('numero', d.numero, 'statut', d.statut,
                                'total_ttc_centimes', d.total_ttc_centimes, 'devise', a.devise)
        FROM devis d WHERE d.reparation_id = r.id AND d.statut <> 'brouillon'
       ORDER BY d.created_at DESC LIMIT 1),
    -- Mesures après réparation (la plus récente par position), si l'atelier les montre
    'mesures_apres', CASE WHEN r.client_voit_mesures THEN (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'position', x.position, 'marche_s_j', x.marche_s_j, 'amplitude_deg', x.amplitude_deg)
             ORDER BY x.position), '[]'::jsonb)
        FROM (SELECT DISTINCT ON (position) position, marche_s_j, amplitude_deg
                FROM mesures_reglage
               WHERE reparation_id = r.id AND moment = 'apres' AND heure = 0
               ORDER BY position, mesure_le DESC) x) ELSE '[]'::jsonb END,
    'mesures_apres_24h', CASE WHEN r.client_voit_mesures THEN (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'position', x.position, 'marche_s_j', x.marche_s_j, 'amplitude_deg', x.amplitude_deg)
             ORDER BY x.position), '[]'::jsonb)
        FROM (SELECT DISTINCT ON (position) position, marche_s_j, amplitude_deg
                FROM mesures_reglage
               WHERE reparation_id = r.id AND moment = 'apres' AND heure = 24
               ORDER BY position, mesure_le DESC) x) ELSE '[]'::jsonb END,
    'etancheite', CASE WHEN r.client_voit_etancheite THEN (
      SELECT jsonb_build_object('pression_bar', t.pression_bar, 'resultat', t.resultat)
        FROM tests_etancheite t WHERE t.reparation_id = r.id
       ORDER BY t.teste_le DESC LIMIT 1) END,
    'reserve', CASE WHEN r.client_voit_reserve AND r.reserve_apres_h IS NOT NULL THEN
      jsonb_build_object('mesuree_h', r.reserve_apres_h, 'annoncee_h', m.reserve_marche_h) END,
    'atelier', jsonb_build_object(
      'nom', a.nom, 'adresse', a.adresse, 'code_postal', a.code_postal, 'ville', a.ville,
      'telephone', a.telephone, 'email', a.email, 'horaires', a.horaires)
  ) INTO v
  FROM montres m, ateliers a
  WHERE m.id = r.montre_id AND a.id = r.atelier_id;

  RETURN v;
END $$;
REVOKE ALL ON FUNCTION portail_suivi(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION portail_suivi(uuid) TO portail_role;
