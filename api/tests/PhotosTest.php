<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Db;
use Horo\S3;
use PDO;

final class PhotosTest extends TestApi
{
    public function testSignatureConformeAuStandardAws(): void
    {
        // Exemple officiel de la documentation AWS (Signature V4, URL pré-signée)
        $s3 = new S3('x', 'https://examplebucket.s3.amazonaws.com', '', 'us-east-1',
            'AKIAIOSFODNN7EXAMPLE', 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY');
        $url = $s3->urlPresignee('GET', 'test.txt', 86400, [], gmmktime(0, 0, 0, 5, 24, 2013));
        $this->assertStringEndsWith('X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404', $url);
    }

    public function testUrlPasseeParLAppMaisSigneePourLeStockage(): void
    {
        // Production : l'app envoie à https://app…/stockage/…, Caddy transmet au stockage.
        // La signature doit être celle d'une URL directe vers le stockage.
        $t = gmmktime(0, 0, 0, 5, 24, 2013);
        $direct = new S3('x', 'https://examplebucket.s3.amazonaws.com', '', 'us-east-1',
            'AKIAIOSFODNN7EXAMPLE', 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY');
        $parApp = new S3('x', 'https://app.horomanager.com/stockage', '', 'us-east-1',
            'AKIAIOSFODNN7EXAMPLE', 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', 'https://examplebucket.s3.amazonaws.com');
        $urlDirecte = $direct->urlPresignee('GET', 'test.txt', 86400, [], $t);
        $urlApp = $parApp->urlPresignee('GET', 'test.txt', 86400, [], $t);
        $this->assertStringStartsWith('https://app.horomanager.com/stockage/test.txt?', $urlApp);
        $this->assertSame(parse_url($urlDirecte, PHP_URL_QUERY), parse_url($urlApp, PHP_URL_QUERY), 'même signature');
    }

    public function testUrlPresigneePourUneReparationDeSonAtelier(): void
    {
        $reparation = Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => (string) $p->query('SELECT id FROM reparations LIMIT 1')->fetchColumn());
        $jeton = $this->connecter('horloger@demo.local');
        $reponse = $this->appel('POST', '/api/photos/presign',
            ['reparation_id' => $reparation, 'taille_octets' => 250000, 'type' => 'image/jpeg'], $this->auth($jeton));
        $this->assertSame(200, $reponse->getStatusCode(), (string) $reponse->getBody());
        $d = $this->json($reponse);
        $this->assertStringStartsWith(self::GENEVE . '/' . $reparation . '/', $d['cle']);
        $this->assertStringEndsWith('.jpg', $d['cle']);
        $this->assertStringContainsString('X-Amz-Signature=', $d['upload_url']);
        $this->assertStringContainsString('X-Amz-Expires=600', $d['upload_url']);
        $this->assertStringContainsString('content-length', $d['upload_url']);
        $this->assertSame('250000', $d['entetes']['Content-Length']);

        // Lecture : autorisée pour sa clé, refusée pour une clé d'un autre atelier
        $ok = $this->appel('POST', '/api/photos/lecture', ['cle' => $d['cle']], $this->auth($jeton));
        $this->assertSame(200, $ok->getStatusCode());
        $autre = str_replace(self::GENEVE, self::ANNECY, $d['cle']);
        $this->assertSame(403, $this->appel('POST', '/api/photos/lecture', ['cle' => $autre], $this->auth($jeton))->getStatusCode());
    }

    public function testPhotoTropLourdeOuReparationDunAutreAtelierRefusee(): void
    {
        $jeton = $this->connecter('horloger@demo.local');
        $reparationGeneve = Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => (string) $p->query('SELECT id FROM reparations LIMIT 1')->fetchColumn());
        $trop = $this->appel('POST', '/api/photos/presign',
            ['reparation_id' => $reparationGeneve, 'taille_octets' => 11 * 1024 * 1024], $this->auth($jeton));
        $this->assertSame(400, $trop->getStatusCode());

        $reparationAnnecy = Db::pourAtelier(self::ANNECY, null, fn (PDO $p) => (string) $p->query('SELECT id FROM reparations LIMIT 1')->fetchColumn());
        $autre = $this->appel('POST', '/api/photos/presign',
            ['reparation_id' => $reparationAnnecy, 'taille_octets' => 1000], $this->auth($jeton));
        $this->assertSame(404, $autre->getStatusCode());
    }
}
