<?php
declare(strict_types=1);

/**
 * Point d'entrée de l'API HoroManager Pro.
 * Les routes sont décrites dans docs/api.txt ; le code est dans src/.
 */
require __DIR__ . '/../vendor/autoload.php';

Horo\Application::creer()->run();
