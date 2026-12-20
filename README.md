# RS Digital

Gemeinsame Ausbildungsplattform: Portal, VitaSim, Wissen und Prüfung. Ein aktives Repository (`1020-Andorf/RS_Digital`), ein zentraler Cloudflare Worker (`rs-digital-platform`). Nur fiktive Simulationsdaten verwenden.

## Entwicklung: Wo ändere ich was?

| Bereich | Aktive Quelldateien |
|---|---|
| Hauptportal und Navigation | `apps/platform/public/` |
| VitaSim Einstieg | `apps/vitasim/cloud/public/` (außer generiertem training/) |
| VitaSim Original-UI (Bibliothek, Editor, Fernbedienung) | `apps/vitasim/app/public/` plus Cloud-Adapter `apps/vitasim/cloud/training/` und Generator `apps/vitasim/cloud/prepare-training.mjs` |
| VitaSim Backend | `apps/vitasim/cloud/src/` |
| BLE Windows | `apps/vitasim/cloud/connector/` und START-CONNECTOR-*.bat |
| Wissen UI | `apps/wissen/` (HTML, portal.js/css, academy.js/css, assets) |
| Wissen Backend | `apps/wissen/worker/`, SQL in `apps/wissen/migrations/` |
| Prüfung UI | `apps/pruefung/client/app.js`, `apps/pruefung/public/index.html`, `apps/pruefung/public/style.css` |
| Prüfung Backend | `apps/pruefung/src/`, SQL in `apps/pruefung/migrations/` |
| Plattform-Routing und Build | `apps/platform/src/`, `apps/platform/prepare.mjs` |
| Hardware-Firmware | `hardware/esp32/` |

Nicht direkt bearbeiten: `apps/platform/dist/`, `apps/vitasim/cloud/public/training/`, `apps/pruefung/public/app.js` (generiert).

## Betrieb

[Zentrale Plattform: Build, Test, Deployment, Altbestand](apps/platform/README.md).

- Öffentlich: Hauptportal und Wissen. Redaktion geschützt.
- VitaSim: Zahlencode, zwei getrennte Räume, lokale BLE-Anbindung.
- Prüfung: persönlicher Access-Login, vorhandene Benutzer und Zuteilungen.
- Live-Daten in D1 `rs-digital-test`, D1 `rs-digital-wissen` und dem migrierten Durable Object `TrainingRoom`. Keine Datenbanken löschen, wenn alte Worker entfernt werden.
- HTML/CSS/JS und vorhandene Wissensmedien liegen in Git; neue redaktionelle Live-Inhalte, Revisionen und Uploads in D1.
- `apps/portal`, `preview.js`, alte Pi-Laufzeit und ältere Dokumente sind historische Referenzen, kein produktiver Deployment-Pfad. Teile der Pi-UI werden weiterhin im Cloud-Build benötigt.

Historische Migration: [CONSOLIDATION.md](apps/platform/CONSOLIDATION.md). Nicht erneut ausführen.
