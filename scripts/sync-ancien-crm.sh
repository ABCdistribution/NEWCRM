#!/usr/bin/env bash
# Synchro incrémentale à sens unique ANCIEN CRM (MySQL gescom, lecture seule) -> NOUVEAU CRM (Postgres).
# Enveloppe cron de packages/database/scripts/sync-ancien-crm/index.cjs (voir l'en-tête de ce fichier : règles de
# non-écrasement, options, codes de sortie). Le nouveau CRM fait foi : une ligne modifiée côté nouveau n'est jamais réécrite.
#
# Lit /var/www/.env (OLD_CRM_MYSQL_*, POSTGRES_PASSWORD…) sans jamais l'afficher. Journal : /home/admininfo/logs/sync-ancien-crm.log
# État JSON (dernier passage, durée, lignes par domaine, erreurs) : /home/admininfo/logs/sync-ancien-crm.etat.json
#
# Cron proposé (NON installé) — toutes les 15 minutes :
#   */15 * * * * /var/www/scripts/sync-ancien-crm.sh
# Mise en route (une seule fois, après application de la migration 20261218120000_sync_ancien_crm) :
#   ./scripts/sync-ancien-crm.sh --dry-run --depuis="AAAA-MM-JJ HH:MM:SS"                  (simulation, n'écrit rien)
#   ./scripts/sync-ancien-crm.sh --baseline --import-cutoff="AAAA-MM-JJ HH:MM:SS"          (pose les marqueurs, aucune donnée)
#   ./scripts/sync-ancien-crm.sh --depuis="AAAA-MM-JJ HH:MM:SS"                            (premier passage réel, crée les curseurs)
# Options : --source=direct|staging, --dry-run, --domaines=a,b, --pg-base=nom (voir l'en-tête du script Node).
# Code de sortie : 0 ok · 1 domaine en erreur · 2 source indisponible/périmée (rien écrit) · 3 configuration/erreur interne.
set -uo pipefail
cd "$(dirname "$0")/../packages/database" || exit 3
LOG=${SYNC_ANCIEN_CRM_LOG:-/home/admininfo/logs/sync-ancien-crm.log}
mkdir -p "$(dirname "$LOG")"
# Lancé à la main (terminal) : affiche aussi à l'écran ; sous cron : journal seul.
if [ -t 1 ]; then exec > >(tee -a "$LOG") 2>&1; else exec >>"$LOG" 2>&1; fi

# Un seul passage à la fois (un passage plus long que 15 min ne doit pas être doublé).
exec 9>/tmp/sync-ancien-crm.lock
flock -n 9 || { echo "[$(date '+%F %T')] passage précédent encore en cours, abandon"; exit 0; }

NODE=$(command -v node || echo /usr/bin/node)
exec "$NODE" scripts/sync-ancien-crm/index.cjs "$@"
