// Owner-only proxy (L0ovyn) and the paged Games page, in a real browser.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
const dir = mkdtempSync(join(tmpdir(), 'kuso-og-'));
const app = createApp(loadConfig({ DB_PATH: join(dir, 't.sqlite'), SCRAMJET_ENABLED: 'false', OWNER_PASSWORD: '676767', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); let code = 0;
const post = (page, body) => page.evaluate(async (bd) => (await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bd) })).status, body);
const nav = (p) => p.locator('#sidebar .nav-link').evaluateAll((a) => a.map((x) => x.id));
try {
  // guest: no Proxy anywhere
  const g = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); const errs = []; g.on('pageerror', (e) => errs.push(e.message));
  await g.goto(base + '/#/home'); await g.waitForSelector('#sidebar .nav-link');
  ok(!(await nav(g)).includes('nav-proxy'), 'guest: no Proxy item in the sidebar');
  ok(!(await nav(g)).includes('nav-downloads') && !(await nav(g)).includes('nav-files'), 'no Downloads item');
  await g.goto(base + '/#/proxy'); await g.waitForTimeout(500); ok(!/#\/proxy/.test(g.url()), 'guest: #/proxy redirects away');
  // an ordinary signed-up user: still no Proxy, ticket refused
  const u = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); await u.goto(base + '/#/home');
  ok((await post(u, { action: 'signup', username: 'plain_user', password: 'a long normal passphrase', data: {} })) < 300, 'ordinary signup works');
  await u.reload(); await u.waitForSelector('#sidebar .nav-link'); await u.waitForTimeout(500);
  ok(!(await nav(u)).includes('nav-proxy'), 'ordinary user: no Proxy item');
  // owner
  const o = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); await o.goto(base + '/#/home');
  ok((await post(o, { action: 'login', username: 'L0ovyn', password: '676767' })) === 200, 'L0ovyn / 676767 logs in');
  await o.reload(); await o.waitForSelector('#sidebar .nav-link'); await o.waitForFunction(() => document.querySelector('#nav-proxy'), null, { timeout: 8000 });
  ok((await nav(o)).includes('nav-proxy'), 'owner: Proxy item appears');
  await o.goto(base + '/#/proxy'); await o.waitForTimeout(500); ok(/#\/proxy/.test(o.url()), 'owner: can open #/proxy');
  const wrong = await post(o, { action: 'login', username: 'L0ovyn', password: '000000' }); ok(wrong === 401 || wrong === 400 || wrong === 403, 'wrong password for L0ovyn is refused');
  // games: paged, not every card at once
  const gp = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); gp.on('pageerror', (e) => errs.push(e.message));
  const t0 = Date.now(); await gp.goto(base + '/#/games'); await gp.waitForSelector('.game-card', { timeout: 20000 }); const dt = Date.now() - t0;
  const n = await gp.locator('.game-card').count();
  const total = await gp.evaluate(async () => (await (await fetch('/data/games.json')).json()).count);
  console.log('  games in catalogue:', total, '| cards in DOM at first paint:', n, '| ms:', dt);
  ok(total >= 34000, 'catalogue holds all games (incl. PotatoLand): ' + total);
  ok(n > 0 && n < 400, 'Games page renders a page of cards, not the whole catalogue');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
} catch (e) { console.error(e.message); code = 1; } finally { await b.close(); app.server.close(); }
process.exit(code);
