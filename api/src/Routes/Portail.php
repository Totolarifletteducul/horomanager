<?php
declare(strict_types=1);

namespace Horo\Routes;

use Horo\ApiErreur;
use Horo\Db;
use Horo\Http;
use Horo\Limiteur;
use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;
use Slim\App;

/**
 * Portail client : GET /api/suivi/{jeton}
 * Page publique (sans connexion), lien imprimé sur le ticket / le QR code.
 * Connexion à la base avec portail_role : il ne voit aucune table, seulement
 * la fonction portail_suivi() qui renvoie le strict nécessaire.
 */
final class Portail
{
    public const MAX_PAR_MINUTE = 30;

    public static function enregistrer(App $app): void
    {
        $app->get('/api/suivi/{jeton}', self::suivi(...));
    }

    private static function suivi(Request $requete, Response $reponse, array $args): Response
    {
        Limiteur::frapper('suivi-ip:' . Http::ip($requete), self::MAX_PAR_MINUTE, 60,
            'Trop de consultations. Réessayez dans une minute.');

        $jeton = $args['jeton'] ?? '';
        if (!Http::estUuid($jeton)) {
            throw ApiErreur::requeteInvalide('Lien de suivi invalide.');
        }
        $q = Db::connexionPortail()->prepare('SELECT portail_suivi(:t)');
        $q->execute([':t' => strtolower($jeton)]);
        $suivi = $q->fetchColumn();
        if (!is_string($suivi)) {
            throw ApiErreur::introuvable('Suivi introuvable ou expiré.');
        }
        $reponse->getBody()->write($suivi);
        return $reponse
            ->withHeader('Content-Type', 'application/json; charset=utf-8')
            ->withHeader('Cache-Control', 'no-store')
            ->withHeader('X-Robots-Tag', 'noindex');
    }
}
