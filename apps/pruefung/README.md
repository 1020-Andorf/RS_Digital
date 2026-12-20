> **Historische Modul-/Migrationsanleitung:** Produktives Deployment nur noch über `apps/platform/wrangler.platform.local.jsonc`. Alte Deployment- und Importbefehle nicht erneut ausführen. Aktueller Ablauf: [Plattform-Anleitung](../platform/README.md).

# RS Digital V2.1.1

**Neue Installationsanleitung:** `INSTALLATION_V211.md` (enthält notwendige D1-Migration).

# RS Digital V2.0 – Installation und Test

**Status:** Entwicklungs-/Testversion auf Basis V1.9, nur fiktive Daten. Kein rechtlich freigegebener Prüfungsbetrieb. Der Client- und Server-JavaScript-Code wurde syntaktisch geprüft, die D1-Migrationsfolge und eine Terminabschluss-Abfrage mit SQLite getestet. Ein vollständiger esbuild/npm-Build und Live-Tablet-/Cloudflare-Test konnten hier nicht durchgeführt werden.

## Änderungen gegenüber V1.9

- **Keine permanente gelbe SVNr-Warnbox** mehr am Seitenanfang. Die Testumgebung bleibt im Kopf/Fuß erkennbar, aber es gibt keine störende Warnleiste.
- **Toast-Benachrichtigungen** am unteren Bildschirmrand; Erfolg/Info nach ~3 Sekunden, Fehlermeldungen nach ~5,5 Sekunden ausgeblendet. Auf mobilen Geräten ohne Überlappung des Formulars.
- **Website-Modaldialoge** für Rückfragen und Freigaben (einschließlich Fragenkontrolle, Negativbewertung, Archivierung und QR-Versand) statt `window.confirm`/`window.prompt`.
- **Interne Station** und **Trauma Station** statt Praxisstation 1 und 2 in Navigation, Bewertungsübersicht, Protokoll- und Negativprotokoll-Druckansicht. Interne Datenbank-Stationen-ID 1/2 bleiben unverändert.
- **Lagebild** in der Vorbereitung als normale sechste Frage mit einfachem Texteingabefeld statt grün hinterlegtem Sonderkasten. In der Kommission weiterhin aufklappbar.
- Im Bereich **Verwaltung** gibt es keine separate Negativprotokoll-Liste mehr. Bereits bestehende individuelle Negativprotokolle bleiben im Reiter **Prüfungsprotokolle** verfügbar.
- **QR-Ausweise per E-Mail** befinden sich direkt nach **QR-Codes erzeugen/herunterladen**.
- **Prüfungstermin abschließen** auf der Startseite für Administratoren. Der Server lässt den Abschluss nur zu, wenn jeder nicht archivierte/nicht stornierte Prüfling eine abgeschlossene Kommissionsbewertung und eine aktuelle gespeicherte Dokumentversion besitzt und keine offene Kommissions-Neubeurteilung existiert. Abgeschlossene Termine sind schreibgeschützt; in der Anwendung werden nur Übersichten/Protokolle angezeigt.
- Die Identitätsprüfung in Vorbereitung/Kommission wird nach erfolgreichem Abschluss einschließlich Feedback geleert.

## Installation unter Windows

1. Den derzeit funktionierenden **V1.9-Projektordner** als Backup sichern.
2. Dieses ZIP in einen **neuen Ordner** entpacken. `wrangler.jsonc` aus dem funktionierenden V1.9-Projekt übernehmen; keine Platzhalterkonfiguration verwenden.
3. In VS Code den neuen Ordner öffnen und **lokal prüfen**:

```powershell
npm.cmd install
npm.cmd run check
npm.cmd run build
```

Wenn diese Befehle nicht erfolgreich sind, **nicht deployen**.

4. Die bisherige D1-Testdatenbank vor der Veröffentlichung sichern:

```powershell
npx.cmd wrangler d1 export rs-digital-test --remote --output=./backup-before-v20.sql
```

5. **Keine neue D1-Migration erforderlich**, wenn V1.9 installiert ist. Der neue Terminabschluss nutzt den bestehenden `exam_sessions.status='closed'` und erzeugt ein Audit-Ereignis.
6. Neue Version veröffentlichen:

```powershell
npm.cmd run deploy
```

7. Danach im Browser `Strg + F5`, auf dem Tablet gegebenenfalls den Website-Cache aktualisieren.

### Funktionstest

- Prüfe die Erfolgs-Toastmeldung: Sie erscheint unten und verschwindet nach etwa drei Sekunden. Fehlermeldungen bleiben etwa 5,5 Sekunden sichtbar.
- Prüfe die Fragenfreigabe: Es öffnet sich ein Dialog **in der Website**, nicht ein Browser-Popup.
- Prüfe, dass die SVNr-Testwarnleiste nicht mehr angezeigt wird.
- Vergleiche die Namen in Navigation und Protokollen: **Interne Station / Trauma Station**.
- Öffne unter Verwaltung **QR-Code-Erstellung**, danach unmittelbar den QR-E-Mail-Versand.
- Versuche einen Termin mit noch offenen Prüfungen abzuschließen: Der Server muss mit einer verständlichen Fehlermeldung ablehnen.
- Schließe erst nach allen Kommissionsprotokollen und erstellten Dokumentversionen einen Testtermin ab; prüfe, dass neue Bewertungen gesperrt sind und die Protokolle lesbar bleiben.

## QR-Ausweise per E-Mail (Resend)

**Datenschutz und Versandrisiko:** Der bestehende V1.9-Versand erzeugt für den Teilnehmer vor dem Versand einen neuen QR-Token. Sollte die E-Mail danach fehlschlagen, kann ein alter QR-Code ungültig sein. Deswegen **nur mit Testpersonen/Testadressen testen**; in einer produktiven Version sollte die Rotation als gesicherter mehrstufiger Prozess umgebaut werden. Der QR-Code enthält einen zufälligen Token, nicht die SVNr oder das Geburtsdatum. Die beschriftete PNG-Anlage enthält jedoch den Namen und die Prüfungsnummer und ist daher personenbezogen.

1. In Resend anmelden und eine **eigene verifizierte Absenderdomain** hinterlegen; DNS/SPF/DKIM gemäß Anbieter einrichten.
2. In Resend einen API-Schlüssel nur für den Versand erstellen und sicher aufbewahren.
3. In VS Code im Projektordner in Cloudflare als Worker-Secrets setzen:

```powershell
npx.cmd wrangler secret put RESEND_API_KEY
npx.cmd wrangler secret put MAIL_FROM
```

Bei `MAIL_FROM` eine Adresse deiner verifizierten Domain eingeben, z. B. `pruefung@deine-domain.at`. Keine Secrets im Code oder GitHub speichern.
4. Worker ggf. erneut veröffentlichen, unter **Verwaltung → QR-Codes** einen QR-Ausweis für eine fiktive Testperson erzeugen, **danach** den E-Mail-Versandbereich nutzen.
5. Empfängeradresse prüfen, den ausdrücklich freizugebenden Versand testen und Zustellstatus im Resend-Dashboard sowie im RS-Digital-Versandprotokoll kontrollieren. Maximal 20 Empfänger in einem Sammelvorgang.
6. Teilnehmer müssen ihren QR nicht zwingend verwenden: Die persönliche Identitätskontrolle bleibt verpflichtend.

**Österreich/DSGVO:** Erst mit verantwortlicher Organisation/Datenschutzstelle prüfen, welche Teilnehmerdaten notwendig sind, ob SVNr überhaupt erfasst werden darf bzw. benötigt wird, und welche Auftragsverarbeiter-/Drittlandtransferbedingungen für Cloudflare und Resend gelten. Resend speichert E-Mail-Daten in den USA. Keinen Echtdatenversand ohne rechtliche und technische Freigabe durchführen.

## Sicherheit und Grenzen

- Zugriff erfolgt weiterhin über Cloudflare Access mit individuellen E-Mail-Konten und serverseitigen Rollen, nicht über einen QR-Code allein.
- Terminabschluss erfordert Adminrechte und wird im Audit-Protokoll festgehalten. Es gibt keinen automatischen Terminabschluss und keine unkontrollierte Rückkehr zum Status `active`.
- Dokumente sind weiterhin Browser-Druckansichten mit manuellen Unterschriftenfeldern, keine qualifiziert signierten PDF-Dateien.
- Vor Echtbetrieb notwendig: End-to-End-Tests auf den Tablets, Berechtigungs- und Penetrationstests, Backup-/Restore-Test, Datenschutzkonzept, AV-Verträge, Aufbewahrungs- und Signaturprüfung.
