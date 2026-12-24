# Aktuelle Entwicklungsbasis: Single Worker

Live: https://rs-digital-platform.simon-halas-sh.workers.dev/

Der Nutzer hat Portal, Wissen, Prüfung, VitaSim und die Datenmigration live bestätigt. Windows-POX-V2 wurde live erfolgreich getestet; weitere Geräte und Gesamtfreigabe sind offen. Dieses Cleanup verändert weder UI-Design noch Datenbanken oder Zugangscodes.

## Einmalig: bestehende erfolgreiche Konfiguration übernehmen

Aus apps/platform in PowerShell, **nur nach erfolgreichem DO-Transfer**:
```powershell
New-Item -ItemType Directory -Force ../../.runtime | Out-Null
Copy-Item wrangler.platform.local.jsonc ../../.runtime/wrangler.before-transfer.jsonc
Copy-Item wrangler.single-worker.local.jsonc wrangler.platform.local.jsonc
node scripts/check-deploy-config.mjs
```
Nicht die echte Config mit der Vorlage überschreiben. Die lokalen Dateien und Backups bleiben gitignoriert. Falls die Standarddatei bereits die finale geprüfte Konfiguration enthält, nicht erneut kopieren. Der ursprüngliche Transfer-Tag bleibt erhalten; keine neue DO-Klasse anlegen. Den alten Pilot-Worker nie erneut deployen. Erst nach erfolgreichem Test und privater Sicherung alte lokale Zwischenconfigs entfernen.

## Regelmäßiger Workflow (PowerShell)

Aus dem Git-Hauptverzeichnis:
```powershell
npm ci --prefix apps/pruefung
npm run build --prefix apps/pruefung
node --test apps/platform/tests/*.test.mjs
node --test apps/vitasim/cloud/tests/*.test.mjs
py apps/platform/tests/test_platform_schema.py
cd apps/platform
node scripts/check-deploy-config.mjs
npx wrangler@4 deploy --config wrangler.platform.local.jsonc --dry-run
npx wrangler@4 deploy --config wrangler.platform.local.jsonc
```

Der Konfigurationscheck überprüft Form und Ziel, nicht die tatsächlichen Cloud-Ressourcen. Das Deployment nutzt die vorhandenen D1-Bindings DB/WISSEN_DB, ROOMS und ASSETS; kein VitaSim-Service-Binding. Keine D1-Migrationsbefehle ohne konkrete neue Schemaänderung. Kein Secret in Git. /login bleibt die einzige persönliche Access-Anwendung des zentralen Workers; nicht den gesamten Host schützen.

## Cloudflare-Altbestand

Vor Freigabe prüfen: zentrale Seite ohne Login, Wissen und Redaktion inkl. Revisionen, persönliche Prüfung inkl. Zuteilungen und Logout, VitaSim PIN und beide Räume, Fälle, Archive, BLE mit echter Hardware. Alte R2/KV-Archive und Mailkonfiguration prüfen und sichern. Sicherungen privat außerhalb Git speichern.

| Ressource | Entscheidung |
|---|---|
| rs-digital-platform | behalten |
| D1 rs-digital-test und rs-digital-wissen | behalten |
| Durable Object TrainingRoom (Eigentümer rs-digital-platform prüfen) | behalten |
| zentrale Access-Anwendung /login | behalten |
| rs-digital-test **Worker** | nach Abnahme der Prüfung, Links und eventueller sonstiger Abhängigkeiten entfernen; D1 mit gleichem Namen behalten |
| bisheriger Wissen-Worker | nach Abnahme der Redaktion, Feedback, Medien und Backups entfernen; Namen im Dashboard prüfen |
| rs-digital-portal Pages | nach Prüfung alter Links deaktivieren/entfernen |
| rs-digital-vitasim-pilot | bis zum BLE-Hardwaretest behalten, nie neu deployen; erst nach bestätigtem Namespace-Eigentümer und Prüfung fremder Bindings entfernen |
| GitHub literatur-1020 | archivieren statt löschen; alte Revisionen liegen dort, nicht alle in D1 |

Alte Cloudflare-Git-Build-Verbindungen zuerst deaktivieren, damit alte Worker nicht erneut gebaut werden. Keine alten D1/DO/R2/KV/Access-Ressourcen pauschal löschen. Alte Codeordner vorläufig als Design- und Funktionsreferenz erhalten; der Cloud-Build liest tatsächlich Dateien aus der Pi-UI.

## Automatisches Deployment (optional, erst nach bewusstem Einschalten)

Die GitHub-Action deploy-platform.yml ist standardmäßig deaktiviert. GitHub-Repository Settings > Secrets and variables > Actions:
- Secret CLOUDFLARE_API_TOKEN: auf das eigene Konto begrenzter Token mit benötigten Worker-Deploy-Rechten (und nötigem Zugriff auf gebundene Ressourcen).
- Secret CLOUDFLARE_ACCOUNT_ID: Konto-ID.
- Secret PLATFORM_WRANGLER_CONFIG: Inhalt der **erfolgreichen** lokalen wrangler.platform.local.jsonc (keine Secrets darin).
- Variable RS_DEPLOY_ENABLED = true (erst nach Merge, Tests und Deaktivierung aller anderen automatischen Builds desselben Workers).

Die Action läuft nur auf main, baut/prüft alle integrierten Module, validiert die Konfiguration, führt einen Dry-Run und danach das Deployment aus. Es werden keine DB-Migrationen automatisch ausgeführt. Vor dem Einschalten sicherstellen, dass nur eine Deployment-Automatik aktiv ist. Nach dem Einschalten normale UI-Entwicklung auf Feature-Branches, Pull Request, Tests, Merge nach main. Änderungen an der Konfigurationsdatei müssen auch im Actions-Secret gepflegt werden. Eine fehlgeschlagene Action nicht mit einem parallelen Live-Deployment umgehen.

## Gemeinsame Anmeldung: Prüfung und Redaktion

Ein aktives Konto in app_users und eine zugelassene Access-E-Mail-Adresse sind Voraussetzung für persönliche Rechte. Migration 0020 übernimmt vorhandene Prüfungszugänge und aktive Redaktionsfreigaben aus platform_members in app_users.pruefung bzw. app_users.redaktion; aktive reine Redaktionskonten werden ohne Prüfungszugang übernommen. Gesperrte Konten bleiben gesperrt. Die terminbezogene Zuteilung (Praxisprüfer, Beobachter Vorbereitung, Kommission oder Leseberechtigung) bleibt in exam_user_assignments. Dauerhafte Administratoren behalten Prüfungs- und Verwaltungszugriff, Bearbeitung ist separat zu vergeben. Wissen, Praxisanleiter, Ausbildungsfortschritt und VitaSim-Fallbearbeitung verwenden dasselbe Redaktionsrecht. Der OST-Raumcode erlaubt Starten und Durchführen von Trainings, aber keine Änderungen der Fallbibliothek oder Archivlöschung. Redaktion benötigt persönlichen Login und für VitaSim zusätzlich den Raumcode. Der zentrale Wissens-Worker verwendet die geprüfte Plattform-Identität, nicht WISSEN_ADMIN_PIN_SHA256. Redaktion speichert in WISSEN_DB; vorhandene Versionen, Medien und Backups bleiben erhalten.

## Praxisanleiter und Mehrgeräte-Training
Praxisanleiter ist unter /praxisanleiter/ öffentlich, nutzt dieselbe Wissens-D1 und dieselbe Redaktion; alte /wissen/praxisanleiter.html-Links leiten mit Unterseitenparameter weiter. Übungschecklisten und guide bleiben in ihren bisherigen Sammlungen; Skilltraining nutzt skills, Ausbildungsliteratur wird aus vorhandenen Artikeln nach Themen gefiltert.
Im Windows-Raum-PC apps/vitasim/START-CONNECTOR-WINDOWS.bat (Cloud-Weiterleitung) oder apps/vitasim/START-CONNECTOR-GUI-WINDOWS.bat starten (zentrale HTTPS-Origin, Raum 1/2/3, dessen langer BLE-Code, lokale Geräte auswählen). Das Tablet öffnet die digitale Prüfung in Raum 1/2 oder meldet sich mit dem kurzen Zahlencode im OST Übungsraum (Raum 3) an. Mehrere Steuergeräte empfangen denselben Raumzustand; die Notizansicht speichert freie Texte zentral und zeigt Maßnahmen und Notizen live. Sie ist eine Ansicht für den Ausbilder-Zugang, keine neue Berechtigungsrolle oder exklusive Steuerungsübergabe. Das bisherige persönliche Beobachtungsraster bleibt lokal; alle tatsächlich gespeicherten Cloud-Notizen landen im Archiv. PC und Tablet brauchen Internet; die BLE-Geräte müssen in Reichweite des PC sein. Der bestehende Connector hat eine 4-Stunden-Sitzungsgrenze. Live-Abnahme mit echter Hardware weiterhin erforderlich.

## Zentrale Plattformverwaltung
Der Navigationspunkt Verwaltung (`/verwaltung/`) ist nur für aktive, dauerhafte Administratoren aus `app_users` verfügbar. Die bestehende Benutzerverwaltung (Anlegen, Kürzel, Sperren/Aktivieren, dauerhafte Administratorrechte, Löschen) befindet sich dort statt in der Digitalen RS Prüfung. Die bestehenden Benutzer-APIs und ihre Audit-/Schutzlogik bleiben erhalten; die Prüfung benutzt weiterhin die Benutzerliste für ihre terminbezogenen Zuteilungen. Cloudflare Access bleibt manuell: Nach dem Anlegen die E-Mail-Adresse in der bestehenden Allow-Policy für /login ergänzen. Prüfungszugang und Bearbeitungsrecht werden in der Benutzerverwaltung unabhängig gesetzt. Alte platform_members-Einträge dienen nur der Migration, nicht mehr als Berechtigungsquelle. Migration 0020 in DB vor dem Worker-Deployment ausführen; kein neuer Worker oder Identity Provider. Vorher D1-Sicherung und prüfungsfreies Wartungsfenster.

### Windows-EXE für das Cloud-BLE-Gateway
Der Workflow **BLE Connector – Windows EXE** baut nach Änderungen am Connector auf Windows x64 die eigenständige Anwendung und prüft ihren Start. In GitHub unter Actions den erfolgreichen Lauf öffnen, das Artefakt `RS-Ausbildung-BLE-Connector-Windows-x64` herunterladen, ZIP entpacken und `RS-Ausbildung-BLE-Connector.exe` starten. Auf dem Raum-PC sind weder Python noch pip erforderlich. Bluetooth LE, Internet und Windows 10/11 x64 sind weiterhin nötig. Die EXE ist nicht digital signiert; Windows kann deshalb eine Warnung anzeigen. Nur eigene vertrauenswürdige Builds verwenden. Der Quellcode und die bisherigen BAT-Dateien bleiben als Entwicklungs-/Fallback-Variante erhalten.

Zentrale HTTPS-Adresse und Raum wählen, langen BLE-Zugangscode des Raums eingeben (`ROOM1_BLE`, `ROOM2_BLE` bzw. `ROOM3_BLE`), Geräte suchen, passende Geräte anklicken und verbinden. Server, Raum und Geräteauswahl werden lokal je Server/Raum gemerkt. Optional speichert der Windows-Anmeldeinformationsmanager den Code pro Server/Raum; „Code vergessen“ entfernt ihn für diese Kombination. Keine Zugangsdaten in GitHub oder die EXE einbauen. Bei Verbindungsabbruch versucht die Anwendung innerhalb derselben vierstündigen Berechtigung erneut zu verbinden. Nach Ablauf muss bewusst neu verbunden werden. Der Raum-PC muss eingeschaltet bleiben; Tablet und PC brauchen Internet. Keine automatische Hardware-Auswahl nach Namen und kein Autostart. Echte BLE-Geräte müssen vor dem produktiven Training geprüft werden.

**Historisch: BLE Connector 1.1 – Wertübertragung (durch 1.3 ersetzt):** Die GATT-Schreibcharakteristik wird nach dem Verbinden geprüft. Bei Unterstützung von Write Without Response und ausreichender Paketgröße werden absolute Vitalwerte ohne GATT-Antwort geschrieben und spätestens alle drei Sekunden erneut gesendet. Sonst wird, sofern unterstützt, mit GATT-Antwort geschrieben. Die Pakete werden niemals aufgeteilt. Die lokale Erfolgsmeldung bedeutet nur, dass der Schreibaufruf abgeschlossen ist; den Empfang am Display prüfen. Das Protokoll unterscheidet Cloud-Live-Kanal, initialen Raumzustand und BLE-Schreibfehler inklusive Gerät und Timeout. Bei Abbruch erfolgt Wiederverbindung mit demselben Gerät und derselben Raumberechtigung. Firmware und Worker bleiben unverändert. Hardwaretest mit realen Geräten erforderlich.

**BLE Connector 1.2 – Live-Latenz:** WebSocket-Empfang läuft unabhängig von den BLE-Schreibvorgängen. Ein authentifizierter HTTPS-Leseabgleich (alle zwei Sekunden, ein Request gleichzeitig) liefert den zuletzt gültigen Raumzustand auch bei stockendem WebSocket; ältere Zustände werden anhand Version und Serverzeit verworfen. Pro Gerät wird nur der neueste Zustand übertragen, nicht eine Warteschlange veralteter Werte. Nach zehn Sekunden ohne gültigen Zustand trennt der Connector und versucht die Wiederverbindung. Der Log zeigt Cloud-Version/Quelle sowie simuliertes Datenpaket und Dauer des BLE-Aufrufs; diese Dauer ist keine Empfangsbestätigung des Displays. Der HTTPS-Abgleich verursacht zusätzliche Worker-/DO-Leseanfragen, solange der Connector verbunden ist. Für einen direkten Wertänderungstest Zeitverlauf in der Fernbedienung auf 0 s stellen.

**BLE Connector 1.3 – GATT-Rückstau:** Standardmäßig bestätigt der BLE-Empfänger jeden Schreibvorgang (Write With Response, maximal ein laufender Schreibvorgang je Gerät). Nach dem Abschluss werden frühestens nach 250 ms die neuesten geänderten Werte übertragen; unveränderte Pakete werden nicht periodisch wiederholt. Ein ausbleibender GATT-Reply führt nach fünf Sekunden zum Verbindungsfehler mit automatischem Wiederverbindungsversuch im GUI. Nur bei Bedarf ist der unbestätigte Kompatibilitätsmodus auswählbar (maximal ein Schreibvorgang pro Sekunde, keine Wiederholung unveränderter Pakete); dort kann der Treiber weiterhin intern puffern. Eine GATT-Antwort bestätigt die Annahme durch das BLE-Gerät, nicht die tatsächliche Anzeige. Für den Umstieg bisherigen Connector schließen und BLE-Geräte neu starten. Für den Hardwaretest Zeitverlauf 0 s wählen und mindestens 20 Wertänderungen über mehrere Minuten beobachten. Cloud-Worker und Firmware unverändert.

**BLE Connector 1.4 – lokaler Diagnosetest:** Außerhalb eines Trainings genau ein Simulationsgerät auswählen und „BLE-Test (ohne Cloud)“ starten. Der Test benötigt keinen Raumzugangscode, kommuniziert nicht mit dem Worker und sendet 20 unterschiedliche synthetische Werte mit mindestens zwei Sekunden Pause nach jedem Schreibaufruf. Jeder Aufruf wird mit Startzeit, Wert und Dauer protokolliert. Nach Timeout stoppt der Test ohne automatische Wiederholung und trennt das Gerät; bei normalem Ende wird die Anzeige zurückgesetzt. GATT-Bestätigung und tatsächliche Displayanzeige sind getrennt zu beurteilen. Dasselbe Gerät anschließend mit demselben Testmodus und einer anderen BLE-Schnittstelle vergleichen.


**Historisch: BLE Connector 1.5 – Windows Native / POX V2 (durch 2.0 ersetzt):** Die GUI hat eine neue
Auswahl der BLE-Anbindung: „Windows direkt · Durchsatzprofil“ (Voreinstellung
unter Windows), „Windows direkt · Standardprofil“ und die bisherige Bibliothek.
Der native WinRT-Adapter öffnet ausschließlich den VitaSim-Service ohne
Windows-Service-Cache, hält eine GATT-Sitzung, fordert auf unterstützten
Windows-11-Systemen ein ThroughputOptimized-Profil an und protokolliert
angeforderte Profilantwort, tatsächliches Linkintervall, Peripheral Latency,
Link-Timeout und ATT-MTU, sofern das OS sie bereitstellt. Windows kann die
Profilanfrage ablehnen oder mit anderen Anforderungen kombinieren. Das ist
keine Garantie einer fehlerfreien Funkstrecke. Native Handles und
Eventregistrierungen werden bei Verbindungstrennung freigegeben.

Zuerst mit bestehender Firmware „Bestätigt (V1)“ und dem nativen Durchsatzprofil
den lokalen Test durchführen. Falls nötig das Standardprofil vergleichen.
Beim POX kann der separate experimentelle V2-Sketch aus
`hardware/esp32/VitaSim_POX_V2` geflasht und „Anzeige bestätigt (POX V2)“ gewählt
werden. Nur dieses Gerät nutzt dann das neue quittierte Anwendungsprotokoll,
andere Gerätetypen bleiben auf V1. Details und Rückfallweg siehe
`hardware/esp32/README-GERAETE.md`. Keine Änderung am Worker, Cloud-Zugang,
Pi-Protokoll oder bestehenden Firmware-Sketch. Der alte unbestätigte
Schreibmodus ist nur noch für lokale Diagnosen auswählbar. Windows- und
Hardwareabnahme weiterhin erforderlich.


**BLE Connector 2.0 – konsolidierte GUI:** Im Normalbetrieb gibt es keine
Auswahl der BLE-Anbindung oder des Schreibmodus. Die erfolgreiche
Bleak-Anbindung wird verwendet; der direkte WinRT-Versuch mit PermissionError
ist entfernt. Der Connector erkennt bei jedem angeschlossenen Gerät das
V2-ACK-Merkmal. V1-Geräte werden mit GATT-Bestätigung angesprochen, V2-Geräte
mit nummerierten Paketen und quittierter Anzeige. Keine stille Herabstufung
bei defektem ACK. Serveradresse kann eingeblendet werden, Geräte werden beim
Start gesucht und explizit ausgewählt; bekannte Geräte werden pro Server/Raum
vorausgewählt. Diagnose ohne Cloud und kopierbares Protokoll bleiben erhalten.
Rückwärtskompatibilität zum Pi und V1; die Authentifizierung und die
Vier-Stunden-Berechtigung sind unverändert. Kein Worker-Deployment für dieses
Update. Details zu den vier V2-Sketches in hardware/esp32/README-GERAETE.md.
Der POX-Sketch ist unverändert gegenüber dem erfolgreichen Test; RR, BZ, TEMP
müssen einzeln kompiliert und hardwaregetestet werden.

## Praxisanleiter: Ausbildungsfortschritt

Die Kachel Ausbildungsfortschritt ersetzt die Kachel Simulationssoftware.
Die bisherige Bedienungsanleitung bleibt über den früheren direkten Link
`/praxisanleiter/?tab=simulation` verfügbar.

Kurse haben zwei Kalenderdaten (Beginn und Prüfung) und kursbezogene
Checkpoints mit fixem Datum oder in Tagen/Wochen nach Beginn bzw. vor der Prüfung. Die
Beispiel-Checkpoints (6 und 2 Wochen vor Prüfung) sind frei anpassbar,
keine verbindlichen Ausbildungsfristen. Terminänderungen berechnen die
relativen Fälligkeiten neu; fixe Termine und bisherige Statuswerte bleiben erhalten. Der Fortschritt
bezieht sich auf den Kurs, nicht auf einzelne Teilnehmer.

Die Kursübersicht und die API `GET /api/wissen/progress` sind öffentlich lesbar.
Schreiben erfordert weiterhin ein aktives Plattformkonto mit Redaktionsfreigabe. Daten werden
versioniert in der bestehenden WISSEN_DB gespeichert und beim ersten
Zugriff als leere Sammlung initialisiert (keine neue Migration oder Bindung).
D1-Backups der Wissenssammlung enthalten die neue Sammlung, sobald vorhanden.
Kursnamen, Termine und Checkpoint-Daten sind öffentlich sichtbar. Keine Teilnehmer- oder Personaldaten eintragen.
Jeder Kurs hat genau einen horizontalen Balken vom Ausbildungsbeginn bis zur Prüfung. Tagesaktueller Fortschritt und relative Checkpoints werden auf diesem Balken angezeigt. Die Meilensteine erscheinen mit Datum und Beschreibung direkt am Balken; über „Kurse & Meilensteine bearbeiten“ lassen sich alle Kurse, Kursfarben und relative oder fixe Termine zentral bearbeiten und gemeinsam speichern. Ein fixes Datum muss innerhalb des jeweiligen Kurszeitraums liegen. Alte Kurse erhalten standardmäßig Blau. Bestehende Meilensteine mit Bezug auf den Ausbildungsbeginn bleiben unverändert, bis sie bearbeitet werden. Keine zusätzliche Checkpoint-Liste.

Bestätigungen, Texteingaben und Meldungen des Webportals verwenden gemeinsame Dialoge innerhalb der Website. Beim Cloud-Build werden auch die aus dem Pi übernommenen Bestätigungen auf diese Dialoge umgestellt; die Pi-Originale bleiben unverändert.

## Digitale RS-Prüfung mit VitaSim (Migration 0018)

Nur in einem prüfungsfreien Wartungsfenster deployen. Bestehende D1-Daten
privat sichern; dann Migration 0018 auf **rs-digital-test** anwenden. Keine
Änderung an WISSEN_DB, den BLE-Zugangscodes, PIN-Secrets oder der DO-Migration.
Der Prüfungsclient muss vor dem Worker-Build mit npm neu gebaut werden.

- Raum 1: Internistisch, Raum 2: Trauma. Nur explizit gekennzeichnete
  RS-Prüfungsbeispiele mit entsprechender Kategorie; CPR-Algorithmusfälle
  sind in diesen beiden Stationen nicht unterstützt.
- Beide ausgewählten Prüflinge müssen persönlich identifiziert sein. PO/GO
  werden einmal vergeben; der Rollenwechsel wird auch serverseitig kontrolliert.
- Prüfer-Access bleibt erforderlich. Namen werden nur in der Prüfungsdatenbank
  geführt; VitaSim verwendet PO/GO-Platzhalter. Normale PIN-Steuerung ist während
  einer Prüfung gesperrt. BLE/Monitor-Rollen behalten den begrenzten Livefeed.
- Die abgeschlossene VitaSim-Bewertung wird zunächst eingefroren und serverseitig
  übernommen. Der Prüfer ergänzt gegebenenfalls K.-o.-Kriterien und Negativprotokolle,
  dann bestätigt er beide Ergebnisse gemeinsam. Alte manuelle Praxis-Endpunkte
  sind im integrierten Worker deaktiviert. Kommission und Theorie bleiben unverändert.
- Pro Prüfling wird ein unveränderliches Original-PDF (eigene Kriterien, Punkte,
  Kommentare; keine fremden Rollenbewertungen) in D1 gespeichert und über
  die autorisierte Prüfung heruntergeladen. Nachträgliche Korrekturen bleiben
  im bestehenden Korrekturworkflow; das ursprüngliche VitaSim-PDF bleibt erhalten.
- Bei Verbindungsausfall: Prüfungstermin, Station, „Szenario fortsetzen“ öffnen.
  Wenn die Übernahme bereits begonnen hat, „Abgeschlossene Bewertung übernehmen“
  erneut versuchen. Bei Abbruch keine Freigabe, reservierte Ergebnisse bleiben offen.
  Keine Fälle während laufender Prüfung bearbeiten/löschen.
- Vor Echtbetrieb beide Räume gleichzeitig mit fiktiven Prüflingen und echter
  Hardware testen, inklusive negativer Bewertung, Rollenwechsel, erneuter Anmeldung,
  PDF und unverändertem Kommissionsablauf. Kein produktiver Prüfungstermin als Ersttest.

### Gemeinsame Bewertung und PDF (ohne neue Migration)

Während eines Falls werden Maßnahmen und Kurznotizen dokumentiert. Die
RS-Prüfung bewertet nach dem Stop in einer scrollbaren PO/GO-Liste;
gemeinsame Punkte/Rückmeldungen sind der Standard pro Kriterium. Bereits
abweichende Rollen bleiben getrennt. Bei CPR bleiben die rollenspezifischen
Checklisten und QCPR-Maxima erhalten, jedoch erst beim Abschluss bewertbar.
Die verknüpfte digitale Prüfung bietet individuelle PDF-Entwürfe aus
derselben Servervorlage wie die später freigegebenen Originale. Die
Freigabe ergänzt die Prüfungsentscheidung und ggf. das Negativprotokoll.
Ungebundene freie Notizen sind nicht Teil des individuellen Prüfungs-PDF.
Bereits freigegebene PDFs bleiben unverändert.

### Prüfungstestdaten vollständig löschen (nur Testdatenbank!)

Vorher alle Prüfungen abbrechen/freigeben und sicherstellen, dass keine Prüfungsreservierung mehr besteht. Falls ein Raum noch reserviert ist, **nicht**
löschen. Aus `apps/platform` in PowerShell, ausschließlich bei einer
Testdatenbank ohne echte Prüfungen:

```powershell
npx wrangler@4 d1 export rs-digital-test --remote --config wrangler.platform.local.jsonc --output "$HOME\Downloads\RS-Testdaten-Backup.sql"
npx wrangler@4 d1 execute rs-digital-test --remote --config wrangler.platform.local.jsonc --command "SELECT id,station,status FROM exam_simulations WHERE status IN ('active','review');"
# Nur wenn keine Zeile zurückkommt und beide Räume freigegeben sind:
npx wrangler@4 d1 execute rs-digital-test --remote --config wrangler.platform.local.jsonc --file ../pruefung/RS_Digital_V211_Testdaten_RESET.sql
```

Der Reset entfernt alle Prüfungstermine aller Jahre, Teilnehmer, Antritte
und Prüfungsprotokolle aus D1. Konten, Zugänge, Fragenkatalog, Audit-Log,
Wissensdaten und normale VitaSim-Fälle bleiben erhalten. Audit-Einträge
und der private Export können weiterhin Test-Personendaten enthalten.


### Drei getrennte Räume

| ID | Name | Steuerung |
| --- | --- | --- |
| 1 | RS Prüfung - Intern | Digitale RS Prüfung, interne Station |
| 2 | RS Prüfung - Trauma | Digitale RS Prüfung, Trauma-Station |
| 3 | OST Übungsraum | Szenarientrainings mit bestehendem VITASIM_PIN |

Die numerischen IDs, bisherigen Prüfungsdaten und BLE-Zugangscodes 1/2 bleiben
unverändert. Der gemeinsame Fallkatalog bleibt geteilt. Raum 3 hat eigenen
Live-Zustand, eigene Notizen, eigenes Archiv und eigene BLE-Anmeldung. Der
RS-Prüfungsmodus kann im Übungsraum weiterhin für Übungszwecke genutzt werden,
er schreibt keine digitale Prüfungsbewertung. Alte Trainingsarchive in Raum 1/2
werden nicht gelöscht, aber sind über den Trainingszugang nicht mehr abrufbar.
Vor dem Umstieg benötigte alte Trainingsdokumentationen exportieren und alle
laufenden Trainings und Prüfungen abschließen. Nach dem Umstieg erhalten alte
Control-Cookies in Raum 1/2 keinen Zugriff mehr, auch nicht per Direkt-API.

**Einmalig vor dem Deploy** in `apps/platform` Migration 0019 anwenden und für
Raum 3 drei verschiedene zufällige lange Secrets setzen. Bestehende Secrets und
VITASIM_PIN nicht ändern. Die Umstellung benötigt keinen weiteren Worker und
keine Durable-Object-Migration.

```powershell
npx wrangler@4 d1 migrations apply rs-digital-test --remote --config wrangler.platform.local.jsonc
npx wrangler@4 secret put ROOM3_CONTROL --config wrangler.platform.local.jsonc
npx wrangler@4 secret put ROOM3_MONITOR --config wrangler.platform.local.jsonc
npx wrangler@4 secret put ROOM3_BLE --config wrangler.platform.local.jsonc
```

Je Secret einen unabhängig erzeugten 48-stelligen Hex-Code verwenden (z.B.
`node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` lokal
und privat). Codes im Passwortmanager ablegen und nie committen oder teilen.
Für Raum 3 im Connector die neue Option wählen und ROOM3_BLE eingeben. Die
bisherige EXE funktioniert weiterhin mit Raum 1/2; für Raum 3 ist ein neuer
Windows-Build aus dem Workflow BLE Connector – Windows EXE erforderlich.


### Prüfungs-Szenario im eigenen Tab und Connector-Oberfläche 2.1

Digitale RS Prüfung: Szenario starten/fortsetzen öffnet aus dem Klick einen
separaten Browser-Tab je Prüfungstermin und Station. Bei einem blockierten Tab
wird keine neue Reservierung angelegt. Nach erfolgreicher Übernahme der
Bewertungen meldet der Szenario-Tab die Station an den Haupttab zurück und
schließt sich; wenn der Browser das Schließen nicht erlaubt, führt er zur
Station zurück. „Zur digitalen Prüfung“ fokussiert den Haupttab, ohne die
laufende Simulation zu beenden. Beide Bewertungen werden weiterhin erst in
der digitalen Prüfung ausdrücklich freigegeben.

Im normalen Übungsabend (einschließlich CPR) stehen die ursprünglichen sieben
Diskussionsfragen wieder ohne Punktefelder zur Verfügung.

Connector 2.1: überarbeitete Farben, Typografie, Statusanzeige, Tasten,
Geräteliste und kontrastreiches Protokoll; keine Änderung an BLE-Scans,
Transport, Datenpaketen, Raumcodes, Zeitlimits oder Firmware. Die neue EXE
entsteht wie bisher über den Windows-Workflow.
