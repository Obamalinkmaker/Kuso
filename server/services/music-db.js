// Persistence for music: trusted track metadata cache + per-user favorites, history, playlists, prefs and queue.
// Track metadata is only ever written from Audius responses or the built-in catalogue, never from client input.
import { randomBytes } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tx } from '../db.js';
import { httpError } from '../http.js';
import { AudiusError } from './audius.js';

export const TRACK_ID_RE = /^(au|zy):[A-Za-z0-9_-]{1,40}$/;
export const LIMITS = { playlists: 50, tracksPerPlaylist: 500, favorites: 2000, recent: 100, queue: 200, name: 60 };
const STALE_MS = 7 * 86400_000;

export function loadBuiltin(root) {
  const file = join(root, 'audio', 'tracks.json');
  if (!existsSync(file)) return new Map();
  const out = new Map();
  for (const t of JSON.parse(readFileSync(file, 'utf8')).tracks || []) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(t.id || '')) continue;
    out.set('zy:' + t.id, { id: 'zy:' + t.id, source: 'builtin', title: t.title, artist: t.artist || '', artistId: null, artistHandle: null, art: `/img/tracks/${t.id}.svg`, duration: Number(t.duration) || 0, genre: null, plays: 0, permalink: t.source || null, streamable: true, unavailableReason: null, file: t.file, license: t.license || '', sourceUrl: t.source || '' });
  }
  return out;
}

export function createMusicDb(db, audius, builtin) {
  const upsert = db.prepare(`INSERT INTO music_tracks (id, source, title, artist, artist_id, artist_handle, artwork, duration, genre, permalink, streamable, plays, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title, artist=excluded.artist, artist_id=excluded.artist_id, artist_handle=excluded.artist_handle, artwork=excluded.artwork,
      duration=excluded.duration, genre=excluded.genre, permalink=excluded.permalink, streamable=excluded.streamable, plays=excluded.plays, updated_at=excluded.updated_at`);
  const save = (t) => upsert.run(t.id, t.source, t.title, t.artist || '', t.artistId, t.artistHandle, t.art, t.duration || 0, t.genre, t.permalink, t.streamable ? 1 : 0, t.plays || 0, Date.now());
  const saveMany = (list) => { if (list.length) tx(db, () => list.forEach(save)); return list; };
  for (const t of builtin.values()) save(t);

  const rowToTrack = (r) => {
    if (r.source === 'builtin') return builtin.has(r.id) ? { ...builtin.get(r.id) } : null;
    const raw = r.id.slice(3);
    return { id: r.id, source: r.source, title: r.title, artist: r.artist, artistId: r.artist_id, artistHandle: r.artist_handle, art: r.artwork, duration: r.duration, genre: r.genre, plays: r.plays, permalink: r.permalink,
      streamable: !!r.streamable, unavailableReason: r.streamable ? null : 'This track is not available for streaming.', file: r.streamable ? `/api/music/stream/${encodeURIComponent(raw)}` : null };
  };
  const getRow = (id) => db.prepare('SELECT * FROM music_tracks WHERE id = ?').get(id);

  /** Return a trusted track record for an id, fetching it from Audius if we have not seen it (or it is stale). */
  async function ensureTrack(id) {
    if (!TRACK_ID_RE.test(id || '')) throw httpError(400, 'bad_track', 'That is not a valid track id.');
    if (id.startsWith('zy:')) { const b = builtin.get(id); if (!b) throw httpError(404, 'not_found', 'Unknown built-in track.'); return { ...b }; }
    const row = getRow(id);
    if (row && Date.now() - row.updated_at < STALE_MS) return rowToTrack(row);
    try { const t = await audius.track(id.slice(3)); save(t); return t; }
    catch (e) {
      if (row) return rowToTrack(row); // Audius is down but we already know this track
      if (e instanceof AudiusError) throw httpError(e.status === 404 ? 404 : 502, e.status === 404 ? 'not_found' : 'upstream_error', e.status === 404 ? 'That track could not be found.' : 'Could not verify that track with Audius right now. Try again in a moment.');
      throw e;
    }
  }
  const tracksByIds = (ids) => ids.map((id) => { const r = getRow(id); return r ? rowToTrack(r) : null; }).filter(Boolean);
  const withState = (rows) => rows.map(rowToTrack).filter(Boolean);

  const m = {
    saveMany, ensureTrack, builtin: () => [...builtin.values()].map((t) => ({ ...t })),

    favorites: (u) => withState(db.prepare(`SELECT t.* FROM music_favorites f JOIN music_tracks t ON t.id = f.track_id WHERE f.name_key = ? ORDER BY f.added_at DESC`).all(u)),
    async addFavorite(u, id) {
      const t = await ensureTrack(id);
      if (db.prepare('SELECT COUNT(*) c FROM music_favorites WHERE name_key = ?').get(u).c >= LIMITS.favorites) throw httpError(409, 'limit', 'You have reached the favorites limit.');
      db.prepare('INSERT OR IGNORE INTO music_favorites (name_key, track_id, added_at) VALUES (?, ?, ?)').run(u, t.id, Date.now());
      return t;
    },
    removeFavorite: (u, id) => db.prepare('DELETE FROM music_favorites WHERE name_key = ? AND track_id = ?').run(u, id).changes > 0,

    recent: (u) => withState(db.prepare(`SELECT t.* FROM music_recent r JOIN music_tracks t ON t.id = r.track_id WHERE r.name_key = ? ORDER BY r.played_at DESC LIMIT ?`).all(u, LIMITS.recent)),
    async recordPlay(u, id) {
      const t = await ensureTrack(id);
      tx(db, () => {
        db.prepare('INSERT INTO music_recent (name_key, track_id, played_at) VALUES (?, ?, ?) ON CONFLICT(name_key, track_id) DO UPDATE SET played_at = excluded.played_at').run(u, t.id, Date.now());
        db.prepare(`DELETE FROM music_recent WHERE name_key = ? AND track_id NOT IN (SELECT track_id FROM music_recent WHERE name_key = ? ORDER BY played_at DESC LIMIT ?)`).run(u, u, LIMITS.recent);
      });
      return t;
    },
    clearRecent: (u) => db.prepare('DELETE FROM music_recent WHERE name_key = ?').run(u).changes,

    playlists(u) {
      const pls = db.prepare('SELECT id, name, description, created_at, updated_at FROM music_playlists WHERE name_key = ? ORDER BY created_at').all(u);
      return pls.map((p) => ({ ...p, createdAt: p.created_at, updatedAt: p.updated_at, created_at: undefined, updated_at: undefined, tracks: m.playlistTracks(p.id) }));
    },
    playlistTracks: (pid) => withState(db.prepare(`SELECT t.* FROM music_playlist_tracks pt JOIN music_tracks t ON t.id = pt.track_id WHERE pt.playlist_id = ? ORDER BY pt.position`).all(pid)),
    ownPlaylist(u, pid) {
      const p = db.prepare('SELECT id, name, description FROM music_playlists WHERE id = ? AND name_key = ?').get(pid, u); // ownership is part of every lookup
      if (!p) throw httpError(404, 'not_found', 'Playlist not found.');
      return p;
    },
    createPlaylist(u, name, description = '') {
      const n = String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
      if (!n) throw httpError(400, 'invalid_name', 'Enter a playlist name.');
      if (n.length > LIMITS.name) throw httpError(400, 'invalid_name', `Playlist names can be at most ${LIMITS.name} characters.`);
      if (db.prepare('SELECT COUNT(*) c FROM music_playlists WHERE name_key = ?').get(u).c >= LIMITS.playlists) throw httpError(409, 'limit', `You can have up to ${LIMITS.playlists} playlists.`);
      const id = randomBytes(9).toString('base64url'); const now = Date.now();
      try { db.prepare('INSERT INTO music_playlists (id, name_key, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, u, n, String(description || '').slice(0, 300), now, now); }
      catch { throw httpError(409, 'name_taken', 'You already have a playlist with that name.'); }
      return { id, name: n, description: String(description || '').slice(0, 300), createdAt: now, updatedAt: now, tracks: [] };
    },
    updatePlaylist(u, pid, { name, description }) {
      const p = m.ownPlaylist(u, pid);
      const n = name === undefined ? p.name : String(name).replace(/[\u0000-\u001f\u007f]/g, '').trim();
      if (!n || n.length > LIMITS.name) throw httpError(400, 'invalid_name', `Playlist names need 1-${LIMITS.name} characters.`);
      try { db.prepare('UPDATE music_playlists SET name = ?, description = ?, updated_at = ? WHERE id = ? AND name_key = ?').run(n, description === undefined ? p.description : String(description).slice(0, 300), Date.now(), pid, u); }
      catch { throw httpError(409, 'name_taken', 'You already have a playlist with that name.'); }
    },
    deletePlaylist(u, pid) { m.ownPlaylist(u, pid); db.prepare('DELETE FROM music_playlists WHERE id = ? AND name_key = ?').run(pid, u); },
    async addToPlaylist(u, pid, ids) {
      m.ownPlaylist(u, pid);
      const resolved = []; for (const id of ids) resolved.push(await ensureTrack(id));
      let added = 0;
      tx(db, () => {
        let pos = db.prepare('SELECT COALESCE(MAX(position), -1) p FROM music_playlist_tracks WHERE playlist_id = ?').get(pid).p;
        let count = db.prepare('SELECT COUNT(*) c FROM music_playlist_tracks WHERE playlist_id = ?').get(pid).c;
        for (const t of resolved) {
          if (count >= LIMITS.tracksPerPlaylist) throw httpError(409, 'limit', `A playlist can hold up to ${LIMITS.tracksPerPlaylist} tracks.`);
          const r = db.prepare('INSERT OR IGNORE INTO music_playlist_tracks (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)').run(pid, t.id, pos + 1, Date.now());
          if (r.changes) { pos++; count++; added++; }
        }
        db.prepare('UPDATE music_playlists SET updated_at = ? WHERE id = ?').run(Date.now(), pid);
      });
      return added;
    },
    removeFromPlaylist(u, pid, id) {
      m.ownPlaylist(u, pid);
      const n = db.prepare('DELETE FROM music_playlist_tracks WHERE playlist_id = ? AND track_id = ?').run(pid, id).changes;
      db.prepare('UPDATE music_playlists SET updated_at = ? WHERE id = ?').run(Date.now(), pid);
      return n > 0;
    },
    reorderPlaylist(u, pid, ids) {
      m.ownPlaylist(u, pid);
      const have = db.prepare('SELECT track_id FROM music_playlist_tracks WHERE playlist_id = ?').all(pid).map((r) => r.track_id).sort();
      if (JSON.stringify([...ids].sort()) !== JSON.stringify(have)) throw httpError(400, 'bad_request', 'The new order must contain exactly the same tracks.');
      tx(db, () => ids.forEach((id, i) => db.prepare('UPDATE music_playlist_tracks SET position = ? WHERE playlist_id = ? AND track_id = ?').run(i, pid, id)));
    },

    prefs(u) { const r = db.prepare('SELECT data FROM music_prefs WHERE name_key = ?').get(u); try { return r ? JSON.parse(r.data) : {}; } catch { return {}; } },
    setPrefs(u, p) {
      const out = {};
      if (p.volume !== undefined) { const v = Number(p.volume); if (!(v >= 0 && v <= 1)) throw httpError(400, 'bad_request', 'volume must be between 0 and 1.'); out.volume = v; }
      for (const k of ['muted', 'shuffle', 'autoplay']) if (p[k] !== undefined) { if (typeof p[k] !== 'boolean') throw httpError(400, 'bad_request', `${k} must be true or false.`); out[k] = p[k]; }
      if (p.repeat !== undefined) { if (!['off', 'all', 'one'].includes(p.repeat)) throw httpError(400, 'bad_request', 'repeat must be off, all or one.'); out.repeat = p.repeat; }
      if (p.trendingGenre !== undefined) { if (p.trendingGenre !== '' && !/^[\w &/+-]{1,40}$/.test(String(p.trendingGenre))) throw httpError(400, 'bad_request', 'Invalid genre.'); out.trendingGenre = String(p.trendingGenre); }
      if (p.trendingTime !== undefined) { if (!['week', 'month', 'year', 'allTime'].includes(p.trendingTime)) throw httpError(400, 'bad_request', 'Invalid time range.'); out.trendingTime = p.trendingTime; }
      const merged = { ...m.prefs(u), ...out };
      db.prepare('INSERT INTO music_prefs (name_key, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(name_key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at').run(u, JSON.stringify(merged), Date.now());
      return merged;
    },

    queue(u) {
      const r = db.prepare('SELECT data FROM music_queue WHERE name_key = ?').get(u);
      let d = {}; try { d = r ? JSON.parse(r.data) : {}; } catch { /* ignore */ }
      const items = tracksByIds(Array.isArray(d.ids) ? d.ids : []);
      const keep = new Set(items.map((t) => t.id));
      const idx = Math.min(Math.max(0, Number(d.index) || 0), Math.max(0, items.length - 1));
      return { items: items.filter((t) => keep.has(t.id)), index: idx, position: Number(d.position) > 0 ? Number(d.position) : 0 };
    },
    setQueue(u, { ids, index, position }) {
      if (!Array.isArray(ids) || ids.length > LIMITS.queue || ids.some((i) => !TRACK_ID_RE.test(i))) throw httpError(400, 'bad_request', `ids must be a list of up to ${LIMITS.queue} track ids.`);
      const known = ids.filter((i) => getRow(i)); // only tracks the server already verified can be queued
      const idx = Math.min(Math.max(0, Number.parseInt(index, 10) || 0), Math.max(0, known.length - 1));
      db.prepare('INSERT INTO music_queue (name_key, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(name_key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at')
        .run(u, JSON.stringify({ ids: known, index: idx, position: Math.max(0, Number(position) || 0) }), Date.now());
    },
    library(u) { return { favorites: m.favorites(u), recent: m.recent(u), playlists: m.playlists(u), prefs: m.prefs(u), queue: m.queue(u) }; },
  };
  return m;
}
