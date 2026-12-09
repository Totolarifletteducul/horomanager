-- =====================================================================
-- 0015 — Réglages de facturation de l'atelier (étape B4)
--
-- iban                 : compte qui reçoit les paiements. En Suisse et au
--                        Liechtenstein, il sert à la QR-facture ; dans la
--                        zone euro, au QR de virement SEPA (EPC).
-- numero_tva           : n° TVA / IDE imprimé sur les factures (si assujetti).
-- taux_horaire_centimes: main-d'œuvre HT pour une facture « travaux réels ».
-- delai_paiement_jours : échéance proposée sur une facture.
-- validite_devis_jours : validité proposée sur un devis.
--
-- Envoi par email : la date d'envoi d'une facture émise reste modifiable
-- (envoyee_le) : c'est l'API qui la note après l'envoi (voir 0006).
-- =====================================================================

ALTER TABLE ateliers
  ADD COLUMN iban                  text CHECK (iban IS NULL OR iban ~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$'),
  ADD COLUMN numero_tva            text,
  ADD COLUMN taux_horaire_centimes integer CHECK (taux_horaire_centimes IS NULL OR taux_horaire_centimes >= 0),
  ADD COLUMN delai_paiement_jours  integer NOT NULL DEFAULT 30 CHECK (delai_paiement_jours BETWEEN 0 AND 120),
  ADD COLUMN validite_devis_jours  integer NOT NULL DEFAULT 30 CHECK (validite_devis_jours BETWEEN 1 AND 365);

-- Atelier de démonstration de Genève : IBAN d'exemple de la documentation
-- SIX (ne reçoit aucun argent), pour voir la QR-facture tout de suite.
UPDATE ateliers SET iban = 'CH5800791123000889012', numero_tva = 'CHE-123.456.789 TVA', taux_horaire_centimes = 12000
 WHERE pays = 'CH' AND iban IS NULL AND nom ILIKE '%démo%';
UPDATE ateliers SET iban = 'FR7630006000011234567890189', taux_horaire_centimes = 9000
 WHERE pays = 'FR' AND iban IS NULL AND nom ILIKE '%démo%';
