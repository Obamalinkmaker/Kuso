// Apps / quick links open inside the built-in browser tab, not a new window.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'kuso-ia-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); let code = 0;
try {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await ctx.addInitScript(() => { try { if (!localStorage.getItem('kuso:home.widgets')) localStorage.setItem('kuso:home.widgets', JSON.stringify({ hidden: ['search', 'picks'] })); } catch {} });
  let popups = 0; ctx.on('page', () => { popups++; });
  await p.goto(base + '/#/home'); await p.waitForSelector('#sidebar');
  const tile = p.locator('a.app-tile, .app-tile').first(); await tile.waitFor();
  const tabsBefore = await p.evaluate(() => window.__kuso.browser.tabs.length);
  await tile.click(); await p.waitForTimeout(600);
  ok(/#\/browse/.test(p.url()), 'clicking a Quick App goes to the built-in browser: ' + p.url());
  const tabsAfter = await p.evaluate(() => window.__kuso.browser.tabs.length);
  const urls = await p.evaluate(() => window.__kuso.browser.tabs.map((t) => window.__kuso.browser.urlOf(t)));
  ok(tabsAfter >= tabsBefore && urls.some((u) => /^https?:\/\//.test(u || '')), 'the app URL is loaded in a built-in browser tab: ' + urls.join(', '));
  ok(popups === 0, 'no new window/tab was opened by the page');
  await p.goto(base + '/#/home'); await p.waitForSelector('.app-tile, a.app-tile'); const n0 = await p.evaluate(() => window.__kuso.browser.tabs.length);
  await p.locator('.app-tile').first().click({ modifiers: ['Control'] }); await p.waitForTimeout(500);
  ok(/#\/home/.test(p.url()), 'Ctrl-click keeps the normal new-tab behaviour (stays on Home)');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
} catch (e) { console.error(e.message); code = 1; } finally { await b.close(); app.server.close(); }
process.exit(code);
