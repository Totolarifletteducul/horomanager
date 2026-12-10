<?php
declare(strict_types=1);

namespace Horo;

use PHPMailer\PHPMailer\PHPMailer;

/**
 * Envoi des emails (PHPMailer).
 * - Développement : Mailpit (http://localhost:8025), aucun email ne sort.
 * - Production    : SMTP Infomaniak (SMTP_HOST, SMTP_USER, SMTP_PASSWORD).
 * - Tests         : MAIL_TRANSPORT=memoire (phpunit.xml) : rien n'est envoyé,
 *                   les messages sont gardés dans Courriel::$memoire.
 */
final class Courriel
{
    /** @var list<array{a: string, de_nom: string, sujet: string, texte: string, repondre_a: ?string, pieces: list<array{nom: string, octets: int}>}> */
    public static array $memoire = [];

    /**
     * Adresse « ne pas répondre » : MAIL_SANS_REPONSE=1 (production, quand
     * MAIL_EXPEDITEUR est rempli). Les emails aux clients n'ont alors pas
     * d'adresse de réponse et se terminent par « merci de ne pas répondre »
     * suivi des coordonnées de l'atelier.
     */
    public static function sansReponse(): bool
    {
        return Config::get('MAIL_SANS_REPONSE', '') === '1';
    }

    /**
     * L'adresse d'expédition est toujours MAIL_FROM (la boîte du domaine ou un de ses
     * alias, exigé par le serveur d'envoi) ; le nom affiché est celui de l'atelier quand
     * il est connu ($repondreANom), sinon MAIL_FROM_NOM. Les réponses vont à $repondreA
     * (l'atelier), sauf en mode « ne pas répondre » — à moins que $reponseAttendue
     * (commande fournisseur : le fournisseur doit pouvoir confirmer).
     *
     * @param list<array{nom: string, contenu: string, type: string}> $pieces  pièces jointes (contenu binaire)
     */
    public static function envoyer(string $destinataire, string $sujet, string $texte, array $pieces = [], ?string $repondreA = null, ?string $repondreANom = null, bool $reponseAttendue = false): void
    {
        if (self::sansReponse() && !$reponseAttendue) {
            $repondreA = null;
        }
        $nomExpediteur = ($repondreANom !== null && trim($repondreANom) !== '')
            ? trim($repondreANom)
            : Config::get('MAIL_FROM_NOM', 'HoroManager Pro');
        if (Config::get('MAIL_TRANSPORT', 'smtp') === 'memoire') {
            self::$memoire[] = [
                'a' => $destinataire, 'de_nom' => $nomExpediteur, 'sujet' => $sujet, 'texte' => $texte, 'repondre_a' => $repondreA,
                'pieces' => array_map(static fn (array $p) => ['nom' => $p['nom'], 'octets' => strlen($p['contenu'])], $pieces),
            ];
            return;
        }
        $mail = new PHPMailer(true);
        $mail->isSMTP();
        $mail->CharSet = PHPMailer::CHARSET_UTF8;
        $mail->Host = Config::get('SMTP_HOST', 'mailpit');
        $mail->Port = Config::int('SMTP_PORT', 1025);
        $utilisateur = Config::get('SMTP_USER', '-');
        if ($utilisateur !== '-') {
            $mail->SMTPAuth = true;
            $mail->Username = $utilisateur;
            $mail->Password = Config::get('SMTP_PASSWORD');
            $mail->SMTPSecure = Config::get('SMTP_SECURE', PHPMailer::ENCRYPTION_STARTTLS);
        } else {
            $mail->SMTPAuth = false;
            $mail->SMTPAutoTLS = false;
        }
        $mail->setFrom(Config::get('MAIL_FROM', 'no-reply@horomanager.local'), $nomExpediteur);
        $mail->addAddress($destinataire);
        if ($repondreA !== null && $repondreA !== '') {
            $mail->addReplyTo($repondreA, $repondreANom ?? '');
        }
        foreach ($pieces as $p) {
            $mail->addStringAttachment($p['contenu'], $p['nom'], PHPMailer::ENCODING_BASE64, $p['type']);
        }
        $mail->Subject = $sujet;
        $mail->Body = $texte;
        $mail->send();
    }
}
