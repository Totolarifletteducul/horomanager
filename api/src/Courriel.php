<?php
declare(strict_types=1);

namespace Horo;

use PHPMailer\PHPMailer\PHPMailer;

/**
 * Envoi des emails (PHPMailer).
 * - Développement : Mailpit (http://localhost:8025), aucun email ne sort.
 * - Production    : SMTP Infomaniak (SMTP_HOST, SMTP_USER, SMTP_PASSWORD).
 */
final class Courriel
{
    public static function envoyer(string $destinataire, string $sujet, string $texte): void
    {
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
        $mail->setFrom(Config::get('MAIL_FROM', 'no-reply@horomanager.local'), Config::get('MAIL_FROM_NOM', 'HoroManager Pro'));
        $mail->addAddress($destinataire);
        $mail->Subject = $sujet;
        $mail->Body = $texte;
        $mail->send();
    }
}
