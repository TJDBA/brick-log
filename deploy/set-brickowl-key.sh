#!/usr/bin/env bash
#
# Saves your Brick Owl API key on the Pi so "Look up values" works.
# Run it ON THE PI as root (it prompts for the key with the input hidden, so
# the key never appears in a chat, a command line or shell history):
#   ssh -t ambrose03@192.168.0.138 'sudo bash /opt/brick-log/deploy/set-brickowl-key.sh'
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Run with sudo." >&2; exit 1; }

read -r -s -p "Brick Owl API key (input is hidden): " KEY
echo
if ! [[ "$KEY" =~ ^[A-Za-z0-9_-]{8,200}$ ]]; then
  echo "That does not look like a Brick Owl key (letters, numbers, - and _ only). Nothing was saved." >&2
  exit 1
fi

umask 077
printf 'BRICKOWL_API_KEY=%s\n' "$KEY" > /etc/brick-log.env
chown root:bricklog /etc/brick-log.env
chmod 640 /etc/brick-log.env

# Pick up the EnvironmentFile line in the unit, then restart.
cp /opt/brick-log/deploy/brick-log.service /etc/systemd/system/brick-log.service
systemctl daemon-reload
systemctl restart brick-log
sleep 4
echo "Key saved. Service: $(systemctl is-active brick-log)  HTTP: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/)"
