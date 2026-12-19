-- V0.5: Additive migration. Never overwrite a confirmed assessment.
CREATE TABLE candidate_qr_tokens (
  attempt_id TEXT PRIMARY KEY REFERENCES exam_attempts(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  issued_by TEXT NOT NULL REFERENCES app_users(id),
  issued_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE examiner_pins (
  user_id TEXT PRIMARY KEY REFERENCES app_users(id),
  salt TEXT NOT NULL,
  digest TEXT NOT NULL,
  iterations INTEGER NOT NULL CHECK(iterations >= 200000),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE station_confirmations (
  result_id TEXT PRIMARY KEY REFERENCES station_results(id),
  examiner_id TEXT NOT NULL REFERENCES app_users(id),
  method TEXT NOT NULL CHECK(method = 'access_plus_pin'),
  result_version INTEGER NOT NULL,
  confirmed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_qr_token_hash ON candidate_qr_tokens(token_hash);
CREATE INDEX idx_confirmation_examiner ON station_confirmations(examiner_id);
