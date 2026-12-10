import test from 'node:test'; import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { openDb } from '../server/db.js'; import { ROOT } from '../server/config.js';

test('a database where the music tables were dropped by the old 0008 gets them back', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kuso-mig-')); const dbPath = join(dir, 't.sqlite'); let { db } = openDb(dbPath, join(ROOT, 'migrations'));
  const tables = () => db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'music_%'").all().map((r) => r.name).sort();
  assert.deepEqual(tables(), ['music_favorites', 'music_playlist_tracks', 'music_playlists', 'music_prefs', 'music_queue', 'music_recent', 'music_tracks']);
  for (const t of ['music_playlist_tracks', 'music_playlists', 'music_favorites', 'music_recent', 'music_prefs', 'music_queue', 'music_tracks']) db.exec('DROP TABLE ' + t);
  db.prepare("DELETE FROM schema_migrations WHERE name = '0010_music_restore.sql'").run(); assert.deepEqual(tables(), []); db.close();
  ({ db } = openDb(dbPath, join(ROOT, 'migrations'))); assert.equal(tables().length, 7); db.close(); rmSync(dir, { recursive: true, force: true });
});
