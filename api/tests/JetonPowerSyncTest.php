<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\Http;

final class JetonPowerSyncTest extends TestApi
{
    public function testJetonValideEtCoherentAvecJwks(): void
    {
        $acces = $this->connecter('horloger@demo.local');
        $reponse = $this->appel('GET', '/api/powersync/token', null, $this->auth($acces));
        $this->assertSame(200, $reponse->getStatusCode());
        $jeton = $this->json($reponse)['token'];

        [$e, $c, $s] = explode('.', $jeton);
        $entete = json_decode((string) Http::base64urlDecode($e), true);
        $charge = json_decode((string) Http::base64urlDecode($c), true);
        $this->assertSame('RS256', $entete['alg']);
        $this->assertSame('powersync', $charge['aud']);
        $this->assertSame(self::GENEVE, $charge['atelier_id']);
        $this->assertSame('horloger', $charge['role']);
        $this->assertNotEmpty($charge['membre_id']);
        $this->assertNotEmpty($charge['sub']);
        $this->assertLessThanOrEqual(300, $charge['exp'] - $charge['iat']);

        // La signature se vérifie avec la clé publiée dans le JWKS (comme le fait PowerSync)
        $jwks = $this->json($this->appel('GET', '/api/.well-known/jwks.json'));
        $cle = null;
        foreach ($jwks['keys'] as $k) {
            if ($k['kid'] === $entete['kid']) {
                $cle = $k;
            }
        }
        $this->assertNotNull($cle, 'kid absent du JWKS');
        $this->assertSame('RSA', $cle['kty']);
        $pem = self::jwkVersPem($cle['n'], $cle['e']);
        $this->assertSame(1, openssl_verify("{$e}.{$c}", (string) Http::base64urlDecode($s), $pem, OPENSSL_ALGO_SHA256));
    }

    /** Reconstruit une clé publique PEM à partir de n et e (format JWK). */
    private static function jwkVersPem(string $n, string $e): string
    {
        $entier = function (string $octets): string {
            if (ord($octets[0]) > 0x7f) {
                $octets = "\x00" . $octets;
            }
            return "\x02" . self::longueur(strlen($octets)) . $octets;
        };
        $rsa = $entier((string) Http::base64urlDecode($n)) . $entier((string) Http::base64urlDecode($e));
        $sequence = "\x30" . self::longueur(strlen($rsa)) . $rsa;
        $bitString = "\x03" . self::longueur(strlen($sequence) + 1) . "\x00" . $sequence;
        $algo = "\x30\x0d\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00";
        $spki = "\x30" . self::longueur(strlen($algo) + strlen($bitString)) . $algo . $bitString;
        return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($spki), 64, "\n") . "-----END PUBLIC KEY-----\n";
    }

    private static function longueur(int $n): string
    {
        if ($n < 0x80) {
            return chr($n);
        }
        $octets = ltrim(pack('N', $n), "\x00");
        return chr(0x80 | strlen($octets)) . $octets;
    }
}
