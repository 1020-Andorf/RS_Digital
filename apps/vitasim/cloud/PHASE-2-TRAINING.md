> **Historische Modul-/Migrationsanleitung:** Produktives Deployment nur noch über `apps/platform/wrangler.platform.local.jsonc`. Alte Deployment- und Importbefehle nicht erneut ausführen. Aktueller Ablauf: [Plattform-Anleitung](../../platform/README.md).

# VitaSim Cloud – Phase 2 Training (ohne NFS-Monitor)

Dieses Update baut direkt auf Phase 1 auf. Das frühere Monitor-Update 2A wird nicht benötigt.
Originaldateien der Pi-Anwendung, der Windows-Connector (auch lokale Korrekturen) und
bestehende Zugangscodes bleiben unverändert. Nur der einfache Monitor aus Phase 1 bleibt
als Rückfalllösung. Der Cloudflare-Worker-Name und die SQLite-Durable-Object-Bindung bleiben gleich.

## Update installieren

Im bestehenden Entwicklungsbranch feature/vitasim-cloud aus dem Repository-Hauptverzeichnis:

```powershell
Set-Location (git rev-parse --show-toplevel)
git status
Expand-Archive "$HOME\Downloads\VitaSim-Cloud-Phase-2-Training.zip" -DestinationPath . -Force
Test-Path apps/vitasim/cloud/prepare-training.mjs
cd apps/vitasim/cloud
node prepare-training.mjs
node --test tests/*.test.mjs
npx wrangler@4 dev --config wrangler.cloud.jsonc
```

Die ZIP enthält nur geänderte und neue Dateien, nicht das vollständige Repository.
Vor dem Entpacken lokale eigene Änderungen committen. Kein Secrets-Upload nötig.
Der Build generiert die Fallbibliothek und den vorhandenen Offline-Falleditor
aus den Originaldateien in public/training. Diese generierten Dateien sind
gitignoriert. Wrangler führt diesen Schritt ebenfalls automatisch aus.
Keine Pi-Datei wird geändert.

## Abnahmetest

1. Als Ausbilder anmelden. Link "Original-Fallbibliothek und Falleditor" öffnen.
2. Sieben Ausgangsfälle sehen; Such-/Kategorie-/Variantenfilter prüfen.
3. Bestehenden Fall duplizieren, im Originaleditor bearbeiten, speichern.
   Neue Variante, Fallereignis, SAMPLE/OPQRST, 3S und Kategorie ausprobieren.
4. In einem zweiten Browserprofil in Raum 2 anmelden: derselbe Fall ist sichtbar.
5. Fall in Raum 1 über die Vorschau laden und im Cockpit starten. Vitalwerte
   freigeben, Ereignis auslösen und BLE-Anzeige kontrollieren.
6. Im Cockpit Maßnahmen (inkl. Zusatzfelder und PO/GO), Bewertung und Notizen
   dokumentieren. CPR-Fall mit Algorithmus-Checkliste testen.
7. Beenden, Archiv öffnen und JSON exportieren. Neuen Fall laden: Archiv bleibt erhalten.
8. Fall in der Bibliothek ändern, während ein Training läuft: das laufende Training
   verwendet unverändert seine beim Laden gespeicherte Fallkopie.
9. Wrangler neu starten: gespeicherte Fälle und Archive sollten bestehen bleiben.
10. Als Monitor anmelden: kein Zugriff auf Bibliothek, Doku oder Bewertungsdaten.

## Cloudflare-Deployment

Nach dem lokalen Test und außerhalb laufender Trainings:

```powershell
npx wrangler@4 deploy --config wrangler.cloud.jsonc
```

Keine neue Migration, keine neuen Zugangsdaten, kein Tarif-Upgrade erforderlich.
Die Fallbibliothek ist in einem separaten gemeinsamen SQLite Durable Object gespeichert,
die Trainings und Archive in den bisherigen beiden Raumobjekten. Lokale Daten sind
nicht automatisch identisch mit Online-Daten. Online importierte Fälle sichern/exportieren.
Free-Limits im Dashboard beobachten; keine Garantien für größere Datenmengen.

## Umfang und Grenzen

- Originalbibliothekskarten, CSS und Offline-Falleditor übernommen und für Cloud angepasst.
  Fallvorschau und Cloud-Speichern ergänzt. Die ursprüngliche große Online-Editoransicht
  in control.html ist weiterhin im Pi-Quellcode vorhanden; nicht 1:1 portiert.
- Vollständige JSON-Fallstruktur wird gespeichert; unbekannte Top-Level-Felder aus
  bearbeiteten Originalfällen erhalten. Geänderte Ereignisse und Varianten werden
  anhand der Namen zusammengeführt; Umbenennen kann ältere nicht editierbare
  Detailfelder verlieren. JSON-/VitaSim-Paketexport bleibt verfügbar.
- Shared Catalogue: 7 Bundled Presets, CRUD, Duplikat, Revisionen, Varianten,
  eingebettete PNG/JPEG/WebP und übliche Audioformate sowie die vorhandenen zwei
  Beispiel-SVGs. Maximal 3 MiB pro Cloud-Fallpaket einschließlich Medien,
  maximal 96 KiB Fallbeschreibung und 100 geänderte Fall-IDs. Größere Pakete
  bleiben lokal exportierbar und werden ausdrücklich abgelehnt. Kein R2-Tarif nötig.
- Pilot-Fernbedienung erweitert: Originalereigniskarten (sichtbare), Zielverläufe,
  Maßnahmenkatalog, Maßnahmenfilter, Details, PO/GO, globale Bewertungsunterpunkte,
  Algorithmus-Punkteraster, Zeitstempel, Notizen und JSON-Sitzungsarchiv.
  Die vollständige originale Fernbedienungsoberfläche und freie Simulation sind
  weiterhin nächste Migrationsschritte.
- Automatik: einmalige, unmittelbare reine Maßnahmenregeln; andere Regelarten
  (Zeit, Vitalwert, Event, Verzögerung, Wiederholung) werden gespeichert,
  aber noch nicht ausgeführt. Hinweis erscheint im Cockpit. Alte
  measureReactions-Definitionen bleiben erhalten, keine aktive Ausführung.
- Noch offen: vollständiger aktueller Online-Falleditor mit allen 3.20.44-Spezialfunktionen,
  Original-Ausbilderdesign, freie Simulation, komplexe Trigger, fallbezogene
  Bewertung, Debriefing-Grafiken, Verlaufsaufzeichnung, Medienrouting auf Geräte,
  Rollen-/Gerätehub, zentrale Konten. NFS-Monitor wird nicht weiter portiert.
- Nur fiktive Simulationsfälle und keine personenbezogenen Daten; die Pilot-Codes
  ersetzen keine spätere gemeinsame Rechteverwaltung. Keine öffentliche Veröffentlichung
  von Zugangsdaten oder Trainingsdaten.

11 Node-Tests und 2 originale Engine-Tests erfolgreich, Wrangler-Dry-Run erfolgreich.
Praktischer Browser-, Hardware-, Cloudflare- und Vier-Stunden-Test noch offen.
