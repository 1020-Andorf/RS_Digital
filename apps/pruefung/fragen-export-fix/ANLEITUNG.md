# Separater Fragenkatalog-Worker – Exportreparatur

Diese `src.js` ist aus dem vom Benutzer hochgeladenen **rs_pruefungsfragen-main.zip**, nur die Verarbeitung von `/api/export` ist geändert: Fragen werden zu je 35 geladen.

**Wichtig:** Der HTTP-500-Fehler kann auch an einer fehlenden/inkompatiblen D1-Tabelle oder an fehlenden Migrationsschritten liegen. Vor dem Deploy: `npx.cmd wrangler tail` im Originalprojekt ausführen, Export aufrufen, Logfehler prüfen.

Vorher Backup des originalen Quellcodes und der **separaten Fragen-D1-Datenbank** anlegen. Dann ausschließlich im Fragenprojekt `src.js` ersetzen und dort den Original-Worker deployen. Die `wrangler.jsonc` / Datenbankbindung des Fragenprojekts muss unverändert bleiben. **Nicht den rs-digital-test Worker überschreiben.**

Wenn es weiterhin 500 gibt, die genaue Logmeldung prüfen. Keine Zugangsdaten oder Secrets schicken.

### Wichtiger Befund im hochgeladenen Quellcode
Die mitgelieferte ursprüngliche `0001_init.sql` legt nur `questions`, `answer_blocks` und `login_attempts` an. Der aktuelle `src.js` greift beim Export aber zusätzlich auf `question_details` und `question_media` zu. Fehlen diese Tabellen auch in der laufenden Datenbank, ist ein HTTP-500-Fehler zu erwarten. Die Datei `0003_export_schema.sql` enthält `CREATE TABLE IF NOT EXISTS` für beide Tabellen. **Bitte vor Ausführung mit einem Datenbank-Schema-Check prüfen, ob die Tabellen fehlen und ob bereits ein anderer Datenbankmigrationsstand existiert.** Falls sie fehlen, die Datei im Ordner `migrations/` des **Original-Fragenprojekts** unter neuem, noch freiem Migrationsnamen ablegen und die Migration ausschließlich auf dessen D1-Datenbank anwenden. Die Frage- und Antwortdaten in bereits bestehenden Tabellen bleiben erhalten.
