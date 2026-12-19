-- RS Digital V0.6: additive fields and rebuild point constraint, preserving existing results.
PRAGMA defer_foreign_keys=ON;
ALTER TABLE candidates ADD COLUMN street_address TEXT;
ALTER TABLE candidates ADD COLUMN postal_code TEXT;
ALTER TABLE candidates ADD COLUMN city TEXT;
ALTER TABLE candidates ADD COLUMN social_insurance_no TEXT;
CREATE TABLE station_active_slots (
 session_id TEXT NOT NULL REFERENCES exam_sessions(id), station INTEGER NOT NULL CHECK(station IN (1,2)),
 slot INTEGER NOT NULL CHECK(slot IN (1,2)), attempt_id TEXT NOT NULL REFERENCES exam_attempts(id),
 assigned_by TEXT NOT NULL REFERENCES app_users(id), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(session_id,station,slot), UNIQUE(session_id,station,attempt_id)
);
CREATE TABLE identity_verifications (
 result_id TEXT NOT NULL REFERENCES station_results(id), examiner_id TEXT NOT NULL REFERENCES app_users(id),
 verified_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(result_id, examiner_id)
);
CREATE TABLE confirmed_backup AS SELECT * FROM station_confirmations;
DROP TABLE station_confirmations;
DROP TRIGGER IF EXISTS station_results_no_edit_after_confirm;
DROP TRIGGER IF EXISTS station_results_audit;
CREATE TABLE station_results_new (
  id TEXT PRIMARY KEY, attempt_id TEXT NOT NULL REFERENCES exam_attempts(id),
  station INTEGER NOT NULL CHECK(station IN (1,2)),
  role TEXT CHECK(role IS NULL OR role IN ('patient','equipment')),
  scenario TEXT NOT NULL DEFAULT '', variant TEXT NOT NULL DEFAULT '',
  points INTEGER CHECK(points IS NULL OR (points BETWEEN 0 AND 200)),
  negative INTEGER NOT NULL DEFAULT 0 CHECK(negative IN (0,1)),
  ko_criterion INTEGER NOT NULL DEFAULT 0 CHECK(ko_criterion IN (0,1)),
  legacy_scale INTEGER CHECK(legacy_scale IS NULL OR legacy_scale=20),
  identity_checked INTEGER NOT NULL DEFAULT 0 CHECK(identity_checked IN (0,1)),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','confirmed')),
  confirmed_by TEXT REFERENCES app_users(id), confirmed_at TEXT,
  version INTEGER NOT NULL DEFAULT 0, UNIQUE(attempt_id,station),
  CHECK (points IS NULL OR legacy_scale=20 OR negative = CASE WHEN points < 151 OR ko_criterion=1 THEN 1 ELSE 0 END)
);
INSERT INTO station_results_new(id,attempt_id,station,role,scenario,variant,points,negative,ko_criterion,legacy_scale,identity_checked,status,confirmed_by,confirmed_at,version)
SELECT id,attempt_id,station,role,scenario,variant,points,negative,0,20,identity_checked,status,confirmed_by,confirmed_at,version FROM station_results;
DROP TABLE station_results;
ALTER TABLE station_results_new RENAME TO station_results;
CREATE TABLE station_confirmations (
 result_id TEXT PRIMARY KEY REFERENCES station_results(id), examiner_id TEXT NOT NULL REFERENCES app_users(id),
 method TEXT NOT NULL CHECK(method='access_plus_pin'), result_version INTEGER NOT NULL,
 confirmed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT INTO station_confirmations SELECT * FROM confirmed_backup;
DROP TABLE confirmed_backup;
CREATE TRIGGER station_results_no_edit_after_confirm BEFORE UPDATE ON station_results
WHEN OLD.status='confirmed' BEGIN SELECT RAISE(ABORT,'confirmed result cannot be modified'); END;
CREATE TRIGGER station_results_audit AFTER UPDATE ON station_results
BEGIN
 INSERT INTO audit_events(actor_id,action,entity,entity_id,old_value,new_value)
 VALUES(NEW.confirmed_by,CASE WHEN NEW.status='confirmed' THEN 'station_confirmed' ELSE 'station_draft_changed' END,
 'station_result',NEW.id,
 json_object('version',OLD.version,'points',OLD.points,'negative',OLD.negative,'ko_criterion',OLD.ko_criterion,'role',OLD.role,'status',OLD.status),
 json_object('version',NEW.version,'points',NEW.points,'negative',NEW.negative,'ko_criterion',NEW.ko_criterion,'role',NEW.role,'status',NEW.status));
END;
CREATE INDEX idx_results_attempt ON station_results(attempt_id);
CREATE INDEX idx_identity_result ON identity_verifications(result_id);
