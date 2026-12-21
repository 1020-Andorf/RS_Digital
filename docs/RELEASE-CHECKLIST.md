# RS-Ausbildung – Abnahme vor dem Merge

Stand 21.12.2026. Diese Liste trennt bestätigte Ergebnisse von offenen Prüfungen;
sie ist keine Zertifizierung der Plattform.

## Bereits bestätigt

- Einzelner zentraler Worker, Migration und Plattformmodule wurden vom Nutzer
  grundsätzlich live bestätigt.
- POX V2 unter Windows: 20/20 lokale Anzeigebestätigungen (42–158 ms) ohne
  Abbruch; anschließend erfolgreiches Training vom Nutzer bestätigt.
- GUI 2.0 und automatische Protokollwahl sind implementiert; neue Version
  muss noch auf Windows gestartet und geprüft werden.

## Vor dem Merge nach main

- [ ] GitHub Checks und Windows-EXE-Build grün; EXE auf sauberem Windows-PC
  ohne Python öffnen, automatische Suche, Code merken/vergessen und
  Wiederverbindung prüfen.
- [ ] Beide Räume gleichzeitig, je ein Connector, korrekte Gerätezuordnung.
  Tablet-Steuerung, parallele Notizen, Training beenden, Debriefing und Archiv.
- [ ] RR/BZ/TEMP V2 kompilieren, einzeln flashen und je lokalen Test,
  Dauertraining, Verbindungsabbruch und Wiederanmeldung prüfen.
  POX V2 unverändert lassen. Gemischte V1/V2-Geräte testen.
- [ ] Fallpaket-Import vom Pi inkl. Bildern, Varianten, Triggern und
  Prüfungsfreigabe; freies Training und Szenarientraining vollständig durchspielen.
- [ ] Redaktion Wissen/Praxisanleiter: Änderungen, Medien, Fehler melden,
  Berechtigungen und Revisionen auf Live-System prüfen.
- [ ] Digitale RS Prüfung: Testtermin anlegen, Fragenkatalog aktualisieren,
  Zuteilungen für Prüfer, Kommission, Vorbereitung und Leserechte mit
  unterschiedlichen persönlichen Testkonten prüfen; nicht zugewiesene
  Personen dürfen auch über direkte API-Aufrufe keine fremden Daten erhalten.
- [ ] Sicherheits-/Betriebscheck: Access-Policies, Rollen, getrennte BLE-Codes,
  keine produktiven Secrets in Git/EXE, DB-Backups/Restore und Logs prüfen.
  Kein pauschales Löschen von Cloud-Ressourcen.
- [ ] Pull Request, Review und grüner CI-Lauf; nach Merge Release taggen,
  erfolgreiche Windows-EXE und Quellen der geprüften Firmware archivieren.

## Optional nach der Abnahme

- Raspberry Pi als dauerhafter Cloud-BLE-Gateway (autostartfähiger Dienst).
- Signierte Windows-Anwendung/Installer und Update-Strategie.
- Benutzer-/Access-Automatisierung erst bei Bedarf; derzeit bewusst manuell.
- Weitere Ausgestaltung von Wissen, Skills und Praxisanleitung.
