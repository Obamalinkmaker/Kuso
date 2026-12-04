import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js'; import { createGuard } from '../server/guard.js';

const cfgFor = (extra = {}) => loadConfig({ DB_PATH: ':memory:', QUIET: '1', SCRAMJET_ENABLED: 'false', ...extra });

test('guard unit: password-guess lockout is per account+IP and per account overall, and success clears the IP counter', () => {
  let t = 0; const events = [];
  const g = createGuard(cfgFor({ GUARD_LOGIN_FAILS_PER_IP: '3', GUARD_LOGIN_FAILS_PER_ACCOUNT: '5' }), { now: () => t, onEvent: (k, e) => events.push(k) });
  for (let i = 0; i < 3; i++) { g.loginCheck('bob', '9.9.9.9'); g.loginFailed('bob', '9.9.9.9'); }
  assert.throws(() => g.loginCheck('bob', '9.9.9.9'), (e) => e.code === 'account_locked');
  assert.ok(events.includes('account_locked') && events.includes('login_failed'), 'security events are emitted');
  g.loginCheck('bob', '8.8.8.8'); // the real owner on another network can still try
  g.loginFailed('bob', '8.8.8.8'); g.loginFailed('bob', '8.8.8.8');
  assert.throws(() => g.loginCheck('bob', '7.7.7.7'), (e) => e.code === 'account_locked', 'five failures from anywhere locks the account for everyone');
  t += 16 * 60_000; g.loginCheck('bob', '9.9.9.9'); // lock expires
  g.loginFailed('amy', '1.2.3.4'); g.loginOk('amy', '1.2.3.4'); for (let i = 0; i < 2; i++) g.loginFailed('amy', '1.2.3.4'); g.loginCheck('amy', '1.2.3.4');
  g.stop();
});

let app, base, dir;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'guard-'));
  app = createApp(cfgFor({ DB_PATH: join(dir, 't.sqlite'), GUARD_LOGIN_FAILS_PER_IP: '3' }));
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${app.server.address().port}`;
});
after(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });
const post = (body, headers = {}) => fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('guard integration: JSON responses carry the hardened headers', async () => {
  const r = await fetch(base + '/api/health');
  assert.equal(r.headers.get('x-frame-options'), 'DENY'); assert.equal(r.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('guard integration: odd methods 405, huge URLs 414, cross-site writes 403', async () => {
  assert.equal((await fetch(base + '/api/health?' + 'a'.repeat(3000))).status, 414);
  assert.equal((await post({ action: 'save', data: {} }, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await post({ action: 'save', data: {} }, { 'Sec-Fetch-Site': 'same-origin' })).status, 401, 'same-origin write reaches the handler (401: not signed in)');
});

test('guard integration: guessing a password locks the account (429 with Retry-After) and other accounts are fine; there are no IP bans', async () => {
  assert.equal((await post({ action: 'signup', username: 'lockme', password: 'correct horse battery' })).status, 200);
  for (let i = 0; i < 3; i++) assert.equal((await post({ action: 'login', username: 'lockme', password: 'nope-nope-nope' + i })).status, 401);
  const locked = await post({ action: 'login', username: 'lockme', password: 'correct horse battery' });
  assert.equal(locked.status, 429); assert.equal((await locked.json()).code, 'account_locked'); assert.ok(Number(locked.headers.get('retry-after')) > 0);
  assert.equal((await post({ action: 'signup', username: 'other', password: 'correct horse battery' })).status, 200, 'a different account is unaffected');
  for (let i = 0; i < 30; i++) await fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'x' }); // 30 bad requests
  assert.equal((await fetch(base + '/api/health')).status, 200, 'no temporary IP ban after many bad requests');
});
