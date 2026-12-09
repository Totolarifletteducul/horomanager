-- =====================================================================
-- 0016 — Stock, fournisseurs, commandes (étape B5)
--
-- 1. pieces_fournisseurs : une pièce peut s'acheter chez plusieurs
--    fournisseurs, chacun avec sa référence, son prix et son délai.
--    (pieces.fournisseur_id reste le fournisseur « habituel ».)
-- 2. Réception d'une commande, faite PAR LA BASE quand l'app augmente
--    commande_lignes.quantite_recue :
--      - entrée en stock de la différence (jamais deux fois : si deux
--        postes notent la même réception, la 2e ne change plus rien) ;
--      - pièce commandée pour une réparation : réservée pour elle ;
--      - réparation « attente_pieces » dont toutes les pièces commandées
--        sont arrivées : repasse « en_reparation » ;
--      - statut de la commande : recue_partiellement ou recue.
--    Une quantité reçue ne peut pas diminuer (on corrige par l'inventaire).
-- =====================================================================

CREATE TABLE pieces_fournisseurs (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  atelier_id            uuid NOT NULL DEFAULT app_atelier_id() REFERENCES ateliers(id),
  piece_id              uuid NOT NULL,
  fournisseur_id        uuid NOT NULL,
  reference_fournisseur text,
  prix_achat_centimes   integer CHECK (prix_achat_centimes >= 0),
  delai_jours           integer CHECK (delai_jours >= 0),
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (atelier_id, piece_id, fournisseur_id),
  FOREIGN KEY (atelier_id, piece_id)       REFERENCES pieces (atelier_id, id),
  FOREIGN KEY (atelier_id, fournisseur_id) REFERENCES fournisseurs (atelier_id, id)
);
ALTER TABLE pieces_fournisseurs ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolation_atelier ON pieces_fournisseurs USING (atelier_id = app_atelier_id()) WITH CHECK (atelier_id = app_atelier_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON pieces_fournisseurs TO horo_api;
GRANT SELECT ON pieces_fournisseurs TO powersync_role;
CREATE TRIGGER zz_updated_at BEFORE UPDATE ON pieces_fournisseurs FOR EACH ROW EXECUTE FUNCTION set_updated_at();
ALTER PUBLICATION powersync ADD TABLE pieces_fournisseurs;

-- Les fournisseurs déjà liés à une pièce deviennent sa première ligne
INSERT INTO pieces_fournisseurs (atelier_id, piece_id, fournisseur_id, prix_achat_centimes)
SELECT atelier_id, id, fournisseur_id, prix_achat_centimes FROM pieces WHERE fournisseur_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- Réception
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION commande_lignes_reception() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_delta integer;
  v_statut text;
  v_numero text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.quantite_recue < OLD.quantite_recue THEN
    RAISE EXCEPTION 'Une quantité reçue ne diminue pas : corrigez le stock par l''inventaire'
      USING ERRCODE = 'check_violation';
  END IF;
  v_delta := NEW.quantite_recue - CASE WHEN TG_OP = 'UPDATE' THEN OLD.quantite_recue ELSE 0 END;
  IF v_delta <= 0 THEN
    RETURN NULL;
  END IF;

  SELECT statut, numero INTO v_statut, v_numero FROM commandes_fournisseurs WHERE id = NEW.commande_id;
  IF v_statut IN ('brouillon', 'annulee') THEN
    RAISE EXCEPTION 'Commande % en brouillon ou annulée : rien ne peut être reçu', coalesce(v_numero, '')
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO mouvements_stock (atelier_id, piece_id, type, quantite, reparation_id, commande_id, membre_id, note)
  VALUES (NEW.atelier_id, NEW.piece_id, 'entree', v_delta, NEW.reparation_id, NEW.commande_id, app_membre_id(),
          'Réception commande ' || coalesce(v_numero, ''));

  IF NEW.reparation_id IS NOT NULL THEN
    INSERT INTO mouvements_stock (atelier_id, piece_id, type, quantite, reparation_id, commande_id, membre_id, note)
    SELECT NEW.atelier_id, NEW.piece_id, 'reservation', v_delta, NEW.reparation_id, NEW.commande_id, app_membre_id(),
           'Pièce commandée pour cette réparation'
      FROM reparations r WHERE r.id = NEW.reparation_id AND r.statut NOT IN ('rendue', 'annulee');

    -- Toutes les pièces commandées pour la réparation sont là : on la débloque
    UPDATE reparations r
       SET statut = 'en_reparation', commentaire_statut = 'Pièces reçues'
     WHERE r.id = NEW.reparation_id AND r.statut = 'attente_pieces'
       AND NOT EXISTS (SELECT 1 FROM commande_lignes l JOIN commandes_fournisseurs c ON c.id = l.commande_id
                        WHERE l.reparation_id = r.id AND c.statut <> 'annulee'
                          AND l.quantite_recue < l.quantite_commandee);
  END IF;

  UPDATE commandes_fournisseurs c
     SET statut = CASE WHEN NOT EXISTS (SELECT 1 FROM commande_lignes l WHERE l.commande_id = c.id AND l.quantite_recue < l.quantite_commandee)
                       THEN 'recue' ELSE 'recue_partiellement' END,
         recue_le = CASE WHEN NOT EXISTS (SELECT 1 FROM commande_lignes l WHERE l.commande_id = c.id AND l.quantite_recue < l.quantite_commandee)
                         THEN now() ELSE c.recue_le END
   WHERE c.id = NEW.commande_id;
  RETURN NULL;
END $$;

CREATE TRIGGER commande_lignes_reception
  AFTER INSERT OR UPDATE OF quantite_recue ON commande_lignes
  FOR EACH ROW EXECUTE FUNCTION commande_lignes_reception();

-- Une commande envoyée ne change plus de lignes (sauf la quantité reçue)
CREATE OR REPLACE FUNCTION commande_lignes_verrou() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_statut text;
BEGIN
  SELECT statut INTO v_statut FROM commandes_fournisseurs
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.commande_id ELSE NEW.commande_id END;
  IF v_statut IS DISTINCT FROM 'brouillon' THEN
    IF TG_OP = 'UPDATE'
       AND (to_jsonb(NEW) - 'quantite_recue' - 'updated_at') = (to_jsonb(OLD) - 'quantite_recue' - 'updated_at') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Commande déjà envoyée : ses lignes ne se modifient plus (seule la réception se note)'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER commande_lignes_verrou
  BEFORE INSERT OR UPDATE OR DELETE ON commande_lignes
  FOR EACH ROW EXECUTE FUNCTION commande_lignes_verrou();

-- Envoi : date notée par la base
CREATE OR REPLACE FUNCTION commandes_envoi() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.statut = 'envoyee' AND OLD.statut = 'brouillon' THEN
    NEW.envoyee_le := coalesce(NEW.envoyee_le, now());
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER commandes_envoi
  BEFORE UPDATE OF statut ON commandes_fournisseurs
  FOR EACH ROW EXECUTE FUNCTION commandes_envoi();
