<?php
declare(strict_types=1);

namespace Horo;

/**
 * Erreur « prévue » renvoyée au client en JSON uniforme :
 *   {"erreur": {"code": "...", "message": "..."}}
 * Le message est destiné à l'utilisateur : en français, sans détail technique.
 */
final class ApiErreur extends \RuntimeException
{
    /** @param array<string, mixed> $details */
    public function __construct(
        public readonly int $statut,
        public readonly string $codeErreur,
        string $message,
        public readonly array $details = []
    ) {
        parent::__construct($message);
    }

    public static function requeteInvalide(string $message): self
    {
        return new self(400, 'requete_invalide', $message);
    }

    public static function nonAuthentifie(string $message = 'Connexion requise.'): self
    {
        return new self(401, 'non_authentifie', $message);
    }

    public static function interdit(string $message = "Vous n'avez pas le droit de faire cette action."): self
    {
        return new self(403, 'interdit', $message);
    }

    public static function introuvable(string $message = 'Élément introuvable.'): self
    {
        return new self(404, 'introuvable', $message);
    }

    public static function conflit(string $message): self
    {
        return new self(409, 'conflit', $message);
    }

    public static function tropDeRequetes(string $message): self
    {
        return new self(429, 'trop_de_requetes', $message);
    }
}
