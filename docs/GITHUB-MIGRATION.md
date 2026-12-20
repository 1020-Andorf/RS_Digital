> **Historische Modul-/Migrationsanleitung:** Produktives Deployment nur noch über `apps/platform/wrangler.platform.local.jsonc`. Alte Deployment- und Importbefehle nicht erneut ausführen. Aktueller Ablauf: [Plattform-Anleitung](../apps/platform/README.md).

# GitHub, Architektur und nächste Schritte

## Empfehlung
Ein **privates** Monorepo für Quellcode, Tests und Firmware. Module weiterhin
unabhängig betreiben. Bestehende Wissenssammlung vorläufig in ihrem ursprünglichen
Repository belassen, weil der Worker den GitHub-Contents-API-Pfad data/ und assets/
direkt nutzt. Die Kopie im Monorepo ist ein lokaler Stand mit deaktiviertem Live-API.
Vor Umschaltung Originalhistorie und neue Inhaltsänderungen sichern und übernehmen.
Bei späterer Migration der Inhaltsdaten in ein privates Repository müssen Worker-
Pfade, Medien-URLs, Veröffentlichungsregeln, Lesezugriffe und Schreibrechte
angepasst werden. Nicht einfach das bestehende Repo oder seine Historie ersetzen.

## Repository erstmals veröffentlichen
Dieses Paket enthält Git-Historie ab den gelieferten Snapshot-Ständen. Die
frühere Historie aus bereits existierenden GitHub-Repositories ist nicht enthalten.
Im entpackten Ordner: git log --oneline, git status.
Erstelle in GitHub ein **leeres privates** Repository (z.B. rs-digital-platform).
Dann lokal (URL und Konto ersetzen):

    git remote add origin https://github.com/DEIN-KONTO/rs-digital-platform.git
    git push -u origin main
    git push origin --tags

Keine Zugangstoken oder produktiven DB-Backups committen. Kein öffentliches Repo.
Vor Push Inhalte auf Vertraulichkeit, urheberrechtliche Freigabe und versehentlich
enthaltene Daten prüfen. Vorhandene GitHub-Historie separat sichern/importieren.
GitHub Actions prüfen bei jedem Push die Module. Kein automatisches Deployment.

## Daten, Authentifizierung und Rollen
- RS Digital V2.1.1 ist ein Prüfungsmodul (Termine, Teilnehmer, Stationen,
  Fragen, Bewertung, Protokolle, Audit). D1 und alle 15 Migrationen erhalten.
  Cloudflare Access JWT wird bereits serverseitig geprüft; app_users enthält
  E-Mail und Rollen. Prüfung, Training und Wissensredaktion getrennt autorisieren.
- Wissenssammlung: aktueller Worker nutzt eine PIN und GitHub für Inhaltspflege.
  Künftige Redaktionsberechtigungen über Access-Identität und serverseitige Rollen;
  nicht allein durch PIN. Der Worker erhält nur die minimal nötigen GitHub-Rechte.
- VitaSim: globaler Simulationszustand, gerätebasierte Verwaltung und PIN.
  Vor externem Betrieb getrennte Raumzustände, serverseitige Objektberechtigungen,
  temporäre Rollen-Tokens für Monitor/Notizgeräte und gesicherte SSE-Endpunkte
  umsetzen. Authentifizierung und Autorisierung sind unterschiedliche Aufgaben.
- Ein gemeinsamer Identity Provider (Cloudflare Access), aber rollenspezifische
  App-Zugriffe. Kein direkter Zugriff aus der Simulation auf Prüfungsdaten.
  Ergebnisübernahme später bewusst freigeben, nicht automatisch zur Prüfung machen.

## Ziel-Hosting
Portal: statisch, gemeinsame Domain; Prüfung weiterhin Cloudflare Worker + D1;
Wissen weiterhin statisch + Worker; VitaSim auf persistentem Node.js-Host mit
Reverse Proxy und optionalem Windows-Connector. Offline-Betrieb separat erhalten.
Bestehende Domains und Datenbanken zunächst unverändert. Separate Testdomains.
Die produktive wrangler.jsonc und live Worker-URL wurden bewusst nicht übernommen.
Beispielkonfigurationen vorhanden. Originalkonfiguration nur lokal/Secret Store.

## Inhaltliche Überschneidungen
skilltraining.json ist in den beiden gelieferten Ständen byte-identisch.
ABCDE, Algorithmen und Differentialdiagnosen existieren in Wissen und VitaSim,
haben aber unterschiedliche Datenmodelle/Umfang. Nicht blind überschreiben.
Später Inhalts-ID, Versions-ID und Zuordnung zwischen Lerninhalt, Fall- und
Bewertungskatalog ergänzen. Historische Bewertungsprotokolle revisionssicher
mit ihrem damaligen Stand speichern.

## Vor produktivem Umstieg
1. Lokale Vorschau testen, Modulgrenzen bestätigen.
2. Bestehende Git-Repos, D1-Daten und Pi-Daten sichern (nicht als Git-Commit).
3. Testdomain / Access / Rollen und Raumtrennung umsetzen.
4. BLE am Windows-Connector mit echten ESP32s testen; Ausfälle und Wiederaufbau.
5. Cloudflare-D1-Stagingmigration und Browser-/Tablet-Tests.
6. Wissensredaktion und Medien-Upload im Test-Repo prüfen.
7. Datenschutz, Rechte, Backup/Restore und Abnahme; erst danach Prod umschalten.
