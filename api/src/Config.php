<?php
declare(strict_types=1);

namespace Horo;

/**
 * Lecture des réglages. Tout vient des variables d'environnement
 * (fichier .env -> docker-compose.yml). Aucun secret dans le code.
 */
final class Config
{
    public static function get(string $nom, ?string $defaut = null): string
    {
        $valeur = getenv($nom);
        if ($valeur === false || $valeur === '') {
            if ($defaut !== null) {
                return $defaut;
            }
            throw new \RuntimeException("Variable d'environnement manquante : {$nom}");
        }
        return $valeur;
    }

    public static function int(string $nom, int $defaut): int
    {
        $valeur = getenv($nom);
        return ($valeur === false || $valeur === '') ? $defaut : (int) $valeur;
    }

    public static function estDev(): bool
    {
        return self::get('APP_ENV', 'dev') === 'dev';
    }

    /** @return list<string> */
    public static function liste(string $nom, string $defaut): array
    {
        return array_values(array_filter(array_map('trim', explode(',', self::get($nom, $defaut)))));
    }
}
