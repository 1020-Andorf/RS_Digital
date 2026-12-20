# VitaSim — Original-Pi-Oberfläche als Designbasis

Diese UI-Phase ändert keine D1-Bindings, Durable-Object-Migration, Secrets oder BLE-Protokolle.

## Originalquellen

- Einstieg: `../app/public/index.html` (Originalfarben, Karten, Typografie; Cloud-PIN statt Geräteerkennung).
- Bibliothek, Fernbedienung, Editor: weiterhin aus `../app/public/` generiert.
- Szenarien: Original-Overlay aus `remote.html`, `js/remote/debriefing.js`, `js/remote/guided-assessment.js`, `js/training-round-shared.js`.
- Freie Simulation: Original-Overlay aus `free-simulation.html` und `js/free-guided-review.js`.

Build: `prepare-training.mjs`, anschließend `../../platform/prepare.mjs` (relativ zu cloud). Die generierten HTML/JS-Dateien nicht manuell bearbeiten. Plattform-Startseite und andere Module bleiben unverändert.

## Cloud-Anpassungen

- Originales Szenarien- und Freie-Simulation-Menü nach Raumanmeldung. Monitor und Pi-Geräte-/Systemverwaltung fehlen bewusst: kein Raspberry-Pi-Server, kein Monitor-Modul. Der bestehende Windows-Connector läuft wie zuvor. Der Pilot-Raumstatus, Archiv-JSON und technische Checklisten sind unter Dokumentation & Raumübersicht weiterhin erreichbar.
- Nach Stopp wird die abgeschlossene runId beim Cloud-Backend archiviert. Das Overlay liest diese konkrete Archiv-ID, auch wenn ein anderes Gerät den Raum schon weiterverwendet. Nachbewertung per validierten Einzelpatches und Archiv-Revisionsprüfung. Kein Löschen/Reset des aktuellen Raums zum Abschluss.
- PO/GO und CPR-Verhalten wie in Original-Skripten. Originale Abschlussrunde im Training enthält Gesprächsfragen (keine zusätzliche Pflichtbewertung). Archivberichte älterer Trainings bleiben separat erreichbar. Diagnose, Rollenbewertung und Kommentare werden im Archiv gespeichert.
- Kein Versand einer Monitoransicht. Verlauf aus gespeicherten Zustandsänderungen; fehlende historische Daten nicht auffüllen.
- Ursprüngliche Druckansicht wird nach bestätigtem Speichern im Overlay geöffnet. Bei Konflikten erneut öffnen und aktuelle Bewertungen prüfen.

## Live-Abnahme (vor Merge)

1. Öffentlicher RS-Digital-Einstieg unverändert; VitaSim mit beiden Raum-PINs.
2. Pi-Startmenü: Szenarien, freie Simulation, Fortsetzen, Archiv.
3. Übungsfall mit Vitalwertverlauf/Notiz starten, beenden, alle sieben Originalfragen im Overlay durchgehen; Vitalverlauf auf-/zuklappen, zurück zur Bibliothek.
4. RS-Prüfung mit PO/GO: Diagnose, Kriterien, Unterpunkte, Kommentar und Punkte, beide Bewertungen abschließen, PDF und Archiv nach Neuladen abgleichen.
5. CPR-Fall: Checkliste, ROSC und QCPR; prüfen, dass keine zusätzliche falsche Punktebewertung erscheint, Druckbericht vergleichen.
6. Freie Simulation: originaler geführter Abschluss; danach Startmenü und Archivbericht.
7. Zwei Browser desselben Raums: Nachbewertungskonflikt testen; aktueller anderer Fall darf nicht überschrieben werden. Raumtrennung testen.
8. Browsergröße Desktop/Tablet/Smartphone, dann BLE-Hardwaretest separat.

Automatisiert geprüft: Build, Originalskripte, sieben Leitfragen, Archivprojektion, Raumgrenzen, PO/GO, Versionskonflikte. Eine echte Browserabnahme wurde lokal durch fehlende Chromium-Binärdatei verhindert. Live-Deployment und visuelle Identität müssen daher noch bestätigt werden.
