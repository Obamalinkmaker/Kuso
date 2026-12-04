// A LOCAL STAND-IN for the Audius API, used only by the automated tests (the build sandbox cannot reach audius.co).
// It follows the documented response shapes (data envelope, artwork sizes, user objects, /stream -> 302 to a content node)
// and serves the project's own CC-licensed MP3s as the "content node". It proves Kuso's integration code, NOT Audius itself.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { join } from 'node:path';

const art = (n) => ({ '150x150': `https://cdn.example/${n}/150.jpg`, '480x480': `https://cdn.example/${n}/480.jpg`, '1000x1000': `https://cdn.example/${n}/1000.jpg` });
const user = (id, name) => ({ id, handle: name.toLowerCase().replace(/\W/g, ''), name, is_verified: id === 'U1', follower_count: 1234, track_count: 3, bio: 'Test artist', profile_picture: art('p' + id), cover_photo: art('c' + id) });
const FILES = ['daybreak', 'fate', 'clowns'];
const TRACKS = [
  { id: 'TRK1', title: 'Daybreak (stand-in)', user: user('U1', 'Mock Artist One'), duration: 114, genre: 'Electronic', play_count: 500, permalink: '/mockartistone/daybreak', artwork: art('t1'), is_streamable: true, file: 'daybreak' },
  { id: 'TRK2', title: 'Fate (stand-in)', user: user('U1', 'Mock Artist One'), duration: 110, genre: 'Electronic', play_count: 400, permalink: '/mockartistone/fate', artwork: art('t2'), is_streamable: true, file: 'fate' },
  { id: 'TRK3', title: 'Clowns (stand-in)', user: user('U2', 'Mock Artist Two'), duration: 90, genre: 'Pop', play_count: 10, permalink: '/mockartisttwo/clowns', artwork: null, is_streamable: true, file: 'clowns' },
  { id: 'GATED', title: 'Premium Only', user: user('U2', 'Mock Artist Two'), duration: 100, genre: 'Pop', play_count: 1, permalink: '/x/gated', artwork: art('g'), is_streamable: true, is_stream_gated: true, file: 'clowns' },
  { id: 'NOSTREAM', title: 'Not Streamable', user: user('U2', 'Mock Artist Two'), duration: 100, genre: 'Pop', play_count: 1, permalink: '/x/nostream', artwork: art('n'), is_streamable: false, file: 'clowns' },
];
const PLAYLISTS = [{ id: 'PL1', playlist_name: 'Mock Mix', description: 'A mix', is_album: false, track_count: 2, artwork: art('pl1'), user: user('U1', 'Mock Artist One'), permalink: '/mockartistone/playlist/mock-mix', tracks: ['TRK1', 'TRK2'] }];
const strip = ({ file, ...t }) => t;

export function startMockAudius(audioDir) {
  const log = []; const state = { rateLimit: false, down: false };
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); log.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), range: req.headers.range });
    const send = (code, body, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...h }); res.end(JSON.stringify(body)); };
    if (u.pathname.startsWith('/media/')) { // the "content node": supports Range like a real one
      const f = FILES.includes(u.pathname.slice(7, -4)) ? join(audioDir, u.pathname.slice(7)) : null; if (!f) return send(404, {});
      const size = statSync(f).size; let s = 0, e = size - 1, code = 200; const h = { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes' };
      const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''); if (m) { s = m[1] ? +m[1] : size - +m[2]; if (m[1] && m[2]) e = +m[2]; code = 206; h['Content-Range'] = `bytes ${s}-${e}/${size}`; }
      h['Content-Length'] = e - s + 1; res.writeHead(code, h); return createReadStream(f, { start: s, end: e }).pipe(res);
    }
    if (state.down) return send(503, {});
    if (state.rateLimit) return send(429, {}, { 'Retry-After': '7' });
    if (!u.pathname.startsWith('/v1/')) return send(404, {});
    const p = u.pathname.slice(3).split('/').filter(Boolean); const q = u.searchParams.get('query')?.toLowerCase();
    if (p[0] === 'tracks' && p[1] === 'search') return send(200, { data: TRACKS.filter((t) => !q || t.title.toLowerCase().includes(q) || t.user.name.toLowerCase().includes(q)).map(strip) });
    if (p[0] === 'tracks' && p[1] === 'trending') return send(200, { data: TRACKS.slice(0, 3).map(strip) });
    if (p[0] === 'tracks' && p[2] === 'stream') { const t = TRACKS.find((x) => x.id === p[1]); if (!t) return send(404, {}); return t.is_stream_gated || !t.is_streamable ? send(403, {}) : (res.writeHead(302, { Location: `http://127.0.0.1:${server.address().port}/media/${t.file}.mp3` }), res.end()); }
    if (p[0] === 'tracks' && p[1]) { const t = TRACKS.find((x) => x.id === p[1]); return t ? send(200, { data: strip(t) }) : send(404, {}); }
    if (p[0] === 'users' && p[1] === 'search') return send(200, { data: [user('U1', 'Mock Artist One'), user('U2', 'Mock Artist Two')].filter((x) => !q || x.name.toLowerCase().includes(q)) });
    if (p[0] === 'users' && p[2] === 'tracks') return send(200, { data: TRACKS.filter((t) => t.user.id === p[1]).map(strip) });
    if (p[0] === 'users' && p[1]) { const t = TRACKS.find((x) => x.user.id === p[1]); return t ? send(200, { data: t.user }) : send(404, {}); }
    if (p[0] === 'playlists' && p[1] === 'search') return send(200, { data: PLAYLISTS.map(({ tracks, ...x }) => x) });
    if (p[0] === 'playlists' && p[1] === 'trending') return send(200, { data: PLAYLISTS.map(({ tracks, ...x }) => x) });
    if (p[0] === 'playlists' && p[2] === 'tracks') { const pl = PLAYLISTS.find((x) => x.id === p[1]); return pl ? send(200, { data: pl.tracks.map((id) => strip(TRACKS.find((t) => t.id === id))) }) : send(404, {}); }
    if (p[0] === 'playlists' && p[1]) { const pl = PLAYLISTS.find((x) => x.id === p[1]); return pl ? send(200, { data: [(({ tracks, ...x }) => x)(pl)] }) : send(404, {}); }
    send(404, {});
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, base: `http://127.0.0.1:${server.address().port}`, log, state, close: () => new Promise((r) => { server.close(r); server.closeAllConnections?.(); }) })));
}
