// Browser page: the page area fills the window, and the New tab button and Alt+T add tabs, at several window sizes.
import { createRequire } from 'node:module'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'm-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const b = await chromium.launch();
for (const [w, h] of [[1366, 768], [1024, 600], [800, 500], [390, 780]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage(); await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await p.goto(base + '/#/browse'); await p.waitForSelector('.stage');
  const m = await p.evaluate(() => { const r = (s) => document.querySelector(s)?.getBoundingClientRect().height; return { stage: r('.stage'), view: r('#view'), tabs: r('.tabstrip'), nav: r('.navbar'), top: r('#topbar') }; });
  const n0 = await p.locator('.tabstrip [role=tab]').count(); await p.click('button[aria-label="New tab"]'); const n1 = await p.locator('.tabstrip [role=tab]').count();
  if (h >= 600) ok(m.stage / h >= 0.55, `${w}x${h}: the page area is ${Math.round(100 * m.stage / h)}% of the window`); else ok(m.stage > 150, `${w}x${h}: page area ${Math.round(m.stage)}px`);
  ok(n1 === n0 + 1, `${w}x${h}: the New tab button adds a tab`);
  await p.keyboard.press('Alt+t'); ok(await p.locator('.tabstrip [role=tab]').count() === n1 + 1, `${w}x${h}: Alt+T adds a tab`);
}
await b.close(); await app.close(); console.log(fails ? fails + ' FAILED' : 'browser-fill-ui: all passed'); process.exit(fails ? 1 : 0);
