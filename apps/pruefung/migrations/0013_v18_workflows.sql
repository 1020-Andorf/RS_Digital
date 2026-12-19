-- V1.8 – additive changes only. Never modify original signed/confirmed rows.
CREATE TABLE IF NOT EXISTS exam_user_assignments (
 session_id TEXT NOT NULL REFERENCES exam_sessions(id),
 user_id TEXT NOT NULL REFERENCES app_users(id),
 function TEXT NOT NULL CHECK(function IN ('examiner','observer','commission','reader')),
 assigned_by TEXT NOT NULL REFERENCES app_users(id),
 assigned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(session_id,user_id,function)
);
-- Keep previous access to pre-existing appointments on migration; future appointments require explicit assignment.
INSERT OR IGNORE INTO exam_user_assignments(session_id,user_id,function,assigned_by)
SELECT s.id,u.id,CASE WHEN g.user_id IS NOT NULL THEN 'observer' ELSE u.role END,
 (SELECT id FROM app_users WHERE role='admin' AND active=1 ORDER BY id LIMIT 1)
FROM exam_sessions s CROSS JOIN app_users u
LEFT JOIN user_grants g ON g.user_id=u.id AND g.permission='question_observer'
WHERE u.role IN ('examiner','commission','reader') AND EXISTS(SELECT 1 FROM app_users WHERE role='admin' AND active=1);
CREATE INDEX IF NOT EXISTS idx_assignments_user ON exam_user_assignments(user_id,session_id);
CREATE TABLE IF NOT EXISTS station_result_corrections (
 id TEXT PRIMARY KEY,
 result_id TEXT NOT NULL REFERENCES station_results(id),
 revision INTEGER NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('patient','equipment')),
 scenario TEXT NOT NULL,variant TEXT NOT NULL,
 points INTEGER NOT NULL CHECK(points BETWEEN 0 AND 200),
 ko_criterion INTEGER NOT NULL CHECK(ko_criterion IN (0,1)),
 negative INTEGER NOT NULL CHECK(negative IN (0,1)),
 reason TEXT NOT NULL,
 prior_json TEXT NOT NULL,
 approved_by TEXT NOT NULL REFERENCES app_users(id),
 corrected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 UNIQUE(result_id,revision),
 CHECK(negative=CASE WHEN points<151 OR ko_criterion=1 THEN 1 ELSE 0 END)
);
CREATE INDEX IF NOT EXISTS idx_corrections_result ON station_result_corrections(result_id,revision DESC);
CREATE VIEW IF NOT EXISTS effective_station_results AS
 SELECT r.id,r.attempt_id,r.station,
 COALESCE(c.role,r.role) AS role,
 COALESCE(c.scenario,r.scenario) AS scenario,
 COALESCE(c.variant,r.variant) AS variant,
 COALESCE(c.points,r.points) AS points,
 COALESCE(c.negative,r.negative) AS negative,
 r.identity_checked,r.status,r.confirmed_by,r.confirmed_at,r.version,
 COALESCE(c.ko_criterion,r.ko_criterion) AS ko_criterion,
 CASE WHEN c.id IS NOT NULL THEN NULL ELSE r.legacy_scale END AS legacy_scale,
 c.id AS correction_id
 FROM station_results r LEFT JOIN station_result_corrections c ON c.id=(
 SELECT c2.id FROM station_result_corrections c2 WHERE c2.result_id=r.id ORDER BY c2.revision DESC LIMIT 1);
CREATE TABLE IF NOT EXISTS negative_reports (
 id TEXT PRIMARY KEY,
 result_id TEXT NOT NULL REFERENCES station_results(id),
 correction_revision INTEGER NOT NULL DEFAULT 0,
 description TEXT NOT NULL,
 measures TEXT NOT NULL DEFAULT '',
 authored_by TEXT NOT NULL REFERENCES app_users(id),
 recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 version INTEGER NOT NULL DEFAULT 1,
 UNIQUE(result_id,correction_revision)
);
CREATE TABLE IF NOT EXISTS commission_rechecks (
 attempt_id TEXT PRIMARY KEY REFERENCES exam_attempts(id),
 required_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 cause TEXT NOT NULL,
 cleared_at TEXT,
 cleared_by TEXT REFERENCES app_users(id)
);
CREATE TABLE IF NOT EXISTS commission_grade_revisions (
 id TEXT PRIMARY KEY,
 attempt_id TEXT NOT NULL REFERENCES exam_attempts(id),
 revision INTEGER NOT NULL,
 practice1 INTEGER NOT NULL CHECK(practice1 BETWEEN 1 AND 5),
 practice2 INTEGER NOT NULL CHECK(practice2 BETWEEN 1 AND 5),
 oral1 INTEGER NOT NULL CHECK(oral1 BETWEEN 1 AND 5),
 oral2 INTEGER NOT NULL CHECK(oral2 BETWEEN 1 AND 5),
 oral3 INTEGER NOT NULL CHECK(oral3 BETWEEN 1 AND 5),
 average REAL,
 reason TEXT NOT NULL,
 recorded_by TEXT NOT NULL REFERENCES app_users(id),
 recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 UNIQUE(attempt_id,revision)
);
CREATE VIEW IF NOT EXISTS effective_commission_grades AS
 SELECT g.attempt_id,COALESCE(r.practice1,g.practice1) AS practice1,
 COALESCE(r.practice2,g.practice2) AS practice2,
 COALESCE(r.oral1,g.oral1) AS oral1,
 COALESCE(r.oral2,g.oral2) AS oral2,
 COALESCE(r.oral3,g.oral3) AS oral3,
 CASE WHEN r.id IS NOT NULL THEN r.average ELSE g.average END AS average,
 COALESCE(r.recorded_by,g.recorded_by) AS recorded_by,
 COALESCE(r.recorded_at,g.recorded_at) AS recorded_at,
 g.is_demo, r.id AS correction_id
 FROM commission_grades g LEFT JOIN commission_grade_revisions r ON r.id=(
 SELECT x.id FROM commission_grade_revisions x WHERE x.attempt_id=g.attempt_id ORDER BY x.revision DESC LIMIT 1);
CREATE TABLE IF NOT EXISTS document_versions (
 id TEXT PRIMARY KEY,attempt_id TEXT NOT NULL REFERENCES exam_attempts(id),
 version INTEGER NOT NULL,created_by TEXT NOT NULL REFERENCES app_users(id),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 snapshot_json TEXT NOT NULL, content_sha256 TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'current' CHECK(status IN ('current','superseded')),
 UNIQUE(attempt_id,version)
);
CREATE TABLE IF NOT EXISTS qr_email_deliveries (
 id TEXT PRIMARY KEY,attempt_id TEXT NOT NULL REFERENCES exam_attempts(id),
 recipient TEXT NOT NULL,recipient_name TEXT NOT NULL,
 sent_by TEXT NOT NULL REFERENCES app_users(id),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 status TEXT NOT NULL CHECK(status IN ('sent','failed','pending')),
 provider_id TEXT, error_code TEXT,
 token_hash TEXT NOT NULL,
 UNIQUE(attempt_id,token_hash)
);
