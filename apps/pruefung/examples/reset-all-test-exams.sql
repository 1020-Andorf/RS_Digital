-- NUR TESTDATEN! Entfernt ALLE Prüfungstermine und Prüflinge aller Jahre,
-- inklusive Bewertungen, Nachweisen, QR-Token und Kommissionsfragen.
-- Behält app_users, user_grants, examiner_pins, question_catalog_import und audit_events.
-- VORHER: wrangler d1 export rs-digital-test --remote --output=./backup-v11.sql
-- Niemals für eine Datenbank mit Echtdaten verwenden.
DELETE FROM station_confirmations;
DELETE FROM identity_verifications;
DELETE FROM manual_identity_checks;
DELETE FROM commission_identity_checks;
DELETE FROM commission_grades;
DELETE FROM commission_closures;
DELETE FROM question_preparations;
DELETE FROM candidate_qr_tokens;
DELETE FROM station_active_slots;
DELETE FROM team_members;
DELETE FROM practice_teams;
DELETE FROM commission_questions;
DELETE FROM station_results;
DELETE FROM exam_attempts;
DELETE FROM candidates;
DELETE FROM exam_sessions;
