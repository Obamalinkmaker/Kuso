// Browser checks: the duotone icons, and that the removed command palette is gone.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'pal-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); let code = 0; const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
try {
  const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(base + '/'); await page.waitForSelector('#sidebar .nav-link');
  ok(await page.locator('#sidebar svg.duo').count() > 3, 'duotone icons render in the navigation');
  await page.keyboard.press('Control+Shift+P'); await page.waitForTimeout(300); ok(!(await page.locator('.pal, .pal-input').count()), 'Ctrl+Shift+P no longer opens a command palette');
  await page.goto(base + '/#/home'); await page.waitForTimeout(500);
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
} catch (e) { console.error(e.message); code = 1; } finally { await b.close(); app.server.close(); process.exit(code); }
