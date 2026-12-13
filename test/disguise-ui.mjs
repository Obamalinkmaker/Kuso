// Browser: a text page dropped in custom/browse covers each site that opens, then the real page shows. The folder is created for the test and removed after.
import { createRequire } from 'node:module'; import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = new URL('../custom/browse/', import.meta.url).pathname; const had = existsSync(dir);
mkdirSync(dir, { recursive: true }); writeFileSync(dir + '_t.html', 'x'); writeFileSync(dir + 'zz-test-cover.html', '<!doctype html><title>Notes</title><h1>Cell respiration</h1>');
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'm-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
try {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await p.goto(base + '/#/browse'); await p.waitForSelector('.omnibar input');
  ok(await p.locator('[data-act=disguise]').count() === 0, 'no eye button or menu to turn it off');
  await p.fill('.omnibar input', base + '/img/games/custom.svg'); await p.keyboard.press('Enter');
  await p.waitForSelector('.pageframe .page-cover', { timeout: 5000 }); ok(true, 'a site that opens is covered by your page');
  ok((await p.frameLocator('.page-cover iframe').locator('h1').textContent()).includes('Cell respiration'), 'it is your page');
  ok(await p.locator('.pageframe:not([hidden]) > iframe:not(.decoy-frame)').count() === 1, 'the real page loads underneath');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); ok(await p.locator('.page-cover').count() === 1, 'Esc does not skip it');
  await p.evaluate(() => document.querySelector('.page-cover').click()); ok(await p.locator('.page-cover').count() === 1, 'clicking does not skip it');
  await p.waitForTimeout(4800); ok(await p.locator('.page-cover').count() === 0, 'after a few seconds the real page shows');
  await p.keyboard.press('Alt+t'); await p.fill('.omnibar input', base + '/img/games/custom.svg'); await p.keyboard.press('Enter');
  await p.waitForSelector('.page-cover', { timeout: 5000 }); ok(true, 'the next page is covered too');
  await b.close();
} finally { rmSync(dir + '_t.html', { force: true }); rmSync(dir + 'zz-test-cover.html', { force: true }); if (!had) rmSync(dir, { recursive: true, force: true }); await app.close(); }
console.log(fails ? fails + ' FAILED' : 'disguise-ui: all passed'); process.exit(fails ? 1 : 0);
