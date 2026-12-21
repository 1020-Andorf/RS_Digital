> **Historische Modul-/Migrationsanleitung:** Produktives Deployment nur noch über `apps/platform/wrangler.platform.local.jsonc`. Alte Deployment- und Importbefehle nicht erneut ausführen. Aktueller Ablauf: [Plattform-Anleitung](../platform/README.md).

# VitaSim – Migrationsstand 1 (interne Vorschau)
Basis: VitaSim V3.20.44. Separates Paket, ursprüngliche Pi-Installation unverändert.
Nur für Trainingssimulation, nicht für echte Patientendaten oder medizinische Geräte.

## A. Windows lokal testen (ohne Pi)
Voraussetzungen: aktuelles Node.js LTS, Python 3 mit py-Launcher, BLE-fähiger PC.
START-WINDOWS-BLE.bat starten. Erstmalig wird Bleak in .venv eingerichtet.
Browser: http://localhost:3000. Geräte wie bisher verbinden.
Der Starter bindet absichtlich nur an localhost. Für mehrere Geräte im isolierten
Trainings-WLAN kann VITASIM_BIND_HOST im Starter auf die lokale LAN-IP geändert
werden; Firewall entsprechend begrenzen. Nicht als öffentliche Webapp verwenden.

## B. Remote-Connector im internen Test
Server (Linux / Windows): zufälligen Token mit mindestens 32 Zeichen erzeugen,
z.B. node -e "console.log(require('crypto').randomBytes(32).toString('hex'))".
Token nicht in Git einchecken.
VITASIM_BLE_MODE=remote, VITASIM_CONNECTOR_TOKEN=<Token>,
VITASIM_CLOUD_PREVIEW=1 sowie VITASIM_BIND_HOST=127.0.0.1 setzen.
VITASIM_ADMIN_PIN und SKILLTRAINING_PIN individuell setzen.
Server mit node app/server.js starten.
Alternativ compose.yaml verwenden, Variablen in lokaler Umgebung setzen.
Der Docker-Host-Port bindet ausschließlich an localhost.
Persistente Datenbank hier weiterhin JSON im Docker-Volume.
Vor Migration echter Pi-Daten: Backup des vollständigen VITASIM_DATA_DIR erstellen,
Testimport separat durchführen. Die ZIP enthält nur den mitgelieferten Datenstand.

Auf dem Windows-BLE-PC in einer Eingabeaufforderung:
  set VITASIM_SERVER=https://<interne-test-domain>
  set VITASIM_CONNECTOR_TOKEN=<derselbe Token>
  START-CONNECTOR-LOKAL-WINDOWS.bat  # nur alter lokaler Pi-Server

Der Connector akzeptiert ausschließlich HTTPS bzw. HTTP auf localhost.
Für einen Test auf demselben PC VITASIM_SERVER=http://127.0.0.1:3000 setzen.
Remote-Connector kommuniziert über authentifizierte HTTPS-POST-Abfragen,
ohne eingehenden Port auf dem Windows-PC. Vorhandenes BLE-Protokoll bleibt gleich.
Für einen echten Serverzugang fehlen noch Reverse-Proxy/SSO und sitzungsbezogene
API-Autorisierung. Nicht ungeschützt ins Internet stellen.
Eine Connector-Instanz pro VitaSim-Prozess; keine parallelen Trainingsräume bisher.
Linux-Bluetooth-Audio, QR-Tools und Pi-Captive-Portal sind nicht migriert.
Cloud-Preview deaktiviert Pi-Webupdates; ein öffentliches Deployment ist nicht enthalten.

## Tests
node scripts/data-preflight.js
node scripts/regression-test.js
node scripts/refactor-smoke-test.js
node scripts/remote-ble-test.js

Tests verwenden Mocks; echtes Windows-BLE und alle vier Geräte, Netzwerkunterbrechung,
Latenz und den längeren Parallelbetrieb bitte separat testen.
Für den zentralen Cloud-Connector kann GitHub Actions eine eigenständige Windows-EXE bauen (siehe apps/platform/README.md). Der alte lokale Pi-Connector bleibt davon unberührt.
Die beiden anderen Webapps sowie Rollen, Login und Raumtrennung folgen nach
Bereitstellung der Quelldateien und Festlegung des Zielbetriebs.
