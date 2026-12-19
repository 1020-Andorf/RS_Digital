-- V0.8: commission grading, one-time QR identity for commission, imported question catalog
CREATE TABLE commission_identity_checks (
 attempt_id TEXT NOT NULL REFERENCES exam_attempts(id),
 actor_id TEXT NOT NULL REFERENCES app_users(id),
 verified_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(attempt_id,actor_id)
);
CREATE TABLE commission_grades (
 attempt_id TEXT PRIMARY KEY REFERENCES exam_attempts(id),
 practice1 INTEGER NOT NULL CHECK(practice1 BETWEEN 1 AND 5),
 practice2 INTEGER NOT NULL CHECK(practice2 BETWEEN 1 AND 5),
 oral1 INTEGER NOT NULL CHECK(oral1 BETWEEN 1 AND 5),
 oral2 INTEGER NOT NULL CHECK(oral2 BETWEEN 1 AND 5),
 oral3 INTEGER NOT NULL CHECK(oral3 BETWEEN 1 AND 5),
 average REAL NOT NULL,
 recorded_by TEXT NOT NULL REFERENCES app_users(id),
 recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 is_demo INTEGER NOT NULL DEFAULT 1 CHECK(is_demo=1)
);
CREATE TABLE question_catalog_import (
 number INTEGER PRIMARY KEY CHECK(number BETWEEN 1 AND 300),
 subject INTEGER NOT NULL CHECK(subject BETWEEN 1 AND 3),
 question TEXT NOT NULL,
 short_answer TEXT NOT NULL DEFAULT '',
 content_json TEXT NOT NULL DEFAULT '[]',
 imported_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TRIGGER commission_grades_immutable BEFORE UPDATE ON commission_grades BEGIN SELECT RAISE(ABORT,'Kommissionsnoten sind gesperrt'); END;
CREATE TRIGGER commission_grades_no_delete BEFORE DELETE ON commission_grades BEGIN SELECT RAISE(ABORT,'Kommissionsnoten sind gesperrt'); END;
