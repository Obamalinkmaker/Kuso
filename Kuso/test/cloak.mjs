// Headless-browser check of tab cloaking: label survives navigation, panic key fires, about:blank launcher opens a frame.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'kuso-cl-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${app.server.address().port}`;
const browser = await chromium.launch(); const ctx = await browser.newContext(); const page = await ctx.newPage();
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
let code = 0;
try {
  await page.goto(base + '/#/settings'); await page.waitForSelector('select[aria-label="Tab label"]');
  await page.selectOption('select[aria-label="Tab label"]', 'notes');
  await page.waitForFunction(() => document.title === 'Notes');
  ok(true, 'preset sets the tab title');
  ok((await page.getAttribute('link[rel=icon]', 'href')).startsWith('data:image/svg+xml'), 'preset sets the icon');
  await page.evaluate(() => { location.hash = '#/proxy'; }); await page.waitForTimeout(600);
  ok((await page.title()) === 'Notes', 'title stays cloaked after navigating');
  await page.reload(); await page.waitForFunction(() => document.title === 'Notes', null, { timeout: 8000 }); ok(true, 'cloak persists after reload');
  await page.evaluate(() => { location.hash = '#/settings'; }); await page.waitForSelector('select[aria-label="Tab label"]');
  await page.selectOption('select[aria-label="Tab label"]', 'custom');
  await page.fill('input[aria-label="Custom tab title"]', 'Quiz 3'); await page.waitForFunction(() => document.title === 'Quiz 3');
  ok(true, 'custom title applies');
  await page.selectOption('select[aria-label="Tab label"]', 'off'); await page.waitForFunction(() => document.title.includes('Kuso'));
  ok(true, 'turning it off restores the Kuso title');
  // panic key
  await page.check('label:has-text("Press a key to jump") input');
  await page.route('https://www.wikipedia.org/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>PANIC OK</title>' }));
  await page.locator('body').click({ position: { x: 5, y: 5 } }); await page.keyboard.press('`');
  await page.waitForURL('https://www.wikipedia.org/**', { timeout: 5000 });
  ok(true, 'panic key navigates away');
  // about:blank launcher
  await page.goBack().catch(() => {}); await page.goto(base + '/#/settings'); await page.reload(); await page.waitForSelector('button:has-text("Open in about:blank")');
  const [pop] = await Promise.all([ctx.waitForEvent('page'), page.click('button:has-text("Open in about:blank")')]);
  await pop.waitForSelector('iframe'); ok(pop.url() === 'about:blank', 'launcher opens an about:blank tab containing a frame');
  const fr = pop.frames().find((f) => f.url().startsWith(base)); ok(!!fr || (await pop.getAttribute('iframe', 'src')).startsWith(base), 'the frame loads Kuso');
} catch (e) { console.error(e.message); code = 1; }
await browser.close(); await app.close(); process.exit(code);
