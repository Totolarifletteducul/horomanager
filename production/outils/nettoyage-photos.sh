#!/bin/bash
# =====================================================================
# Nettoyage des photos orphelines (chaque dimanche à 04h15).
# Quand une photo est retirée dans l'app, sa ligne disparaît de la base mais
# le fichier reste dans le stockage. Ce script supprime les fichiers :
#   - qu'aucune ligne de la base ne référence (photos.cle_s3, ateliers.logo_cle_s3)
#   - ET envoyés il y a plus de 30 jours (une photo prise hors-ligne peut
#     arriver dans le stockage avant que sa ligne arrive dans la base).
# Sécurités : arrêt sans rien supprimer si la base ne répond pas, si elle ne
# référence aucune photo, ou si plus de la moitié des fichiers seraient supprimés.
# Essai à blanc (liste sans supprimer) :
#   docker compose exec outils /outils/nettoyage-photos.sh --essai
# =====================================================================
NOM_TACHE=nettoyage-photos
. /outils/commun.sh

ESSAI=0
[ "${1:-}" = "--essai" ] && ESSAI=1
AGE_MIN="${NETTOYAGE_AGE_JOURS:-30}"
BUCKET="stockage:${S3_BUCKET_PHOTOS}"
TRAVAIL=$(mktemp -d)
trap 'rm -rf "$TRAVAIL"' EXIT

alerte() {
  journal "ARRÊT : $1"
  envoyer_email "HoroManager : nettoyage des photos arrêté" \
    "Le nettoyage des photos orphelines s'est arrêté sans rien supprimer.

Raison : $1" || true
  exit 1
}

# 1. Clés référencées par la base (superutilisateur : toutes les lignes, sans RLS)
psql -X -At -v ON_ERROR_STOP=1 -c \
  "SELECT cle_s3 FROM photos UNION SELECT logo_cle_s3 FROM ateliers WHERE logo_cle_s3 IS NOT NULL" \
  | sort -u > "${TRAVAIL}/references.txt" || alerte "base de données injoignable"

# 2. Fichiers du stockage (tous, puis ceux de plus de AGE_MIN jours)
rclone lsf -R --files-only "$BUCKET" | sort -u > "${TRAVAIL}/tous.txt" || alerte "stockage injoignable"
rclone lsf -R --files-only --min-age "${AGE_MIN}d" "$BUCKET" | sort -u > "${TRAVAIL}/anciens.txt" \
  || alerte "stockage injoignable"

NB_REFS=$(wc -l < "${TRAVAIL}/references.txt")
NB_TOUS=$(wc -l < "${TRAVAIL}/tous.txt")
comm -23 "${TRAVAIL}/anciens.txt" "${TRAVAIL}/references.txt" > "${TRAVAIL}/orphelins.txt"
NB_ORPHELINS=$(wc -l < "${TRAVAIL}/orphelins.txt")

journal "${NB_TOUS} fichier(s), ${NB_REFS} référencé(s), ${NB_ORPHELINS} orphelin(s) de plus de ${AGE_MIN} jours"

if [ "$NB_ORPHELINS" -eq 0 ]; then
  exit 0
fi
if [ "$NB_REFS" -eq 0 ]; then
  alerte "la base ne référence aucune photo alors que le stockage contient ${NB_TOUS} fichier(s)"
fi
if [ $((NB_ORPHELINS * 2)) -gt "$NB_TOUS" ]; then
  alerte "${NB_ORPHELINS} fichiers sur ${NB_TOUS} seraient supprimés (plus de la moitié) : à vérifier"
fi

if [ "$ESSAI" = 1 ]; then
  journal "essai à blanc : rien n'est supprimé. Fichiers concernés :"
  cat "${TRAVAIL}/orphelins.txt"
  exit 0
fi

rclone delete --files-from "${TRAVAIL}/orphelins.txt" "$BUCKET" || alerte "suppression interrompue"
journal "${NB_ORPHELINS} fichier(s) orphelin(s) supprimé(s)"
