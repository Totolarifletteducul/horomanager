<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Db;
use Horo\Http;
use PDO;

final class ReparationsTest extends TestApi
{
    /** @return array{0: string, 1: string} client et montre de démo de Genève */
    private function clientEtMontre(): array
    {
        return Db::pourAtelier(self::GENEVE, null, function (PDO $p) {
            $r = $p->query('SELECT id, client_id FROM montres LIMIT 1')->fetch();
            return [$r['client_id'], $r['id']];
        });
    }

    private function envoyer(string $jeton, array $batch): array
    {
        $r = $this->appel('POST', '/api/powersync/upload', ['batch' => $batch], $this->auth($jeton));
        $this->assertSame(200, $r->getStatusCode(), (string) $r->getBody());
        return $this->json($r);
    }

    public function testReceptionAvecJetonDuPortailCreeSurLAppareil(): void
    {
        [$client, $montre] = $this->clientEtMontre();
        $jeton = $this->connecter('comptoir@demo.local');
        $id = Http::nouvelUuid();
        $tokenPortail = Http::nouvelUuid();
        $r = $this->envoyer($jeton, [['op' => 'PUT', 'table' => 'reparations', 'id' => $id, 'data' => [
            'client_id' => $client, 'montre_id' => $montre, 'statut' => 'recue', 'public_token' => $tokenPortail,
            'demande_client' => 'Test réception', 'etat_reception' => '{"verre":true,"ecrin":true}',
        ]]]);
        $this->assertSame('ok', $r['resultats'][0]['statut'], json_encode($r));

        $ligne = Db::pourAtelier(self::GENEVE, null, function (PDO $p) use ($id) {
            $q = $p->prepare('SELECT numero, public_token, etat_reception FROM reparations WHERE id = :id');
            $q->execute([':id' => $id]);
            return $q->fetch();
        });
        $this->assertSame($tokenPortail, $ligne['public_token'], 'le QR imprimé avant la synchro reste valable');
        $this->assertMatchesRegularExpression('/^R-\d{4}-\d{4}$/', $ligne['numero']);
        $this->assertTrue(json_decode($ligne['etat_reception'], true)['ecrin']);

        // le portail retrouve bien la réparation avec ce jeton
        $this->assertSame(200, $this->appel('GET', '/api/suivi/' . $tokenPortail)->getStatusCode());
    }

    public function testCommentaireDeChangementDeStatutHistorise(): void
    {
        [$client, $montre] = $this->clientEtMontre();
        $jeton = $this->connecter('horloger@demo.local');
        $id = Http::nouvelUuid();
        $this->envoyer($jeton, [
            ['op' => 'PUT', 'table' => 'reparations', 'id' => $id, 'data' => ['client_id' => $client, 'montre_id' => $montre]],
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $id, 'data' => ['statut' => 'diagnostic', 'commentaire_statut' => 'Démontage fait']],
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $id, 'data' => ['statut' => 'en_reparation']],
        ]);
        $historique = Db::pourAtelier(self::GENEVE, null, function (PDO $p) use ($id) {
            $q = $p->prepare('SELECT nouveau_statut, commentaire FROM reparation_statuts WHERE reparation_id = :id ORDER BY created_at, nouveau_statut = \'en_reparation\'');
            $q->execute([':id' => $id]);
            return $q->fetchAll();
        });
        $this->assertSame(['recue', 'diagnostic', 'en_reparation'], array_column($historique, 'nouveau_statut'));
        $this->assertSame('Démontage fait', $historique[1]['commentaire']);
        $this->assertNull($historique[2]['commentaire'], 'le commentaire précédent n’est pas recopié');
    }

    public function testRetourSousGarantieLieALOriginale(): void
    {
        [$client, $montre] = $this->clientEtMontre();
        $origine = Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => (string) $p->query("SELECT id FROM reparations WHERE statut = 'rendue' LIMIT 1")->fetchColumn());
        $jeton = $this->connecter('comptoir@demo.local');
        $id = Http::nouvelUuid();
        $this->envoyer($jeton, [['op' => 'PUT', 'table' => 'reparations', 'id' => $id, 'data' => [
            'client_id' => $client, 'montre_id' => $montre, 'reparation_origine_id' => $origine, 'prix_estime_centimes' => 0,
        ]]]);
        $sousGarantie = Db::pourAtelier(self::GENEVE, null, function (PDO $p) use ($id) {
            $q = $p->prepare('SELECT sous_garantie FROM reparations WHERE id = :id');
            $q->execute([':id' => $id]);
            return $q->fetchColumn();
        });
        $this->assertTrue($sousGarantie);
    }

    public function testPiecesReserveesSortentDuStockALaRestitutionUneSeuleFois(): void
    {
        [$client, $montre] = $this->clientEtMontre();
        $piece = Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => (string) $p->query('SELECT id FROM pieces LIMIT 1')->fetchColumn());
        $jeton = $this->connecter('horloger@demo.local');
        $id = Http::nouvelUuid();
        $cq = '{"valide":true,"marche":true,"amplitude":true,"etancheite":true,"proprete":true,"fonctions":true}';
        $r = $this->envoyer($jeton, [
            ['op' => 'PUT', 'table' => 'reparations', 'id' => $id, 'data' => ['client_id' => $client, 'montre_id' => $montre]],
            ['op' => 'PUT', 'table' => 'mouvements_stock', 'id' => Http::nouvelUuid(), 'data' => [
                'piece_id' => $piece, 'type' => 'reservation', 'quantite' => 2, 'reparation_id' => $id]],
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $id, 'data' => ['controle_qualite' => $cq, 'statut' => 'prete']],
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $id, 'data' => ['statut' => 'rendue']],
            // un deuxième poste repasse « rendue » : ce n'est plus un changement
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $id, 'data' => ['statut' => 'rendue']],
        ]);
        $this->assertSame(5, $r['nb_ok'], json_encode($r));
        $mouvements = Db::pourAtelier(self::GENEVE, null, function (PDO $p) use ($id) {
            $q = $p->prepare('SELECT type, quantite FROM mouvements_stock WHERE reparation_id = :id ORDER BY type');
            $q->execute([':id' => $id]);
            return $q->fetchAll();
        });
        $this->assertSame([['type' => 'liberation', 'quantite' => 2], ['type' => 'reservation', 'quantite' => 2], ['type' => 'sortie', 'quantite' => 2]], $mouvements);
    }
}
