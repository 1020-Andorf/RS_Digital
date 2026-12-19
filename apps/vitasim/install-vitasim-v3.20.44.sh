#!/usr/bin/env bash
set -euo pipefail

# Trainingsapp OST Andorf / VitaSim 3.20.44
# Einmal-Installer für einen frisch aufgesetzten Raspberry Pi.
# Danach erfolgen normale App-Updates ausschließlich über die Weboberfläche.

VERSION="3.20.44"
EXPECTED_USER="${VITASIM_APP_USER:-vitasim}"
LOG_FILE="/var/log/vitasim-install.log"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SETUP_SCRIPT="$SCRIPT_DIR/pi/scripts/setup-pi3b.sh"

info() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32mOK:\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mHINWEIS:\033[0m %s\n' "$*"; }
fail() { printf '\033[1;31mFEHLER:\033[0m %s\n' "$*" >&2; exit 1; }

if [[ $EUID -ne 0 ]]; then
  command -v sudo >/dev/null 2>&1 || fail "sudo ist nicht installiert."
  exec sudo -E bash "$0" "$@"
fi

# Ab hier läuft alles als root. Der Ziel-Benutzer bleibt bewusst fest auf
# 'vitasim', damit der Web-Updater und die systemd-Units konsistent sind.
if ! id "$EXPECTED_USER" >/dev/null 2>&1; then
  fail "Benutzer '$EXPECTED_USER' existiert nicht. Lege im Raspberry Pi Imager bitte den Benutzer 'vitasim' an."
fi
export SUDO_USER="$EXPECTED_USER"
export VITASIM_SSID="${VITASIM_SSID:-VitaSim}"
export VITASIM_WIFI_PASSWORD="${VITASIM_WIFI_PASSWORD:-VitaSim-Training}"
export VITASIM_WIFI_COUNTRY="${VITASIM_WIFI_COUNTRY:-AT}"

[[ -f "$SETUP_SCRIPT" ]] || fail "Installationsdatei fehlt: $SETUP_SCRIPT"
[[ -f "$SCRIPT_DIR/app/server.js" ]] || fail "app/server.js fehlt. Bitte das vollständige V3.20.44-Paket entpacken."
[[ -f "$SCRIPT_DIR/pi/scripts/setup-captive-portal.sh" ]] || fail "Captive-Portal-Setup fehlt."
[[ -f "$SCRIPT_DIR/pi/scripts/setup-web-update.sh" ]] || fail "Web-Update-Setup fehlt."

info "Vorprüfung"
if [[ -r /etc/os-release ]]; then
  . /etc/os-release
  echo "System: ${PRETTY_NAME:-unbekannt}"
fi
ARCH="$(uname -m)"
echo "Architektur: $ARCH"
case "$ARCH" in
  aarch64|arm64) ;;
  *) warn "Erwartet wird Raspberry Pi OS 64-bit (aarch64). Gefunden: $ARCH" ;;
esac

command -v ip >/dev/null 2>&1 || fail "iproute2 fehlt."
ip link show wlan0 >/dev/null 2>&1 || fail "wlan0 wurde nicht gefunden. Prüfe WLAN-Hardware/OS."
rfkill list wifi 2>/dev/null || true

# Der Installer benötigt Internet nur für apt/pip, bevor wlan0 zum Access Point wird.
if command -v curl >/dev/null 2>&1; then
  if ! curl -fsS --connect-timeout 5 https://deb.debian.org/ >/dev/null 2>&1; then
    warn "Internet-Test fehlgeschlagen. Die Installation benötigt zunächst Internet für Systempakete und Python-BLE-Abhängigkeiten."
    warn "Am zuverlässigsten: Ethernet verwenden. Alternativ kann das im Imager konfigurierte Heim-WLAN für die Installation genutzt werden."
  else
    ok "Internetverbindung vorhanden"
  fi
fi

# Zeigen, ob die aktuelle SSH-Verbindung wahrscheinlich über wlan0 läuft.
if [[ -n "${SSH_CONNECTION:-}" ]]; then
  CLIENT_IP="${SSH_CONNECTION%% *}"
  ROUTE_DEV="$(ip route get "$CLIENT_IP" 2>/dev/null | sed -n 's/.* dev \([^ ]*\).*/\1/p' | head -1 || true)"
  if [[ "$ROUTE_DEV" == "wlan0" ]]; then
    warn "Die aktuelle SSH-Verbindung läuft über wlan0. Während der Einrichtung wird wlan0 zum VitaSim-Access-Point; die SSH-Verbindung wird dabei abbrechen."
    warn "Das ist erwartbar. Der Installationsprozess selbst läuft weiter. Nach ca. 2–5 Minuten mit WLAN '${VITASIM_SSID}' verbinden."
  fi
fi

# Logdatei vorbereiten. Ausgabe bleibt gleichzeitig im Terminal sichtbar.
touch "$LOG_FILE"
chmod 0644 "$LOG_FILE"
exec > >(tee -a "$LOG_FILE") 2>&1

info "Trainingsapp OST Andorf V${VERSION} wird installiert"
echo "Zielbenutzer: $EXPECTED_USER"
echo "WLAN:         $VITASIM_SSID"
echo "AP-Adresse:   10.42.0.1"
echo "Log:          $LOG_FILE"

# HUP ignorieren: falls eine SSH-Verbindung über wlan0 beim AP-Wechsel abreißt,
# soll der nichtinteraktive Installer trotzdem weiterlaufen.
trap '' HUP
export DEBIAN_FRONTEND=noninteractive

chmod +x "$SCRIPT_DIR/pi/scripts/"*.sh || true

# setup-pi3b.sh übernimmt bewusst alle systemnahen Erstinstallationsschritte:
# Pakete, /opt/vitasim, BLE, wlan0/AP, hostapd, dnsmasq, Captive Portal,
# systemd-Units und den getrennten Web-App-Updater.
bash "$SETUP_SCRIPT"

info "Abschlussprüfung"
command -v node >/dev/null 2>&1 || fail "Node.js wurde nicht gefunden."
node --check /opt/vitasim/current/app/server.js >/dev/null 2>&1 || fail "Node-Syntaxprüfung fehlgeschlagen."
/opt/vitasim/.venv/bin/python3 -m py_compile /opt/vitasim/current/pi/ble/ble_bridge.py || fail "BLE-Bridge Syntaxprüfung fehlgeschlagen."

for unit in vitasim-wlan.service hostapd.service dnsmasq.service vitasim.service vitasim-portal.socket; do
  if systemctl is-enabled --quiet "$unit" 2>/dev/null; then
    ok "$unit aktiviert"
  else
    warn "$unit ist nicht aktiviert"
  fi
done

if curl -fsS http://127.0.0.1:3000/api/health >/tmp/vitasim-health.json 2>/dev/null; then
  ok "App-Healthcheck erfolgreich: $(cat /tmp/vitasim-health.json)"
else
  systemctl status vitasim.service --no-pager -l || true
  fail "App-Healthcheck fehlgeschlagen. Details: journalctl -u vitasim.service -n 80"
fi

if ip -4 addr show wlan0 | grep -q '10\.42\.0\.1/24'; then
  ok "wlan0 hat 10.42.0.1/24"
else
  warn "10.42.0.1/24 ist momentan nicht auf wlan0 sichtbar. Nach Neustart erneut prüfen."
fi

cat <<EOF_DONE

============================================================
Installation abgeschlossen.
============================================================
WLAN:       ${VITASIM_SSID}
Passwort:   ${VITASIM_WIFI_PASSWORD}
Portal:     http://10.42.0.1/
Ausbilder:  http://10.42.0.1:3000/control
Monitor:    http://10.42.0.1:3000/display

Normale zukünftige App-Updates:
Ausbilderansicht -> Systemstatus -> App-Update

Systemänderungen (WLAN, Captive Portal, systemd usw.) werden NICHT
über den normalen Web-App-Updater durchgeführt.

Logdatei: ${LOG_FILE}

Empfohlen: jetzt einmal neu starten:
  sudo reboot
============================================================
EOF_DONE
