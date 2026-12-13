// Movies page: it opens, and its frame cannot redirect Kuso itself (no top navigation in the sandbox).
import { createRequire } from 'node:module'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'm-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
await p.goto(base + '/#/movies'); await p.waitForSelector('iframe.movies-live-frame');
const sb = await p.getAttribute('iframe.movies-live-frame', 'sandbox');
ok(!!sb && sb.includes('allow-scripts') && !sb.includes('allow-top-navigation'), 'the frame is sandboxed and cannot navigate the Kuso tab: ' + sb);
ok(await p.locator('.movies-live-nav-item').count() === 0, 'no dead tabs in the header');
await p.goto(base + '/#/home'); await p.waitForTimeout(300); ok(await p.locator('iframe.movies-live-frame').count() === 0, 'leaving the page removes the frame');
await b.close(); await app.close(); console.log(fails ? fails + ' FAILED' : 'movies-ui: all passed'); process.exit(fails ? 1 : 0);
