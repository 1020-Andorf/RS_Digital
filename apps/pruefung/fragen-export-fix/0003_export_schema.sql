-- Apply only to the ORIGINAL rs_pruefungsfragen database, not rs-digital-test.
-- Current uploaded original worker reads these two tables, while the uploaded migrations do not create them.
CREATE TABLE IF NOT EXISTS question_details (
  question_number INTEGER PRIMARY KEY REFERENCES questions(number) ON DELETE CASCADE,
  short_answer TEXT NOT NULL DEFAULT '',
  subject_area TEXT NOT NULL DEFAULT '',
  source_color TEXT NOT NULL DEFAULT '',
  question_source_page TEXT NOT NULL DEFAULT '',
  answer_source_pages TEXT NOT NULL DEFAULT '',
  source_version TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS question_media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question_number INTEGER NOT NULL REFERENCES questions(number) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/png',
  UNIQUE(question_number, position)
);
CREATE INDEX IF NOT EXISTS idx_question_media_number ON question_media(question_number,position);
