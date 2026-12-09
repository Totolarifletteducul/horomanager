-- =====================================================================
-- 0010 — Portail client (lecture seule)
-- Le portail n'a accès à AUCUNE table : seulement à cette fonction, qui
-- renvoie le strict nécessaire pour un jeton donné. Pas de nom complet,
-- pas de téléphone, pas d'email. Le lien expire 180 jours après restitution.
-- =====================================================================

CREATE OR REPLACE FUNCTION statut_libelle(p_statut text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_statut
    WHEN 'recue'            THEN 'Montre reçue'
    WHEN 'diagnostic'       THEN 'Diagnostic en cours'
    WHEN 'devis_envoye'     THEN 'Devis envoyé'
    WHEN 'attente_pieces'   THEN 'En attente de pièces'
    WHEN 'en_reparation'    THEN 'En réparation'
    WHEN 'controle_qualite' THEN 'Contrôle qualité'
    WHEN 'prete'            THEN 'Prête à être retirée'
    WHEN 'rendue'           THEN 'Rendue'
    WHEN 'annulee'          THEN 'Rendue sans réparation'
    ELSE p_statut END
$$;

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
    'mesures_apres', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
               'position', x.position, 'marche_s_j', x.marche_s_j, 'amplitude_deg', x.amplitude_deg)
             ORDER BY x.position), '[]'::jsonb)
        FROM mesures_reglage x WHERE x.reparation_id = r.id AND x.moment = 'apres'),
    'etancheite', (
      SELECT jsonb_build_object('pression_bar', t.pression_bar, 'resultat', t.resultat)
        FROM tests_etancheite t WHERE t.reparation_id = r.id
       ORDER BY t.teste_le DESC LIMIT 1),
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
