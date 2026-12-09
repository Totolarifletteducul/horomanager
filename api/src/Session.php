<?php
declare(strict_types=1);

namespace Horo;

use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;

/**
 * Connexion : jeton d'accès (JWT, 15 min, envoyé par l'app dans l'en-tête
 * Authorization) + jeton de rafraîchissement (aléatoire, 30 jours, dans un
 * cookie httpOnly que le JavaScript ne peut pas lire).
 */
final class Session
{
    public const COOKIE = 'horo_refresh';
    public const DUREE_ACCES = 900;          // 15 minutes
    public const DUREE_RAFRAICHISSEMENT = 30 * 86400;

    /** Personne connectée, lue dans le jeton d'accès. */
    public static function exiger(Request $requete): array
    {
        $entete = $requete->getHeaderLine('Authorization');
        if (!preg_match('/^Bearer\s+(\S+)$/i', $entete, $m)) {
            throw ApiErreur::nonAuthentifie();
        }
        $charge = Jwt::verifier($m[1], Jwt::AUD_API);
        foreach (['sub', 'atelier_id', 'membre_id', 'role'] as $champ) {
            if (!is_string($charge[$champ] ?? null)) {
                throw ApiErreur::nonAuthentifie('Jeton invalide.');
            }
        }
        return $charge;
    }

    /**
     * Ouvre une session pour un membre : crée le jeton de rafraîchissement
     * (cookie) et renvoie le jeton d'accès + les infos à afficher.
     *
     * @param array{utilisateur_id: string, atelier_id: string, atelier_nom: string,
     *              membre_id: string, role: string, nom_affiche: string,
     *              prenom: ?string, nom: ?string} $p
     * @return array{0: Response, 1: array<string, mixed>}
     */
    public static function ouvrir(Response $reponse, array $p): array
    {
        $jeton = Http::base64url(random_bytes(32));
        $q = Db::connexion()->prepare('SELECT auth_session_creer(:u, :a, :m, :h, :e)');
        $q->execute([
            ':u' => $p['utilisateur_id'],
            ':a' => $p['atelier_id'],
            ':m' => $p['membre_id'],
            ':h' => hash('sha256', $jeton),
            ':e' => gmdate('c', time() + self::DUREE_RAFRAICHISSEMENT),
        ]);
        $reponse = self::poserCookie($reponse, $jeton, self::DUREE_RAFRAICHISSEMENT);
        return [$reponse, self::reponseConnexion($p)];
    }

    /** @return array<string, mixed> */
    public static function reponseConnexion(array $p): array
    {
        $acces = Jwt::signer([
            'aud'        => Jwt::AUD_API,
            'sub'        => $p['utilisateur_id'],
            'atelier_id' => $p['atelier_id'],
            'membre_id'  => $p['membre_id'],
            'role'       => $p['role'],
        ], self::DUREE_ACCES);
        return [
            'jeton_acces' => $acces,
            'expire_dans' => self::DUREE_ACCES,
            'utilisateur' => [
                'id'          => $p['utilisateur_id'],
                'prenom'      => $p['prenom'],
                'nom'         => $p['nom'],
                'nom_affiche' => $p['nom_affiche'],
                'role'        => $p['role'],
                'membre_id'   => $p['membre_id'],
            ],
            'atelier' => ['id' => $p['atelier_id'], 'nom' => $p['atelier_nom']],
        ];
    }

    public static function lireCookie(Request $requete): ?string
    {
        $valeur = $requete->getCookieParams()[self::COOKIE] ?? null;
        return is_string($valeur) && $valeur !== '' ? $valeur : null;
    }

    public static function poserCookie(Response $reponse, string $valeur, int $duree): Response
    {
        $attributs = [
            self::COOKIE . '=' . rawurlencode($valeur),
            'Path=/api/auth',
            'Max-Age=' . $duree,
            'HttpOnly',
            'SameSite=' . Config::get('COOKIE_SAMESITE', 'Strict'),
        ];
        if (!Config::estDev() || Config::get('COOKIE_SECURE', '0') === '1') {
            $attributs[] = 'Secure';
        }
        return $reponse->withAddedHeader('Set-Cookie', implode('; ', $attributs));
    }
}
