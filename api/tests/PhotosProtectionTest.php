<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Db;
use Horo\Http;
use PDO;

/** Photos créées hors-ligne avec leur clé ; photos de réception protégées (étape B7). */
final class PhotosProtectionTest extends TestApi
{
    private function upload(string $jeton, array $batch): array
    {
        return $this->json($this->appel('POST', '/api/powersync/upload', ['batch' => $batch], $this->auth($jeton)));
    }

    public function testCleCalculeeParLAppEtProtectionReception(): void
    {
        $rep = Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => $p->query('SELECT id FROM reparations LIMIT 1')->fetchColumn());
        $horloger = $this->connecter('horloger@demo.local');
        $comptoir = $this->connecter('comptoir@demo.local');
        $recep = Http::nouvelUuid();
        $diag = Http::nouvelUuid();
        $cle = fn (string $id) => self::GENEVE . "/{$rep}/{$id}.jpg";

        $r = $this->upload($comptoir, [
            ['op' => 'PUT', 'table' => 'photos', 'id' => $recep, 'data' => ['reparation_id' => $rep, 'cle_s3' => $cle($recep), 'type' => 'reception', 'taille_octets' => 120000]],
            ['op' => 'PUT', 'table' => 'photos', 'id' => $diag, 'data' => ['reparation_id' => $rep, 'cle_s3' => $cle($diag), 'type' => 'diagnostic']],
            // clé qui ne correspond pas à l'atelier / la réparation : refusée
            ['op' => 'PUT', 'table' => 'photos', 'id' => Http::nouvelUuid(), 'data' => ['reparation_id' => $rep, 'cle_s3' => 'autre-atelier/x/y.jpg', 'type' => 'autre']],
        ]);
        $this->assertSame(2, $r['nb_ok'], json_encode($r, JSON_UNESCAPED_UNICODE));

        // L'adresse d'envoi vise exactement la clé calculée par l'app
        $p = $this->json($this->appel('POST', '/api/photos/presign',
            ['reparation_id' => $rep, 'taille_octets' => 120000, 'type' => 'image/jpeg', 'photo_id' => $recep], $this->auth($comptoir)));
        $this->assertSame($cle($recep), $p['cle']);

        // Le comptoir ne retire pas la photo de réception, ni ne change son type ; l'autre oui
        $this->assertSame(0, $this->upload($comptoir, [['op' => 'DELETE', 'table' => 'photos', 'id' => $recep]])['nb_ok']);
        $this->assertSame(0, $this->upload($comptoir, [['op' => 'PATCH', 'table' => 'photos', 'id' => $recep, 'data' => ['type' => 'autre']]])['nb_ok']);
        $this->assertSame(1, $this->upload($comptoir, [['op' => 'DELETE', 'table' => 'photos', 'id' => $diag]])['nb_ok']);
        // L'atelier peut la retirer
        $this->assertSame(1, $this->upload($horloger, [['op' => 'DELETE', 'table' => 'photos', 'id' => $recep]])['nb_ok']);
    }
}
