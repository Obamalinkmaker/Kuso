-- KUSO Cloud: per-user folders, file metadata (the bytes live on disk, never in the database), synced bookmarks, and a security event log.
CREATE TABLE IF NOT EXISTS cloud_folders (
  id         TEXT PRIMARY KEY,
  owner      TEXT NOT NULL REFERENCES users(name_key) ON DELETE CASCADE,
  parent_id  TEXT REFERENCES cloud_folders(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cloud_folders_owner ON cloud_folders (owner, parent_id);
CREATE TABLE IF NOT EXISTS cloud_files (
  id         TEXT PRIMARY KEY,
  owner      TEXT NOT NULL REFERENCES users(name_key) ON DELETE CASCADE,
  folder_id  TEXT REFERENCES cloud_folders(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  mime       TEXT NOT NULL,
  size       INTEGER NOT NULL,
  sha256     TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cloud_files_owner ON cloud_files (owner, folder_id);
CREATE TABLE IF NOT EXISTS cloud_bookmarks (
  id         TEXT PRIMARY KEY,
  owner      TEXT NOT NULL REFERENCES users(name_key) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  url        TEXT NOT NULL,
  folder     TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  UNIQUE (owner, url)
);
CREATE TABLE IF NOT EXISTS security_events (
  id     INTEGER PRIMARY KEY AUTOINCREMENT,
  at     INTEGER NOT NULL,
  kind   TEXT    NOT NULL,
  ip     TEXT,
  owner  TEXT,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_security_owner ON security_events (owner, id);
