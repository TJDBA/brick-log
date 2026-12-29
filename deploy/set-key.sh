#!/usr/bin/env bash
#
# Saves an API key for Brick Log on the Pi, keeping the other keys already saved.
# Run ON THE PI as root. The key is typed with the input hidden, so it never
# appears in a chat, a command line or shell history.
#   ssh -t ambrose03@192.168.0.138 'sudo bash /opt/brick-log/deploy/set-key.sh BRICKOWL_API_KEY'
#   ssh -t ambrose03@192.168.0.138 'sudo bash /opt/brick-log/deploy/set-key.sh BRICKSET_API_KEY'
set -euo pipefail

NAME="${1:-}"
case "$NAME" in
  BRICKOWL_API_KEY|BRICKSET_API_KEY) ;;
  *) echo "Usage: set-key.sh BRICKOWL_API_KEY|BRICKSET_API_KEY" >&2; exit 2 ;;
esac
[ "$(id -u)" -eq 0 ] || { echo "Run with sudo." >&2; exit 1; }

read -r -s -p "$NAME (input is hidden): " KEY
echo
if ! [[ "$KEY" =~ ^[A-Za-z0-9_-]{8,200}$ ]]; then
  echo "That does not look like a valid key (letters, numbers, - and _ only). Nothing was saved." >&2
  exit 1
fi

FILE=/etc/brick-log.env
umask 077
touch "$FILE"
# Keep every other line, replace this key.
grep -v "^${NAME}=" "$FILE" > "$FILE.new" || true
printf '%s=%s\n' "$NAME" "$KEY" >> "$FILE.new"
mv "$FILE.new" "$FILE"
chown root:bricklog "$FILE"
chmod 640 "$FILE"

cp /opt/brick-log/deploy/brick-log.service /etc/systemd/system/brick-log.service
systemctl daemon-reload
systemctl restart brick-log
sleep 4
echo "Saved ${NAME}. Keys now set: $(cut -d= -f1 "$FILE" | tr '\n' ' ')"
echo "Service: $(systemctl is-active brick-log)  HTTP: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/)"
