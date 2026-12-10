-- =====================================================================
-- 0017 — Mesures de réglage : profils de tolérances (étape B6)
--
-- ateliers.profils_tolerance : réglages du propriétaire, en JSON. NULL =
--   profils par défaut de l'app (standard atelier, chronomètre, vintage).
--   Exemple : {"standard": {"moyenne_min": -5, "moyenne_max": 15, ...}}
-- reparations.profil_tolerance : profil choisi pour cette montre
--   (NULL = « standard »).
-- Les mesures elles-mêmes sont dans mesures_reglage (0007) : une ligne par
-- moment (avant/après) et par position ; l'app lit la plus récente.
-- =====================================================================

ALTER TABLE ateliers    ADD COLUMN profils_tolerance jsonb;
ALTER TABLE reparations ADD COLUMN profil_tolerance  text;

CREATE INDEX mesures_reparation ON mesures_reglage (atelier_id, reparation_id, moment, position);
