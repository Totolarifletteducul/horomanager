#!/bin/bash
# Fonctions communes aux scripts du conteneur « outils ».
# À inclure au début de chaque script : . /outils/commun.sh
set -euo pipefail

if [ -f /run/outils-env.sh ]; then
  # shellcheck disable=SC1091
  . /run/outils-env.sh
fi

NOM_TACHE="${NOM_TACHE:-outils}"
ETAT="${ETAT:-/etat}"
mkdir -p "$ETAT"

# Accès au stockage Infomaniak pour rclone (aucun fichier de configuration)
export RCLONE_CONFIG=/dev/null
export RCLONE_CONFIG_STOCKAGE_TYPE=s3
export RCLONE_CONFIG_STOCKAGE_PROVIDER=Ceph
export RCLONE_CONFIG_STOCKAGE_ENDPOINT="${S3_ENDPOINT:-}"
export RCLONE_CONFIG_STOCKAGE_REGION="${S3_REGION:-}"
export RCLONE_CONFIG_STOCKAGE_ACCESS_KEY_ID="${S3_ACCESS_KEY:-}"
export RCLONE_CONFIG_STOCKAGE_SECRET_ACCESS_KEY="${S3_SECRET_KEY:-}"
export RCLONE_CONFIG_STOCKAGE_FORCE_PATH_STYLE=true
# Les buckets existent déjà (créés une fois, voir assurer_bucket) : pas de vérification à chaque envoi
export RCLONE_CONFIG_STOCKAGE_NO_CHECK_BUCKET=true

# assurer_bucket <nom> : crée le bucket s'il n'existe pas encore
# (certains stockages exigent la région dans la demande de création)
assurer_bucket() {
  local bucket="stockage:$1"
  rclone lsf --max-depth 1 "$bucket" > /dev/null 2>&1 && return 0
  rclone mkdir "$bucket" 2> /dev/null && return 0
  rclone mkdir --s3-location-constraint "${S3_REGION:-}" "$bucket"
}

journal() {
  echo "$(date '+%Y-%m-%d %H:%M:%S') [${NOM_TACHE}] $*"
}

# Sujet d'email avec accents (encodage MIME)
sujet_mime() {
  printf '=?UTF-8?B?%s?=' "$(printf '%s' "$1" | base64 | tr -d '\n')"
}

# envoyer_email "Sujet" "Texte"  -> vers ALERTE_EMAIL, par le SMTP Infomaniak
envoyer_email() {
  local sujet="$1" texte="$2" url
  if [ -z "${ALERTE_EMAIL:-}" ] || [ -z "${MAIL_ADRESSE:-}" ] || [ -z "${SMTP_PASSWORD:-}" ]; then
    journal "email non envoyé (ALERTE_EMAIL, MAIL_ADRESSE ou SMTP_PASSWORD vide) : ${sujet}"
    return 1
  fi
  if [ "${SMTP_PORT:-465}" = "465" ]; then
    url="smtps://${SMTP_HOST:-mail.infomaniak.com}:465"
  else
    url="smtp://${SMTP_HOST:-mail.infomaniak.com}:${SMTP_PORT}"
  fi
  {
    printf 'From: HoroManager serveur <%s>\r\n' "$MAIL_ADRESSE"
    printf 'To: <%s>\r\n' "$ALERTE_EMAIL"
    printf 'Subject: %s\r\n' "$(sujet_mime "$sujet")"
    printf 'Date: %s\r\n' "$(date -R)"
    printf 'Message-ID: <%s.%s@%s>\r\n' "$(date +%s)" "$$" "${DOMAINE:-horomanager}"
    printf 'MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n'
    printf '%s\r\n\r\n-- \r\nServeur HoroManager (%s)\r\n' "$texte" "${DOMAINE:-}"
  } | curl --silent --show-error --max-time 30 --ssl-reqd --crlf \
        --url "$url" \
        --user "${MAIL_ADRESSE}:${SMTP_PASSWORD}" \
        --mail-from "$MAIL_ADRESSE" \
        --mail-rcpt "$ALERTE_EMAIL" \
        --upload-file -
}

# Taille lisible (octets -> Ko / Mo / Go)
taille_lisible() {
  numfmt --to=iec --suffix=o "$1" 2>/dev/null || echo "$1 o"
}
