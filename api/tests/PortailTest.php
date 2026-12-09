<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Db;
use Horo\Http;
use PDO;

final class PortailTest extends TestApi
{
    public function testSuiviAvecUnJetonValide(): void
    {
        $jeton = Db::pourAtelier(self::GENEVE, null,
            fn (PDO $p) => (string) $p->query("SELECT public_token FROM reparations WHERE statut <> 'rendue' LIMIT 1")->fetchColumn());
        $reponse = $this->appel('GET', '/api/suivi/' . $jeton);
        $this->assertSame(200, $reponse->getStatusCode(), (string) $reponse->getBody());
        $d = $this->json($reponse);
        $this->assertMatchesRegularExpression('/^R-\d{4}-\d{4}$/', $d['numero']);
        $this->assertArrayHasKey('statut_libelle', $d);
        $this->assertArrayNotHasKey('client', $d, 'aucune donnée personnelle du client');
        $this->assertSame('no-store', $reponse->getHeaderLine('Cache-Control'));
    }

    public function testJetonInconnuOuInvalide(): void
    {
        $this->assertSame(404, $this->appel('GET', '/api/suivi/' . Http::nouvelUuid())->getStatusCode());
        $this->assertSame(400, $this->appel('GET', '/api/suivi/abc')->getStatusCode());
    }

    public function testLimiteDeConsultationsParIp(): void
    {
        $code = 0;
        for ($i = 0; $i <= 30; $i++) {
            $code = $this->appel('GET', '/api/suivi/' . Http::nouvelUuid())->getStatusCode();
        }
        $this->assertSame(429, $code);
    }
}
