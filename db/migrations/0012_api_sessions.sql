-- =====================================================================
-- 0012 — Sessions de l'API, réinitialisation du mot de passe,
--        limitation des tentatives (étape A3)
-- Comme pour les utilisateurs : aucun accès direct aux tables, seulement
-- via des fonctions SECURITY DEFINER. On ne stocke que des empreintes
-- (SHA-256) des jetons, jamais les jetons eux-mêmes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Sessions : un jeton de rafraîchissement par appareil connecté.
-- Il est remplacé à chaque utilisation (rotation). Si un ancien jeton
-- resservait, c'est qu'il a été volé : toutes les sessions sont fermées.
-- ---------------------------------------------------------------------
CREATE TABLE sessions_api (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur_id  uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  atelier_id      uuid NOT NULL REFERENCES ateliers(id) ON DELETE CASCADE,
  membre_id       uuid NOT NULL REFERENCES membres(id) ON DELETE CASCADE,
  jeton_hash      text NOT NULL UNIQUE,
  expire_le       timestamptz NOT NULL,
  revoque_le      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_api_utilisateur ON sessions_api (utilisateur_id);
ALTER TABLE sessions_api ENABLE ROW LEVEL SECURITY;   -- aucune politique : pas d'accès direct

CREATE OR REPLACE FUNCTION auth_session_creer(
  p_utilisateur uuid, p_atelier uuid, p_membre uuid, p_hash text, p_expire timestamptz)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
BEGIN
  -- Le membre doit être actif et appartenir à cet utilisateur et cet atelier
  IF NOT EXISTS (SELECT 1 FROM membres m JOIN utilisateurs u ON u.id = m.utilisateur_id
                  WHERE m.id = p_membre AND m.atelier_id = p_atelier
                    AND m.utilisateur_id = p_utilisateur AND m.actif AND u.actif) THEN
    RAISE EXCEPTION 'Membre inactif ou invalide' USING ERRCODE = 'insufficient_privilege';
  END IF;
  INSERT INTO sessions_api (utilisateur_id, atelier_id, membre_id, jeton_hash, expire_le)
  VALUES (p_utilisateur, p_atelier, p_membre, p_hash, p_expire)
  RETURNING id INTO v_id;
  -- Ménage : sessions expirées depuis plus de 30 jours
  DELETE FROM sessions_api WHERE expire_le < now() - interval '30 days';
  RETURN v_id;
END $$;

-- Utilise un jeton de rafraîchissement : le révoque et renvoie la session
-- (avec le rôle à jour). Ne renvoie rien si le jeton est invalide.
CREATE OR REPLACE FUNCTION auth_session_utiliser(p_hash text)
RETURNS TABLE (utilisateur_id uuid, atelier_id uuid, membre_id uuid, role text,
               prenom text, nom text, nom_affiche text, atelier_nom text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s sessions_api%ROWTYPE;
BEGIN
  SELECT * INTO s FROM sessions_api WHERE jeton_hash = p_hash FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF s.revoque_le IS NOT NULL THEN
    -- Jeton déjà utilisé : probable vol. On ferme toutes les sessions de la personne.
    UPDATE sessions_api SET revoque_le = now()
     WHERE sessions_api.utilisateur_id = s.utilisateur_id AND revoque_le IS NULL;
    RETURN;
  END IF;
  UPDATE sessions_api SET revoque_le = now() WHERE id = s.id;
  IF s.expire_le < now() THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT u.id, m.atelier_id, m.id, m.role, u.prenom, u.nom, m.nom_affiche, a.nom
      FROM membres m
      JOIN utilisateurs u ON u.id = m.utilisateur_id
      JOIN ateliers a ON a.id = m.atelier_id
     WHERE m.id = s.membre_id AND m.actif AND u.actif;
END $$;

CREATE OR REPLACE FUNCTION auth_session_revoquer(p_hash text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE sessions_api SET revoque_le = now() WHERE jeton_hash = p_hash AND revoque_le IS NULL
$$;

CREATE OR REPLACE FUNCTION auth_sessions_revoquer_utilisateur(p_utilisateur uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE sessions_api SET revoque_le = now() WHERE utilisateur_id = p_utilisateur AND revoque_le IS NULL
$$;

-- ---------------------------------------------------------------------
-- Réinitialisation du mot de passe : lien à usage unique, valable 1 heure.
-- ---------------------------------------------------------------------
CREATE TABLE reinitialisations_mdp (
  jeton_hash      text PRIMARY KEY,
  utilisateur_id  uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  expire_le       timestamptz NOT NULL,
  utilise_le      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE reinitialisations_mdp ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION auth_reinit_creer(p_utilisateur uuid, p_hash text, p_expire timestamptz)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Un seul lien valable à la fois
  UPDATE reinitialisations_mdp SET utilise_le = now()
   WHERE utilisateur_id = p_utilisateur AND utilise_le IS NULL;
  INSERT INTO reinitialisations_mdp (jeton_hash, utilisateur_id, expire_le)
  VALUES (p_hash, p_utilisateur, p_expire);
  DELETE FROM reinitialisations_mdp WHERE expire_le < now() - interval '7 days';
END $$;

-- Consomme un lien : renvoie l'utilisateur s'il est valable, sinon NULL.
CREATE OR REPLACE FUNCTION auth_reinit_consommer(p_hash text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_utilisateur uuid;
BEGIN
  UPDATE reinitialisations_mdp r SET utilise_le = now()
   WHERE r.jeton_hash = p_hash AND r.utilise_le IS NULL AND r.expire_le > now()
     AND EXISTS (SELECT 1 FROM utilisateurs u WHERE u.id = r.utilisateur_id AND u.actif)
  RETURNING r.utilisateur_id INTO v_utilisateur;
  RETURN v_utilisateur;
END $$;

-- ---------------------------------------------------------------------
-- Limitation des requêtes (anti force brute, anti aspiration du portail).
-- Clés du type « login-ip:1.2.3.4 », « login-email:<empreinte> », « suivi-ip:… ».
-- ---------------------------------------------------------------------
CREATE TABLE api_limites (
  cle  text NOT NULL,
  le   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX api_limites_cle_le ON api_limites (cle, le);
ALTER TABLE api_limites ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION api_limite_compter(p_cle text, p_fenetre_secondes integer)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::integer FROM api_limites
   WHERE cle = p_cle AND le > now() - make_interval(secs => p_fenetre_secondes)
$$;

CREATE OR REPLACE FUNCTION api_limite_noter(p_cle text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO api_limites (cle) VALUES (p_cle);
  -- Ménage de temps en temps (1 fois sur 100)
  IF random() < 0.01 THEN
    DELETE FROM api_limites WHERE le < now() - interval '1 day';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION api_limite_effacer(p_cle text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM api_limites WHERE cle = p_cle
$$;

-- ---------------------------------------------------------------------
-- Droits : uniquement l'API (horo_api)
-- ---------------------------------------------------------------------
REVOKE ALL ON FUNCTION auth_session_creer(uuid, uuid, uuid, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_session_utiliser(text)                     FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_session_revoquer(text)                     FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_sessions_revoquer_utilisateur(uuid)        FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_reinit_creer(uuid, text, timestamptz)      FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_reinit_consommer(text)                     FROM PUBLIC;
REVOKE ALL ON FUNCTION api_limite_compter(text, integer)               FROM PUBLIC;
REVOKE ALL ON FUNCTION api_limite_noter(text)                          FROM PUBLIC;
REVOKE ALL ON FUNCTION api_limite_effacer(text)                        FROM PUBLIC;

GRANT EXECUTE ON FUNCTION auth_session_creer(uuid, uuid, uuid, text, timestamptz) TO horo_api;
GRANT EXECUTE ON FUNCTION auth_session_utiliser(text)                  TO horo_api;
GRANT EXECUTE ON FUNCTION auth_session_revoquer(text)                  TO horo_api;
GRANT EXECUTE ON FUNCTION auth_sessions_revoquer_utilisateur(uuid)     TO horo_api;
GRANT EXECUTE ON FUNCTION auth_reinit_creer(uuid, text, timestamptz)   TO horo_api;
GRANT EXECUTE ON FUNCTION auth_reinit_consommer(text)                  TO horo_api;
GRANT EXECUTE ON FUNCTION api_limite_compter(text, integer)            TO horo_api;
GRANT EXECUTE ON FUNCTION api_limite_noter(text)                       TO horo_api;
GRANT EXECUTE ON FUNCTION api_limite_effacer(text)                     TO horo_api;
