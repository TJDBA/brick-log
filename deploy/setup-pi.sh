#!/usr/bin/env bash
#
# One-time, idempotent Pi setup for Brick Log. Run ON THE PI as your sudo user
# (ambrose03), not root:
#   scp deploy/setup-pi.sh deploy/brick-log.service ambrose03@192.168.0.138:~/
#   ssh ambrose03@192.168.0.138 'bash ~/setup-pi.sh'
#
# Installs Node 22 in /opt/node22 (does not touch the system Node used by other
# apps), creates the `bricklog` service user, clones the public repo, builds,
# installs the systemd service on 127.0.0.1:3001, and allows the deploy script
# its passwordless sudo commands. cloudflared is NOT touched: add the public
# hostname to your existing tunnel in the Cloudflare dashboard.
set -euo pipefail

REPO="https://github.com/TJDBA/brick-log.git"
BRANCH="${BRANCH:-main}"
APP_USER="bricklog"
APP_DIR="/opt/brick-log"
DATA_DIR="/var/lib/brick-log"
NODE_DIR="/opt/node22"
NODE_VERSION="22.14.0"
PORT="3001"

log() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
die() { printf '\033[1;31m[error] %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || die "Run as your normal sudo user, not root."
[ "$(uname -m)" = "aarch64" ] || die "64-bit OS (aarch64) required."

if ss -ltn 2>/dev/null | grep -q ":${PORT} " && ! systemctl is-active --quiet brick-log; then
  die "Port ${PORT} is already in use by something else."
fi

log "Installing Node ${NODE_VERSION} in ${NODE_DIR}"
if [ ! -x "$NODE_DIR/bin/node" ] || ! "$NODE_DIR/bin/node" -v | grep -q "^v22\."; then
  sudo apt-get install -y git curl ca-certificates xz-utils
  T="$(mktemp -d)"
  curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-arm64.tar.xz" -o "$T/node.tar.xz"
  sudo rm -rf "$NODE_DIR" && sudo mkdir -p "$NODE_DIR"
  sudo tar -xJf "$T/node.tar.xz" -C "$NODE_DIR" --strip-components=1
  rm -rf "$T"
fi
export PATH="$NODE_DIR/bin:$PATH"
node -v

log "Service user and directories"
id "$APP_USER" >/dev/null 2>&1 || sudo useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
sudo mkdir -p "$APP_DIR" "$DATA_DIR"
sudo chown -R "$USER":"$USER" "$APP_DIR"
sudo chown "$APP_USER":"$APP_USER" "$DATA_DIR"
sudo chmod 750 "$DATA_DIR"

log "Fetching code (${BRANCH})"
git config --global --add safe.directory "$APP_DIR" 2>/dev/null || true
if [ ! -d "$APP_DIR/.git" ]; then
  git clone --branch "$BRANCH" "$REPO" "$APP_DIR"
else
  git -C "$APP_DIR" fetch origin "$BRANCH"
  git -C "$APP_DIR" checkout -B "$BRANCH" FETCH_HEAD
fi

log "Installing dependencies and building (as ${APP_USER})"
# The app dir belongs to the service user, which also builds and deploys it.
sudo chown -R "$APP_USER":"$APP_USER" "$APP_DIR"
sudo mkdir -p "$DATA_DIR/.home" && sudo chown "$APP_USER":"$APP_USER" "$DATA_DIR/.home"
BL() { sudo -u "$APP_USER" env HOME="$DATA_DIR/.home" PATH="$PATH" sh -c 'cd "$0" && exec "$@"' "$APP_DIR" "$@"; }
BL git config --global --add safe.directory "$APP_DIR"
BL npm ci
BL npm run build

log "Installing systemd service"
sudo cp "$APP_DIR/deploy/brick-log.service" /etc/systemd/system/brick-log.service
sudo systemctl daemon-reload
sudo systemctl enable --now brick-log

log "Allowing deploy-pi.sh passwordless sudo for this service only"
SUDOERS="/etc/sudoers.d/bl-deploy"
sudo tee "$SUDOERS" >/dev/null <<SUD
$USER ALL=(root) NOPASSWD: /usr/bin/systemctl stop brick-log, /usr/bin/systemctl start brick-log, /usr/bin/systemctl restart brick-log, /usr/bin/systemctl status brick-log
$USER ALL=($APP_USER) NOPASSWD: ALL
SUD
sudo chmod 440 "$SUDOERS"
sudo visudo -cf "$SUDOERS" >/dev/null || { sudo rm -f "$SUDOERS"; die "sudoers check failed"; }

sleep 3
echo "Local test: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:${PORT}/) (expect 200)"
cat <<MSG

Next, in Cloudflare Zero Trust (your existing Pi tunnel):
  1. Networks > Tunnels > <your tunnel> > Public Hostname > Add:
       bricks.tjgames.fyi  ->  HTTP  localhost:${PORT}
  2. Access > Applications > Add > Self-hosted: bricks.tjgames.fyi, allow only
     your/family emails. Brick Log has no login of its own.
MSG
