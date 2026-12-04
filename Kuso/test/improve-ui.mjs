// Browser checks: quick-search shortcuts end to end.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'imp-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); let code = 0; const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
try {
  const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await page.route('https://www.youtube.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>yt</title>' }));
  await page.goto(base + '/#/settings'); await page.waitForSelector('input[aria-label="Shortcut keyword"]');
  await page.fill('input[aria-label="Shortcut keyword"]', 'zz'); await page.fill('input[aria-label="Shortcut address"]', 'https://example.com/find?q=%s'); await page.click('button:has-text("Add keyword")');
  await page.waitForSelector('button[aria-label="Remove shortcut zz"]'); ok(true, 'custom shortcut can be added in Settings');
  await page.fill('input[aria-label="Shortcut keyword"]', 'bad key!'); await page.fill('input[aria-label="Shortcut address"]', 'https://example.com/'); await page.click('button:has-text("Add keyword")');
  await page.waitForSelector('text=1–12 letters or numbers'); ok(true, 'bad keyword is refused with a message');
  await page.fill('input[aria-label="Shortcut keyword"]', 'ok'); await page.fill('input[aria-label="Shortcut address"]', 'https://example.com/nosearchword'); await page.click('button:has-text("Add keyword")');
  await page.waitForSelector('text=must contain %s'); ok(true, 'template without %s is refused');
  const bar = page.locator('input[aria-label="Search or enter a web address"]').first(); await bar.waitFor({ state: "visible", timeout: 10000 }); await page.waitForTimeout(300); await bar.fill('zz hello world'); await bar.press('Enter');
  await page.waitForFunction(() => location.hash.startsWith('#/browse'), null, { timeout: 8000 });
  const url = await page.evaluate(() => window.__kuso.browser.urlOf(window.__kuso.browser.active)); ok(url === 'https://example.com/find?q=hello%20world', 'custom shortcut opens the right search: ' + url);
  await page.evaluate(() => { location.hash = '#/'; }); await page.waitForTimeout(600); await bar.fill('yt lofi'); await bar.press('Enter'); await page.waitForTimeout(800);
  ok((await page.evaluate(() => window.__kuso.browser.urlOf(window.__kuso.browser.active))).startsWith('https://www.youtube.com/results?search_query=lofi'), 'built-in "yt" shortcut works from the top bar');
} catch (e) { console.error(e.message); code = 1; }
await b.close(); await app.close(); process.exit(code);
