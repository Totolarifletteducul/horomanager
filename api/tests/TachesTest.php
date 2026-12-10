<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Courriel;
use Horo\Db;
use Horo\Http;
use Horo\Taches;
use PDO;

/** Avis de statut et relances « montre prête » (étape B9). */
final class TachesTest extends TestApi
{
    private function reparationPrete(string $email, bool $consentement, string $langue = 'fr'): string
    {
        $jeton = $this->connecter('horloger@demo.local');
        $client = Http::nouvelUuid(); $montre = Http::nouvelUuid(); $rep = Http::nouvelUuid();
        $controle = json_encode(['marche' => true, 'amplitude' => true, 'etancheite' => true, 'proprete' => true, 'fonctions' => true, 'valide' => true]);
        $r = $this->json($this->appel('POST', '/api/powersync/upload', ['batch' => [
            ['op' => 'PUT', 'table' => 'clients', 'id' => $client, 'data' => ['prenom' => 'Anna', 'nom' => 'Muster', 'email' => $email, 'langue' => $langue, 'consentement_relances' => $consentement]],
            ['op' => 'PUT', 'table' => 'montres', 'id' => $montre, 'data' => ['client_id' => $client, 'marque' => 'Longines', 'modele' => 'Conquest']],
            ['op' => 'PUT', 'table' => 'reparations', 'id' => $rep, 'data' => ['client_id' => $client, 'montre_id' => $montre, 'statut' => 'en_reparation', 'public_token' => Http::nouvelUuid()]],
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $rep, 'data' => ['statut' => 'prete', 'controle_qualite' => $controle]],
        ]], $this->auth($jeton)));
        $this->assertSame(4, $r['nb_ok'], json_encode($r, JSON_UNESCAPED_UNICODE));
        return $rep;
    }

    private function emailsA(string $email): array
    {
        return array_values(array_filter(Courriel::$memoire, fn ($m) => $m['a'] === $email));
    }

    private function avisStatut(bool $actif): void
    {
        Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => $p->prepare('UPDATE ateliers SET emails_statut = :a WHERE id = :id')
            ->execute([':a' => $actif ? 'true' : 'false', ':id' => self::GENEVE]));
    }

    public function testAvisMontrePreteUneSeuleFoisDansLaLangueDuClient(): void
    {
        $email = 'anna.' . bin2hex(random_bytes(3)) . '@exemple.ch';
        $this->avisStatut(true);
        try {
            $this->reparationPrete($email, false, 'de');
        } finally {
            $this->avisStatut(false);
        }
        Courriel::$memoire = [];
        Taches::executer();
        $mails = $this->emailsA($email);
        $this->assertCount(1, $mails);
        $this->assertStringContainsString('Ihre Uhr ist bereit', $mails[0]['sujet']);
        $this->assertStringContainsString('/suivi/', $mails[0]['texte']);

        Courriel::$memoire = [];
        Taches::executer();
        $this->assertCount(0, $this->emailsA($email), 'jamais deux fois');
    }

    public function testRelancesAJ7PuisJ30SeulementAvecConsentement(): void
    {
        $avec = 'relance.' . bin2hex(random_bytes(3)) . '@exemple.ch';
        $sans = 'pasderelance.' . bin2hex(random_bytes(3)) . '@exemple.ch';
        $rep = $this->reparationPrete($avec, true);
        $this->reparationPrete($sans, false);
        $maintenant = new \DateTimeImmutable();

        Courriel::$memoire = [];
        Taches::executer($maintenant->modify('+3 days'));
        $this->assertCount(0, $this->emailsA($avec), 'pas avant 7 jours');

        Taches::executer($maintenant->modify('+8 days'));
        Taches::executer($maintenant->modify('+8 days'));
        $this->assertCount(1, $this->emailsA($avec), 'J+7 : une seule relance même si la tâche repasse');
        $this->assertMatchesRegularExpression('/[78] jours/', $this->emailsA($avec)[0]['texte']);

        Taches::executer($maintenant->modify('+31 days'));
        $this->assertCount(2, $this->emailsA($avec), 'J+30 : 2e relance');
        $this->assertCount(0, $this->emailsA($sans), 'sans consentement : jamais');

        $nb = Db::pourAtelier(self::GENEVE, null, function (PDO $p) use ($rep) {
            $q = $p->prepare('SELECT nb_relances FROM reparations WHERE id = :id');
            $q->execute([':id' => $rep]);
            return (int) $q->fetchColumn();
        });
        $this->assertSame(2, $nb);
    }
}
