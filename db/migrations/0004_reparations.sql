-- =====================================================================
-- 0004 — Prestations, réparations, historique des statuts, temps passés
-- =====================================================================

CREATE TABLE prestations (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id     uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  libelle        text NOT NULL,
  description    text,
  prix_centimes  integer NOT NULL DEFAULT 0 CHECK (prix_centimes >= 0),   -- prix HT
  temps_minutes  integer CHECK (temps_minutes >= 0),
  garantie_mois  integer CHECK (garantie_mois >= 0),
  actif          boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, id)
);

CREATE TABLE reparations (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id             uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  numero                 text,                          -- attribué par le serveur
  montre_id              uuid NOT NULL,
  client_id              uuid NOT NULL,
  statut                 text NOT NULL DEFAULT 'recue' CHECK (statut IN (
                           'recue','diagnostic','devis_envoye','attente_pieces','en_reparation',
                           'controle_qualite','prete','rendue','annulee')),
  priorite               text NOT NULL DEFAULT 'normale' CHECK (priorite IN ('normale','urgente')),
  horloger_id            uuid,
  date_reception         timestamptz NOT NULL DEFAULT now(),
  date_promise           date,
  date_rendue            timestamptz,
  demande_client         text,
  etat_reception         jsonb NOT NULL DEFAULT '{}'::jsonb,
  diagnostic             text,
  prix_estime_centimes   integer CHECK (prix_estime_centimes >= 0),
  garantie_mois          integer CHECK (garantie_mois >= 0),
  fin_garantie           date,
  reparation_origine_id  uuid,                          -- retour sous garantie
  sous_garantie          boolean NOT NULL DEFAULT false,
  controle_qualite       jsonb,                         -- {"valide": true, "marche": true, ...}
  public_token           uuid NOT NULL DEFAULT gen_random_uuid(),
  relance_envoyee_le     timestamptz,
  nb_relances            integer NOT NULL DEFAULT 0,
  legacy_id              text,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, id),
  UNIQUE (atelier_id, numero),
  UNIQUE (public_token),
  FOREIGN KEY (atelier_id, montre_id)             REFERENCES montres (atelier_id, id),
  FOREIGN KEY (atelier_id, client_id)             REFERENCES clients (atelier_id, id),
  FOREIGN KEY (atelier_id, horloger_id)           REFERENCES membres (atelier_id, id),
  FOREIGN KEY (atelier_id, reparation_origine_id) REFERENCES reparations (atelier_id, id)
);
CREATE INDEX reparations_atelier_statut  ON reparations (atelier_id, statut);
CREATE INDEX reparations_atelier_client  ON reparations (atelier_id, client_id);
CREATE INDEX reparations_atelier_montre  ON reparations (atelier_id, montre_id);
CREATE INDEX reparations_atelier_promise ON reparations (atelier_id, date_promise);

CREATE TABLE reparation_statuts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id      uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  reparation_id   uuid NOT NULL,
  ancien_statut   text,
  nouveau_statut  text NOT NULL,
  membre_id       uuid,
  commentaire     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (atelier_id, reparation_id) REFERENCES reparations (atelier_id, id)
);
CREATE INDEX reparation_statuts_rep ON reparation_statuts (atelier_id, reparation_id, created_at);

CREATE TABLE temps_passes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id     uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  reparation_id  uuid NOT NULL,
  membre_id      uuid,
  debut          timestamptz,
  fin            timestamptz,
  minutes        integer CHECK (minutes >= 0),
  note           text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (fin IS NULL OR debut IS NULL OR fin >= debut),
  FOREIGN KEY (atelier_id, reparation_id) REFERENCES reparations (atelier_id, id),
  FOREIGN KEY (atelier_id, membre_id)     REFERENCES membres (atelier_id, id)
);
CREATE INDEX temps_passes_rep ON temps_passes (atelier_id, reparation_id);

-- ---------------------------------------------------------------------
-- Règles métier sur les réparations
-- ---------------------------------------------------------------------
-- SECURITY DEFINER : seule cette fonction peut attribuer un numéro ; l'API ne peut pas
-- appeler la numérotation directement (donc ni sauter ni « brûler » des numéros).
CREATE OR REPLACE FUNCTION reparations_regles() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Le numéro lisible est toujours attribué ici, jamais par l'app.
    NEW.numero := formater_numero(NEW.atelier_id, 'reparation', NEW.date_reception);
    IF NEW.garantie_mois IS NULL THEN
      SELECT garantie_mois_defaut INTO NEW.garantie_mois FROM ateliers WHERE id = NEW.atelier_id;
    END IF;
  ELSE
    NEW.numero     := OLD.numero;       -- un numéro ne change jamais
    NEW.atelier_id := OLD.atelier_id;   -- une fiche ne change jamais d'atelier
  END IF;

  -- Contrôle qualité obligatoire avant « prête » et « rendue »
  IF NEW.statut IN ('prete','rendue')
     AND (TG_OP = 'INSERT' OR OLD.statut IS DISTINCT FROM NEW.statut)
     AND NOT coalesce((NEW.controle_qualite ->> 'valide')::boolean, false) THEN
    RAISE EXCEPTION 'Contrôle qualité non validé : la réparation % ne peut pas passer « % »',
      coalesce(NEW.numero, NEW.id::text), NEW.statut
      USING ERRCODE = 'check_violation';
  END IF;

  -- Restitution : date et fin de garantie
  IF NEW.statut = 'rendue' THEN
    NEW.date_rendue := coalesce(NEW.date_rendue, now());
    IF NEW.garantie_mois IS NOT NULL THEN
      NEW.fin_garantie := (NEW.date_rendue::date + make_interval(months => NEW.garantie_mois))::date;
    END IF;
  END IF;

  IF NEW.reparation_origine_id IS NOT NULL THEN
    NEW.sous_garantie := true;
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER reparations_regles
  BEFORE INSERT OR UPDATE ON reparations
  FOR EACH ROW EXECUTE FUNCTION reparations_regles();

-- Historique automatique de chaque changement de statut
CREATE OR REPLACE FUNCTION reparations_historique() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR OLD.statut IS DISTINCT FROM NEW.statut THEN
    INSERT INTO reparation_statuts (atelier_id, reparation_id, ancien_statut, nouveau_statut, membre_id)
    VALUES (NEW.atelier_id, NEW.id,
            CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.statut END,
            NEW.statut, app_membre_id());
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER reparations_historique
  AFTER INSERT OR UPDATE OF statut ON reparations
  FOR EACH ROW EXECUTE FUNCTION reparations_historique();

-- Temps passé : calcul des minutes à partir du chronomètre
CREATE OR REPLACE FUNCTION temps_passes_minutes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.debut IS NOT NULL AND NEW.fin IS NOT NULL THEN
    NEW.minutes := round(extract(epoch FROM (NEW.fin - NEW.debut)) / 60)::integer;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER temps_passes_minutes
  BEFORE INSERT OR UPDATE ON temps_passes
  FOR EACH ROW EXECUTE FUNCTION temps_passes_minutes();
