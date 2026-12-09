<?php
declare(strict_types=1);

namespace Horo\Routes;

use Horo\ApiErreur;
use Horo\Db;
use Horo\Http;
use Horo\Session;
use PDO;
use PDOException;
use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;
use Slim\App;

/**
 * RGPD / nLPD : anonymisation d'un client (propriétaire uniquement).
 * L'export des données, lui, se fait dans l'app à partir de la base locale.
 */
final class Clients
{
    public static function enregistrer(App $app): void
    {
        $app->post('/api/clients/{id}/anonymiser', self::anonymiser(...));
    }

    private static function anonymiser(Request $requete, Response $reponse, array $args): Response
    {
        $s = Session::exiger($requete);
        if ($s['role'] !== 'proprietaire') {
            throw ApiErreur::interdit('Seul le propriétaire de l’atelier peut anonymiser un client.');
        }
        $id = Http::uuid($args['id'] ?? null, 'id');
        try {
            Db::pourAtelier($s['atelier_id'], $s['membre_id'], function (PDO $pdo) use ($id): void {
                $pdo->prepare('SELECT anonymiser_client(:id)')->execute([':id' => $id]);
            });
        } catch (PDOException $e) {
            if (($e->errorInfo[0] ?? '') === 'P0002') {   // no_data_found
                throw ApiErreur::introuvable('Client introuvable ou déjà anonymisé.');
            }
            throw $e;
        }
        return Http::json($reponse, ['ok' => true, 'message' => 'Client anonymisé.']);
    }
}
