// Client side of the music library: favorites, recently played, playlists, preferences and the saved queue.
// Signed in  -> every change is sent to the server (/api/music/*) and the library is loaded from it.
// Signed out -> the same API works against a local-only library (localStorage key "music.lib").
// Track data coming back from the server is trusted; data read from local storage is re-validated before use.
import { api } from './api.js';

const KEY = 'music.lib';
const ID_RE = /^(au|zy):[A-Za-z0-9_-]{1,40}$/;
const LIMITS = { favorites: 500, recent: 100, playlists: 50, perPlaylist: 500 };

export function cleanTrack(t, builtin = []) {
  if (!t || typeof t !== 'object' || !ID_RE.test(String(t.id))) return null;
  const s = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  if (t.id.startsWith('zy:')) return builtin.find((b) => b.id === t.id) || null;
  const raw = t.id.slice(3);
  const https = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : null);
  const streamable = t.streamable !== false;
  return { id: t.id, source: 'audius', title: s(t.title, 200) || 'Untitled', artist: s(t.artist, 120), artistId: s(t.artistId, 40) || null, artistHandle: s(t.artistHandle, 60) || null, art: https(t.art), duration: Number(t.duration) > 0 ? Number(t.duration) : 0, genre: s(t.genre, 60) || null, permalink: https(t.permalink), streamable, unavailableReason: streamable ? null : s(t.unavailableReason, 200) || 'This track is not available for streaming.', file: streamable ? `/api/music/stream/${encodeURIComponent(raw)}` : null };
}

export function createMusicStore({ store, cloud, getBuiltin = () => [] }) {
  let mode = 'guest';
  let lib = { favorites: [], recent: [], playlists: [] };
  let ready = false; let loadError = '';
  const subs = new Set();
  const emit = () => subs.forEach((f) => { try { f(); } catch { /* ignore */ } });
  const clean = (t) => cleanTrack(t, getBuiltin());
  const cleanList = (l) => (Array.isArray(l) ? l.map(clean).filter(Boolean) : []);
  const uid = () => (crypto.randomUUID?.() || String(Math.random()).slice(2)).replace(/-/g, '').slice(0, 14);

  const readGuest = () => {
    const raw = store.get(KEY, null) || {};
    return {
      favorites: cleanList(raw.favorites).slice(0, LIMITS.favorites), recent: cleanList(raw.recent).slice(0, LIMITS.recent),
      playlists: (Array.isArray(raw.playlists) ? raw.playlists : []).filter((p) => p && typeof p.name === 'string').slice(0, LIMITS.playlists).map((p) => ({ id: String(p.id || uid()).slice(0, 20), name: p.name.slice(0, 60), description: '', tracks: cleanList(p.tracks).slice(0, LIMITS.perPlaylist) })),
      queue: raw.queue && typeof raw.queue === 'object' ? { items: cleanList(raw.queue.items).slice(0, 200), index: Number(raw.queue.index) || 0, position: Number(raw.queue.position) || 0 } : null,
    };
  };
  const writeGuest = (extra = {}) => { const prev = store.get(KEY, null) || {}; store.set(KEY, { favorites: lib.favorites, recent: lib.recent, playlists: lib.playlists, queue: prev.queue || null, ...extra }); };
  const guestHasData = () => { const g = readGuest(); return g.favorites.length || g.playlists.length; };

  function migrateLegacy() { // before accounts/Audius, the library stored built-in track ids under music.favorites / music.recent / music.playlists
    const fav = store.get('music.favorites', null); const rec = store.get('music.recent', null); const pls = store.get('music.playlists', null);
    if (fav === null && rec === null && pls === null) return;
    const b = getBuiltin(); const map = (ids) => (Array.isArray(ids) ? ids.map((id) => b.find((t) => t.id === 'zy:' + id)).filter(Boolean) : []);
    const g = readGuest();
    const seen = new Set(g.favorites.map((t) => t.id));
    const next = { favorites: [...g.favorites, ...map(fav).filter((t) => !seen.has(t.id))], recent: g.recent.length ? g.recent : map(rec),
      playlists: [...g.playlists, ...(Array.isArray(pls) ? pls : []).filter((p) => p && typeof p.name === 'string').map((p) => ({ id: uid(), name: p.name.slice(0, 60), description: '', tracks: map(p.tracks) }))], queue: g.queue };
    store.set(KEY, next);
    for (const k of ['music.favorites', 'music.recent', 'music.playlists']) store.remove(k);
  }

  const fromServer = (d) => ({ favorites: d.favorites || [], recent: d.recent || [], playlists: d.playlists || [] });
  async function fetchLibrary() {
    const r = await api('/api/music/library', { timeout: 10000 });
    if (!r.ok) { loadError = r.message; return false; }
    lib = fromServer(r.data); loadError = ''; return r.data;
  }

  let initPromise = null;
  const m = {
    get mode() { return mode; }, get ready() { return ready; }, get error() { return loadError; }, get signedIn() { return mode === 'account'; },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },

    init() { return (initPromise ||= m.doInit()); },
    async doInit() {
      await cloud.ready;
      migrateLegacy();
      mode = cloud.name ? 'account' : 'guest';
      let serverData = null;
      if (mode === 'account') {
        serverData = await fetchLibrary();
        if (serverData && guestHasData()) { // things saved while signed out are moved into the account once
          const g = readGuest();
          const r = await api('/api/music/import', { method: 'POST', body: { favorites: g.favorites.map((t) => t.id), playlists: g.playlists.map((p) => ({ name: p.name, tracks: p.tracks.map((t) => t.id) })) } });
          if (r.ok) { store.set(KEY, { favorites: [], recent: [], playlists: [], queue: null }); serverData = await fetchLibrary(); m.imported = r.data; }
        }
      } else { lib = readGuest(); }
      ready = true; emit();
      return serverData && mode === 'account' ? serverData : null;
    },

    favorites: () => lib.favorites,
    isFavorite: (id) => lib.favorites.some((t) => t.id === id),
    recent: () => lib.recent,
    playlists: () => lib.playlists,
    playlist: (id) => lib.playlists.find((p) => p.id === id) || null,

    async toggleFavorite(track) {
      const t = clean(track); if (!t) return { ok: false, error: 'Only Audius and built-in tracks can be favorited.' };
      const was = m.isFavorite(t.id);
      const before = lib.favorites;
      lib.favorites = was ? before.filter((x) => x.id !== t.id) : [t, ...before]; emit();
      if (mode === 'guest') { writeGuest(); return { ok: true, on: !was }; }
      const r = was ? await api(`/api/music/favorites/${encodeURIComponent(t.id)}`, { method: 'DELETE' }) : await api('/api/music/favorites', { method: 'POST', body: { trackId: t.id } });
      if (!r.ok) { lib.favorites = before; emit(); return { ok: false, error: r.message }; }
      return { ok: true, on: !was };
    },

    async recordPlay(track) {
      const t = clean(track); if (!t) return;
      lib.recent = [t, ...lib.recent.filter((x) => x.id !== t.id)].slice(0, LIMITS.recent); emit();
      if (mode === 'guest') writeGuest(); else await api('/api/music/recent', { method: 'POST', body: { trackId: t.id } });
    },
    async clearRecent() {
      lib.recent = []; emit();
      if (mode === 'guest') writeGuest(); else await api('/api/music/recent', { method: 'DELETE' });
    },

    async createPlaylist(name, trackIds = []) {
      const n = String(name || '').trim();
      if (!n) return { ok: false, error: 'Enter a playlist name.' };
      if (lib.playlists.some((p) => p.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: 'You already have a playlist with that name.' };
      if (lib.playlists.length >= LIMITS.playlists) return { ok: false, error: `You can have up to ${LIMITS.playlists} playlists.` };
      if (mode === 'guest') { const p = { id: uid(), name: n.slice(0, 60), description: '', tracks: [] }; lib.playlists = [...lib.playlists, p]; writeGuest(); emit(); return { ok: true, playlist: p }; }
      const r = await api('/api/music/my-playlists', { method: 'POST', body: { name: n, trackIds } });
      if (!r.ok) return { ok: false, error: r.message };
      lib.playlists = [...lib.playlists, r.data.playlist]; emit(); return { ok: true, playlist: r.data.playlist };
    },
    async renamePlaylist(id, name) {
      const n = String(name || '').trim(); const p = m.playlist(id);
      if (!p || !n) return { ok: false, error: 'Enter a playlist name.' };
      if (lib.playlists.some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: 'You already have a playlist with that name.' };
      if (mode === 'account') { const r = await api(`/api/music/my-playlists/${encodeURIComponent(id)}`, { method: 'PATCH', body: { name: n } }); if (!r.ok) return { ok: false, error: r.message }; }
      p.name = n.slice(0, 60); if (mode === 'guest') writeGuest(); emit(); return { ok: true };
    },
    async deletePlaylist(id) {
      if (mode === 'account') { const r = await api(`/api/music/my-playlists/${encodeURIComponent(id)}`, { method: 'DELETE' }); if (!r.ok) return { ok: false, error: r.message }; }
      lib.playlists = lib.playlists.filter((p) => p.id !== id); if (mode === 'guest') writeGuest(); emit(); return { ok: true };
    },
    async addToPlaylist(id, tracks) {
      const p = m.playlist(id); const list = (Array.isArray(tracks) ? tracks : [tracks]).map(clean).filter(Boolean);
      if (!p) return { ok: false, error: 'That playlist no longer exists.' };
      if (!list.length) return { ok: false, error: 'Nothing to add.' };
      const fresh = list.filter((t, i) => !p.tracks.some((x) => x.id === t.id) && list.findIndex((y) => y.id === t.id) === i);
      if (!fresh.length) return { ok: true, added: 0 };
      if (p.tracks.length + fresh.length > LIMITS.perPlaylist) return { ok: false, error: `A playlist can hold up to ${LIMITS.perPlaylist} tracks.` };
      if (mode === 'account') {
        const r = await api(`/api/music/my-playlists/${encodeURIComponent(id)}/tracks`, { method: 'POST', body: { ids: fresh.map((t) => t.id) } });
        if (!r.ok) return { ok: false, error: r.message };
        p.tracks = r.data.tracks;
      } else { p.tracks = [...p.tracks, ...fresh]; writeGuest(); }
      emit(); return { ok: true, added: fresh.length };
    },
    async removeFromPlaylist(id, trackId) {
      const p = m.playlist(id); if (!p) return { ok: false, error: 'That playlist no longer exists.' };
      if (mode === 'account') { const r = await api(`/api/music/my-playlists/${encodeURIComponent(id)}/tracks/${encodeURIComponent(trackId)}`, { method: 'DELETE' }); if (!r.ok) return { ok: false, error: r.message }; p.tracks = r.data.tracks; }
      else { p.tracks = p.tracks.filter((t) => t.id !== trackId); writeGuest(); }
      emit(); return { ok: true };
    },
    async moveInPlaylist(id, from, to) {
      const p = m.playlist(id); if (!p || to < 0 || to >= p.tracks.length) return { ok: false, error: 'Cannot move that track.' };
      const next = [...p.tracks]; const [it] = next.splice(from, 1); next.splice(to, 0, it);
      if (mode === 'account') { const r = await api(`/api/music/my-playlists/${encodeURIComponent(id)}/tracks`, { method: 'PUT', body: { ids: next.map((t) => t.id) } }); if (!r.ok) return { ok: false, error: r.message }; p.tracks = r.data.tracks; }
      else { p.tracks = next; writeGuest(); }
      emit(); return { ok: true };
    },

    // ---- queue + preferences (survive refresh and follow the account) ----
    async loadQueue() {
      if (mode === 'guest') return readGuest().queue;
      const r = await api('/api/music/queue'); return r.ok ? { items: r.data.items || [], index: r.data.index || 0, position: r.data.position || 0 } : null;
    },
    async saveQueue({ items, index, position }) {
      const ids = items.map((t) => t.id).filter((id) => ID_RE.test(id)).slice(0, 200);
      if (mode === 'guest') { const keep = items.filter((t) => ID_RE.test(t.id)).slice(0, 200); const prev = store.get(KEY, null) || {}; store.set(KEY, { ...prev, favorites: lib.favorites, recent: lib.recent, playlists: lib.playlists, queue: { items: keep, index, position } }); return; }
      await api('/api/music/queue', { method: 'PUT', body: { ids, index, position } });
    },
    saveQueueBeacon({ items, index, position }) { // best effort while the page is closing
      if (mode !== 'account') return;
      try { fetch('/api/music/queue', { method: 'PUT', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: items.map((t) => t.id).filter((id) => ID_RE.test(id)).slice(0, 200), index, position }) }); } catch { /* best effort */ }
    },
    async loadPrefs() { if (mode !== 'account') return null; const r = await api('/api/music/prefs'); return r.ok ? r.data.prefs : null; },
    async savePrefs(p) { if (mode === 'account') await api('/api/music/prefs', { method: 'PUT', body: p }); },
  };
  return m;
}
