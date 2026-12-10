// Backend integration tests: real HTTP against a real server + a real (temp) SQLite database.
// Audius is replaced by test/mock-audius.js (a local stand-in), so these verify Kuso's code, not audius.co.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, ROOT } from '../server/config.js';
import { createApp } from '../server/app.js';
import { startMockAudius } from './mock-audius.js';
import { resetRateLimits } from '../server/http.js';

let app, mock, base, dir;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'kuso-test-'));
  mock = await startMockAudius(join(ROOT, 'audio'));
  const cfg = loadConfig({ DB_PATH: join(dir, 't.sqlite'), AUDIUS_API_BASE: mock.base, AUDIUS_ALLOW_PRIVATE: 'true', AUDIUS_API_KEY: 'test-key-123', QUIET: '1' });
  app = createApp(cfg);
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(async () => { await app.close(); await mock.close(); rmSync(dir, { recursive: true, force: true }); });

class Client {
  constructor() { this.cookie = ''; }
  async req(method, path, body, headers = {}) {
    const res = await fetch(base + path, { method, redirect: 'manual', headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(this.cookie ? { Cookie: this.cookie } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const sc = res.headers.getSetCookie?.() || []; if (sc.length) { const c = sc[0].split(';')[0]; this.cookie = c.endsWith('=') ? '' : c; }
    const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, headers: res.headers, raw: sc };
  }
  get(p) { return this.req('GET', p); } post(p, b) { return this.req('POST', p, b); } put(p, b) { return this.req('PUT', p, b); } del(p) { return this.req('DELETE', p); } patch(p, b) { return this.req('PATCH', p, b); }
}
const signup = async (name, pw = 'correct horse battery') => { resetRateLimits(); const c = new Client(); const r = await c.post('/api/account', { action: 'signup', username: name, password: pw, data: { 'settings.theme': 'dark' } }); assert.equal(r.status, 200, JSON.stringify(r.data)); return c; };

test('health reports features and no AI', async () => {
  const r = await new Client().get('/api/health');
  assert.equal(r.status, 200); assert.equal(r.data.features.ai, undefined); assert.equal(r.data.features.music, true); assert.equal(r.data.features.soundcloud, undefined); assert.equal(r.data.features.movies, undefined);
});

test('migrations created every table', () => {
  const names = app.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
  for (const t of ['users', 'sessions', 'messages', 'schema_migrations']) assert.ok(names.includes(t), t);
  assert.ok(names.includes('music_favorites') && names.includes('music_playlists') && names.includes('music_tracks'), 'the music tables exist');
});

test('signup, session cookie flags, hashed password, login, logout', async () => {
  const c = await signup('alice');
  const me = await c.get('/api/account');
  assert.equal(me.data.signedIn, true); assert.equal(me.data.name, 'alice'); assert.equal(me.data.data['settings.theme'], 'dark');
  const row = app.db.prepare('SELECT hash, salt, iter FROM users WHERE name_key = ?').get('alice');
  assert.ok(row.hash.length === 128 && !row.hash.includes('correct')); assert.ok(row.iter >= 16384);
  assert.match(c.cookie, /^kuso_session=[0-9a-f]{64}$/);
  const dup = await new Client().post('/api/account', { action: 'signup', username: 'ALICE', password: 'whatever123' }); assert.equal(dup.status, 409);
  const bad = await new Client().post('/api/account', { action: 'login', username: 'alice', password: 'nope-nope-nope' }); assert.equal(bad.status, 401);
  const good = new Client(); const ok = await good.post('/api/account', { action: 'login', username: 'alice', password: 'correct horse battery' });
  assert.equal(ok.status, 200); assert.match(ok.raw[0], /HttpOnly/); assert.match(ok.raw[0], /SameSite=Lax/);
  await good.post('/api/account', { action: 'logout' });
  assert.equal((await good.get('/api/account')).data.signedIn, false);
  assert.equal((await c.get('/api/account')).data.signedIn, true, 'other sessions stay valid');
});

test('validation: short password, bad username, bad json, wrong content type, foreign origin', async () => {
  const c = new Client();
  assert.equal((await c.post('/api/account', { action: 'signup', username: 'bobby', password: 'short' })).status, 400);
  assert.equal((await c.post('/api/account', { action: 'signup', username: 'bad name!', password: 'longenough1' })).status, 400);
  const raw = await fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{nope' }); assert.equal(raw.status, 400);
  const ct = await fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' }); assert.equal(ct.status, 415);
  const cross = await fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: JSON.stringify({ action: 'logout' }) }); assert.equal(cross.status, 403);
});

test('saved data persists and is isolated per account', async () => {
  const a = await signup('carol'); const b = await signup('dave');
  assert.equal((await a.post('/api/account', { action: 'save', data: { bookmarks: ['carol-secret'] } })).status, 200);
  assert.equal((await b.post('/api/account', { action: 'save', data: { bookmarks: ['dave-data'] } })).status, 200);
  assert.deepEqual((await a.get('/api/account')).data.data, { bookmarks: ['carol-secret'] });
  assert.deepEqual((await b.get('/api/account')).data.data, { bookmarks: ['dave-data'] });
  const anon = new Client(); assert.equal((await anon.post('/api/account', { action: 'save', data: {} })).status, 401);
  const big = await a.post('/api/account', { action: 'save', data: { x: 'y'.repeat(1_100_000) } }); assert.ok([400, 413].includes(big.status));
  const relog = new Client(); const l = await relog.post('/api/account', { action: 'login', username: 'carol', password: 'correct horse battery' });
  assert.deepEqual(l.data.data, { bookmarks: ['carol-secret'] });
});

test('chat: post, read, validation', async () => {
  const c = new Client();
  assert.equal((await c.post('/api/chat', { room: 'lobby', name: 'Zed', text: 'hello world' })).status, 201);
  const r = await c.get('/api/chat?room=lobby'); assert.equal(r.data.messages.at(-1).text, 'hello world');
  assert.equal((await c.post('/api/chat', { room: 'lobby', name: '', text: 'x' })).status, 400);
  assert.equal((await c.get('/api/chat?room=BAD%20ROOM!')).status, 400);
  // a guest cannot chat under a registered account's name; a signed-in account always chats under its own name
  await c.post('/api/account', { action: 'signup', username: 'RealPerson', password: 'correct horse 9' });
  const guest = await fetch(base + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room: 'lobby', name: 'realperson', text: 'impostor' }) });
  assert.equal(guest.status, 409);
  await c.post('/api/chat', { room: 'lobby', name: 'Somebody Else', text: 'as me' });
  assert.equal((await c.get('/api/chat?room=lobby')).data.messages.at(-1).name, 'RealPerson');
});

test('account deletion removes all of the account\'s data', async () => {
  const a = await signup('kate');
  assert.equal((await a.post('/api/account', { action: 'delete', password: 'wrong-password' })).status, 401);
  assert.equal((await a.post('/api/account', { action: 'delete', password: 'correct horse battery' })).status, 200);
  for (const t of ['sessions']) assert.equal(app.db.prepare(`SELECT COUNT(*) c FROM ${t} WHERE name_key = 'kate'`).get().c, 0, t);
  assert.equal((await new Client().post('/api/account', { action: 'login', username: 'kate', password: 'correct horse battery' })).status, 401);
});

test('Music: Audius search is normalised, the API key stays on the server, playback permissions are respected', async () => {
  const c = new Client(); mock.log.length = 0;
  const r = await c.get('/api/music/search?q=daybreak'); assert.equal(r.status, 200);
  const t = r.data.tracks[0]; assert.equal(t.id, 'au:TRK1'); assert.equal(t.title, 'Daybreak (stand-in)'); assert.equal(t.streamable, true); assert.equal(t.file, '/api/music/stream/TRK1');
  assert.equal(mock.log.find((l) => l.path === '/v1/tracks/search').query.api_key, 'test-key-123', 'the key is sent to Audius from the server');
  assert.ok(!JSON.stringify(r.data).includes('test-key-123') && !JSON.stringify([...r.headers]).includes('test-key-123'), 'the key never reaches the browser');
  const all = await c.get('/api/music/search?q=only'); const gated = (await c.get('/api/music/search?q=premium')).data.tracks[0];
  assert.equal(gated.streamable, false); assert.equal(gated.file, null); assert.ok(gated.unavailableReason); void all;
  assert.equal((await c.get('/api/music/search?q=')).status, 400);
});

test('Music: tracks stream through the server with Range support; gated tracks are refused', async () => {
  const c = new Client(); const full = await fetch(base + '/api/music/stream/TRK1'); assert.equal(full.status, 200); assert.match(full.headers.get('content-type'), /audio/);
  const body = Buffer.from(await full.arrayBuffer()); assert.ok(body.length > 10000);
  const part = await fetch(base + '/api/music/stream/TRK1', { headers: { Range: 'bytes=0-99' } }); assert.equal(part.status, 206); assert.equal((await part.arrayBuffer()).byteLength, 100);
  assert.notEqual((await c.get('/api/music/stream/GATED')).status, 200); assert.equal((await c.get('/api/music/stream/bad%20id')).status, 400);
});

test('Music: the bundled tracks work with no Audius key at all', async () => {
  const r = await new Client().get('/api/music/builtin'); assert.equal(r.status, 200); assert.ok(r.data.tracks.length >= 16); assert.ok(r.data.tracks.every((t) => /^zy:/.test(t.id) && t.file));
  const f = await fetch(base + r.data.tracks[0].file); assert.equal(f.status, 200); assert.match(f.headers.get('content-type'), /audio/);
});

test('Music: Audius outage and rate limits come back as clean errors', async () => {
  const c = new Client(); mock.state.down = true; let r = await c.get('/api/music/search?q=outage1'); assert.ok(r.status >= 502 && r.data.message); mock.state.down = false;
  mock.state.rateLimit = true; r = await c.get('/api/music/search?q=limited1'); assert.equal(r.status, 429); assert.equal(r.headers.get('retry-after'), '7'); mock.state.rateLimit = false;
});

test('Music: favorites, playlists and history belong to the signed-in account only', async () => {
  const a = await signup('mia'); const b = await signup('ben');
  assert.equal((await new Client().get('/api/music/favorites')).status, 401);
  await a.get('/api/music/search?q=daybreak');
  let r = await a.post('/api/music/favorites', { trackId: 'au:TRK1' }); assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal((await a.get('/api/music/favorites')).data.tracks.length, 1); assert.equal((await b.get('/api/music/favorites')).data.tracks.length, 0);
  r = await a.post('/api/music/my-playlists', { name: 'Gym', trackIds: ['au:TRK1', 'zy:daybreak'] }); assert.equal(r.status, 201, JSON.stringify(r.data));
  const id = r.data.playlist.id; assert.equal(r.data.playlist.tracks.length, 2);
  assert.equal((await b.get('/api/music/my-playlists/' + id)).status, 404, 'another account cannot open it');
  assert.equal((await b.del('/api/music/my-playlists/' + id)).status, 404); assert.equal((await a.get('/api/music/my-playlists/' + id)).status, 200);
  assert.equal((await a.post('/api/music/recent', { trackId: 'zy:fate' })).status, 200); assert.equal((await a.get('/api/music/recent')).data.tracks[0].id, 'zy:fate');
  assert.equal((await a.put('/api/music/prefs', { volume: 0.4, shuffle: true })).status, 200); assert.equal((await b.get('/api/music/prefs')).data.prefs.volume, undefined);
});

test('static server: serves app, supports Range, blocks server files', async () => {
  assert.equal((await fetch(base + '/')).status, 200);
  const csp = (await fetch(base + '/')).headers.get('content-security-policy'); assert.ok(csp && !csp.includes('esm.run'));
  assert.equal((await fetch(base + '/index.html', { headers: { Range: 'bytes=0-9' } })).status, 206);
  for (const p of ['/server/app.js', '/migrations/0001_chat.sql', '/package.json', '/.env', '/storage/t.sqlite', '/test/api.test.js', '/%2e%2e/package.json', '/src/../server/app.js']) assert.equal((await fetch(base + p)).status, 404, p);
  assert.equal((await fetch(base + '/src/main.js')).status, 200);
});

test('removed features are gone: reader proxy, backup, cloud files', async () => {
  const c = new Client();
  for (const p of ['/api/proxy?url=https%3A%2F%2Fexample.com%2F', '/api/backup']) assert.equal((await c.get(p)).status, 404, p);
  assert.equal((await c.get('/api/health')).data.features.reader, undefined); assert.equal((await c.get('/api/health')).data.features.backup, undefined);
});

test('no AI endpoints or assets remain', async () => {
  const c = new Client();
  for (const p of ['/api/ai', '/api/ai/chat', '/src/views/ai.js']) assert.equal((await c.get(p)).status, 404, p);
});

test('devices list, sign out one/other devices, and change password', async () => {
  const a = await signup('devuser', 'old password one');
  resetRateLimits();
  const b = new Client(); const lb = await b.req('POST', '/api/account', { action: 'login', username: 'devuser', password: 'old password one' }, { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537' });
  assert.equal(lb.status, 200);
  const list = (await a.post('/api/account', { action: 'sessions' })).data.sessions;
  assert.equal(list.length, 2); assert.equal(list.filter((s) => s.current).length, 1);
  assert.ok(list.some((s) => s.device === 'Chrome on Windows'), 'device label from user agent');
  assert.ok(list.every((s) => /^[0-9a-f]{16}$/.test(s.id)) && !JSON.stringify(list).includes(a.cookie.split('=')[1]), 'no secrets in the list');
  const other = list.find((s) => !s.current);
  assert.equal((await a.post('/api/account', { action: 'revoke', id: list.find((s) => s.current).id })).data.code, 'current_session');
  assert.equal((await a.post('/api/account', { action: 'revoke', id: other.id })).data.removed, 1);
  assert.equal((await b.get('/api/account')).data.signedIn, false, 'revoked device is signed out');
  assert.equal((await a.post('/api/account', { action: 'revoke', id: other.id })).status, 404);
  assert.equal((await a.post('/api/account', { action: 'revoke', id: 'zz' })).status, 400);
  // another account cannot revoke our sessions
  const x = await signup('devother'); const mine = (await a.post('/api/account', { action: 'sessions' })).data.sessions[0];
  assert.equal((await x.post('/api/account', { action: 'revoke', id: mine.id })).status, 404);
  // password change
  resetRateLimits(); const c = new Client(); await c.post('/api/account', { action: 'login', username: 'devuser', password: 'old password one' });
  assert.equal((await a.post('/api/account', { action: 'password', current: 'nope nope nope', next: 'brand new password' })).status, 401);
  assert.equal((await a.post('/api/account', { action: 'password', current: 'old password one', next: 'short' })).status, 400);
  assert.equal((await a.post('/api/account', { action: 'password', current: 'old password one', next: 'old password one' })).data.code, 'same_password');
  const ch = await a.post('/api/account', { action: 'password', current: 'old password one', next: 'brand new password' });
  assert.equal(ch.status, 200); assert.equal(ch.data.signedOutOthers, 1);
  assert.equal((await a.get('/api/account')).data.signedIn, true, 'this device stays signed in');
  assert.equal((await c.get('/api/account')).data.signedIn, false, 'other devices were signed out');
  resetRateLimits(); const d = new Client();
  assert.equal((await d.post('/api/account', { action: 'login', username: 'devuser', password: 'old password one' })).status, 401);
  assert.equal((await d.post('/api/account', { action: 'login', username: 'devuser', password: 'brand new password' })).status, 200);
  assert.equal((await d.post('/api/account', { action: 'revoke', all: true })).data.removed, 1, 'sign out all other devices');
  assert.equal((await new Client().post('/api/account', { action: 'sessions' })).status, 401);
});

test('robustness: malformed cookies / paths never crash the server and unknown API routes are 404', async () => {
  for (const cookie of ['x=%E0%A4%A', 'kuso_session=%ZZ', '=%']) {
    const r = await fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, Origin: base }, body: JSON.stringify({ action: 'save', data: {} }) });
    assert.ok(r.status < 500, `bad cookie ${cookie} gave ${r.status}`);
  }
  assert.ok((await fetch(base + '/api/music/%E0%A4%A')).status < 500, 'malformed percent-encoding is not a server error');
  assert.equal((await fetch(base + '/api/nonsense')).status, 404, 'unknown route is a 404');
  assert.equal((await fetch(base + '/api/music/library')).status, 401, 'the music library needs an account');
  for (const gone of ['/api/movies/status', '/api/soundcloud/search?q=x']) assert.equal((await fetch(base + gone)).status, 404, gone + ' is gone');
  assert.equal((await fetch(base + '/api/health')).status, 200, 'server still alive');
});
