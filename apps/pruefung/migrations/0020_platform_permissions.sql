-- Preserve existing examination access, and move active editorial grants into the shared account.
ALTER TABLE app_users ADD COLUMN pruefung INTEGER NOT NULL DEFAULT 1 CHECK(pruefung IN (0,1));
ALTER TABLE app_users ADD COLUMN redaktion INTEGER NOT NULL DEFAULT 0 CHECK(redaktion IN (0,1));
UPDATE app_users SET redaktion=1
 WHERE active=1 AND deleted_at IS NULL
 AND EXISTS(SELECT 1 FROM platform_members p WHERE p.email=app_users.email COLLATE NOCASE AND p.active=1 AND p.redaktion=1);
-- Editorial-only accounts keep their existing login; no implicit exam or admin access.
INSERT INTO app_users(id,email,display_name,initials,role,active,pruefung,redaktion)
 SELECT lower(hex(randomblob(16))),lower(trim(p.email)),COALESCE(NULLIF(trim(p.display_name),''),p.email),'RE','reader',1,0,1
 FROM platform_members p
 WHERE p.active=1 AND p.redaktion=1
 AND NOT EXISTS(SELECT 1 FROM app_users a WHERE a.email=p.email COLLATE NOCASE);
