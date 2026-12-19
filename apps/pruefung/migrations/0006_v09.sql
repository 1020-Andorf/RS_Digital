-- V0.9: manual identity-check exception, never contains the entered DOB or PIN.
CREATE TABLE manual_identity_checks (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES exam_attempts(id),
  actor_id TEXT NOT NULL REFERENCES app_users(id),
  mode TEXT NOT NULL CHECK(mode IN ('station1','station2','preparation','commission')),
  reason TEXT NOT NULL,
  verified_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_manual_identity ON manual_identity_checks(attempt_id,actor_id,mode,verified_at);
