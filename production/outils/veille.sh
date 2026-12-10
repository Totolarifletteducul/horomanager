#!/bin/bash
# =====================================================================
# Surveillance (toutes les 5 minutes) :
#   - l'API répond (et voit la base)          http://api/api/health
#   - PowerSync répond                         http://powersync:8080/probes/liveness
#   - le site répond en HTTPS depuis dehors    https://app.DOMAINE/api/health
#   - le disque est rempli à moins de 80 %
# Un email part après 2 échecs de suite (10 min : pas d'alerte pendant une
# simple mise à jour), puis un rappel toutes les 6 h, et un email « rétabli ».
# Limite connue : si le serveur entier s'arrête, ce script s'arrête aussi.
# Pour ça : HEARTBEAT_URL (service externe), à ajouter plus tard dans .env.
# =====================================================================
NOM_TACHE=veille
. /outils/commun.sh
set +e   # on vérifie tout, même si une vérification échoue

SEUIL_DISQUE="${ALERTE_DISQUE_POURCENT:-80}"
RAPPEL_SECONDES=$((6 * 3600))
tout_va_bien=1

# verifier <nom> <libellé> <commande…> : 0 = ok
verifier() {
  local nom="$1" libelle="$2"; shift 2
  local compteur="${ETAT}/veille-${nom}.echecs" alerte="${ETAT}/veille-${nom}.alerte"
  local detail
  if detail=$("$@" 2>&1); then
    if [ -f "$alerte" ]; then
      envoyer_email "HoroManager : ${libelle} — rétabli" \
        "Tout est revenu à la normale pour : ${libelle}." && rm -f "$alerte"
      journal "rétabli : ${libelle}"
    fi
    rm -f "$compteur"
    return 0
  fi
  tout_va_bien=0
  local n=$(( $(cat "$compteur" 2>/dev/null || echo 0) + 1 ))
  echo "$n" > "$compteur"
  journal "problème (${n}) : ${libelle} — ${detail}"
  if [ "$n" -ge 2 ]; then
    local maintenant derniere
    maintenant=$(date +%s)
    derniere=$(cat "$alerte" 2>/dev/null || echo 0)
    if [ $((maintenant - derniere)) -ge "$RAPPEL_SECONDES" ]; then
      envoyer_email "HoroManager : PROBLÈME — ${libelle}" \
"Problème détecté sur le serveur : ${libelle}
Détail : ${detail}

Premières choses à faire, connecté au serveur (ssh ubuntu@IP puis cd ~/horomanager) :
  docker compose ps
  docker compose logs --tail 50 api
  docker compose logs --tail 50 powersync

Un nouvel email partira quand ce sera rétabli (rappel toutes les 6 h sinon)." \
        && echo "$maintenant" > "$alerte"
    fi
  fi
  return 1
}

api_interne()  { curl -fsS --max-time 10 http://api/api/health | grep -q '"ok"'; }
powersync()    { curl -fsS --max-time 10 -o /dev/null http://powersync:8080/probes/liveness; }
site_https()   { curl -fsS --max-time 15 "https://app.${DOMAINE}/api/health" | grep -q '"ok"'; }
disque() {
  local pourcent
  pourcent=$(df -P /projet | awk 'NR==2 {gsub("%","",$5); print $5}')
  if [ "$pourcent" -ge "$SEUIL_DISQUE" ]; then
    echo "disque rempli à ${pourcent} % (seuil ${SEUIL_DISQUE} %)"
    return 1
  fi
}

verifier api        "l'API (connexion, écritures)"   api_interne
verifier powersync  "la synchronisation PowerSync"   powersync
verifier https      "le site en HTTPS (app.${DOMAINE})" site_https
verifier disque     "l'espace disque"                disque

# Service externe facultatif : il prévient si ce signal n'arrive plus
if [ "$tout_va_bien" = 1 ] && [ -n "${HEARTBEAT_URL:-}" ]; then
  curl -fsS --max-time 10 -o /dev/null "$HEARTBEAT_URL" || journal "signal externe non envoyé"
fi
exit 0
