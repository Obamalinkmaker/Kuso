// Tests Kuso's Scramjet *hook-up* (gating, routing, flag) against a FAKE stand-in for @mercuryworkshop/proxy-bootstrap.
// They do NOT test Scramjet itself, which could not be installed where this was written.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { resetRateLimits } from '../server/http.js';

let app, base, dir, port, upgraded = 0;
const fake = {
  routeRequest(req, res) { if (req.url === '/bootstrap-init.js' || req.url.startsWith('/scram/')) { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end('//fake'); return true; } return false; },
  routeUpgrade(req, socket) { upgraded++; socket.end('HTTP/1.1 101 Switching Protocols\r\n\r\n'); return true; },
};
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'kuso-sj-'));
  app = createApp(loadConfig({ DB_PATH: join(dir, 't.sqlite'), SCRAMJET_ENABLED: 'true', SCRAMJET_REQUIRE_LOGIN: 'true', QUIET: '1' }), { scramjet: fake });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  port = app.server.address().port; base = `http://127.0.0.1:${port}`;
});
after(async () => { await app.close(); rmSync(dir, { recursive: true, force: true }); });

const upgrade = (headers) => new Promise((resolve) => {
  const req = http.request({ host: '127.0.0.1', port, path: '/wisp/', headers: { Connection: 'Upgrade', Upgrade: 'websocket', ...headers } });
  req.on('upgrade', (res, socket) => { socket.destroy(); resolve(res.statusCode); });
  req.on('response', (res) => { res.resume(); resolve(res.statusCode); });
  req.on('error', () => resolve('closed')); req.end();
});

test('feature flag is reported and the proxy page is served', async () => {
  assert.equal((await (await fetch(base + '/api/health')).json()).features.scramjet, true);
  const r = await fetch(base + '/scramjet/'); assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy') || '', /wasm-unsafe-eval/);
});

test('proxy assets and websocket require login and same origin', async () => {
  assert.equal((await fetch(base + '/bootstrap-init.js')).status, 401);
  resetRateLimits();
  const r = await fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signup', username: 'sjuser', password: 'correct horse battery', data: {} }) });
  const cookie = r.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await fetch(base + '/bootstrap-init.js', { headers: { Cookie: cookie } })).status, 401, 'an ordinary account is refused');
  app.db.prepare('UPDATE users SET can_proxy = 1 WHERE name_key = ?').run('sjuser');
  assert.equal((await fetch(base + '/bootstrap-init.js', { headers: { Cookie: cookie } })).status, 200);
  assert.equal(await upgrade({ Origin: base }), 403, 'no session: refused');
  assert.equal(await upgrade({ Cookie: cookie, Origin: 'https://evil.example' }), 403, 'cross-origin: refused');
  assert.equal(upgraded, 0);
  assert.equal(await upgrade({ Cookie: cookie, Origin: base }), 101);
  assert.equal(upgraded, 1);
});

test('main app CSP stays strict', async () => {
  const csp = (await fetch(base + '/')).headers.get('content-security-policy') || '';
  assert.doesNotMatch(csp, /wasm-unsafe-eval/);
});

// ---- separate proxy origin (SCRAMJET_ORIGIN) ----
import net from 'node:net';
test('separate proxy origin: ticket handoff, isolation from Kuso, gated websocket', async () => {
  const probe = net.createServer(); await new Promise((r) => probe.listen(0, '127.0.0.1', r)); const p = probe.address().port; await new Promise((r) => probe.close(r));
  const main = `http://127.0.0.1:${p}`, px = `http://localhost:${p}`;
  let up = 0;
  const a2 = createApp(loadConfig({ DB_PATH: join(dir, 't2.sqlite'), SCRAMJET_ENABLED: 'true', SCRAMJET_ORIGIN: px, SCRAMJET_MAIN_ORIGIN: main, SCRAMJET_REQUIRE_LOGIN: 'true', QUIET: '1' }),
    { scramjet: { routeRequest: fake.routeRequest, routeUpgrade(q, s) { up++; s.end('HTTP/1.1 101 Switching Protocols\r\n\r\n'); return true; } } });
  await new Promise((r) => a2.server.listen(p, '127.0.0.1', r));
  const raw = (host, path, { method = 'GET', headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: p, path, method, headers: { Host: host, ...headers } }, (res) => { let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: t })); });
    req.on('error', reject); if (body) req.write(body); req.end();
  });
  const H = `127.0.0.1:${p}`, PH = `localhost:${p}`;
  try {
    assert.equal((await (await fetch(main + '/api/health')).json()).scramjetOrigin, px);
    // main host never serves proxy assets and sends /scramjet/ to the proxy origin
    assert.equal((await raw(H, '/bootstrap-init.js')).status, 404);
    const redirect = await raw(H, '/scramjet/'); assert.equal(redirect.status, 302); assert.equal(redirect.headers.location, px + '/scramjet/');
    // proxy host cannot reach Kuso's API or app
    assert.equal((await raw(PH, '/api/account')).status, 404);
    assert.equal((await raw(PH, '/')).status, 404);
    assert.equal((await raw(PH, '/bootstrap-init.js')).status, 401);
    // login on the main host, get a ticket
    resetRateLimits();
    const su = await fetch(main + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signup', username: 'sepuser', password: 'correct horse battery', data: {} }) });
    const cookie = su.headers.getSetCookie()[0].split(';')[0];
    a2.db.prepare('UPDATE users SET can_proxy = 1 WHERE name_key = ?').run('sepuser');
    assert.equal((await fetch(main + '/api/scramjet/ticket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
    const tk = await (await fetch(main + '/api/scramjet/ticket', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: '{}' })).json();
    assert.equal(tk.origin, px); assert.ok(tk.ticket);
    // exchange: open-redirect attempt is neutralised, cookie is set, ticket is single-use
    const ex = await raw(PH, `/scramjet-session?ticket=${tk.ticket}&next=${encodeURIComponent('//evil.example/x')}`);
    assert.equal(ex.status, 302); assert.equal(ex.headers.location, '/scramjet/');
    const pxCookie = ex.headers['set-cookie'][0].split(';')[0]; assert.match(ex.headers['set-cookie'][0], /HttpOnly/);
    assert.equal((await raw(PH, `/scramjet-session?ticket=${tk.ticket}`)).status, 403, 'ticket reuse refused');
    assert.equal((await raw(PH, '/scramjet-session?ticket=nope')).status, 403);
    // the proxy cookie opens proxy assets and the page (framable only by the main origin) but is worthless on the main host
    assert.equal((await raw(PH, '/bootstrap-init.js', { headers: { Cookie: pxCookie } })).status, 200);
    const page = await raw(PH, '/scramjet/', { headers: { Cookie: pxCookie } }); assert.equal(page.status, 200);
    assert.match(page.headers['content-security-policy'], new RegExp(`frame-ancestors ${main.replace(/[.]/g, '\\.')}`));
    assert.equal((await raw(H, '/api/account', { headers: { Cookie: pxCookie } })).status, 200); // anonymous answer, not a session
    assert.equal(JSON.parse((await raw(H, '/api/account', { headers: { Cookie: pxCookie } })).text).signedIn ?? false, false);
    // websocket: needs the proxy cookie AND the proxy origin, on the proxy host only
    const wsTry = (host, headers) => new Promise((resolve) => { const r = http.request({ host: '127.0.0.1', port: p, path: '/wisp/', headers: { Host: host, Connection: 'Upgrade', Upgrade: 'websocket', ...headers } }); r.on('upgrade', (res, s) => { s.destroy(); resolve(res.statusCode); }); r.on('response', (res) => { res.resume(); resolve(res.statusCode); }); r.on('error', () => resolve('closed')); r.end(); });
    assert.equal(await wsTry(PH, { Origin: px }), 403, 'no cookie');
    assert.equal(await wsTry(PH, { Origin: main, Cookie: pxCookie }), 403, 'wrong origin');
    assert.equal(await wsTry(H, { Origin: main, Cookie: cookie }), 403, 'main host never proxies, even with a real Kuso session');
    assert.equal(up, 0);
    assert.equal(await wsTry(PH, { Origin: px, Cookie: pxCookie }), 101); assert.equal(up, 1);
  } finally { await a2.close(); }
});

// ---- Wisp hardening and the fallback engine (with stand-in module paths; not the real Scramjet/Wisp packages) ----
import { wispOptions, hardenWisp } from '../server/wisp.js';
import { createLegacyScramjet, SW_SOURCE } from '../server/scramjet-legacy.js';
import { mkdirSync, writeFileSync } from 'node:fs';

test('wisp hardening options', () => {
  const o = wispOptions(loadConfig({ SCRAMJET_BLOCK_HOSTS: 'evil.example, bad.test' }));
  assert.equal(o.allow_udp_streams, false); assert.equal(o.allow_private_ips, false); assert.equal(o.allow_loopback_ips, false);
  assert.deepEqual(o.dns_servers, ['1.1.1.3', '1.0.0.3']);
  assert.ok(o.hostname_blacklist.some((r) => r.test('evil.example')) && o.hostname_blacklist.some((r) => r.test('a.b.bad.test')));
  assert.ok(!o.hostname_blacklist.some((r) => r.test('notevil.example.org')) && !o.hostname_blacklist.some((r) => r.test('xevil.example')));
  assert.equal(wispOptions(loadConfig({ SCRAMJET_DNS: '' })).dns_servers, undefined, 'empty = system resolver');
  const fake = { options: { keep: 1 } }; hardenWisp(fake, loadConfig({})); assert.equal(fake.options.keep, 1); assert.equal(fake.options.allow_udp_streams, false);
});

test('fallback engine: serves its assets safely, the scoped service worker, and only /wisp/ upgrades', async () => {
  const root = join(dir, 'pkgs'); for (const d of ['sj', 'curl', 'bm']) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, 'sj', 'scramjet.all.js'), '//sj'); writeFileSync(join(root, 'sj', 'scramjet.wasm.wasm'), 'x'); writeFileSync(join(root, 'secret.js'), 'SECRET');
  const routed = []; const eng = createLegacyScramjet({ scramjetPath: join(root, 'sj'), libcurlPath: join(root, 'curl'), baremuxPath: join(root, 'bm'), wisp: { routeRequest() { routed.push(1); } } });
  const a3 = createApp(loadConfig({ DB_PATH: join(dir, 't3.sqlite'), SCRAMJET_ENABLED: 'true', SCRAMJET_REQUIRE_LOGIN: 'true', QUIET: '1' }), { scramjet: eng });
  await new Promise((r) => a3.server.listen(0, '127.0.0.1', r)); const b3 = `http://127.0.0.1:${a3.server.address().port}`;
  try {
    assert.equal((await fetch(b3 + '/scram/scramjet.all.js')).status, 401, 'assets need login like the other engine');
    resetRateLimits();
    const su = await fetch(b3 + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signup', username: 'leguser', password: 'correct horse battery', data: {} }) });
    const H = { Cookie: su.headers.getSetCookie()[0].split(';')[0] };
    a3.db.prepare('UPDATE users SET can_proxy = 1 WHERE name_key = ?').run('leguser');
    const js = await fetch(b3 + '/scram/scramjet.all.js', { headers: H }); assert.equal(js.status, 200); assert.equal(await js.text(), '//sj');
    assert.equal((await fetch(b3 + '/scram/scramjet.wasm.wasm', { headers: H })).headers.get('content-type'), 'application/wasm');
    assert.equal((await fetch(b3 + '/scram/..%2Fsecret.js', { headers: H })).status, 404, 'no path traversal');
    assert.equal((await fetch(b3 + '/scram/../secret.js', { headers: H })).status, 404);
    const sw = await fetch(b3 + '/sjsw.js', { headers: H }); assert.equal(sw.status, 200); assert.equal(sw.headers.get('service-worker-allowed'), '/~/sj/'); assert.equal(await sw.text(), SW_SOURCE);
    assert.equal((await (await fetch(b3 + '/scramjet-status', { headers: H })).json()).engine, 'legacy');
    assert.equal(eng.routeUpgrade({ url: '/other' }, {}, Buffer.alloc(0)), false); assert.equal(eng.routeUpgrade({ url: '/wisp/' }, {}, Buffer.alloc(0)), true); assert.equal(routed.length, 1);
  } finally { await a3.close(); }
});

test('with SCRAMJET_REQUIRE_LOGIN=true the web proxy is only for the owner account (L0ovyn); guests and ordinary accounts never get it', async () => {
  const mk = async (env, name) => { const a = createApp(loadConfig({ DB_PATH: join(dir, name), SCRAMJET_ENABLED: 'true', QUIET: '1', ...env }), { scramjet: { routeRequest(req, res) { if (req.url === '/bootstrap-init.js') { res.writeHead(200); res.end('//init'); return true; } return false; }, routeUpgrade() { return false; } } }); await new Promise((r) => a.server.listen(0, '127.0.0.1', r)); return [a, `http://127.0.0.1:${a.server.address().port}`]; };
  const [g, gb] = await mk({ SCRAMJET_REQUIRE_LOGIN: 'true' }, 'owner.sqlite');
  const post = (b, body, cookie) => fetch(b + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  try {
    resetRateLimits();
    const hl = await (await fetch(gb + '/api/health')).json(); assert.equal(hl.features.scramjet, true); assert.equal(hl.scramjetLogin, true);
    assert.equal((await fetch(gb + '/bootstrap-init.js')).status, 401, 'guests are refused');
    const bad = await fetch(gb + '/scramjet-status', { headers: { Cookie: 'x=%E0%A4%A' } }); assert.ok(bad.status < 500, 'a malformed cookie must not crash the gate');
    // an ordinary account
    const su = await post(gb, { action: 'signup', username: 'plainuser', password: 'correct horse battery', data: {} }); const sd = await su.json(); assert.equal(sd.proxy, false);
    const pc = su.headers.getSetCookie()[0].split(';')[0];
    assert.equal((await fetch(gb + '/bootstrap-init.js', { headers: { Cookie: pc } })).status, 401, 'an ordinary account is refused');
    const tk = await fetch(gb + '/api/scramjet/ticket', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: pc }, body: '{}' }); assert.equal(tk.status, 403, 'and cannot get a proxy ticket');
    assert.equal((await (await fetch(gb + '/api/account', { headers: { Cookie: pc } })).json()).proxy, false);
    // nobody can make themselves the owner
    assert.equal((await post(gb, { action: 'signup', username: 'L0ovyn', password: 'correct horse battery', data: {} })).status, 409, 'the owner name is taken');
    assert.equal((await post(gb, { action: 'login', username: 'l0ovyn', password: 'wrong-password' })).status, 401);
    // the owner
    const lo = await post(gb, { action: 'login', username: 'L0ovyn', password: '676767' }); assert.equal(lo.status, 200); const ld = await lo.json(); assert.equal(ld.proxy, true); assert.equal(ld.name, 'L0ovyn');
    const oc = lo.headers.getSetCookie()[0].split(';')[0];
    assert.equal((await fetch(gb + '/bootstrap-init.js', { headers: { Cookie: oc } })).status, 200, 'the owner can use the proxy');
    assert.equal((await (await fetch(gb + '/api/account', { headers: { Cookie: oc } })).json()).proxy, true);
    assert.equal((await (await fetch(gb + '/scramjet-status', { headers: { Cookie: pc } })).json()).signedIn, false);
  } finally { g.server.close(); }
  // OWNER_USERNAME= (empty) means no owner account is created
  const [n, nb] = await mk({ OWNER_USERNAME: '', SCRAMJET_REQUIRE_LOGIN: 'true' }, 'noowner.sqlite');
  try { resetRateLimits(); assert.equal((await post(nb, { action: 'login', username: 'L0ovyn', password: '676767' })).status, 401); } finally { n.server.close(); }
});

test('changing OWNER_PASSWORD in the environment changes the owner login on next start', async () => {
  const { mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const db = join(mkdtempSync(join(tmpdir(), 'kuso-pw-')), 't.sqlite');
  const login = async (a, pw) => { const b = `http://127.0.0.1:${a.server.address().port}`; const r = await fetch(b + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', username: 'L0ovyn', password: pw }) }); return r.status; };
  const start = async (pw) => { const a = createApp(loadConfig({ DB_PATH: db, QUIET: '1', SCRAMJET_ENABLED: 'false', OWNER_PASSWORD: pw })); await new Promise((r) => a.server.listen(0, '127.0.0.1', r)); return a; };
  let a = await start('676767'); assert.equal(await login(a, '676767'), 200); a.server.close();
  a = await start('another-pass-123'); try { assert.equal(await login(a, 'another-pass-123'), 200); assert.equal(await login(a, '676767'), 401); } finally { a.server.close(); }
});

test('owner changes the password on the Account page: it survives restarts until OWNER_PASSWORD in .env changes', async () => {
  const { mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const db = join(mkdtempSync(join(tmpdir(), 'kuso-pw2-')), 't.sqlite');
  const start = async (pw) => { const a = createApp(loadConfig({ DB_PATH: db, QUIET: '1', SCRAMJET_ENABLED: 'false', OWNER_PASSWORD: pw })); await new Promise((r) => a.server.listen(0, '127.0.0.1', r)); a.b = `http://127.0.0.1:${a.server.address().port}`; return a; };
  const post = (a, body, cookie) => fetch(a.b + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  const login = async (a, pw) => (await post(a, { action: 'login', username: 'L0ovyn', password: pw })).status;
  let a = await start('first-env-pass');
  const r = await post(a, { action: 'login', username: 'L0ovyn', password: 'first-env-pass' }); assert.equal(r.status, 200);
  const ck = r.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await post(a, { action: 'password', current: 'first-env-pass', next: 'picked-in-the-app' }, ck)).status, 200); a.server.close();
  a = await start('first-env-pass'); assert.equal(await login(a, 'picked-in-the-app'), 200); assert.equal(await login(a, 'first-env-pass'), 401); a.server.close();
  a = await start('brand-new-env-pass'); try { assert.equal(await login(a, 'brand-new-env-pass'), 200); assert.equal(await login(a, 'picked-in-the-app'), 401); } finally { a.server.close(); }
});

test('proxy integration is disabled by default and login is required when enabled', async () => {
  const defaults = loadConfig({ DB_PATH: join(dir, 'default-proxy.sqlite'), QUIET: '1' });
  assert.equal(defaults.scramjet.enabled, false);
  assert.equal(defaults.scramjet.requireLogin, true);
  const a = createApp(loadConfig({ DB_PATH: join(dir, 'closed.sqlite'), SCRAMJET_ENABLED: 'true', QUIET: '1' }), { scramjet: { routeRequest(req, res) { if (req.url === '/bootstrap-init.js') { res.writeHead(200); res.end('//init'); return true; } return false; }, routeUpgrade() { return false; } } });
  await new Promise((r) => a.server.listen(0, '127.0.0.1', r)); const b = `http://127.0.0.1:${a.server.address().port}`;
  try {
    const hl = await (await fetch(b + '/api/health')).json(); assert.equal(hl.features.scramjet, true); assert.equal(hl.scramjetOpen, false);
    assert.equal((await fetch(b + '/bootstrap-init.js')).status, 401, 'guest access is refused');
  } finally { a.server.close(); }
});
