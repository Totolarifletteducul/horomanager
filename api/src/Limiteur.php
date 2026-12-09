<?php
declare(strict_types=1);

namespace Horo;

/**
 * Limitation des requêtes, stockée en base (fonctionne même avec plusieurs
 * serveurs). Les adresses email ne sont jamais stockées en clair : on garde
 * une empreinte.
 */
final class Limiteur
{
    public static function cleEmail(string $prefixe, string $email): string
    {
        return $prefixe . ':' . substr(hash('sha256', mb_strtolower(trim($email))), 0, 32);
    }

    public static function compte(string $cle, int $fenetreSecondes): int
    {
        $q = Db::connexion()->prepare('SELECT api_limite_compter(:c, :f)');
        $q->execute([':c' => $cle, ':f' => $fenetreSecondes]);
        return (int) $q->fetchColumn();
    }

    public static function noter(string $cle): void
    {
        Db::connexion()->prepare('SELECT api_limite_noter(:c)')->execute([':c' => $cle]);
    }

    public static function effacer(string $cle): void
    {
        Db::connexion()->prepare('SELECT api_limite_effacer(:c)')->execute([':c' => $cle]);
    }

    /**
     * Compte la requête et refuse (429) au-delà de $max dans la fenêtre.
     */
    public static function frapper(string $cle, int $max, int $fenetreSecondes, string $message): void
    {
        if (self::compte($cle, $fenetreSecondes) >= $max) {
            throw ApiErreur::tropDeRequetes($message);
        }
        self::noter($cle);
    }
}
