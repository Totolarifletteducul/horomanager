#!/bin/bash
# =====================================================================
# Sauvegarde de la base, chiffrée, vers le bucket de sauvegardes.
#  - pg_dump (format « custom », compressé) -> age (clé PUBLIQUE) -> rclone
#  - le fichier n'existe jamais en clair, ni sur le disque ni dans le stockage
#  - garde SAUVEGARDE_JOURS jours (30 par défaut), supprime les plus anciennes
#    seulement après une sauvegarde réussie
# Lancée chaque nuit à 02h30 ; à la main :
#   docker compose exec outils /outils/sauvegarde.sh
# Seule la clé PRIVÉE (gardée par Benjamin, hors du serveur) peut relire.
# =====================================================================
NOM_TACHE=sauvegarde
. /outils/commun.sh

JOURS="${SAUVEGARDE_JOURS:-30}"
DESTINATION="stockage:${SAUVEGARDE_BUCKET}"
FICHIER="horomanager_$(date +%Y-%m-%d_%H%M%S).dump.age"

echec() {
  local message="$1"
  journal "ÉCHEC : ${message}"
  echo "echec $(date '+%Y-%m-%d %H:%M') ${message}" > "${ETAT}/sauvegarde.statut"
  envoyer_email "HoroManager : sauvegarde ÉCHOUÉE" \
"La sauvegarde de cette nuit n'a pas pu se faire.

Raison : ${message}

Pour voir le détail, sur le serveur :
  docker compose logs --tail 50 outils

Pour relancer à la main :
  docker compose exec outils /outils/sauvegarde.sh" || true
  exit 1
}
trap 'echec "erreur inattendue à la ligne ${LINENO}"' ERR

case "${SAUVEGARDE_CLE_PUBLIQUE:-}" in
  age1*) ;;
  *) echec "SAUVEGARDE_CLE_PUBLIQUE absente ou invalide dans .env (elle commence par age1)" ;;
esac

journal "début -> ${SAUVEGARDE_BUCKET}/${FICHIER}"
assurer_bucket "$SAUVEGARDE_BUCKET" || echec "bucket ${SAUVEGARDE_BUCKET} inaccessible (clés S3 ?)"

pg_dump --format=custom --compress=6 --no-password \
  | age --encrypt --recipient "$SAUVEGARDE_CLE_PUBLIQUE" \
  | rclone rcat --s3-no-head "${DESTINATION}/${FICHIER}" \
  || echec "pg_dump, chiffrement ou envoi interrompu"

# Contrôle : le fichier est bien là et n'est pas vide
TAILLE=$(rclone lsf --format s "${DESTINATION}/${FICHIER}" 2>/dev/null | head -1 || true)
if [ -z "$TAILLE" ] || [ "$TAILLE" -lt 1024 ]; then
  echec "fichier envoyé absent ou trop petit (${TAILLE:-0} octets)"
fi

# Rétention : on ne supprime les anciennes qu'après une sauvegarde réussie
rclone delete "$DESTINATION" --min-age "${JOURS}d" --include "horomanager_*.dump.age" \
  || journal "attention : suppression des anciennes sauvegardes impossible"
NOMBRE=$(rclone lsf "$DESTINATION" --include "horomanager_*.dump.age" | wc -l)

trap - ERR
echo "ok $(date '+%Y-%m-%d %H:%M') ${FICHIER} ${TAILLE} ${NOMBRE}" > "${ETAT}/sauvegarde.statut"
journal "terminée : ${FICHIER} ($(taille_lisible "$TAILLE")), ${NOMBRE} sauvegarde(s) gardée(s)"
