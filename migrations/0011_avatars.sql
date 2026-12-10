-- Profile pictures: one image/video per account, stored in the database (size-capped by the route).
CREATE TABLE IF NOT EXISTS avatars (
  name_key   TEXT PRIMARY KEY REFERENCES users(name_key) ON DELETE CASCADE,
  mime       TEXT    NOT NULL,
  data       BLOB    NOT NULL,
  updated_at INTEGER NOT NULL
);
