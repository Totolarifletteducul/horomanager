<?php
declare(strict_types=1);

namespace Horo;

use PDO;

/**
 * Tâches planifiées (conteneur « taches », toutes les 5 minutes) :
 *  1. avis de changement de statut (« devis prêt », « montre prête ») ;
 *  2. relances « montre prête non retirée » (J+7, J+30, J+90 par défaut).
 * Chaque email part dans sa propre transaction : la base ne note l'envoi
 * qu'une fois l'email accepté par le serveur SMTP. Jamais deux fois.
 */
final class Taches
{
    /** @return array{avis: int, relances: int, erreurs: int} */
    public static function executer(?\DateTimeImmutable $maintenant = null, int $max = 200): array
    {
        $pdo = Db::connexion();
        $url = Config::get('URL_PORTAIL', 'http://localhost:5173/suivi');
        $n = ['avis' => 0, 'relances' => 0, 'erreurs' => 0];

        // 1. Avis de statut
        for ($i = 0; $i < $max; $i++) {
            $pdo->beginTransaction();
            $ligne = $pdo->query('SELECT * FROM emails_prendre()')->fetch();
            if ($ligne === false) {
                $pdo->commit();
                break;
            }
            $c = json_decode($ligne['contexte'], true);
            try {
                if (empty($c['email']) || !filter_var($c['email'], FILTER_VALIDATE_EMAIL)) {
                    throw new \RuntimeException('client sans email');
                }
                [$sujet, $texte] = Modeles::rendre($ligne['type'], $c, $url);
                Courriel::envoyer($c['email'], $sujet, $texte, [], $c['atelier_email'] ?: null, $c['atelier']);
                $pdo->prepare('SELECT emails_terminer(:id, NULL)')->execute([':id' => $ligne['email_id']]);
                $pdo->commit();
                $n['avis']++;
            } catch (\Throwable $e) {
                // Noté comme tentative ratée (5 au plus), puis on passe au suivant
                $pdo->prepare('SELECT emails_terminer(:id, :e)')->execute([':id' => $ligne['email_id'], ':e' => mb_substr($e->getMessage(), 0, 300)]);
                $pdo->commit();
                $n['erreurs']++;
            }
        }

        // 2. Relances
        $quand = ($maintenant ?? new \DateTimeImmutable())->format(DATE_ATOM);
        for ($i = 0; $i < $max; $i++) {
            $pdo->beginTransaction();
            $q = $pdo->prepare('SELECT * FROM relance_prendre(:m)');
            $q->execute([':m' => $quand]);
            $ligne = $q->fetch();
            if ($ligne === false) {
                $pdo->commit();
                break;
            }
            $c = json_decode($ligne['contexte'], true);
            try {
                [$sujet, $texte] = Modeles::rendre('relance', $c, $url, (int) $ligne['jours']);
                Courriel::envoyer($c['email'], $sujet, $texte, [], $c['atelier_email'] ?: null, $c['atelier']);
                $pdo->commit();
                $n['relances']++;
            } catch (\Throwable $e) {
                $pdo->rollBack();   // rien n'est compté : on réessaiera au prochain passage
                $n['erreurs']++;
                break;
            }
        }
        return $n;
    }
}
