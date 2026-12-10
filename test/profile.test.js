// Bios: public read, owner-only write, 500-character cap, control/bidi characters stripped, removed with the account.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { resetRateLimits } from '../server/http.js';

let app, base, dir, cookie = '';
const J = { 'Content-Type': 'application/json' };
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'kuso-pr-')); resetRateLimits();
  app = createApp(loadConfig({ DB_PATH: join(dir, 't.sqlite'), QUIET: '1' }));
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${app.server.address().port}`;
  const r = await fetch(base + '/api/account', { method: 'POST', headers: J, body: JSON.stringify({ action: 'signup', username: 'Bio_Writer', password: 'correct horse 9' }) });
  cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
});
after(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });
const put = (bio, c = cookie) => fetch(base + '/api/profile', { method: 'PUT', headers: { ...J, Cookie: c }, body: JSON.stringify({ bio }) });

test('a bio can be saved, and anyone can read the profile (names are case-insensitive)', async () => {
  const text = '**Hi** :kuso_heart: @friend\nsecond line 😄';
  assert.equal((await put(text)).status, 200);
  const r = await (await fetch(base + '/api/profile/bio_writer')).json();
  assert.equal(r.bio, text); assert.equal(r.name, 'Bio_Writer'); assert.equal(r.avatar, null); assert.ok(r.joined > 0);
});
test('saving needs an account; unknown users are 404', async () => {
  assert.equal((await fetch(base + '/api/profile', { method: 'PUT', headers: J, body: JSON.stringify({ bio: 'x' }) })).status, 401);
  assert.equal((await fetch(base + '/api/profile/nobody_here')).status, 404);
});
test('500 characters (emoji count as one), control and direction-override characters are removed', async () => {
  const long = '😄'.repeat(600); const r = await (await put(long)).json(); assert.equal([...r.bio].length, 500);
  const r2 = await (await put('a\u0000b‮c⁦d\r\ne')).json(); assert.equal(r2.bio, 'abcd\ne');
});
test('the bio goes away with the account', async () => {
  await put('bye'); resetRateLimits();
  const d = await fetch(base + '/api/account', { method: 'POST', headers: { ...J, Cookie: cookie }, body: JSON.stringify({ action: 'delete', password: 'correct horse 9' }) }); assert.equal(d.status, 200);
  assert.equal(app.db.prepare('SELECT COUNT(*) c FROM profiles').get().c, 0);
});
