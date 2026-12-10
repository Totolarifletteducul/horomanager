<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Db;
use Horo\Http;
use PDO;

/** Mesures de réglage, étanchéité, profil de tolérances (étape B6). */
final class MesuresTest extends TestApi
{
    public function testMesuresApresVisiblesDansLePortail(): void
    {
        $m = Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => $p->query('SELECT id, client_id FROM montres LIMIT 1')->fetch());
        $jeton = $this->connecter('horloger@demo.local');
        $rep = Http::nouvelUuid();
        $token = Http::nouvelUuid();
        $mesure = Http::nouvelUuid();
        $batch = [
            ['op' => 'PUT', 'table' => 'reparations', 'id' => $rep, 'data' => ['client_id' => $m['client_id'], 'montre_id' => $m['id'], 'statut' => 'en_reparation', 'public_token' => $token, 'profil_tolerance' => 'chronometre', 'client_voit_mesures' => true]],
            ['op' => 'PUT', 'table' => 'mesures_reglage', 'id' => Http::nouvelUuid(), 'data' => ['reparation_id' => $rep, 'moment' => 'avant', 'position' => 'CH', 'marche_s_j' => 25.5, 'amplitude_deg' => 210]],
            ['op' => 'PUT', 'table' => 'mesures_reglage', 'id' => $mesure, 'data' => ['reparation_id' => $rep, 'moment' => 'apres', 'position' => 'CH', 'marche_s_j' => 4, 'amplitude_deg' => 290, 'defaut_repere_ms' => 0.2]],
            ['op' => 'PATCH', 'table' => 'mesures_reglage', 'id' => $mesure, 'data' => ['marche_s_j' => 3]],
            ['op' => 'PUT', 'table' => 'tests_etancheite', 'id' => Http::nouvelUuid(), 'data' => ['reparation_id' => $rep, 'pression_bar' => 10, 'resultat' => 'ok', 'methode' => 'air']],
        ];
        $r = $this->json($this->appel('POST', '/api/powersync/upload', ['batch' => $batch], $this->auth($jeton)));
        $this->assertSame(5, $r['nb_ok'], json_encode($r, JSON_UNESCAPED_UNICODE));

        $profil = Db::pourAtelier(self::GENEVE, null, function (PDO $p) use ($rep) {
            $q = $p->prepare('SELECT profil_tolerance FROM reparations WHERE id = :id');
            $q->execute([':id' => $rep]);
            return $q->fetchColumn();
        });
        $this->assertSame('chronometre', $profil);

        $suivi = json_encode($this->json($this->appel('GET', '/api/suivi/' . $token)), JSON_UNESCAPED_UNICODE);
        $this->assertStringContainsString('290', $suivi, 'mesure après dans le portail');
        $this->assertStringNotContainsString('210', $suivi, 'jamais les mesures avant');
    }

    public function testValeursImpossiblesRefusees(): void
    {
        $rep = Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => $p->query('SELECT id FROM reparations LIMIT 1')->fetchColumn());
        $jeton = $this->connecter('horloger@demo.local');
        $r = $this->json($this->appel('POST', '/api/powersync/upload', ['batch' => [
            ['op' => 'PUT', 'table' => 'mesures_reglage', 'id' => Http::nouvelUuid(), 'data' => ['reparation_id' => $rep, 'moment' => 'apres', 'position' => 'CH', 'amplitude_deg' => 450]],
            ['op' => 'PUT', 'table' => 'mesures_reglage', 'id' => Http::nouvelUuid(), 'data' => ['reparation_id' => $rep, 'moment' => 'apres', 'position' => 'XX']],
            ['op' => 'PUT', 'table' => 'tests_etancheite', 'id' => Http::nouvelUuid(), 'data' => ['reparation_id' => $rep, 'pression_bar' => 0, 'resultat' => 'ok']],
        ]], $this->auth($jeton)));
        $this->assertSame(0, $r['nb_ok']);
    }
}
