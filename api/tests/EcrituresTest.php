<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Db;
use Horo\Http;
use PDO;

final class EcrituresTest extends TestApi
{
    /** @return array<string, mixed> */
    private function envoyer(string $jeton, array $batch): array
    {
        $reponse = $this->appel('POST', '/api/powersync/upload', ['batch' => $batch], $this->auth($jeton));
        $this->assertSame(200, $reponse->getStatusCode(), (string) $reponse->getBody());
        return $this->json($reponse);
    }

    private function premier(string $atelier, string $sql): string
    {
        return Db::pourAtelier($atelier, null, fn (PDO $pdo) => (string) $pdo->query($sql)->fetchColumn());
    }

    public function testCreerModifierSupprimerUnClient(): void
    {
        $jeton = $this->connecter('proprio@demo.local');
        $id = Http::nouvelUuid();
        $r = $this->envoyer($jeton, [
            ['op' => 'PUT', 'table' => 'clients', 'id' => $id, 'data' => [
                'prenom' => 'Test', 'nom' => 'Synchro', 'consentement_relances' => 1,
                'atelier_id' => self::ANNECY,   // doit être ignoré
            ]],
            ['op' => 'PATCH', 'table' => 'clients', 'id' => $id, 'data' => ['telephone' => '+41 79 000 00 00']],
        ]);
        $this->assertSame(2, $r['nb_ok'], json_encode($r));

        $ligne = Db::pourAtelier(self::GENEVE, null, function (PDO $pdo) use ($id) {
            $q = $pdo->prepare('SELECT atelier_id, telephone, consentement_relances FROM clients WHERE id = :id');
            $q->execute([':id' => $id]);
            return $q->fetch();
        });
        $this->assertSame(self::GENEVE, $ligne['atelier_id'], 'atelier_id envoyé par l’app ignoré');
        $this->assertSame('+41 79 000 00 00', $ligne['telephone']);
        $this->assertTrue($ligne['consentement_relances'], '1 (SQLite) devient vrai');

        $r = $this->envoyer($jeton, [['op' => 'DELETE', 'table' => 'clients', 'id' => $id]]);
        $this->assertSame(1, $r['nb_ok']);
    }

    public function testEcritureVersUnAutreAtelierRefusee(): void
    {
        $clientAnnecy = $this->premier(self::ANNECY, 'SELECT id FROM clients LIMIT 1');
        $this->assertNotEmpty($clientAnnecy);
        $jeton = $this->connecter('proprio@demo.local');   // Genève

        $r = $this->envoyer($jeton, [
            ['op' => 'PATCH', 'table' => 'clients', 'id' => $clientAnnecy, 'data' => ['nom' => 'Piraté']],
            ['op' => 'PUT',   'table' => 'clients', 'id' => $clientAnnecy, 'data' => ['nom' => 'Piraté']],
        ]);
        $this->assertSame(0, $r['nb_ok']);
        $this->assertSame('refuse', $r['resultats'][0]['statut']);
        $this->assertSame('refuse', $r['resultats'][1]['statut']);

        $nom = $this->premier(self::ANNECY, "SELECT nom FROM clients WHERE id = '{$clientAnnecy}'");
        $this->assertNotSame('Piraté', $nom);
    }

    public function testComptoirNeSupprimePasUneFacture(): void
    {
        $facture = $this->premier(self::GENEVE, "SELECT id FROM factures WHERE statut = 'emise' LIMIT 1");
        $jeton = $this->connecter('comptoir@demo.local');
        $r = $this->envoyer($jeton, [['op' => 'DELETE', 'table' => 'factures', 'id' => $facture]]);
        $this->assertSame('refuse', $r['resultats'][0]['statut']);
        $this->assertStringContainsString('comptoir', $r['resultats'][0]['message']);
    }

    public function testFactureEmiseVerrouilleeMessageClairEtLeResteDuLotPasse(): void
    {
        $facture = $this->premier(self::GENEVE, "SELECT id FROM factures WHERE statut = 'emise' LIMIT 1");
        $jeton = $this->connecter('proprio@demo.local');
        $idClient = Http::nouvelUuid();
        $r = $this->envoyer($jeton, [
            ['op' => 'PATCH', 'table' => 'factures', 'id' => $facture, 'data' => ['notes' => 'modif interdite']],
            ['op' => 'PUT', 'table' => 'clients', 'id' => $idClient, 'data' => ['nom' => 'Après refus']],
        ]);
        $this->assertSame('refuse', $r['resultats'][0]['statut']);
        $this->assertStringContainsString('émise', $r['resultats'][0]['message']);
        $this->assertSame('ok', $r['resultats'][1]['statut'], 'le refus ne bloque pas la suite');

        $this->envoyer($jeton, [['op' => 'DELETE', 'table' => 'clients', 'id' => $idClient]]);
    }

    public function testNumeroEtTotauxIgnores(): void
    {
        $facture = $this->premier(self::GENEVE, "SELECT id FROM factures WHERE statut = 'emise' LIMIT 1");
        $avant = $this->premier(self::GENEVE, "SELECT numero || '/' || total_ttc_centimes FROM factures WHERE id = '{$facture}'");
        $jeton = $this->connecter('proprio@demo.local');
        // Seules des colonnes interdites : rien à modifier, donc aucun effet
        $r = $this->envoyer($jeton, [['op' => 'PATCH', 'table' => 'factures', 'id' => $facture,
            'data' => ['numero' => 'F-1999-9999', 'total_ttc_centimes' => 1]]]);
        $this->assertSame('ok', $r['resultats'][0]['statut']);
        $apres = $this->premier(self::GENEVE, "SELECT numero || '/' || total_ttc_centimes FROM factures WHERE id = '{$facture}'");
        $this->assertSame($avant, $apres);
    }

    public function testTableNonModifiableEtMouvementDeStockImmuable(): void
    {
        $jeton = $this->connecter('proprio@demo.local');
        $mouvement = $this->premier(self::GENEVE, 'SELECT id FROM mouvements_stock LIMIT 1');
        $r = $this->envoyer($jeton, [
            ['op' => 'PUT', 'table' => 'utilisateurs', 'id' => Http::nouvelUuid(), 'data' => ['email' => 'x@y.z']],
            ['op' => 'PATCH', 'table' => 'mouvements_stock', 'id' => $mouvement, 'data' => ['quantite' => 999]],
            ['op' => 'PUT', 'table' => 'clients', 'id' => 'pas-un-uuid', 'data' => []],
        ]);
        $this->assertSame(0, $r['nb_ok']);
        $this->assertCount(3, $r['resultats']);
    }
}
