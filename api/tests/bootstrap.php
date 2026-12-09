<?php
declare(strict_types=1);

/**
 * Les tests utilisent la vraie base de développement (données de démo) :
 *   docker compose exec api vendor/bin/phpunit
 * Ils créent quelques lignes et les suppriment à la fin.
 */
require __DIR__ . '/../vendor/autoload.php';

Horo\Cles::genererSiAbsentes();
