#!/bin/sh
# Le programmateur (crond) ne transmet pas les variables du conteneur aux tâches :
# on les écrit dans un fichier lu par chaque script (voir commun.sh).
umask 077
export -p > /run/outils-env.sh
echo "Outils prêts : sauvegarde 02h30, surveillance toutes les 5 min, nettoyage dimanche 04h15, rapport lundi 08h00."
exec crond -f -d 8
