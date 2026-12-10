-- =====================================================================
-- Données de démonstration — DÉVELOPPEMENT UNIQUEMENT
-- Mot de passe de tous les comptes de démo : demo1234
--   proprio@demo.local    (Atelier Démo Genève, propriétaire)
--   horloger@demo.local   (Atelier Démo Genève, horloger)
--   comptoir@demo.local   (Atelier Démo Genève, comptoir)
--   annecy@demo.local     (Atelier Démo Annecy, propriétaire)
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------- ateliers
INSERT INTO ateliers (id, nom, adresse, code_postal, ville, pays, devise, taux_tva, fuseau_horaire,
                      telephone, email, horaires, mentions_legales)
VALUES
 ('11111111-1111-4111-8111-111111111111', 'Atelier Démo Genève', 'Rue de la Démo 1', '1204', 'Genève',
  'CH', 'CHF', 8.1, 'Europe/Zurich', '+41 22 000 00 00', 'contact@geneve.demo.local',
  'Mar–Ven 9h–12h / 14h–18h30, Sam 9h–12h', 'Atelier fictif de démonstration — IDE CHE-000.000.000 TVA'),
 ('22222222-2222-4222-8222-222222222222', 'Atelier Démo Annecy', 'Avenue de la Démo 2', '74000', 'Annecy',
  'FR', 'EUR', 20.0, 'Europe/Paris', '+33 4 00 00 00 00', 'contact@annecy.demo.local',
  'Lun–Ven 9h–18h', 'Atelier fictif de démonstration — SIRET 000 000 000 00000');

-- ------------------------------------------------------- utilisateurs/membres
INSERT INTO utilisateurs (id, email, mot_de_passe_hash, prenom, nom) VALUES
 ('aaaaaaaa-0000-4000-8000-000000000001', 'proprio@demo.local',  '$argon2id$v=19$m=65536,t=4,p=1$VmtoNFNzc0xFc0x0SEhsSA$YExgUWFXAR0YEPRfqYiGYBfpLl9K7RsKAjwUcVSrUoI', 'Claire', 'Démo'),
 ('aaaaaaaa-0000-4000-8000-000000000002', 'horloger@demo.local', '$argon2id$v=19$m=65536,t=4,p=1$VmtoNFNzc0xFc0x0SEhsSA$YExgUWFXAR0YEPRfqYiGYBfpLl9K7RsKAjwUcVSrUoI', 'Marc', 'Démo'),
 ('aaaaaaaa-0000-4000-8000-000000000003', 'comptoir@demo.local', '$argon2id$v=19$m=65536,t=4,p=1$VmtoNFNzc0xFc0x0SEhsSA$YExgUWFXAR0YEPRfqYiGYBfpLl9K7RsKAjwUcVSrUoI', 'Léa', 'Démo'),
 ('aaaaaaaa-0000-4000-8000-000000000004', 'annecy@demo.local',   '$argon2id$v=19$m=65536,t=4,p=1$VmtoNFNzc0xFc0x0SEhsSA$YExgUWFXAR0YEPRfqYiGYBfpLl9K7RsKAjwUcVSrUoI', 'Paul', 'Démo');

INSERT INTO membres (id, atelier_id, utilisateur_id, role, nom_affiche) VALUES
 ('bbbbbbbb-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000001', 'proprietaire', 'Claire'),
 ('bbbbbbbb-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000002', 'horloger',     'Marc'),
 ('bbbbbbbb-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'aaaaaaaa-0000-4000-8000-000000000003', 'comptoir',     'Léa'),
 ('bbbbbbbb-0000-4000-8000-000000000004', '22222222-2222-4222-8222-222222222222', 'aaaaaaaa-0000-4000-8000-000000000004', 'proprietaire', 'Paul');

-- ------------------------------------------------------------- prestations
INSERT INTO prestations (atelier_id, libelle, prix_centimes, temps_minutes, garantie_mois)
SELECT '11111111-1111-4111-8111-111111111111', p.libelle, p.prix, p.minutes, p.garantie
FROM (VALUES
  ('Révision complète — automatique',  45000, 240, 24),
  ('Révision complète — manuelle',     38000, 180, 24),
  ('Révision complète — chronographe', 65000, 300, 24),
  ('Changement de pile',                2500,  10,  6),
  ('Test et joints d''étanchéité',      6000,  30, 12),
  ('Remplacement verre saphir',        18000,  45, 12),
  ('Polissage boîte et bracelet',      22000, 120,  0),
  ('Réglage de marche',                 8000,  40,  6),
  ('Diagnostic',                        5000,  30,  0)
) AS p(libelle, prix, minutes, garantie);

INSERT INTO prestations (atelier_id, libelle, prix_centimes, temps_minutes, garantie_mois)
SELECT '22222222-2222-4222-8222-222222222222', p.libelle, p.prix, p.minutes, p.garantie
FROM (VALUES
  ('Révision complète — automatique', 35000, 240, 24),
  ('Changement de pile',               2000,  10,  6),
  ('Test d''étanchéité',               4500,  30, 12),
  ('Diagnostic',                       4000,  30,  0)
) AS p(libelle, prix, minutes, garantie);

-- ----------------------------------------------------------------- clients
WITH noms AS (
  SELECT * FROM unnest(
    ARRAY['Martin','Bernard','Favre','Rochat','Meyer','Dubois','Girard','Bonnet','Mercier','Blanc',
          'Perrin','Morel','Fontaine','Chevalier','Roux','Lambert','Faure','Gautier','Robin','Clément'],
    ARRAY['Sophie','Jean','Nathalie','Pierre','Isabelle','Luc','Anne','Thomas','Julie','Nicolas',
          'Céline','Olivier','Sandrine','David','Laura','Michel','Émilie','Alain','Chloé','Patrick'])
    WITH ORDINALITY AS t(nom, prenom, n)
)
INSERT INTO clients (atelier_id, prenom, nom, email, telephone, ville, pays, langue, consentement_relances)
SELECT CASE WHEN n <= 14 THEN '11111111-1111-4111-8111-111111111111'::uuid
            ELSE '22222222-2222-4222-8222-222222222222'::uuid END,
       prenom, nom,
       lower(translate(prenom, 'éèÉ', 'eee')) || '.' || lower(nom) || '@exemple.test',
       CASE WHEN n <= 14 THEN '+41 79 000 00 ' ELSE '+33 6 00 00 00 ' END || lpad(n::text, 2, '0'),
       CASE WHEN n <= 14 THEN 'Genève' ELSE 'Annecy' END,
       CASE WHEN n <= 14 THEN 'CH' ELSE 'FR' END,
       'fr',
       n % 3 <> 0
FROM noms;

-- ----------------------------------------------------------------- montres
WITH modeles AS (
  SELECT * FROM unnest(
    ARRAY['Rolex','Omega','Tudor','Longines','Tissot','Seiko','IWC','Jaeger-LeCoultre',
          'Breitling','Zenith','Oris','Hamilton','Omega','Longines'],
    ARRAY['Submariner','Speedmaster Professional','Black Bay','Master Collection','PRX Powermatic 80',
          'Presage','Portugieser Chronographe','Reverso','Navitimer','El Primero','Aquis',
          'Khaki Field','Seamaster 300','HydroConquest'],
    ARRAY['3135','1861','MT5602','L888','Powermatic 80','4R35','69355','822','B01','400','733',
          'H-10','8800','L888'])
    WITH ORDINALITY AS t(marque, modele, calibre, n)
),
cl AS (
  SELECT id, atelier_id, row_number() OVER (PARTITION BY atelier_id ORDER BY nom) AS rn,
         count(*) OVER (PARTITION BY atelier_id) AS nb
    FROM clients
),
g AS (
  SELECT i,
         CASE WHEN i <= 22 THEN '11111111-1111-4111-8111-111111111111'::uuid
              ELSE '22222222-2222-4222-8222-222222222222'::uuid END AS atelier_id,
         CASE WHEN i <= 22 THEN i ELSE i - 22 END AS j
    FROM generate_series(1, 30) AS i
)
INSERT INTO montres (atelier_id, client_id, marque, modele, calibre, numero_serie, annee)
SELECT g.atelier_id, cl.id, m.marque, m.modele, m.calibre,
       'SN-' || CASE WHEN g.i <= 22 THEN 'A' ELSE 'B' END || '-' || lpad(g.j::text, 4, '0'),
       1985 + (g.i * 7) % 38
  FROM g
  JOIN cl ON cl.atelier_id = g.atelier_id AND cl.rn = ((g.j - 1) % cl.nb) + 1
  JOIN modeles m ON m.n = ((g.i - 1) % 14) + 1;

-- ------------------------------------------------------------- réparations
-- 30 pour Genève, 10 pour Annecy, réparties sur tous les statuts.
WITH mo AS (
  SELECT id, client_id, atelier_id,
         row_number() OVER (PARTITION BY atelier_id ORDER BY numero_serie) AS rn,
         count(*) OVER (PARTITION BY atelier_id) AS nb
    FROM montres
),
g AS (
  SELECT i,
         CASE WHEN i <= 30 THEN '11111111-1111-4111-8111-111111111111'::uuid
              ELSE '22222222-2222-4222-8222-222222222222'::uuid END AS atelier_id,
         CASE WHEN i <= 30 THEN i ELSE i - 30 END AS j,
         (ARRAY['recue','diagnostic','devis_envoye','attente_pieces','en_reparation',
                'controle_qualite','prete','rendue','rendue','annulee'])[((i - 1) % 10) + 1] AS statut,
         now() - make_interval(days => i * 3 % 90 + 1) AS recu
    FROM generate_series(1, 40) AS i
)
INSERT INTO reparations (atelier_id, montre_id, client_id, statut, priorite, horloger_id,
                         date_reception, date_promise, date_rendue, demande_client,
                         etat_reception, diagnostic, prix_estime_centimes, controle_qualite)
SELECT g.atelier_id, mo.id, mo.client_id, g.statut,
       CASE WHEN g.i % 7 = 0 THEN 'urgente' ELSE 'normale' END,
       CASE WHEN g.atelier_id = '11111111-1111-4111-8111-111111111111'
            THEN CASE WHEN g.i % 3 = 0 THEN 'bbbbbbbb-0000-4000-8000-000000000001'::uuid
                      ELSE 'bbbbbbbb-0000-4000-8000-000000000002'::uuid END
            ELSE 'bbbbbbbb-0000-4000-8000-000000000004'::uuid END,
       g.recu,
       (g.recu + interval '21 days')::date,
       CASE WHEN g.statut = 'rendue' THEN least(g.recu + interval '18 days', now()) END,
       (ARRAY['Révision complète, retarde de 2 minutes par jour',
              'S''arrête la nuit',
              'Buée sous le verre après la piscine',
              'La couronne ne visse plus',
              'Changement de pile et test d''étanchéité',
              'Chronographe ne se remet pas à zéro'])[((g.i - 1) % 6) + 1],
       jsonb_build_object('rayures_boite', g.i % 2 = 0, 'verre', CASE WHEN g.i % 5 = 0 THEN 'rayé' ELSE 'ok' END,
                          'bracelet', 'ok', 'couronne', 'ok', 'fonctionne', g.i % 4 <> 0,
                          'accessoires', CASE WHEN g.i % 3 = 0 THEN 'écrin, papiers' ELSE '' END),
       CASE WHEN g.statut NOT IN ('recue','diagnostic')
            THEN 'Huiles sèches, amplitude faible. Révision complète conseillée.' END,
       45000,
       CASE WHEN g.statut IN ('prete','rendue')
            THEN '{"valide": true, "marche": true, "amplitude": true, "etancheite": true, "proprete": true, "fonctions": true}'::jsonb END
  FROM g
  JOIN mo ON mo.atelier_id = g.atelier_id AND mo.rn = ((g.j - 1) % mo.nb) + 1
 ORDER BY g.recu;

-- ------------------------------------------------------ fournisseurs/pièces
INSERT INTO fournisseurs (id, atelier_id, nom, email, delai_jours) VALUES
 ('cccccccc-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Fournitures Horlogères Démo SA', 'commandes@fournitures.demo.local', 3),
 ('cccccccc-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'Boîtes & Verres Démo Sàrl',      'info@verres.demo.local',           7),
 ('cccccccc-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'Cuirs Démo',                     'atelier@cuirs.demo.local',        10),
 ('cccccccc-0000-4000-8000-000000000004', '22222222-2222-4222-8222-222222222222', 'Fournitures Démo France',        'pro@fournitures-fr.demo.local',    4);

INSERT INTO pieces (id, atelier_id, reference, designation, calibres_compatibles, fournisseur_id,
                    prix_achat_centimes, prix_vente_centimes, seuil_alerte, emplacement)
SELECT ('dddddddd-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
       '11111111-1111-4111-8111-111111111111', ref, des, cal, fou::uuid, achat, vente, seuil, empl
FROM (VALUES
  (1,  '371',     'Pile 371 (SR920SW)',        'quartz',                 'cccccccc-0000-4000-8000-000000000001',  150,  600, 10, 'Tiroir A1'),
  (2,  '395',     'Pile 395 (SR927SW)',        'quartz',                 'cccccccc-0000-4000-8000-000000000001',  150,  600, 10, 'Tiroir A1'),
  (3,  '364',     'Pile 364 (SR621SW)',        'quartz',                 'cccccccc-0000-4000-8000-000000000001',  140,  600, 10, 'Tiroir A1'),
  (4,  'RB-2824', 'Ressort de barillet',       'ETA 2824, Sellita SW200','cccccccc-0000-4000-8000-000000000001', 1200, 3500,  2, 'Tiroir B2'),
  (5,  'JF-30',   'Joint de fond 30 mm',       NULL,                     'cccccccc-0000-4000-8000-000000000001',   80,  400, 20, 'Tiroir C1'),
  (6,  'JC-25',   'Joint de couronne 2,5 mm',  NULL,                     'cccccccc-0000-4000-8000-000000000001',   60,  300, 20, 'Tiroir C1'),
  (7,  'VS-300',  'Verre saphir bombé 30 mm',  NULL,                     'cccccccc-0000-4000-8000-000000000002', 2500, 9000,  2, 'Casier V'),
  (8,  'TR-2824', 'Tige de remontoir',         'ETA 2824',               'cccccccc-0000-4000-8000-000000000001',  300, 1500,  3, 'Tiroir B3'),
  (9,  'AB-7750', 'Axe de balancier',          'ETA 7750, Valjoux 7750', 'cccccccc-0000-4000-8000-000000000001', 1800, 4500,  1, 'Tiroir B4'),
  (10, 'HM-9010', 'Huile 9010 (2 ml)',         NULL,                     'cccccccc-0000-4000-8000-000000000001', 3500,    0,  1, 'Armoire huiles'),
  (11, 'CO-60',   'Couronne acier 6 mm',       NULL,                     'cccccccc-0000-4000-8000-000000000002',  900, 3000,  2, 'Tiroir C2'),
  (12, 'BC-20',   'Bracelet cuir 20 mm',       NULL,                     'cccccccc-0000-4000-8000-000000000003', 2500, 8000,  3, 'Présentoir')
) AS p(n, ref, des, cal, fou, achat, vente, seuil, empl);

INSERT INTO pieces (atelier_id, reference, designation, fournisseur_id, prix_achat_centimes, prix_vente_centimes, seuil_alerte)
VALUES ('22222222-2222-4222-8222-222222222222', '371', 'Pile 371', 'cccccccc-0000-4000-8000-000000000004', 120, 500, 10),
       ('22222222-2222-4222-8222-222222222222', 'JF-30', 'Joint de fond 30 mm', 'cccccccc-0000-4000-8000-000000000004', 70, 350, 20);

-- Entrées de stock initiales (le verre saphir est volontairement sous le seuil)
INSERT INTO mouvements_stock (atelier_id, piece_id, type, quantite, note)
SELECT atelier_id, id, 'entree',
       CASE WHEN reference = 'VS-300' THEN 2 ELSE seuil_alerte * 3 + 2 END,
       'Stock initial'
  FROM pieces;

-- ----------------------------------------- devis, factures, mesures, stock
DO $$
DECLARE
  r       record;
  v_devis uuid;
  v_fact  uuid;
  v_tva   numeric;
  v_prix  integer;
  v_lib   text;
  p       integer;
  pos     text;
BEGIN
  FOR r IN
    SELECT rp.*, a.taux_tva, row_number() OVER (ORDER BY rp.date_reception) AS i
      FROM reparations rp JOIN ateliers a ON a.id = rp.atelier_id
     ORDER BY rp.date_reception
  LOOP
    v_tva := r.taux_tva;
    SELECT prix_centimes, libelle INTO v_prix, v_lib FROM prestations
     WHERE atelier_id = r.atelier_id AND libelle LIKE 'Révision complète — automatique';

    -- Devis pour toutes les fiches au-delà du diagnostic
    IF r.statut NOT IN ('recue','diagnostic') THEN
      INSERT INTO devis (atelier_id, reparation_id, valide_jusqu_au, created_at)
      VALUES (r.atelier_id, r.id, (r.date_reception + interval '30 days')::date, r.date_reception + interval '2 days')
      RETURNING id INTO v_devis;
      INSERT INTO devis_lignes (atelier_id, devis_id, ordre, type, libelle, quantite, prix_unitaire_centimes, taux_tva)
      VALUES (r.atelier_id, v_devis, 1, 'prestation', v_lib, 1, v_prix, v_tva),
             (r.atelier_id, v_devis, 2, 'libre', 'Joints d''étanchéité', 1, 1500, v_tva);
      UPDATE devis SET statut = 'envoye', mode_reponse = NULL WHERE id = v_devis;
      IF r.statut = 'annulee' THEN
        UPDATE devis SET statut = 'refuse', mode_reponse = 'telephone' WHERE id = v_devis;
      ELSIF r.statut <> 'devis_envoye' THEN
        UPDATE devis SET statut = 'accepte', mode_reponse = 'comptoir' WHERE id = v_devis;
      END IF;
    END IF;

    -- Mesures avant / après
    IF r.statut IN ('controle_qualite','prete','rendue') THEN
      p := 0;
      FOREACH pos IN ARRAY ARRAY['CH','CB','PH','PB','PG','PD'] LOOP
        p := p + 1;
        INSERT INTO mesures_reglage (atelier_id, reparation_id, moment, position, marche_s_j, amplitude_deg, defaut_repere_ms, instrument, mesure_le)
        VALUES (r.atelier_id, r.id, 'avant', pos, ((r.i * 7 + p * 13) % 61) - 30,
                CASE WHEN p <= 2 THEN 215 ELSE 190 END + ((r.i * 11 + p * 5) % 25),
                1.0 + ((r.i + p) % 20) / 10.0, 'Chronocomparateur', r.date_reception + interval '1 day'),
               (r.atelier_id, r.id, 'apres', pos, ((r.i * 3 + p * 5) % 9) - 3,
                CASE WHEN p <= 2 THEN 290 ELSE 265 END + ((r.i + p * 3) % 15),
                0.2 + ((r.i + p) % 5) / 10.0, 'Chronocomparateur', r.date_reception + interval '15 days');
      END LOOP;
      INSERT INTO tests_etancheite (atelier_id, reparation_id, pression_bar, resultat, methode, teste_le)
      VALUES (r.atelier_id, r.id, 3.0, 'ok', 'Test à sec', r.date_reception + interval '15 days');
    END IF;

    -- Pièces : réservées pendant la réparation, sorties à la restitution
    IF r.atelier_id = '11111111-1111-4111-8111-111111111111' THEN
      IF r.statut IN ('attente_pieces','en_reparation') THEN
        INSERT INTO mouvements_stock (atelier_id, piece_id, type, quantite, reparation_id, note)
        VALUES (r.atelier_id, 'dddddddd-0000-4000-8000-000000000004', 'reservation', 1, r.id, 'Réservé pour ' || r.numero);
      ELSIF r.statut = 'rendue' THEN
        INSERT INTO mouvements_stock (atelier_id, piece_id, type, quantite, reparation_id, note)
        VALUES (r.atelier_id, 'dddddddd-0000-4000-8000-000000000005', 'sortie', 1, r.id, 'Utilisé pour ' || r.numero),
               (r.atelier_id, 'dddddddd-0000-4000-8000-000000000006', 'sortie', 1, r.id, 'Utilisé pour ' || r.numero);
      END IF;
    END IF;

    -- Facture émise + paiement pour les montres rendues
    IF r.statut = 'rendue' THEN
      INSERT INTO factures (atelier_id, reparation_id, client_id, devis_id, devise, echeance)
      VALUES (r.atelier_id, r.id, r.client_id, v_devis,
              (SELECT devise FROM ateliers WHERE id = r.atelier_id), (r.date_rendue + interval '30 days')::date)
      RETURNING id INTO v_fact;
      INSERT INTO facture_lignes (atelier_id, facture_id, ordre, type, libelle, quantite, prix_unitaire_centimes, taux_tva)
      SELECT atelier_id, v_fact, ordre, type, libelle, quantite, prix_unitaire_centimes, taux_tva
        FROM devis_lignes WHERE devis_id = v_devis;
      UPDATE factures SET statut = 'emise' WHERE id = v_fact;
      INSERT INTO paiements (atelier_id, facture_id, mode, montant_centimes, recu_le)
      SELECT atelier_id, id, 'carte', total_ttc_centimes, r.date_rendue FROM factures WHERE id = v_fact;
    END IF;
  END LOOP;
END $$;

-- Une commande fournisseur envoyée (verres saphir en dessous du seuil).
-- Créée en brouillon avec sa ligne, puis envoyée : depuis la migration 0016, les
-- lignes d'une commande déjà envoyée ne s'ajoutent ni ne se modifient plus.
WITH c AS (
  INSERT INTO commandes_fournisseurs (atelier_id, fournisseur_id, statut, envoyee_le)
  VALUES ('11111111-1111-4111-8111-111111111111', 'cccccccc-0000-4000-8000-000000000002', 'brouillon', now() - interval '2 days')
  RETURNING id, atelier_id
)
INSERT INTO commande_lignes (atelier_id, commande_id, piece_id, reparation_id, quantite_commandee, prix_unitaire_centimes)
SELECT c.atelier_id, c.id, 'dddddddd-0000-4000-8000-000000000007',
       (SELECT id FROM reparations WHERE atelier_id = c.atelier_id AND statut = 'attente_pieces' ORDER BY date_reception LIMIT 1),
       3, 2500
  FROM c;
UPDATE commandes_fournisseurs SET statut = 'envoyee'
 WHERE atelier_id = '11111111-1111-4111-8111-111111111111'
   AND fournisseur_id = 'cccccccc-0000-4000-8000-000000000002' AND statut = 'brouillon';

COMMIT;
