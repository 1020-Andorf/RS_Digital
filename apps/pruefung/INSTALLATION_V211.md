# RS Digital V2.1.1 – Installation und Benutzerverwaltung

## Änderungen gegenüber V2.1

- Überschrift der globalen Benutzerverwaltung ohne die Nummer „5“.
- Bereich „Administrator-Freigaben“ und die alten Antrags-/Aktivierungswege wurden aus Oberfläche und API entfernt. Bereits in der Datenbank vorhandene Anträge werden nicht mehr verarbeitet; sie werden **nicht automatisch physisch gelöscht**.
- Dauerhafter Administratorzugriff wird weiterhin ausschließlich in der globalen Benutzerliste mit „Dauerhaft als Admin freigeben“ durch einen bereits angemeldeten Admin vergeben. Die Berechtigung gilt für alle Prüfungstermine.
- „Kürzel ändern“ bei **allen** Konten einschließlich dauerhafter Administratoren. Änderungen werden auditiert, ohne die Adminberechtigung zu verändern.
- „Löschen“ für andere Benutzer; eigene Konten und der letzte aktive Administrator sind geschützt. Das Konto wird für die Anmeldung deaktiviert, aus der globalen Liste ausgeblendet und dessen Kontostammdaten werden im Benutzerdatensatz anonymisiert. Die zugrundeliegende Datenbankzeile und historische Prüfungs-/Auditverweise bleiben bestehen. Deshalb ist dieser Vorgang keine vollständige datenschutzrechtliche Löschung.
- Mobil: seitliches Überlaufen und unnötiger unterer Dokumentabstand reduziert; elastisches Overscroll wo vom Browser unterstützt deaktiviert.

## Installation unter Windows (PowerShell / VS Code)

**Wichtig:** Anders als bei V2.1 ist **eine neue D1-Migration** (`0015_v211_users.sql`) erforderlich.

1. Bestehenden V2.1-Projektordner sichern und dieses Paket in einen **neuen** Ordner entpacken.
2. Die funktionierende `wrangler.jsonc` aus dem V2.1-Ordner in den neuen Ordner kopieren. Die Beispieldatei `wrangler.example.jsonc` ersetzt sie nicht.
3. Im neuen Projektordner VS Code / Terminal öffnen und ausführen:

   ```powershell
   npm.cmd install
   npm.cmd run check
   npm.cmd run build
   ```

   **Nur fortfahren, wenn alle Befehle ohne Fehler abgeschlossen sind.**

4. Datenbank sichern (nur die beabsichtigte Testdatenbank verwenden):

   ```powershell
   npx.cmd wrangler d1 export rs-digital-test --remote --output=./backup-before-v211.sql
   ```

5. Offene Migrationen prüfen:

   ```powershell
   npx.cmd wrangler d1 migrations list rs-digital-test --remote
   ```

   Wenn V2.1 bereits ordnungsgemäß installiert ist, sollte **nur `0015_v211_users.sql`** offen sein. Ist das nicht der Fall, stoppen und die Migrationshistorie überprüfen.

6. Migration auf die Testdatenbank anwenden und anschließend bereitstellen:

   ```powershell
   npx.cmd wrangler d1 migrations apply rs-digital-test --remote
   npm.cmd run deploy
   ```

7. Browser mit **Strg + F5** aktualisieren. Auf Mobilgeräten Seite vollständig neu laden oder Website-Daten-Cache löschen.

## Bedienung

- **Kürzel ändern:** Startseite → Benutzerverwaltung → gewünschtes Konto → „Kürzel ändern“ → neues Kürzel eintragen.
- **Benutzer löschen:** Startseite → Benutzerverwaltung → gewünschtes Konto → „Löschen“ → Bestätigungsdialog. Der Benutzer ist danach nicht mehr anmeldbar, auch wenn Cloudflare Access die E-Mail noch zulässt.
- **Cloudflare Access:** Entferne die E-Mail-Adresse eines entfernten Nutzers bei Bedarf zusätzlich aus der individuellen Access-Allow-Regel, sofern sie dort einzeln aufgeführt ist. Verwende keine pauschale Allow-Regel.
- **Zweiter Admin:** Benutzer zunächst normal anlegen, E-Mail bei Cloudflare Access erlauben, dann „Dauerhaft als Admin freigeben“. Nach E-Mail-Einmalcode-Anmeldung sind die Adminrechte automatisch aktiv; keine separate App-PIN erforderlich.

## Datenschutz und Betrieb

Löschvorgänge erhalten historische verknüpfte Prüfungs- und Auditdaten; ein vollständiges Löschkonzept muss unabhängig davon mit der verantwortlichen Organisation vereinbart werden. Die Anwendung ist weiterhin eine Testversion und vor Echtdaten-Einsatz technisch und rechtlich zu überprüfen.

## Prüfstatus

Die Quelldateien wurden auf JavaScript-Syntax geprüft, bestehende Migrations-/Regressionstests wurden ausgeführt. Ein kompletter npm-Build kann in der Erstellungsumgebung ohne Paketzugriff ggf. nicht durchgeführt werden; die Installation muss vor Deployment auf deinem Rechner erfolgreich durchlaufen.
