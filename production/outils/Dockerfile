# =====================================================================
# Conteneur « outils » (production) : sauvegardes, surveillance, nettoyage.
# Base postgres:16-alpine : pg_dump a exactement la version de la base.
#   age    : chiffrement des sauvegardes (clé publique seulement sur le serveur)
#   rclone : envoi vers Infomaniak Object Storage (S3)
#   curl   : vérifications HTTPS et envoi des emails d'alerte (SMTP)
# =====================================================================
FROM postgres:16-alpine

RUN apk add --no-cache age rclone curl bash tzdata coreutils

COPY demarrer.sh commun.sh sauvegarde.sh veille.sh nettoyage-photos.sh rapport.sh test-email.sh /outils/
COPY crontab /etc/crontabs/root
RUN chmod 755 /outils/*.sh && chmod 600 /etc/crontabs/root

ENTRYPOINT []
CMD ["/outils/demarrer.sh"]
