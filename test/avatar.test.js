// Profile pictures: type detection by bytes, SVG safety, size caps, ownership, delete-with-account.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { resetRateLimits } from '../server/http.js';

let app, base, dir, cookie = '';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(40)]);
const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(40)]);
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="red"/></svg>';
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'kuso-av-')); resetRateLimits();
  app = createApp(loadConfig({ DB_PATH: join(dir, 't.sqlite'), QUIET: '1' }));
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${app.server.address().port}`;
  const r = await fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signup', username: 'avatarkid', password: 'correct horse 9' }) });
  assert.equal(r.status, 200); cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
});
after(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });
const put = (body) => fetch(base + '/api/avatar', { method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'application/octet-stream' }, body });

test('needs a signed-in account to upload', async () => { assert.equal((await fetch(base + '/api/avatar', { method: 'PUT', body: PNG })).status, 401); });
test('a PNG is stored and served back with its real type', async () => {
  const r = await put(PNG); assert.equal(r.status, 200); const j = await r.json(); assert.equal(j.mime, 'image/png');
  const g = await fetch(base + '/api/avatar/AvatarKid'); assert.equal(g.status, 200); assert.equal(g.headers.get('content-type'), 'image/png');
  assert.match(g.headers.get('content-security-policy'), /sandbox/); assert.equal(Buffer.from(await g.arrayBuffer()).length, PNG.length);
  const a = await (await fetch(base + '/api/account', { headers: { Cookie: cookie } })).json(); assert.equal(a.avatar.mime, 'image/png');
});
test('a short video is accepted, a HEIC and a text file are not', async () => {
  assert.equal((await (await put(MP4)).json()).mime, 'video/mp4');
  assert.equal((await put(HEIC)).status, 415);
  assert.equal((await put(Buffer.from('hello world, this is not a picture'))).status, 415);
});
test('a clean SVG is accepted; scripts, handlers and outside links are refused', async () => {
  assert.equal((await (await put(SVG)).json()).mime, 'image/svg+xml');
  for (const bad of ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>', '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>', '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div/></foreignObject></svg>'])
    assert.equal((await put(bad)).status, 400, bad);
});
test('size caps: images 3 MB, videos 8 MB', async () => {
  assert.equal((await put(Buffer.concat([PNG, Buffer.alloc(3.2 * 1024 * 1024)]))).status, 413);
  assert.equal((await put(Buffer.concat([MP4, Buffer.alloc(8.5 * 1024 * 1024)]))).status, 413);
});
test('removing and deleting the account removes the picture', async () => {
  await put(PNG); assert.equal((await fetch(base + '/api/avatar', { method: 'DELETE', headers: { Cookie: cookie } })).status, 200);
  assert.equal((await fetch(base + '/api/avatar/avatarkid')).status, 404);
  resetRateLimits(); assert.equal((await put(PNG)).status, 200); assert.equal(app.db.prepare('SELECT COUNT(*) c FROM avatars').get().c, 1);
  const d = await fetch(base + '/api/account', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete', password: 'correct horse 9' }) }); assert.equal(d.status, 200);
  assert.equal(app.db.prepare('SELECT COUNT(*) c FROM avatars').get().c, 0);
});
