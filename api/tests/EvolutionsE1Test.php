<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Db;
use Horo\Http;
use PDO;

/**
 * Étape E1 : rétablir une réparation annulée (propriétaire seulement),
 * contrôle 0 h / 24 h, réserve de marche, infos montrées au client au choix
 * de l'atelier, catalogue des prestations propre à l'atelier.
 */
final class EvolutionsE1Test extends TestApi
{
    private function envoyer(string $jeton, array $batch): array
    {
        $r = $this->appel('POST', '/api/powersync/upload', ['batch' => $batch], $this->auth($jeton));
        $this->assertSame(200, $r->getStatusCode(), (string) $r->getBody());
        return $this->json($r);
    }

    /** @return array{client_id: string, id: string} */
    private function montre(): array
    {
        return Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => $p->query('SELECT id, client_id FROM montres LIMIT 1')->fetch());
    }

    private function statut(string $id): string
    {
        return Db::pourAtelier(self::GENEVE, null, function (PDO $p) use ($id) {
            $q = $p->prepare('SELECT statut FROM reparations WHERE id = :id');
            $q->execute([':id' => $id]);
            return (string) $q->fetchColumn();
        });
    }

    /** Réparation annulée par l'horloger, avec un commentaire d'annulation. */
    private function reparationAnnulee(): string
    {
        $m = $this->montre();
        $id = Http::nouvelUuid();
        $r = $this->envoyer($this->connecter('horloger@demo.local'), [
            ['op' => 'PUT', 'table' => 'reparations', 'id' => $id, 'data' => ['client_id' => $m['client_id'], 'montre_id' => $m['id'], 'statut' => 'diagnostic']],
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $id, 'data' => ['statut' => 'annulee', 'commentaire_statut' => 'Client renonce']],
        ]);
        $this->assertSame(2, $r['nb_ok'], json_encode($r, JSON_UNESCAPED_UNICODE));
        $this->assertSame('annulee', $this->statut($id));
        return $id;
    }

    public function testSeulLeProprietaireRetablitUneReparationAnnulee(): void
    {
        $id = $this->reparationAnnulee();
        foreach (['horloger@demo.local', 'comptoir@demo.local'] as $email) {
            $r = $this->envoyer($this->connecter($email), [
                ['op' => 'PATCH', 'table' => 'reparations', 'id' => $id, 'data' => ['statut' => 'diagnostic', 'commentaire_statut' => 'Rétablie : erreur']],
            ]);
            $this->assertSame(0, $r['nb_ok'], $email);
            $this->assertSame('annulee', $this->statut($id), $email);
        }

        $proprio = $this->connecter('proprio@demo.local');
        $r = $this->envoyer($proprio, [['op' => 'PATCH', 'table' => 'reparations', 'id' => $id, 'data' => ['statut' => 'diagnostic']]]);
        $this->assertSame(0, $r['nb_ok'], 'sans nouvelle raison (celle de l’annulation ne compte pas)');
        $r = $this->envoyer($proprio, [['op' => 'PATCH', 'table' => 'reparations', 'id' => $id, 'data' => ['statut' => 'rendue', 'commentaire_statut' => 'Rétablie : erreur']]]);
        $this->assertSame(0, $r['nb_ok'], 'jamais directement « rendue »');
        $this->assertSame('annulee', $this->statut($id));

        $r = $this->envoyer($proprio, [['op' => 'PATCH', 'table' => 'reparations', 'id' => $id, 'data' => ['statut' => 'diagnostic', 'commentaire_statut' => 'Rétablie : annulée par erreur']]]);
        $this->assertSame(1, $r['nb_ok'], json_encode($r, JSON_UNESCAPED_UNICODE));
        $this->assertSame('diagnostic', $this->statut($id));

        $dernier = Db::pourAtelier(self::GENEVE, null, function (PDO $p) use ($id) {
            $q = $p->prepare('SELECT ancien_statut, nouveau_statut, commentaire FROM reparation_statuts WHERE reparation_id = :id ORDER BY created_at DESC, (ancien_statut = \'annulee\') DESC LIMIT 1');
            $q->execute([':id' => $id]);
            return $q->fetch();
        });
        $this->assertSame(['annulee', 'diagnostic', 'Rétablie : annulée par erreur'],
            [$dernier['ancien_statut'], $dernier['nouveau_statut'], $dernier['commentaire']], 'tracé dans l’historique');
    }

    /** Une réparation avec mesures 0 h et 24 h, étanchéité et réserve ; renvoie le jeton du portail. */
    private function reparationMesuree(array $voit): string
    {
        $m = $this->montre();
        $rep = Http::nouvelUuid();
        $token = Http::nouvelUuid();
        $mesure = fn (string $moment, int $heure, float $marche, int $amplitude) =>
            ['op' => 'PUT', 'table' => 'mesures_reglage', 'id' => Http::nouvelUuid(),
             'data' => ['reparation_id' => $rep, 'moment' => $moment, 'heure' => $heure, 'position' => 'CH', 'marche_s_j' => $marche, 'amplitude_deg' => $amplitude]];
        $r = $this->envoyer($this->connecter('horloger@demo.local'), [
            ['op' => 'PATCH', 'table' => 'montres', 'id' => $m['id'], 'data' => ['reserve_marche_h' => 42]],
            ['op' => 'PUT', 'table' => 'reparations', 'id' => $rep, 'data' => ['client_id' => $m['client_id'], 'montre_id' => $m['id'], 'statut' => 'en_reparation',
              'public_token' => $token, 'reserve_avant_h' => 30, 'reserve_apres_h' => 40.5] + $voit],
            $mesure('avant', 0, 25, 211),
            $mesure('apres', 0, 3, 291),
            $mesure('apres', 24, 6, 257),
            ['op' => 'PUT', 'table' => 'tests_etancheite', 'id' => Http::nouvelUuid(), 'data' => ['reparation_id' => $rep, 'pression_bar' => 5, 'resultat' => 'ok']],
        ]);
        $this->assertSame(6, $r['nb_ok'], json_encode($r, JSON_UNESCAPED_UNICODE));
        return $token;
    }

    public function testLePortailNeMontreRienSansLAccordDeLAtelier(): void
    {
        $suivi = $this->json($this->appel('GET', '/api/suivi/' . $this->reparationMesuree([])));
        $this->assertSame([], $suivi['mesures_apres']);
        $this->assertSame([], $suivi['mesures_apres_24h']);
        $this->assertNull($suivi['etancheite']);
        $this->assertNull($suivi['reserve']);
    }

    public function testLePortailMontreCeQueLAtelierAChoisi(): void
    {
        $suivi = $this->json($this->appel('GET', '/api/suivi/' . $this->reparationMesuree(['client_voit_mesures' => true, 'client_voit_reserve' => true])));
        $this->assertSame(291, $suivi['mesures_apres'][0]['amplitude_deg'] ?? null, 'mesure après, à 0 h');
        $this->assertSame(257, $suivi['mesures_apres_24h'][0]['amplitude_deg'] ?? null, 'mesure après, à 24 h');
        $this->assertCount(1, $suivi['mesures_apres'], 'la mesure 24 h ne se mélange pas à celle de 0 h');
        $this->assertStringNotContainsString('211', json_encode($suivi), 'jamais les mesures avant');
        $this->assertNull($suivi['etancheite'], 'étanchéité non cochée');
        $this->assertEqualsWithDelta(40.5, (float) $suivi['reserve']['mesuree_h'], 0.01);
        $this->assertEqualsWithDelta(42.0, (float) $suivi['reserve']['annoncee_h'], 0.01);
    }

    public function testValeursDeReserveEtHeureImpossiblesRefusees(): void
    {
        $m = $this->montre();
        $rep = Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => $p->query('SELECT id FROM reparations LIMIT 1')->fetchColumn());
        $r = $this->envoyer($this->connecter('horloger@demo.local'), [
            ['op' => 'PUT', 'table' => 'mesures_reglage', 'id' => Http::nouvelUuid(), 'data' => ['reparation_id' => $rep, 'moment' => 'apres', 'heure' => 12, 'position' => 'CH', 'marche_s_j' => 1]],
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $rep, 'data' => ['reserve_apres_h' => -1]],
            ['op' => 'PATCH', 'table' => 'montres', 'id' => $m['id'], 'data' => ['reserve_marche_h' => 0]],
        ]);
        $this->assertSame(0, $r['nb_ok']);
    }

    public function testCatalogueDesPrestationsReserveAuProprietaire(): void
    {
        $id = Http::nouvelUuid();
        $r = $this->envoyer($this->connecter('horloger@demo.local'), [
            ['op' => 'PUT', 'table' => 'prestations', 'id' => $id, 'data' => ['libelle' => 'Essai horloger', 'prix_centimes' => 1000]],
        ]);
        $this->assertSame(0, $r['nb_ok'], 'l’horloger ne modifie pas le catalogue');

        $proprio = $this->connecter('proprio@demo.local');
        $r = $this->envoyer($proprio, [
            ['op' => 'PUT', 'table' => 'prestations', 'id' => $id, 'data' => ['libelle' => 'Essai E1', 'prix_centimes' => 12000, 'temps_minutes' => 45, 'garantie_mois' => 12, 'actif' => 1]],
            ['op' => 'PATCH', 'table' => 'prestations', 'id' => $id, 'data' => ['prix_centimes' => 13000, 'actif' => 0]],
        ]);
        $this->assertSame(2, $r['nb_ok'], json_encode($r, JSON_UNESCAPED_UNICODE));
        $ligne = Db::pourAtelier(self::GENEVE, null, function (PDO $p) use ($id) {
            $q = $p->prepare('SELECT atelier_id, prix_centimes, actif FROM prestations WHERE id = :id');
            $q->execute([':id' => $id]);
            return $q->fetch();
        });
        $this->assertSame(self::GENEVE, $ligne['atelier_id'], 'rangée dans l’atelier du propriétaire');
        $this->assertSame(13000, (int) $ligne['prix_centimes']);
        $this->assertFalse((bool) $ligne['actif']);
        Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => $p->prepare('DELETE FROM prestations WHERE id = ?')->execute([$id]));
    }

    public function testReglageParDefautDesInfosClientEnregistre(): void
    {
        $proprio = $this->connecter('proprio@demo.local');
        $r = $this->envoyer($proprio, [
            ['op' => 'PATCH', 'table' => 'ateliers', 'id' => self::GENEVE, 'data' => ['infos_client_defaut' => '{"mesures":true,"etancheite":false,"reserve":true}']],
        ]);
        $this->assertSame(1, $r['nb_ok'], json_encode($r, JSON_UNESCAPED_UNICODE));
        $json = Db::pourAtelier(self::GENEVE, null, fn (PDO $p) => $p->query("SELECT infos_client_defaut ->> 'reserve' FROM ateliers WHERE id = '" . self::GENEVE . "'")->fetchColumn());
        $this->assertSame('true', $json);
        $this->envoyer($proprio, [['op' => 'PATCH', 'table' => 'ateliers', 'id' => self::GENEVE, 'data' => ['infos_client_defaut' => null]]]);
    }
}
