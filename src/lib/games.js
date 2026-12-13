// Unified games catalogue: every approved source is normalised into ONE schema.
// The UI never shows which source a game came from.

export const CATEGORIES = ['Arcade', 'Action', 'Shooter', 'Racing', 'Sports', 'Platformer', 'Adventure', 'Horror', 'Sandbox', 'Idle', 'Multiplayer', 'Puzzle', 'Strategy', 'Classic', 'Casual'];

export const titleKey = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '');
const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const isLocalPath = (p) => {
  if (typeof p !== 'string' || !/^\/(?:[A-Za-z0-9._~\-/]|%[0-9A-Fa-f]{2})+$/.test(p) || p.includes('..')) return false;
  try { const d = decodeURIComponent(p); return !d.includes('..') && !d.includes('\\') && !d.includes('\0') && !d.includes('//'); } catch { return false; }
};
const isHttps = (p) => { try { return new URL(p).protocol === 'https:'; } catch { return false; } };

/** Validate and normalise one raw catalogue entry. Returns { ok, game } or { ok:false, error }. */
export function normalizeGame(raw, source = 'unknown') {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'entry is not an object' };
  const title = String(raw.title ?? '').trim().replace(/^[^\p{L}\p{N}]+/u, '');
  if (!title || title.length > 60) return { ok: false, error: 'title is required (max 60 characters)' };
  const id = String(raw.id ?? slug(title));
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(id) || id === 'cloud') return { ok: false, error: `invalid or reserved id "${id}"` };
  const url = raw.url;
  if (!isLocalPath(url) && !isHttps(url)) return { ok: false, error: 'url must be a local path or an https URL' };
  const thumb = raw.thumb;
  if (thumb !== undefined && !isLocalPath(thumb) && !isHttps(thumb)) return { ok: false, error: 'thumb must be a local path or an https URL' };
  const categories = (Array.isArray(raw.categories) ? raw.categories : [raw.category]).filter((c) => CATEGORIES.includes(c)).slice(0, 3);
  if (!categories.length) return { ok: false, error: `needs at least one category from: ${CATEGORIES.join(', ')}` };
  const tags = [...new Set((Array.isArray(raw.tags) ? raw.tags : []).map((t) => String(t).toLowerCase().trim()).filter(Boolean))].slice(0, 8);
  const added = /^\d{4}-\d{2}-\d{2}$/.test(raw.added ?? '') ? raw.added : undefined;
  return {
    ok: true,
    game: {
      id, title, url, thumb, relay: raw.relay === true ? true : undefined,
      description: String(raw.description ?? '').slice(0, 400),
      controls: String(raw.controls ?? '').slice(0, 200),
      categories, tags, added,
      status: raw.status === 'unavailable' ? 'unavailable' : 'available',
      source,
    },
  };
}

/** Normalise many entries, rejecting invalid ones and detecting duplicate IDs or URLs. Same-title editions remain distinct. */
export function buildCatalog(entries) {
  const games = []; const rejected = []; const duplicates = [];
  const byId = new Map(); const byUrl = new Map();
  for (const { raw, source } of entries) {
    const r = normalizeGame(raw, source);
    if (!r.ok) { rejected.push({ raw, source, error: r.error }); continue; }
    const g = r.game;
    const dup = byId.get(g.id) || byUrl.get(g.url);
    if (dup) { duplicates.push({ kept: dup.id, dropped: g.id, source }); continue; }
    byId.set(g.id, g); byUrl.set(g.url, g);
    games.push(g);
  }
  games.sort((a, b) => a.title.localeCompare(b.title));
  return { games, rejected, duplicates };
}

export function isNew(game, now = Date.now(), days = 60) {
  if (!game.added) return false;
  const t = Date.parse(game.added + 'T00:00:00Z');
  return Number.isFinite(t) && now - t >= 0 && now - t <= days * 86400000;
}

/** Every query word must match somewhere; title matches rank highest. */
export function searchGames(games, query = '', { category = 'All', onlyIds } = {}) {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const scored = [];
  for (const g of games) {
    if (onlyIds && !onlyIds.includes(g.id)) continue;
    if (category !== 'All' && !g.categories.includes(category)) continue;
    let score = 0; let ok = true;
    const title = g.title.toLowerCase();
    for (const w of words) {
      let s = 0;
      if (title.startsWith(w)) s = 4; else if (title.split(/\s+/).some((t) => t.startsWith(w))) s = 3; else if (title.includes(w)) s = 2;
      else if (g.tags.some((t) => t.includes(w)) || g.categories.some((c) => c.toLowerCase().includes(w))) s = 1.5;
      else if (g.description.toLowerCase().includes(w)) s = 1;
      if (!s) { ok = false; break; }
      score += s;
    }
    if (ok) scored.push({ g, score });
  }
  if (words.length) scored.sort((a, b) => b.score - a.score || a.g.title.localeCompare(b.g.title));
  return scored.map((s) => s.g);
}

export function createGameState(store) {
  const list = (key) => { const v = store.get(key, []); return Array.isArray(v) ? v : []; };
  const map = (key) => { const v = store.get(key, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
  const ids = (key) => list(key).filter((x) => typeof x === 'string');
  return {
    favorites: () => ids('games.favorites'),
    isFavorite: (id) => ids('games.favorites').includes(id),
    toggleFavorite(id) {
      const f = ids('games.favorites');
      const i = f.indexOf(id);
      if (i >= 0) f.splice(i, 1); else f.unshift(id);
      store.set('games.favorites', f.slice(0, 200));
      return i < 0;
    },
    recent: () => ids('games.recent'),
    recordPlay(id) {
      store.set('games.recent', [id, ...ids('games.recent').filter((x) => x !== id)].slice(0, 12));
      const counts = map('games.plays');
      counts[id] = (counts[id] || 0) + 1;
      store.set('games.plays', counts);
      store.set('games.last', { ...map('games.last'), [id]: Date.now() });
    },
    plays: () => map('games.plays'),
    /** Seconds spent with a game open (counted only while the tab is visible), and when each game was last played. */
    addTime(id, sec) { if (!(sec > 0)) return; const t = map('games.time'); t[id] = Math.min(1e7, (t[id] || 0) + Math.round(sec)); store.set('games.time', t); },
    time: () => map('games.time'),
    lastPlayed: () => map('games.last'),
    clearRecent() { store.set('games.recent', []); store.set('games.plays', {}); store.set('games.time', {}); store.set('games.last', {}); },
    prefs: () => ({ layout: 'grid', ...map('games.prefs') }),
    setPrefs(p) { store.set('games.prefs', { ...map('games.prefs'), ...p }); },
  };
}
