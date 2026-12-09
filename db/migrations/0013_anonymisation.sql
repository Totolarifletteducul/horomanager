-- =====================================================================
-- 0013 — Anonymisation d'un client (RGPD / nLPD, étape B2)
--
-- Efface les données personnelles du client mais garde la fiche (anonyme),
-- ses montres, réparations, devis et factures : la comptabilité doit être
-- conservée 10 ans. Efface aussi ces données du journal d'audit, qui garde
-- une copie de chaque modification d'un client.
-- Appelée par l'API (propriétaire uniquement), dans le contexte de l'atelier.
-- =====================================================================

CREATE OR REPLACE FUNCTION anonymiser_client(p_client uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_atelier  uuid := app_atelier_id();
  v_champs   text[] := ARRAY['civilite', 'prenom', 'nom', 'email', 'telephone',
                             'adresse', 'code_postal', 'ville', 'notes'];
BEGIN
  IF v_atelier IS NULL THEN
    RAISE EXCEPTION 'Atelier non défini' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE clients
     SET civilite = NULL, prenom = NULL, nom = 'Client anonymisé', email = NULL,
         telephone = NULL, adresse = NULL, code_postal = NULL, ville = NULL,
         notes = NULL, consentement_relances = false, anonymise_le = now()
   WHERE id = p_client AND atelier_id = v_atelier AND anonymise_le IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Client introuvable ou déjà anonymisé' USING ERRCODE = 'no_data_found';
  END IF;

  -- Le journal d'audit garde l'opération (qui, quand) mais plus les données
  UPDATE audit_log
     SET avant = CASE WHEN avant IS NULL THEN NULL ELSE avant - v_champs END,
         apres = CASE WHEN apres IS NULL THEN NULL ELSE apres - v_champs END
   WHERE atelier_id = v_atelier AND table_nom = 'clients' AND enregistrement_id = p_client;
END $$;

REVOKE ALL ON FUNCTION anonymiser_client(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION anonymiser_client(uuid) TO horo_api;
