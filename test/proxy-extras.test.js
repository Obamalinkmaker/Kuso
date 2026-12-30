// Tests Kuso's hook-up of the extra proxy engines (Ultraviolet and the Epoxy transport) against FAKE package folders.
// They do NOT test Ultraviolet or Epoxy themselves: those npm packages could not be installed where this was written.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { createProxyExtras, withExtras } from '../server/uv.js';

let dir, withIt, without, a, b;
const stand = { engine: 'legacy', routeRequest(req, res) { if (req.url.startsWith('/scram/')) { res.writeHead(200); res.end('scram'); return true; } return false; }, routeUpgrade: () => false };
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'kuso-uv-'));
  for (const d of ['uv', 'epoxy', 'bare']) mkdirSync(join(dir, d));
  writeFileSync(join(dir, 'uv/uv.bundle.js'), '/* uv bundle */'); writeFileSync(join(dir, 'uv/uv.sw.js'), '/* uv sw */');
  writeFileSync(join(dir, 'epoxy/index.mjs'), '/* epoxy */'); writeFileSync(join(dir, 'bare/index.js'), '/* bare */'); writeFileSync(join(dir, 'secret.js'), 'SECRET');
  const extras = createProxyExtras({ uvPath: join(dir, 'uv'), epoxyPath: join(dir, 'epoxy'), baremuxPath: join(dir, 'bare') });
  const cfg = (login) => loadConfig({ DB_PATH: join(dir, login + '.sqlite'), SCRAMJET_ENABLED: 'true', SCRAMJET_REQUIRE_LOGIN: login, QUIET: '1' });
  a = createApp(cfg('false'), { scramjet: withExtras(stand, extras) }); b = createApp(cfg('true'), { scramjet: withExtras(stand, extras) });
  withIt = createApp(cfg('false'), { scramjet: withExtras(stand, extras) }); without = createApp(cfg('false'), { scramjet: stand });
  for (const x of [a, b, withIt, without]) await new Promise((r) => x.server.listen(0, '127.0.0.1', r));
});
after(async () => { for (const x of [a, b, withIt, without]) await x.close(); rmSync(dir, { recursive: true, force: true }); });
const url = (app, p) => `http://127.0.0.1:${app.server.address().port}${p}`;

test('the Ultraviolet service worker is scoped to its own prefix', async () => {
  const r = await fetch(url(a, '/uvsw.js')); assert.equal(r.status, 200);
  assert.equal(r.headers.get('service-worker-allowed'), '/~/uv/'); const t = await r.text();
  assert.match(t, /new UVServiceWorker\(\)/); assert.match(t, /__uv\$config\.prefix/);
});
test('the Ultraviolet config, bundle, Epoxy transport and bare-mux are served', async () => {
  const cfg = await (await fetch(url(a, '/uvlib/uv.config.js'))).text(); assert.match(cfg, /prefix: "\/~\/uv\/"/); assert.match(cfg, /Ultraviolet\.codec\.xor\.encode/);
  assert.equal(await (await fetch(url(a, '/uvlib/uv.bundle.js'))).text(), '/* uv bundle */');
  assert.equal(await (await fetch(url(a, '/epoxy/index.mjs'))).text(), '/* epoxy */');
  assert.equal(await (await fetch(url(a, '/uvbare/index.js'))).text(), '/* bare */');
});
test('Scramjet\'s own routes still work', async () => { assert.equal(await (await fetch(url(a, '/scram/x.js'))).text(), 'scram'); });
test('paths cannot climb out of the package folders', async () => {
  for (const p of ['/uvlib/..%2fsecret.js', '/uvlib/../secret.js', '/epoxy/%2e%2e/secret.js', '/uvlib/%00.js', '/uvlib/nope.js', '/uvlib/']) { const r = await fetch(url(a, p)); assert.notEqual(r.status, 200, p); assert.ok(!(await r.text()).includes('SECRET'), p); }
});
test('the extras sit behind the proxy login like the other proxy files', async () => {
  for (const p of ['/uvsw.js', '/uvlib/uv.bundle.js', '/epoxy/index.mjs', '/uvbare/index.js']) assert.equal((await fetch(url(b, p))).status, 401, p);
});
test('health says what is available, and nothing without the packages', async () => {
  const h1 = await (await fetch(url(withIt, '/api/health'))).json(); assert.equal(h1.features.uv, true); assert.equal(h1.features.epoxy, true);
  const h2 = await (await fetch(url(without, '/api/health'))).json(); assert.equal(h2.features.uv, false); assert.equal(h2.features.epoxy, false);
  assert.equal((await fetch(url(without, '/uvsw.js'))).status === 200, false);
});
test('with no packages installed the engine is returned unchanged', () => {
  const e = createProxyExtras({}); assert.equal(withExtras(stand, e), stand);
});
