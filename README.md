# RS Digital Plattform – Integrationsvorschau

Privates Monorepo für die drei bestehenden Module mit unabhängigen Laufzeiten. 
Kein produktives Deployment. Nur mit fiktiven Prüfungs- und Trainingsdaten testen.

| Modul | Stand | Laufzeit |
|---|---|---|
| apps/pruefung | RS Digital V2.1.1 | Cloudflare Workers + D1 + Access |
| apps/wissen | Wissenssammlung 1020 V7.5 | statisches Frontend + Worker |
| apps/vitasim | VitaSim V3.20.44 Migrationsvorschau | Node.js + optional Windows BLE-Connector |
| hardware/esp32 | 4 originale Sketches | Arduino ESP32-C3 |
| apps/portal | neuer gemeinsamer Einstieg | statisch |

## Lokale Vorschau
Node.js installieren, im Repository-Hauptordner `node preview.js` ausführen und
http://localhost:8080 öffnen. Die Vorschau bindet nur an localhost und erlaubt
keine Änderungen am produktiven Wissens-Repository. VitaSim startet separat
auf http://localhost:3000 mit Datenkopie in einem ignorierten Laufzeitordner.
Prüfungsmodul verweist in der Vorschau auf die vorhandene geschützte Testseite;
es wird nicht lokal gegen D1 ausgeführt. Es erfolgt kein Datenaustausch.

## GitHub
Neues **privates** Repository anlegen, keine vorhandenen Repositories überschreiben.
Details siehe [GitHub und Migration](docs/GITHUB-MIGRATION.md).

## Wichtige Grenzen
Die Versionen bleiben technisch eigenständig. Das Portal ist noch kein SSO und
kein sicherer Gateway. Keine produktive Cloud-Konfiguration oder DB-Dumps
enthalten. Bestehende Daten vor jeder Migration separat sichern. Rechte,
Datenschutz, Hardware, synchrone Trainingsräume und Deployments sind noch zu prüfen.

## Phase 8 – gemeinsame Plattform

Das öffentliche Portal mit getrennten VitaSim- und Prüfungszugängen liegt in
`apps/platform/`. Installation, vorhandene D1-/VitaSim-/Wissen-Anbindung und
Benutzerfreigaben siehe [Plattform-Anleitung](apps/platform/README.md).

## Zielarchitektur: genau ein Cloudflare Worker

Die Konsolidierung mit Datenübernahme und expliziter VitaSim-DO-Transfermigration ist in [apps/platform/CONSOLIDATION.md](apps/platform/CONSOLIDATION.md) beschrieben. Alte Deployments nicht löschen, bevor die Live-Abnahme abgeschlossen ist.
