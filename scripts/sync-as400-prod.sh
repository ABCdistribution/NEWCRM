#!/usr/bin/env bash
# Récupère les fichiers CDJ* (commandes) du dump AS400 hébergé sur le serveur de prod (192.168.10.4) vers ce serveur.
# - Lecture seule côté prod : find + rsync, rien n'y est modifié ni supprimé.
# - rsync ne recopie que les fichiers nouveaux ou modifiés (un fichier du même nom mis à jour chaque jour, comme
#   INTERFACE_STOCK_DISPO_CRM.xlsx, est donc rafraîchi) ; il copie sous nom temporaire puis renomme.
# - Authentification par clé SSH uniquement (BatchMode) : aucun mot de passe dans le script.
#
# Config (variables d'environnement, valeurs par défaut entre crochets) :
#   PROD_HOST    [192.168.10.4]
#   PROD_USER    [root]  (préférer un utilisateur dédié en lecture seule)
#   PROD_CLE     [~/.ssh/id_ed25519_crm_prod]
#   PROD_DIR     [/var/www/gescom/datas/dump_ref_as400]
#   DEPOT        [/var/www/imports/MINACRM2]
#   JOURS        [2]   fenêtre de recherche ; mettre 30 pour le rattrapage initial
#   MOTIF        [CDJ*]  ('*' = tous les fichiers du dossier)
#   PURGE        [0]   1 = supprime EN LOCAL (jamais sur la prod) les fichiers de plus de JOURS jours du dépôt
# Usage : ./scripts/sync-as400-prod.sh [--dry-run]
# Planifié par cron (voir docs). Journal : ~/logs/sync-as400-prod.log
set -euo pipefail

HOST=${PROD_HOST:-192.168.10.4}
UTIL=${PROD_USER:-root}
CLE=${PROD_CLE:-$HOME/.ssh/id_ed25519_crm_prod}
SRC=${PROD_DIR:-/var/www/gescom/datas/dump_ref_as400}
DEPOT=${DEPOT:-/var/www/imports/MINACRM2}
JOURS=${JOURS:-2}
MOTIF=${MOTIF:-CDJ*}
OPT_RSYNC=(-a --from0 --files-from=-)
[ "${1:-}" = "--dry-run" ] && OPT_RSYNC+=(-vn)

[[ "$JOURS" =~ ^[0-9]+$ ]] || { echo "$(date '+%F %T') ERREUR JOURS invalide : $JOURS" >&2; exit 1; }
[ -r "$CLE" ] || { echo "$(date '+%F %T') ERREUR clé SSH introuvable : $CLE" >&2; exit 1; }

exec 9>/tmp/sync-as400-prod.lock
flock -n 9 || exit 0
mkdir -p "$DEPOT"

SSH=(ssh -i "$CLE" -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes)

# La liste est calculée côté prod (lecture seule), puis rsync ne copie que ces fichiers.
"${SSH[@]}" "$UTIL@$HOST" "cd '$SRC' && find . -type f -name '$MOTIF' -mtime -$JOURS -print0" \
  | rsync "${OPT_RSYNC[@]}" -e "${SSH[*]}" "$UTIL@$HOST:$SRC/" "$DEPOT/"

if [ "${PURGE:-0}" = "1" ] && [ "${1:-}" != "--dry-run" ]; then
  # Rétention locale : on ne garde que JOURS jours d'historique (la copie locale uniquement, jamais la prod).
  find "$DEPOT" -type f -mtime +"$JOURS" -delete
fi

echo "$(date '+%F %T') synchro terminée ($MOTIF, $JOURS j) -> $DEPOT"
