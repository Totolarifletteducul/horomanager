<?php
declare(strict_types=1);

namespace Horo;

/**
 * Clés de signature des jetons (RS256).
 *
 * - Fichiers dans le dossier JWT_CLES_DOSSIER (par défaut /keys, monté depuis
 *   le dossier keys/ du projet, exclu de Git).
 * - Générées automatiquement au premier démarrage (bin/preparer.php).
 * - La clé publique est publiée dans /api/.well-known/jwks.json : c'est là que
 *   PowerSync vient vérifier nos jetons.
 */
final class Cles
{
    private static ?\OpenSSLAsymmetricKey $privee = null;

    public static function dossier(): string
    {
        return rtrim(Config::get('JWT_CLES_DOSSIER', '/keys'), '/');
    }

    private static function cheminPrivee(): string
    {
        return self::dossier() . '/jwt-prive.pem';
    }

    private static function cheminPublique(): string
    {
        return self::dossier() . '/jwt-public.pem';
    }

    /** Crée la paire de clés si elle n'existe pas encore. Renvoie true si créée. */
    public static function genererSiAbsentes(): bool
    {
        if (is_file(self::cheminPrivee()) && is_file(self::cheminPublique())) {
            return false;
        }
        if (!is_dir(self::dossier()) && !mkdir(self::dossier(), 0700, true)) {
            throw new \RuntimeException('Impossible de créer le dossier des clés : ' . self::dossier());
        }
        $cle = openssl_pkey_new(['private_key_bits' => 3072, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        if ($cle === false || !openssl_pkey_export($cle, $pemPrive)) {
            throw new \RuntimeException('Échec de la génération de la clé RSA.');
        }
        $details = openssl_pkey_get_details($cle);
        file_put_contents(self::cheminPrivee(), $pemPrive);
        chmod(self::cheminPrivee(), 0600);
        file_put_contents(self::cheminPublique(), $details['key']);
        return true;
    }

    public static function privee(): \OpenSSLAsymmetricKey
    {
        if (self::$privee === null) {
            $pem = @file_get_contents(self::cheminPrivee());
            $cle = $pem === false ? false : openssl_pkey_get_private($pem);
            if ($cle === false) {
                throw new \RuntimeException('Clé privée introuvable : lancez bin/preparer.php');
            }
            self::$privee = $cle;
        }
        return self::$privee;
    }

    public static function publiquePem(): string
    {
        $pem = @file_get_contents(self::cheminPublique());
        if ($pem === false) {
            throw new \RuntimeException('Clé publique introuvable : lancez bin/preparer.php');
        }
        return $pem;
    }

    /** Identifiant de la clé (champ « kid » des jetons). */
    public static function kid(): string
    {
        return substr(hash('sha256', self::publiquePem()), 0, 16);
    }

    /** @return array{keys: list<array<string, string>>} */
    public static function jwks(): array
    {
        $details = openssl_pkey_get_details(openssl_pkey_get_public(self::publiquePem()));
        return ['keys' => [[
            'kty' => 'RSA',
            'alg' => 'RS256',
            'use' => 'sig',
            'kid' => self::kid(),
            'n'   => Http::base64url($details['rsa']['n']),
            'e'   => Http::base64url($details['rsa']['e']),
        ]]];
    }
}
