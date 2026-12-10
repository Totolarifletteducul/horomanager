<?php
declare(strict_types=1);

/**
 * Préparation au démarrage de l'API (lancé automatiquement par docker compose) :
 *  1. crée les clés de signature des jetons si elles n'existent pas (dossier keys/) ;
 *  2. crée le bucket des photos s'il n'existe pas ;
 *  3. en production (S3_CORS_ORIGINES rempli) : règle le CORS du bucket.
 * Sans danger si on le relance : rien n'est écrasé.
 */
require __DIR__ . '/../vendor/autoload.php';

use Horo\Cles;
use Horo\S3;

echo Cles::genererSiAbsentes()
    ? "Clés de signature créées dans " . Cles::dossier() . "\n"
    : "Clés de signature : présentes.\n";

// Le stockage peut démarrer un peu après l'API : quelques essais
for ($essai = 1; $essai <= 10; $essai++) {
    try {
        $message = S3::depuisConfig()->creerBucketSiAbsent();
        echo $message . "\n";
        if (!str_contains($message, 'impossible')) {
            $origines = \Horo\Config::liste('S3_CORS_ORIGINES', '-');
            if ($origines !== [] && $origines !== ['-']) {
                echo S3::depuisConfig()->configurerCors($origines) . "\n";
            }
            break;
        }
    } catch (\Throwable $e) {
        echo "Stockage photos : " . $e->getMessage() . "\n";
        break;
    }
    sleep(2);
}
