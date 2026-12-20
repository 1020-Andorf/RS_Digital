> **Historische Modul-/Migrationsanleitung:** Produktives Deployment nur noch über `apps/platform/wrangler.platform.local.jsonc`. Alte Deployment- und Importbefehle nicht erneut ausführen. Aktueller Ablauf: [Plattform-Anleitung](../platform/README.md).

# Wissenssammlung 1020 – Version 7.5

Vollständiger bereinigter Repository-Stand auf Basis des bereitgestellten 7.4-Archivs. GitHub Pages: Hauptverzeichnis, Branch main. Kein neues Worker-Deployment erforderlich.

## Aktualisierung eines bestehenden Repositorys

1. Zuerst den **aktuellen** Repository-Stand sichern (inklusive `data/` und `assets/`). Seit dem bereitgestellten Archiv über den Worker gespeicherte Inhalte sind nicht automatisch im ZIP enthalten.
2. ZIP entpacken; die Dateien **innerhalb** von `literatur-1020-main` in das Repository-Hauptverzeichnis übernehmen. Beim Update eines laufenden Repositorys die vorhandenen `data/`, `assets/`, `config.js` und `worker/` nicht überschreiben. Neue Uploads und aktuelle JSON-Daten müssen erhalten bleiben.
3. Die unten genannten Altdateien im bestehenden Repository explizit löschen. Ein normaler GitHub-Upload löscht sie nicht automatisch. Andere unbekannte Dateien nicht ungeprüft entfernen.
4. Commit/Push und GitHub Pages prüfen. PIN, Speicherung und Upload anhand eines unkritischen Entwurfs testen.

## Entfernte Altdateien

- `BEREINIGUNG_591.md`
- `CODEBEREINIGUNG_592.md`
- `UPDATE_700.md`
- `UPDATE_710.md`
- `UPDATE_720.md`
- `UPDATE_730.md`
- `UPDATE_740.md`
- `aktuelles.html`
- `algorithmen.html`
- `dienstbesprechungen.html`
- `differential.html`
- `editor.html`
- `leitlinien.html`
- `literatur.html`
- `materialien.html`
- `simulation-faq.html`
- `simulation.html`
- `skilltraining.html`
- `termine.html`
- `themen-uebersicht.html`
- `themen.html`
- `training.html`

## Bewusst erhalten

Die gemeinsamen Skripte und Styles (`portal.js`, `portal.css`, `portal-data.js`, `knowledge-seed.js`, `diagnostic-theory.js`) stellen unter anderem den Editor, Fallbacks, PIN und Verwaltung bereit. Alle JSON-Sammlungen und Medien bleiben erhalten, auch wenn sie in der aktuellen Navigation nicht separat erscheinen. Der Worker verwendet mehrere dieser Sammlungen für Backups und Versionsverlauf. Alte Direktlinks zu den entfernten Seiten funktionieren nicht mehr; aktuelle Einstiegspunkte sind `index.html`, `wissen.html`, `praxisanleiter.html`, `lehrmeinung.html` und `administration.html`.

Öffentlich ausgelieferte JSON-Dateien können von Besuchern gelesen werden; keine vertraulichen Zugangsdaten oder Patientendaten veröffentlichen. Die PIN schützt die Bearbeitung, nicht die öffentliche Leseansicht.

## Prüfung

JavaScript-Syntaxprüfung und JSON-Validierung erfolgreich. 14 isolierte Browserprüfungen der Academy-Oberfläche mit eingebetteten Originaldaten und simulierter Schnittstelle erfolgreich (u. a. Icons, Filter, Kopfzeile, mobile Darstellung und vier Hauptansichten). Vollständiger URL-basierter Browsertest war durch die Testumgebung blockiert; produktive PIN-, Editor-, Speicher- und Upload-Funktionen wurden nicht erneut geprüft.
