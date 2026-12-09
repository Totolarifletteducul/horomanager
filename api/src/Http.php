<?php
declare(strict_types=1);

namespace Horo;

use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;

/** Petits outils communs aux routes. */
final class Http
{
    /** @param array<mixed>|null $donnees */
    public static function json(Response $reponse, ?array $donnees, int $statut = 200): Response
    {
        $reponse->getBody()->write((string) json_encode(
            $donnees,
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION
        ));
        return $reponse->withHeader('Content-Type', 'application/json; charset=utf-8')->withStatus($statut);
    }

    /** @return array<string, mixed> */
    public static function corps(Request $requete): array
    {
        $corps = $requete->getParsedBody();
        if (!is_array($corps)) {
            throw ApiErreur::requeteInvalide('Le corps de la requête doit être un objet JSON.');
        }
        return $corps;
    }

    public static function texte(array $corps, string $champ, int $max = 500): string
    {
        $valeur = $corps[$champ] ?? null;
        if (!is_string($valeur) || trim($valeur) === '') {
            throw ApiErreur::requeteInvalide("Le champ « {$champ} » est obligatoire.");
        }
        if (mb_strlen($valeur) > $max) {
            throw ApiErreur::requeteInvalide("Le champ « {$champ} » est trop long.");
        }
        return $valeur;
    }

    public static function estUuid(mixed $valeur): bool
    {
        return is_string($valeur)
            && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $valeur) === 1;
    }

    public static function uuid(mixed $valeur, string $champ): string
    {
        if (!self::estUuid($valeur)) {
            throw ApiErreur::requeteInvalide("Le champ « {$champ} » doit être un identifiant valide.");
        }
        return strtolower((string) $valeur);
    }

    /** UUID v4 aléatoire. */
    public static function nouvelUuid(): string
    {
        $o = random_bytes(16);
        $o[6] = chr((ord($o[6]) & 0x0f) | 0x40);
        $o[8] = chr((ord($o[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($o), 4));
    }

    /**
     * Adresse IP du client. Derrière Caddy (production), on lit X-Forwarded-For
     * uniquement si TRUSTED_PROXY=1 ; sinon on prend l'adresse de connexion.
     */
    public static function ip(Request $requete): string
    {
        if (Config::get('TRUSTED_PROXY', '0') === '1') {
            $xff = $requete->getHeaderLine('X-Forwarded-For');
            if ($xff !== '') {
                return trim(explode(',', $xff)[0]);
            }
        }
        return (string) ($requete->getServerParams()['REMOTE_ADDR'] ?? 'inconnue');
    }

    public static function base64url(string $binaire): string
    {
        return rtrim(strtr(base64_encode($binaire), '+/', '-_'), '=');
    }

    public static function base64urlDecode(string $texte): string|false
    {
        $complement = strlen($texte) % 4;
        if ($complement > 0) {
            $texte .= str_repeat('=', 4 - $complement);
        }
        return base64_decode(strtr($texte, '-_', '+/'), true);
    }
}
