-- =====================================================================
-- Tests de sécurité et des règles métier de la base
-- À lancer APRÈS les migrations et le seed de démo.
--   docker compose exec -T postgres psql -U postgres -d horomanager -v ON_ERROR_STOP=1 -f /tests/test_securite.sql
-- Tout se passe dans une transaction annulée à la fin : la base n'est pas modifiée.
-- Chaque test affiche « OK » ; le premier échec arrête le script avec un message.
-- =====================================================================
\set QUIET on
\set ON_ERROR_STOP on
BEGIN;

-- Préparation (en administrateur) : un identifiant de montre d'Annecy pour le test 10
SELECT set_config('test.montre_annecy', (SELECT id::text FROM montres
  WHERE atelier_id = '22222222-2222-4222-8222-222222222222' LIMIT 1), true) \g /dev/null

-- L'API se connecte avec le rôle horo_api (soumis à la RLS)
SET LOCAL ROLE horo_api;

-- ---------------------------------------------------------------- 1
DO $$ BEGIN
  IF (SELECT count(*) FROM clients) <> 0 THEN
    RAISE EXCEPTION 'ÉCHEC 1 : sans atelier courant, l''API ne devrait voir aucun client';
  END IF;
  RAISE NOTICE 'OK 1  — sans atelier courant, aucune donnée visible';
END $$;

SELECT set_config('app.atelier_id', '11111111-1111-4111-8111-111111111111', true) \g /dev/null
SELECT set_config('app.membre_id',  'bbbbbbbb-0000-4000-8000-000000000002', true) \g /dev/null

-- ---------------------------------------------------------------- 2
DO $$ DECLARE n int; autres int; BEGIN
  SELECT count(*), count(*) FILTER (WHERE atelier_id <> app_atelier_id()) INTO n, autres FROM clients;
  IF n = 0 OR autres <> 0 THEN
    RAISE EXCEPTION 'ÉCHEC 2 : Genève voit % clients dont % d''un autre atelier', n, autres;
  END IF;
  SELECT count(*) INTO autres FROM reparations WHERE atelier_id = '22222222-2222-4222-8222-222222222222';
  IF autres <> 0 THEN RAISE EXCEPTION 'ÉCHEC 2 : Genève voit des réparations d''Annecy'; END IF;
  SELECT count(*) INTO n FROM ateliers;
  IF n <> 1 THEN RAISE EXCEPTION 'ÉCHEC 2 : Genève voit % ateliers au lieu de 1', n; END IF;
  RAISE NOTICE 'OK 2  — Genève ne voit que ses propres données';
END $$;

-- ---------------------------------------------------------------- 3
DO $$ BEGIN
  BEGIN
    INSERT INTO clients (atelier_id, nom) VALUES ('22222222-2222-4222-8222-222222222222', 'Intrus');
    RAISE EXCEPTION 'ÉCHEC 3 : écriture acceptée dans un autre atelier';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'OK 3  — écriture dans un autre atelier refusée';
  END;
END $$;

-- ---------------------------------------------------------------- 4
DO $$ DECLARE v_client uuid; v_montre uuid; v_rep uuid; v_num text; BEGIN
  INSERT INTO clients (nom, prenom) VALUES ('Test', 'Nouveau') RETURNING id INTO v_client;
  INSERT INTO montres (client_id, marque) VALUES (v_client, 'Test') RETURNING id INTO v_montre;
  -- L'app tente d'imposer son propre numéro : il doit être ignoré
  INSERT INTO reparations (montre_id, client_id, numero) VALUES (v_montre, v_client, 'PIRATE-1')
  RETURNING id, numero INTO v_rep, v_num;
  IF v_num !~ '^R-\d{4}-\d{4}$' THEN
    RAISE EXCEPTION 'ÉCHEC 4 : numéro de fiche inattendu %', v_num;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM reparation_statuts WHERE reparation_id = v_rep AND nouveau_statut = 'recue'
                  AND membre_id = 'bbbbbbbb-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'ÉCHEC 4 : historique de statut absent';
  END IF;
  RAISE NOTICE 'OK 4  — numéro attribué par le serveur (%), historique créé', v_num;
END $$;

-- ---------------------------------------------------------------- 5
DO $$ DECLARE v_rep uuid; BEGIN
  SELECT id INTO v_rep FROM reparations WHERE statut = 'en_reparation' LIMIT 1;
  BEGIN
    UPDATE reparations SET statut = 'prete' WHERE id = v_rep;
    RAISE EXCEPTION 'ÉCHEC 5 : passage à « prête » sans contrôle qualité accepté';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  UPDATE reparations SET statut = 'prete', controle_qualite = '{"valide": true}' WHERE id = v_rep;
  RAISE NOTICE 'OK 5  — contrôle qualité obligatoire avant « prête »';
END $$;

-- ---------------------------------------------------------------- 6
DO $$ DECLARE v_fact uuid; v_num text; v_rep uuid; v_client uuid; v_avant int; BEGIN
  SELECT id, client_id INTO v_rep, v_client FROM reparations WHERE statut = 'prete' LIMIT 1;
  SELECT count(*) INTO v_avant FROM factures WHERE statut = 'emise';
  INSERT INTO factures (reparation_id, client_id, numero) VALUES (v_rep, v_client, 'PIRATE') RETURNING id, numero INTO v_fact, v_num;
  IF v_num IS NOT NULL THEN RAISE EXCEPTION 'ÉCHEC 6 : une facture brouillon ne doit pas avoir de numéro'; END IF;
  BEGIN
    UPDATE factures SET statut = 'emise' WHERE id = v_fact;
    RAISE EXCEPTION 'ÉCHEC 6 : facture sans ligne émise';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  INSERT INTO facture_lignes (facture_id, type, libelle, quantite, prix_unitaire_centimes, taux_tva)
  VALUES (v_fact, 'prestation', 'Révision', 1, 45000, 8.1),
         (v_fact, 'piece', 'Joint', 2, 400, 8.1);
  UPDATE factures SET statut = 'emise' WHERE id = v_fact RETURNING numero INTO v_num;
  IF v_num <> 'F-' || extract(year FROM now())::int || '-' || lpad((v_avant + 1)::text, 4, '0') THEN
    RAISE EXCEPTION 'ÉCHEC 6 : numéro de facture % non consécutif (attendu n° %)', v_num, v_avant + 1;
  END IF;
  IF (SELECT total_ttc_centimes FROM factures WHERE id = v_fact) <> 45800 + round(45800 * 0.081) THEN
    RAISE EXCEPTION 'ÉCHEC 6 : total TTC faux (%)', (SELECT total_ttc_centimes FROM factures WHERE id = v_fact);
  END IF;
  RAISE NOTICE 'OK 6  — facture numérotée à l''émission sans trou (%), totaux calculés', v_num;

  BEGIN
    UPDATE factures SET notes = 'modif' WHERE id = v_fact;
    RAISE EXCEPTION 'ÉCHEC 7 : facture émise modifiée';
  EXCEPTION WHEN restrict_violation THEN NULL;
  END;
  BEGIN
    DELETE FROM factures WHERE id = v_fact;
    RAISE EXCEPTION 'ÉCHEC 7 : facture émise supprimée';
  EXCEPTION WHEN restrict_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO facture_lignes (facture_id, type, libelle, prix_unitaire_centimes, taux_tva)
    VALUES (v_fact, 'libre', 'Ajout', 100, 8.1);
    RAISE EXCEPTION 'ÉCHEC 7 : ligne ajoutée à une facture émise';
  EXCEPTION WHEN restrict_violation THEN NULL;
  END;
  UPDATE factures SET envoyee_le = now() WHERE id = v_fact;   -- autorisé
  RAISE NOTICE 'OK 7  — facture émise verrouillée (seule la date d''envoi se note)';
END $$;

-- ---------------------------------------------------------------- 8
DO $$ DECLARE v_mvt uuid; BEGIN
  SELECT id INTO v_mvt FROM mouvements_stock LIMIT 1;
  BEGIN
    UPDATE mouvements_stock SET quantite = 999 WHERE id = v_mvt;
    RAISE EXCEPTION 'ÉCHEC 8 : mouvement de stock modifié';
  EXCEPTION WHEN insufficient_privilege OR restrict_violation THEN NULL;
  END;
  IF NOT EXISTS (SELECT 1 FROM stock_disponible WHERE reference = 'VS-300' AND a_commander) THEN
    RAISE EXCEPTION 'ÉCHEC 8 : le verre saphir devrait être à commander';
  END IF;
  IF EXISTS (SELECT 1 FROM stock_disponible WHERE atelier_id <> app_atelier_id()) THEN
    RAISE EXCEPTION 'ÉCHEC 8 : la vue de stock montre un autre atelier';
  END IF;
  RAISE NOTICE 'OK 8  — stock en journal non modifiable, vue de stock isolée, alerte de seuil';
END $$;

-- ---------------------------------------------------------------- 9
DO $$ BEGIN
  BEGIN
    PERFORM count(*) FROM utilisateurs;
    RAISE EXCEPTION 'ÉCHEC 9 : l''API lit directement les utilisateurs';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF (SELECT count(*) FROM auth_utilisateur_par_email('HORLOGER@demo.local')) <> 1 THEN
    RAISE EXCEPTION 'ÉCHEC 9 : connexion par email impossible';
  END IF;
  IF (SELECT count(*) FROM auth_ateliers_utilisateur('aaaaaaaa-0000-4000-8000-000000000002')) <> 1 THEN
    RAISE EXCEPTION 'ÉCHEC 9 : liste des ateliers de l''utilisateur incorrecte';
  END IF;
  RAISE NOTICE 'OK 9  — mots de passe inaccessibles, connexion par fonctions dédiées';
END $$;

-- ---------------------------------------------------------------- 10
DO $$ DECLARE v_montre_annecy uuid := current_setting('test.montre_annecy')::uuid; BEGIN
  -- Même en connaissant l'identifiant d'une montre d'Annecy, Genève ne peut pas s'y relier
  BEGIN
    INSERT INTO reparations (montre_id, client_id)
    SELECT v_montre_annecy, (SELECT id FROM clients LIMIT 1);
    RAISE EXCEPTION 'ÉCHEC 10 : réparation reliée à une montre d''un autre atelier';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  RAISE NOTICE 'OK 10 — impossible de relier des données de deux ateliers';
END $$;

-- ---------------------------------------------------------------- 11
RESET ROLE;
SELECT set_config('test.token', (SELECT public_token::text FROM reparations
  WHERE atelier_id = '11111111-1111-4111-8111-111111111111' AND statut = 'rendue' LIMIT 1), true) \g /dev/null
SET LOCAL ROLE portail_role;
-- Mesures, étanchéité, réserve : rien sans l'accord de l'atelier (étape E1)
DO $$ DECLARE v jsonb; BEGIN
  v := portail_suivi(current_setting('test.token')::uuid);
  IF jsonb_array_length(v -> 'mesures_apres') <> 0 OR v -> 'etancheite' <> 'null'::jsonb THEN
    RAISE EXCEPTION 'ÉCHEC 11 : le portail montre des mesures que l''atelier n''a pas choisi de donner : %', v;
  END IF;
END $$;
RESET ROLE;
UPDATE reparations SET client_voit_mesures = true WHERE public_token = current_setting('test.token')::uuid;
SET LOCAL ROLE portail_role;
DO $$ DECLARE v jsonb; BEGIN
  v := portail_suivi(current_setting('test.token')::uuid);
  IF v IS NULL OR v ->> 'numero' IS NULL OR jsonb_array_length(v -> 'mesures_apres') <> 6 THEN
    RAISE EXCEPTION 'ÉCHEC 11 : portail incomplet : %', v;
  END IF;
  IF v ? 'client' OR v::text ~* 'telephone.*\+41 79' THEN
    RAISE EXCEPTION 'ÉCHEC 11 : le portail expose des données personnelles';
  END IF;
  IF portail_suivi(gen_random_uuid()) IS NOT NULL THEN
    RAISE EXCEPTION 'ÉCHEC 11 : un jeton inconnu renvoie des données';
  END IF;
  BEGIN
    PERFORM count(*) FROM reparations;
    RAISE EXCEPTION 'ÉCHEC 11 : le portail lit directement les tables';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RAISE NOTICE 'OK 11 — portail client : suivi visible, aucune table accessible';
END $$;

-- ---------------------------------------------------------------- 12
RESET ROLE;
SET LOCAL ROLE horo_api;
SELECT set_config('app.atelier_id', '22222222-2222-4222-8222-222222222222', true) \g /dev/null
DO $$ DECLARE v_fact uuid; v_rep uuid; v_client uuid; v_num text; BEGIN
  SELECT id, client_id INTO v_rep, v_client FROM reparations WHERE statut = 'en_reparation' LIMIT 1;
  INSERT INTO factures (reparation_id, client_id, devise) VALUES (v_rep, v_client, 'EUR') RETURNING id INTO v_fact;
  INSERT INTO facture_lignes (facture_id, type, libelle, prix_unitaire_centimes, taux_tva)
  VALUES (v_fact, 'prestation', 'Pile', 2000, 20.0);
  UPDATE factures SET statut = 'emise' WHERE id = v_fact RETURNING numero INTO v_num;
  IF v_num NOT LIKE 'F-%' OR (SELECT total_ttc_centimes FROM factures WHERE id = v_fact) <> 2400 THEN
    RAISE EXCEPTION 'ÉCHEC 12 : facture Annecy % incorrecte', v_num;
  END IF;
  RAISE NOTICE 'OK 12 — numérotation propre à chaque atelier (Annecy : %), TVA 20 %%', v_num;
END $$;

ROLLBACK;
\echo
\echo 'Tous les tests sont passés. (Transaction annulée : la base est intacte.)'
