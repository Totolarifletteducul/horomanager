-- =====================================================================
-- 0002 — Ateliers, utilisateurs, membres, fonctions de connexion
-- =====================================================================

CREATE TABLE ateliers (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom                  text NOT NULL,
  adresse              text,
  code_postal          text,
  ville                text,
  pays                 char(2) NOT NULL DEFAULT 'CH',
  devise               char(3) NOT NULL DEFAULT 'CHF' CHECK (devise IN ('CHF','EUR')),
  taux_tva             numeric(5,2) NOT NULL DEFAULT 8.1,
  fuseau_horaire       text NOT NULL DEFAULT 'Europe/Zurich',
  telephone            text,
  email                text,
  site_web             text,
  horaires             text,
  mentions_legales     text,
  logo_cle_s3          text,
  prefixe_reparation   text NOT NULL DEFAULT 'R',
  prefixe_devis        text NOT NULL DEFAULT 'D',
  prefixe_facture      text NOT NULL DEFAULT 'F',
  prefixe_avoir        text NOT NULL DEFAULT 'A',
  prefixe_commande     text NOT NULL DEFAULT 'C',
  delai_alerte_jours   integer NOT NULL DEFAULT 7,
  garantie_mois_defaut integer NOT NULL DEFAULT 12,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- Numéro lisible : R-2026-0001, F-2026-0001...
CREATE OR REPLACE FUNCTION formater_numero(p_atelier uuid, p_type text, p_date timestamptz)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_prefixe text;
  v_annee   integer := extract(year FROM coalesce(p_date, now()))::integer;
BEGIN
  SELECT CASE p_type
           WHEN 'reparation' THEN prefixe_reparation
           WHEN 'devis'      THEN prefixe_devis
           WHEN 'facture'    THEN prefixe_facture
           WHEN 'avoir'      THEN prefixe_avoir
           WHEN 'commande'   THEN prefixe_commande
         END
    INTO v_prefixe
    FROM ateliers WHERE id = p_atelier;
  IF v_prefixe IS NULL THEN
    RAISE EXCEPTION 'Atelier % introuvable pour la numérotation', p_atelier;
  END IF;
  RETURN v_prefixe || '-' || v_annee || '-'
         || lpad(prochain_numero(p_atelier, p_type, v_annee)::text, 4, '0');
END $$;
REVOKE ALL ON FUNCTION formater_numero(uuid, text, timestamptz) FROM PUBLIC;

-- Utilisateurs : globaux (une personne peut travailler pour plusieurs ateliers).
-- Jamais lus directement par l'API : uniquement via les fonctions auth_*.
CREATE TABLE utilisateurs (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email               text NOT NULL,
  mot_de_passe_hash   text NOT NULL,          -- argon2id
  prenom              text,
  nom                 text,
  actif               boolean NOT NULL DEFAULT true,
  derniere_connexion  timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX utilisateurs_email_unique ON utilisateurs (lower(email));

CREATE TABLE membres (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id      uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  utilisateur_id  uuid NOT NULL REFERENCES utilisateurs(id),
  role            text NOT NULL CHECK (role IN ('proprietaire','horloger','comptoir')),
  nom_affiche     text NOT NULL,
  actif           boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, utilisateur_id),
  UNIQUE (atelier_id, id)
);

-- ---------------------------------------------------------------------
-- Fonctions de connexion (SECURITY DEFINER : seules portes d'accès aux
-- utilisateurs pour l'API).
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION auth_utilisateur_par_email(p_email text)
RETURNS TABLE (id uuid, mot_de_passe_hash text, actif boolean, prenom text, nom text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.id, u.mot_de_passe_hash, u.actif, u.prenom, u.nom
    FROM utilisateurs u
   WHERE lower(u.email) = lower(p_email)
$$;

CREATE OR REPLACE FUNCTION auth_ateliers_utilisateur(p_utilisateur uuid)
RETURNS TABLE (atelier_id uuid, atelier_nom text, membre_id uuid, role text, nom_affiche text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT a.id, a.nom, m.id, m.role, m.nom_affiche
    FROM membres m
    JOIN ateliers a ON a.id = m.atelier_id
   WHERE m.utilisateur_id = p_utilisateur
     AND m.actif
   ORDER BY a.nom
$$;

CREATE OR REPLACE FUNCTION auth_noter_connexion(p_utilisateur uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE utilisateurs SET derniere_connexion = now() WHERE id = p_utilisateur
$$;

CREATE OR REPLACE FUNCTION auth_changer_mot_de_passe(p_utilisateur uuid, p_hash text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE utilisateurs SET mot_de_passe_hash = p_hash, updated_at = now() WHERE id = p_utilisateur
$$;

REVOKE ALL ON FUNCTION auth_utilisateur_par_email(text)               FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_ateliers_utilisateur(uuid)                FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_noter_connexion(uuid)                     FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_changer_mot_de_passe(uuid, text)          FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_utilisateur_par_email(text)            TO horo_api;
GRANT EXECUTE ON FUNCTION auth_ateliers_utilisateur(uuid)             TO horo_api;
GRANT EXECUTE ON FUNCTION auth_noter_connexion(uuid)                  TO horo_api;
GRANT EXECUTE ON FUNCTION auth_changer_mot_de_passe(uuid, text)       TO horo_api;
