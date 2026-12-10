<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Db;
use Horo\Http;
use PDO;

/**
 * Étape E2 : changer le propriétaire d'une montre et supprimer une montre
 * saisie par erreur — propriétaire de l'atelier seulement ; une réparation
 * terminée ou facturée reste au nom de l'ancien client.
 */
final class MontresProprietaireTest extends TestApi
{
    private function envoyer(string $jeton, array $batch): array
    {
        $r = $this->appel('POST', '/api/powersync/upload', ['batch' => $batch], $this->auth($jeton));
        $this->assertSame(200, $r->getStatusCode(), (string) $r->getBody());
        return $this->json($r);
    }

    private function valeur(string $sql, array $params): mixed
    {
        return Db::pourAtelier(self::GENEVE, null, function (PDO $p) use ($sql, $params) {
            $q = $p->prepare($sql);
            $q->execute($params);
            return $q->fetchColumn();
        });
    }

    private function client(string $proprio, string $nom): string
    {
        $id = Http::nouvelUuid();
        $this->assertSame(1, $this->envoyer($proprio, [['op' => 'PUT', 'table' => 'clients', 'id' => $id, 'data' => ['prenom' => 'E2', 'nom' => $nom]]])['nb_ok']);
        return $id;
    }

    private function montre(string $proprio, string $client): string
    {
        $id = Http::nouvelUuid();
        $this->assertSame(1, $this->envoyer($proprio, [['op' => 'PUT', 'table' => 'montres', 'id' => $id, 'data' => ['client_id' => $client, 'marque' => 'Longines']]])['nb_ok']);
        return $id;
    }

    private function reparation(string $proprio, string $client, string $montre): string
    {
        $id = Http::nouvelUuid();
        $this->assertSame(1, $this->envoyer($proprio, [['op' => 'PUT', 'table' => 'reparations', 'id' => $id,
            'data' => ['client_id' => $client, 'montre_id' => $montre, 'statut' => 'en_reparation']]])['nb_ok']);
        return $id;
    }

    public function testDeplacerUneMontreAvecSesReparationsEnCours(): void
    {
        $proprio = $this->connecter('proprio@demo.local');
        $ancien = $this->client($proprio, 'Ancien');
        $nouveau = $this->client($proprio, 'Nouveau');
        $montre = $this->montre($proprio, $ancien);
        $enCours = $this->reparation($proprio, $ancien, $montre);
        $annulee = $this->reparation($proprio, $ancien, $montre);
        $facturee = $this->reparation($proprio, $ancien, $montre);

        $facture = Http::nouvelUuid();
        $r = $this->envoyer($proprio, [
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $annulee, 'data' => ['statut' => 'annulee', 'commentaire_statut' => 'Client renonce']],
            ['op' => 'PUT', 'table' => 'factures', 'id' => $facture, 'data' => ['client_id' => $ancien, 'reparation_id' => $facturee, 'devise' => 'CHF', 'statut' => 'brouillon']],
            ['op' => 'PUT', 'table' => 'facture_lignes', 'id' => Http::nouvelUuid(), 'data' => [
                'facture_id' => $facture, 'ordre' => 1, 'type' => 'libre', 'libelle' => 'Révision', 'quantite' => 1, 'prix_unitaire_centimes' => 30000, 'taux_tva' => 8.1]],
            ['op' => 'PATCH', 'table' => 'factures', 'id' => $facture, 'data' => ['statut' => 'emise']],
        ]);
        $this->assertSame(4, $r['nb_ok'], json_encode($r, JSON_UNESCAPED_UNICODE));

        // L'horloger ne peut pas déplacer la montre
        $horloger = $this->connecter('horloger@demo.local');
        $this->assertSame(0, $this->envoyer($horloger, [['op' => 'PATCH', 'table' => 'montres', 'id' => $montre, 'data' => ['client_id' => $nouveau]]])['nb_ok']);
        $this->assertSame($ancien, $this->valeur('SELECT client_id FROM montres WHERE id = ?', [$montre]));

        // Le propriétaire : la montre et la réparation en cours suivent ; annulée et facturée restent
        $r = $this->envoyer($proprio, [
            ['op' => 'PATCH', 'table' => 'montres', 'id' => $montre, 'data' => ['client_id' => $nouveau]],
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $enCours, 'data' => ['client_id' => $nouveau]],
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $annulee, 'data' => ['client_id' => $nouveau]],
            ['op' => 'PATCH', 'table' => 'reparations', 'id' => $facturee, 'data' => ['client_id' => $nouveau]],
        ]);
        $this->assertSame(2, $r['nb_ok'], json_encode($r, JSON_UNESCAPED_UNICODE));
        $this->assertSame($nouveau, $this->valeur('SELECT client_id FROM montres WHERE id = ?', [$montre]));
        $this->assertSame($nouveau, $this->valeur('SELECT client_id FROM reparations WHERE id = ?', [$enCours]));
        $this->assertSame($ancien, $this->valeur('SELECT client_id FROM reparations WHERE id = ?', [$annulee]), 'terminée : reste');
        $this->assertSame($ancien, $this->valeur('SELECT client_id FROM reparations WHERE id = ?', [$facturee]), 'facturée : reste');
        $this->assertSame($ancien, $this->valeur('SELECT client_id FROM factures WHERE id = ?', [$facture]), 'facture émise inchangée');

        // Le client d'une réparation déplacée est celui de sa montre
        $this->assertSame(0, $this->envoyer($proprio, [['op' => 'PATCH', 'table' => 'reparations', 'id' => $enCours, 'data' => ['client_id' => $ancien]]])['nb_ok']);
    }

    public function testSupprimerUneMontreSaisieParErreur(): void
    {
        $proprio = $this->connecter('proprio@demo.local');
        $client = $this->client($proprio, 'Erreur');
        $avecReparation = $this->montre($proprio, $client);
        $this->reparation($proprio, $client, $avecReparation);
        $sansReparation = $this->montre($proprio, $client);

        foreach (['horloger@demo.local', 'comptoir@demo.local'] as $email) {
            $this->assertSame(0, $this->envoyer($this->connecter($email), [['op' => 'DELETE', 'table' => 'montres', 'id' => $sansReparation]])['nb_ok'], $email);
        }
        $this->assertSame(0, $this->envoyer($proprio, [['op' => 'DELETE', 'table' => 'montres', 'id' => $avecReparation]])['nb_ok'], 'a une réparation');
        $this->assertSame(1, (int) $this->valeur('SELECT count(*) FROM montres WHERE id = ?', [$avecReparation]));

        $this->assertSame(1, $this->envoyer($proprio, [['op' => 'DELETE', 'table' => 'montres', 'id' => $sansReparation]])['nb_ok']);
        $this->assertSame(0, (int) $this->valeur('SELECT count(*) FROM montres WHERE id = ?', [$sansReparation]));
    }

    public function testCoordonneesDeLAtelierModifiablesParLeProprietaire(): void
    {
        $avant = $this->valeur('SELECT email FROM ateliers WHERE id = ?', [self::GENEVE]);
        $this->assertSame(0, $this->envoyer($this->connecter('horloger@demo.local'), [
            ['op' => 'PATCH', 'table' => 'ateliers', 'id' => self::GENEVE, 'data' => ['email' => 'pirate@exemple.ch']]])['nb_ok']);
        $proprio = $this->connecter('proprio@demo.local');
        $this->assertSame(1, $this->envoyer($proprio, [
            ['op' => 'PATCH', 'table' => 'ateliers', 'id' => self::GENEVE, 'data' => ['email' => 'contact@exemple.ch', 'horaires' => 'Mardi-vendredi 9h-18h']]])['nb_ok']);
        $this->assertSame('contact@exemple.ch', $this->valeur('SELECT email FROM ateliers WHERE id = ?', [self::GENEVE]));
        $this->envoyer($proprio, [['op' => 'PATCH', 'table' => 'ateliers', 'id' => self::GENEVE, 'data' => ['email' => $avant, 'horaires' => null]]]);
    }
}
