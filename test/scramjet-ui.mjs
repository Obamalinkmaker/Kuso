// Verifies Kuso's browser tab routes through /scramjet/ when switched on (fake bootstrap stand-in; not the real Scramjet).
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = mkdtempSync(join(tmpdir(), 'kuso-sjui-'));
const fake = { routeRequest(req, res) { if (req.url === '/bootstrap-init.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end('//fake'); return true; } return false; }, routeUpgrade() { return false; } };
import net from 'node:net';
const SEP = process.env.SEP === '1'; // separate proxy origin mode
const probe = net.createServer(); await new Promise((r) => probe.listen(0, '127.0.0.1', r)); const port = probe.address().port; await new Promise((r) => probe.close(r));
const base = `http://127.0.0.1:${port}`; const GUEST = process.env.GUEST === '1';
const app = createApp(loadConfig({ DB_PATH: join(dir, 't.sqlite'), SCRAMJET_ENABLED: 'true', OWNER_PASSWORD: '676767', QUIET: '1', ...(GUEST ? { SCRAMJET_REQUIRE_LOGIN: 'true' } : {}), ...(SEP ? { SCRAMJET_ORIGIN: `http://localhost:${port}`, SCRAMJET_MAIN_ORIGIN: base } : {}) }), { scramjet: fake });
await new Promise((r) => app.server.listen(port, '127.0.0.1', r));
const browser = await chromium.launch(); const page = await browser.newPage();
let code = 0; 
try {
  if (GUEST) { // with SCRAMJET_REQUIRE_LOGIN=true, visitors without the owner login never get the proxy
    await page.goto(base + '/#/proxy'); await page.reload(); await page.waitForTimeout(800);
    if (/#\/proxy/.test(page.url()) || await page.locator('#nav-proxy').count()) throw new Error('guest can see the proxy');
    const t = await page.evaluate(async () => (await fetch('/api/scramjet/ticket', { method: 'POST' })).status); if (t === 200) throw new Error('guest got a ticket');
    console.log('guest: proxy hidden, ticket refused (' + t + ')'); await browser.close(); app.server.close(); process.exit(0);
  }
  await page.goto(base + '/#/home'); const st = await page.evaluate(async () => (await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', username: 'L0ovyn', password: '676767' }) })).status); if (st !== 200) throw new Error('owner login failed ' + st);
  await page.goto(base + '/?fresh=1#/proxy'); // a different address forces a full page load now that the owner is signed in (a hash-only change plus reload raced the guest redirect)
  await page.waitForSelector('[aria-label="Scramjet web proxy"] a:has-text("Open web proxy")', { timeout: 12000 }); if (await page.locator('label:has-text("through Scramjet") input').count()) throw new Error('the on/off switch should be gone');
  await page.goto(base + '/#/browse'); await page.reload(); await page.waitForTimeout(500);
  await page.keyboard.press('Control+l').catch(() => {});
  const addr = page.locator('input[type=search], input[type=url], input[aria-label*="ddress" i]').first(); await addr.fill('https://example.com'); await addr.press('Enter');
  await page.waitForSelector('.pageframe iframe', { timeout: 5000 });
  await page.waitForFunction(() => document.querySelector('.pageframe iframe')?.getAttribute('src') !== 'about:blank', null, { timeout: 8000 });
  const src = await page.getAttribute('.pageframe iframe', 'src');
  const want = SEP ? (GUEST ? `http://localhost:${port}/scramjet/?embed=1&goto=https%3A%2F%2Fexample.com` : `http://localhost:${port}/scramjet-session?ticket=`) : '/scramjet/?embed=1&goto=https%3A%2F%2Fexample.com';
  if (!src.startsWith(want)) throw new Error('unexpected iframe src: ' + src);
  if (SEP && !GUEST && !decodeURIComponent(decodeURIComponent(src)).includes('/scramjet/?embed=1&goto=https://example.com')) throw new Error('next missing: ' + src);
  console.log('ok: browser tab iframe ->', src);
} catch (e) { console.error('FAILED', e.message, '| page at', page.url()); code = 1; }
await browser.close(); await app.close(); process.exit(code);
