-- =====================================================================
-- 0006 — Devis, factures, avoirs, paiements
-- Montants en centimes. Prix unitaires HT ; TVA calculée par ligne.
-- Une facture émise est verrouillée : on corrige par un avoir.
-- =====================================================================

CREATE TABLE devis (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id           uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  numero               text,
  reparation_id        uuid NOT NULL,
  statut               text NOT NULL DEFAULT 'brouillon' CHECK (statut IN (
                         'brouillon','envoye','accepte','refuse','expire')),
  envoye_le            timestamptz,
  valide_jusqu_au      date,
  accepte_le           timestamptz,
  refuse_le            timestamptz,
  mode_reponse         text CHECK (mode_reponse IN ('comptoir','email','telephone','portail')),
  frais_diagnostic_centimes integer CHECK (frais_diagnostic_centimes >= 0),
  total_ht_centimes    integer,
  total_tva_centimes   integer,
  total_ttc_centimes   integer,
  notes                text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, id),
  UNIQUE (atelier_id, numero),
  FOREIGN KEY (atelier_id, reparation_id) REFERENCES reparations (atelier_id, id)
);

CREATE TABLE devis_lignes (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id              uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  devis_id                uuid NOT NULL,
  ordre                   integer NOT NULL DEFAULT 0,
  type                    text NOT NULL CHECK (type IN ('prestation','piece','libre','remise')),
  prestation_id           uuid,
  piece_id                uuid,
  libelle                 text NOT NULL,
  quantite                numeric(10,2) NOT NULL DEFAULT 1 CHECK (quantite > 0),
  prix_unitaire_centimes  integer NOT NULL,
  taux_tva                numeric(5,2) NOT NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CHECK (type = 'remise' OR prix_unitaire_centimes >= 0),
  FOREIGN KEY (atelier_id, devis_id)      REFERENCES devis (atelier_id, id),
  FOREIGN KEY (atelier_id, prestation_id) REFERENCES prestations (atelier_id, id),
  FOREIGN KEY (atelier_id, piece_id)      REFERENCES pieces (atelier_id, id)
);

CREATE TABLE factures (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id           uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  numero               text,                     -- attribué à l'émission, par le serveur
  reparation_id        uuid,
  client_id            uuid NOT NULL,
  devis_id             uuid,
  statut               text NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon','emise')),
  emise_le             timestamptz,
  echeance             date,
  devise               char(3) NOT NULL DEFAULT 'CHF' CHECK (devise IN ('CHF','EUR')),
  total_ht_centimes    integer,
  total_tva_centimes   integer,
  total_ttc_centimes   integer,
  notes                text,
  envoyee_le           timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, id),
  UNIQUE (atelier_id, numero),
  FOREIGN KEY (atelier_id, reparation_id) REFERENCES reparations (atelier_id, id),
  FOREIGN KEY (atelier_id, client_id)     REFERENCES clients (atelier_id, id),
  FOREIGN KEY (atelier_id, devis_id)      REFERENCES devis (atelier_id, id)
);

CREATE TABLE facture_lignes (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id              uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  facture_id              uuid NOT NULL,
  ordre                   integer NOT NULL DEFAULT 0,
  type                    text NOT NULL CHECK (type IN ('prestation','piece','libre','remise')),
  prestation_id           uuid,
  piece_id                uuid,
  libelle                 text NOT NULL,
  quantite                numeric(10,2) NOT NULL DEFAULT 1 CHECK (quantite > 0),
  prix_unitaire_centimes  integer NOT NULL,
  taux_tva                numeric(5,2) NOT NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CHECK (type = 'remise' OR prix_unitaire_centimes >= 0),
  FOREIGN KEY (atelier_id, facture_id)    REFERENCES factures (atelier_id, id),
  FOREIGN KEY (atelier_id, prestation_id) REFERENCES prestations (atelier_id, id),
  FOREIGN KEY (atelier_id, piece_id)      REFERENCES pieces (atelier_id, id)
);

CREATE TABLE avoirs (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id           uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  numero               text,
  facture_id           uuid NOT NULL,
  statut               text NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon','emis')),
  emis_le              timestamptz,
  motif                text NOT NULL,
  total_ht_centimes    integer,
  total_tva_centimes   integer,
  total_ttc_centimes   integer,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, id),
  UNIQUE (atelier_id, numero),
  FOREIGN KEY (atelier_id, facture_id) REFERENCES factures (atelier_id, id)
);

CREATE TABLE avoir_lignes (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id              uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  avoir_id                uuid NOT NULL,
  ordre                   integer NOT NULL DEFAULT 0,
  libelle                 text NOT NULL,
  quantite                numeric(10,2) NOT NULL DEFAULT 1 CHECK (quantite > 0),
  prix_unitaire_centimes  integer NOT NULL CHECK (prix_unitaire_centimes >= 0),
  taux_tva                numeric(5,2) NOT NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (atelier_id, avoir_id) REFERENCES avoirs (atelier_id, id)
);

CREATE TABLE paiements (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id       uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  facture_id       uuid,
  reparation_id    uuid,                          -- acompte avant facture
  mode             text NOT NULL CHECK (mode IN ('especes','carte','virement','twint','autre')),
  montant_centimes integer NOT NULL CHECK (montant_centimes > 0),
  recu_le          timestamptz NOT NULL DEFAULT now(),
  membre_id        uuid,
  note             text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (facture_id IS NOT NULL OR reparation_id IS NOT NULL),
  FOREIGN KEY (atelier_id, facture_id)    REFERENCES factures (atelier_id, id),
  FOREIGN KEY (atelier_id, reparation_id) REFERENCES reparations (atelier_id, id),
  FOREIGN KEY (atelier_id, membre_id)     REFERENCES membres (atelier_id, id)
);
CREATE INDEX paiements_facture ON paiements (atelier_id, facture_id);

-- ---------------------------------------------------------------------
-- Devis : numéro à la création, totaux figés à l'envoi,
-- lignes modifiables seulement en brouillon.
-- ---------------------------------------------------------------------
-- SECURITY DEFINER : seule cette fonction peut attribuer un numéro ; l'API ne peut pas
-- appeler la numérotation directement (donc ni sauter ni « brûler » des numéros).
CREATE OR REPLACE FUNCTION devis_regles() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ht integer; v_tva integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.numero := formater_numero(NEW.atelier_id, 'devis', NEW.created_at);
  ELSE
    NEW.numero := OLD.numero;
    NEW.atelier_id := OLD.atelier_id;
  END IF;

  IF NEW.statut <> 'brouillon' AND (TG_OP = 'INSERT' OR OLD.statut = 'brouillon') THEN
    SELECT coalesce(sum(round(quantite * prix_unitaire_centimes)), 0)::integer,
           coalesce(sum(round(round(quantite * prix_unitaire_centimes) * taux_tva / 100)), 0)::integer
      INTO v_ht, v_tva
      FROM devis_lignes WHERE devis_id = NEW.id;
    NEW.total_ht_centimes  := v_ht;
    NEW.total_tva_centimes := v_tva;
    NEW.total_ttc_centimes := v_ht + v_tva;
    NEW.envoye_le := coalesce(NEW.envoye_le, now());
  END IF;
  IF NEW.statut = 'accepte' THEN NEW.accepte_le := coalesce(NEW.accepte_le, now()); END IF;
  IF NEW.statut = 'refuse'  THEN NEW.refuse_le  := coalesce(NEW.refuse_le,  now()); END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER devis_regles
  BEFORE INSERT OR UPDATE ON devis
  FOR EACH ROW EXECUTE FUNCTION devis_regles();

CREATE OR REPLACE FUNCTION devis_lignes_verrou() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_statut text;
BEGIN
  SELECT statut INTO v_statut FROM devis
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.devis_id ELSE NEW.devis_id END;
  IF v_statut IS DISTINCT FROM 'brouillon' THEN
    RAISE EXCEPTION 'Ce devis n''est plus en brouillon : ses lignes ne se modifient plus'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER devis_lignes_verrou
  BEFORE INSERT OR UPDATE OR DELETE ON devis_lignes
  FOR EACH ROW EXECUTE FUNCTION devis_lignes_verrou();

-- ---------------------------------------------------------------------
-- Factures : numéro et totaux attribués à l'émission, puis verrou total
-- (seule la date d'envoi peut encore être notée).
-- ---------------------------------------------------------------------
-- SECURITY DEFINER : seule cette fonction peut attribuer un numéro ; l'API ne peut pas
-- appeler la numérotation directement (donc ni sauter ni « brûler » des numéros).
CREATE OR REPLACE FUNCTION factures_regles() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ht integer; v_tva integer; v_nb integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.statut = 'emise' THEN
      RAISE EXCEPTION 'Facture % émise : elle ne peut pas être supprimée (faites un avoir)', OLD.numero
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.statut = 'emise' THEN
      RAISE EXCEPTION 'Créez la facture en brouillon, ajoutez ses lignes, puis émettez-la'
        USING ERRCODE = 'check_violation';
    END IF;
    NEW.numero := NULL;
    NEW.emise_le := NULL;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF OLD.statut = 'emise' THEN
    IF (to_jsonb(NEW) - 'envoyee_le' - 'updated_at') <> (to_jsonb(OLD) - 'envoyee_le' - 'updated_at') THEN
      RAISE EXCEPTION 'Facture % émise : elle ne peut plus être modifiée (faites un avoir)', OLD.numero
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;

  NEW.atelier_id := OLD.atelier_id;
  IF NEW.statut = 'emise' THEN
    SELECT count(*),
           coalesce(sum(round(quantite * prix_unitaire_centimes)), 0)::integer,
           coalesce(sum(round(round(quantite * prix_unitaire_centimes) * taux_tva / 100)), 0)::integer
      INTO v_nb, v_ht, v_tva
      FROM facture_lignes WHERE facture_id = NEW.id;
    IF v_nb = 0 THEN
      RAISE EXCEPTION 'Une facture sans ligne ne peut pas être émise' USING ERRCODE = 'check_violation';
    END IF;
    NEW.emise_le := now();
    NEW.numero := formater_numero(NEW.atelier_id, 'facture', NEW.emise_le);
    NEW.total_ht_centimes  := v_ht;
    NEW.total_tva_centimes := v_tva;
    NEW.total_ttc_centimes := v_ht + v_tva;
  ELSE
    NEW.numero := NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER factures_regles
  BEFORE INSERT OR UPDATE OR DELETE ON factures
  FOR EACH ROW EXECUTE FUNCTION factures_regles();

CREATE OR REPLACE FUNCTION facture_lignes_verrou() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_statut text;
BEGIN
  SELECT statut INTO v_statut FROM factures
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.facture_id ELSE NEW.facture_id END;
  IF v_statut = 'emise' THEN
    RAISE EXCEPTION 'Facture émise : ses lignes ne se modifient plus' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER facture_lignes_verrou
  BEFORE INSERT OR UPDATE OR DELETE ON facture_lignes
  FOR EACH ROW EXECUTE FUNCTION facture_lignes_verrou();

-- ---------------------------------------------------------------------
-- Avoirs : même logique que les factures
-- ---------------------------------------------------------------------
-- SECURITY DEFINER : seule cette fonction peut attribuer un numéro ; l'API ne peut pas
-- appeler la numérotation directement (donc ni sauter ni « brûler » des numéros).
CREATE OR REPLACE FUNCTION avoirs_regles() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ht integer; v_tva integer; v_nb integer; v_fact text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.statut = 'emis' THEN
      RAISE EXCEPTION 'Avoir % émis : il ne peut pas être supprimé', OLD.numero USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.statut = 'emis' THEN
      RAISE EXCEPTION 'Créez l''avoir en brouillon, puis émettez-le' USING ERRCODE = 'check_violation';
    END IF;
    NEW.numero := NULL;
    RETURN NEW;
  END IF;
  IF OLD.statut = 'emis' THEN
    IF (to_jsonb(NEW) - 'updated_at') <> (to_jsonb(OLD) - 'updated_at') THEN
      RAISE EXCEPTION 'Avoir % émis : il ne peut plus être modifié', OLD.numero USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;
  NEW.atelier_id := OLD.atelier_id;
  IF NEW.statut = 'emis' THEN
    SELECT statut INTO v_fact FROM factures WHERE id = NEW.facture_id;
    IF v_fact IS DISTINCT FROM 'emise' THEN
      RAISE EXCEPTION 'Un avoir ne s''émet que sur une facture émise' USING ERRCODE = 'check_violation';
    END IF;
    SELECT count(*),
           coalesce(sum(round(quantite * prix_unitaire_centimes)), 0)::integer,
           coalesce(sum(round(round(quantite * prix_unitaire_centimes) * taux_tva / 100)), 0)::integer
      INTO v_nb, v_ht, v_tva
      FROM avoir_lignes WHERE avoir_id = NEW.id;
    IF v_nb = 0 THEN
      RAISE EXCEPTION 'Un avoir sans ligne ne peut pas être émis' USING ERRCODE = 'check_violation';
    END IF;
    NEW.emis_le := now();
    NEW.numero := formater_numero(NEW.atelier_id, 'avoir', NEW.emis_le);
    NEW.total_ht_centimes  := v_ht;
    NEW.total_tva_centimes := v_tva;
    NEW.total_ttc_centimes := v_ht + v_tva;
  ELSE
    NEW.numero := NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER avoirs_regles
  BEFORE INSERT OR UPDATE OR DELETE ON avoirs
  FOR EACH ROW EXECUTE FUNCTION avoirs_regles();

CREATE OR REPLACE FUNCTION avoir_lignes_verrou() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_statut text;
BEGIN
  SELECT statut INTO v_statut FROM avoirs
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.avoir_id ELSE NEW.avoir_id END;
  IF v_statut = 'emis' THEN
    RAISE EXCEPTION 'Avoir émis : ses lignes ne se modifient plus' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER avoir_lignes_verrou
  BEFORE INSERT OR UPDATE OR DELETE ON avoir_lignes
  FOR EACH ROW EXECUTE FUNCTION avoir_lignes_verrou();
