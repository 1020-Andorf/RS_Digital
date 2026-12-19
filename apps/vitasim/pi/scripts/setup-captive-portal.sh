#!/usr/bin/env bash
set -euo pipefail
if [[ $EUID -ne 0 ]]; then echo "Bitte mit sudo starten"; exit 1; fi

AP_IFACE="${VITASIM_AP_IFACE:-wlan0}"
AP_IP="${VITASIM_AP_IP:-10.42.0.1}"
APP_PORT="${VITASIM_APP_PORT:-3000}"

command -v dnsmasq >/dev/null 2>&1 || { echo "dnsmasq fehlt"; exit 1; }
PROXY_BIN="$(command -v systemd-socket-proxyd 2>/dev/null || true)"
if [[ -z "$PROXY_BIN" ]]; then
  for candidate in /usr/lib/systemd/systemd-socket-proxyd /lib/systemd/systemd-socket-proxyd; do
    if [[ -x "$candidate" ]]; then PROXY_BIN="$candidate"; break; fi
  done
fi
[[ -n "$PROXY_BIN" ]] || { echo "systemd-socket-proxyd wurde nicht gefunden."; exit 1; }

# DHCP + DNS: alle DNS-Namen zeigen auf die lokale Trainingsapp.
mkdir -p /etc/dnsmasq.d /etc/systemd/system/dnsmasq.service.d
cat > /etc/dnsmasq.d/vitasim.conf <<DNSMASQ
interface=${AP_IFACE}
bind-dynamic
port=53
no-resolv
address=/#/${AP_IP}
dhcp-range=10.42.0.10,10.42.0.100,255.255.255.0,12h
dhcp-option=3,${AP_IP}
dhcp-option=6,${AP_IP}
# RFC 8910 / Captive Portal API. Neue Android/iOS-Versionen können diesen Hinweis verwenden.
dhcp-option-force=114,http://${AP_IP}/captive-portal/api
domain=vitasim
log-dhcp
DNSMASQ

cat > /etc/systemd/system/dnsmasq.service.d/vitasim.conf <<'DROPIN'
[Unit]
Requires=vitasim-wlan.service
After=vitasim-wlan.service hostapd.service
DROPIN

# IPv6 auf dem reinen lokalen Trainings-WLAN abschalten. Damit weichen Clients
# bei der Captive-Portal-Erkennung nicht auf eine nicht vorhandene IPv6-Route aus.
cat > /etc/sysctl.d/90-vitasim-captive.conf <<SYSCTL
net.ipv6.conf.${AP_IFACE}.disable_ipv6=1
SYSCTL
sysctl -p /etc/sysctl.d/90-vitasim-captive.conf >/dev/null 2>&1 || true

# Alte nftables-Portumleitung aus 2.2.20.12/.14 entfernen.
systemctl disable --now vitasim-captive.service >/dev/null 2>&1 || true
if command -v nft >/dev/null 2>&1; then
  nft list table inet vitasim_captive >/dev/null 2>&1 && nft delete table inet vitasim_captive || true
fi

# Port 80 wird jetzt über systemd-socket-proxyd direkt auf Node :3000 geleitet.
# Das ist robuster als eine NAT-Redirect-Regel und bleibt über Neustarts aktiv.
# WICHTIG bei wiederholten Updates: Wenn das Portal bereits benutzt wurde, kann
# vitasim-portal.service durch Socket-Aktivierung noch laufen. Ein direktes
# `restart` der Socket-Unit kann dann mit "Job failed" abbrechen. Deshalb
# stoppen wir zuerst Service UND Socket kontrolliert und starten danach nur den
# Socket neu. Die Service-Unit wird bei der nächsten HTTP-Anfrage aktiviert.
systemctl stop vitasim-portal.service >/dev/null 2>&1 || true
systemctl stop vitasim-portal.socket >/dev/null 2>&1 || true

cat > /etc/systemd/system/vitasim-portal.socket <<EOF_SOCKET
[Unit]
Description=Trainingsapp OST Andorf Captive Portal HTTP socket
After=vitasim-wlan.service
Requires=vitasim-wlan.service

[Socket]
ListenStream=0.0.0.0:80
NoDelay=true

[Install]
WantedBy=sockets.target
EOF_SOCKET

cat > /etc/systemd/system/vitasim-portal.service <<EOF_SERVICE
[Unit]
Description=Trainingsapp OST Andorf HTTP proxy to Node
Requires=vitasim.service
After=vitasim.service

[Service]
ExecStart=${PROXY_BIN} 127.0.0.1:${APP_PORT}
PrivateTmp=true
EOF_SERVICE

systemctl daemon-reload
systemctl enable vitasim-portal.socket

# Konfigurationen vor dem Neustart prüfen und bei Fehlern eine verständliche
# Diagnose ausgeben, statt nur die generische systemd-Meldung "Job failed".
if ! dnsmasq --test >/tmp/vitasim-dnsmasq-test.log 2>&1; then
  echo "FEHLER: dnsmasq-Konfiguration ist ungültig"
  cat /tmp/vitasim-dnsmasq-test.log || true
  exit 1
fi

if ! systemctl restart dnsmasq; then
  echo "FEHLER: dnsmasq konnte nicht gestartet werden"
  systemctl status dnsmasq --no-pager -l || true
  journalctl -u dnsmasq -n 30 --no-pager || true
  exit 1
fi

if ! systemctl restart vitasim.service; then
  echo "FEHLER: vitasim.service konnte nicht neu gestartet werden"
  systemctl status vitasim.service --no-pager -l || true
  journalctl -u vitasim.service -n 30 --no-pager || true
  exit 1
fi

if ! systemctl start vitasim-portal.socket; then
  echo "FEHLER: vitasim-portal.socket konnte nicht gestartet werden"
  systemctl status vitasim-portal.socket --no-pager -l || true
  systemctl status vitasim-portal.service --no-pager -l || true
  journalctl -u vitasim-portal.socket -u vitasim-portal.service -n 40 --no-pager || true
  ss -ltnp | grep -E '(:80|:3000)' || true
  exit 1
fi

sleep 1

echo "--- Captive-Portal Selbsttest ---"
if ! systemctl is-active --quiet dnsmasq; then
  echo "FEHLER: dnsmasq läuft nicht"
  systemctl status dnsmasq --no-pager || true
  exit 1
fi
if ! systemctl is-active --quiet vitasim-portal.socket; then
  echo "FEHLER: Port-80-Socket läuft nicht"
  systemctl status vitasim-portal.socket --no-pager || true
  exit 1
fi
curl -fsS "http://127.0.0.1:${APP_PORT}/api/health" >/dev/null || { echo "FEHLER: App auf Port ${APP_PORT} nicht erreichbar"; exit 1; }
HTTP_CODE="$(curl -sS -o /dev/null -w '%{http_code}' -H 'Host: connectivitycheck.gstatic.com' "http://${AP_IP}/generate_204" || true)"
if [[ "$HTTP_CODE" != "302" ]]; then
  echo "FEHLER: Android-Probe liefert HTTP ${HTTP_CODE:-keine Antwort} statt 302"
  ss -ltnp | grep -E '(:80|:3000)' || true
  exit 1
fi
APPLE_CODE="$(curl -sS -o /dev/null -w '%{http_code}' -H 'Host: captive.apple.com' "http://${AP_IP}/hotspot-detect.html" || true)"
# Beim Update kann zu diesem Zeitpunkt noch die vorherige App-Version unter
# /opt/vitasim/current laufen. Ältere Versionen antworten auf die Apple-Probe
# mit 302, die neue Version mit 200. Beides bestätigt, dass DNS + Port 80 +
# Proxy + Node-App korrekt erreichbar sind. Die exakte Apple-Antwort wird nach
# dem Versionswechsel durch die neue App bereitgestellt.
if [[ "$APPLE_CODE" != "200" && "$APPLE_CODE" != "302" ]]; then
  echo "FEHLER: Apple-Probe liefert HTTP ${APPLE_CODE:-keine Antwort}; erwartet 200 oder 302"
  exit 1
fi

# Web-Update-Helfer mitinstallieren, damit nach diesem einmaligen PC-Update
# künftige Releases direkt über die Ausbilderansicht eingespielt werden können.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
if [[ -x "$APP_ROOT/pi/scripts/setup-web-update.sh" ]]; then
  bash "$APP_ROOT/pi/scripts/setup-web-update.sh" "$APP_ROOT"
fi

echo "Captive Portal aktiviert und lokal geprüft."
echo "Portal: http://${AP_IP}/"
echo "Android-Probe: HTTP ${HTTP_CODE}"
echo "Apple-Probe: HTTP ${APPLE_CODE} (200/302 sind beim Update gültig)"
echo "Hinweis: Ob ein Handy das Fenster automatisch öffnet, entscheidet weiterhin das jeweilige Betriebssystem."
