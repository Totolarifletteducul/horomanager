<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Db;
use Horo\Http;
use PDO;

final class AnonymisationTest extends TestApi
{
    private function creerClient(string $jeton): string
    {
        $id = Http::nouvelUuid();
        $batch = [
            ['op' => 'PUT', 'table' => 'clients', 'id' => $id, 'data' => [
                'prenom' => 'Jeanne', 'nom' => 'Testeuse', 'email' => 'jeanne@exemple.ch', 'telephone' => '+41 79 111 22 33',
            ]],
            // une modification : le journal d'audit en garde une copie
            ['op' => 'PATCH', 'table' => 'clients', 'id' => $id, 'data' => ['ville' => 'Genève']],
        ];
        $r = $this->appel('POST', '/api/powersync/upload', ['batch' => $batch], $this->auth($jeton));
        $this->assertSame(2, $this->json($r)['nb_ok']);
        return $id;
    }

    public function testSeulLeProprietairePeutAnonymiser(): void
    {
        $id = $this->creerClient($this->connecter('proprio@demo.local'));
        $comptoir = $this->connecter('comptoir@demo.local');
        $this->assertSame(403, $this->appel('POST', "/api/clients/{$id}/anonymiser", null, $this->auth($comptoir))->getStatusCode());
    }

    public function testAnonymisationEffaceLesDonneesPersonnellesEtLeJournal(): void
    {
        $jeton = $this->connecter('proprio@demo.local');
        $id = $this->creerClient($jeton);

        $r = $this->appel('POST', "/api/clients/{$id}/anonymiser", null, $this->auth($jeton));
        $this->assertSame(200, $r->getStatusCode(), (string) $r->getBody());

        [$client, $journal] = Db::pourAtelier(self::GENEVE, null, function (PDO $pdo) use ($id) {
            $q = $pdo->prepare('SELECT * FROM clients WHERE id = :id');
            $q->execute([':id' => $id]);
            $j = $pdo->prepare("SELECT avant::text || ' ' || coalesce(apres::text, '') FROM audit_log WHERE table_nom = 'clients' AND enregistrement_id = :id");
            $j->execute([':id' => $id]);
            return [$q->fetch(), implode(' ', $j->fetchAll(PDO::FETCH_COLUMN))];
        });
        $this->assertSame('Client anonymisé', $client['nom']);
        $this->assertNull($client['prenom']);
        $this->assertNull($client['email']);
        $this->assertNull($client['telephone']);
        $this->assertNull($client['ville']);
        $this->assertNotNull($client['anonymise_le']);
        $this->assertNotEmpty($journal, 'le journal garde la trace des opérations');
        $this->assertStringNotContainsString('Jeanne', $journal);
        $this->assertStringNotContainsString('jeanne@exemple.ch', $journal);
        $this->assertStringNotContainsString('111 22 33', $journal);

        // Deuxième fois : déjà anonymisé
        $this->assertSame(404, $this->appel('POST', "/api/clients/{$id}/anonymiser", null, $this->auth($jeton))->getStatusCode());
    }

    public function testClientDunAutreAtelierIntrouvable(): void
    {
        $clientAnnecy = Db::pourAtelier(self::ANNECY, null, fn (PDO $p) => (string) $p->query('SELECT id FROM clients LIMIT 1')->fetchColumn());
        $jeton = $this->connecter('proprio@demo.local');
        $this->assertSame(404, $this->appel('POST', "/api/clients/{$clientAnnecy}/anonymiser", null, $this->auth($jeton))->getStatusCode());
    }
}
