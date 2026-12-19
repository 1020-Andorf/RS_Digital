-- V2.1.1: revision-safe account removal. Existing accounts and audit references remain intact.
ALTER TABLE app_users ADD COLUMN deleted_at TEXT;
CREATE INDEX IF NOT EXISTS idx_app_users_deleted_at ON app_users(deleted_at);
