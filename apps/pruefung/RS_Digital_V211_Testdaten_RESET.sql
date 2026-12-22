-- RS Digital V2.1.1: ALLE PRUEFUNGS-TESTDATEN ZURUECKSETZEN
-- NUR fuer die ausschliessliche TESTDATENBANK rs-digital-test.
-- UNWIDERRUFLICH in dieser Datenbank nach Ausfuehrung; vorher D1 Export erstellen.
-- Entfernt ALLE Termine, Teilnehmer, Antritte, Stationen, Kommissionsdaten,
-- QR-Tokens, E-Mail-Versandprotokolle, Korrekturen und Protokollversionen.
-- ERHAELTEN: app_users (einschl. Admin), user_grants, admin_access_requests,
-- examiner_pins, question_catalog_import, audit_events und D1-Migrationen.
-- Achtung: audit_events koennen weiterhin personenbezogene Testangaben enthalten!
-- Schutztrigger commission_grades_no_delete wird innerhalb des Batches
-- voruebergehend entfernt und am Ende wiederhergestellt.
-- Vorher ALLE laufenden Prüfungen abbrechen/freigeben und beide VitaSim-Räume prüfen.
-- Keine PRAGMA foreign_keys=OFF erforderlich: Loeschreihenfolge FK-konform.

DROP TRIGGER IF EXISTS commission_grades_no_delete;
DELETE FROM document_versions;
DELETE FROM qr_email_deliveries;
DELETE FROM negative_reports;
DELETE FROM station_result_corrections;
DELETE FROM commission_grade_revisions;
DELETE FROM commission_rechecks;
DELETE FROM exam_user_assignments;
DELETE FROM station_confirmations;
DELETE FROM identity_verifications;
DELETE FROM manual_identity_checks;
DELETE FROM commission_identity_checks;
DELETE FROM commission_grades;
DELETE FROM commission_closures;
DELETE FROM question_preparations;
DELETE FROM candidate_qr_tokens;
DELETE FROM exam_simulation_protocols;
DELETE FROM exam_simulations;
DELETE FROM station_active_slots;
DELETE FROM team_members;
DELETE FROM practice_teams;
DELETE FROM commission_questions;
DELETE FROM station_results;
DELETE FROM exam_attempts;
DELETE FROM candidates;
DELETE FROM exam_sessions;

-- Schutz gegen Loeschung bestaetigter Kommissionsnoten wiederherstellen.
CREATE TRIGGER commission_grades_no_delete
BEFORE DELETE ON commission_grades
BEGIN
  SELECT RAISE(ABORT, 'Kommissionsnoten sind gesperrt');
END;
