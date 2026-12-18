#!/usr/bin/env bash
# Met à jour les objectifs de CA annuels par magasin depuis l'export AscendoPilot (staging).
# Lit OBJECTIFS_API_KEY et POSTGRES_PASSWORD dans /var/www/.env (jamais affichés). Idempotent (upsert).
# Cron : 0 20 * * * /var/www/scripts/sync-objectifs.sh >> /home/admininfo/logs/sync-objectifs.log 2>&1
set -euo pipefail
cd /var/www/crm-api
set -a; . /var/www/.env; set +a
export DATABASE_URL="postgresql://crm:${POSTGRES_PASSWORD}@localhost:5432/crm"
echo "=== $(date '+%F %T') ==="
node scripts/import-objectifs.cjs "$@" 2>&1 | sed "s/${POSTGRES_PASSWORD}/***/g"
