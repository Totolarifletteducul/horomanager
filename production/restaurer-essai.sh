#!/bin/bash
# =====================================================================
# ESSAI DE RESTAURATION, sans toucher à la vraie base.
#   1. fait une sauvegarde fraîche (sauf si un fichier précis est indiqué)
#   2. la télécharge, la déchiffre avec TA clé privée, la restaure dans une
#      base vide jetable (conteneur « horo-essai-restauration »)
#   3. compare, table par table, le nombre de lignes avec la vraie base
#   4. supprime la base jetable ET la clé privée copiée sur le serveur
# Utilisation (la clé a été copiée avec scp, voir docs/sauvegarde-restauration.txt) :
#   bash production/restaurer-essai.sh ~/cle-sauvegarde.txt
#   bash production/restaurer-essai.sh ~/cle-sauvegarde.txt horomanager_2026-12-24_023000.dump.age
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

CLE="${1:-}"
FICHIER="${2:-}"
ESSAI=horo-essai-restauration
[ -n "$CLE" ] && [ -f "$CLE" ] || { echo "Indique le fichier de la clé privée : bash production/restaurer-essai.sh ~/cle-sauvegarde.txt"; exit 1; }
CLE=$(realpath "$CLE")

nettoyer() {
  docker rm -f "$ESSAI" > /dev/null 2>&1 || true
  shred -u "$CLE" 2>/dev/null || rm -f "$CLE"
  echo "Base jetable supprimée. Clé privée effacée du serveur (garde ta copie sur le PC et la clé USB)."
}
trap nettoyer EXIT

if [ -z "$FICHIER" ]; then
  echo "=== 1/4 Sauvegarde fraîche ==="
  docker compose exec -T outils /outils/sauvegarde.sh
  FICHIER=$(docker compose exec -T outils bash -c '. /outils/commun.sh; rclone lsf "stockage:${SAUVEGARDE_BUCKET}" --include "horomanager_*.dump.age"' | sort | tail -1 | tr -d '\r')
fi
echo "Fichier essayé : ${FICHIER}"

echo "=== 2/4 Base vide jetable ==="
docker rm -f "$ESSAI" > /dev/null 2>&1 || true
docker run -d --name "$ESSAI" --network none -e POSTGRES_PASSWORD=essai-jetable postgres:16 > /dev/null
for _ in $(seq 1 60); do
  if docker logs "$ESSAI" 2>&1 | grep -q 'init process complete' \
     && docker exec "$ESSAI" pg_isready -U postgres -q 2>/dev/null; then break; fi
  sleep 1
done
docker exec "$ESSAI" psql -X -q -U postgres -v ON_ERROR_STOP=1 -c \
  "CREATE ROLE horo_api NOLOGIN; CREATE ROLE powersync_role NOLOGIN REPLICATION BYPASSRLS; CREATE ROLE portail_role NOLOGIN;"

echo "=== 3/4 Téléchargement, déchiffrement, restauration ==="
docker compose run --rm -T --no-deps -v "${CLE}:/cle.txt:ro" outils bash -c \
  '. /outils/commun.sh; rclone cat "stockage:${SAUVEGARDE_BUCKET}/'"${FICHIER}"'" | age --decrypt --identity /cle.txt' \
  | docker exec -i "$ESSAI" pg_restore -U postgres --create --dbname postgres --exit-on-error --no-password
echo "Restauration terminée sans erreur."

echo "=== 4/4 Comparaison avec la vraie base ==="
COMPTER="SELECT table_name || '|' || (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]::text
         FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
         UNION ALL SELECT '(règles de sécurité RLS)|' || count(*) FROM pg_policies
         UNION ALL SELECT '(déclencheurs)|' || count(*) FROM pg_trigger WHERE NOT tgisinternal
         ORDER BY 1"
docker compose exec -T postgres psql -X -At -U postgres -d horomanager -c "$COMPTER" | LC_ALL=C sort > /tmp/horo-vraie.txt
docker exec "$ESSAI" psql -X -At -U postgres -d horomanager -c "$COMPTER" | LC_ALL=C sort > /tmp/horo-essai.txt
DIFFERENCES=0
printf '%-32s %10s %10s\n' "table" "vraie" "restaurée"
LC_ALL=C join -t '|' -a1 -a2 -e 'absente' -o 0,1.2,2.2 /tmp/horo-vraie.txt /tmp/horo-essai.txt | while IFS='|' read -r t v e; do
  marque=""; [ "$v" != "$e" ] && marque="  <-- différent"
  printf '%-32s %10s %10s%s\n' "$t" "$v" "$e" "$marque"
done
if ! diff -q /tmp/horo-vraie.txt /tmp/horo-essai.txt > /dev/null; then DIFFERENCES=1; fi
rm -f /tmp/horo-vraie.txt /tmp/horo-essai.txt

echo
if [ "$DIFFERENCES" = 0 ]; then
  echo "RÉSULTAT : ESSAI RÉUSSI. La sauvegarde contient exactement les mêmes données que la base."
else
  echo "RÉSULTAT : différences ci-dessus. Normal seulement si quelqu'un a travaillé dans l'app"
  echo "pendant l'essai (ou si tu as choisi une ancienne sauvegarde)."
fi
