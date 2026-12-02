#!/usr/bin/env bash
# Passe les commandes de la copie MySQL de staging (db-mysql-staging) vers le Postgres de staging.
# - Étape `commandes` de packages/database/scripts/migrate-legacy : relançable (ids déterministes, upsert sur numero),
#   ne touche pas au suivi de livraison.
# - Source : MySQL de staging (jamais la prod). Cible : Postgres `db` (127.0.0.1:5432).
# - Lancé à la fin de copy-old-crm-to-staging.sh (19h) ; peut aussi l'être à la main.
# Usage : ./scripts/migrate-commandes-staging.sh
set -euo pipefail
cd "$(dirname "$0")/.."
exec 8>/tmp/migrate-commandes.lock
flock -n 8 || { echo "migration des commandes déjà en cours, abandon"; exit 0; }
set -a; . ./.env; set +a

docker run --rm --network host -v "$PWD:/repo:ro" -w /repo/packages/database \
  -e MYSQL_STAGING_ROOT_PASSWORD -e MYSQL_STAGING_DATABASE -e POSTGRES_PASSWORD \
  -e NODE_PATH=/deps/node_modules node:22 bash -euo pipefail -c '
mkdir -p /deps && cd /deps && npm install --no-save --silent mysql2@3.15.3 pg@8 dotenv@17 >/dev/null
cd /repo/packages/database
node scripts/migrate-legacy/index.cjs commandes
'
