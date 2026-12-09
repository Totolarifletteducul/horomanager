<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Session;

final class ConnexionTest extends TestApi
{
    public function testConnexionReussieDonneUnJetonEtUnCookie(): void
    {
        $reponse = $this->appel('POST', '/api/auth/login', ['email' => 'proprio@demo.local', 'mot_de_passe' => self::MDP_DEMO]);
        $this->assertSame(200, $reponse->getStatusCode());
        $donnees = $this->json($reponse);
        $this->assertNotEmpty($donnees['jeton_acces']);
        $this->assertSame(self::GENEVE, $donnees['atelier']['id']);
        $this->assertSame('proprietaire', $donnees['utilisateur']['role']);

        $cookie = $reponse->getHeaderLine('Set-Cookie');
        $this->assertStringContainsString(Session::COOKIE . '=', $cookie);
        $this->assertStringContainsString('HttpOnly', $cookie);
    }

    public function testMauvaisMotDePasseRefuse(): void
    {
        $reponse = $this->appel('POST', '/api/auth/login', ['email' => 'horloger@demo.local', 'mot_de_passe' => 'faux-mot-de-passe']);
        $this->assertSame(401, $reponse->getStatusCode());
        $this->assertSame('Email ou mot de passe incorrect.', $this->json($reponse)['erreur']['message']);
        // On remet le compteur de cet email à zéro pour les tests suivants
        $this->connecter('horloger@demo.local');
    }

    public function testCompteInconnuMemeMessage(): void
    {
        $reponse = $this->appel('POST', '/api/auth/login', ['email' => 'personne@nulle.part', 'mot_de_passe' => 'x']);
        $this->assertSame(401, $reponse->getStatusCode());
        $this->assertSame('Email ou mot de passe incorrect.', $this->json($reponse)['erreur']['message']);
    }

    public function testCinqEchecsBloquentLaSixiemeTentative(): void
    {
        $email = 'inconnu-' . bin2hex(random_bytes(4)) . '@test.local';
        for ($i = 1; $i <= 5; $i++) {
            $this->assertSame(401, $this->appel('POST', '/api/auth/login', ['email' => $email, 'mot_de_passe' => 'x'])->getStatusCode());
        }
        $reponse = $this->appel('POST', '/api/auth/login', ['email' => $email, 'mot_de_passe' => 'x']);
        $this->assertSame(429, $reponse->getStatusCode());
        $this->assertSame('trop_de_requetes', $this->json($reponse)['erreur']['code']);
    }

    public function testRafraichissementPuisAncienCookieRefuse(): void
    {
        $login = $this->appel('POST', '/api/auth/login', ['email' => 'comptoir@demo.local', 'mot_de_passe' => self::MDP_DEMO]);
        preg_match('/' . Session::COOKIE . '=([^;]+)/', $login->getHeaderLine('Set-Cookie'), $m);
        $cookie = rawurldecode($m[1]);

        $r1 = $this->appel('POST', '/api/auth/refresh', null, [], [Session::COOKIE => $cookie]);
        $this->assertSame(200, $r1->getStatusCode());
        $this->assertSame('comptoir', $this->json($r1)['utilisateur']['role']);

        // Le même cookie ne sert qu'une fois (rotation)
        $r2 = $this->appel('POST', '/api/auth/refresh', null, [], [Session::COOKIE => $cookie]);
        $this->assertSame(401, $r2->getStatusCode());
    }

    public function testSansJetonAccesRefuse(): void
    {
        $this->assertSame(401, $this->appel('GET', '/api/powersync/token')->getStatusCode());
        $this->assertSame(401, $this->appel('GET', '/api/powersync/token', null, ['Authorization' => 'Bearer abc.def.ghi'])->getStatusCode());
    }

    public function testMotDePasseOublieEnvoieToujoursLaMemeReponse(): void
    {
        $inconnu = $this->appel('POST', '/api/auth/mot-de-passe/oubli', ['email' => 'personne@nulle.part']);
        $this->assertSame(200, $inconnu->getStatusCode());
        $this->assertTrue($this->json($inconnu)['ok']);
    }

    public function testLienDeReinitialisationInvalideRefuse(): void
    {
        $reponse = $this->appel('POST', '/api/auth/mot-de-passe/reinitialiser', ['jeton' => 'faux', 'mot_de_passe' => 'un-mot-de-passe-long']);
        $this->assertSame(400, $reponse->getStatusCode());
    }
}
