-- Profile bios (formatted text, up to 500 characters). Removed together with the account.
CREATE TABLE IF NOT EXISTS profiles (
  name_key   TEXT PRIMARY KEY REFERENCES users(name_key) ON DELETE CASCADE,
  bio        TEXT    NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);
