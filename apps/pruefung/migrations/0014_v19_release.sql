-- RS Digital V1.9; additive. Existing user accounts, assessment results and version records preserved.
CREATE TABLE IF NOT EXISTS admin_access_requests (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES app_users(id),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','activated','rejected','expired')),
 requested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 approved_by TEXT REFERENCES app_users(id),
 approved_at TEXT,
 code_hash TEXT,
 expires_at TEXT,
 activated_at TEXT,
 UNIQUE(user_id,status)
);
CREATE INDEX IF NOT EXISTS idx_admin_requests_pending ON admin_access_requests(status,requested_at);
-- Versioned independent negative documentation is already in negative_reports from V1.8.
-- All outstanding commission rechecks and document snapshots remain intact.
