<?php
declare(strict_types=1);

namespace Horo\Routes;

use Horo\ApiErreur;
use Horo\Courriel;
use Horo\Modeles;
use Horo\Db;
use Horo\Http;
use Horo\Limiteur;
use Horo\Session;
use PDO;
use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;
use Slim\App;

/**
 * Envoi d'un devis, d'une facture, d'un avoir (au client) ou d'un bon de
 * commande (au fournisseur) par email, PDF en pièce jointe.
 * Le PDF est fabriqué dans l'app (même rendu que l'aperçu) ; l'API vérifie :
 *  - que le document existe sur le serveur, dans l'atelier de la personne ;
 *  - qu'il a son numéro définitif (une facture PROVISOIRE ne part jamais) ;
 *  - que le destinataire est l'email du client enregistré (pas une adresse
 *    libre : l'API ne doit pas pouvoir servir à envoyer n'importe quoi).
 * Après l'envoi d'une facture, la base note envoyee_le.
 */
final class Documents
{
    private const TAILLE_MAX = 5 * 1024 * 1024;
    private const ENVOIS_PAR_HEURE = 100;

    public static function enregistrer(App $app): void
    {
        $app->post('/api/documents/{type}/{id}/envoyer', self::envoyer(...));
    }

    private static function envoyer(Request $requete, Response $reponse, array $args): Response
    {
        $s = Session::exiger($requete);
        $type = (string) ($args['type'] ?? '');
        if (!in_array($type, ['devis', 'facture', 'avoir', 'commande'], true)) {
            throw ApiErreur::introuvable();
        }
        $id = Http::uuid($args['id'] ?? null, 'id');
        $corps = Http::corps($requete);
        $pdf = base64_decode((string) ($corps['pdf'] ?? ''), true);
        if ($pdf === false || strlen($pdf) > self::TAILLE_MAX || !str_starts_with($pdf, '%PDF-')) {
            throw ApiErreur::requeteInvalide('Le PDF joint est invalide ou trop lourd (5 Mo au maximum).');
        }
        $message = is_string($corps['message'] ?? null) && trim($corps['message']) !== '' ? Http::texte($corps, 'message', 2000) : '';

        Limiteur::frapper('envoi-document:' . $s['atelier_id'], self::ENVOIS_PAR_HEURE, 3600,
            "Trop d'envois en une heure. Réessayez plus tard.");

        $doc = Db::pourAtelier($s['atelier_id'], $s['membre_id'], static function (PDO $pdo) use ($type, $id): array|false {
            $sql = match ($type) {
                'devis' => "SELECT d.numero, d.statut, c.email, c.prenom, c.nom, a.nom AS atelier, a.email AS atelier_email, a.telephone AS atelier_telephone
                              FROM devis d JOIN reparations r ON r.id = d.reparation_id JOIN clients c ON c.id = r.client_id
                              JOIN ateliers a ON a.id = d.atelier_id WHERE d.id = :id",
                'facture' => "SELECT f.numero, f.statut, c.email, c.prenom, c.nom, a.nom AS atelier, a.email AS atelier_email, a.telephone AS atelier_telephone
                                FROM factures f JOIN clients c ON c.id = f.client_id
                                JOIN ateliers a ON a.id = f.atelier_id WHERE f.id = :id",
                'avoir' => "SELECT v.numero, v.statut, c.email, c.prenom, c.nom, a.nom AS atelier, a.email AS atelier_email, a.telephone AS atelier_telephone
                              FROM avoirs v JOIN factures f ON f.id = v.facture_id JOIN clients c ON c.id = f.client_id
                              JOIN ateliers a ON a.id = v.atelier_id WHERE v.id = :id",
                'commande' => "SELECT c.numero, c.statut, f.email, NULL AS prenom, f.nom, a.nom AS atelier, a.email AS atelier_email, a.telephone AS atelier_telephone
                                 FROM commandes_fournisseurs c JOIN fournisseurs f ON f.id = c.fournisseur_id
                                 JOIN ateliers a ON a.id = c.atelier_id WHERE c.id = :id",
            };
            $q = $pdo->prepare($sql);
            $q->execute([':id' => $id]);
            return $q->fetch();
        });

        if ($doc === false) {
            throw ApiErreur::introuvable("Document introuvable sur le serveur. S'il vient d'être créé hors-ligne, attendez la synchronisation.");
        }
        $definitif = match ($type) {
            'devis' => $doc['numero'] !== null && $doc['statut'] !== 'brouillon',
            'facture' => $doc['statut'] === 'emise',
            'avoir' => $doc['statut'] === 'emis',
            'commande' => $doc['numero'] !== null && !in_array($doc['statut'], ['brouillon', 'annulee'], true),
        };
        if (!$definitif) {
            throw ApiErreur::conflit($type === 'devis' || $type === 'commande'
                ? 'Ce document est encore en brouillon : passez-le en « envoyé » avant de l’envoyer par email.'
                : 'Ce document est PROVISOIRE : il ne peut pas être envoyé avant son émission et sa synchronisation.');
        }
        if (empty($doc['email']) || !filter_var($doc['email'], FILTER_VALIDATE_EMAIL)) {
            throw new ApiErreur(422, 'sans_email', $type === 'commande'
                ? "Ce fournisseur n'a pas d'adresse email valide : ajoutez-la sur sa fiche."
                : "Ce client n'a pas d'adresse email valide : ajoutez-la sur sa fiche.");
        }

        $nomDoc = ['devis' => 'Devis', 'facture' => 'Facture', 'avoir' => 'Avoir', 'commande' => 'Commande'][$type];
        $client = trim(($doc['prenom'] ?? '') . ' ' . ($doc['nom'] ?? ''));
        $texte = "Bonjour {$client},\n\n"
            . ($type === 'commande'
                ? "Veuillez trouver en pièce jointe notre commande {$doc['numero']}. Merci de nous confirmer la disponibilité et le délai.\n\n"
                : "Veuillez trouver en pièce jointe notre " . mb_strtolower($nomDoc) . " {$doc['numero']}.\n\n")
            . ($message !== '' ? $message . "\n\n" : '')
            . "Meilleures salutations,\n{$doc['atelier']}"
            . ($doc['atelier_email'] ? "\n{$doc['atelier_email']}" : '');
        // Adresse « ne pas répondre » : le client le lit ; le fournisseur, lui, doit pouvoir confirmer la commande
        $reponseAttendue = $type === 'commande';
        if (Courriel::sansReponse() && !$reponseAttendue) {
            $contact = Modeles::contactAtelier($doc['atelier_telephone'] ?? null, $doc['atelier_email'] ?? null);
            $texte .= "\n\n—\nMessage automatique : merci de ne pas répondre à cet email."
                . ($contact !== '' ? "\nPour nous contacter : {$contact}" : '');
        }
        Courriel::envoyer(
            $doc['email'],
            "{$nomDoc} {$doc['numero']} — {$doc['atelier']}",
            $texte,
            [['nom' => "{$doc['numero']}.pdf", 'contenu' => $pdf, 'type' => 'application/pdf']],
            $doc['atelier_email'] ?: null,
            $doc['atelier'],
            $reponseAttendue,
        );

        if ($type === 'facture') {
            Db::pourAtelier($s['atelier_id'], $s['membre_id'], static function (PDO $pdo) use ($id): void {
                $pdo->prepare('UPDATE factures SET envoyee_le = now() WHERE id = :id')->execute([':id' => $id]);
            });
        }
        return Http::json($reponse, ['ok' => true, 'envoye_a' => $doc['email'],
            'message' => "{$nomDoc} {$doc['numero']} envoyé à {$doc['email']}."]);
    }
}
