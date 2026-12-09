<?php
declare(strict_types=1);

use Horo\Db;
use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;
use Slim\Factory\AppFactory;

require __DIR__ . '/../vendor/autoload.php';

$app = AppFactory::create();
$app->addBodyParsingMiddleware();
$app->addRoutingMiddleware();
$app->addErrorMiddleware(getenv('APP_ENV') === 'dev', true, true);

/**
 * Santé de l'API : répond {"status":"ok"} si la base répond.
 * http://localhost:8000/api/health
 */
$app->get('/api/health', function (Request $requete, Response $reponse): Response {
    $etat = ['status' => 'ok', 'base' => 'ok'];
    $code = 200;
    try {
        Db::connexion()->query('SELECT 1');
    } catch (\Throwable $e) {
        $etat = ['status' => 'erreur', 'base' => 'injoignable'];
        $code = 503;
    }
    $reponse->getBody()->write((string) json_encode($etat));
    return $reponse->withHeader('Content-Type', 'application/json')->withStatus($code);
});

// Les routes de connexion, de synchronisation et de photos arrivent à l'étape A3.

$app->run();
