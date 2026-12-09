#!/bin/bash
# =====================================================================
# Applique, dans l'ordre, les migrations pas encore appliquées.
# Chaque migration passe dans une transaction : tout ou rien.
# Utilisation (depuis le dossier du projet) :
#   docker compose exec postgres bash /db/migrer.sh
# =====================================================================
set -euo pipefail

PSQL=(psql -v ON_ERROR_STOP=1 -X -q
      --username "${POSTGRES_USER:-postgres}"
      --dbname   "${POSTGRES_DB:-horomanager}")

"${PSQL[@]}" -c "CREATE TABLE IF NOT EXISTS migrations_appliquees (
                   nom text PRIMARY KEY,
                   appliquee_le timestamptz NOT NULL DEFAULT now())"

for fichier in /db/migrations/*.sql; do
  nom=$(basename "$fichier")
  deja=$("${PSQL[@]}" -tAc "SELECT 1 FROM migrations_appliquees WHERE nom = '${nom}'")
  if [ "$deja" != "1" ]; then
    echo "-> migration ${nom}"
    {
      echo "BEGIN;"
      cat "$fichier"
      echo ""
      echo "INSERT INTO migrations_appliquees (nom) VALUES ('${nom}');"
      echo "COMMIT;"
    } | "${PSQL[@]}"
  fi
done

echo "Migrations a jour."
