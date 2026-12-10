#!/bin/bash
# =====================================================================
# Revient à la version précédente du code (celle d'avant le dernier deploy.sh),
# ou à une version précise :  bash production/retour-arriere.sh 3f2a1c9
#
# La BASE n'est pas remise en arrière : les migrations ne font qu'ajouter
# (colonnes, tables), l'ancienne version fonctionne donc avec la base à jour.
# Si une migration a abîmé des données : restaurer la sauvegarde faite par
# deploy.sh juste avant (docs/sauvegarde-restauration.txt).
# La prochaine mise à jour (deploy.sh) revient automatiquement à la dernière version.
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

CIBLE="${1:-$(cat .version-precedente 2>/dev/null || true)}"
[ -n "$CIBLE" ] || { echo "Aucune version précédente notée. Indique-la : bash production/retour-arriere.sh <version>"; echo "Versions récentes :"; git log -8 --format='  %h  %ad  %s' --date=format:'%d.%m.%Y'; exit 1; }
DOMAINE=$(grep '^DOMAINE=' .env | cut -d= -f2-)

echo "Version actuelle : $(git log -1 --format='%h  %s')"
git fetch --quiet origin || true
git checkout --quiet "$CIBLE"
echo "Retour à         : $(git log -1 --format='%h  %s')"

docker compose build
docker compose up -d --remove-orphans
docker compose restart powersync

echo -n "Vérification "
for _ in $(seq 1 40); do
  if curl -fsS --max-time 5 "https://app.${DOMAINE}/api/health" 2>/dev/null | grep -q '"ok"'; then
    echo " OK — ancienne version en ligne."
    exit 0
  fi
  echo -n "."; sleep 3
done
echo; echo "Le site ne répond pas : docker compose logs --tail 50 web api"; exit 1
