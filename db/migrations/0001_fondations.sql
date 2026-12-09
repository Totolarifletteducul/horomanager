-- =====================================================================
-- 0001 — Fondations : rôles, fonctions utilitaires, compteurs
-- HoroManager Pro
-- =====================================================================
-- Rôles (sans mot de passe ici : le script d'init ou l'admin du serveur
-- les active avec ALTER ROLE ... LOGIN PASSWORD ...).
--   horo_api       : utilisé par l'API. Soumis à la RLS (jamais propriétaire).
--   powersync_role : utilisé par PowerSync pour lire et répliquer.
--   portail_role   : utilisé par la page publique de suivi. Aucun accès aux tables.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'horo_api') THEN
    CREATE ROLE horo_api NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'powersync_role') THEN
    CREATE ROLE powersync_role NOLOGIN REPLICATION BYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'portail_role') THEN
    CREATE ROLE portail_role NOLOGIN;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO horo_api, powersync_role, portail_role;

-- Contexte de la requête, posé par l'API au début de chaque transaction :
--   SELECT set_config('app.atelier_id', '<uuid>', true);
--   SELECT set_config('app.membre_id',  '<uuid>', true);
CREATE OR REPLACE FUNCTION app_atelier_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.atelier_id', true), '')::uuid
$$;

CREATE OR REPLACE FUNCTION app_membre_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.membre_id', true), '')::uuid
$$;

-- Mise à jour automatique de updated_at
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- Compteurs de numérotation : un par atelier, par type de document et par année.
-- La ligne est verrouillée pendant la transaction : deux postes ne peuvent pas
-- obtenir le même numéro, et un rollback ne laisse pas de trou.
CREATE TABLE compteurs (
  atelier_id uuid    NOT NULL,
  type       text    NOT NULL CHECK (type IN ('reparation','devis','facture','avoir','commande')),
  annee      integer NOT NULL,
  dernier    integer NOT NULL,
  PRIMARY KEY (atelier_id, type, annee)
);
ALTER TABLE compteurs ENABLE ROW LEVEL SECURITY;  -- aucun accès direct : passer par prochain_numero()

CREATE OR REPLACE FUNCTION prochain_numero(p_atelier uuid, p_type text, p_annee integer)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  n integer;
BEGIN
  INSERT INTO compteurs (atelier_id, type, annee, dernier)
  VALUES (p_atelier, p_type, p_annee, 1)
  ON CONFLICT (atelier_id, type, annee)
  DO UPDATE SET dernier = compteurs.dernier + 1
  RETURNING dernier INTO n;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION prochain_numero(uuid, text, integer) FROM PUBLIC;
