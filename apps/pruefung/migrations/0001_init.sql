PRAGMA foreign_keys=ON;
CREATE TABLE app_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  initials TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','examiner','commission','reader')),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE TABLE exam_sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  exam_date TEXT NOT NULL,
  venue TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('draft','active','closed'))
);
CREATE TABLE candidates (
  id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  birth_date TEXT NOT NULL,
  personnel_no TEXT
);
CREATE TABLE exam_attempts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES exam_sessions(id),
  candidate_id TEXT NOT NULL REFERENCES candidates(id),
  exam_number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','closed','cancelled')),
  UNIQUE(session_id,candidate_id)
);
CREATE TABLE practice_teams (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES exam_sessions(id),
  station INTEGER NOT NULL CHECK(station IN (1,2)),
  label TEXT NOT NULL
);
CREATE TABLE team_members (
  team_id TEXT NOT NULL REFERENCES practice_teams(id),
  attempt_id TEXT NOT NULL REFERENCES exam_attempts(id),
  PRIMARY KEY(team_id,attempt_id)
);
CREATE UNIQUE INDEX idx_one_team_per_attempt_station ON team_members(attempt_id,team_id);
CREATE TABLE station_results (
  id TEXT PRIMARY KEY,
  attempt_id TEXT NOT NULL REFERENCES exam_attempts(id),
  station INTEGER NOT NULL CHECK(station IN (1,2)),
  role TEXT CHECK(role IS NULL OR role IN ('patient','equipment')),
  scenario TEXT NOT NULL DEFAULT '',
  variant TEXT NOT NULL DEFAULT '',
  points INTEGER CHECK(points IS NULL OR (points BETWEEN 0 AND 20)),
  negative INTEGER NOT NULL DEFAULT 0 CHECK(negative IN (0,1)),
  identity_checked INTEGER NOT NULL DEFAULT 0 CHECK(identity_checked IN (0,1)),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','confirmed')),
  confirmed_by TEXT REFERENCES app_users(id),
  confirmed_at TEXT,
  version INTEGER NOT NULL DEFAULT 0,
  UNIQUE(attempt_id,station)
);
CREATE TABLE commission_questions (
  attempt_id TEXT NOT NULL REFERENCES exam_attempts(id),
  slot INTEGER NOT NULL CHECK(slot BETWEEN 1 AND 5),
  category TEXT NOT NULL,
  question_number TEXT NOT NULL DEFAULT '',
  updated_by TEXT REFERENCES app_users(id),
  updated_at TEXT,
  PRIMARY KEY(attempt_id,slot)
);
CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  actor_id TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT
);
CREATE TRIGGER station_results_no_edit_after_confirm BEFORE UPDATE ON station_results
WHEN OLD.status='confirmed' BEGIN SELECT RAISE(ABORT,'confirmed result cannot be modified'); END;
CREATE TRIGGER station_results_audit AFTER UPDATE ON station_results
BEGIN
 INSERT INTO audit_events(actor_id,action,entity,entity_id,old_value,new_value)
 VALUES(NEW.confirmed_by,CASE WHEN NEW.status='confirmed' THEN 'station_confirmed' ELSE 'station_draft_changed' END,
 'station_result',NEW.id,
 json_object('version',OLD.version,'points',OLD.points,'negative',OLD.negative,'role',OLD.role,'status',OLD.status),
 json_object('version',NEW.version,'points',NEW.points,'negative',NEW.negative,'role',NEW.role,'status',NEW.status));
END;
CREATE INDEX idx_results_attempt ON station_results(attempt_id);
CREATE INDEX idx_attempts_session ON exam_attempts(session_id);
CREATE INDEX idx_team_members_attempt ON team_members(attempt_id);
