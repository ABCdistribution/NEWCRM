#!/usr/bin/env bash
# Copie les photos des bordereaux de rappel de l'ancien CRM vers ce serveur — LECTURE SEULE côté source.
#   /home/datas/gescom/uploads/retours/*.jpg  ->  $PHOTOS_DEST (défaut imports/rappels, lu par l'API sous <IMPORT_DIR>/rappels)
# Reprenable : relancer ne recopie que les nouvelles.
set -euo pipefail
cd "$(dirname "$0")/.."
exec 9>/tmp/copy-photos-rappels.lock
flock -n 9 || { echo "copie déjà en cours"; exit 0; }
set -a; . ./.env; set +a

DEST=${PHOTOS_DEST:-/var/www/imports/rappels}
mkdir -p "$DEST"
export SSH_ASKPASS="$PWD/scripts/ssh-askpass-old-crm.sh" SSH_ASKPASS_REQUIRE=force DISPLAY=none
HOTE=${OLD_CRM_SSH##*@}

setsid -w rsync -a --partial --info=stats2 --bwlimit="${BWLIMIT:-20000}" \
  -e "ssh -o PubkeyAuthentication=no -o ConnectTimeout=20 -o ServerAliveInterval=30" \
  "$OLD_CRM_SSH_USER@$HOTE:/home/datas/gescom/uploads/retours/" "$DEST/" < /dev/null
