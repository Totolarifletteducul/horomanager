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
 * Deux adresses : S3_ENDPOINT (vue depuis Docker, pour l'API) et
 * S3_ENDPOINT_PUBLIC (vue depuis le navigateur / l'app, pour les URL pré-signées).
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

        $url = parse_url($this->endpointPublic);
        $hote = $url['host'] . (isset($url['port']) ? ':' . $url['port'] : '');
        $prefixe = rtrim($url['path'] ?? '', '/');
        $chemin = $prefixe . ($this->bucket !== '' ? '/' . self::encoderChemin($this->bucket) : '')
                . '/' . self::encoderChemin($cle);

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

        return "{$url['scheme']}://{$hote}{$chemin}?{$requeteCanonique}&X-Amz-Signature={$signature}";
    }

    /**
     * Requête signée envoyée par l'API elle-même (créer le bucket, vérifier un fichier…).
     * @return array{statut: int, corps: string}
     */
    public function requete(string $methode, string $cle = '', string $corps = ''): array
    {
        $t = time();
        $date = gmdate('Ymd\THis\Z', $t);
        $jour = gmdate('Ymd', $t);
        $portee = "{$jour}/{$this->region}/s3/aws4_request";
        $url = parse_url($this->endpointInterne);
        $hote = $url['host'] . (isset($url['port']) ? ':' . $url['port'] : '');
        $chemin = rtrim($url['path'] ?? '', '/') . '/' . self::encoderChemin($this->bucket)
                . ($cle !== '' ? '/' . self::encoderChemin($cle) : '');
        $hashCorps = hash('sha256', $corps);

        $entetes = ['host' => $hote, 'x-amz-content-sha256' => $hashCorps, 'x-amz-date' => $date];
        $listeEntetes = implode(';', array_keys($entetes));
        $canonique = implode("\n", [
            $methode, $chemin, '',
            implode('', array_map(fn ($k, $v) => "{$k}:{$v}\n", array_keys($entetes), $entetes)),
            $listeEntetes, $hashCorps,
        ]);
        $signature = $this->signer($date, $portee, $jour, $canonique);
        $autorisation = "AWS4-HMAC-SHA256 Credential={$this->accessKey}/{$portee}, "
                      . "SignedHeaders={$listeEntetes}, Signature={$signature}";

        $contexte = stream_context_create(['http' => [
            'method'        => $methode,
            'header'        => "Authorization: {$autorisation}\r\nx-amz-content-sha256: {$hashCorps}\r\n"
                             . "x-amz-date: {$date}\r\nContent-Length: " . strlen($corps) . "\r\n",
            'content'       => $corps,
            'ignore_errors' => true,
            'timeout'       => 10,
        ]]);
        $reponse = @file_get_contents("{$url['scheme']}://{$hote}{$chemin}", false, $contexte);
        $statut = 0;
        foreach ($http_response_header ?? [] as $ligne) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $ligne, $m)) {
                $statut = (int) $m[1];
            }
        }
        return ['statut' => $statut, 'corps' => $reponse === false ? '' : $reponse];
    }

    /** Crée le bucket s'il n'existe pas. Renvoie un message lisible. */
    public function creerBucketSiAbsent(): string
    {
        $existe = $this->requete('HEAD');
        if ($existe['statut'] === 200) {
            return "Stockage photos : bucket « {$this->bucket} » présent.";
        }
        $creation = $this->requete('PUT');
        if ($creation['statut'] >= 200 && $creation['statut'] < 300) {
            return "Stockage photos : bucket « {$this->bucket} » créé.";
        }
        return "Stockage photos : impossible de créer le bucket (code {$creation['statut']}). "
             . 'Vérifiez S3_ACCESS_KEY / S3_SECRET_KEY et que le service rustfs tourne.';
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
