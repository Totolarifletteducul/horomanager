# =====================================================================
# Service « web » de PRODUCTION : construit l'app Vue, puis la sert avec Caddy.
# Caddy obtient et renouvelle seul les certificats HTTPS (Let's Encrypt).
# Construite depuis la racine du projet : docker compose build web
# =====================================================================

# --- Étape 1 : construction de l'app (fichiers statiques dans dist/) ---
FROM node:22-alpine AS construction
WORKDIR /app
COPY app/package.json app/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY app/ ./
# Adresse du portail mise dans les QR codes des bons de dépôt
ARG DOMAINE
ENV VITE_URL_PORTAIL=https://suivi.${DOMAINE}/suivi
RUN test -n "$DOMAINE" && npm run build

# --- Étape 2 : Caddy avec l'app construite ---
FROM caddy:2.11-alpine
COPY production/Caddyfile /etc/caddy/Caddyfile
COPY --from=construction /app/dist /srv/app
