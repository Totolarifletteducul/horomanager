<?php
declare(strict_types=1);

namespace Horo\Routes;

use Horo\ApiErreur;
use Horo\Cles;
use Horo\Config;
use Horo\Ecritures;
use Horo\Http;
use Horo\Jwt;
use Horo\Session;
use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;
use Slim\App;

/**
 * Ce dont PowerSync a besoin :
 *  - GET  /api/.well-known/jwks.json  clé publique (PowerSync vérifie nos jetons)
 *  - GET  /api/powersync/token        jeton de 5 minutes pour l'appareil
 *  - POST /api/powersync/upload       modifications faites dans l'app (en ligne ou hors-ligne)
 */
final class PowerSync
{
    public const DUREE_JETON = 300;

    public static function enregistrer(App $app): void
    {
        $app->get('/api/.well-known/jwks.json', function (Request $q, Response $r): Response {
            return Http::json($r, Cles::jwks())->withHeader('Cache-Control', 'public, max-age=300');
        });
        $app->get('/api/powersync/token', self::jeton(...));
        $app->post('/api/powersync/upload', self::upload(...));
    }

    private static function jeton(Request $requete, Response $reponse): Response
    {
        $s = Session::exiger($requete);
        $jeton = Jwt::signer([
            'aud'        => Jwt::AUD_POWERSYNC,
            'sub'        => $s['sub'],
            'atelier_id' => $s['atelier_id'],
            'membre_id'  => $s['membre_id'],
            'role'       => $s['role'],
        ], self::DUREE_JETON);
        return Http::json($reponse, [
            'token'      => $jeton,
            'endpoint'   => Config::get('POWERSYNC_URL_PUBLIQUE', 'http://localhost:8080'),
            'expires_at' => gmdate('c', time() + self::DUREE_JETON),
        ]);
    }

    private static function upload(Request $requete, Response $reponse): Response
    {
        $s = Session::exiger($requete);
        $corps = Http::corps($requete);
        $operations = $corps['batch'] ?? $corps['operations'] ?? null;
        if (!is_array($operations) || !array_is_list($operations)) {
            throw ApiErreur::requeteInvalide('Le champ « batch » doit être une liste d’opérations.');
        }
        if (count($operations) > Ecritures::MAX_OPERATIONS) {
            throw ApiErreur::requeteInvalide('Lot trop gros (maximum ' . Ecritures::MAX_OPERATIONS . ' opérations).');
        }
        $resultats = (new Ecritures($s['atelier_id'], $s['membre_id'], $s['role']))->appliquer($operations);
        $refus = count(array_filter($resultats, fn ($r) => $r['statut'] !== 'ok'));
        return Http::json($reponse, [
            'nb_ok'      => count($resultats) - $refus,
            'nb_refuses' => $refus,
            'resultats'  => $resultats,
        ]);
    }
}
