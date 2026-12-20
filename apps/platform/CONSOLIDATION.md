> **Historische Modul-/Migrationsanleitung:** Produktives Deployment nur noch über `apps/platform/wrangler.platform.local.jsonc`. Alte Deployment- und Importbefehle nicht erneut ausführen. Aktueller Ablauf: [Plattform-Anleitung](README.md).

# Phase 10 – ein Repository, ein Cloudflare Worker

Ziel: **1020-Andorf/RS_Digital**, **rs-digital-platform**, bisherige zentrale URL, eine persönliche Anmeldung und VitaSim-PIN wie bisher. Der Worker enthält Portal, Prüfungs-API, Wissens-API und die VitaSim-Durable-Object-Klasse. Zwei logisch getrennte D1-Datenbanken (vorhandene Prüfung, neue Wissensdaten) und das bestehende VitaSim-DO sind Ressourcen desselben Workers, keine weiteren Worker oder Server.

## A. Aktuellen Stand übernehmen, noch nichts live umstellen

- Alle laufenden Trainings beenden und keine Änderungen während des späteren Cutovers durchführen.
- Die alte Wissensredaktion während des Inhaltsimports nicht verwenden. Die aktuelle Quelle frisch klonen, nicht eine alte ZIP verwenden. GitHub-Repository und bisherige Historie erst nach Abschluss archivieren (nicht löschen).
- Bestehende Prüfung-D1-ID, VitaSim-Worker/DO-Binding, Access-AUD, lokale Konfiguration und Secrets privat sichern. Vorhandene VitaSim-Fälle und Trainingsarchive soweit möglich über die bestehende Oberfläche exportieren; zusätzlich Namespace/aktuellen Worker und DO-Migrationsstand im Dashboard dokumentieren. Keinen neuen DO als Ersatz anlegen.
- Falls die alte Wissensanwendung Feedback-KV oder R2-Backups verwendet, Bindings und Daten sichern; die bestehenden Ressourcen später unter FEEDBACK_KV bzw. BACKUPS in der Zielkonfiguration beibehalten, damit Feedback nicht verschwindet. GitHub-Verlauf wird zunächst im alten Archiv bewahrt; der neue D1-Verlauf beginnt beim Import. D1-Backup ist revisionsbasiert; für unabhängige Backups D1 exportieren. Alte R2-Backup-Objekte bleiben erhalten und müssen separat archiviert werden.

Im Hauptverzeichnis, auf dem neuen Feature-Branch mit diesem Update:

    git clone https://github.com/1020-Andorf/literatur-1020.git ..\literatur-1020-migration

Neue Datenbank (eigene D1, nicht Prüfung):

    npx wrangler@4 d1 create rs-digital-wissen

UUID aus der Ausgabe kopieren und den Platzhalter ersetzen:

    py apps/platform/scripts/prepare-consolidation.py --source ..\literatur-1020-migration --wissen-id DEINE-NEUE-UUID --sync-public

Der Import prüft die Quelle, kopiert bekannte öffentliche Frontenddateien und Assets in apps/wissen, erzeugt aktuelle öffentliche JSON-Fallbacks (ohne Teilnehmer-/Wartelistendetails in events.json) sowie eine private SQL-Datei mit den vollständigen Live-Inhalten unter .runtime. Er ändert bzw. überschreibt keine echte D1-Datenbank. Prüfe git diff und neue Assets auf personenbezogene Daten, vertrauliche Dateien und fremde Medienrechte vor dem Commit. Daten im alten öffentlichen Repository sind nicht automatisch zur Veröffentlichung in jeder Zielumgebung geeignet. Nicht die lokale SQL-Datei, Configs oder Secrets committen. Neue unbekannte Frontend-Dateien bei Bedarf manuell abgleichen; kein blindes Überschreiben des zentralen Worker-Quellcodes.

Es entstehen zwei lokale gitignorierte Configs aus der bisherigen echten Plattform-Config:
- wrangler.consolidated.local.jsonc: Übergang, alter VitaSim-Service bleibt aktiv.
- wrangler.single-worker.local.jsonc: explizite spätere DO-Übertragung, nur für den Cutover. Niemals für einen anderen Worker/Namensraum verwenden.

Prüfung und Commit erst nach Sichtung:

    cd apps/pruefung
    npm ci
    npm run build
    cd ../platform
    node --test tests/*.test.mjs
    py tests/test_platform_schema.py

## B. Wissensdatenbank initialisieren und Übergang veröffentlichen

Von apps/platform aus; bestätige DB-Namen/IDs und dass die neue Wissen-D1 noch leer ist:

    npx wrangler@4 d1 execute rs-digital-wissen --remote --file ../wissen/migrations/0001_knowledge.sql --config wrangler.consolidated.local.jsonc
    npx wrangler@4 d1 execute rs-digital-wissen --remote --file ../../.runtime/wissen-import.sql --config wrangler.consolidated.local.jsonc
    npx wrangler@4 d1 execute rs-digital-wissen --remote --command "SELECT COUNT(*) AS collections FROM knowledge_content" --config wrangler.consolidated.local.jsonc

Erwartet: 14. Import ist idempotent (bestehende Sammlungen werden nicht überschrieben). Bei unvollständigem Import stoppen. D1-Schema enthält auch Versionen, Feedback und Medien (Upload ≤20 MB, gespeicherte Sammlungen ≤1,5 MB; kostenlose Speicher-/Abfragelimits beachten). Alte Repository-Medien werden aus dem zentralen Build ausgeliefert; neue Uploads liegen in der Wissens-D1. Admin-Backup-API speichert Versionsreferenzen; unabhängige Sicherungen mittels D1-Export erstellen. Keine GitHub-Schreibrechte oder Token erforderlich. Alte veröffentlichte Daten dürfen nur über die Knowledge-API und die öffentlichen Assets zugänglich sein; keine Prüfungsdaten/Secrets importieren.

    npx wrangler@4 deploy --config wrangler.consolidated.local.jsonc --dry-run
    npx wrangler@4 deploy --config wrangler.consolidated.local.jsonc

Redaktions-PIN-Hash, Feedback-Salt bei Bedarf mit den bisherigen Werten setzen, nicht veröffentlichen:

    npx wrangler@4 secret put WISSEN_ADMIN_PIN_SHA256 --config wrangler.consolidated.local.jsonc
    npx wrangler@4 secret put WISSEN_FEEDBACK_SALT --config wrangler.consolidated.local.jsonc

Vor der DO-Übertragung prüfen: öffentliches Wissen ohne gelbe Worker-Warnung, persönliche Anmeldung, Prüfungszuteilungen, VitaSim mit PIN, BLE auf zentraler Adresse mit bisherigem langen BLE-Code. Redaktion und Versionsverlauf mit einem unkritischen Entwurf prüfen. Original-Wissens-Frontend und alte Editor-PIN bleiben erhalten.

## C. Einziger Worker: DO-Transfer (erst nach Abnahme B)

Die Quelldaten liegen beim schon verwendeten Worker rs-digital-vitasim-pilot (SQLite TrainingRoom, alte v1 Migration). Ziel ist der schon existierende rs-digital-platform, ohne eigenen DO. Prüfe im Dashboard, dass diese Angaben stimmen. Mit der unterstützten Legacy-Transfermigration wird der bestehende Namespace übertragen, nicht neu erstellt. Der alte Worker kann bis zur Ablösung noch auf den weitergeleiteten Namespace zugreifen. Niemals new_sqlite_classes oder deleted_classes für diese Übernahme verwenden. Keine Übertragung während laufender Trainings.

**Vor dem Transfer** die fünf fehlenden ORIGINAL-Secrets des VitaSim-Workers in den Plattform-Worker übernehmen, zusätzlich zu den bereits bestehenden ROOM1_CONTROL, ROOM2_CONTROL und VITASIM_PIN. Verwende den alten pilot-secrets.local.json, nicht neue Werte.

    npx wrangler@4 secret put SESSION_SECRET --config wrangler.consolidated.local.jsonc
    npx wrangler@4 secret put ROOM1_MONITOR --config wrangler.consolidated.local.jsonc
    npx wrangler@4 secret put ROOM2_MONITOR --config wrangler.consolidated.local.jsonc
    npx wrangler@4 secret put ROOM1_BLE --config wrangler.consolidated.local.jsonc
    npx wrangler@4 secret put ROOM2_BLE --config wrangler.consolidated.local.jsonc

Alle Secret-Namen mit secret list prüfen, niemals Werte in Chat/Git einfügen. Bestehende Access-, D1-, Mail- und Wissenskonfigurationen beibehalten. Die Monitor-Codes werden für die technische Kompatibilitätsprüfung des bestehenden Backends benötigt, obwohl kein Monitorzugang auf der zentralen UI angeboten wird.

    npx wrangler@4 deploy --config wrangler.single-worker.local.jsonc --dry-run

Der Dry-Run ändert keine Namespace-Zuordnung. Er muss ROOMS (TrainingRoom), DB (rs-digital-test), WISSEN_DB (rs-digital-wissen) ausweisen und darf kein VITASIM-Service-Binding mehr ausweisen. Meldung zu Transfer prüfen. Erst nach Nutzerabnahme und dokumentierter Sicherung:

    npx wrangler@4 deploy --config wrangler.single-worker.local.jsonc

Dieser Befehl migriert die vorhandene Durable-Object-Klasse auf den Plattform-Worker. Kein unüberlegtes Rollback auf die alte Konfiguration, keine zweite Transfermigration, keine Löschung bei Fehlern. Im Dashboard die Eigentümerschaft des Namespaces bestätigen; Fälle, Archive, Raum 1/2, BLE-WebSocket und Prüfungsdaten prüfen. BLE-Connector benutzt nun die Plattform-URL ohne Pfad und den **alten BLE-Code**, nie den Browser-PIN. Alte URLs sind danach nicht mehr der reguläre Zugang.

Nach erfolgreich bestätigtem Transfer die neue Config als Standard übernehmen (vorher alte privat sichern):

    Copy-Item wrangler.platform.local.jsonc ../../.runtime/wrangler.before-transfer.jsonc
    Copy-Item wrangler.single-worker.local.jsonc wrangler.platform.local.jsonc

Der Transfer-Migrationstag muss auch künftig in dieser Config erhalten bleiben. Ab jetzt nur diesen Worker deployen. Keine alten Pilot-Deployments mehr.

## D. Altbestand abbauen – erst nach Live-Abnahme

Prüfe alle alten URLs, GitHub Pages, D1-Bindings, Mailkonfiguration, Wissen-KV/R2-Archive und eventuell laufende Zugriffe. Erst anschließend alte Worker (rs-digital-vitasim-pilot, alter Prüfungs- und alter Wissensworker) sowie altes Cloudflare-Pages-Portal in ihrer tatsächlichen Umgebung identifizieren und gezielt stilllegen. **Nicht** D1, DO-Namespace, KV, R2 oder Access-Anwendung der zentralen Plattform löschen. Bei Unklarheit keine Ressourcen löschen. Altes Wissensrepository als Historie archivieren; nicht als Laufzeitabhängigkeit weiterverwenden.

Die Umsetzung ist lokal mit nachgebildeten Worker-Bindings und SQLite geprüft; tatsächliche Cloudflare-Transfermigration, Access-/BLE-Hardware und aktuelle Live-Daten wurden nicht ausgeführt. Die bisherigen drei Module bleiben bis zur jeweiligen Abnahme als Rückfalloption erreichbar.

Cloudflare-Referenzen:
- https://developers.cloudflare.com/durable-objects/reference/durable-object-class-migrations-legacy/#transfer-migration
- https://developers.cloudflare.com/d1/platform/limits/
