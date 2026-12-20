-- Separate knowledge database; never apply to the existing examination database.
CREATE TABLE IF NOT EXISTS knowledge_content (
 name TEXT PRIMARY KEY, sha TEXT NOT NULL, data TEXT NOT NULL CHECK(json_valid(data) AND json_type(data)='array'),
 changed_at TEXT NOT NULL, message TEXT NOT NULL, actor TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS knowledge_history (
 name TEXT NOT NULL, sha TEXT NOT NULL, data TEXT NOT NULL, changed_at TEXT NOT NULL, message TEXT NOT NULL, actor TEXT NOT NULL,
 PRIMARY KEY(name,sha)
);
CREATE INDEX IF NOT EXISTS knowledge_history_date ON knowledge_history(name,changed_at DESC);
CREATE TRIGGER IF NOT EXISTS knowledge_insert_history AFTER INSERT ON knowledge_content BEGIN
 INSERT INTO knowledge_history VALUES(NEW.name,NEW.sha,NEW.data,NEW.changed_at,NEW.message,NEW.actor);
END;
CREATE TRIGGER IF NOT EXISTS knowledge_update_history AFTER UPDATE ON knowledge_content BEGIN
 INSERT INTO knowledge_history VALUES(NEW.name,NEW.sha,NEW.data,NEW.changed_at,NEW.message,NEW.actor);
END;
CREATE TABLE IF NOT EXISTS knowledge_feedback (key TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)), expires INTEGER);
CREATE TABLE IF NOT EXISTS knowledge_backups (key TEXT PRIMARY KEY, created_at TEXT NOT NULL, revisions TEXT NOT NULL CHECK(json_valid(revisions)));
CREATE TABLE IF NOT EXISTS knowledge_media (id TEXT PRIMARY KEY,name TEXT NOT NULL,type TEXT NOT NULL,length INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS knowledge_media_parts (id TEXT NOT NULL REFERENCES knowledge_media(id) ON DELETE CASCADE, part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(id,part));
-- Temporary private staging rows for the import script (cleared after import).
CREATE TABLE IF NOT EXISTS knowledge_import_parts (name TEXT NOT NULL, part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(name,part));
