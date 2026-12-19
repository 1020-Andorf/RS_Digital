# VitaSim Cloud – Phase 1 (Pilot)

Separater Cloudflare Worker mit statischem Testfrontend und zwei SQLite Durable Objects.
Der bestehende VitaSim-Server, die RS-Digital-Pages-Version und die anderen Module
bleiben unverändert. Dies ist ein Funktionstest, keine produktionsreife Migration.

## Lokal starten (Windows/PowerShell)

Voraussetzungen: Node.js 24 LTS (inkl. npm), Git, Internet für den ersten Wrangler-Download.
Optional für BLE: Python 3.11+ mit Windows-Bluetooth und den vorhandenen ESP32-Simulatoren.
Im Repository-Hauptverzeichnis:

```powershell
cd apps/vitasim/cloud
node generate-secrets.mjs
node --test tests/*.test.mjs
npx wrangler@4 dev --config wrangler.cloud.jsonc
```

Die vom Terminal gezeigte URL in Edge oder Chrome öffnen (üblicherweise http://localhost:8787).
Falls ein Browser das Secure-Cookie bei HTTP blockiert, Wrangler mit zusätzlichem
`--local-protocol https` starten und die lokale HTTPS-Adresse verwenden.

`pilot-secrets.local.json` in einem lokalen Editor öffnen. Für Raum 1 Ausbilder:
ROOM1_CONTROL. Für Monitor: ROOM1_MONITOR. Für BLE: ROOM1_BLE; analog für Raum 2.
Diese zufälligen Codes und SESSION_SECRET nicht in Git, Chats, Screenshots oder URLs teilen.
Die beiden lokalen Secret-Dateien sind gitignoriert. Zur Weitergabe nur den jeweils
notwendigen Monitor- oder BLE-Code auf sicherem Weg benutzen.

## Abnahmetest

1. Zwei getrennte Browserprofile oder zwei unterschiedliche Browser verwenden,
   denn ein Browserprofil hat pro Raum nur eine Rolle.
2. Raum 1 als Ausbilder betreten, Fall laden und starten.
3. Raum 1 als Monitor betreten: zunächst keine Werte; am Ausbilder einzelne Werte freigeben.
4. Parameter ändern, Zeitverlauf starten, Pause und Fortsetzen testen.
5. Im Raum 2 einen anderen Fall starten; Raum 1 darf sich nicht ändern.
6. Fiktive Notiz schreiben: nur Ausbilder sieht sie. Beenden; Monitor zeigt Striche.
7. Wrangler stoppen und neu starten: gespeicherter Zustand sollte wieder erscheinen.
8. BLE: bei laufendem Worker START-CONNECTOR-WINDOWS.bat öffnen,
   URL, Raum und BLE-Code eingeben, passende eigene Geräte auswählen.
   Zuerst ein Gerät, dann mehrere testen. Freigegebene Parameter werden übertragen.
   Strg+C beendet den Connector. Verbindungsausfall testen; Verhalten der Hardware prüfen.

## Cloudflare – erst nach lokalem Test

Nur mit dem bestehenden Workers-Free-Tarif (kein kostenpflichtiges Upgrade).
Einmaliges separates Pilot-Deployment; verändert die Pages-Anwendung nicht:

```powershell
npx wrangler@4 login
npx wrangler@4 deploy --config wrangler.cloud.jsonc
npx wrangler@4 secret bulk pilot-secrets.local.json --config wrangler.cloud.jsonc
```

Die angezeigte Worker-URL in Edge/Chrome auf verschiedenen Geräten öffnen.
Ohne vollständige Secrets ist die API gesperrt. Die Codes sind Pilotzugänge,
keine personenbezogene Benutzerverwaltung. Kein produktiver Einsatz, nur fiktive Fälle.
Im Dashboard Workers & Pages und Durable Objects auf Free-Tarif und Nutzung kontrollieren.

## Umfang und Architektur

- Zwei feste Raum-IDs, je ein separat persistierter Snapshot. Kein öffentlicher Raumwechsel
  ohne eigenen Code. 16 WebSockets pro Raum als Pilotgrenze.
- HTTP nur für Anmeldung, Snapshot, Fallliste und Bedienbefehle; WebSocket nur für Zustandsereignisse.
- Vitalverläufe lokal anhand von Start-/Zielwerten, Kurve und Zeit berechnet:
  keine sekündlichen Backend-Polls und keine sekündlichen Datenbankwrites.
- Die Trainingszeit ist auf vier Stunden reale Zeit ab Start begrenzt, auch bei Pause.
  Anmeldung läuft ebenfalls nach vier Stunden ab; bei einem später gestarteten Training
  ggf. erneut anmelden. Keine automatischen serverseitigen Timer, um Leerlauf zu vermeiden.
- Sieben vorhandene JSON-Vorlagen und bestehende Kurvenfunktion übernommen.
  Sichtbarkeit, Vitalwertänderungen, manuelle Verläufe, Notizen, Start/Pause/Fortsetzen/Stop.
- Windows-Connector übernimmt die vorhandene V1 BLE-Datenkodierung und GATT-UUID
  aus pi/ble/ble_bridge.py. Er schreibt nur geänderte Nutzdaten über den lokalen Bluetoothadapter.
  Nach Verbindungsfehler Beenden und neu starten; Ausgabe auf ESP32 muss getestet werden.
- Nicht enthalten: bestehendes vollständiges VitaSim-Frontend, EKG, automatisierte Szenarien,
  Smart Training, Fall-Editor, dauerhafte Trainingsarchive, SSO, Rechteverwaltung und Offline-Synchronisation.
  Notizen werden beim Laden eines neuen Falls im selben Raum überschrieben.
- Der Pi bleibt bis zur erfolgreichen Abnahme die verlässliche Rückfalllösung.
  Bei Internetverlust ist dieser Pilot nicht als vollwertiges Offline-Training geeignet.
- Die Node-Tests simulieren das DO-Speichermodell und testen API/Authentifizierung.
  Ein tatsächlicher Wrangler-WebSocket-/Hibernationstest, Cloudflare-Deployment,
  Vier-Stunden-Dauertest und Windows-Hardwaretest sind noch erforderlich.

## Phase 3 – Original-Fernbedienung (Migrationsvorschau)

`node prepare-training.mjs` erzeugt zusätzlich `public/training/remote.html`
aus VitaSim 3.20.44. Nach Anmeldung als Ausbilder in der Cloud-Pilotansicht
den Link „Original VitaSim-Fernbedienung öffnen“ wählen. Die Fallbibliothek
führt Szenariofälle ebenfalls dorthin. Die Pilotansicht bleibt als Rückfall
und für Checklisten, Algorithmusfälle und Archiv verfügbar.

- Originale Vitalwertkarten, Regler, Fallvorschau, Fallereignisse, Maßnahmen,
  chronologische Dokumentation und persönliche Beobachtungsspalte.
- WebSocket-Adapter statt SSE/Pi-Polling; Lesen aus lokalem Live-Snapshot,
  versionierte Cloud-Befehle, keine Schreiboperation ohne Live-Verbindung.
- Blutdruckwerte werden in einem einzigen Befehl aktualisiert; Freigabe und
  Werte gehen wie bisher an den vorhandenen Windows-BLE-Connector.
- Normale Maßnahmen werden gespeichert; „bearbeiten“ aktualisiert den
  letzten Eintrag, „erneut dokumentieren“ hängt einen Eintrag an.
- Zusatznotizen sind im Cloud-Archiv; das persönliche Beobachtungsraster
  bleibt im jeweiligen Browser, pro Trainingsraum getrennt. Lokales Löschen
  löscht keine Cloud-Notizen.
- Nicht migriert: grafische Nachbesprechung, CPR/ROSC, vollständige PO/GO-
  Prüfungsbewertung, Pi-Gerätemanager, NFS-Monitor, externe Bild-/Soundgeräte,
  komplexe Maßnahmenreaktionen. Fallbilder in der Vorschau, Sound lokal.
  Der Original-Remote führt Algorithmusfälle zur Pilotansicht zurück.
- Keine neue Cloudflare-Konfiguration, keine neuen Zugangscodes erforderlich.
  Vor Deployment bitte lokal mit zwei Browserprofilen und BLE-Geräten prüfen.
  Automatisierte Tests prüfen Modell, API und Adapter, keine Browserabnahme.
