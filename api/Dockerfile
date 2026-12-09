# API HoroManager — image de développement
FROM php:8.3-cli

RUN apt-get update \
 && apt-get install -y --no-install-recommends libpq-dev unzip git \
 && docker-php-ext-install pdo_pgsql \
 && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /app
EXPOSE 8000

# Au démarrage : installe les dépendances PHP (dossier vendor/), puis lance le serveur
CMD ["sh", "-c", "composer install --no-interaction --no-progress && php -S 0.0.0.0:8000 -t public public/index.php"]
