<?php
declare(strict_types=1);

namespace Horo\Tests;

use Horo\S3;
use PHPUnit\Framework\TestCase;

/** Règles CORS posées sur le bucket des photos en production (étape D1). */
final class S3CorsTest extends TestCase
{
    public function testSeulesLesAdressesDeLAppSontAutorisees(): void
    {
        $xml = S3::xmlCors(['https://app.horomanager.com']);
        $doc = new \SimpleXMLElement($xml);
        $regle = $doc->CORSRule;
        $this->assertSame(['https://app.horomanager.com'], array_map('strval', iterator_to_array($regle->AllowedOrigin, false)));
        $this->assertSame(['GET', 'HEAD', 'PUT'], array_map('strval', iterator_to_array($regle->AllowedMethod, false)));
        $this->assertStringNotContainsString('DELETE', $xml, 'le navigateur ne peut jamais supprimer un fichier');
        $this->assertStringNotContainsString('<AllowedOrigin>*</AllowedOrigin>', $xml);
    }

    public function testCaracteresSpeciauxEchappes(): void
    {
        $xml = S3::xmlCors(['https://a.test/?x=1&y=<2>']);
        $this->assertStringContainsString('&amp;y=&lt;2&gt;', $xml);
        new \SimpleXMLElement($xml);
    }
}
