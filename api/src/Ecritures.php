<?php
declare(strict_types=1);

namespace Horo;

use PDO;
use PDOException;

/**
 * Applique la file de modifications envoyée par l'app (PowerSync).
 *
 * Format reçu :
 *   {"batch": [
 *      {"op": "PUT",    "table": "clients", "id": "<uuid>", "data": {...}},   créer ou remplacer
 *      {"op": "PATCH",  "table": "clients", "id": "<uuid>", "data": {...}},   modifier
 *      {"op": "DELETE", "table": "clients", "id": "<uuid>"}                   supprimer
 *   ]}
 *
 * Tout le lot passe dans UNE transaction limitée à l'atelier du jeton.
 * Chaque opération a son propre « point de sauvegarde » : si la base refuse
 * une opération (facture verrouillée, contrôle qualité manquant…), seule
 * celle-ci est annulée, avec un message clair, et le reste du lot passe.
 * Une panne technique (base injoignable) annule tout : l'app réessaiera.
 */
final class Ecritures
{
    public const MAX_OPERATIONS = 500;

    /** @var array<string, list<string>> colonnes de chaque table (cache) */
    private array $colonnes = [];

    public function __construct(
        private readonly string $atelierId,
        private readonly string $membreId,
        private readonly string $role,
    ) {
    }

    /**
     * @param list<mixed> $operations
     * @return list<array<string, string>>
     */
    public function appliquer(array $operations): array
    {
        return Db::pourAtelier($this->atelierId, $this->membreId, function (PDO $pdo) use ($operations): array {
            $resultats = [];
            foreach ($operations as $i => $operation) {
                $resultats[] = $this->appliquerUne($pdo, $operation, $i);
            }
            return $resultats;
        });
    }

    /** @return array<string, string> */
    private function appliquerUne(PDO $pdo, mixed $op, int $rang): array
    {
        $table = is_array($op) && is_string($op['table'] ?? null) ? $op['table'] : '';
        $type = is_array($op) && is_string($op['op'] ?? null) ? strtoupper($op['op']) : '';
        $id = is_array($op) ? ($op['id'] ?? null) : null;
        $resultat = ['rang' => (string) $rang, 'table' => $table, 'op' => $type, 'id' => is_string($id) ? $id : ''];

        // 1. Contrôles avant d'aller en base
        $refus = $this->controler($table, $type, $id);
        if ($refus !== null) {
            return $resultat + ['statut' => 'refuse', 'message' => $refus];
        }
        $donnees = is_array($op['data'] ?? null) ? $op['data'] : [];

        // 2. Exécution protégée par un point de sauvegarde
        $pdo->exec('SAVEPOINT operation');
        try {
            $message = match ($type) {
                'PUT'    => $this->put($pdo, $table, (string) $id, $donnees),
                'PATCH'  => $this->patch($pdo, $table, (string) $id, $donnees),
                'DELETE' => $this->delete($pdo, $table, (string) $id),
            };
            $pdo->exec('RELEASE SAVEPOINT operation');
            if ($message !== null) {
                return $resultat + ['statut' => 'refuse', 'message' => $message];
            }
            return $resultat + ['statut' => 'ok'];
        } catch (PDOException $e) {
            if (self::estPanneTechnique($e)) {
                throw $e;   // tout le lot sera réessayé par l'app
            }
            $pdo->exec('ROLLBACK TO SAVEPOINT operation');
            return $resultat + ['statut' => 'refuse', 'message' => self::traduire($e)];
        }
    }

    private function controler(string $table, string $type, mixed $id): ?string
    {
        if (!in_array($type, ['PUT', 'PATCH', 'DELETE'], true)) {
            return 'Opération inconnue.';
        }
        if (!Http::estUuid($id)) {
            return 'Identifiant invalide.';
        }
        if (!Droits::tableModifiable($table)) {
            return "La table « {$table} » ne peut pas être modifiée depuis l'application.";
        }
        if ($type === 'DELETE') {
            if (in_array($table, Droits::JOURNAUX, true)) {
                return 'Un mouvement de stock ne se supprime pas : ajoutez un mouvement de correction.';
            }
            if (!Droits::peutSupprimer($this->role, $table)) {
                return 'Votre rôle (' . $this->role . ") ne permet pas de supprimer dans « {$table} ».";
            }
            return null;
        }
        if (!Droits::peutEcrire($this->role, $table)) {
            return 'Votre rôle (' . $this->role . ") ne permet pas de modifier « {$table} ».";
        }
        if ($type === 'PATCH' && in_array($table, Droits::JOURNAUX, true)) {
            return 'Un mouvement de stock ne se modifie pas : ajoutez un mouvement de correction.';
        }
        if ($type === 'PUT' && in_array($table, Droits::MODIFICATION_SEULE, true)) {
            return "On ne crée pas de ligne dans « {$table} » depuis l'application.";
        }
        return null;
    }

    /** Créer, ou remplacer si la ligne existe déjà (dans le même atelier). */
    private function put(PDO $pdo, string $table, string $id, array $donnees): ?string
    {
        $valeurs = $this->filtrer($pdo, $table, $donnees);
        $colonnes = array_keys($valeurs);
        $liste = implode(', ', array_merge(['id'], array_map(self::ident(...), $colonnes)));
        $marques = implode(', ', array_merge([':id'], array_map(fn ($i) => ":v{$i}", array_keys($colonnes))));

        if (in_array($table, Droits::JOURNAUX, true) || $colonnes === []) {
            $suite = 'ON CONFLICT (id) DO NOTHING';   // renvoi du même mouvement : sans effet
        } else {
            $suite = 'ON CONFLICT (id) DO UPDATE SET '
                   . implode(', ', array_map(fn ($c) => self::ident($c) . ' = EXCLUDED.' . self::ident($c), $colonnes));
        }
        $sql = 'INSERT INTO ' . self::ident($table) . " ({$liste}) VALUES ({$marques}) {$suite}";
        $this->executer($pdo, $sql, $id, $valeurs);
        return null;
    }

    private function patch(PDO $pdo, string $table, string $id, array $donnees): ?string
    {
        $valeurs = $this->filtrer($pdo, $table, $donnees);
        if ($valeurs === []) {
            return null;   // rien de modifiable : sans effet
        }
        $affectations = [];
        foreach (array_keys($valeurs) as $i => $colonne) {
            $affectations[] = self::ident($colonne) . " = :v{$i}";
        }
        $sql = 'UPDATE ' . self::ident($table) . ' SET ' . implode(', ', $affectations) . ' WHERE id = :id';
        if ($this->executer($pdo, $sql, $id, $valeurs) === 0) {
            return 'Élément introuvable dans votre atelier (supprimé entre-temps ?).';
        }
        return null;
    }

    private function delete(PDO $pdo, string $table, string $id): ?string
    {
        // 0 ligne supprimée : déjà supprimée (ou d'un autre atelier, invisible) — sans effet.
        $this->executer($pdo, 'DELETE FROM ' . self::ident($table) . ' WHERE id = :id', $id, []);
        return null;
    }

    /** @param array<string, string|null> $valeurs */
    private function executer(PDO $pdo, string $sql, string $id, array $valeurs): int
    {
        $requete = $pdo->prepare($sql);
        $requete->bindValue(':id', $id);
        foreach (array_values($valeurs) as $i => $valeur) {
            $requete->bindValue(":v{$i}", $valeur, $valeur === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
        }
        $requete->execute();
        return $requete->rowCount();
    }

    /**
     * Garde uniquement les vraies colonnes de la table, moins les colonnes interdites.
     * Toutes les valeurs partent en texte : PostgreSQL les convertit selon le type
     * de la colonne (« 1 » -> vrai pour un booléen, JSON pour un jsonb…).
     *
     * @return array<string, string|null>
     */
    private function filtrer(PDO $pdo, string $table, array $donnees): array
    {
        $autorisees = array_diff($this->colonnesDe($pdo, $table), Droits::COLONNES_INTERDITES);
        $valeurs = [];
        foreach ($donnees as $colonne => $valeur) {
            if (!is_string($colonne) || !in_array($colonne, $autorisees, true)) {
                continue;
            }
            $valeurs[$colonne] = match (true) {
                $valeur === null  => null,
                is_bool($valeur)  => $valeur ? 'true' : 'false',
                is_array($valeur) => (string) json_encode($valeur, JSON_UNESCAPED_UNICODE),
                default           => (string) $valeur,
            };
        }
        return $valeurs;
    }

    /** @return list<string> */
    private function colonnesDe(PDO $pdo, string $table): array
    {
        if (!isset($this->colonnes[$table])) {
            $q = $pdo->prepare("SELECT column_name FROM information_schema.columns
                                 WHERE table_schema = 'public' AND table_name = :t");
            $q->execute([':t' => $table]);
            $this->colonnes[$table] = $q->fetchAll(PDO::FETCH_COLUMN);
        }
        return $this->colonnes[$table];
    }

    private static function ident(string $nom): string
    {
        return '"' . str_replace('"', '""', $nom) . '"';
    }

    /** Erreurs qui justifient de réessayer tout le lot plus tard. */
    private static function estPanneTechnique(PDOException $e): bool
    {
        $code = (string) $e->getCode();
        return in_array(substr($code, 0, 2), ['08', '40', '53', '57', '58', 'XX'], true);
    }

    /** Message en français, sans détail technique, pour l'utilisateur. */
    public static function traduire(PDOException $e): string
    {
        $code = (string) ($e->errorInfo[0] ?? $e->getCode());
        $brut = (string) ($e->errorInfo[2] ?? $e->getMessage());
        // Message levé par nos propres règles (triggers) : déjà en français
        if (preg_match('/ERROR:\s+(.*?)(\n|$)/u', $brut, $m)) {
            $message = trim($m[1]);
            $estAnglais = preg_match('/^(new row|duplicate key|insert or update|update or delete|null value|invalid input|violates|value too long|column|relation|permission denied|new row violates)/i', $message) === 1;
            if (!$estAnglais && $message !== '') {
                return $message;
            }
        }
        return match ($code) {
            '42501'          => 'Accès refusé : cet élément appartient à un autre atelier ou votre rôle ne le permet pas.',
            '23503'          => 'Un élément lié est introuvable (supprimé, pas encore synchronisé, ou d’un autre atelier).',
            '23505'          => 'Cet élément existe déjà (doublon).',
            '23502'          => 'Un champ obligatoire est manquant.',
            '23514'          => 'Une valeur n’est pas autorisée pour ce champ.',
            '22P02', '22007', '22008', '22003', '22001' => 'Une valeur a un format invalide.',
            default          => 'Modification refusée par le serveur.',
        };
    }
}
