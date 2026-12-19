-- V0.7: additive and preserves original app_users foreign keys.
CREATE TABLE IF NOT EXISTS question_preparations (
 attempt_id TEXT PRIMARY KEY REFERENCES exam_attempts(id),
 observer_id TEXT NOT NULL REFERENCES app_users(id),
 identity_verified_at TEXT NOT NULL,
 assigned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 status TEXT NOT NULL DEFAULT 'assigned' CHECK(status IN ('assigned','in_preparation','ready')),
 version INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS commission_closures (
 attempt_id TEXT PRIMARY KEY REFERENCES exam_attempts(id),
 closed_by TEXT NOT NULL REFERENCES app_users(id),
 closed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 method TEXT NOT NULL DEFAULT 'access_plus_pin',
 note TEXT NOT NULL DEFAULT ''
);
-- Observer role is mapped to existing 'reader' + grant, without modifying original CHECK constraint.
CREATE TABLE IF NOT EXISTS user_grants (
 user_id TEXT NOT NULL REFERENCES app_users(id),
 permission TEXT NOT NULL CHECK(permission IN ('question_observer')),
 PRIMARY KEY(user_id,permission)
);
CREATE INDEX IF NOT EXISTS idx_preparation_status ON question_preparations(status);
