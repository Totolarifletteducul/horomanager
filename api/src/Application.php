<?php
declare(strict_types=1);

namespace Horo;

use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;
use Psr\Http\Server\RequestHandlerInterface as Handler;
use Slim\App;
use Slim\Exception\HttpException;
use Slim\Factory\AppFactory;

/**
 * Construction de l'API : middlewares (CORS, journal, erreurs) + routes.
 * Les routes elles-mêmes sont dans src/Routes/.
 */
final class Application
{
    public static function creer(): App
    {
        $app = AppFactory::create();
        $app->addBodyParsingMiddleware();
        $app->addRoutingMiddleware();

        Routes\Auth::enregistrer($app);
        Routes\PowerSync::enregistrer($app);
        Routes\Photos::enregistrer($app);
        Routes\Portail::enregistrer($app);
        Routes\Clients::enregistrer($app);
        Routes\Documents::enregistrer($app);

        $app->get('/api/health', function (Request $requete, Response $reponse): Response {
            try {
                Db::connexion()->query('SELECT 1');
                return Http::json($reponse, ['status' => 'ok', 'base' => 'ok']);
            } catch (\Throwable) {
                return Http::json($reponse, ['status' => 'erreur', 'base' => 'injoignable'], 503);
            }
        });

        // Ordre d'exécution : le dernier ajouté passe en premier.
        $app->add(self::erreurs(...));
        $app->add(self::cors(...));
        $app->add(self::journal(...));
        return $app;
    }

    /** Toute erreur devient un JSON uniforme {"erreur": {"code", "message"}}. */
    private static function erreurs(Request $requete, Handler $suite): Response
    {
        try {
            return $suite->handle($requete);
        } catch (ApiErreur $e) {
            $corps = ['erreur' => ['code' => $e->codeErreur, 'message' => $e->getMessage()] + $e->details];
            $statut = $e->statut;
        } catch (HttpException $e) {
            $statut = $e->getCode();
            $corps = ['erreur' => [
                'code'    => $statut === 404 ? 'introuvable' : ($statut === 405 ? 'methode_non_autorisee' : 'requete_invalide'),
                'message' => $statut === 404 ? 'Adresse inconnue.' : ($statut === 405 ? 'Méthode non autorisée.' : 'Requête invalide.'),
            ]];
        } catch (\Throwable $e) {
            $statut = 500;
            $corps = ['erreur' => ['code' => 'erreur_serveur', 'message' => 'Erreur interne du serveur. Réessayez dans un instant.']];
            // Journal technique : type et emplacement, jamais de données personnelles
            error_log(json_encode([
                'niveau' => 'erreur', 'type' => $e::class,
                'ou' => basename($e->getFile()) . ':' . $e->getLine(),
                'message' => Config::estDev() ? $e->getMessage() : null,
            ], JSON_UNESCAPED_UNICODE) ?: 'erreur');
            if ($e instanceof \PDOException && in_array(substr((string) $e->getCode(), 0, 2), ['08', '57'], true)) {
                $statut = 503;
                $corps['erreur'] = ['code' => 'base_indisponible', 'message' => 'Base de données momentanément indisponible.'];
            }
        }
        return Http::json(new \Slim\Psr7\Response(), $corps, $statut);
    }

    /** CORS : seules les origines de l'app sont acceptées (liste CORS_ORIGINS). */
    private static function cors(Request $requete, Handler $suite): Response
    {
        $origine = $requete->getHeaderLine('Origin');
        $autorisees = Config::liste(
            'CORS_ORIGINS',
            'http://localhost:5173,http://127.0.0.1:5173,tauri://localhost,http://tauri.localhost,capacitor://localhost,https://localhost'
        );
        // « Pré-vol » du navigateur : on répond directement, sans passer par les routes
        $reponse = $requete->getMethod() === 'OPTIONS'
            ? new \Slim\Psr7\Response(204)
            : $suite->handle($requete);
        if ($origine !== '' && in_array($origine, $autorisees, true)) {
            $reponse = $reponse
                ->withHeader('Access-Control-Allow-Origin', $origine)
                ->withHeader('Access-Control-Allow-Credentials', 'true')
                ->withHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
                ->withHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
                ->withHeader('Access-Control-Max-Age', '600')
                ->withAddedHeader('Vary', 'Origin');
        }
        return $reponse;
    }

    /**
     * Journal d'accès en JSON : méthode, chemin, code, durée.
     * Pas d'email, pas d'IP, pas de jeton (le jeton du portail est masqué).
     */
    private static function journal(Request $requete, Handler $suite): Response
    {
        $debut = microtime(true);
        $reponse = $suite->handle($requete);
        if (Config::get('JOURNAL_ACCES', '1') === '1') {
            $chemin = preg_replace('#^/api/suivi/.+#', '/api/suivi/***', $requete->getUri()->getPath());
            error_log((string) json_encode([
                'methode' => $requete->getMethod(),
                'chemin'  => $chemin,
                'code'    => $reponse->getStatusCode(),
                'ms'      => (int) round((microtime(true) - $debut) * 1000),
            ]));
        }
        return $reponse;
    }
}
