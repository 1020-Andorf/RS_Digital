-- Plattformfreigaben sind von Prüfungsrollen unabhängig. Keine implizite Freigabe.
CREATE TABLE IF NOT EXISTS platform_members (
 email TEXT PRIMARY KEY COLLATE NOCASE,
 display_name TEXT NOT NULL DEFAULT '',
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 wissen INTEGER NOT NULL DEFAULT 0 CHECK(wissen IN (0,1)),
 redaktion INTEGER NOT NULL DEFAULT 0 CHECK(redaktion IN (0,1)),
 vitasim INTEGER NOT NULL DEFAULT 0 CHECK(vitasim IN (0,1)),
 pruefung INTEGER NOT NULL DEFAULT 0 CHECK(pruefung IN (0,1)),
 admin INTEGER NOT NULL DEFAULT 0 CHECK(admin IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS platform_audit (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 actor_email TEXT NOT NULL,
 target_email TEXT NOT NULL,
 action TEXT NOT NULL,
 details TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
