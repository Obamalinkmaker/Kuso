import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { resetRateLimits } from '../server/http.js';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';

let app, base, dir;
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 7)]);
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'cloud-'));
  app = createApp(loadConfig({ DB_PATH: join(dir, 't.sqlite'), QUIET: '1', SCRAMJET_ENABLED: 'false' }));
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${app.server.address().port}`;
});
after(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });

async function user(name) {
  resetRateLimits(); // each test user signs up from the same IP; the 6-signups-a-minute limit is not what is under test
  const r = await fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signup', username: name, password: 'correct horse battery' }) });
  assert.equal(r.status, 200, 'signup ' + name + ' ' + r.status); const cookie = r.headers.getSetCookie()[0].split(';')[0];
  const call = (path, o = {}) => fetch(base + path, { ...o, headers: { Cookie: cookie, ...(o.json ? { 'Content-Type': 'application/json' } : {}), ...o.headers }, body: o.json ? JSON.stringify(o.json) : o.body });
  return { call, name, json: async (path, o) => (await call(path, o)).json(),
    upload: (fname, buf, folder, extra = {}) => call(`/api/cloud/files?name=${encodeURIComponent(fname)}${folder ? '&folder=' + folder : ''}`, { method: 'POST', body: buf, headers: { 'Content-Type': 'application/octet-stream' }, ...extra }) };
}

test('cloud: signed-out requests are refused', async () => {
  for (const p of ['/api/cloud', '/api/cloud/usage', '/api/cloud/bookmarks']) assert.equal((await fetch(base + p)).status, 401, p);
  assert.equal((await fetch(base + '/api/cloud/files?name=a.png', { method: 'POST', body: PNG })).status, 401);
});

test('cloud bookmarks: add, merge-import, dedupe, validate URLs, isolate per user, delete', async () => {
  const a = await user('gina'), b = await user('hank');
  assert.equal((await a.call('/api/cloud/bookmarks', { method: 'POST', json: { title: 'x', url: 'javascript:alert(1)' } })).status, 400);
  assert.equal((await a.call('/api/cloud/bookmarks', { method: 'POST', json: { title: 'x', url: 'file:///etc/passwd' } })).status, 400);
  const one = (await a.json('/api/cloud/bookmarks', { method: 'POST', json: { title: 'Example', url: 'https://example.com/' } })).bookmark;
  const imp = await a.json('/api/cloud/bookmarks/import', { method: 'POST', json: { items: [{ title: 'Example again', url: 'https://example.com/' }, { title: 'Two', url: 'https://example.org/a' }, { title: 'bad', url: 'ftp://x' }] } });
  assert.equal(imp.added, 1, 'duplicate url and bad scheme are skipped'); assert.equal(imp.bookmarks.length, 2);
  assert.equal((await b.json('/api/cloud/bookmarks')).bookmarks.length, 0, 'other users see nothing');
  assert.equal((await b.call('/api/cloud/bookmarks/' + one.id, { method: 'DELETE' })).status, 404, 'cannot delete someone else\'s bookmark');
  assert.equal((await a.call('/api/cloud/bookmarks/' + one.id, { method: 'DELETE' })).status, 200);
});

test('file storage is gone: only cloud bookmarks exist', async () => {
  const a = await user('ivy');
  for (const p of ['/api/cloud', '/api/cloud/usage', '/api/cloud/folders', '/api/cloud/files', '/api/cloud/files/abc']) assert.equal((await a.call(p)).status, 404, p);
  assert.equal((await a.call('/api/cloud/bookmarks')).status, 200);
  assert.equal((await a.call('/api/cloud/files?name=a.png', { method: 'POST', body: Buffer.from('x') })).status, 404);
});
