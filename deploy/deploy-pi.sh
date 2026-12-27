#!/usr/bin/env bash
#
# Update the Pi to the latest commit of a branch. Run from your Mac.
#   ./deploy/deploy-pi.sh [-f|--force] [-n|--no-backup] [branch]   (default: main)
# Environment: PI_HOST (default ambrose03@192.168.0.138)
#
# Steps on the Pi: backup the SQLite DB, fetch + reset to origin/<branch>,
# npm ci (only when package-lock.json changed), build, restart (migrations run
# at start), health check. WARNING: `git reset --hard` discards uncommitted
# changes in the Pi checkout. Roll back with ./deploy/restore-pi.sh.
set -euo pipefail

PI_HOST="${PI_HOST:-ambrose03@192.168.0.138}"
APP_DIR="/opt/brick-log"
DB_DIR="/var/lib/brick-log"
PORT=3001
KEEP_BACKUPS=5
BRANCH="main"; FORCE=0; BACKUP=1

usage() { sed -n '3,11p' "$0" | sed 's/^# \{0,1\}//'; }
while [ $# -gt 0 ]; do
  case "$1" in
    -f|--force) FORCE=1 ;;
    -n|--no-backup) BACKUP=0 ;;
    -h|--help) usage; exit 0 ;;
    -*) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
    *) BRANCH="$1" ;;
  esac
  shift
done
[[ "$BRANCH" =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "Invalid branch name: $BRANCH" >&2; exit 2; }

echo "==> Deploying '$BRANCH' to $PI_HOST (force=$FORCE backup=$BACKUP)"
ssh -o BatchMode=yes -o ConnectTimeout=15 "$PI_HOST" \
  bash -s -- "$BRANCH" "$FORCE" "$BACKUP" "$APP_DIR" "$DB_DIR" "$PORT" "$KEEP_BACKUPS" <<'REMOTE'
set -euo pipefail
BRANCH="$1"; FORCE="$2"; BACKUP="$3"; APP_DIR="$4"; DB_DIR="$5"; PORT="$6"; KEEP="$7"
export PATH="/opt/node22/bin:$PATH"
# The app dir is owned by the service user, so git/npm/build all run as it.
BL() { sudo -n -u bricklog env HOME="$DB_DIR/.home" PATH="$PATH" sh -c 'cd "$0" && exec "$@"' "$APP_DIR" "$@"; }
BL mkdir -p "$DB_DIR/.home"

BL git fetch origin "$BRANCH"
OLD="$(BL git rev-parse HEAD)"; NEW="$(BL git rev-parse FETCH_HEAD)"
echo "    on Pi:  $(BL git log --oneline -1 "$OLD")"
echo "    target: $(BL git log --oneline -1 "$NEW")"
if [ "$OLD" = "$NEW" ] && [ "$FORCE" != "1" ]; then
  echo "==> Already up to date (use --force to redeploy)."; exit 0
fi

sudo -n systemctl stop brick-log
if [ "$BACKUP" = "1" ] && BL test -f "$DB_DIR/lego.db"; then
  B="$DB_DIR/lego.db.pre-deploy.$(date +%F_%H%M%S)"
  # VACUUM INTO gives a consistent copy of a WAL-mode database.
  sudo -n -u bricklog "$(command -v node)" -e \
    'const {DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(process.argv[1]);d.exec("VACUUM INTO \x27"+process.argv[2]+"\x27");d.close()' \
    "$DB_DIR/lego.db" "$B"
  echo "$OLD" | sudo -n -u bricklog tee "$B.commit" >/dev/null
  echo "==> DB backup: $B (code at ${OLD:0:7})"
  sudo -n -u bricklog sh -c \
    "ls -1t '$DB_DIR'/lego.db.pre-deploy.*[0-9] 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r -I{} rm -f {} {}.commit"
fi

BL git checkout -B "$BRANCH" FETCH_HEAD
BL git reset --hard FETCH_HEAD
if ! BL test -d node_modules || ! BL git diff --quiet "$OLD" "$NEW" -- package-lock.json; then
  echo "==> npm ci"; BL npm ci 2>&1 | tail -n 3
fi
echo "==> Building"; BL npm run build 2>&1 | tail -n 3

echo "==> Restarting"
sudo -n systemctl restart brick-log
ok=0
for i in 1 2 3 4 5 6 7 8 9 10; do
  sleep 2
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/" || true)"
  [ "$code" = "200" ] && { ok=1; break; }
done
if [ "$ok" != "1" ]; then
  echo "ERROR: health check failed (/ => $code). Recent log:" >&2
  journalctl -u brick-log -n 25 --no-pager >&2 || true
  echo "Previous commit was $OLD. Use deploy/restore-pi.sh to roll back." >&2
  exit 1
fi
echo "==> Healthy (/ => $code). Now at: $(BL git log --oneline -1)"
REMOTE
echo "==> Done."
