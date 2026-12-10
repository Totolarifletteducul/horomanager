# HoroManager Pro — contexte projet

## Qui je suis
Horloger rhabilleur. J'utilise chaque jour l'ancienne version de l'app dans mon atelier.
Je ne suis pas développeur : explique chaque étape, donne les commandes une par une.

## Le produit
Logiciel de gestion d'atelier SAV horloger. D'abord pour mon atelier, ensuite vendu
par abonnement à d'autres ateliers européens : multi-ateliers dès la conception.
Il remplace une app HTML + Firebase en production, qui sera migrée puis arrêtée.

## Vocabulaire métier
- Réparation (fiche SAV) : une intervention sur une montre, numéro lisible R-2026-0142.
- Statuts : recue, diagnostic, devis_envoye, attente_pieces, en_reparation,
  controle_qualite, prete, rendue, annulee (devis refusé, montre rendue sans réparation).
- Montre : marque, modèle, référence, n° de série, calibre. Une montre revient
  plusieurs fois : elle a son propre historique.
- Mesures de réglage (chronocomparateur) : positions CH, CB, PH, PB, PG, PD ;
  marche en s/j, amplitude en degrés, défaut de repère en ms ; avant et après réparation.
- Test d'étanchéité : pression en bar, résultat.
- Prestations : catalogue (révision complète, pile, étanchéité, polissage…)
  avec prix et temps standard.
- Garantie de réparation : durée en mois depuis la restitution.
- Pièces, fournisseurs, commandes fournisseurs.

## Architecture (décidée : ne change rien sans me demander)
- PostgreSQL 16 + Row Level Security ; chaque table métier a une colonne atelier_id.
- PowerSync Open Edition auto-hébergé (Docker) : SQLite local dans l'app <-> PostgreSQL.
- API : PHP 8.3 + Slim 4 (connexion, jetons PowerSync, écritures, URL pré-signées S3,
  portail client, tâches planifiées).
- Interface : Vue 3 + TypeScript + Vite, composables @powersync/vue.
- Bureau : Tauri 2. Mobile : Capacitor + @powersync/capacitor.
- Photos : stockage S3-compatible (Infomaniak Object Storage en production).
  Jamais de base64 dans la base. En développement : RustFS 1.0 (Apache 2.0, choisi
  à l'étape A3 ; MinIO est abandonné).
- Hébergement : VPS Infomaniak, Docker Compose, Caddy pour le HTTPS.
- Production (décidé à l'étape D1, 10.12.2026) : VPS Lite 2 vCPU / 4 Go, Ubuntu LTS,
  200.234.76.32, domaine horomanager.com. Caddy sert app.horomanager.com (app + /api +
  /powersync + /stockage à la même adresse : ni CORS ni port bloqué), suivi. (portail
  seul), api. et sync. (pour les futures apps bureau et mobile). API servie par Apache
  dans son image (api/Dockerfile.prod). Photos : Infomaniak Object Storage
  (s3.gva2.infomaniak.cloud, région gva2), passées par /stockage et signées pour le
  stockage (S3_ENDPOINT_SIGNE). Sauvegardes : pg_dump chiffré par age (clé publique
  sur le serveur, clé privée chez Benjamin), bucket séparé, 30 jours. Surveillance :
  script du conteneur « outils » (emails), service externe possible plus tard
  (HEARTBEAT_URL). Code : dépôt GitHub privé (code seulement, aucune donnée client ;
  le serveur a une clé de déploiement en lecture seule).

## Conformité nLPD / RGPD (non négociable)
- Aucun service américain ni CDN externe : pas de Google Fonts, pas de CDN JavaScript,
  pas d'analytics tiers. Polices et librairies servies localement.
- Données hébergées en Suisse (Infomaniak).
- Secrets uniquement dans .env (jamais commité) ; fournir un .env.example.
- Mots de passe hachés en argon2id. HTTPS partout en production.
- Chaque client final peut être exporté (JSON) et anonymisé.
- Journal d'audit des actions sensibles (suppression, statut, facture).

## Règles hors-ligne
- Toutes les clés primaires sont des UUID générés dans l'app, jamais d'auto-incrément.
- Les numéros lisibles (fiche, devis, facture) sont attribués par le serveur à la
  synchro, par atelier et par année. Avant synchro, l'app affiche "provisoire".
- Une facture émise n'est jamais modifiée ni supprimée : on fait un avoir.
- Le stock n'est jamais une quantité qu'on modifie : c'est un journal de mouvements
  (entrée, sortie, réservation, libération, correction) et la quantité est calculée.
  Deux postes hors-ligne ne peuvent donc pas s'écraser.
- Dates en timestamptz (UTC) ; affichage dans le fuseau de l'atelier.
- Montants en centimes (entiers) + code devise (CHF, EUR). Prix unitaires HT.

## Base de données (déjà en place — voir docs/base-de-donnees.txt)
- Migrations dans db/migrations (0001 à 0019), appliquées par db/migrer.sh.
- Rôles : horo_api (l'API, soumis à la RLS), powersync_role (réplication),
  portail_role (page publique, aucune table, seulement portail_suivi()).
- L'API pose le contexte à chaque transaction : app.atelier_id et app.membre_id
  (voir api/src/Db.php, méthode pourAtelier). Sans contexte : aucune donnée visible.
- Numérotation, verrou des factures émises, contrôle qualité obligatoire avant
  « prête », historique des statuts, audit : faits par des triggers en base.
- Tests : db/tests/test_securite.sql (12 tests, doivent tous afficher OK).

## Conventions de code
- Tables et colonnes en français, snake_case (reparations, mesures_reglage, public_token).
- Interface en français, textes dans des fichiers de traduction (allemand, italien plus tard).
- Nouvelle évolution de la base = nouvelle migration numérotée ; ne jamais modifier
  une migration déjà appliquée.
- Tests : PHPUnit pour l'API, Vitest pour l'interface. Chaque règle métier a un test.
- Tout démarre avec docker compose ; rien d'installé à la main sur le serveur.
- Vérifie la documentation actuelle de PowerSync, Tauri et Capacitor avant de les
  utiliser : ces librairies évoluent vite.

## Structure du dépôt
    LISEZMOI.txt              (point de départ)
    CLAUDE.md                 (ce fichier)
    docker-compose.yml        (développement)
    docker-compose.prod.yml   (production, sur le serveur)
    .env.example              (modèle des mots de passe -> copier en .env)
    .env.production.example   (modèle du .env du serveur)
    production/               (Caddyfile, images, scripts serveur : deploy, sauvegarde…)
    db/migrations/ db/seed/ db/tests/ db/init/ db/migrer.sh
    powersync/                (service.yaml, sync-rules.yaml)
    api/                      (PHP Slim)
    app/                      (Vue ; Tauri et Capacitor plus tard)
    prompts/                  (les prompts de chaque étape)
    docs/                     (procédures pas à pas, en .txt)
    tools/                    (migration Firebase, scripts)
    ancien/                   (ancienne app et exports : jamais publiés)

## Ma façon de travailler
- Windows, PowerShell, Chrome.
- Commandes une par une (le collage multi-lignes fusionne les lignes dans PowerShell).
- Le dossier du projet contient des espaces : toujours mettre le chemin entre guillemets.
- Avant de coder : résume en 5 lignes ce que tu vas faire.
- Après : liste des fichiers créés ou modifiés, et comment vérifier que ça marche.
- Procédures à exécuter : en fichiers texte (.txt) dans docs/.
- Un choix d'architecture absent de ce fichier : demande-moi avant.

## Fonctions déjà conçues (à intégrer, pas à réinventer)
1. Portail client en lecture seule : public_token UUID sur reparations,
   fonction SECURITY DEFINER portail_suivi(), rôle restreint portail_role. (Base : fait.)
2. Relances de retrait : cron PHP + PHPMailer via SMTP Infomaniak,
   colonnes relance_envoyee_le et nb_relances contre les envois en double.
3. Étiquettes QR : librairie qrcode, encode l'URL du portail.
4. Courbe de réglage avant/après : Chart.js double axe, table mesures_reglage.

## Avancement (à mettre à jour par Claude à la fin de chaque étape)
- [x] A1  Squelette : écrit le 29.11.2026, vérifié sur le PC le 09.12.2026
- [x] A2  Base, RLS, données de démo : testé le 29.11.2026, vérifié sur le PC le 09.12.2026
- [x] A3  API : écrite le 09.12.2026, 21 tests PHPUnit OK sur le PC le 09.12.2026.
          Routes : docs/api.txt. PHPMailer 7.5 (les versions 6 ont des failles).
          Migration 0012 (sessions, réinitialisation, limites). Stockage photos : RustFS.
- [x] A4  Synchro PowerSync : PORTE FRANCHIE le 09.12.2026 sur le PC.
          S1 instantané, S2 (3 créations hors-ligne), S3 (champs différents : fusion ;
          même champ : le dernier arrivé au serveur gagne), S4 (app fermée hors-ligne,
          données intactes), S5 (Annecy : 0 ligne de Genève), bonus numéro provisoire.
          Règles en Sync Streams (edition 3), SDK @powersync/web 2.7.
          À retenir : les onglets d'un même navigateur partagent la même base locale
          (un navigateur = un poste) ; PowerSync passe par le proxy /powersync de Vite
          (le navigateur intégré bloque les appels vers un autre port).
- [x] B1  Coque : écrite le 09.12.2026 (18 tests Vitest OK, build OK) — à vérifier sur
          le PC (docs/test-B1.txt). vue-router 5, @powersync/vue, police Inter locale
          (@fontsource), icônes @lucide/vue (locales), hors-ligne complet via
          vite-plugin-pwa (version construite). Textes : app/src/i18n/fr.json.
          Briques : app/src/components/ui/ (Bouton, Champ, SelecteurRecherche,
          TableauTriable, BadgeStatut, Modale, Notifications). Vérifiée sur le PC.
- [x] B2  Clients et montres : écrit le 09.12.2026 (32 tests Vitest, 24 PHPUnit) — à
          vérifier sur le PC (docs/test-B2.txt). Recherche et doublons : app/src/clients.ts.
          Modifications locales : app/src/donnees.ts (n'écrit que les champs changés).
          RGPD : export JSON local (app/src/rgpd.ts) ; anonymisation côté serveur
          (migration 0013, POST /api/clients/{id}/anonymiser, propriétaire seulement,
          efface aussi les données du journal d'audit).
- [x] B3  Réparations : écrit le 09.12.2026 (50 tests Vitest, 28 PHPUnit, build OK) —
          vérifié sur le PC le 09.12.2026 (docs/test-B3.txt). Réception une page, bon A5 ×2 +
          étiquette QR (paquet qrcode), tableau glisser-déposer + liste, dossier à
          onglets, chrono, pièces, retour garantie, contrôle qualité avant « prête »,
          douchette (app/src/composables/douchette.ts), alertes (délai de l'atelier).
          Règles : app/src/reparations.ts ; écritures : app/src/actionsReparation.ts.
          Migration 0014 : commentaire_statut (historique) + sortie du stock des
          pièces réservées à la restitution, faite par la base (une seule fois).
          public_token créé par l'appareil (retiré des colonnes interdites).
          Reportés : devis B4, commandes B5, mesures B6, photos B7, caméra C3,
          page publique /suivi (QR) plus tard.
- [x] B4  Devis, factures, paiements : écrit le 09.12.2026 (68 tests Vitest, 34 PHPUnit,
          build OK) — vérifié sur le PC le 09.12.2026 (docs/test-B4.txt). Calculs : app/src/facturation.ts
          (mêmes arrondis que la base : HT puis TVA par ligne ; CHF arrondi aux 5 ct).
          Écritures : app/src/actionsFacturation.ts. PDF dans l'app : PDFKit 0.21 +
          SwissQRBill 4 (QR-facture CH/LI), QR SEPA « EPC » en zone euro (choisi le
          09.12.2026 pour l'international ; PDFKit sait faire le PDF/A-3 de Factur-X,
          obligatoire en France pour les PME au 1.9.2027 : étape à prévoir). Police
          Helvetica standard (à intégrer en vraie police pour PDF/A). Envoi email par
          l'API (POST /api/documents/{type}/{id}/envoyer, vers l'email du client
          uniquement). Migration 0015 : iban, numero_tva, taux_horaire_centimes,
          delai_paiement_jours, validite_devis_jours sur ateliers. Droits :
          horloger et comptoir peuvent retirer une ligne de facture brouillon.
          Page Paramètres : partie Facturation seulement.
- [x] B5  Stock, fournisseurs, commandes : écrit le 09.12.2026 (76 tests Vitest, 38 PHPUnit,
          build OK) — vérifié sur le PC le 10.12.2026 (docs/test-B5.txt). Calculs : app/src/stock.ts
          (même calcul que stock_pieces) ; écritures : app/src/actionsStock.ts.
          Migration 0016 : table pieces_fournisseurs (plusieurs fournisseurs/prix par
          pièce) ; réception faite par la base quand quantite_recue augmente (entrée de
          la différence, une seule fois ; réservation pour la réparation de la ligne ;
          réparation attente_pieces -> en_reparation quand tout est arrivé ; statut de
          la commande) ; lignes figées après envoi. « Commander pour cette réparation »
          (onglet Pièces) : ligne liée + réparation en attente_pieces (ne PAS réserver
          avant : la base réserve à la réception). Bon de commande PDF + email au
          fournisseur (route documents, type commande). Valeur du stock : propriétaire.
          Hors-ligne : la réception est notée, le stock bouge à la synchronisation.
- [x] B6  Mesures de réglage : écrit le 10.12.2026 (85 tests Vitest, 40 PHPUnit, build OK) —
          à vérifier sur le PC (docs/test-B6.txt). Calculs, tolérances, import CSV :
          app/src/mesures.ts ; écritures : app/src/actionsMesures.ts (une ligne par
          moment/position, la plus récente fait foi). Grille clavier (Tab), courbe
          Chart.js 4 double axe (components/mesures/CourbeMesures.vue). Migration 0017 :
          ateliers.profils_tolerance (JSON, NULL = profils par défaut standard /
          chronomètre / vintage) et reparations.profil_tolerance. Bon de restitution
          (impression, ?quoi=restitution) avec mesures après, étanchéité, garantie.
          Portail : mesures après déjà fournies par portail_suivi() (0010).
- [x] B7  Photos : écrit le 10.12.2026 (89 tests Vitest, 41 PHPUnit, build OK ; file de
          photos essayée dans Chrome : compression 4000 px -> 2000 px, envoi, état « envoyé »)
          — vérifié sur le PC le 10.12.2026 (docs/test-B7.txt). File : AttachmentQueue du SDK
          PowerSync web (alpha, isolée dans app/src/photos/file.ts) + IndexedDB ;
          photos des réparations en cours gardées sur chaque poste, les autres lues en
          ligne. Clé calculée hors-ligne « atelier/réparation/photo.jpg » (presign
          accepte photo_id). Compression canvas 2000 px JPEG 80 % (EXIF/GPS supprimés).
          Migration 0018 : comptoir ne retire pas une photo « reception » ; clé
          cohérente avec l'atelier. Dev : photos envoyées à http://localhost:5173/horomanager-photos/…
          (S3_ENDPOINT_PUBLIC), proxy Vite vers RustFS sans changer Host (signé) : pas de CORS.
          En production (D1) : photos passées par https://app…/stockage (pas de CORS) ;
          fichiers des photos supprimées nettoyés chaque dimanche (conteneur outils).
- [x] B8  Tableau de bord : écrit le 10.12.2026 (97 tests Vitest, build OK) — à vérifier
          sur le PC (docs/test-B8.txt). Calculs : app/src/tableauDeBord.ts (délai moyen,
          acceptation, charge par horloger, vendu/réel au prorata, fréquents, ZIP).
          Chiffres du mois et vendu/réel : propriétaire seulement. Recherche Ctrl+K :
          pièces ajoutées (référence, désignation, calibre). Export complet ZIP (un CSV
          par table + donnees.json) : app/src/exportDonnees.ts, propriétaire.
- [x] B9  Portail, relances, avis : écrit le 10.12.2026 (97 tests Vitest, 43 PHPUnit, build OK ;
          portail affiché dans Chrome au format téléphone) — à vérifier sur le PC
          (docs/test-B9.txt). Portail : /suivi/:jeton (PagePortail.vue, public, noindex) ;
          « Nouveau lien » sur le dossier remplace public_token. Conteneur « taches »
          (api/bin/taches.php toutes les 5 min, Horo\Taches) : avis « devis prêt » /
          « montre prête » (file emails_file remplie par triggers si
          ateliers.emails_statut) ; relances J+7/30/90 (ateliers.relances_jours) si
          consentement_relances, nb_relances augmenté dans la transaction de l'envoi.
          Modèles fr/de/it/en : api/src/Modeles.php. Migration 0019. URL_PORTAIL (compose).
- [-] C1  Migration Firebase : abandonnée le 10.12.2026 (Benjamin repart de zéro).
- [ ] C2  [ ] C3
- [x] D1  Production : écrit le 10.12.2026, INSTALLÉ ET VÉRIFIÉ sur le serveur le
          10.12.2026 : HTTPS (4 sous-domaines), connexion, photos, QR en 4G, email de
          test, sauvegarde + essai de restauration réussi, 12 tests de sécurité,
          en-têtes, ports 5432/8080 fermés, aucun compte de démo. Reste de la checklist :
          rapport du lundi, sauvegarde de 02h30, test S5 avant un 2e atelier (D2).
          Appris à l'installation : formule VPS passée à 2 vCPU / 4 Go / 60 Go ; le
          pare-feu Infomaniak (Manager > VPS > Firewall) doit ouvrir TCP 80/443 et UDP 443 ;
          buckets créés dans le Manager (réplication activée, public désactivé) ;
          SMTP = mot de passe d'« appareil » de la boîte proprio@horomanager.com.
          (docs/serveur-installation.txt puis docs/checklist-ouverture.txt).
          docker-compose.prod.yml (postgres, powersync + stockage, api Apache, taches,
          web = Caddy + app construite, outils). Seuls 80/443 publiés, versions figées
          (PowerSync 1.28, Caddy 2.11, PostgreSQL 16), limites mémoire, CHARGER_DEMO=0.
          production/ : deploy.sh (sauvegarde avant migration), retour-arriere.sh,
          generer-secrets.sh, creer-atelier.sh (premier atelier + propriétaire),
          restaurer-essai.sh (base jetable + comparaison table par table),
          restaurer.sh (réelle), tester-securite.sh (12 tests sur copie de la structure).
          outils/ (cron) : sauvegarde 02h30, veille 5 min (API, PowerSync, HTTPS,
          disque > 80 %, alerte après 2 échecs, rappel 6 h, « rétabli »), nettoyage
          des photos orphelines (dimanche, > 30 jours, garde-fous), rapport du lundi.
          API : nom de l'atelier comme expéditeur des emails ; S3 : création du bucket
          avec région si exigée, CORS possible (S3_CORS_ORIGINES, inutile en prod),
          URL signées pour le stockage mais passées par l'app (S3_ENDPOINT_SIGNE).
          Seed de démo corrigé (commande créée en brouillon puis envoyée : il échouait
          sur une base neuve depuis 0016). Testé : PHPUnit 46, API sous Apache, Caddy,
          CSP sans violation dans Chrome, sauvegarde/restauration/nettoyage/veille avec
          un S3 local, restauration sur base neuve, 12 tests sur copie de structure.
          Docs : serveur-installation, mise-a-jour-serveur, sauvegarde-restauration,
          checklist-ouverture.
- [ ] D2
- [x] E1  Évolutions demandées par Benjamin : écrit le 10.12.2026 (113 tests Vitest,
          52 PHPUnit, 12 tests de sécurité sur base neuve, build OK ; écrans essayés dans
          Chrome avec données locales) — VÉRIFIÉ sur le PC le 10.12.2026
          (docs/test-E1.txt, parties A et B), puis déployé (partie C). Migration 0020 :
          - rétablir une réparation annulée : trigger reparations_retablissement
            (propriétaire seulement si un membre est connu, jamais vers « rendue »,
            nouveau commentaire_statut obligatoire) ; UI ModaleRetablir.vue (statut
            d'avant l'annulation proposé ; pièces non re-réservées) ;
          - mesures_reglage.heure (0 ou 24, défaut 0 ; NULL local = 0) : grilles 0 h /
            24 h avant/après, écart 0 h -> 24 h (ecart24h), tolérances 24 h dans les
            profils (amplitude24_min_plat/pendu, variation_24h_max, reserve_min_pct 90) ;
          - réserve de marche : montres.reserve_marche_h (annoncée, gardée sur la
            montre), reparations.reserve_avant_h / reserve_apres_h ;
          - contrôle qualité : point reserve_marche ajouté, valeur true | 'na' | false,
            raisons des 'na' dans controle_qualite.raisons ; valide si aucun false.
            Les points non applicables ne vont pas sur le bon de restitution ;
          - infos client : reparations.client_voit_mesures / _etancheite / _reserve
            (défaut false) ; ateliers.infos_client_defaut (JSON, cases cochées à la
            réception) ; portail_suivi() et bon de restitution n'affichent que ce qui
            est coché (+ mesures_apres_24h, reserve) ;
          - prestations : catalogue dans Paramètres (CataloguePrestations.vue,
            prestations.ts), propriétaire seulement, désactiver au lieu de supprimer,
            « Ajouter les prestations courantes ». 'prestations' ajouté à
            TABLES_AUTORISEES (donnees.ts).
- [x] E2  Montres et coordonnées : écrit le 10.12.2026 (113 tests Vitest, 56 PHPUnit,
          sécurité OK sur base neuve, build OK ; essayé dans Chrome) — VÉRIFIÉ sur le PC
          le 10.12.2026 (56 PHPUnit, 12 sécurité ; écrans essayés par Claude dans le
          navigateur intégré, refus serveur constaté), puis déployé (partie C). Migration 0021 :
          - changer le propriétaire d'une montre : propriétaire seulement (triggers
            montres_changement_client / reparations_changement_client, fonction
            app_membre_est_proprietaire) ; les réparations en cours peuvent suivre
            (case cochée d'office), jamais une réparation rendue/annulée ou avec une
            facture émise ; client d'une réparation = client de sa montre ; factures
            en brouillon déplacées avec leur réparation (app). « Modifier la montre »
            ne change plus le client. actionsMontres.ts, ModaleChangerProprietaire.vue ;
          - supprimer une montre sans réparation (propriétaire ; la clé étrangère
            refuse sinon) : ModaleSupprimerMontre.vue ;
          - Paramètres > Coordonnées de l'atelier (nom, adresse, téléphone, email,
            site web, horaires) : CoordonneesAtelier.vue ; l'email de l'atelier est
            imprimé sur les documents et donné en bas des emails aux clients (jamais
            l'adresse « ne pas répondre ») ;
          - réception : message quand le catalogue de prestations est vide.
          - production : MAIL_EXPEDITEUR (facultatif, .env) = adresse d'expédition des
            emails aux clients, ALIAS de la boîte MAIL_ADRESSE (Infomaniak refuse un
            expéditeur qui n'est ni la boîte ni un alias) ; vide = la boîte. Rempli =
            adresse « ne pas répondre » (MAIL_SANS_REPONSE=1 par le compose) : pas de
            Reply-To, pied « Message automatique : merci de ne pas répondre… Pour nous
            contacter : téléphone · email de l'atelier » (Modeles.php fr/de/it/en,
            Documents.php) ; les commandes fournisseurs gardent le Reply-To de
            l'atelier. Choix de Benjamin : contact@horomanager.com en « ne pas
            répondre ». Les alertes du serveur partent toujours de la boîte.
