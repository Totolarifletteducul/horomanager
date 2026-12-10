<?php
declare(strict_types=1);

namespace Horo\Routes;

use Horo\ApiErreur;
use Horo\Db;
use Horo\Http;
use Horo\S3;
use Horo\Session;
use PDO;
use Psr\Http\Message\ResponseInterface as Response;
use Psr\Http\Message\ServerRequestInterface as Request;
use Slim\App;

/**
 * Photos : l'API ne reçoit jamais l'image. Elle donne à l'app une adresse
 * pré-signée (10 minutes) pour envoyer le fichier directement au stockage S3.
 * La base ne garde que la clé du fichier (table photos, colonne cle_s3).
 */
final class Photos
{
    public const TAILLE_MAX = 10 * 1024 * 1024;   // 10 Mo
    public const DUREE_URL = 600;                  // 10 minutes
    private const TYPES = ['image/jpeg' => 'jpg'];

    public static function enregistrer(App $app): void
    {
        $app->post('/api/photos/presign', self::presign(...));
        $app->post('/api/photos/lecture', self::lecture(...));
    }

    /**
     * POST /api/photos/presign  {"reparation_id", "taille_octets", "type": "image/jpeg", "photo_id"?}
     * photo_id (étape B7) : l'app crée la photo hors-ligne avec sa clé
     * « atelier/réparation/photo_id.jpg » ; l'adresse d'envoi vise cette clé.
     * -> {"cle", "upload_url", "methode": "PUT", "entetes": {...}, "lecture_url", "expire_dans"}
     */
    private static function presign(Request $requete, Response $reponse): Response
    {
        $s = Session::exiger($requete);
        $corps = Http::corps($requete);
        $reparationId = Http::uuid($corps['reparation_id'] ?? null, 'reparation_id');
        $taille = $corps['taille_octets'] ?? null;
        $type = $corps['type'] ?? 'image/jpeg';

        if (!is_int($taille) || $taille <= 0) {
            throw ApiErreur::requeteInvalide('Le champ « taille_octets » doit être un nombre entier positif.');
        }
        if ($taille > self::TAILLE_MAX) {
            throw ApiErreur::requeteInvalide('Photo trop lourde : 10 Mo maximum.');
        }
        if (!is_string($type) || !isset(self::TYPES[$type])) {
            throw ApiErreur::requeteInvalide('Format accepté : JPEG uniquement.');
        }

        // La réparation doit exister dans l'atelier de la personne connectée (RLS)
        $existe = Db::pourAtelier($s['atelier_id'], $s['membre_id'], function (PDO $pdo) use ($reparationId) {
            $q = $pdo->prepare('SELECT 1 FROM reparations WHERE id = :id');
            $q->execute([':id' => $reparationId]);
            return $q->fetchColumn() !== false;
        });
        if (!$existe) {
            throw ApiErreur::introuvable('Réparation introuvable dans votre atelier (pas encore synchronisée ?).');
        }

        $photoId = isset($corps['photo_id']) ? Http::uuid($corps['photo_id'], 'photo_id') : Http::nouvelUuid();
        $cle = "{$s['atelier_id']}/{$reparationId}/{$photoId}." . self::TYPES[$type];
        $entetes = ['Content-Type' => $type, 'Content-Length' => (string) $taille];
        $s3 = S3::depuisConfig();
        return Http::json($reponse, [
            'cle'         => $cle,
            'methode'     => 'PUT',
            'upload_url'  => $s3->urlPresignee('PUT', $cle, self::DUREE_URL, $entetes),
            'entetes'     => $entetes,
            'lecture_url' => $s3->urlPresignee('GET', $cle, self::DUREE_URL),
            'expire_dans' => self::DUREE_URL,
        ]);
    }

    /** POST /api/photos/lecture  {"cle"} -> adresse de lecture (10 minutes) */
    private static function lecture(Request $requete, Response $reponse): Response
    {
        $s = Session::exiger($requete);
        $cle = Http::texte(Http::corps($requete), 'cle', 300);
        // Une clé commence toujours par l'atelier : impossible de lire celle d'un autre
        $motif = '#^' . preg_quote($s['atelier_id'], '#') . '/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$#';
        if (preg_match($motif, $cle) !== 1) {
            throw ApiErreur::interdit('Cette photo n’appartient pas à votre atelier.');
        }
        return Http::json($reponse, [
            'lecture_url' => S3::depuisConfig()->urlPresignee('GET', $cle, self::DUREE_URL),
            'expire_dans' => self::DUREE_URL,
        ]);
    }
}
