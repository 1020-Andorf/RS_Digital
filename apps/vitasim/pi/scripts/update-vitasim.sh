#!/usr/bin/env bash
set -euo pipefail
if [[ $EUID -ne 0 ]]; then echo "Mit sudo starten"; exit 1; fi
PKG=${1:-}; [[ -n "$PKG" ]] || { echo "Nutzung: sudo $0 <update.zip|ordner>"; exit 1; }
BASE=/opt/vitasim; OLD=$(readlink -f "$BASE/current" || true); TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
"$OLD/pi/scripts/backup-vitasim.sh" >/dev/null || true
if [[ -d "$PKG" ]]; then SRC=$(readlink -f "$PKG"); else unzip -q "$PKG" -d "$TMP"; SRC=$(find "$TMP" -maxdepth 2 -type f -name server.js -printf '%h\n' | head -1); fi
[[ -f "$SRC/server.js" && -f "$SRC/app/server.js" ]] || { echo "Ungültiges VitaSim-Update"; exit 1; }
VER=$(grep -o 'APP_VERSION="[^"]*' "$SRC/app/server.js" | head -1 | cut -d'"' -f2); [[ -n "$VER" ]] || VER=$(date +%Y%m%d%H%M%S)
NEW="$BASE/releases/$VER"; mkdir -p "$NEW"; rsync -a --delete --exclude data --exclude .venv "$SRC/" "$NEW/"
systemctl stop vitasim; ln -sfn "$NEW" "$BASE/current"; systemctl start vitasim
sleep 2
if curl -fsS http://127.0.0.1:3000/api/health >/dev/null; then echo "Update erfolgreich: $VER"; else echo "Healthcheck fehlgeschlagen, Rollback"; systemctl stop vitasim; ln -sfn "$OLD" "$BASE/current"; systemctl start vitasim; exit 2; fi
