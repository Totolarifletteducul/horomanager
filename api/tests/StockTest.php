<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Courriel;
use Horo\Db;
use Horo\Http;
use PDO;

/** Commandes fournisseurs et réception faite par la base (étape B5). */
final class StockTest extends TestApi
{
    private function envoyer(string $jeton, array $batch): array
    {
        $r = $this->appel('POST', '/api/powersync/upload', ['batch' => $batch], $this->auth($jeton));
        $this->assertSame(200, $r->getStatusCode(), (string) $r->getBody());
        return $this->json($r);
    }

    private function lire(string $sql, array $params = []): array
    {
        return Db::pourAtelier(self::GENEVE, null, function (PDO $p) use ($sql, $params) {
            $q = $p->prepare($sql);
            $q->execute($params);
            return $q->fetchAll();
        });
    }

    /**
     * Fournisseur + 2 pièces + réparation en attente de pièces + commande envoyée
     * (ligne A pour la réparation, ligne B pour le stock).
     */
    private function preparer(string $jeton): array
    {
        $m = $this->lire('SELECT id, client_id FROM montres LIMIT 1')[0];
        $f = Http::nouvelUuid(); $pa = Http::nouvelUuid(); $pb = Http::nouvelUuid(); $rep = Http::nouvelUuid();
        $cmd = Http::nouvelUuid(); $la = Http::nouvelUuid(); $lb = Http::nouvelUuid();
        $r = $this->envoyer($jeton, [
            ['op' => 'PUT', 'table' => 'fournisseurs', 'id' => $f, 'data' => ['nom' => 'Fournitures Test SA', 'email' => 'commandes@fournisseur.test']],
            ['op' => 'PUT', 'table' => 'pieces', 'id' => $pa, 'data' => ['designation' => 'Tige de remontoir test', 'calibres_compatibles' => 'ETA 2824-2', 'fournisseur_id' => $f]],
            ['op' => 'PUT', 'table' => 'pieces', 'id' => $pb, 'data' => ['designation' => 'Joint de fond test', 'seuil_alerte' => 5]],
            ['op' => 'PUT', 'table' => 'pieces_fournisseurs', 'id' => Http::nouvelUuid(), 'data' => ['piece_id' => $pa, 'fournisseur_id' => $f, 'reference_fournisseur' => 'T-2824', 'prix_achat_centimes' => 850]],
            ['op' => 'PUT', 'table' => 'reparations', 'id' => $rep, 'data' => ['client_id' => $m['client_id'], 'montre_id' => $m['id'], 'statut' => 'attente_pieces']],
            ['op' => 'PUT', 'table' => 'commandes_fournisseurs', 'id' => $cmd, 'data' => ['fournisseur_id' => $f, 'statut' => 'brouillon']],
            ['op' => 'PUT', 'table' => 'commande_lignes', 'id' => $la, 'data' => ['commande_id' => $cmd, 'piece_id' => $pa, 'reparation_id' => $rep, 'quantite_commandee' => 1, 'prix_unitaire_centimes' => 850]],
            ['op' => 'PUT', 'table' => 'commande_lignes', 'id' => $lb, 'data' => ['commande_id' => $cmd, 'piece_id' => $pb, 'quantite_commandee' => 10]],
            ['op' => 'PATCH', 'table' => 'commandes_fournisseurs', 'id' => $cmd, 'data' => ['statut' => 'envoyee']],
        ]);
        $this->assertSame(9, $r['nb_ok'], json_encode($r, JSON_UNESCAPED_UNICODE));
        return compact('f', 'pa', 'pb', 'rep', 'cmd', 'la', 'lb');
    }

    private function recevoir(string $jeton, string $ligne, int $quantite): array
    {
        return $this->envoyer($jeton, [['op' => 'PATCH', 'table' => 'commande_lignes', 'id' => $ligne, 'data' => ['quantite_recue' => $quantite]]]);
    }

    public function testReceptionPartielleEntreeUneSeuleFois(): void
    {
        $jeton = $this->connecter('horloger@demo.local');
        $d = $this->preparer($jeton);
        $commande = $this->lire('SELECT numero, statut, envoyee_le FROM commandes_fournisseurs WHERE id = :id', [':id' => $d['cmd']])[0];
        $this->assertMatchesRegularExpression('/^C-\d{4}-\d{4}$/', $commande['numero']);
        $this->assertNotNull($commande['envoyee_le']);

        $this->recevoir($jeton, $d['lb'], 4);
        $this->recevoir($jeton, $d['lb'], 4);   // un 2e poste note la même chose : rien de plus
        $entrees = $this->lire("SELECT sum(quantite) AS q FROM mouvements_stock WHERE piece_id = :p AND type = 'entree'", [':p' => $d['pb']])[0]['q'];
        $this->assertSame(4, (int) $entrees);
        $this->assertSame('recue_partiellement', $this->lire('SELECT statut FROM commandes_fournisseurs WHERE id = :id', [':id' => $d['cmd']])[0]['statut']);
        $this->assertSame('attente_pieces', $this->lire('SELECT statut FROM reparations WHERE id = :id', [':id' => $d['rep']])[0]['statut']);
    }

    public function testReceptionCompleteDebloqueLaReparation(): void
    {
        $jeton = $this->connecter('horloger@demo.local');
        $d = $this->preparer($jeton);
        $this->recevoir($jeton, $d['la'], 1);
        $this->recevoir($jeton, $d['lb'], 10);

        $rep = $this->lire('SELECT statut FROM reparations WHERE id = :id', [':id' => $d['rep']])[0];
        $this->assertSame('en_reparation', $rep['statut'], 'pièces reçues : la réparation repart');
        $hist = $this->lire("SELECT commentaire FROM reparation_statuts WHERE reparation_id = :id AND nouveau_statut = 'en_reparation'", [':id' => $d['rep']]);
        $this->assertSame('Pièces reçues', $hist[0]['commentaire']);

        $stock = $this->lire('SELECT physique, reserve FROM stock_pieces WHERE piece_id = :p', [':p' => $d['pa']])[0];
        $this->assertSame([1, 1], [(int) $stock['physique'], (int) $stock['reserve']], 'reçue et réservée pour la réparation');
        $cmd = $this->lire('SELECT statut, recue_le FROM commandes_fournisseurs WHERE id = :id', [':id' => $d['cmd']])[0];
        $this->assertSame('recue', $cmd['statut']);
        $this->assertNotNull($cmd['recue_le']);
    }

    public function testRefus(): void
    {
        $jeton = $this->connecter('proprio@demo.local');
        $d = $this->preparer($jeton);
        $this->recevoir($jeton, $d['lb'], 3);
        $this->assertSame(0, $this->recevoir($jeton, $d['lb'], 2)['nb_ok'], 'une quantité reçue ne diminue pas');
        $r = $this->envoyer($jeton, [['op' => 'PATCH', 'table' => 'commande_lignes', 'id' => $d['lb'], 'data' => ['quantite_commandee' => 20]]]);
        $this->assertSame(0, $r['nb_ok'], 'commande envoyée : les lignes ne changent plus');
        // le comptoir ne touche pas au stock
        $comptoir = $this->connecter('comptoir@demo.local');
        $r = $this->envoyer($comptoir, [['op' => 'PUT', 'table' => 'mouvements_stock', 'id' => Http::nouvelUuid(),
            'data' => ['piece_id' => $d['pb'], 'type' => 'correction', 'quantite' => 5]]]);
        $this->assertSame(0, $r['nb_ok']);
    }

    public function testEnvoiDuBonDeCommandeAuFournisseur(): void
    {
        $jeton = $this->connecter('horloger@demo.local');
        $d = $this->preparer($jeton);
        Courriel::$memoire = [];
        $r = $this->appel('POST', "/api/documents/commande/{$d['cmd']}/envoyer", ['pdf' => base64_encode("%PDF-1.4\n%%EOF")], $this->auth($jeton));
        $this->assertSame(200, $r->getStatusCode(), (string) $r->getBody());
        $this->assertSame('commandes@fournisseur.test', Courriel::$memoire[0]['a']);
    }
}
