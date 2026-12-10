import test from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs'; import { join } from 'node:path'; import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os';
import { loadConfig, ROOT } from '../server/config.js'; import { createApp } from '../server/app.js'; import { prepareHtml } from '../server/services/play.js';

const games = JSON.parse(readFileSync(join(ROOT, 'data', 'games.json'), 'utf8')).games;
const relay = games.filter((g) => g.relay === true); const plain = games.find((g) => !g.relay && /^https:/.test(g.url));

test('the catalogue marks the games that need the relay', () => { assert.ok(relay.length > 20000, 'relay games: ' + relay.length); assert.ok(relay.every((g) => /^https:/.test(g.url))); });

test('prepareHtml adds a base tag and storage stand-in, and keeps an existing base', () => {
  const out = prepareHtml('<html><head><title>x</title></head><body>hi</body></html>', 'https://cdn.example/gh/a/b@main/1-fix.html');
  assert.match(out, /<head><base href="https:\/\/cdn\.example\/gh\/a\/b@main\/">/); assert.match(out, /sessionStorage/); assert.ok(out.includes('<title>x</title>'));
  assert.ok(!/<base href="https:\/\/cdn\.example/.test(prepareHtml('<head><base href="/z/"></head>', 'https://cdn.example/x.html')));
  assert.ok(prepareHtml('<canvas></canvas>', 'https://cdn.example/x.html').startsWith('<base'));
});

test('/api/play serves a catalogue game as sandboxed HTML, and nothing else', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kuso-play-')); const calls = [];
  const fetchImpl = async (u) => { calls.push(String(u)); return new Response('<html><head></head><body>GAME</body></html>', { status: 200, headers: { 'content-type': 'text/plain' } }); };
  const app = createApp(loadConfig({ DB_PATH: join(dir, 't.sqlite'), QUIET: '1' }), { fetchImpl });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const g = relay[0]; const r = await fetch(base + '/api/play?u=' + encodeURIComponent(g.url));
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/html/); assert.match(r.headers.get('content-security-policy'), /^sandbox allow-scripts/);
    assert.ok(!/allow-same-origin/.test(r.headers.get('content-security-policy')), 'the game never shares Kuso\'s origin');
    const body = await r.text(); assert.ok(body.includes('GAME') && body.includes('<base href="')); assert.deepEqual(calls, [g.url]);
    for (const bad of ['https://evil.example/x.html', 'http://169.254.169.254/latest/meta-data', plain.url, '', 'file:///etc/passwd']) assert.equal((await fetch(base + '/api/play?u=' + encodeURIComponent(bad))).status, 404, bad);
    assert.equal(calls.length, 1, 'nothing outside the catalogue was ever fetched');
    assert.equal((await fetch(base + '/api/play?u=' + encodeURIComponent(g.url), { method: 'POST' })).status, 405);
  } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('/api/play reports a dead game clearly', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kuso-play-')); const app = createApp(loadConfig({ DB_PATH: join(dir, 't.sqlite'), QUIET: '1' }), { fetchImpl: async () => new Response('nope', { status: 404 }) });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
  try { const r = await fetch(base + '/api/play?u=' + encodeURIComponent(relay[1].url)); assert.equal(r.status, 404); assert.match((await r.json()).message, /no longer exists/); } finally { await app.close(); rmSync(dir, { recursive: true, force: true }); }
});
