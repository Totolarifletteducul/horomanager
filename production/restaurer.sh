#!/bin/bash
# =====================================================================
# RESTAURATION RÉELLE : remplace la base de production par une sauvegarde.
# À n'utiliser qu'en cas de vrai problème (données perdues ou abîmées).
#   1. sauvegarde de sécurité de l'état actuel (si la base répond)
#   2. restaure la sauvegarde choisie dans une base à part et la vérifie
#   3. arrête l'app, remplace l'ancienne base par la restaurée
#   4. remet PowerSync à zéro (il recopie tout depuis la base) et redémarre
# Les postes se resynchronisent seuls ; les modifications faites après la
# sauvegarde sont perdues (sauf celles encore en attente sur un poste hors-ligne).
# Utilisation :
#   bash production/restaurer.sh ~/cle-sauvegarde.txt                 (la plus récente)
#   bash production/restaurer.sh ~/cle-sauvegarde.txt <nom-du-fichier>
# Liste des sauvegardes :
#   docker compose exec outils bash -c '. /outils/commun.sh; rclone lsl stockage:$SAUVEGARDE_BUCKET'
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

CLE="${1:-}"
FICHIER="${2:-}"
[ -n "$CLE" ] && [ -f "$CLE" ] || { echo "Indique le fichier de la clé privée : bash production/restaurer.sh ~/cle-sauvegarde.txt [fichier]"; exit 1; }
CLE=$(realpath "$CLE")
trap 'shred -u "$CLE" 2>/dev/null || rm -f "$CLE"; echo "Clé privée effacée du serveur."' EXIT
DOMAINE=$(grep '^DOMAINE=' .env | cut -d= -f2-)
PSQL=(docker compose exec -T postgres psql -X -q -v ON_ERROR_STOP=1 -U postgres)

if [ -z "$FICHIER" ]; then
  FICHIER=$(docker compose run --rm -T --no-deps outils bash -c '. /outils/commun.sh; rclone lsf "stockage:${SAUVEGARDE_BUCKET}" --include "horomanager_*.dump.age"' | sort | tail -1 | tr -d '\r')
fi
[ -n "$FICHIER" ] || { echo "Aucune sauvegarde trouvée."; exit 1; }

echo "La base de production va être REMPLACÉE par : ${FICHIER}"
echo "Tout ce qui a été fait dans l'app après cette sauvegarde sera perdu."
read -r -p "Pour confirmer, tape RESTAURER : " CONFIRMATION
[ "$CONFIRMATION" = "RESTAURER" ] || { echo "Annulé, rien n'a été modifié."; exit 1; }

echo "=== 1/4 Sauvegarde de sécurité de l'état actuel ==="
if ! docker compose exec -T outils /outils/sauvegarde.sh; then
  read -r -p "La sauvegarde de sécurité a échoué. Continuer quand même ? (oui/non) : " SUITE
  [ "$SUITE" = "oui" ] || { echo "Annulé."; exit 1; }
fi

echo "=== 2/4 Restauration dans une base à part ==="
"${PSQL[@]}" -d postgres -c "DROP DATABASE IF EXISTS horomanager_restauration;" -c "CREATE DATABASE horomanager_restauration;"
docker compose run --rm -T --no-deps -v "${CLE}:/cle.txt:ro" outils bash -c \
  '. /outils/commun.sh; rclone cat "stockage:${SAUVEGARDE_BUCKET}/'"${FICHIER}"'" | age --decrypt --identity /cle.txt' \
  | docker compose exec -T postgres pg_restore -U postgres --dbname horomanager_restauration --exit-on-error --no-password
"${PSQL[@]}" -d horomanager_restauration -At -c "SELECT 'Contrôle : ' || count(*) || ' atelier(s), ' || (SELECT count(*) FROM reparations) || ' réparation(s)' FROM ateliers;"

echo "=== 3/4 Remplacement de la base ==="
docker compose stop web taches api powersync
"${PSQL[@]}" -d postgres \
  -c "SELECT pg_drop_replication_slot(slot_name) FROM pg_replication_slots WHERE database = 'horomanager';" \
  -c "DROP DATABASE horomanager WITH (FORCE);" \
  -c "ALTER DATABASE horomanager_restauration RENAME TO horomanager;"

echo "=== 4/4 PowerSync remis à zéro et redémarrage ==="
docker compose stop powersync-storage
docker compose rm -f powersync-storage
docker volume rm horomanager_pgstorage
docker compose up -d --remove-orphans

echo -n "Vérification "
for _ in $(seq 1 60); do
  if curl -fsS --max-time 5 "https://app.${DOMAINE}/api/health" 2>/dev/null | grep -q '"ok"'; then
    echo " OK — base restaurée, app en ligne. PowerSync recopie les données (quelques minutes)."
    exit 0
  fi
  echo -n "."; sleep 3
done
echo; echo "L'app ne répond pas encore : docker compose ps   puis   docker compose logs --tail 50 api powersync"; exit 1
