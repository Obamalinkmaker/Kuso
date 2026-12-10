-- Kuso accounts (SQLite): username + salted password hash, a JSON blob of saved data, and login sessions.
CREATE TABLE IF NOT EXISTS users (
  name_key   TEXT PRIMARY KEY,
  name       TEXT    NOT NULL,
  salt       TEXT    NOT NULL,
  hash       TEXT    NOT NULL,
  iter       INTEGER NOT NULL,
  data       TEXT    NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  name_key   TEXT    NOT NULL REFERENCES users(name_key) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (name_key);
