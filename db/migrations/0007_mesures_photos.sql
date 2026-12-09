-- =====================================================================
-- 0007 — Mesures de réglage, tests d'étanchéité, photos
-- =====================================================================

-- Positions : CH cadran haut, CB cadran bas, PH pendant haut,
--             PB pendant bas, PG pendant gauche, PD pendant droite.
CREATE TABLE mesures_reglage (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id        uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  reparation_id     uuid NOT NULL,
  moment            text NOT NULL CHECK (moment IN ('avant','apres')),
  position          text NOT NULL CHECK (position IN ('CH','CB','PH','PB','PG','PD')),
  marche_s_j        numeric(6,1),
  amplitude_deg     integer CHECK (amplitude_deg BETWEEN 0 AND 400),
  defaut_repere_ms  numeric(4,1) CHECK (defaut_repere_ms >= 0),
  instrument        text,
  membre_id         uuid,
  mesure_le         timestamptz NOT NULL DEFAULT now(),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (atelier_id, reparation_id) REFERENCES reparations (atelier_id, id),
  FOREIGN KEY (atelier_id, membre_id)     REFERENCES membres (atelier_id, id)
);
CREATE INDEX mesures_rep ON mesures_reglage (atelier_id, reparation_id, moment);

CREATE TABLE tests_etancheite (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id     uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  reparation_id  uuid NOT NULL,
  pression_bar   numeric(4,1) NOT NULL CHECK (pression_bar > 0),
  resultat       text NOT NULL CHECK (resultat IN ('ok','echec')),
  methode        text,
  note           text,
  teste_le       timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (atelier_id, reparation_id) REFERENCES reparations (atelier_id, id)
);

-- Photos : seule la clé du fichier dans le stockage S3 est en base.
CREATE TABLE photos (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id     uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  reparation_id  uuid NOT NULL,
  cle_s3         text NOT NULL CHECK (length(cle_s3) <= 500 AND cle_s3 !~ '^data:'),
  type           text NOT NULL DEFAULT 'autre' CHECK (type IN ('reception','diagnostic','apres','piece','autre')),
  legende        text,
  taille_octets  integer CHECK (taille_octets >= 0),
  largeur        integer,
  hauteur        integer,
  membre_id      uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (atelier_id, reparation_id) REFERENCES reparations (atelier_id, id),
  FOREIGN KEY (atelier_id, membre_id)     REFERENCES membres (atelier_id, id)
);
CREATE INDEX photos_rep ON photos (atelier_id, reparation_id);
