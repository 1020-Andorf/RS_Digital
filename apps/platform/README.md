# RS Digital – integrierte Plattform (Phase 8)

Ein neuer, komplett Access-geschützter Worker liefert Portal, VitaSim-Oberfläche,
Wissen und Prüfung unter einer Adresse aus. Die vorhandenen Originalmodule bleiben
als Quellcode erhalten. Der VitaSim-Worker bleibt separat bestehen: Die Service-
Bindung leitet die autorisierten Raum-API-/WebSocket-Anfragen dorthin. Alte
Trainingsarchive, Fallbibliothek, Durable Objects und der BLE-Host bleiben an
ihrem Ort. Kein neues DO und keine neue D1-Datenbank nötig.

## 1. Voraussetzungen / Sicherheitsgrenze

- Bestehendes privates GitHub-Repo und die drei Module. Phase 1–7 des VitaSim-
  Workers müssen tatsächlich auf Cloudflare deployt sein, nicht nur lokal.
- Bestehendes D1 der Prüfunsganwendung. Keine neue Datenbank erstellen und
  bestehende Tabellen nicht zurücksetzen. Vor Änderungen eine autorisierte
  Sicherung anfertigen. Nur zusätzliches Plattform-Schema anlegen.
- Cloudflare Zero Trust / Access für den **neuen** Worker. Nicht den bestehenden
  VitaSim-Worker pauschal mit Access schützen: BLE meldet sich dort weiter per
  Raumcode an. Alte Modul-URLs bleiben zunächst als Rückfall erhalten.
- Plattformmitgliedschaft (D1) und Access-Policy sind zwei getrennte Prüfungen.
  Für Prüfung braucht der Benutzer zusätzlich seine bestehenden app_users-
  Berechtigungen und ggf. Terminzuweisungen im Prüfungsmodul. Ein Plattformadmin
  wird nicht automatisch Prüfungsadmin. Raumcodes bleiben shared-room credentials;
  VitaSim protokolliert noch nicht einzelne Benutzer pro Trainingsaktion.
- Freigabe/Entzug gilt für neue HTTP-/WebSocket-Anfragen. Bereits geöffnete
  VitaSim-WebSockets können bis zum Ende ihrer bestehenden Raumsitzung erhalten
  bleiben; bei dringendem Entzug/Codekompromittierung Raumcodes rotieren und
  betroffene Verbindungen trennen.

## 2. Build auf dem PC (PowerShell)

Im Repository-Root:

    cd apps/pruefung
    npm ci
    npm run build
    cd ../platform
    node prepare.mjs
    node --test tests/*.test.mjs
    python tests/test_platform_schema.py

Die generierte dist/ wird nicht committet. Der Builder übernimmt nur öffentliche
Assets, keine Konfigurationsdateien/Secrets. Die geprüften Daten werden erst
durch Worker-Mitgliedschaftsschutz ausgeliefert. Im Browser werden die
Original-Module mit einer gemeinsamen Navigation ergänzt.

## 3. Cloudflare-Konfiguration

    Copy-Item wrangler.example.jsonc wrangler.platform.local.jsonc

Diese lokale Datei ist gitignored. In VS Code ändern:

- database_name und database_id: genau das bestehende Prüfungs-D1 aus dem
  Cloudflare-Dashboard (Workers & Pages / D1). Migrationspfad beibehalten.
- VITASIM-Service: bestehender Worker rs-digital-vitasim-pilot.
- TEAM_DOMAIN: bestehende Access-Teamdomain; POLICY_AUD: der **neue** AUD der
  Plattform-Access-Anwendung (nicht der alte Prüfungs-AUD).
- WISSEN_GITHUB_OWNER/-REPO/-BRANCH: vorhandenes Inhaltsrepository bestätigen.
  Die Beispielwerte beziehen sich auf die bisherige Wissenssammlung. Kein
  blindes Überschreiben des Live-Repositories durch einen älteren Snapshot.
- Optional bestehende private R2-/KV-Bindings BACKUPS bzw. FEEDBACK_KV aus
  der Wissen-Konfiguration ergänzen, wenn du dessen Feedback/Backup nutzt.
  Cron-Trigger nur bewusst übernehmen und Doppel-Backups vermeiden.

Falls die neue Access-Anwendung noch nicht existiert: Worker zuerst mit AUD-
Platzhalter deployen (JWT-Prüfung schlägt bis zur Einrichtung geschlossen fehl).
Dann in Workers & Pages → rs-digital-platform → Settings → Domains & Routes
am workers.dev-Eintrag Cloudflare Access aktivieren. Zugriff nur für explizit
zugelassene E-Mails/Organisation. AUD der Anwendung und TEAM_DOMAIN eintragen,
erneut deployen. Nie JWT-Prüfung deaktivieren. Preview-URLs sind abgeschaltet.

## 4. D1 – nur neue Tabellen

Vorher richtige Datenbank bestätigen! Aus apps/platform:

    npx wrangler@4 d1 execute rs-digital-test --remote --file ../pruefung/migrations/0016_platform_members.sql --config wrangler.platform.local.jsonc

Das SQL ist additiv und idempotent. Falls der DB-Name abweicht, den Befehl
entsprechend anpassen. Danach initiales Administratorkonto mit der tatsächlich
bei Access verwendeten E-Mail anlegen. Im Cloudflare D1 SQL-Editor:

    INSERT INTO platform_members(email,display_name,active,wissen,redaktion,vitasim,pruefung,admin)
    VALUES ('DEINE-ACCESS-EMAIL','Simon',1,1,1,1,1,1);

E-Mail ersetzen; KEIN Test-Admin, keine Passwortdaten und keine Freigabe an
eine fremde Adresse. Prüfung muss bereits separat eine app_users-Freigabe
haben. Weitere Benutzer können aus der Plattformverwaltung hinzugefügt werden,
nachdem sie auch in der Access-Policy zugelassen sind.

## 5. Secrets und Deployment

    npx wrangler@4 deploy --config wrangler.platform.local.jsonc

Falls Worker neu, zunächst Platzhalter-Deployment wie oben, danach Access.
Für VitaSim (dieselben beiden Ausbildercodes wie beim bestehenden Worker):

    npx wrangler@4 secret put ROOM1_CONTROL --config wrangler.platform.local.jsonc
    npx wrangler@4 secret put ROOM2_CONTROL --config wrangler.platform.local.jsonc

Nie Codes im Git oder Chat eingeben. Die Plattform sendet sie nur intern über
Service Binding an die vorhandene Raumanmeldung. BLE-Zugangscodes und
SESSION_SECRET werden nicht in die Plattform kopiert.

Für live bearbeitbares Wissen:

    npx wrangler@4 secret put WISSEN_GITHUB_TOKEN --config wrangler.platform.local.jsonc
    npx wrangler@4 secret put WISSEN_ADMIN_PIN_SHA256 --config wrangler.platform.local.jsonc
    npx wrangler@4 secret put WISSEN_FEEDBACK_SALT --config wrangler.platform.local.jsonc

Vorhandenen GitHub-Token (minimaler Zugriff auf das bestehende Inhaltsrepo),
PIN-Hash und Feedback-Salt verwenden bzw. geschützt neu erzeugen. Ohne
Wissens-Token wird ein lokaler Read-only-Datenstand sichtbar; Schreiben
schlägt kontrolliert fehl. Redaktion erfordert Plattformrecht AND bisherigen
PIN. Media-Basis-URL muss zur echten Veröffentlichungsadresse passen.
Für bestehende Prüfungs-Mailfunktionen ggf. RESEND_API_KEY und MAIL_FROM
wie beim ursprünglichen Prüfungsworker konfigurieren; keine Mails testen,
die reale Prüfungsteilnehmer betreffen, ohne ausdrückliche Freigabe.

    npx wrangler@4 deploy --config wrangler.platform.local.jsonc

Erwartete URL: https://rs-digital-platform.simon-halas-sh.workers.dev/
Diese URL erst nach erfolgreichem Deployment und Access-Abnahme verwenden.
Das bisherige Pages-Portal nicht sofort löschen oder umstellen.
Bei Bedarf danach eine einfache Weiterleitung vom bisherigen Portal auf diese
neue Adresse einrichten. Der BLE-Connector behält ausdrücklich seine alte
VitaSim-Worker-URL; nicht auf den Plattformhost stellen.

## 6. Abnahme

1. Anmelden mit Access-Admin; Startseite und drei Modulfreigaben prüfen.
2. Wissen mit Lesekonto; Schreib-API muss 403 liefern. Redaktionskonto +
   bestehender PIN, Live-Daten anhand eines unkritischen Entwurfs testen.
3. VitaSim Räume 1 und 2 getrennt betreten. Dasselbe Szenario von zweitem Gerät
   und bestehendem BLE-Connector testen. Insbesondere tatsächlichen
   WebSocket-Handshake über Service Binding prüfen.
4. Prüfung mit vorhandenem Prüfungsaccount öffnen: Termine, Medien,
   Print-/QR-Routen und Rollen. Keine produktiven Prüfungsdaten verändern.
5. Plattformkonto mit nur Wissen anlegen: direkte Prüfungs- und VitaSim-
   URLs und APIs müssen 403 ergeben.
6. Abmelden: Access-Logout plus Plattform-Raumcookies löschen. Direktaufrufe
   müssen erneut authentifiziert werden.

Tests simulieren D1-/Access-Identität am Router und integrieren den echten
VitaSim-Login/DO-Status; keine Live-Cloudflare-Abnahme, kein echtes Access-JWT
oder BLE-Hardwaretest. Die echte Access-Zertifikatsprüfung ist die bereits
verwendete jose-Prüfung des Prüfungsmoduls. Der geführte VitaSim-Overlay und
der Windows-BLE-GUI-Fehler sind unabhängig von dieser Integration offen.
Die Inhalte von Wissen bleiben zunächst im bestehenden GitHub-Inhaltsrepo;
CONTENT_PREFIX ermöglicht später die Ablage unter apps/wissen, nachdem
die Live-Daten und Hilfsmedien kontrolliert übernommen wurden.

Cloudflare-Dokumentation:
https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/http/
https://developers.cloudflare.com/changelog/post/2025-10-03-one-click-access-for-workers/
https://developers.cloudflare.com/workers/static-assets/binding/
