<?php
declare(strict_types=1);

namespace Horo;

use PDO;

/**
 * Connexions à PostgreSQL.
 *
 * - connexion()        rôle horo_api, soumis à la RLS.
 * - connexionPortail() rôle portail_role : n'a accès qu'à portail_suivi().
 *
 * Règle d'or : toute requête sur des données métier passe par
 * Db::pourAtelier(), qui pose l'atelier et le membre courants dans la
 * transaction. Sans cela, la base ne renvoie rien.
 */
final class Db
{
    private static ?PDO $pdo = null;
    private static ?PDO $portail = null;

    public static function connexion(): PDO
    {
        if (self::$pdo === null) {
            self::$pdo = self::ouvrir(Config::get('DB_USER'), Config::get('DB_PASSWORD'));
        }
        return self::$pdo;
    }

    public static function connexionPortail(): PDO
    {
        if (self::$portail === null) {
            self::$portail = self::ouvrir(
                Config::get('PORTAIL_DB_USER', 'portail_role'),
                Config::get('PORTAIL_DB_PASSWORD')
            );
        }
        return self::$portail;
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

    /** Ferme les connexions (utile aux tests). */
    public static function fermer(): void
    {
        self::$pdo = null;
        self::$portail = null;
    }

    private static function ouvrir(string $utilisateur, string $motDePasse): PDO
    {
        $dsn = sprintf(
            'pgsql:host=%s;port=%s;dbname=%s',
            Config::get('DB_HOST'),
            Config::get('DB_PORT', '5432'),
            Config::get('DB_NAME')
        );
        return new PDO($dsn, $utilisateur, $motDePasse, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
    }
}
