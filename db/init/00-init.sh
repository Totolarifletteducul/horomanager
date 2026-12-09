#!/bin/bash
# =====================================================================
# Exécuté UNE SEULE FOIS par PostgreSQL, à la création de son volume.
# Pour repartir de zéro en développement : docker compose down -v
# =====================================================================
set -eo pipefail

echo "=== Initialisation de la base HoroManager ==="

bash /db/migrer.sh

# Mots de passe des rôles techniques (lus dans le fichier .env)
psql -v ON_ERROR_STOP=1 -X -q \
     --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
     -v api_pw="$API_DB_PASSWORD" \
     -v ps_pw="$POWERSYNC_DB_PASSWORD" \
     -v portail_pw="$PORTAIL_DB_PASSWORD" <<'EOSQL'
ALTER ROLE horo_api       LOGIN PASSWORD :'api_pw';
ALTER ROLE powersync_role LOGIN PASSWORD :'ps_pw';
ALTER ROLE portail_role   LOGIN PASSWORD :'portail_pw';
EOSQL

if [ "${CHARGER_DEMO:-0}" = "1" ]; then
  for fichier in /db/seed/*.sql; do
    echo "-> donnees de demo $(basename "$fichier")"
    psql -v ON_ERROR_STOP=1 -X -q --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f "$fichier"
  done
fi

echo "=== Base prete ==="
