<?php
declare(strict_types=1);

namespace Horo;

use PDO;

/**
 * Connexion à PostgreSQL avec le rôle horo_api (soumis à la RLS).
 *
 * Règle d'or : toute requête sur des données métier passe par
 * Db::pourAtelier(), qui pose l'atelier et le membre courants dans la
 * transaction. Sans cela, la base ne renvoie rien.
 */
final class Db
{
    private static ?PDO $pdo = null;

    public static function connexion(): PDO
    {
        if (self::$pdo === null) {
            $dsn = sprintf(
                'pgsql:host=%s;port=%s;dbname=%s',
                self::env('DB_HOST'),
                self::env('DB_PORT', '5432'),
                self::env('DB_NAME')
            );
            self::$pdo = new PDO($dsn, self::env('DB_USER'), self::env('DB_PASSWORD'), [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ]);
        }
        return self::$pdo;
    }

    /**
     * Exécute $travail dans une transaction limitée à un atelier.
     *
     * @template T
     * @param callable(PDO): T $travail
     * @return T
     */
    public static function pourAtelier(string $atelierId, ?string $membreId, callable $travail): mixed
    {
        $pdo = self::connexion();
        $pdo->beginTransaction();
        try {
            $ctx = $pdo->prepare("SELECT set_config('app.atelier_id', :a, true), set_config('app.membre_id', :m, true)");
            $ctx->execute([':a' => $atelierId, ':m' => $membreId ?? '']);
            $resultat = $travail($pdo);
            $pdo->commit();
            return $resultat;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    private static function env(string $nom, ?string $defaut = null): string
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
}
