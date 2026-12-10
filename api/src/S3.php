<?php
declare(strict_types=1);

namespace Horo;

/**
 * Accès au stockage des photos, compatible S3 (signature AWS « SigV4 »).
 *
 * - Développement : RustFS dans Docker.
 * - Production    : Infomaniak Object Storage (même protocole).
 *
 * Adressage « path-style » : {endpoint}/{bucket}/{cle}, accepté par les deux.
 * Adresses :
 *  - S3_ENDPOINT        : vue depuis Docker, pour les requêtes de l'API elle-même ;
 *  - S3_ENDPOINT_PUBLIC : début des URL pré-signées données à l'app ;
 *  - S3_ENDPOINT_SIGNE  : adresse pour laquelle ces URL sont signées (par défaut la
 *    publique). En production, l'app envoie les photos à sa propre adresse
 *    (https://app.DOMAINE/stockage/…) et Caddy les transmet au stockage Infomaniak :
 *    on signe donc pour l'adresse du stockage. Même adresse que l'app : pas de CORS.
 */
final class S3
{
    public function __construct(
        private readonly string $endpointInterne,
        private readonly string $endpointPublic,
        private readonly string $bucket,
        private readonly string $region,
        private readonly string $accessKey,
        private readonly string $secretKey,
        private readonly ?string $endpointSigne = null,
    ) {
    }

    public static function depuisConfig(): self
    {
        $interne = Config::get('S3_ENDPOINT', 'http://rustfs:9000');
        return new self(
            rtrim($interne, '/'),
            rtrim(Config::get('S3_ENDPOINT_PUBLIC', $interne), '/'),
            Config::get('S3_BUCKET', 'horomanager-photos'),
            Config::get('S3_REGION', 'us-east-1'),
            Config::get('S3_ACCESS_KEY'),
            Config::get('S3_SECRET_KEY'),
            rtrim(Config::get('S3_ENDPOINT_SIGNE', '-'), '/') === '-' ? null : rtrim(Config::get('S3_ENDPOINT_SIGNE'), '/'),
        );
    }

    /**
     * URL pré-signée (paramètres dans l'URL), valable $secondes.
     * Les en-têtes passés dans $entetes (ex. content-type, content-length)
     * font partie de la signature : le client doit envoyer exactement ceux-là.
     *
     * @param array<string, string> $entetes
     */
    public function urlPresignee(string $methode, string $cle, int $secondes, array $entetes = [], ?int $horodatage = null): string
    {
        $t = $horodatage ?? time();
        $date = gmdate('Ymd\THis\Z', $t);
        $jour = gmdate('Ymd', $t);
        $portee = "{$jour}/{$this->region}/s3/aws4_request";

        // Adresse signée (vue par le stockage) et adresse donnée à l'app (souvent la même)
        $signe = parse_url($this->endpointSigne ?? $this->endpointPublic);
        $hote = $signe['host'] . (isset($signe['port']) ? ':' . $signe['port'] : '');
        $suite = ($this->bucket !== '' ? '/' . self::encoderChemin($this->bucket) : '')
               . '/' . self::encoderChemin($cle);
        $chemin = rtrim($signe['path'] ?? '', '/') . $suite;
        $url = parse_url($this->endpointPublic);
        $adressePublique = "{$url['scheme']}://{$url['host']}" . (isset($url['port']) ? ':' . $url['port'] : '')
                         . rtrim($url['path'] ?? '', '/') . $suite;

        $entetesSignes = ['host' => $hote];
        foreach ($entetes as $nom => $valeur) {
            $entetesSignes[strtolower($nom)] = trim($valeur);
        }
        ksort($entetesSignes);
        $listeEntetes = implode(';', array_keys($entetesSignes));

        $parametres = [
            'X-Amz-Algorithm'     => 'AWS4-HMAC-SHA256',
            'X-Amz-Credential'    => "{$this->accessKey}/{$portee}",
            'X-Amz-Date'          => $date,
            'X-Amz-Expires'       => (string) $secondes,
            'X-Amz-SignedHeaders' => $listeEntetes,
        ];
        ksort($parametres);
        $requeteCanonique = implode('&', array_map(
            fn ($k, $v) => rawurlencode($k) . '=' . rawurlencode($v),
            array_keys($parametres),
            $parametres
        ));

        $canonique = implode("\n", [
            $methode,
            $chemin,
            $requeteCanonique,
            implode('', array_map(fn ($k, $v) => "{$k}:{$v}\n", array_keys($entetesSignes), $entetesSignes)),
            $listeEntetes,
            'UNSIGNED-PAYLOAD',
        ]);
        $signature = $this->signer($date, $portee, $jour, $canonique);

        return "{$adressePublique}?{$requeteCanonique}&X-Amz-Signature={$signature}";
    }

    /**
     * Requête signée envoyée par l'API elle-même (créer le bucket, régler le CORS…).
     * $sousRessource : paramètre d'URL sans valeur, par exemple « cors ».
     * $entetes : en-têtes supplémentaires (signés), par exemple content-md5.
     *
     * @param array<string, string> $entetes
     * @return array{statut: int, corps: string}
     */
    public function requete(string $methode, string $cle = '', string $corps = '', string $sousRessource = '', array $entetes = []): array
    {
        $t = time();
        $date = gmdate('Ymd\THis\Z', $t);
        $jour = gmdate('Ymd', $t);
        $portee = "{$jour}/{$this->region}/s3/aws4_request";
        $url = parse_url($this->endpointInterne);
        $hote = $url['host'] . (isset($url['port']) ? ':' . $url['port'] : '');
        $chemin = rtrim($url['path'] ?? '', '/') . '/' . self::encoderChemin($this->bucket)
                . ($cle !== '' ? '/' . self::encoderChemin($cle) : '');
        $requeteCanonique = $sousRessource !== '' ? rawurlencode($sousRessource) . '=' : '';
        $hashCorps = hash('sha256', $corps);

        $signes = ['host' => $hote, 'x-amz-content-sha256' => $hashCorps, 'x-amz-date' => $date];
        if ($corps !== '') {
            // Sinon PHP ajoute « application/x-www-form-urlencoded » : nos corps sont du XML
            $signes['content-type'] = 'application/xml';
        }
        foreach ($entetes as $nom => $valeur) {
            $signes[strtolower($nom)] = trim($valeur);
        }
        ksort($signes);
        $listeEntetes = implode(';', array_keys($signes));
        $canonique = implode("\n", [
            $methode, $chemin, $requeteCanonique,
            implode('', array_map(fn ($k, $v) => "{$k}:{$v}\n", array_keys($signes), $signes)),
            $listeEntetes, $hashCorps,
        ]);
        $signature = $this->signer($date, $portee, $jour, $canonique);
        $autorisation = "AWS4-HMAC-SHA256 Credential={$this->accessKey}/{$portee}, "
                      . "SignedHeaders={$listeEntetes}, Signature={$signature}";

        $lignes = "Authorization: {$autorisation}\r\n";
        foreach ($signes as $nom => $valeur) {
            if ($nom !== 'host') {
                $lignes .= "{$nom}: {$valeur}\r\n";
            }
        }
        $lignes .= 'Content-Length: ' . strlen($corps) . "\r\n";
        $contexte = stream_context_create(['http' => [
            'method'        => $methode,
            'header'        => $lignes,
            'content'       => $corps,
            'ignore_errors' => true,
            'timeout'       => 10,
        ]]);
        $adresse = "{$url['scheme']}://{$hote}{$chemin}" . ($requeteCanonique !== '' ? "?{$requeteCanonique}" : '');
        $reponse = @file_get_contents($adresse, false, $contexte);
        $statut = 0;
        foreach ($http_response_header ?? [] as $ligne) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $ligne, $m)) {
                $statut = (int) $m[1];
            }
        }
        return ['statut' => $statut, 'corps' => $reponse === false ? '' : $reponse];
    }

    /**
     * Règles CORS du bucket (production) : le navigateur envoie et lit les photos
     * directement sur le stockage, seulement depuis les adresses de l'app.
     *
     * @param list<string> $origines  ex. ['https://app.horomanager.com']
     */
    public static function xmlCors(array $origines): string
    {
        $xml = '<?xml version="1.0" encoding="UTF-8"?>'
             . '<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><CORSRule>';
        foreach ($origines as $origine) {
            $xml .= '<AllowedOrigin>' . htmlspecialchars($origine, ENT_XML1) . '</AllowedOrigin>';
        }
        foreach (['GET', 'HEAD', 'PUT'] as $methode) {
            $xml .= "<AllowedMethod>{$methode}</AllowedMethod>";
        }
        return $xml . '<AllowedHeader>*</AllowedHeader><ExposeHeader>ETag</ExposeHeader>'
             . '<MaxAgeSeconds>3600</MaxAgeSeconds></CORSRule></CORSConfiguration>';
    }

    /**
     * Pose les règles CORS sur le bucket. Sans danger si on le relance.
     * @param list<string> $origines
     */
    public function configurerCors(array $origines): string
    {
        $xml = self::xmlCors($origines);
        $r = $this->requete('PUT', '', $xml, 'cors', [
            'content-md5'  => base64_encode(md5($xml, true)),
            'content-type' => 'application/xml',
        ]);
        if ($r['statut'] >= 200 && $r['statut'] < 300) {
            return 'Stockage photos : CORS réglé pour ' . implode(', ', $origines) . '.';
        }
        return "Stockage photos : impossible de régler le CORS (code {$r['statut']}).";
    }

    /** Crée le bucket s'il n'existe pas. Renvoie un message lisible. */
    public function creerBucketSiAbsent(): string
    {
        $existe = $this->requete('HEAD');
        if ($existe['statut'] === 200) {
            return "Stockage photos : bucket « {$this->bucket} » présent.";
        }
        $creation = $this->requete('PUT');
        if ($creation['statut'] === 400 && $this->region !== 'us-east-1') {
            // Certains stockages exigent la région dans la demande de création
            $creation = $this->requete('PUT', '',
                '<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/">'
                . '<LocationConstraint>' . htmlspecialchars($this->region, ENT_XML1) . '</LocationConstraint>'
                . '</CreateBucketConfiguration>');
        }
        if ($creation['statut'] >= 200 && $creation['statut'] < 300) {
            return "Stockage photos : bucket « {$this->bucket} » créé.";
        }
        return "Stockage photos : impossible de créer le bucket (code {$creation['statut']}). "
             . 'Vérifiez S3_ACCESS_KEY / S3_SECRET_KEY et que le stockage est joignable.';
    }

    private function signer(string $date, string $portee, string $jour, string $canonique): string
    {
        $aSigner = "AWS4-HMAC-SHA256\n{$date}\n{$portee}\n" . hash('sha256', $canonique);
        $k = hash_hmac('sha256', $jour, 'AWS4' . $this->secretKey, true);
        $k = hash_hmac('sha256', $this->region, $k, true);
        $k = hash_hmac('sha256', 's3', $k, true);
        $k = hash_hmac('sha256', 'aws4_request', $k, true);
        return hash_hmac('sha256', $aSigner, $k);
    }

    private static function encoderChemin(string $chemin): string
    {
        return implode('/', array_map('rawurlencode', explode('/', $chemin)));
    }
}
