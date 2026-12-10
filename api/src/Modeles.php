<?php
declare(strict_types=1);

namespace Horo;

/**
 * Modèles des emails aux clients, dans la langue du client (fr, de, it, en).
 * Texte simple (pas de HTML) : lisible partout, jamais classé comme publicité.
 */
final class Modeles
{
    private const TEXTES = [
        'fr' => [
            'bonjour' => 'Bonjour %s,',
            'montre_prete' => ['Votre montre est prête — %s', "Bonne nouvelle : votre %s est prête. Vous pouvez venir la chercher à l'atelier."],
            'devis_pret' => ['Votre devis est prêt — %s', "Le devis pour votre %s est prêt%s. Merci de nous donner votre accord pour que nous commencions les travaux."],
            'relance' => ['Votre montre vous attend — %s', "Votre %s est prête depuis %d jours et vous attend à l'atelier."],
            'montant' => ' (%s)',
            'suivi' => 'Suivre votre réparation : %s',
            'horaires' => 'Horaires : %s',
            'fin' => 'Meilleures salutations,',
            'ref' => 'Réparation %s',
            'auto' => 'Message automatique : merci de ne pas répondre à cet email.',
            'contact' => 'Pour nous contacter : %s',
        ],
        'de' => [
            'bonjour' => 'Guten Tag %s,',
            'montre_prete' => ['Ihre Uhr ist bereit — %s', 'Gute Nachricht: Ihre %s ist fertig. Sie können sie in der Werkstatt abholen.'],
            'devis_pret' => ['Ihr Kostenvoranschlag ist bereit — %s', 'Der Kostenvoranschlag für Ihre %s ist bereit%s. Bitte geben Sie uns Ihr Einverständnis, damit wir mit der Arbeit beginnen können.'],
            'relance' => ['Ihre Uhr wartet auf Sie — %s', 'Ihre %s ist seit %d Tagen fertig und wartet in der Werkstatt auf Sie.'],
            'montant' => ' (%s)',
            'suivi' => 'Reparatur verfolgen: %s',
            'horaires' => 'Öffnungszeiten: %s',
            'fin' => 'Freundliche Grüsse',
            'ref' => 'Reparatur %s',
            'auto' => 'Automatische Nachricht: Bitte antworten Sie nicht auf diese E-Mail.',
            'contact' => 'Kontakt: %s',
        ],
        'it' => [
            'bonjour' => 'Buongiorno %s,',
            'montre_prete' => ['Il suo orologio è pronto — %s', "Buone notizie: il suo %s è pronto. Può ritirarlo in laboratorio."],
            'devis_pret' => ['Il suo preventivo è pronto — %s', "Il preventivo per il suo %s è pronto%s. La preghiamo di darci il suo consenso per iniziare i lavori."],
            'relance' => ['Il suo orologio la aspetta — %s', 'Il suo %s è pronto da %d giorni e la aspetta in laboratorio.'],
            'montant' => ' (%s)',
            'suivi' => 'Seguire la riparazione: %s',
            'horaires' => 'Orari: %s',
            'fin' => 'Cordiali saluti,',
            'ref' => 'Riparazione %s',
            'auto' => 'Messaggio automatico: la preghiamo di non rispondere a questa email.',
            'contact' => 'Per contattarci: %s',
        ],
        'en' => [
            'bonjour' => 'Hello %s,',
            'montre_prete' => ['Your watch is ready — %s', 'Good news: your %s is ready. You can collect it at the workshop.'],
            'devis_pret' => ['Your quote is ready — %s', 'The quote for your %s is ready%s. Please let us know if you agree so that we can start the work.'],
            'relance' => ['Your watch is waiting for you — %s', 'Your %s has been ready for %d days and is waiting for you at the workshop.'],
            'montant' => ' (%s)',
            'suivi' => 'Track your repair: %s',
            'horaires' => 'Opening hours: %s',
            'fin' => 'Kind regards,',
            'ref' => 'Repair %s',
            'auto' => 'This is an automated message: please do not reply to this email.',
            'contact' => 'To contact us: %s',
        ],
    ];

    /**
     * @param array<string, mixed> $c contexte (vue emails_contexte)
     * @return array{0: string, 1: string} sujet, texte
     */
    public static function rendre(string $type, array $c, string $urlPortail, int $jours = 0): array
    {
        $l = self::TEXTES[$c['langue'] ?? 'fr'] ?? self::TEXTES['fr'];
        $montre = trim(($c['marque'] ?? '') . ' ' . ($c['modele'] ?? '')) ?: 'montre';
        $ref = sprintf($l['ref'], $c['numero'] ?? '');
        [$sujet, $corps] = $l[$type === 'relance' ? 'relance' : $type];
        $montant = '';
        if ($type === 'devis_pret' && isset($c['devis_total'])) {
            $montant = sprintf($l['montant'], number_format(((int) $c['devis_total']) / 100, 2, '.', "'") . ' ' . ($c['devise'] ?? 'CHF'));
        }
        $phrase = match ($type) {
            'relance' => sprintf($corps, $montre, $jours),
            'devis_pret' => sprintf($corps, $montre, $montant),
            default => sprintf($corps, $montre),
        };
        $nom = trim(($c['prenom'] ?? '') . ' ' . ($c['nom'] ?? ''));
        $lignes = [sprintf($l['bonjour'], $nom), '', $phrase, '', $ref];
        if (!empty($c['public_token'])) {
            $lignes[] = sprintf($l['suivi'], rtrim($urlPortail, '/') . '/' . $c['public_token']);
        }
        if (!empty($c['horaires'])) {
            $lignes[] = sprintf($l['horaires'], $c['horaires']);
        }
        $adresse = array_filter([$c['atelier'] ?? null, $c['adresse'] ?? null,
            trim(($c['code_postal'] ?? '') . ' ' . ($c['ville'] ?? '')) ?: null, $c['telephone'] ?? null]);
        array_push($lignes, '', $l['fin'], ...$adresse);
        if (Courriel::sansReponse()) {
            array_push($lignes, '', '—', $l['auto']);
            $contact = self::contactAtelier($c['telephone'] ?? null, $c['atelier_email'] ?? null);
            if ($contact !== '') {
                $lignes[] = sprintf($l['contact'], $contact);
            }
        }
        return [sprintf($sujet, $c['atelier'] ?? ''), implode("\n", $lignes)];
    }

    /** « téléphone · email » de l'atelier (ce qui existe). */
    public static function contactAtelier(?string $telephone, ?string $email): string
    {
        return implode(' · ', array_filter([trim((string) $telephone), trim((string) $email)], static fn (string $x) => $x !== ''));
    }
}
