#!/bin/bash
# Rapport hebdomadaire (lundi 08h00) : prouve que les emails d'alerte arrivent
# bien, et résume sauvegardes, disque et photos.
NOM_TACHE=rapport
. /outils/commun.sh
set +e

STATUT="aucune sauvegarde enregistrée"
if [ -f "${ETAT}/sauvegarde.statut" ]; then
  read -r ETAT_S DATE_S HEURE_S RESTE < "${ETAT}/sauvegarde.statut"
  if [ "$ETAT_S" = "ok" ]; then
    TAILLE_S=$(echo "$RESTE" | awk '{print $2}')
    STATUT="réussie le $(date -d "$DATE_S" '+%d.%m.%Y' 2>/dev/null || echo "$DATE_S") à ${HEURE_S} ($(taille_lisible "${TAILLE_S:-0}"))"
  else
    STATUT="ÉCHOUÉE le ${DATE_S} à ${HEURE_S} : ${RESTE}"
  fi
fi
DISQUE=$(df -hP /projet | awk 'NR==2 {print $5 " utilisés (" $3 " sur " $2 ")"}')
NB_SAUV=$(rclone lsf "stockage:${SAUVEGARDE_BUCKET}" --include "horomanager_*.dump.age" 2>/dev/null | wc -l)
PHOTOS=$(rclone size --json "stockage:${S3_BUCKET_PHOTOS}" 2>/dev/null \
  | sed -E 's/.*"count":([0-9]+).*"bytes":([0-9]+).*/\1 \2/')
NB_PHOTOS=${PHOTOS%% *}
OCTETS_PHOTOS=${PHOTOS##* }
EN_ALERTE=$(ls "${ETAT}"/veille-*.alerte 2>/dev/null | sed -E 's#.*/veille-(.*)\.alerte#\1#' | tr '\n' ' ')

envoyer_email "HoroManager : rapport de la semaine" \
"Bonjour,

Voici l'état du serveur HoroManager ($(date '+%d.%m.%Y')).

Dernière sauvegarde : ${STATUT}
Sauvegardes gardées : ${NB_SAUV}
Disque              : ${DISQUE}
Photos stockées     : ${NB_PHOTOS:-?} ($(taille_lisible "${OCTETS_PHOTOS:-0}"))
Alertes en cours    : ${EN_ALERTE:-aucune}

Si cet email n'arrive plus un lundi, les alertes ne fonctionnent plus non plus :
vérifie le serveur."
