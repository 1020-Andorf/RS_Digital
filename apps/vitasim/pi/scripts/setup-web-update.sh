#!/usr/bin/env bash
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Bitte mit sudo starten"; exit 1; }
APP_ROOT="${1:-/opt/vitasim/current}"
SRC="$APP_ROOT/pi/scripts/vitasim-web-update-helper.sh"
[[ -f "$SRC" ]] || { echo "Web-Update-Helfer fehlt: $SRC"; exit 1; }
install -o root -g root -m 0755 "$SRC" /usr/local/sbin/vitasim-web-update
cat > /etc/sudoers.d/vitasim-web-update <<'EOF'
vitasim ALL=(root) NOPASSWD: /usr/local/sbin/vitasim-web-update *
EOF
chmod 0440 /etc/sudoers.d/vitasim-web-update
if command -v visudo >/dev/null 2>&1; then visudo -cf /etc/sudoers.d/vitasim-web-update >/dev/null; fi
mkdir -p /opt/vitasim/data/web-updates
chown -R vitasim:vitasim /opt/vitasim/data/web-updates
chmod 0750 /opt/vitasim/data/web-updates
echo "Web-Update-Funktion installiert."
