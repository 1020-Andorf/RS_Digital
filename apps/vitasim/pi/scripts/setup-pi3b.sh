#!/usr/bin/env bash
set -euo pipefail
if [[ $EUID -ne 0 ]]; then echo "Bitte mit sudo starten"; exit 1; fi
SRC_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
APP_USER="${SUDO_USER:-pi}"
SSID="${VITASIM_SSID:-VitaSim}"
PASSWORD="${VITASIM_WIFI_PASSWORD:-VitaSim-Training}"
COUNTRY="${VITASIM_WIFI_COUNTRY:-AT}"
BASE=/opt/vitasim
VERSION=$(grep -o 'APP_VERSION="[^"]*' "$SRC_DIR/app/server.js" | head -1 | cut -d'"' -f2)
[[ -n "$VERSION" ]] || VERSION="2.2.19-integrated-controls"
RELEASE="$BASE/releases/$VERSION"

apt-get update
apt-get install -y nodejs npm python3 python3-venv python3-pip bluez network-manager rsync unzip curl hostapd dnsmasq nftables iw rfkill alsa-utils ffmpeg qrencode
# Optionaler A2DP-Stack für headless Bluetooth-Soundboxen. Auf Images ohne Paket bleibt Browser-Audio als Fallback erhalten.
apt-get install -y bluez-alsa-utils >/dev/null 2>&1 || true
systemctl enable --now bluetooth NetworkManager
systemctl enable --now bluealsa.service >/dev/null 2>&1 || true
rfkill unblock wifi || true
rfkill unblock bluetooth || true

mkdir -p "$BASE/releases" "$BASE/data"
rsync -a --delete --exclude data --exclude .venv "$SRC_DIR/" "$RELEASE/"
for d in presets scenarios case-images case-sounds; do
  mkdir -p "$BASE/data/$d"
  if [[ -z "$(ls -A "$BASE/data/$d" 2>/dev/null)" ]]; then rsync -a "$SRC_DIR/data/$d/" "$BASE/data/$d/"; fi
done
mkdir -p "$BASE/data/recordings" "$BASE/data/backups/presets" "$BASE/data/backups/full" "$BASE/data/config"
ln -sfn "$RELEASE" "$BASE/current"

if [[ ! -d "$BASE/.venv" ]]; then python3 -m venv "$BASE/.venv"; fi
"$BASE/.venv/bin/pip" install --upgrade pip bleak

# Dedicated VitaSim AP: NetworkManager keeps eth0, but must not manage wlan0.
mkdir -p /etc/NetworkManager/conf.d
printf '%s\n' '[keyfile]' 'unmanaged-devices=interface-name:wlan0' > /etc/NetworkManager/conf.d/vitasim-wlan.conf
nmcli connection delete vitasim-hotspot >/dev/null 2>&1 || true
nmcli device set wlan0 managed no >/dev/null 2>&1 || true

# Static AP address after NetworkManager has initialized.
cat > /etc/systemd/system/vitasim-wlan.service <<'EOF'
[Unit]
Description=VitaSim wlan0 static address
Before=hostapd.service dnsmasq.service
After=NetworkManager.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStartPre=/usr/sbin/rfkill unblock wifi
ExecStart=/usr/sbin/ip link set wlan0 up
ExecStart=/usr/sbin/ip addr flush dev wlan0
ExecStart=/usr/sbin/ip addr add 10.42.0.1/24 dev wlan0
ExecStop=/usr/sbin/ip addr flush dev wlan0

[Install]
WantedBy=multi-user.target
EOF

# WPA2 access point. hostapd is used because this is reliable on Pi 3B/Trixie.
mkdir -p /etc/hostapd
cat > /etc/hostapd/hostapd.conf <<EOF
interface=wlan0
driver=nl80211
ssid=$SSID
hw_mode=g
channel=6
country_code=$COUNTRY
ieee80211d=1

wpa=2
wpa_passphrase=$PASSWORD
wpa_key_mgmt=WPA-PSK
rsn_pairwise=CCMP
EOF
systemctl unmask hostapd || true

# DHCP + captive-portal DNS. bind-dynamic tolerates wlan0 appearing later during boot.
mkdir -p /etc/dnsmasq.d /etc/systemd/system/dnsmasq.service.d
cat > /etc/dnsmasq.d/vitasim.conf <<'EOF'
interface=wlan0
bind-dynamic
port=53
address=/#/10.42.0.1
dhcp-range=10.42.0.10,10.42.0.100,255.255.255.0,12h
dhcp-option=3,10.42.0.1
dhcp-option=6,10.42.0.1
domain=vitasim
log-dhcp
EOF
cat > /etc/systemd/system/dnsmasq.service.d/vitasim.conf <<'EOF'
[Unit]
Requires=vitasim-wlan.service
After=vitasim-wlan.service hostapd.service
EOF

sed -e "s|__APP_DIR__|$BASE/current|g" -e "s|__APP_USER__|$APP_USER|g" "$RELEASE/pi/systemd/vitasim.service.template" > /etc/systemd/system/vitasim.service
chown -R "$APP_USER":"$APP_USER" "$BASE"
usermod -a -G bluetooth "$APP_USER" || true

systemctl daemon-reload
systemctl enable vitasim-wlan.service hostapd dnsmasq vitasim.service
systemctl restart vitasim-wlan.service
systemctl restart hostapd
systemctl restart dnsmasq
systemctl restart vitasim.service

# Enable captive portal HTTP redirection and DNS behavior.
bash "$RELEASE/pi/scripts/setup-captive-portal.sh"

curl -fsS http://127.0.0.1:3000/api/health >/dev/null

echo "Fertig. WLAN: $SSID"
echo "Ausbilder: http://10.42.0.1:3000/control"
echo "RS-Monitor: http://10.42.0.1:3000/display"

# Web-Update für spätere Updates aus der Ausbilderansicht einrichten.
if [[ -x "$RELEASE/pi/scripts/setup-web-update.sh" ]]; then
  bash "$RELEASE/pi/scripts/setup-web-update.sh" "$RELEASE"
fi
