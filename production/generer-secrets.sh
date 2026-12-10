#!/bin/bash
# =====================================================================
# Crée le fichier .env du serveur à partir de .env.production.example :
# chaque __ALEATOIRE__ devient un mot de passe de 48 caractères tiré au hasard.
# Ne fait rien si .env existe déjà (aucun mot de passe n'est jamais écrasé).
# Utilisation, depuis le dossier du projet sur le serveur :
#   bash production/generer-secrets.sh
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f .env ]; then
  echo "Le fichier .env existe déjà : rien n'est modifié."
  exit 0
fi

umask 077
cp .env.production.example .env
while grep -q '=__ALEATOIRE__$' .env; do
  secret=$(openssl rand -hex 24)
  sed -i "0,/=__ALEATOIRE__\$/s//=${secret}/" .env
done
chmod 600 .env

echo "Fichier .env créé (lisible par toi seul). Mots de passe de la base tirés au hasard."
echo "À remplir maintenant avec : nano .env"
grep -n '=__A_REMPLIR__$' .env | sed 's/=.*//; s/^/  ligne /'
