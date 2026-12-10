#!/bin/sh
# Démarrage du conteneur API (production).
#  - « apache » (par défaut) : prépare les clés de signature et le stockage des
#    photos (bin/preparer.php), puis lance Apache.
#  - toute autre commande (ex. le service « taches ») est lancée telle quelle.
set -e

if [ "${1:-apache}" = "apache" ]; then
  php /app/bin/preparer.php
  # Apache lit la clé privée avec l'utilisateur www-data
  chown -R www-data:www-data /keys
  chmod 700 /keys
  exec apache2-foreground
fi

exec "$@"
