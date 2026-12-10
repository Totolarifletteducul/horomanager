<?php
declare(strict_types=1);

/**
 * Tâches planifiées : lancé toutes les 5 minutes par le conteneur « taches »
 * (docker-compose.yml). À la main : docker compose exec api php bin/taches.php
 */
require __DIR__ . '/../vendor/autoload.php';

$r = Horo\Taches::executer();
if ($r['avis'] || $r['relances'] || $r['erreurs']) {
    fwrite(STDOUT, gmdate('c') . " avis={$r['avis']} relances={$r['relances']} erreurs={$r['erreurs']}\n");
}
