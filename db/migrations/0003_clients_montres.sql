-- =====================================================================
-- 0003 — Clients et montres
-- Les clés étrangères composées (atelier_id, id) empêchent de relier une
-- montre d'un atelier à un client d'un autre atelier, même par erreur.
-- =====================================================================

CREATE TABLE clients (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id            uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  civilite              text,
  prenom                text,
  nom                   text NOT NULL,
  email                 text,
  telephone             text,
  adresse               text,
  code_postal           text,
  ville                 text,
  pays                  char(2),
  langue                text NOT NULL DEFAULT 'fr' CHECK (langue IN ('fr','de','it','en')),
  consentement_relances boolean NOT NULL DEFAULT false,
  notes                 text,
  anonymise_le          timestamptz,
  legacy_id             text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, id)
);
CREATE INDEX clients_atelier_nom   ON clients (atelier_id, lower(nom));
CREATE INDEX clients_atelier_tel   ON clients (atelier_id, telephone);
CREATE INDEX clients_atelier_email ON clients (atelier_id, lower(email));

CREATE TABLE montres (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id    uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  client_id     uuid NOT NULL,
  marque        text NOT NULL,
  modele        text,
  reference     text,
  numero_serie  text,
  calibre       text,
  annee         integer CHECK (annee BETWEEN 1700 AND 2100),
  notes         text,
  legacy_id     text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, id),
  FOREIGN KEY (atelier_id, client_id) REFERENCES clients (atelier_id, id)
);
CREATE INDEX montres_atelier_client ON montres (atelier_id, client_id);
CREATE INDEX montres_atelier_serie  ON montres (atelier_id, numero_serie);
