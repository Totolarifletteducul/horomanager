#!/bin/bash
# =====================================================================
# Crée un atelier et le compte de son propriétaire (production, sans démo).
# Les questions sont posées une par une ; le mot de passe ne s'affiche pas
# et n'est jamais écrit sur le disque (seule son empreinte argon2id est gardée).
# Utilisation, depuis le dossier du projet sur le serveur :
#   bash production/creer-atelier.sh
# Les autres membres (horlogers, comptoir) se créent ensuite depuis l'app.
# =====================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

docker compose ps --status running --services | grep -qx api \
  || { echo "L'API ne tourne pas : lance d'abord  bash production/deploy.sh"; exit 1; }

question() {  # question "Texte" "valeur par défaut" -> réponse
  local reponse
  read -r -p "$1${2:+ [$2]} : " reponse
  echo "${reponse:-$2}"
}

echo "--- L'atelier ---"
NOM=$(question "Nom de l'atelier" "")
[ -n "$NOM" ] || { echo "Le nom est obligatoire."; exit 1; }
PAYS=$(question "Pays (CH ou FR, ou autre code à 2 lettres)" "CH")
PAYS=$(echo "$PAYS" | tr '[:lower:]' '[:upper:]')
if [ "$PAYS" = "CH" ] || [ "$PAYS" = "LI" ]; then
  DEVISE_DEF=CHF; TVA_DEF=8.1; FUSEAU_DEF=Europe/Zurich
else
  DEVISE_DEF=EUR; TVA_DEF=20.0; FUSEAU_DEF=Europe/Paris
fi
DEVISE=$(question "Devise (CHF ou EUR)" "$DEVISE_DEF" | tr '[:lower:]' '[:upper:]')
TVA=$(question "Taux de TVA en %" "$TVA_DEF")
FUSEAU=$(question "Fuseau horaire" "$FUSEAU_DEF")
EMAIL_ATELIER=$(question "Email de l'atelier (reçoit les réponses des clients)" "")
TEL=$(question "Téléphone de l'atelier" "")
VILLE=$(question "Ville" "")

echo
echo "--- Le propriétaire (ton compte de connexion) ---"
PRENOM=$(question "Prénom" "")
NOMFAM=$(question "Nom" "")
EMAIL=$(question "Email de connexion" "")
[ -n "$EMAIL" ] || { echo "L'email est obligatoire."; exit 1; }
while true; do
  read -r -s -p "Mot de passe (12 caractères minimum, ne s'affiche pas) : " MDP; echo
  read -r -s -p "Encore une fois : " MDP2; echo
  if [ "$MDP" != "$MDP2" ]; then echo "Les deux mots de passe sont différents."; continue; fi
  if [ "${#MDP}" -lt 12 ]; then echo "Trop court (12 caractères minimum)."; continue; fi
  break
done

# Empreinte argon2id calculée par le PHP de l'API (le mot de passe passe par l'entrée standard)
HASH=$(printf '%s' "$MDP" | docker compose exec -T api php -r 'echo password_hash(stream_get_contents(STDIN), PASSWORD_ARGON2ID);')
unset MDP MDP2
case "$HASH" in '$argon2id$'*) ;; *) echo "Erreur lors du calcul de l'empreinte du mot de passe."; exit 1;; esac

docker compose exec -T postgres psql -X -q -At -v ON_ERROR_STOP=1 -U postgres -d horomanager \
  -v nom="$NOM" -v pays="$PAYS" -v devise="$DEVISE" -v tva="$TVA" -v fuseau="$FUSEAU" \
  -v email_atelier="$EMAIL_ATELIER" -v tel="$TEL" -v ville="$VILLE" \
  -v prenom="$PRENOM" -v nomfam="$NOMFAM" -v email="$EMAIL" -v hash="$HASH" <<'SQL'
BEGIN;
WITH a AS (
  INSERT INTO ateliers (nom, pays, devise, taux_tva, fuseau_horaire, email, telephone, ville)
  VALUES (:'nom', :'pays', :'devise', :'tva'::numeric, :'fuseau',
          NULLIF(:'email_atelier', ''), NULLIF(:'tel', ''), NULLIF(:'ville', ''))
  RETURNING id
), u AS (
  INSERT INTO utilisateurs (email, mot_de_passe_hash, prenom, nom)
  VALUES (lower(:'email'), :'hash', NULLIF(:'prenom', ''), NULLIF(:'nomfam', ''))
  RETURNING id
)
INSERT INTO membres (atelier_id, utilisateur_id, role, nom_affiche)
SELECT a.id, u.id, 'proprietaire', COALESCE(NULLIF(:'prenom', ''), :'email') FROM a, u;
COMMIT;
SELECT 'Atelier créé : ' || nom || ' (' || devise || ')' FROM ateliers WHERE nom = :'nom' ORDER BY created_at DESC LIMIT 1;
SQL

echo
echo "Terminé. Connecte-toi sur l'app avec ${EMAIL}."
echo "Complète ensuite l'adresse, l'IBAN et les mentions légales dans Paramètres."
