// Audius REST client (https://docs.audius.co/api/). Runs on the server only: the browser never talks to Audius
// directly, so an optional API key stays private, responses are cached, and rate limits are respected centrally.
import { validateTarget } from '../../src/shared/ssrf.js';

export class AudiusError extends Error {
  constructor(status, code, message, retryAfter) { super(message); this.status = status; this.code = code; this.retryAfter = retryAfter; }
}

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
export const isAudiusId = (s) => typeof s === 'string' && ID_RE.test(s);
const TTL = { search: 60_000, trending: 300_000, entity: 600_000, stream: 240_000 };

const pickArt = (a) => (a && typeof a === 'object' ? a['480x480'] || a['1000x1000'] || a['150x150'] || Object.values(a).find((v) => typeof v === 'string' && /^https?:\/\//.test(v)) || null : null);
const httpsOnly = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : null);
const str = (v, n = 200) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, n) : '');

export function normalizeTrack(t) {
  if (!t || typeof t !== 'object' || !isAudiusId(String(t.id ?? ''))) return null;
  const user = t.user || {};
  // Respect playback permissions: deleted, non-streamable or access-gated (purchase / followers-only) tracks are marked unplayable.
  const gated = t.is_stream_gated === true || t.access?.stream === false || t.stream?.access === false;
  const streamable = t.is_streamable !== false && t.is_delete !== true && t.is_unlisted !== true && !gated;
  return {
    id: 'au:' + t.id, source: 'audius', title: str(t.title, 200) || 'Untitled',
    artist: str(user.name, 120) || str(user.handle, 60), artistId: isAudiusId(String(user.id ?? '')) ? String(user.id) : null, artistHandle: str(user.handle, 60) || null,
    art: httpsOnly(pickArt(t.artwork)), duration: Number(t.duration) > 0 ? Number(t.duration) : 0, genre: str(t.genre, 60) || null,
    plays: Number.isFinite(Number(t.play_count)) ? Number(t.play_count) : 0, permalink: t.permalink ? `https://audius.co${String(t.permalink).startsWith('/') ? '' : '/'}${str(t.permalink, 300)}` : null,
    streamable, unavailableReason: streamable ? null : gated ? 'This track needs a purchase or special access on Audius.' : 'This track is not available for streaming.',
    file: streamable ? `/api/music/stream/${encodeURIComponent(t.id)}` : null,
  };
}
export function normalizeArtist(u) {
  if (!u || typeof u !== 'object' || !isAudiusId(String(u.id ?? ''))) return null;
  return { id: String(u.id), handle: str(u.handle, 60), name: str(u.name, 120) || str(u.handle, 60), verified: u.is_verified === true, bio: str(u.bio, 1000), art: httpsOnly(pickArt(u.profile_picture)), cover: httpsOnly(pickArt(u.cover_photo)), followers: Number(u.follower_count) || 0, trackCount: Number(u.track_count) || 0, permalink: u.handle ? `https://audius.co/${encodeURIComponent(u.handle)}` : null };
}
export function normalizePlaylist(p) {
  if (!p || typeof p !== 'object' || !isAudiusId(String(p.id ?? ''))) return null;
  return { id: String(p.id), name: str(p.playlist_name, 200) || 'Untitled', description: str(p.description, 1000), isAlbum: p.is_album === true, trackCount: Number(p.track_count) || 0, art: httpsOnly(pickArt(p.artwork)), owner: p.user ? { id: String(p.user.id || ''), name: str(p.user.name, 120) || str(p.user.handle, 60), handle: str(p.user.handle, 60) } : null, permalink: p.permalink ? `https://audius.co${str(p.permalink, 300)}` : null };
}

export function createAudius(cfg, { fetchImpl = fetch, now = () => Date.now() } = {}) {
  const a = cfg.audius;
  const cache = new Map(), inflight = new Map();
  let cooldownUntil = 0;

  const remember = (k, v, ttl) => { if (cache.size > 2000) { for (const [ck, cv] of cache) if (cv.exp <= now()) cache.delete(ck); if (cache.size > 2000) cache.clear(); } cache.set(k, { v, exp: now() + ttl }); return v; };
  const cached = (k) => { const c = cache.get(k); return c && c.exp > now() ? c.v : undefined; };

  async function call(path, params = {}, ttl = TTL.entity) {
    const q = new URLSearchParams({ app_name: a.appName });
    if (a.apiKey) q.set('api_key', a.apiKey);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
    const url = `${a.base}/v1${path}?${q}`;
    const hit = cached(url); if (hit !== undefined) return hit;
    if (inflight.has(url)) return inflight.get(url);
    if (cooldownUntil > now()) throw new AudiusError(429, 'rate_limited', 'Audius asked us to slow down. Try again in a moment.', Math.ceil((cooldownUntil - now()) / 1000));
    const p = (async () => {
      let lastErr;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetchImpl(url, { headers: { Accept: 'application/json', 'User-Agent': `${a.appName}/2.0` }, signal: AbortSignal.timeout(a.timeoutMs) });
          if (res.status === 429) {
            const ra = Number(res.headers.get('retry-after')) || 30;
            cooldownUntil = now() + Math.min(ra, 120) * 1000;
            throw new AudiusError(429, 'rate_limited', 'Audius is rate limiting requests. Try again in a moment.', ra);
          }
          if (res.status === 404) throw new AudiusError(404, 'not_found', 'Audius could not find that item.');
          if (res.status === 401 || res.status === 403) throw new AudiusError(503, 'api_key', a.apiKey ? 'Audius rejected this server\'s API key. Check AUDIUS_API_KEY in .env.' : 'Audius now needs a free API key. Create one at api.audius.co/plans and set AUDIUS_API_KEY in .env. The Kuso Originals tracks still play.');
          if (res.status >= 500) { lastErr = new AudiusError(502, 'upstream_error', `Audius is having problems (${res.status}).`); continue; }
          if (!res.ok) throw new AudiusError(502, 'upstream_error', `Audius returned an unexpected response (${res.status}).`);
          let body; try { body = await res.json(); } catch { throw new AudiusError(502, 'upstream_error', 'Audius sent a response that could not be read.'); }
          return remember(url, body, ttl);
        } catch (e) {
          if (e instanceof AudiusError) { if (e.status === 502 && attempt === 0) { lastErr = e; continue; } throw e; }
          lastErr = new AudiusError(e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 504 : 502, e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'unreachable', 'Could not reach Audius. Check the connection and try again.');
        }
      }
      throw lastErr;
    })();
    inflight.set(url, p);
    try { return await p; } finally { inflight.delete(url); }
  }

  const list = (body, fn) => (Array.isArray(body?.data) ? body.data.map(fn).filter(Boolean) : []);
  const lim = (n, d = 20) => Math.min(50, Math.max(1, Number.parseInt(n, 10) || d));
  const off = (n) => Math.max(0, Number.parseInt(n, 10) || 0);
  const need = (id) => { if (!isAudiusId(id)) throw new AudiusError(400, 'bad_id', 'That is not a valid Audius id.'); return id; };

  return {
    async searchTracks(query, { limit, offset } = {}) { return list(await call('/tracks/search', { query, limit: lim(limit), offset: off(offset) }, TTL.search), normalizeTrack); },
    async searchArtists(query, { limit, offset } = {}) { return list(await call('/users/search', { query, limit: lim(limit, 12), offset: off(offset) }, TTL.search), normalizeArtist); },
    async searchPlaylists(query, { limit, offset } = {}) { return list(await call('/playlists/search', { query, limit: lim(limit, 12), offset: off(offset) }, TTL.search), normalizePlaylist); },
    async trending({ genre, time, limit, offset } = {}) {
      const t = ['week', 'month', 'year', 'allTime'].includes(time) ? time : 'week';
      return list(await call('/tracks/trending', { genre: genre && /^[\w &/+-]{1,40}$/.test(genre) ? genre : undefined, time: t, limit: lim(limit), offset: off(offset) }, TTL.trending), normalizeTrack);
    },
    async trendingPlaylists({ time, limit } = {}) { return list(await call('/playlists/trending', { time: ['week', 'month', 'year'].includes(time) ? time : 'week', limit: lim(limit, 12) }, TTL.trending), normalizePlaylist); },
    async track(id) { const b = await call(`/tracks/${need(id)}`); const t = normalizeTrack(b?.data); if (!t) throw new AudiusError(404, 'not_found', 'Audius could not find that track.'); return t; },
    async artist(id) { const b = await call(`/users/${need(id)}`); const u = normalizeArtist(b?.data); if (!u) throw new AudiusError(404, 'not_found', 'Audius could not find that artist.'); return u; },
    async artistTracks(id, { limit, offset, sort } = {}) { return list(await call(`/users/${need(id)}/tracks`, { limit: lim(limit), offset: off(offset), sort: sort === 'plays' ? 'plays' : 'date' }, TTL.entity), normalizeTrack); },
    async playlist(id) { const b = await call(`/playlists/${need(id)}`); const d = Array.isArray(b?.data) ? b.data[0] : b?.data; const p = normalizePlaylist(d); if (!p) throw new AudiusError(404, 'not_found', 'Audius could not find that playlist.'); return p; },
    async playlistTracks(id) { return list(await call(`/playlists/${need(id)}/tracks`, {}, TTL.entity), normalizeTrack); },

    /** Resolve the signed content-node URL for a track's audio. Audius answers /stream with a redirect. */
    async resolveStream(id, { fresh = false } = {}) {
      need(id);
      const key = 'stream:' + id;
      if (!fresh) { const c = cached(key); if (c) return c; }
      if (cooldownUntil > now()) throw new AudiusError(429, 'rate_limited', 'Audius asked us to slow down. Try again in a moment.', Math.ceil((cooldownUntil - now()) / 1000));
      const q = new URLSearchParams({ app_name: a.appName }); if (a.apiKey) q.set('api_key', a.apiKey);
      let res;
      try { res = await fetchImpl(`${a.base}/v1/tracks/${id}/stream?${q}`, { redirect: 'manual', signal: AbortSignal.timeout(a.timeoutMs), headers: { 'User-Agent': `${a.appName}/2.0` } }); }
      catch { throw new AudiusError(502, 'unreachable', 'Could not reach Audius.'); }
      if (res.status === 429) { cooldownUntil = now() + 30_000; throw new AudiusError(429, 'rate_limited', 'Audius is rate limiting requests.', 30); }
      if (res.status === 404 || res.status === 403 || res.status === 401) { try { await res.body?.cancel(); } catch { /* ignore */ } throw new AudiusError(404, 'unavailable', 'This track cannot be streamed.'); }
      const loc = res.headers.get('location');
      if (!(res.status >= 300 && res.status < 400 && loc)) { try { await res.body?.cancel(); } catch { /* ignore */ } throw new AudiusError(502, 'upstream_error', 'Audius did not return a stream location.'); }
      let next; try { next = new URL(loc, `${a.base}/`).href; } catch { throw new AudiusError(502, 'upstream_error', 'Audius sent an invalid stream location.'); }
      if (!a.allowPrivate) { const ok = validateTarget(next); if (!ok.ok || new URL(next).protocol !== 'https:') throw new AudiusError(502, 'blocked', 'Audius sent a stream location that is not allowed.'); }
      return remember(key, next, TTL.stream);
    },
    forgetStream(id) { cache.delete('stream:' + id); },
    clearCache() { cache.clear(); cooldownUntil = 0; },
  };
}
