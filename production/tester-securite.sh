#!/bin/bash
# =====================================================================
# Refait en production les 12 tests de sécurité de la base
# (db/tests/test_securite.sql), SANS toucher à la vraie base :
#   1. copie la STRUCTURE de la base de production (tables, règles RLS,
#      déclencheurs, fonctions) dans une base jetable — aucune donnée client ;
#   2. y charge les ateliers de démonstration (Genève / Annecy) ;
#   3. lance les 12 tests, puis supprime la base jetable.
# Utilisation, depuis le dossier du projet sur le serveur :
#   bash production/tester-securite.sh
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

ESSAI=horo-essai-securite
trap 'docker rm -f "$ESSAI" > /dev/null 2>&1 || true' EXIT

echo "=== Base jetable ==="
docker rm -f "$ESSAI" > /dev/null 2>&1 || true
docker run -d --name "$ESSAI" --network none -e POSTGRES_PASSWORD=essai-jetable postgres:16 > /dev/null
for _ in $(seq 1 60); do
  if docker logs "$ESSAI" 2>&1 | grep -q 'init process complete' \
     && docker exec "$ESSAI" pg_isready -U postgres -q 2>/dev/null; then break; fi
  sleep 1
done
docker exec "$ESSAI" psql -X -q -U postgres -v ON_ERROR_STOP=1 -c \
  "CREATE ROLE horo_api NOLOGIN; CREATE ROLE powersync_role NOLOGIN REPLICATION BYPASSRLS; CREATE ROLE portail_role NOLOGIN;"

echo "=== Copie de la structure de production (sans données) ==="
docker compose exec -T postgres pg_dump -U postgres --schema-only --format=custom horomanager \
  | docker exec -i "$ESSAI" pg_restore -U postgres --create --dbname postgres --exit-on-error

echo "=== Ateliers de démonstration (dans la base jetable seulement) ==="
docker exec -i "$ESSAI" psql -X -q -U postgres -d horomanager -v ON_ERROR_STOP=1 < db/seed/0001_demo.sql > /dev/null

echo "=== Les 12 tests ==="
docker exec -i "$ESSAI" psql -X -U postgres -d horomanager -v ON_ERROR_STOP=1 < db/tests/test_securite.sql 2>&1 \
  | grep -E "OK|ÉCHEC|ERROR" | sed 's/^psql:[^ ]* //'
echo "Base jetable supprimée. La base de production n'a pas été touchée."
