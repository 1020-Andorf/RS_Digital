-- V1.4: reversible archive markers. No permanent deletion of examination records.
ALTER TABLE exam_sessions ADD COLUMN archived_at TEXT;
ALTER TABLE exam_attempts ADD COLUMN archived_at TEXT;
CREATE INDEX IF NOT EXISTS idx_exam_sessions_archived_at ON exam_sessions(archived_at);
CREATE INDEX IF NOT EXISTS idx_exam_attempts_archived_at ON exam_attempts(archived_at);
