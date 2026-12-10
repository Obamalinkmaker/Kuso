// The browser's new-tab page has Google / Brave / DuckDuckGo / Bing buttons that open the engine in the tab.
import { createRequire } from 'node:module'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'kuso-eng-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); let code = 0;
try {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<body>engine</body>' }));
  await p.goto(base + '/#/browse'); await p.waitForSelector('.newtab .engine-tile');
  const names = await p.$$eval('.engine-tile', (e) => e.map((x) => x.dataset.engine)); ok(['google', 'brave', 'duckduckgo', 'bing'].every((n) => names.includes(n)), 'new tab shows ' + names.join(', '));
  await p.click('.engine-tile[data-engine=brave]'); await p.waitForFunction(() => [...document.querySelectorAll('input')].some((i) => /search\.brave\.com/.test(i.value)));
  ok(true, 'Brave opens in the tab');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
} catch (e) { console.log(String(e.message || e)); code = 1; }
await b.close(); await app.close(); process.exit(code);
