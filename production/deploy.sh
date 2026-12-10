#!/bin/bash
# =====================================================================
# Met en ligne la dernière version poussée sur GitHub.
#   1. note la version actuelle (pour un retour arrière)
#   2. récupère le code (git pull)
#   3. construit les images (API, app web, outils)
#   4. sauvegarde la base AVANT de la modifier
#   5. applique les nouvelles migrations (db/migrer.sh)
#   6. redémarre les services et vérifie que le site répond
# Utilisation, depuis le dossier du projet sur le serveur :
#   bash production/deploy.sh            (mise à jour normale)
#   bash production/deploy.sh --premier  (toute première installation)
# Retour à la version précédente : bash production/retour-arriere.sh
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

PREMIER=0
[ "${1:-}" = "--premier" ] && PREMIER=1

etape() { echo; echo "=== $* ==="; }
arret() { echo; echo "ARRÊT : $*"; exit 1; }

[ -f .env ] || arret "fichier .env absent (voir docs/serveur-installation.txt)"
grep -q '=__A_REMPLIR__$\|=__ALEATOIRE__$' .env && arret "le fichier .env contient encore des valeurs __A_REMPLIR__ (nano .env)"
grep -q '^COMPOSE_FILE=docker-compose.prod.yml' .env || arret "COMPOSE_FILE=docker-compose.prod.yml manque dans .env"
DOMAINE=$(grep '^DOMAINE=' .env | cut -d= -f2-)

etape "1/6 Version actuelle"
AVANT=$(git rev-parse HEAD)
git log -1 --format='%h  %ad  %s' --date=format:'%d.%m.%Y %H:%M'

etape "2/6 Récupération du code"
BRANCHE=$(git rev-parse --abbrev-ref origin/HEAD 2>/dev/null | sed 's#^origin/##')
[ -n "$BRANCHE" ] && [ "$BRANCHE" != "HEAD" ] || BRANCHE=main
git fetch --quiet origin
git checkout --quiet "$BRANCHE"
git pull --quiet --ff-only origin "$BRANCHE"
APRES=$(git rev-parse HEAD)
git log -1 --format='%h  %ad  %s' --date=format:'%d.%m.%Y %H:%M'
if [ "$AVANT" = "$APRES" ] && [ "$PREMIER" = 0 ]; then
  echo "(aucune nouvelle version sur GitHub : on reconstruit et redémarre quand même)"
fi
if [ "$AVANT" != "$APRES" ]; then
  echo "$AVANT" > .version-precedente
fi

etape "3/6 Construction des images (quelques minutes la première fois)"
docker compose build --pull

etape "4/6 Base de données et sauvegarde de sécurité"
docker compose up -d --wait postgres
if [ "$PREMIER" = 0 ]; then
  docker compose up -d outils
  docker compose exec -T outils /outils/sauvegarde.sh \
    || arret "la sauvegarde avant mise à jour a échoué : rien n'a été modifié dans la base"
else
  echo "(première installation : pas encore de sauvegarde à faire)"
fi

etape "5/6 Migrations de la base"
docker compose exec -T postgres bash /db/migrer.sh

etape "6/6 Redémarrage des services"
docker compose up -d --remove-orphans
# PowerSync relit ses règles de synchronisation (powersync/sync-rules.yaml)
docker compose restart powersync

echo -n "Vérification du site https://app.${DOMAINE} "
for _ in $(seq 1 40); do
  if curl -fsS --max-time 5 "https://app.${DOMAINE}/api/health" 2>/dev/null | grep -q '"ok"'; then
    echo " OK"
    docker image prune -f > /dev/null
    echo
    echo "Version $(git rev-parse --short HEAD) en ligne."
    [ -f .version-precedente ] && echo "Retour arrière possible vers $(cut -c1-7 .version-precedente) : bash production/retour-arriere.sh"
    exit 0
  fi
  echo -n "."
  sleep 3
done
echo
echo "Le site ne répond pas encore. Regarde :  docker compose ps   puis   docker compose logs --tail 50 web api"
echo "(la toute première fois, l'obtention des certificats HTTPS peut prendre une minute de plus)"
exit 1
