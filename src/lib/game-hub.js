// Games hub logic: play-style facets, filtering, recommendations, recently added and user collections.
import { searchGames, isNew } from './games.js';

/** Play-style facets. A game belongs to a facet when its tags, title or description match; this is a keyword heuristic, not a verified label. */
export const FACETS = [
  { id: 'multiplayer', label: 'Multiplayer', re: /\b(multiplayer|multi-player|online play|co-?op|two player|2[- ]player|pvp|lobby|versus|vs\.?)\b/i, tags: ['multiplayer', 'two player', 'pvp', 'co-op', 'coop', '.io', 'io'] },
  { id: 'fps', label: 'FPS', re: /\b(fps|first[- ]person shooter|first[- ]person)\b/i, tags: ['fps'] },
  { id: 'racing', label: 'Racing', re: /\b(racing|race|racer|drift|kart|rally|motorbike|driving)\b/i, tags: ['racing', 'driving', 'cars'] },
  { id: 'sandbox', label: 'Sandbox', re: /\b(sandbox|voxel|minecraft|build(ing)? blocks|creative mode|physics toy|open world)\b/i, tags: ['sandbox', 'voxel', 'building', 'creative'] },
  { id: 'battle-royale', label: 'Battle royale', re: /\b(battle royale|last (man|one|player) standing|br)\b/i, tags: ['battle royale'] },
  { id: '1v1', label: '1v1', re: /\b(1v1|1 v 1|one[- ]on[- ]one|duel|head[- ]to[- ]head|two player|2[- ]player)\b/i, tags: ['1v1', 'two player', 'duel'] },
  { id: 'platformer', label: 'Platformer', re: /\b(platformer|platform game|side[- ]scroller|jump and run)\b/i, tags: ['platformer'] },
  { id: 'shooter', label: 'Shooter', re: /\b(shooter|shoot'?em|shmup|gunfight)\b/i, tags: ['shooter', 'fps', 'shmup'] },
  { id: 'survival', label: 'Survival', re: /\b(survival|survive|zombie)\b/i, tags: ['survival', 'zombie'] },
  { id: 'fighting', label: 'Fighting', re: /\b(fighting|brawl|martial arts|boxing)\b/i, tags: ['fighting', 'brawler'] },
  { id: 'sports', label: 'Sports', re: /\b(soccer|football|basketball|baseball|tennis|golf|hockey|sports?)\b/i, tags: ['sports'] },
  { id: 'strategy', label: 'Strategy', re: /\b(strategy|tower defen[cs]e|tactics|rts)\b/i, tags: ['strategy', 'tower defense'] },
  { id: 'puzzle', label: 'Puzzle', re: /\b(puzzle|brain|logic|match[- ]3)\b/i, tags: ['puzzle', 'logic', 'brain'] },
];
const cache = new Map();
export function facetsOf(g) {
  const hit = cache.get(g.id); if (hit && hit.t === g.title) return hit.f;
  const text = `${g.title} ${g.description || ''}`;
  const f = new Set();
  for (const fc of FACETS) {
    if (g.tags.some((t) => fc.tags.includes(t)) || g.categories.map((c) => c.toLowerCase()).includes(fc.id) || fc.re.test(text.replace(/Open-source browser game \([^)]*\)\. Source: \S+\./i, ''))) f.add(fc.id);
  }
  cache.set(g.id, { t: g.title, f });
  return f;
}
export function facetCounts(games) { const c = Object.fromEntries(FACETS.map((f) => [f.id, 0])); for (const g of games) for (const id of facetsOf(g)) c[id]++; return c; }

export const SORTS = [{ id: 'az', label: 'A to Z' }, { id: 'new', label: 'Recently added' }, { id: 'played', label: 'Most played' }];

/** Search + category + every selected facet (a game must match all of them) + sort. */
export function filterGames(games, { query = '', category = 'All', facets = [], onlyIds, sort = 'az', plays = {} } = {}) {
  let list = searchGames(games, query, { category: category === 'Favorites' || category === 'Collection' ? 'All' : category, onlyIds });
  if (facets.length) list = list.filter((g) => { const f = facetsOf(g); return facets.every((id) => f.has(id)); });
  if (!String(query).trim()) {
    if (sort === 'new') list = [...list].sort((a, b) => (b.added || '').localeCompare(a.added || '') || a.title.localeCompare(b.title));
    else if (sort === 'played') list = [...list].sort((a, b) => (plays[b.id] || 0) - (plays[a.id] || 0) || a.title.localeCompare(b.title));
  }
  return list;
}

export function recentlyAdded(games, n = 12) {
  return games.filter((g) => g.added).sort((a, b) => b.added.localeCompare(a.added) || a.title.localeCompare(b.title)).slice(0, n);
}

/** Games like the ones the player favours (favorites count most, then play counts and recent plays). Never returns games already played or favourited. */
export function recommend(games, { favorites = [], recent = [], plays = {} } = {}, n = 8) {
  const byId = new Map(games.map((g) => [g.id, g]));
  const weight = new Map();
  const bump = (id, w) => weight.set(id, (weight.get(id) || 0) + w);
  favorites.forEach((id) => bump(id, 3)); recent.forEach((id, i) => bump(id, 2 - Math.min(1.5, i * 0.15)));
  for (const [id, c] of Object.entries(plays)) bump(id, Math.min(3, c * 0.5));
  const taste = new Map();
  for (const [id, w] of weight) {
    const g = byId.get(id); if (!g) continue;
    for (const k of [...g.categories.map((c) => 'c:' + c), ...g.tags.filter((t) => !['online', 'browser', 'open-source'].includes(t)).map((t) => 't:' + t), ...[...facetsOf(g)].map((f) => 'f:' + f)]) taste.set(k, (taste.get(k) || 0) + w);
  }
  const seen = new Set([...favorites, ...recent, ...Object.keys(plays)]);
  const scored = [];
  for (const g of games) {
    if (seen.has(g.id) || g.status === 'unavailable') continue;
    let s = 0;
    for (const k of [...g.categories.map((c) => 'c:' + c), ...g.tags.map((t) => 't:' + t), ...[...facetsOf(g)].map((f) => 'f:' + f)]) s += taste.get(k) || 0;
    if (s > 0) scored.push({ g, s });
  }
  scored.sort((a, b) => b.s - a.s || a.g.title.localeCompare(b.g.title));
  return scored.slice(0, n).map((x) => x.g);
}

export { isNew };

export const MAX_COLLECTIONS = 30; export const MAX_PER_COLLECTION = 300;
export function createCollections(store) {
  const KEY = 'games.collections';
  const read = () => (store.get(KEY, []) || []).filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && Array.isArray(c.games)).map((c) => ({ id: c.id, name: c.name, games: c.games.filter((x) => typeof x === 'string') }));
  const write = (l) => store.set(KEY, l);
  const api = {
    list: read,
    get: (id) => read().find((c) => c.id === id) || null,
    create(name) {
      const n = String(name ?? '').trim().slice(0, 30); if (!n) return { ok: false, error: 'Give the collection a name.' };
      const l = read(); if (l.length >= MAX_COLLECTIONS) return { ok: false, error: `You can have up to ${MAX_COLLECTIONS} collections.` };
      if (l.some((c) => c.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: 'You already have a collection with that name.' };
      const c = { id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: n, games: [] }; write([...l, c]); return { ok: true, collection: c };
    },
    rename(id, name) {
      const n = String(name ?? '').trim().slice(0, 30); if (!n) return { ok: false, error: 'Give the collection a name.' };
      const l = read(); const c = l.find((x) => x.id === id); if (!c) return { ok: false, error: 'Collection not found.' };
      if (l.some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: 'You already have a collection with that name.' };
      c.name = n; write(l); return { ok: true };
    },
    remove(id) { write(read().filter((c) => c.id !== id)); },
    add(id, gameId) { const l = read(); const c = l.find((x) => x.id === id); if (!c) return false; if (c.games.includes(gameId)) return true; if (c.games.length >= MAX_PER_COLLECTION) return false; c.games.unshift(gameId); write(l); return true; },
    removeGame(id, gameId) { const l = read(); const c = l.find((x) => x.id === id); if (!c) return false; c.games = c.games.filter((x) => x !== gameId); write(l); return true; },
    toggle(id, gameId) { const c = api.get(id); if (!c) return null; if (c.games.includes(gameId)) { api.removeGame(id, gameId); return false; } return api.add(id, gameId); },
    containing(gameId) { return read().filter((c) => c.games.includes(gameId)).map((c) => c.id); },
  };
  return api;
}

const GENERIC_TAGS = new Set(['potatoland', 'external']);
/** Games like this one: shared genres count most, then shared tags (not the source tags every PotatoLand game has). Stable order, never the game itself. */
export function similarGames(games, g, n = 6, hidden = new Set()) {
  const cats = new Set(g.categories.filter((c) => c !== 'Arcade')); const tags = new Set((g.tags || []).filter((t) => !GENERIC_TAGS.has(t) && !(g.tags[0] === 'potatoland' && g.tags.indexOf(t) < 3)));
  const words = new Set(g.title.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));
  const scored = [];
  for (const x of games) {
    if (x.id === g.id || x.status === 'unavailable' || hidden.has(x.id)) continue;
    let sc = 0; for (const c of x.categories) if (cats.has(c)) sc += 3;
    for (const t of x.tags || []) if (tags.has(t)) sc += 1;
    if (sc === 0) continue;
    for (const w of x.title.toLowerCase().split(/[^a-z0-9]+/)) if (words.has(w)) sc += 4;
    scored.push([sc, x]);
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].title.localeCompare(b[1].title));
  // keep the top scores but spread over them a little so every game does not show the same neighbours
  const top = scored.slice(0, Math.max(n * 6, n)); let h = 0; for (const ch of g.id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const out = []; for (let i = 0; i < top.length && out.length < n; i++) { const idx = (Math.abs(h) + i * 7) % top.length; if (!out.includes(top[idx][1])) out.push(top[idx][1]); }
  for (const [, x] of top) { if (out.length >= n) break; if (!out.includes(x)) out.push(x); }
  return out;
}
