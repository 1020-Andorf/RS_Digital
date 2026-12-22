> **Historische Modul-/Migrationsanleitung:** Produktives Deployment nur noch über `apps/platform/wrangler.platform.local.jsonc`. Alte Deployment- und Importbefehle nicht erneut ausführen. Aktueller Ablauf: [Plattform-Anleitung](../../platform/README.md).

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

## Phase 4 – automatische Falllogik und erweiterter Original-Falleditor

- Der bereits genutzte Original-Offline-Falleditor bleibt die Cloud-Basis.
  Das Template-Menü und die Trigger-Oberfläche werden direkt aus dem
  Online-Falleditor von VitaSim 3.20.44 erzeugt; kein Pi-Webserver erforderlich.
- Zeit, Maßnahme, Vitalwert, Fallereignis, UND/ODER, maximal drei Bedingungen,
  Verzögerung bis 600 Sekunden, einmalige oder erneut erfüllbare Regeln.
  Intern ausgeblendete Ereignisse bleiben für automatische Trigger auswählbar.
- Die aktuelle Pi-Version bietet keine manuellen Besser/Gleich/Schlechter-
  Reaktionen mehr. Solche älteren Importdaten bleiben erhalten, werden aber
  nicht ausgeführt. Maßnahmendokumentation als Triggerbedingung verwenden.
- Verzögerungen nutzen die aktive Fallzeit und halten bei Pause an.
  Wiederholbare Regeln lösen erst nach erneuter Erfüllung aus (kein Dauerloop).
  Gleichheit bei Vitalwerten wird mit einer Toleranz von ±0,05 ausgewertet.
  Maximal 50 Regeln und 250 Regelausführungen pro Training.
- Der Durable Object plant nur anstehende Zeitpunkte bzw. Vitalwertschwellen
  und das Vier-Stunden-Ende. Kein Sekunden-Polling, kein Client als Zeitgeber.
  Alarme werden persistent geplant und können verspätet eintreffen; die
  Zustandsberechnung holt geplante Ereignisse nach und verteilt den Snapshot.
- Bildtitel, Soundtitel und Zuordnung der Fallbilder zur Fallvorschau sind
  editierbar. Monitorzuordnungen bleiben für Pi-Exporte erhalten, führen aber
  nicht zum Wiedereinbau des NFS-Monitors. Cloud-Fallpakete sind auf 3 MiB einschließlich Base64-Medien begrenzt; im Editor können einzelne Dateien bis 2 MiB hinzugefügt werden. Bestehende Durable Objects bleiben unverändert.
- Achtung: Originalfall Anaphylaxie enthält bereits einen aktivierten
  Testtrigger (10 s + 1 s Verzögerung). Er wird mit Phase 4 tatsächlich
  ausgeführt. Bei Bedarf bewusst im Falleditor deaktivieren.
- Nur bei beendetem Training aktualisieren. Kein neuer Worker, keine neuen
  Secrets, kein neuer Connector notwendig. Das Cloud-Deployment mit echten
  Alarmen sowie die Browser- und BLE-Abnahme müssen noch lokal erfolgen.
- Offene Punkte: vollständiger Online-Editor 1:1 (u.a. Variantenvergleich
  und weitere Online-Werkzeuge), PO/GO, grafisches Debriefing, freier Modus,
  größere Medienpakete, externe Soundgeräte.

## Phase 5 – Originalbewertung, CPR und ROSC

- Algorithmusfälle öffnen jetzt die originale Fernbedienung statt der Pilotseite.
  Original-Checklisten und Layout inklusive PO/GO, gemeinsamer Kriterien, Status,
  Kommentaren, RS-Prüfungspunkten und QCPR-Umschaltung. QCPR gilt pro Training
  raumweit; inaktive Alternativkriterien zählen nicht.
- Szenariofälle zeigen das originale Live-Bewertungsraster inklusive Unterpunkten
  und Kommentaren. Mit Übungszweck RS-Prüfung sind PO und GO getrennt bewertbar.
- Änderungen werden feldweise gespeichert, nicht als kompletter Bewertungsbogen.
  Andere Ausbilder erhalten sie über den vorhandenen WebSocket. Bei gleichzeitiger
  Bearbeitung desselben Felds gilt die zuletzt akzeptierte Änderung. Die Rollen
  PO/GO sind Bewertungen von Prüflingen, keine getrennten Benutzerberechtigungen.
- ROSC dokumentiert den Zeitpunkt einmalig und entsperrt die Nachversorgung.
  Bis dahin sind Vitalwertfreigaben gesperrt; nach ROSC bleiben Messwerte
  ausgeblendet, bis der Ausbilder sie einzeln freigibt. Keine automatische
  Freigabe und keine automatisch erfundenen Nach-ROSC-Vitalwerte.
- Bewertungen, QCPR, ROSC und Kommentare werden mit dem Trainingslauf archiviert.
  Der bisherige JSON-Export enthält diese Daten. Die Pilotbewertung bleibt
  vereinfacht; zur vollständigen Bewertung die Original-Fernbedienung verwenden.
- Graphisches Debriefing / nachträgliche Abschlussbewertung, Auswertungsberichte,
  freier Simulationsmodus und ein zentraler Benutzerzugang sind noch offen.
- Kein neuer Worker, kein neuer Connector, keine neuen Zugangscodes. Update
  bei beendetem Training einspielen; Originaloberfläche lokal generieren.
  Model/API/Adapter-Tests ersetzen keinen Browser- oder BLE-Hardwaretest.

## Phase 6 – Debriefing / Archiv

- Originales Ausbildungs-/Prüfungsdokument mit Vitalwertkurven, Chronologie,
  Teilnehmern, Fallinformationen, PO/GO und CPR-Checklisten. PDF über Browserdruck.
- Nach Trainingsende direkt öffnen; ältere Läufe über Cloud-Pilot → Archiv.
  Bewertungen und Reflexionsfragen werden im ausgewählten Archiv gespeichert,
  mit Revisionsprüfung gegen parallele Änderungen, unabhängig vom aktuellen Lauf.
- Eventbasierte Aufzeichnung von bis zu 600 Vitalwert-Zustandsänderungen pro Lauf.
  Kurven werden in der Anzeige aus den gespeicherten Übergängen berechnet,
  ohne zusätzlichen Worker-Timer oder Sekunden-Polling. Pause zählt nicht zur
  aktiven Zeit. Bei Erreichen des Aufzeichnungslimits wird die Kurve gekennzeichnet.
  Alte Archive besitzen keine nachträglich rekonstruierbaren Vitalwertkurven.
- Keine automatische Prüfungsentscheidung; die gedruckte Entscheidung bleibt
  wie im Original durch den Prüfer auszufüllen. Die ursprüngliche geführte
  Overlay-Abschlussrunde ist durch den direkt bearbeitbaren Bericht ersetzt.
- Kein Monitor-Output; kein neuer Worker oder neue Zugangsdaten.

## Phase 7 – Freie Simulation und Windows-BLE-GUI

- Originale freie Simulationsoberfläche über Pilot und Fallbibliothek öffnen.
  Initialwerte vor Start festlegen, Timer, Zeitverläufe, Werte halten, Pause,
  einzelne Vitalwertfreigaben, Maßnahmen und Livebewertung. EtCO₂-Startfeld
  in mmHg wird ins interne kPa-Format umgerechnet, Zielwerteditor in kPa.
- Freie Simulation ist ein eigenständiger Trainingslauf im selben Raum, keine
  Fallvorlage. Ein laufender Fall kann nicht überschrieben werden. Ende öffnet
  Phase-6-Debriefing; identische Zeitgrenze, BLE-Freigaben und Archivierung.
  Navigation zu Bibliothek/Pilot beendet das Training nicht automatisch.
- Notizen aus dem Beobachtungsraster bleiben lokal; freie Textnotizen können
  explizit ins Cloud-Archiv übernommen werden. Keine externe Monitor-/Bild-/
  Soundgeräte-Anbindung. Die separate originale geführte Abschlussrunde
  wurde durch das gemeinsame, bearbeitbare Debriefing ersetzt.
- Optional per Doppelklick `START-CONNECTOR-GUI-WINDOWS.bat`: URL, Raum,
  verdeckte BLE-Code-Eingabe, Suche, explizite Geräteauswahl, Verbinden/Trennen,
  Ereignisprotokoll. Kein Speichern von Zugangscodes, keine automatische
  Auswahl anderer Geräte. Ein Gerät je Typ. Der bisherige CLI-Connector
  und dessen Startdatei bleiben unverändert.
- Python auf Windows mit Tk-Unterstützung erforderlich (Standardinstallation).
  Der Starter verwendet das bestehende virtuelle Environment und installiert
  bei Bedarf die bisherigen Python-Abhängigkeiten. Bei Zugang oder BLE-Abbruch
  werden die Geräte getrennt; erneutes Verbinden erfolgt manuell.
- Test: `node --test tests/*.test.mjs`, zusätzlich optional
  `python -m unittest discover -s tests -p test_connector_gui.py`.
  Die Python-Tests simulieren BLE/Cloud, kein physischer Windows-Hardwaretest.
- Weiterhin keine zusätzliche Cloud-Ressource und kein Server erforderlich.


### Fallbibliothek, CPR und Archiv

Szenarientrainings und RS-Prüfungsbeispiele sind getrennte Ansichten derselben Bibliothek. Der Haken im Falleditor verschiebt den Fall beim Speichern; es werden keine Duplikate angelegt. CPR-Fallpakete referenzieren eine Checklisten-ID aus `data/algorithms.json` (u. a. Erwachsene, Kind, Säugling). Die Cloud übernimmt die vorhandene ID, ergänzt fehlende oder vollständig leere Simulationswerte mit den Editor-Standardwerten und zeigt sie zur Kontrolle an. Unbekannte IDs müssen im Falleditor explizit neu zugeordnet werden; eigene Pi-Checklisten sind nicht automatisch im Paket enthalten. Es gibt keinen Upload für eigene Checklisten.

Das Fallarchiv kann von der Steuerrolle pro Trainingsraum geleert werden (Bestätigung mit LEEREN, kein laufendes oder pausiertes Training). Dabei werden auch die zuletzt beendete Sitzung im Raum und die dazugehörigen Archivdaten entfernt. Die Fallbibliothek und andere Räume bleiben unverändert. Die Löschung ist nicht über die Oberfläche rückgängig zu machen.
