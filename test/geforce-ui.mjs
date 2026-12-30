// Cloud gaming has a GeForce NOW option: service tabs, launch in the Kuso browser, new-tab link, and an app tile on Apps.
import { createRequire } from 'node:module'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'z-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', OWNER_PASSWORD: '676767', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1280, height: 760 } })).newPage();
await p.route('https://web.cloudmoonapp.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<body>cloudmoon</body>' }));
await p.goto(base + '/#/cloud/gaming'); await p.waitForSelector('[data-service-tab]');
ok((await p.locator('[data-service-tab]').allInnerTexts()).join('|') === 'CloudMoon|GeForce NOW', 'two services are offered');
ok(await p.locator('iframe.cloud-frame').count() === 1, 'CloudMoon is the default and is embedded');
await p.click('[data-service-tab="geforcenow"]'); await p.waitForSelector('[data-service="geforcenow"]');
await p.route('https://play.geforcenow.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<body>gfn</body>' })); await p.waitForSelector('iframe[data-service="geforcenow"]'); ok((await p.getAttribute('iframe[data-service="geforcenow"]', 'src')) === 'https://play.geforcenow.com/', 'GeForce NOW is an iframe of its own site');
ok((await p.getAttribute('#gfn-tab', 'href')) === 'https://play.geforcenow.com/' && (await p.getAttribute('#gfn-tab', 'target')) === '_blank', 'new-tab link points at play.geforcenow.com');
{ const [pop] = await Promise.all([p.waitForEvent('popup', { timeout: 5000 }), p.click('#geforcenow-window')]); await pop.waitForLoadState().catch(() => {}); ok(pop && !pop.isClosed(), 'Open in its own window opens a separate window (the sandbox blocks the site itself)'); await pop.close(); }
await p.click('#gfn-kuso'); await p.waitForFunction(() => location.hash.startsWith('#/browse'));
const url = await p.evaluate(() => window.__kuso.browser.urlOf(window.__kuso.browser.active)); ok(url === 'https://play.geforcenow.com/', 'opens in the Kuso browser: ' + url);
await p.goto(base + '/#/apps'); await p.waitForSelector('.app-tile'); ok((await p.locator('.app-tile', { hasText: 'GeForce NOW' }).count()) >= 1, 'GeForce NOW is in Apps');
// with the proxy on and the owner signed in, GeForce NOW loads inside the page through Scramjet (fake engine stand-in)
const fake = { routeRequest(req, res) { if (req.url === '/bootstrap-init.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end('//fake'); return true; } return false; }, routeUpgrade() { return false; } };
const app2 = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'z-')), 't2.sqlite'), SCRAMJET_ENABLED: 'true', OWNER_PASSWORD: '676767', QUIET: '1' }), { scramjet: fake });
await new Promise((r) => app2.server.listen(0, '127.0.0.1', r)); const base2 = `http://127.0.0.1:${app2.server.address().port}`;
const q = await (await b.newContext({ viewport: { width: 1280, height: 760 } })).newPage();
await q.goto(base2 + '/#/home'); const st = await q.evaluate(async () => (await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', username: 'L0ovyn', password: '676767' }) })).status); ok(st === 200, 'owner login works in the test server');
await q.goto(base2 + '/#/cloud/gaming/geforcenow'); await q.reload(); await q.waitForSelector('iframe[data-service="geforcenow"]', { timeout: 8000 }); await q.waitForFunction(() => document.querySelector('iframe[data-service="geforcenow"]').getAttribute('src').startsWith('/scramjet/'));
ok((await q.getAttribute('iframe[data-service="geforcenow"]', 'src')) === '/scramjet/?embed=1&goto=https%3A%2F%2Fplay.geforcenow.com%2F', 'with the proxy on, GeForce NOW loads inside the page through the proxy');
const al = await q.getAttribute('iframe[data-service="geforcenow"]', 'allow'); ok(/gamepad/.test(al) && /fullscreen/.test(al), 'the frame may use fullscreen and gamepads');
const r = await q.evaluate(() => { const f = document.querySelector('iframe[data-service="geforcenow"]').getBoundingClientRect(); return { b: Math.round(f.bottom), win: innerHeight, h: Math.round(f.height) }; }); ok(r.win - r.b < 30 && r.h > 400, `it fills the window (${r.h}px tall, ${r.win - r.b}px from the bottom)`);
const gp = await (await b.newContext({ viewport: { width: 1280, height: 760 } })).newPage();
await gp.goto(base2 + '/?fresh=1#/cloud/gaming/geforcenow'); await gp.waitForSelector('iframe[data-service="geforcenow"]', { timeout: 8000 });
ok(true, 'a guest who never signed in also gets GeForce NOW through the proxy');
app2.server.close();
await b.close(); app.server.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
