-- =====================================================================
-- 0014 — Commentaire facultatif sur un changement de statut (étape B3)
--
-- L'app change le statut ET remplit commentaire_statut dans la même
-- modification ; le trigger d'historique recopie le commentaire dans
-- reparation_statuts. Un commentaire inchangé n'est pas recopié (il
-- appartenait au changement précédent).
-- =====================================================================

ALTER TABLE reparations ADD COLUMN commentaire_statut text;

CREATE OR REPLACE FUNCTION reparations_historique() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR OLD.statut IS DISTINCT FROM NEW.statut THEN
    INSERT INTO reparation_statuts (atelier_id, reparation_id, ancien_statut, nouveau_statut, membre_id, commentaire)
    VALUES (NEW.atelier_id, NEW.id,
            CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.statut END,
            NEW.statut, app_membre_id(),
            CASE WHEN TG_OP = 'INSERT' OR OLD.commentaire_statut IS DISTINCT FROM NEW.commentaire_statut
                 THEN nullif(trim(NEW.commentaire_statut), '') END);
  END IF;
  RETURN NULL;
END $$;

-- Le trigger doit aussi se déclencher quand seul le commentaire accompagne le statut
DROP TRIGGER reparations_historique ON reparations;
CREATE TRIGGER reparations_historique
  AFTER INSERT OR UPDATE OF statut ON reparations
  FOR EACH ROW EXECUTE FUNCTION reparations_historique();

-- =====================================================================
-- Pièces réservées pour une réparation : à la restitution (« rendue »)
-- elles sortent du stock ; à l'annulation elles sont libérées.
-- Fait ici, par la base, une seule fois même si deux postes hors-ligne
-- passent la fiche en « rendue » (le second changement n'en est plus un).
-- =====================================================================
CREATE OR REPLACE FUNCTION reparations_pieces_cloture() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
BEGIN
  IF NEW.statut NOT IN ('rendue', 'annulee') OR OLD.statut IS NOT DISTINCT FROM NEW.statut THEN
    RETURN NULL;
  END IF;
  FOR r IN
    SELECT piece_id,
           sum(CASE type WHEN 'reservation' THEN quantite WHEN 'liberation' THEN -quantite ELSE 0 END)::integer AS reste
      FROM mouvements_stock
     WHERE atelier_id = NEW.atelier_id AND reparation_id = NEW.id
     GROUP BY piece_id
  LOOP
    CONTINUE WHEN r.reste <= 0;
    INSERT INTO mouvements_stock (atelier_id, piece_id, type, quantite, reparation_id, membre_id, note)
    VALUES (NEW.atelier_id, r.piece_id, 'liberation', r.reste, NEW.id, app_membre_id(),
            CASE WHEN NEW.statut = 'rendue' THEN 'Clôture de la réparation' ELSE 'Réparation annulée' END);
    IF NEW.statut = 'rendue' THEN
      INSERT INTO mouvements_stock (atelier_id, piece_id, type, quantite, reparation_id, membre_id, note)
      VALUES (NEW.atelier_id, r.piece_id, 'sortie', r.reste, NEW.id, app_membre_id(), 'Pièce posée');
    END IF;
  END LOOP;
  RETURN NULL;
END $$;

CREATE TRIGGER reparations_pieces_cloture
  AFTER UPDATE OF statut ON reparations
  FOR EACH ROW EXECUTE FUNCTION reparations_pieces_cloture();
