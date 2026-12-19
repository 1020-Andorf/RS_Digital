-- Extend confirmation method for individually authenticated account confirmations.
-- Previous access_plus_pin entries remain unchanged and verifiable.
CREATE TABLE station_confirmations_v10 (
  result_id TEXT PRIMARY KEY REFERENCES station_results(id),
  examiner_id TEXT NOT NULL REFERENCES app_users(id),
  method TEXT NOT NULL CHECK(method IN ('access_plus_pin','access_authenticated')),
  result_version INTEGER NOT NULL,
  confirmed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT INTO station_confirmations_v10(result_id,examiner_id,method,result_version,confirmed_at)
SELECT result_id,examiner_id,method,result_version,confirmed_at FROM station_confirmations;
DROP TABLE station_confirmations;
ALTER TABLE station_confirmations_v10 RENAME TO station_confirmations;
CREATE INDEX IF NOT EXISTS idx_confirmation_examiner ON station_confirmations(examiner_id);
