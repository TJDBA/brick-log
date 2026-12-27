#!/usr/bin/env bash
#
# Roll the Pi database (and optionally code) back to a deploy backup. From your Mac.
#   ./deploy/restore-pi.sh --list
#   ./deploy/restore-pi.sh [--with-code] <backup-name>   e.g. lego.db.pre-deploy.2026-12-27_150000
# --with-code checks out the commit recorded next to the backup and rebuilds.
# The current DB is saved as lego.db.pre-restore.<timestamp> first.
# Environment: PI_HOST (default ambrose03@192.168.0.138)
set -euo pipefail

PI_HOST="${PI_HOST:-ambrose03@192.168.0.138}"
DB_DIR="/var/lib/brick-log"; APP_DIR="/opt/brick-log"; PORT=3001
LIST=0; WITH_CODE=0; NAME=""
while [ $# -gt 0 ]; do
  case "$1" in
    --list) LIST=1 ;;
    --with-code) WITH_CODE=1 ;;
    -h|--help) sed -n '3,9p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    -*) echo "Unknown option: $1" >&2; exit 2 ;;
    *) NAME="$1" ;;
  esac
  shift
done
if [ "$LIST" = 1 ]; then
  ssh -o BatchMode=yes "$PI_HOST" "sudo -n -u bricklog ls -1t $DB_DIR | grep -E '^lego\.db\.pre-.*[0-9]\$'"; exit 0
fi
[[ "$NAME" =~ ^lego\.db\.pre-(deploy|restore)\.[0-9_-]+$ ]] || { echo "Give a backup name from --list" >&2; exit 2; }

ssh -o BatchMode=yes "$PI_HOST" bash -s -- "$NAME" "$WITH_CODE" "$DB_DIR" "$APP_DIR" "$PORT" <<'REMOTE'
set -euo pipefail
NAME="$1"; WITH_CODE="$2"; DB_DIR="$3"; APP_DIR="$4"; PORT="$5"
export PATH="/opt/node22/bin:$PATH"
BL() { sudo -n -u bricklog env HOME="$DB_DIR/.home" PATH="$PATH" sh -c 'cd "$0" && exec "$@"' "$APP_DIR" "$@"; }
B="$DB_DIR/$NAME"
BL test -f "$B" || { echo "No such backup: $B" >&2; exit 1; }
sudo -n systemctl stop brick-log
TS="$(date +%F_%H%M%S)"
sudo -n -u bricklog cp "$DB_DIR/lego.db" "$DB_DIR/lego.db.pre-restore.$TS"
sudo -n -u bricklog rm -f "$DB_DIR/lego.db-wal" "$DB_DIR/lego.db-shm"
sudo -n -u bricklog cp "$B" "$DB_DIR/lego.db"
echo "==> Restored $NAME (previous DB kept as lego.db.pre-restore.$TS)"
if [ "$WITH_CODE" = 1 ] && BL test -f "$B.commit"; then
  C="$(BL cat "$B.commit")"
  BL git checkout -q "$C"; BL npm ci 2>&1 | tail -n 2; BL npm run build 2>&1 | tail -n 2
  echo "==> Code at $C"
fi
sudo -n systemctl start brick-log
sleep 4
echo "Health: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$PORT/)"
REMOTE
