<?php
declare(strict_types=1);

namespace Horo;

/**
 * Jetons JWT signés en RS256 (sans librairie externe : openssl suffit).
 *
 * Trois sortes de jetons, distingués par leur audience (« aud ») :
 *   horomanager-api     jeton d'accès à l'API, 15 minutes
 *   powersync           jeton pour le service de synchronisation, 5 minutes
 *   horomanager-choix   jeton temporaire pour choisir son atelier, 5 minutes
 */
final class Jwt
{
    public const AUD_API = 'horomanager-api';
    public const AUD_POWERSYNC = 'powersync';
    public const AUD_CHOIX = 'horomanager-choix';

    /** @param array<string, mixed> $charge */
    public static function signer(array $charge, int $dureeSecondes): string
    {
        $maintenant = time();
        $charge += ['iat' => $maintenant, 'exp' => $maintenant + $dureeSecondes];
        $entete = ['alg' => 'RS256', 'typ' => 'JWT', 'kid' => Cles::kid()];
        $partie = Http::base64url((string) json_encode($entete)) . '.'
                . Http::base64url((string) json_encode($charge, JSON_UNESCAPED_SLASHES));
        if (!openssl_sign($partie, $signature, Cles::privee(), OPENSSL_ALGO_SHA256)) {
            throw new \RuntimeException('Échec de la signature du jeton.');
        }
        return $partie . '.' . Http::base64url($signature);
    }

    /**
     * Vérifie un jeton et renvoie son contenu, ou lève une ApiErreur 401.
     * @return array<string, mixed>
     */
    public static function verifier(string $jeton, string $audience): array
    {
        $parties = explode('.', $jeton);
        if (count($parties) !== 3) {
            throw ApiErreur::nonAuthentifie('Jeton invalide.');
        }
        [$e, $c, $s] = $parties;
        $entete = json_decode((string) Http::base64urlDecode($e), true);
        $charge = json_decode((string) Http::base64urlDecode($c), true);
        $signature = Http::base64urlDecode($s);
        if (!is_array($entete) || !is_array($charge) || $signature === false
            || ($entete['alg'] ?? '') !== 'RS256') {
            throw ApiErreur::nonAuthentifie('Jeton invalide.');
        }
        $ok = openssl_verify("{$e}.{$c}", $signature, Cles::publiquePem(), OPENSSL_ALGO_SHA256);
        if ($ok !== 1) {
            throw ApiErreur::nonAuthentifie('Jeton invalide.');
        }
        $maintenant = time();
        if (!isset($charge['exp']) || (int) $charge['exp'] < $maintenant) {
            throw ApiErreur::nonAuthentifie('Session expirée.');
        }
        $aud = $charge['aud'] ?? null;
        $audiences = is_array($aud) ? $aud : [$aud];
        if (!in_array($audience, $audiences, true)) {
            throw ApiErreur::nonAuthentifie('Jeton invalide.');
        }
        return $charge;
    }
}
