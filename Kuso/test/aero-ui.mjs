// The original Aero Games page, unchanged, opens from Games and runs with its catalogue (served with a sandboxing header).
import { createRequire } from 'node:module'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright'); let failed = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) failed++; };
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'a-')), 't.sqlite'), QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1200, height: 800 } }); const p = await ctx.newPage(); const errs = [];
try {
  await p.goto(base + '/#/games'); await p.waitForSelector('#games-aero'); ok((await p.getAttribute('#games-aero', 'href')) === '/aero/index.html', 'Games links to the Aero page');
  const [pop] = await Promise.all([ctx.waitForEvent('page'), p.click('#games-aero')]); pop.on('pageerror', (e) => errs.push(e.message)); await pop.waitForLoadState('domcontentloaded'); await pop.waitForTimeout(2500);
  ok(/Aero|Games/i.test(await pop.title() + await pop.innerText('body')), 'the Aero page renders'); ok((await pop.locator('a, button, .card, [class*=game]').count()) > 20, 'it shows its game list');
  const r = await fetch(base + '/aero/index.html'); ok(/sandbox allow-scripts/.test(r.headers.get('content-security-policy')) && !/allow-same-origin/.test(r.headers.get('content-security-policy')), 'it is sandboxed away from Kuso');
  ok(errs.length === 0, 'no page errors ' + errs.join('|').slice(0, 200));
} catch (e) { failed++; console.log('  FAIL ' + e.message.split('\n')[0]); }
await b.close(); await app.close(); console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
