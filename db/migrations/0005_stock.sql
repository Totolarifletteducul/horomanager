-- =====================================================================
-- 0005 — Fournisseurs, pièces, mouvements de stock, commandes
-- Le stock n'est JAMAIS une quantité modifiée : c'est un journal de
-- mouvements. Deux postes hors-ligne ne peuvent donc pas s'écraser.
-- =====================================================================

CREATE TABLE fournisseurs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id   uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  nom          text NOT NULL,
  contact      text,
  email        text,
  telephone    text,
  site_web     text,
  adresse      text,
  delai_jours  integer CHECK (delai_jours >= 0),
  notes        text,
  actif        boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, id)
);

CREATE TABLE pieces (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id            uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  reference             text,
  designation           text NOT NULL,
  marque                text,
  calibres_compatibles  text,              -- ex. "ETA 2824, Sellita SW200"
  fournisseur_id        uuid,
  prix_achat_centimes   integer CHECK (prix_achat_centimes >= 0),
  prix_vente_centimes   integer CHECK (prix_vente_centimes >= 0),
  seuil_alerte          integer NOT NULL DEFAULT 0 CHECK (seuil_alerte >= 0),
  emplacement           text,              -- tiroir, casier
  actif                 boolean NOT NULL DEFAULT true,
  notes                 text,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, id),
  FOREIGN KEY (atelier_id, fournisseur_id) REFERENCES fournisseurs (atelier_id, id)
);
CREATE INDEX pieces_atelier_ref ON pieces (atelier_id, reference);

CREATE TABLE commandes_fournisseurs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id      uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  numero          text,
  fournisseur_id  uuid NOT NULL,
  statut          text NOT NULL DEFAULT 'brouillon' CHECK (statut IN (
                    'brouillon','envoyee','recue_partiellement','recue','annulee')),
  envoyee_le      timestamptz,
  recue_le        timestamptz,
  notes           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, id),
  UNIQUE (atelier_id, numero),
  FOREIGN KEY (atelier_id, fournisseur_id) REFERENCES fournisseurs (atelier_id, id)
);

CREATE TABLE commande_lignes (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id              uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  commande_id             uuid NOT NULL,
  piece_id                uuid NOT NULL,
  reparation_id           uuid,             -- pièce commandée pour une réparation précise
  quantite_commandee      integer NOT NULL CHECK (quantite_commandee > 0),
  quantite_recue          integer NOT NULL DEFAULT 0 CHECK (quantite_recue >= 0),
  prix_unitaire_centimes  integer CHECK (prix_unitaire_centimes >= 0),
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (atelier_id, commande_id)   REFERENCES commandes_fournisseurs (atelier_id, id),
  FOREIGN KEY (atelier_id, piece_id)      REFERENCES pieces (atelier_id, id),
  FOREIGN KEY (atelier_id, reparation_id) REFERENCES reparations (atelier_id, id)
);

CREATE TABLE mouvements_stock (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id     uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  piece_id       uuid NOT NULL,
  type           text NOT NULL CHECK (type IN ('entree','sortie','reservation','liberation','correction')),
  quantite       integer NOT NULL,
  reparation_id  uuid,
  commande_id    uuid,
  membre_id      uuid,
  note           text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK ((type = 'correction' AND quantite <> 0) OR (type <> 'correction' AND quantite > 0)),
  FOREIGN KEY (atelier_id, piece_id)      REFERENCES pieces (atelier_id, id),
  FOREIGN KEY (atelier_id, reparation_id) REFERENCES reparations (atelier_id, id),
  FOREIGN KEY (atelier_id, commande_id)   REFERENCES commandes_fournisseurs (atelier_id, id),
  FOREIGN KEY (atelier_id, membre_id)     REFERENCES membres (atelier_id, id)
);
CREATE INDEX mouvements_piece ON mouvements_stock (atelier_id, piece_id);

-- Journal : un mouvement ne se modifie ni ne se supprime. On corrige par un
-- nouveau mouvement « correction ».
CREATE OR REPLACE FUNCTION mouvements_stock_immuables() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Un mouvement de stock ne se modifie pas : ajoutez un mouvement de correction'
    USING ERRCODE = 'restrict_violation';
END $$;

CREATE TRIGGER mouvements_stock_immuables
  BEFORE UPDATE OR DELETE ON mouvements_stock
  FOR EACH ROW EXECUTE FUNCTION mouvements_stock_immuables();

-- Numéro de commande attribué par le serveur
-- SECURITY DEFINER : seule cette fonction peut attribuer un numéro ; l'API ne peut pas
-- appeler la numérotation directement (donc ni sauter ni « brûler » des numéros).
CREATE OR REPLACE FUNCTION commandes_numero() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.numero := formater_numero(NEW.atelier_id, 'commande', NEW.created_at);
  ELSE
    NEW.numero := OLD.numero;
    NEW.atelier_id := OLD.atelier_id;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER commandes_numero
  BEFORE INSERT OR UPDATE ON commandes_fournisseurs
  FOR EACH ROW EXECUTE FUNCTION commandes_numero();

-- Stock calculé. security_invoker : la vue respecte la RLS de qui l'interroge.
-- physique   = entrées - sorties + corrections
-- reserve    = réservations - libérations
-- disponible = physique - reserve
CREATE VIEW stock_pieces WITH (security_invoker = true) AS
SELECT p.id AS piece_id,
       p.atelier_id,
       p.reference,
       p.designation,
       p.seuil_alerte,
       coalesce(sum(CASE m.type WHEN 'entree' THEN m.quantite
                                WHEN 'sortie' THEN -m.quantite
                                WHEN 'correction' THEN m.quantite
                                ELSE 0 END), 0)::integer AS physique,
       coalesce(sum(CASE m.type WHEN 'reservation' THEN m.quantite
                                WHEN 'liberation' THEN -m.quantite
                                ELSE 0 END), 0)::integer AS reserve
  FROM pieces p
  LEFT JOIN mouvements_stock m ON m.piece_id = p.id AND m.atelier_id = p.atelier_id
 GROUP BY p.id, p.atelier_id, p.reference, p.designation, p.seuil_alerte;

CREATE VIEW stock_disponible WITH (security_invoker = true) AS
SELECT s.*,
       (s.physique - s.reserve) AS disponible,
       (s.physique - s.reserve) <= s.seuil_alerte AS a_commander
  FROM stock_pieces s;
