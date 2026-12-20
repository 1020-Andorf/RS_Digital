> **Aktuelle Konsolidierung:** Für den Wechsel auf genau einen Worker und die zentrale Wissens-D1 gilt [CONSOLIDATION.md](CONSOLIDATION.md). Die folgende Phase-9A-Anleitung beschreibt den vorherigen Zwischenstand. Nicht nach dem DO-Transfer erneut mit alten Configs deployen.

# RS Digital – öffentliches Portal mit getrennten Zugängen (Phase 9A)

## Zugangskonzept

- Startseite und öffentliches Wissen ohne Login. Öffentliche Inhalte (einschließlich der bisherigen Feedback-/RSVP-Funktionen) sind wie im ursprünglichen Wissensportal erreichbar; Redaktion bleibt geschützt.
- VitaSim: **ein gemeinsamer 6–8-stelliger Zahlencode**, zwei getrennte Räume. Empfehlung: zufällige 8 Ziffern, nicht 123456, Geburtstage o. Ä. Die beiden bestehenden langen Raumcodes bleiben unverändert und werden ausschließlich serverseitig über das Service Binding eingesetzt. BLE nutzt weiterhin seine bisherige Worker-URL und seinen langen BLE-Code. Keine echten Patientendaten.
- Prüfungsmodul: persönliche Cloudflare-Access-Anmeldung über den Pfad `/login` der Plattform. Es gilt die bestehende Tabelle `app_users` (ID, E-Mail, Aktivstatus, Rollen, Zuteilungen). Keine zweite Prüfungsfreigabe in `platform_members`. Die Kachel und der Navigationseintrag werden nur bei aktivem Prüfungsbenutzer angezeigt. Direkte APIs, Medien und Druckansichten werden ebenfalls geschützt; die Prüfungsrollen und Terminzuteilungen bleiben im ursprünglichen Backend wirksam.
- Wissensredaktion: Anmeldung über denselben Login plus vorhandene Redaktionsfreigabe in `platform_members.redaktion` und bisheriger Redaktions-PIN. Alte Modulfreigaben `wissen`, `vitasim`, `pruefung`, `admin` in dieser Tabelle sind nicht mehr für den Zugang relevant. Die bisherige Plattform-Benutzerverwaltung wurde entfernt; Prüfer werden in der vorhandenen Prüfungsverwaltung geführt. Die Tabellen `platform_members` und `platform_audit` werden nicht gelöscht.
- Der Worker validiert das Access-JWT bei Anmeldung und bei jedem geschützten Zugriff (Signatur, Aussteller, Audience, Ablauf). Eine hostgebundene HttpOnly-Sitzung wird für maximal vier Stunden gesetzt. Abmelden löscht diese Sitzung. Ein inaktives app_users-Konto verliert sofort den Prüfungszugriff. Alleinige Änderungen der Access-Policy können bereits ausgegebene Tokens bis zum Ablauf der lokalen Sitzung wirksam lassen: bei dringender Sperre auch app_users bzw. Redaktionsfreigabe deaktivieren.
- VitaSim-Sitzungen laufen nach vier Stunden ab; ein Zahlencodewechsel beendet bestehende Raumsitzungen nicht sofort. Je Trainingsraum sind maximal zwölf PIN-Anmeldungen (auch erfolgreiche) pro festem Zehn-Minuten-Fenster zulässig. Eine Sperre kann einen Raum vorübergehend auch für berechtigte Nutzer blockieren. Backend-Raumcookies und signierte Oberflächen-Tickets werden getrennt geprüft. Das ist ein Zugangsschutz für fiktive Trainings, kein persönlicher Benutzer- oder Auditnachweis.

## Update der bereits deployten Phase 8

Zunächst bestehende Anwendung und Access-Regel unverändert lassen. Die lokale `wrangler.platform.local.jsonc` und alle vorhandenen Secrets beibehalten, nicht mit der Vorlage überschreiben. `TEAM_DOMAIN` muss mit `https://` beginnen; `POLICY_AUD` muss zur tatsächlichen neuen Login-Access-Regel passen.

Aus dem Repository-Root (PowerShell):

    cd apps/pruefung
    npm ci
    npm run build
    cd ../platform
    node --test tests/*.test.mjs
    python tests/test_platform_schema.py
    npx wrangler@4 deploy --config wrangler.platform.local.jsonc --dry-run

Der Build überschreibt nur generierte Dateien, nicht die produktiven Datenbanken.
Vor D1-Änderungen die richtige Datenbank-ID bestätigen und einen Wiederherstellungspunkt dokumentieren. Mit bestehendem Phase-8-Schema nur die neue 0017-Datei ausführen:

    npx wrangler@4 d1 time-travel info rs-digital-test --config wrangler.platform.local.jsonc
    npx wrangler@4 d1 execute rs-digital-test --remote --file ../pruefung/migrations/0017_platform_pin_attempts.sql --config wrangler.platform.local.jsonc

Diese Datei erstellt nur eine kleine Tabelle für den PIN-Versuchszähler, keine Änderungen an app_users oder Zuteilungen. Bei einer frischen Installation muss auch das bestehende Prüfungs-Schema und 0016 vorhanden sein. Keine ungeprüfte Sammelmigration auf die produktive DB anwenden.

Neuen Worker-Code veröffentlichen, während die bisherige Access-Vollschutzregel noch aktiv ist:

    npx wrangler@4 deploy --config wrangler.platform.local.jsonc

Danach, falls noch nicht gesetzt, die beiden vorhandenen **Ausbildercodes** als Secrets des Plattformworkers setzen (nicht neu generieren, nicht ändern). Zusätzlich den neuen numerischen Trainingscode setzen:

    npx wrangler@4 secret put ROOM1_CONTROL --config wrangler.platform.local.jsonc
    npx wrangler@4 secret put ROOM2_CONTROL --config wrangler.platform.local.jsonc
    npx wrangler@4 secret put VITASIM_PIN --config wrangler.platform.local.jsonc

Codes nur an der interaktiven Eingabe eingeben. Keine Codes in Git, Chat oder Bildschirmfotos veröffentlichen.
Vorhandene Wissens-Secrets bzw. Bindings und Prüfungs-Mailkonfiguration bleiben erhalten. Falls noch nicht eingerichtet: WISSEN_GITHUB_TOKEN (minimaler Zugriff auf literatur-1020), WISSEN_ADMIN_PIN_SHA256 und WISSEN_FEEDBACK_SALT sowie ggf. BACKUPS/FEEDBACK_KV und RESEND_API_KEY/MAIL_FROM. Ohne Wissens-Token bleibt der vorhandene öffentliche lokale Wissensstand verfügbar, Live-Schreiben ist nicht möglich.

## Access-Regel auf Login-Pfad begrenzen

In Zero Trust > Access controls > Applications die bisherige RS Digital Plattform-Anwendung bearbeiten: öffentlicher Hostname **rs-digital-platform.simon-halas-sh.workers.dev**, Pfad **/login** (kein gesamter Hostname, kein Worker-Level-/Account-Level-Vollschutz). Beibehaltung der Allow-Policy für die tatsächlichen Prüfungs-/Redaktions-E-Mails. Wenn die UI das Ändern der vorhandenen Zieladresse nicht erlaubt, neue pfadbasierte Anwendung mit eigener AUD erstellen; AUD in lokaler Konfiguration aktualisieren und neu deployen, bevor die alte Vollschutzregel entfernt wird. Keine Bypass-Regel über den Login-Pfad legen. Andere Worker und Access-Anwendungen nicht verändern.
Hinweis: Cloudflare dokumentiert, dass Worker-Level Access WebSocket-Upgrades blockiert; hier wird absichtlich nur ein Host-Pfad für die persönliche Anmeldung geschützt.

Referenzen:
- https://developers.cloudflare.com/workers/configuration/cloudflare-access/
- https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/

## Abnahme vor Freigabe

In frischem privaten Browserfenster:
1. Startseite und Wissen öffnen: keine Login-Umleitung, Prüfungskachel nicht sichtbar.
2. Direkt `/api/sessions`, `/questions-media/q001-01.png` oder `/api/attempts/test/print-view` ohne Anmeldung öffnen: 401; direkter Aufruf `/pruefung/` leitet zu /login.
3. VitaSim: falscher Code wird verweigert, richtiger Code verbindet Raum 1/2. Fallbibliothek, Fernbedienung und BLE mit zwei Geräten prüfen. Keine echten Patientendaten.
4. Über Anmelden mit der E-Mail eines aktiven bisherigen Prüfungsbenutzers einloggen. Kachel erscheint, Original-ID/Terminzuteilung und Rollengrenzen überprüfen.
5. Mit deaktiviertem oder nicht zugeteiltem Benutzer testen. Keine private Prüfung/API ohne gültige Sitzung. Abmelden, neu laden: Prüfungskachel weg. VitaSim-Code ist unabhängig von der persönlichen Anmeldung.
6. Wissensredaktion mit und ohne Redaktionsfreigabe testen. Bei vorhandenen Live-Secrets einen unkritischen Entwurf verwenden; keine produktiven Prüfungsdaten verändern.

Die automatisierten Tests prüfen den Router mit nachgebildeter Access-Identität, echte VitaSim-Login-/Room-State-Implementierung, statische Build-Assets, D1-Schema und atomaren PIN-Zähler in SQLite. Echte Access-JWTs, Cookie-Verhalten im Live-Browser, Cloudflare-WebSocket-Service-Binding und BLE-Hardware müssen weiterhin im Live-System abgenommen werden. Geführtes Debriefing und BLE-GUI-Reparatur bleiben spätere, eigenständige Schritte.
