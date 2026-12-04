// /api/music/*: public Audius browsing + audio streaming, and private (signed-in) library endpoints.
import { json, httpError, readJson, limitOrThrow } from '../http.js';
import { requireUser } from '../auth.js';
import { AudiusError, isAudiusId } from '../services/audius.js';
import { TRACK_ID_RE } from '../services/music-db.js';
import { validateTarget } from '../../src/shared/ssrf.js';

const wrap = (e) => {
  if (e instanceof AudiusError) return httpError(e.status === 400 ? 400 : e.status, e.code, e.message, e.retryAfter ? { 'Retry-After': String(e.retryAfter) } : undefined);
  return e;
};
async function up(fn) { try { return await fn(); } catch (e) { throw wrap(e); } }

const AUDIO_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'];

async function fetchAudio(ctx, url, range) {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    if (!ctx.cfg.audius.allowPrivate) { const ok = validateTarget(current); if (!ok.ok || new URL(current).protocol !== 'https:') throw httpError(502, 'blocked', 'The stream location is not allowed.'); }
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 12_000);
    let res;
    try { res = await (ctx.fetchImpl || fetch)(current, { redirect: 'manual', signal: ctrl.signal, headers: range ? { Range: range } : {} }); }
    catch { throw httpError(502, 'upstream_error', 'Could not reach the audio server.'); }
    finally { clearTimeout(timer); }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { try { await res.body?.cancel(); } catch { /* ignore */ } try { current = new URL(res.headers.get('location'), current).href; } catch { throw httpError(502, 'upstream_error', 'The audio server sent an invalid redirect.'); } continue; }
    return res;
  }
  throw httpError(502, 'upstream_error', 'Too many redirects from the audio server.');
}

async function handleStream(req, ctx, rawId) {
  if (req.method !== 'GET' && req.method !== 'HEAD') throw httpError(405, 'method_not_allowed', 'Use GET.');
  if (!isAudiusId(rawId)) throw httpError(400, 'bad_id', 'That is not a valid track id.');
  limitOrThrow('stream:' + ctx.ip, 600, 60_000, 'Too many playback requests. Slow down a little.');
  const range = req.headers.get('range');
  let res = null;
  for (let attempt = 0; attempt < 2 && !res; attempt++) {
    const url = await up(() => ctx.audius.resolveStream(rawId, { fresh: attempt === 1 }));
    const r = await fetchAudio(ctx, url, range);
    if (r.ok || r.status === 206 || r.status === 416) res = r;
    else { try { await r.body?.cancel(); } catch { /* ignore */ } ctx.audius.forgetStream(rawId); } // expired signature? re-resolve once
  }
  if (!res) throw httpError(404, 'unavailable', 'This track could not be streamed. It may have been removed or restricted.');
  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (type && !type.startsWith('audio/') && type !== 'application/octet-stream' && type !== 'video/mp4') { try { await res.body?.cancel(); } catch { /* ignore */ } throw httpError(502, 'bad_media', 'The audio server returned something that is not audio.'); }
  const headers = { 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' };
  for (const h of AUDIO_HEADERS) { const v = res.headers.get(h); if (v) headers[h] = v; }
  if (!type || type === 'application/octet-stream') headers['content-type'] = 'audio/mpeg';
  headers['accept-ranges'] = headers['accept-ranges'] || 'bytes';
  if (req.method === 'HEAD') { try { await res.body?.cancel(); } catch { /* ignore */ } }
  return new Response(req.method === 'HEAD' ? null : res.body, { status: res.status, headers });
}

const ok = (data, status = 200) => json({ ok: true, ...data }, status);
const idsFrom = (b, max = 100) => { const ids = Array.isArray(b.ids) ? b.ids : b.trackId ? [b.trackId] : []; if (!ids.length || ids.length > max || ids.some((i) => !TRACK_ID_RE.test(String(i)))) throw httpError(400, 'bad_request', 'Send trackId or ids with valid track ids.'); return ids.map(String); };

export async function handleMusic(req, ctx, path) {
  const { audius, music } = ctx;
  const url = new URL(req.url); const q = url.searchParams;
  let seg; try { seg = path.replace(/^\/api\/music\/?/, '').split('/').filter(Boolean).map(decodeURIComponent); } catch { throw httpError(400, 'bad_request', 'Malformed address.'); }
  const m = req.method;
  const bodyOf = () => readJson(req, 262144);

  // ---------- public ----------
  if (seg[0] === 'stream' && seg[1]) return handleStream(req, ctx, seg[1]);
  if (m === 'GET') {
    limitOrThrow('music:' + ctx.ip, 240, 60_000, 'Too many music requests. Try again shortly.');
    if (seg[0] === 'status') return ok({ provider: 'audius', appName: ctx.cfg.audius.appName });
    if (seg[0] === 'builtin') return ok({ tracks: music.builtin() });
    if (seg[0] === 'search') {
      const query = String(q.get('q') || '').trim().slice(0, 100);
      if (!query) throw httpError(400, 'bad_request', 'Enter something to search for.');
      const type = q.get('type') || 'tracks';
      const opts = { limit: q.get('limit'), offset: q.get('offset') };
      if (type === 'tracks') { const tracks = await up(() => audius.searchTracks(query, opts)); music.saveMany(tracks); return ok({ tracks }); }
      if (type === 'artists') return ok({ artists: await up(() => audius.searchArtists(query, opts)) });
      if (type === 'playlists') return ok({ playlists: await up(() => audius.searchPlaylists(query, opts)) });
      throw httpError(400, 'bad_request', 'type must be tracks, artists or playlists.');
    }
    if (seg[0] === 'trending' && seg[1] === 'playlists') return ok({ playlists: await up(() => audius.trendingPlaylists({ time: q.get('time') })) });
    if (seg[0] === 'trending') { const tracks = await up(() => audius.trending({ genre: q.get('genre'), time: q.get('time'), limit: q.get('limit'), offset: q.get('offset') })); music.saveMany(tracks); return ok({ tracks }); }
    if (seg[0] === 'tracks' && seg[1]) { const t = await music.ensureTrack(seg[1].includes(':') ? seg[1] : 'au:' + seg[1]); return ok({ track: t }); }
    if (seg[0] === 'artists' && seg[1] && seg[2] === 'tracks') { const tracks = await up(() => audius.artistTracks(seg[1], { limit: q.get('limit'), offset: q.get('offset'), sort: q.get('sort') })); music.saveMany(tracks); return ok({ tracks }); }
    if (seg[0] === 'artists' && seg[1]) return ok({ artist: await up(() => audius.artist(seg[1])) });
    if (seg[0] === 'playlists' && seg[1] && seg[2] === 'tracks') { const tracks = await up(() => audius.playlistTracks(seg[1])); music.saveMany(tracks); return ok({ tracks }); }
    if (seg[0] === 'playlists' && seg[1] && !['mine'].includes(seg[1])) return ok({ playlist: await up(() => audius.playlist(seg[1])) });
  }

  // ---------- private: everything below needs a signed-in account and only ever touches that account's rows ----------
  if (!['favorites', 'import', 'library', 'my-playlists', 'prefs', 'queue', 'recent'].includes(seg[0])) throw httpError(404, 'not_found', 'Unknown music route.');
  const user = requireUser(ctx, req); const u = user.name_key;
  if (m !== 'GET') limitOrThrow('musicw:' + u, 240, 60_000, 'Too many changes. Try again shortly.');

  if (seg[0] === 'library' && m === 'GET') return ok(music.library(u));

  if (seg[0] === 'favorites') {
    if (m === 'GET') return ok({ tracks: music.favorites(u) });
    if (m === 'POST') { const b = await bodyOf(); const t = await music.addFavorite(u, idsFrom(b)[0]); return ok({ track: t }, 201); }
    if (m === 'DELETE' && seg[1]) { music.removeFavorite(u, seg[1]); return ok({}); }
  }
  if (seg[0] === 'recent') {
    if (m === 'GET') return ok({ tracks: music.recent(u) });
    if (m === 'POST') { const b = await bodyOf(); const t = await music.recordPlay(u, idsFrom(b)[0]); return ok({ track: t }); }
    if (m === 'DELETE') { music.clearRecent(u); return ok({}); }
  }
  if (seg[0] === 'my-playlists') {
    const pid = seg[1];
    if (!pid) {
      if (m === 'GET') return ok({ playlists: music.playlists(u) });
      if (m === 'POST') { const b = await bodyOf(); const p = music.createPlaylist(u, b.name, b.description);
        if (Array.isArray(b.trackIds) && b.trackIds.length) { await music.addToPlaylist(u, p.id, idsFrom({ ids: b.trackIds })); p.tracks = music.playlistTracks(p.id); }
        return ok({ playlist: p }, 201); }
    } else if (!seg[2]) {
      if (m === 'GET') { const p = music.ownPlaylist(u, pid); return ok({ playlist: { ...p, tracks: music.playlistTracks(pid) } }); }
      if (m === 'PATCH') { const b = await bodyOf(); music.updatePlaylist(u, pid, b); return ok({}); }
      if (m === 'DELETE') { music.deletePlaylist(u, pid); return ok({}); }
    } else if (seg[2] === 'tracks') {
      if (m === 'POST') { const b = await bodyOf(); const added = await music.addToPlaylist(u, pid, idsFrom(b)); return ok({ added, tracks: music.playlistTracks(pid) }, 201); }
      if (m === 'PUT') { const b = await bodyOf(); music.reorderPlaylist(u, pid, idsFrom(b, 500)); return ok({ tracks: music.playlistTracks(pid) }); }
      if (m === 'DELETE' && seg[3]) { music.removeFromPlaylist(u, pid, seg[3]); return ok({ tracks: music.playlistTracks(pid) }); }
    }
  }
  if (seg[0] === 'prefs') {
    if (m === 'GET') return ok({ prefs: music.prefs(u) });
    if (m === 'PUT') { const b = await bodyOf(); return ok({ prefs: music.setPrefs(u, b) }); }
  }
  if (seg[0] === 'queue') {
    if (m === 'GET') return ok(music.queue(u));
    if (m === 'PUT') { const b = await bodyOf(); music.setQueue(u, b); return ok({}); }
  }
  if (seg[0] === 'import' && m === 'POST') { // move a guest's on-device library into the account (re-verified server-side)
    const b = await bodyOf(); let favs = 0, lists = 0;
    for (const id of (Array.isArray(b.favorites) ? b.favorites : []).filter((i) => TRACK_ID_RE.test(String(i))).slice(0, 200)) { try { await music.addFavorite(u, String(id)); favs++; } catch { /* skip tracks that cannot be verified */ } }
    let budget = 300; // total track lookups per import, so one request cannot hammer Audius
    for (const pl of (Array.isArray(b.playlists) ? b.playlists : []).slice(0, 20)) {
      try { let name = String(pl.name || 'Imported'); const have = new Set(music.playlists(u).map((x) => x.name.toLowerCase())); let n = name, i = 2; while (have.has(n.toLowerCase())) n = `${name} (${i++})`.slice(0, 60);
        const p = music.createPlaylist(u, n); const ids = (Array.isArray(pl.tracks) ? pl.tracks : []).filter((x) => TRACK_ID_RE.test(String(x))).slice(0, Math.min(200, Math.max(0, budget))); const good = []; budget -= ids.length;
        for (const id of ids) { try { await music.ensureTrack(String(id)); good.push(String(id)); } catch { /* skip */ } }
        if (good.length) await music.addToPlaylist(u, p.id, good); lists++; } catch { /* skip */ }
    }
    return ok({ favorites: favs, playlists: lists });
  }
  throw httpError(404, 'not_found', 'Unknown music route.');
}
