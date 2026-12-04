// The provider is a stand-in (this sandbox has no internet): these tests verify Kuso's consent, validation, caching and error handling,
// not the quality of MyMemory/LibreTranslate translations.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js'; import { resetRateLimits } from '../server/http.js';

const dir = mkdtempSync(join(tmpdir(), 'tr-')); const calls = [];
let mode = 'ok';
const fakeFetch = async (url, o = {}) => {
  const u = new URL(String(url)); calls.push(u.href + (o.body ? ' ' + o.body : ''));
  const q = u.searchParams.get('q') ?? JSON.parse(o.body || '{}').q;
  if (mode === 'quota') return new Response(JSON.stringify({ responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY' }, responseStatus: 200 }), { status: 200 });
  if (q.includes('FAIL')) return new Response('{}', { status: 500 });
  if (u.host === 'api.mymemory.translated.net') return new Response(JSON.stringify({ responseData: { translatedText: `[${u.searchParams.get('langpair')}] ${q}` }, responseStatus: 200 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  return new Response(JSON.stringify({ translatedText: `[libre ${JSON.parse(o.body).target}] ${q}` }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
async function boot(env = {}) {
  const app = createApp(loadConfig({ DB_PATH: join(dir, Math.random().toString(16).slice(2) + '.sqlite'), CLOUD_DIR: join(dir, 'c'), QUIET: '1', SCRAMJET_ENABLED: 'false', ...env }), { fetchImpl: fakeFetch });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
  return { app, base, post: (b) => { resetRateLimits(); return fetch(base + '/api/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); }, get: (p) => fetch(base + p) };
}
after(() => rmSync(dir, { recursive: true, force: true }));

test('translate: status names the provider; consent, language, size and shape checks come before any text leaves', async () => {
  const s = await boot(); const st = await (await s.get('/api/translate/status')).json(); assert.equal(st.name, 'MyMemory'); assert.equal(st.available, true);
  const n0 = calls.length;
  const bad = async (body, status, code) => { const r = await s.post(body); assert.equal(r.status, status, JSON.stringify(body).slice(0, 60)); assert.equal((await r.json()).code, code); };
  await bad({ texts: ['hello'], source: 'en', target: 'es' }, 403, 'consent_required');
  await bad({ texts: ['hello'], source: 'en', target: 'es', consent: 'yes' }, 403, 'consent_required');
  await bad({ texts: ['hello'], source: 'en', target: 'xx', consent: true }, 400, 'bad_language');
  await bad({ texts: ['hello'], source: 'en', target: 'en', consent: true }, 400, 'same_language');
  await bad({ texts: [], source: 'en', target: 'es', consent: true }, 400, 'bad_request');
  await bad({ texts: [1], source: 'en', target: 'es', consent: true }, 400, 'bad_request');
  await bad({ texts: ['a'.repeat(451)], source: 'en', target: 'es', consent: true }, 400, 'too_long');
  await bad({ texts: Array(61).fill('hi there'), source: 'en', target: 'es', consent: true }, 400, 'bad_request');
  assert.equal(calls.length, n0, 'no provider call was made for any rejected request');
  s.app.close();
});

test('translate: translates, skips non-text, caches, reports failures instead of inventing text, flags quota', async () => {
  const s = await boot(); calls.length = 0; mode = 'ok';
  const r = await (await s.post({ texts: ['Hello world', '12345', 'FAIL me', 'Hello world'], source: 'auto', target: 'es', consent: true })).json();
  assert.equal(r.ok, true); assert.equal(r.provider, 'MyMemory');
  assert.equal(r.results[0].text, '[Autodetect|es] Hello world'); assert.equal(r.results[1].text, '12345', 'numbers are returned untouched, no call'); assert.deepEqual(r.results[2], { error: 'failed' }, 'a failure is an error, never made-up text');
  assert.ok(calls.filter((c) => c.includes('Hello')).length <= 2, 'duplicates may be fetched at most twice (parallel) and later calls are cached');
  calls.length = 0; await s.post({ texts: ['Hello world'], source: 'auto', target: 'es', consent: true }); assert.equal(calls.length, 0, 'second request served from cache');
  mode = 'quota'; const q = await (await s.post({ texts: ['Brand new sentence', 'Another new sentence'], source: 'en', target: 'fr', consent: true })).json();
  assert.equal(q.quotaExceeded, true); assert.ok(q.results.every((x) => x.error === 'quota'), 'the provider warning text is never shown as a translation'); mode = 'ok'; s.app.close();
});

test('translate: provider can be switched to LibreTranslate or turned off', async () => {
  const l = await boot({ TRANSLATE_PROVIDER: 'libretranslate', TRANSLATE_URL: 'https://libre.example' }); calls.length = 0;
  const r = await (await l.post({ texts: ['Good morning'], source: 'en', target: 'de', consent: true })).json(); assert.equal(r.results[0].text, '[libre de] Good morning'); assert.ok(calls[0].startsWith('https://libre.example/translate')); assert.match(r.provider, /LibreTranslate/); l.app.close();
  const o = await boot({ TRANSLATE_PROVIDER: 'none' }); assert.equal((await o.post({ texts: ['hi'], source: 'en', target: 'es', consent: true })).status, 503); assert.equal((await (await o.get('/api/translate/status')).json()).available, false); o.app.close();
});
