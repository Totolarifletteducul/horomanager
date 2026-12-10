#!/bin/bash
# Envoie un email de test à ALERTE_EMAIL (vérifie le SMTP et l'adresse d'alerte).
#   docker compose exec outils /outils/test-email.sh
NOM_TACHE=test-email
. /outils/commun.sh
envoyer_email "HoroManager : email de test" \
  "Si tu lis ceci, les alertes du serveur arrivent bien dans ta boîte." \
  && journal "email de test envoyé à ${ALERTE_EMAIL}"
