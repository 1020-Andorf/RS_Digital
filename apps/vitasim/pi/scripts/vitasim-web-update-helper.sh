#!/usr/bin/env bash
set -euo pipefail

ZIP_PATH="${1:-}"
DATA_DIR="${VITASIM_WEB_DATA_DIR:-/opt/vitasim/data}"
RELEASE_BASE="${VITASIM_WEB_RELEASE_BASE:-/opt/vitasim/releases}"
CURRENT_LINK="${VITASIM_WEB_CURRENT_LINK:-/opt/vitasim/current}"
SERVICE="${VITASIM_WEB_SERVICE:-vitasim}"
STATUS_FILE="${DATA_DIR}/web-updates/status.json"

write_status(){
  local state="$1" msg="$2" version="${3:-}"
  mkdir -p "$(dirname "$STATUS_FILE")"
  python3 - "$STATUS_FILE" "$state" "$msg" "$version" <<'PY'
import json,sys,time
p,state,msg,version=sys.argv[1:5]
with open(p,'w',encoding='utf-8') as f:
    json.dump({'state':state,'message':msg,'version':version,'time':int(time.time())},f,ensure_ascii=False,indent=2)
PY
  chown vitasim:vitasim "$STATUS_FILE" 2>/dev/null || true
}

fail(){ write_status "error" "$1" "${2:-}"; echo "FEHLER: $1" >&2; exit 1; }

[[ $EUID -eq 0 ]] || fail "Update-Helfer muss als root laufen."
[[ -n "$ZIP_PATH" ]] || fail "Keine ZIP-Datei angegeben."
REAL_ZIP="$(realpath -e "$ZIP_PATH" 2>/dev/null || true)"
[[ -n "$REAL_ZIP" ]] || fail "ZIP-Datei nicht gefunden."
case "$REAL_ZIP" in "$DATA_DIR"/web-updates/*.zip) ;; *) fail "Update-Datei liegt nicht im erlaubten Upload-Ordner." ;; esac

write_status "installing" "Update wird geprüft und vorbereitet." ""
sleep 2

WORK="$(mktemp -d /tmp/vitasim-web-update.XXXXXX)"
trap 'rm -rf "$WORK"' EXIT

# Sichere ZIP-Prüfung/Extraktion: keine absoluten Pfade, kein .. und keine Symlinks.
python3 - "$REAL_ZIP" "$WORK/extracted" <<'PY'
import os,sys,zipfile,stat
zip_path,dest=sys.argv[1:3]
os.makedirs(dest,exist_ok=True)
with zipfile.ZipFile(zip_path) as z:
    infos=z.infolist()
    if not infos: raise SystemExit('Leeres ZIP')
    total=0
    for i in infos:
        name=i.filename.replace('\\','/')
        parts=[p for p in name.split('/') if p not in ('','.')]
        if name.startswith('/') or '..' in parts: raise SystemExit('Unsicherer ZIP-Pfad: '+name)
        mode=(i.external_attr>>16)&0o170000
        if mode==stat.S_IFLNK: raise SystemExit('Symlinks im Update-ZIP sind nicht erlaubt: '+name)
        total += i.file_size
        if total > 80*1024*1024: raise SystemExit('Entpacktes Update ist zu groß')
    z.extractall(dest)
PY

ROOT="$(find "$WORK/extracted" -mindepth 1 -maxdepth 4 -type f -path '*/app/server.js' -printf '%h\n' | sed 's#/app$##' | head -n1)"
[[ -n "$ROOT" && -f "$ROOT/server.js" && -f "$ROOT/app/server.js" && -d "$ROOT/app/public" ]] || fail "Update-ZIP enthält keine gültige Trainingsapp-Struktur."

VERSION="$(sed -n 's/.*APP_VERSION="\([^"]*\)".*/\1/p' "$ROOT/app/server.js" | head -n1)"
[[ -n "$VERSION" ]] || fail "Versionsnummer konnte nicht gelesen werden."
SAFE_VERSION="$(printf '%s' "$VERSION" | tr -cd 'A-Za-z0-9._-')"
[[ "$SAFE_VERSION" == "$VERSION" ]] || fail "Ungültige Versionsbezeichnung."

node --check "$ROOT/server.js" >/dev/null || fail "server.js enthält einen Syntaxfehler." "$VERSION"
node --check "$ROOT/app/server.js" >/dev/null || fail "app/server.js enthält einen Syntaxfehler." "$VERSION"

# WICHTIG: Web-Updates sind reine APP-Updates.
# Sie dürfen keine systemnahen Komponenten aktualisieren. Insbesondere werden
# pi/scripts, pi/systemd, /etc, /boot, Netzwerk-/Captive-Portal-Konfiguration
# und dieser Root-Helfer NICHT aus dem Upload übernommen.
PREVIOUS="$(readlink -f "$CURRENT_LINK" 2>/dev/null || true)"
[[ -n "$PREVIOUS" && -d "$PREVIOUS" ]] || fail "Keine bestehende Installation als sichere Basis gefunden." "$VERSION"
STAGING="$RELEASE_BASE/.web-${SAFE_VERSION}.staging"
TARGET="$RELEASE_BASE/${SAFE_VERSION}"
if [[ -e "$TARGET" || -L "$TARGET" ]]; then TARGET="$RELEASE_BASE/${SAFE_VERSION}-web-$(date +%Y%m%d%H%M%S)"; fi
rm -rf "$STAGING"
mkdir -p "$STAGING"

# Zuerst die bisherige, funktionierende Release-Struktur übernehmen. Damit
# bleiben alle System-/Installationsskripte exakt auf dem bereits installierten
# Stand, selbst wenn das hochgeladene ZIP andere Dateien enthält.
rsync -a --delete --exclude='data/' "$PREVIOUS/" "$STAGING/"

# Danach ausschließlich die freigegebenen Anwendungsbereiche überlagern.
# 1) Node-/Web-Anwendung
rm -rf "$STAGING/app"
mkdir -p "$STAGING/app"
rsync -a --delete "$ROOT/app/" "$STAGING/app/"
install -m 0644 "$ROOT/server.js" "$STAGING/server.js"

# 2) BLE-Laufzeitcode darf als Teil der App aktualisiert werden, aber niemals
#    Pi-Setup-, Netzwerk-, systemd- oder Root-Helfer-Skripte.
if [[ -d "$ROOT/pi/ble" ]]; then
  mkdir -p "$STAGING/pi/ble"
  rsync -a --delete "$ROOT/pi/ble/" "$STAGING/pi/ble/"
fi

# Persistente Nutzdaten bleiben außerhalb jedes Releases.
rm -rf "$STAGING/data"
ln -s "$DATA_DIR" "$STAGING/data"

mv "$STAGING" "$TARGET"
ln -sfn "$TARGET" "$CURRENT_LINK"
write_status "restarting" "Version ${VERSION} wird gestartet." "$VERSION"

systemctl restart "$SERVICE" || {
  [[ -n "$PREVIOUS" ]] && ln -sfn "$PREVIOUS" "$CURRENT_LINK"
  systemctl restart "$SERVICE" || true
  fail "Dienststart fehlgeschlagen; vorherige Version wurde wiederhergestellt." "$VERSION"
}

sleep 3
if ! curl -fsS --max-time 4 http://127.0.0.1:3000/api/health >/tmp/vitasim-web-health.json; then
  [[ -n "$PREVIOUS" ]] && ln -sfn "$PREVIOUS" "$CURRENT_LINK"
  systemctl restart "$SERVICE" || true
  fail "Healthcheck fehlgeschlagen; vorherige Version wurde wiederhergestellt." "$VERSION"
fi

RUNNING="$(python3 - <<'PY'
import json
try:
 print(json.load(open('/tmp/vitasim-web-health.json')).get('version',''))
except Exception: print('')
PY
)"
[[ "$RUNNING" == "$VERSION" ]] || {
  [[ -n "$PREVIOUS" ]] && ln -sfn "$PREVIOUS" "$CURRENT_LINK"
  systemctl restart "$SERVICE" || true
  fail "Nach Neustart läuft nicht die erwartete Version." "$VERSION"
}
write_status "success" "Update auf Version ${VERSION} erfolgreich." "$VERSION"
rm -f "$REAL_ZIP"
exit 0
