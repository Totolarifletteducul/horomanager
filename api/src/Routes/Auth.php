<?php
declare(strict_types=1);

namespace Horo\Routes;

use Horo\ApiErreur;
use Horo\Config;
use Horo\Courriel;
use Horo\Db;
use Horo\Http;
use Horo\Jwt;
use Horo\Limiteur;
use Horo\Session;
use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;
use Slim\App;

/**
 * Connexion, choix de l'atelier, rafraîchissement, déconnexion,
 * mot de passe oublié.
 */
final class Auth
{
    public const MAX_ECHECS = 5;
    public const FENETRE_ECHECS = 900;   // 15 minutes
    public const LONGUEUR_MDP_MIN = 10;

    /** Empreinte argon2id d'un mot de passe impossible : sert à garder un temps de réponse constant. */
    private const HASH_LEURRE = '$argon2id$v=19$m=65536,t=4,p=1$cDUyWFZCYS56Wk1WMmFOYQ$P7nVX6Q/oAgTpW/lYDNV8ccj1LUvznXxBhvR/lrQ49E';

    public static function enregistrer(App $app): void
    {
        $app->post('/api/auth/login', self::login(...));
        $app->post('/api/auth/atelier', self::choisirAtelier(...));
        $app->post('/api/auth/refresh', self::rafraichir(...));
        $app->post('/api/auth/logout', self::deconnecter(...));
        $app->post('/api/auth/mot-de-passe/oubli', self::motDePasseOublie(...));
        $app->post('/api/auth/mot-de-passe/reinitialiser', self::reinitialiser(...));
        $app->get('/api/auth/moi', self::moi(...));
    }

    /**
     * POST /api/auth/login  {"email", "mot_de_passe"}
     * - un seul atelier : session ouverte directement ;
     * - plusieurs ateliers : renvoie la liste + un jeton_choix (5 min) à
     *   présenter à /api/auth/atelier.
     */
    private static function login(Request $requete, Response $reponse): Response
    {
        $corps = Http::corps($requete);
        $email = trim(Http::texte($corps, 'email', 254));
        $motDePasse = Http::texte($corps, 'mot_de_passe', 1024);

        $cleIp = 'login-ip:' . Http::ip($requete);
        $cleEmail = Limiteur::cleEmail('login-email', $email);
        $message = 'Trop de tentatives. Réessayez dans 15 minutes.';
        if (Limiteur::compte($cleIp, self::FENETRE_ECHECS) >= self::MAX_ECHECS
            || Limiteur::compte($cleEmail, self::FENETRE_ECHECS) >= self::MAX_ECHECS) {
            throw ApiErreur::tropDeRequetes($message);
        }

        $q = Db::connexion()->prepare('SELECT * FROM auth_utilisateur_par_email(:e)');
        $q->execute([':e' => $email]);
        $u = $q->fetch() ?: null;

        // On vérifie toujours un mot de passe (même leurre) : temps de réponse identique
        $valide = password_verify($motDePasse, $u['mot_de_passe_hash'] ?? self::HASH_LEURRE);
        if ($u === null || !$valide || !$u['actif']) {
            Limiteur::noter($cleIp);
            Limiteur::noter($cleEmail);
            throw ApiErreur::nonAuthentifie('Email ou mot de passe incorrect.');
        }
        Limiteur::effacer($cleEmail);

        // Mise à niveau transparente si les paramètres argon2id ont changé
        if (password_needs_rehash($u['mot_de_passe_hash'], PASSWORD_ARGON2ID)) {
            Db::connexion()->prepare('SELECT auth_changer_mot_de_passe(:u, :h)')
                ->execute([':u' => $u['id'], ':h' => password_hash($motDePasse, PASSWORD_ARGON2ID)]);
        }

        $ateliers = self::ateliersDe($u['id']);
        if ($ateliers === []) {
            throw ApiErreur::interdit("Votre compte n'est rattaché à aucun atelier actif.");
        }
        Db::connexion()->prepare('SELECT auth_noter_connexion(:u)')->execute([':u' => $u['id']]);

        if (count($ateliers) > 1) {
            $choix = Jwt::signer(['aud' => Jwt::AUD_CHOIX, 'sub' => $u['id']], 300);
            return Http::json($reponse, [
                'choix_atelier' => true,
                'jeton_choix'   => $choix,
                'ateliers'      => array_map(fn ($a) => [
                    'id' => $a['atelier_id'], 'nom' => $a['atelier_nom'], 'role' => $a['role'],
                ], $ateliers),
            ]);
        }
        [$reponse, $donnees] = Session::ouvrir($reponse, self::profil($u, $ateliers[0]));
        return Http::json($reponse, $donnees);
    }

    /** POST /api/auth/atelier  {"jeton_choix", "atelier_id"} */
    private static function choisirAtelier(Request $requete, Response $reponse): Response
    {
        $corps = Http::corps($requete);
        $charge = Jwt::verifier(Http::texte($corps, 'jeton_choix', 4096), Jwt::AUD_CHOIX);
        $atelierId = Http::uuid($corps['atelier_id'] ?? null, 'atelier_id');

        foreach (self::ateliersDe((string) $charge['sub']) as $a) {
            if ($a['atelier_id'] === $atelierId) {
                $profil = self::profil(['id' => $charge['sub'], 'prenom' => null, 'nom' => null], $a);
                [$reponse, $donnees] = Session::ouvrir($reponse, $profil);
                return Http::json($reponse, $donnees);
            }
        }
        throw ApiErreur::interdit("Vous n'êtes pas membre de cet atelier.");
    }

    /** POST /api/auth/refresh  (cookie) -> nouveau jeton d'accès, cookie renouvelé */
    private static function rafraichir(Request $requete, Response $reponse): Response
    {
        $jeton = Session::lireCookie($requete);
        if ($jeton === null) {
            throw ApiErreur::nonAuthentifie('Session expirée, reconnectez-vous.');
        }
        $q = Db::connexion()->prepare('SELECT * FROM auth_session_utiliser(:h)');
        $q->execute([':h' => hash('sha256', $jeton)]);
        $s = $q->fetch();
        if ($s === false) {
            $reponse = Session::poserCookie($reponse, '', 0);
            return Http::json($reponse, ['erreur' => [
                'code' => 'non_authentifie', 'message' => 'Session expirée, reconnectez-vous.',
            ]], 401);
        }
        [$reponse, $donnees] = Session::ouvrir($reponse, [
            'utilisateur_id' => $s['utilisateur_id'], 'atelier_id' => $s['atelier_id'],
            'atelier_nom' => $s['atelier_nom'], 'membre_id' => $s['membre_id'], 'role' => $s['role'],
            'nom_affiche' => $s['nom_affiche'], 'prenom' => $s['prenom'], 'nom' => $s['nom'],
        ]);
        return Http::json($reponse, $donnees);
    }

    /** POST /api/auth/logout */
    private static function deconnecter(Request $requete, Response $reponse): Response
    {
        $jeton = Session::lireCookie($requete);
        if ($jeton !== null) {
            Db::connexion()->prepare('SELECT auth_session_revoquer(:h)')->execute([':h' => hash('sha256', $jeton)]);
        }
        return Http::json(Session::poserCookie($reponse, '', 0), ['ok' => true]);
    }

    /** GET /api/auth/moi : qui suis-je ? (vérifie le jeton d'accès) */
    private static function moi(Request $requete, Response $reponse): Response
    {
        $s = Session::exiger($requete);
        return Http::json($reponse, [
            'utilisateur_id' => $s['sub'], 'atelier_id' => $s['atelier_id'],
            'membre_id' => $s['membre_id'], 'role' => $s['role'],
        ]);
    }

    /**
     * POST /api/auth/mot-de-passe/oubli  {"email"}
     * Répond toujours la même chose (on ne révèle pas si le compte existe).
     */
    private static function motDePasseOublie(Request $requete, Response $reponse): Response
    {
        $email = trim(Http::texte(Http::corps($requete), 'email', 254));
        $message = ['ok' => true, 'message' => 'Si ce compte existe, un email de réinitialisation vient d’être envoyé.'];

        Limiteur::frapper('oubli-ip:' . Http::ip($requete), 10, 3600, 'Trop de demandes. Réessayez plus tard.');
        $cleEmail = Limiteur::cleEmail('oubli-email', $email);
        if (Limiteur::compte($cleEmail, 3600) >= 3) {
            return Http::json($reponse, $message);   // silencieux : pas d'email de plus
        }
        Limiteur::noter($cleEmail);

        $q = Db::connexion()->prepare('SELECT * FROM auth_utilisateur_par_email(:e)');
        $q->execute([':e' => $email]);
        $u = $q->fetch();
        if ($u !== false && $u['actif']) {
            $jeton = Http::base64url(random_bytes(32));
            Db::connexion()->prepare('SELECT auth_reinit_creer(:u, :h, :e)')->execute([
                ':u' => $u['id'], ':h' => hash('sha256', $jeton), ':e' => gmdate('c', time() + 3600),
            ]);
            $lien = rtrim(Config::get('APP_URL', 'http://localhost:5173'), '/') . '/reinitialiser?jeton=' . $jeton;
            $prenom = $u['prenom'] ? ' ' . $u['prenom'] : '';
            Courriel::envoyer($email, 'HoroManager Pro — réinitialisation du mot de passe',
                "Bonjour{$prenom},\n\n"
                . "Pour choisir un nouveau mot de passe, ouvrez ce lien (valable 1 heure, une seule fois) :\n\n"
                . "{$lien}\n\n"
                . "Si vous n'êtes pas à l'origine de cette demande, ignorez cet email : votre mot de passe actuel reste valable.\n\n"
                . "HoroManager Pro");
        }
        return Http::json($reponse, $message);
    }

    /** POST /api/auth/mot-de-passe/reinitialiser  {"jeton", "mot_de_passe"} */
    private static function reinitialiser(Request $requete, Response $reponse): Response
    {
        $corps = Http::corps($requete);
        $jeton = Http::texte($corps, 'jeton', 200);
        $motDePasse = Http::texte($corps, 'mot_de_passe', 1024);
        if (mb_strlen($motDePasse) < self::LONGUEUR_MDP_MIN) {
            throw ApiErreur::requeteInvalide('Le mot de passe doit contenir au moins ' . self::LONGUEUR_MDP_MIN . ' caractères.');
        }
        Limiteur::frapper('reinit-ip:' . Http::ip($requete), 10, 900, 'Trop de tentatives. Réessayez plus tard.');

        $q = Db::connexion()->prepare('SELECT auth_reinit_consommer(:h)');
        $q->execute([':h' => hash('sha256', $jeton)]);
        $utilisateur = $q->fetchColumn();
        if (!is_string($utilisateur)) {
            throw ApiErreur::requeteInvalide('Ce lien n’est plus valable. Refaites une demande de réinitialisation.');
        }
        $pdo = Db::connexion();
        $pdo->prepare('SELECT auth_changer_mot_de_passe(:u, :h)')
            ->execute([':u' => $utilisateur, ':h' => password_hash($motDePasse, PASSWORD_ARGON2ID)]);
        // Toutes les sessions ouvertes sont fermées
        $pdo->prepare('SELECT auth_sessions_revoquer_utilisateur(:u)')->execute([':u' => $utilisateur]);
        return Http::json($reponse, ['ok' => true, 'message' => 'Mot de passe modifié. Vous pouvez vous connecter.']);
    }

    /** @return list<array<string, string>> */
    private static function ateliersDe(string $utilisateurId): array
    {
        $q = Db::connexion()->prepare('SELECT * FROM auth_ateliers_utilisateur(:u)');
        $q->execute([':u' => $utilisateurId]);
        return $q->fetchAll();
    }

    private static function profil(array $u, array $a): array
    {
        return [
            'utilisateur_id' => $u['id'], 'atelier_id' => $a['atelier_id'], 'atelier_nom' => $a['atelier_nom'],
            'membre_id' => $a['membre_id'], 'role' => $a['role'], 'nom_affiche' => $a['nom_affiche'],
            'prenom' => $u['prenom'] ?? null, 'nom' => $u['nom'] ?? null,
        ];
    }
}
