<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Application;
use PHPUnit\Framework\TestCase;
use Psr\Http\Message\ResponseInterface;
use Slim\App;
use Slim\Psr7\Factory\ServerRequestFactory;

/** Outils communs : appeler l'API sans passer par le réseau. */
abstract class TestApi extends TestCase
{
    public const GENEVE = '11111111-1111-4111-8111-111111111111';
    public const ANNECY = '22222222-2222-4222-8222-222222222222';
    public const MDP_DEMO = 'demo1234';

    protected static ?App $app = null;
    protected string $ip;

    protected function setUp(): void
    {
        self::$app ??= Application::creer();
        // Adresse IP différente à chaque test : les limites de tentatives ne se mélangent pas
        $this->ip = '10.' . random_int(0, 255) . '.' . random_int(0, 255) . '.' . random_int(1, 254);
    }

    /**
     * @param array<string, mixed>|null $corps
     * @param array<string, string> $entetes
     * @param array<string, string> $cookies
     */
    protected function appel(string $methode, string $chemin, ?array $corps = null, array $entetes = [], array $cookies = []): ResponseInterface
    {
        $requete = (new ServerRequestFactory())->createServerRequest($methode, $chemin, ['REMOTE_ADDR' => $this->ip]);
        foreach ($entetes as $nom => $valeur) {
            $requete = $requete->withHeader($nom, $valeur);
        }
        if ($cookies !== []) {
            $requete = $requete->withCookieParams($cookies);
        }
        if ($corps !== null) {
            $requete = $requete->withHeader('Content-Type', 'application/json');
            $requete->getBody()->write((string) json_encode($corps));
            $requete->getBody()->rewind();
        }
        return self::$app->handle($requete);
    }

    /** @return array<string, mixed> */
    protected function json(ResponseInterface $reponse): array
    {
        $donnees = json_decode((string) $reponse->getBody(), true);
        $this->assertIsArray($donnees, 'Réponse non JSON : ' . $reponse->getBody());
        return $donnees;
    }

    /** Se connecte et renvoie le jeton d'accès. */
    protected function connecter(string $email): string
    {
        $reponse = $this->appel('POST', '/api/auth/login', ['email' => $email, 'mot_de_passe' => self::MDP_DEMO]);
        $this->assertSame(200, $reponse->getStatusCode(), (string) $reponse->getBody());
        return $this->json($reponse)['jeton_acces'];
    }

    /** @return array<string, string> */
    protected function auth(string $jeton): array
    {
        return ['Authorization' => 'Bearer ' . $jeton];
    }
}
