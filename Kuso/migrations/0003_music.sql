-- Music: shared track metadata cache plus per-user favorites, recently played, playlists, preferences and queue.
-- Every per-user table is keyed by users.name_key and is removed with the account.
CREATE TABLE IF NOT EXISTS music_tracks (
  id            TEXT PRIMARY KEY,          -- "au:<audius id>" or "zy:<builtin id>"
  source        TEXT    NOT NULL,
  title         TEXT    NOT NULL,
  artist        TEXT    NOT NULL DEFAULT '',
  artist_id     TEXT,
  artist_handle TEXT,
  artwork       TEXT,
  duration      REAL    NOT NULL DEFAULT 0,
  genre         TEXT,
  permalink     TEXT,
  streamable    INTEGER NOT NULL DEFAULT 1,
  plays         INTEGER NOT NULL DEFAULT 0,
  updated_at    INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS music_favorites (
  name_key TEXT NOT NULL REFERENCES users(name_key) ON DELETE CASCADE,
  track_id TEXT NOT NULL REFERENCES music_tracks(id),
  added_at INTEGER NOT NULL,
  PRIMARY KEY (name_key, track_id)
);
CREATE TABLE IF NOT EXISTS music_recent (
  name_key  TEXT NOT NULL REFERENCES users(name_key) ON DELETE CASCADE,
  track_id  TEXT NOT NULL REFERENCES music_tracks(id),
  played_at INTEGER NOT NULL,
  PRIMARY KEY (name_key, track_id)
);
CREATE INDEX IF NOT EXISTS idx_music_recent_user ON music_recent (name_key, played_at DESC);
CREATE TABLE IF NOT EXISTS music_playlists (
  id          TEXT PRIMARY KEY,
  name_key    TEXT NOT NULL REFERENCES users(name_key) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_music_playlists_name ON music_playlists (name_key, name COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS music_playlist_tracks (
  playlist_id TEXT    NOT NULL REFERENCES music_playlists(id) ON DELETE CASCADE,
  track_id    TEXT    NOT NULL REFERENCES music_tracks(id),
  position    INTEGER NOT NULL,
  added_at    INTEGER NOT NULL,
  PRIMARY KEY (playlist_id, track_id)
);
CREATE INDEX IF NOT EXISTS idx_music_pl_tracks_pos ON music_playlist_tracks (playlist_id, position);
CREATE TABLE IF NOT EXISTS music_prefs (
  name_key   TEXT PRIMARY KEY REFERENCES users(name_key) ON DELETE CASCADE,
  data       TEXT    NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS music_queue (
  name_key   TEXT PRIMARY KEY REFERENCES users(name_key) ON DELETE CASCADE,
  data       TEXT    NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL
);
