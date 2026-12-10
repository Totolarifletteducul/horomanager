<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Courriel;
use Horo\Db;
use Horo\Http;
use PDO;

/** Devis / factures : verrou, totaux du serveur, envoi par email (étape B4). */
final class DocumentsTest extends TestApi
{
    private const PDF = "%PDF-1.4\n% test\n%%EOF";

    /** Client + facture brouillon avec 2 lignes, créés comme le ferait l'app. */
    private function creerFacture(string $jeton, ?string $email = 'client.facture@exemple.ch'): array
    {
        $client = Http::nouvelUuid();
        $facture = Http::nouvelUuid();
        $batch = [
            ['op' => 'PUT', 'table' => 'clients', 'id' => $client, 'data' => ['prenom' => 'Fac', 'nom' => 'Turé', 'email' => $email]],
            ['op' => 'PUT', 'table' => 'factures', 'id' => $facture, 'data' => ['client_id' => $client, 'devise' => 'CHF', 'statut' => 'brouillon']],
            ['op' => 'PUT', 'table' => 'facture_lignes', 'id' => Http::nouvelUuid(), 'data' => [
                'facture_id' => $facture, 'ordre' => 1, 'type' => 'libre', 'libelle' => 'Main-d’œuvre',
                'quantite' => 1.5, 'prix_unitaire_centimes' => 12000, 'taux_tva' => 8.1]],
            ['op' => 'PUT', 'table' => 'facture_lignes', 'id' => Http::nouvelUuid(), 'data' => [
                'facture_id' => $facture, 'ordre' => 2, 'type' => 'remise', 'libelle' => 'Remise',
                'quantite' => 1, 'prix_unitaire_centimes' => -1801, 'taux_tva' => 8.1]],
        ];
        $r = $this->appel('POST', '/api/powersync/upload', ['batch' => $batch], $this->auth($jeton));
        $this->assertSame(4, $this->json($r)['nb_ok'], (string) $r->getBody());
        return [$client, $facture];
    }

    private function emettre(string $jeton, string $facture): array
    {
        $r = $this->appel('POST', '/api/powersync/upload', ['batch' => [
            ['op' => 'PATCH', 'table' => 'factures', 'id' => $facture, 'data' => ['statut' => 'emise']],
        ]], $this->auth($jeton));
        return $this->json($r);
    }

    private function lireFacture(string $facture): array
    {
        return Db::pourAtelier(self::GENEVE, null, function (PDO $pdo) use ($facture) {
            $q = $pdo->prepare('SELECT * FROM factures WHERE id = :id');
            $q->execute([':id' => $facture]);
            return $q->fetch();
        });
    }

    private function envoyer(string $jeton, string $type, string $id, string $pdf = self::PDF)
    {
        return $this->appel('POST', "/api/documents/{$type}/{$id}/envoyer", ['pdf' => base64_encode($pdf)], $this->auth($jeton));
    }

    public function testTotauxDuServeurIdentiquesALApp(): void
    {
        $jeton = $this->connecter('horloger@demo.local');
        [, $facture] = $this->creerFacture($jeton);
        $this->assertSame(1, $this->emettre($jeton, $facture)['nb_ok']);
        $f = $this->lireFacture($facture);
        // 1.5 × 120.00 = 180.00 ; remise -18.01 ; TVA 14.58 + (-1.46) : mêmes arrondis que facturation.ts
        $this->assertSame(16199, (int) $f['total_ht_centimes']);
        $this->assertSame(1312, (int) $f['total_tva_centimes']);
        $this->assertSame(17511, (int) $f['total_ttc_centimes']);
        $this->assertMatchesRegularExpression('/^F-\d{4}-\d{4}$/', (string) $f['numero']);
    }

    public function testHorlogerCorrigeLesLignesDUnBrouillonSeulement(): void
    {
        $jeton = $this->connecter('horloger@demo.local');
        [, $facture] = $this->creerFacture($jeton);
        $ligne = Db::pourAtelier(self::GENEVE, null, function (PDO $pdo) use ($facture) {
            $q = $pdo->prepare('SELECT id FROM facture_lignes WHERE facture_id = :f ORDER BY ordre');
            $q->execute([':f' => $facture]);
            return $q->fetchAll(PDO::FETCH_COLUMN);
        });
        $supprimer = fn (string $id) => $this->json($this->appel('POST', '/api/powersync/upload', ['batch' => [
            ['op' => 'DELETE', 'table' => 'facture_lignes', 'id' => $id],
        ]], $this->auth($jeton)))['nb_ok'];
        $this->assertSame(1, $supprimer($ligne[1]), 'brouillon : la ligne se retire');
        $this->emettre($jeton, $facture);
        $this->assertSame(0, $supprimer($ligne[0]), 'émise : la base refuse');
    }

    public function testFactureEmiseNeSeModifiePlus(): void
    {
        $jeton = $this->connecter('proprio@demo.local');
        [, $facture] = $this->creerFacture($jeton);
        $this->emettre($jeton, $facture);
        $r = $this->json($this->appel('POST', '/api/powersync/upload', ['batch' => [
            ['op' => 'PATCH', 'table' => 'factures', 'id' => $facture, 'data' => ['notes' => 'modifiée']],
        ]], $this->auth($jeton)));
        $this->assertSame(0, $r['nb_ok']);
        $this->assertStringContainsString('avoir', json_encode($r['refus'] ?? $r, JSON_UNESCAPED_UNICODE));
    }

    public function testFactureProvisoireNePartPas(): void
    {
        $jeton = $this->connecter('comptoir@demo.local');
        [, $facture] = $this->creerFacture($jeton);
        Courriel::$memoire = [];
        $this->assertSame(409, $this->envoyer($jeton, 'facture', $facture)->getStatusCode());
        $this->assertSame([], Courriel::$memoire);
    }

    public function testEnvoiDeLaFactureEmise(): void
    {
        $jeton = $this->connecter('comptoir@demo.local');
        [, $facture] = $this->creerFacture($jeton);
        $this->emettre($jeton, $facture);
        Courriel::$memoire = [];
        $r = $this->envoyer($jeton, 'facture', $facture);
        $this->assertSame(200, $r->getStatusCode(), (string) $r->getBody());
        $this->assertCount(1, Courriel::$memoire);
        $mail = Courriel::$memoire[0];
        $numero = $this->lireFacture($facture)['numero'];
        $this->assertSame('client.facture@exemple.ch', $mail['a']);
        $this->assertSame('Atelier Démo Genève', $mail['de_nom'], 'le client voit le nom de l’atelier comme expéditeur');
        $this->assertStringContainsString($numero, $mail['sujet']);
        $this->assertSame("{$numero}.pdf", $mail['pieces'][0]['nom']);
        $this->assertNotNull($this->lireFacture($facture)['envoyee_le'], 'la date d’envoi est notée');
    }

    public function testRefus(): void
    {
        $jeton = $this->connecter('proprio@demo.local');
        [, $facture] = $this->creerFacture($jeton);
        $this->emettre($jeton, $facture);
        // pas un PDF
        $this->assertSame(400, $this->envoyer($jeton, 'facture', $facture, 'bonjour')->getStatusCode());
        // un autre atelier ne la voit pas
        $annecy = $this->connecter('annecy@demo.local');
        $this->assertSame(404, $this->envoyer($annecy, 'facture', $facture)->getStatusCode());
        // client sans email
        [, $sansEmail] = $this->creerFacture($jeton, null);
        $this->emettre($jeton, $sansEmail);
        $this->assertSame(422, $this->envoyer($jeton, 'facture', $sansEmail)->getStatusCode());
    }

    public function testAdresseNePasRepondre(): void
    {
        $jeton = $this->connecter('comptoir@demo.local');
        [, $facture] = $this->creerFacture($jeton);
        $this->emettre($jeton, $facture);

        // Sans MAIL_EXPEDITEUR (MAIL_SANS_REPONSE vide) : réponse à l'atelier, pas de mention
        putenv('MAIL_SANS_REPONSE=');
        Courriel::$memoire = [];
        $this->assertSame(200, $this->envoyer($jeton, 'facture', $facture)->getStatusCode());
        $this->assertStringNotContainsString('ne pas répondre', Courriel::$memoire[0]['texte']);

        putenv('MAIL_SANS_REPONSE=1');
        try {
            Courriel::$memoire = [];
            $this->assertSame(200, $this->envoyer($jeton, 'facture', $facture)->getStatusCode());
            $mail = Courriel::$memoire[0];
            $this->assertNull($mail['repondre_a'], 'aucune adresse de réponse');
            $this->assertStringContainsString('merci de ne pas répondre', $mail['texte']);
            $this->assertStringContainsString('Pour nous contacter :', $mail['texte'], 'coordonnées de l’atelier à la place');

            // Avis automatique, dans la langue du client
            [$sujet, $texte] = \Horo\Modeles::rendre('montre_prete', ['langue' => 'de', 'prenom' => 'Anna', 'marque' => 'Omega',
                'atelier' => 'Atelier', 'telephone' => '+41 22 000 00 00', 'atelier_email' => 'atelier@exemple.ch'], 'https://suivi.test/suivi');
            $this->assertStringContainsString('Bitte antworten Sie nicht', $texte);
            $this->assertStringContainsString('Kontakt: +41 22 000 00 00 · atelier@exemple.ch', $texte);
        } finally {
            putenv('MAIL_SANS_REPONSE=');
        }
    }
}
