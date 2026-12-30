// Browser checks: Settings has no Scramjet on/off switch, and the Keyboard shortcuts section lists the real shortcuts.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const fake = { routeRequest() { return false; }, routeUpgrade() { return false; } };
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'set-')), 't.sqlite'), SCRAMJET_ENABLED: 'true', OWNER_PASSWORD: '676767', QUIET: '1' }), { scramjet: fake });
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); let code = 0; const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
try {
  const page = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(base + '/#/home'); await page.evaluate(async () => (await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', username: 'L0ovyn', password: '676767' }) })).status);
  await page.goto(base + '/#/settings'); await page.reload(); await page.waitForSelector('.settings-nav button:has-text("Proxy & cloaking")'); await page.click('.settings-nav button:has-text("Proxy & cloaking")'); await page.waitForSelector('#settings-proxy-cloaking');
  ok((await (await b.newContext()).newPage().then(async (g) => { await g.goto(base + '/#/settings'); await g.waitForSelector('.settings-nav'); await g.waitForSelector('#settings-proxy-cloaking', { timeout: 5000 }).catch(() => {}); return g.locator('#settings-proxy-cloaking').count(); })) === 1, 'guests also see the Proxy card (the proxy is open to everyone)');
  await page.waitForSelector('#settings-proxy-cloaking >> text=The web proxy is on');
  ok((await page.locator('#settings-proxy-cloaking input[type=checkbox]').evaluateAll((els) => els.filter((e) => /scramjet|web proxy/i.test(e.closest('label')?.textContent || '')).length)) === 0, 'no Scramjet on/off switch in Proxy & cloaking');
  ok(await page.locator('.settings-nav button:has-text("Keyboard shortcuts")').count() === 1, 'Keyboard shortcuts is in the settings menu');
  const sec = page.locator('#settings-keyboard-shortcuts'); await sec.scrollIntoViewIfNeeded();
  const text = await sec.innerText();
  for (const want of ['Alt+T', 'Alt+Shift+N', 'Alt+P', 'Reopen the last closed tab', 'Open a random game']) ok(text.includes(want), 'lists: ' + want);
  ok(/Previous or next track/.test(text) && !/Command palette/.test(text), 'the music shortcuts are listed and the command palette is not');
  ok(await sec.locator('.kb-group').count() >= 5, 'five shortcut groups');
  const vis = () => page.locator('.settings-section:visible').count();
  const all = await vis();
  await page.fill('.settings-search', 'wallpaper'); await page.waitForTimeout(100);
  const some = await vis(); ok(some >= 1 && some < all, `search narrows sections (${all} -> ${some})`);
  ok(await page.locator('#settings-wallpaper').isVisible(), 'search keeps the matching section');
  await page.fill('.settings-search', 'zzqqxx'); await page.waitForTimeout(100);
  ok((await vis()) === 0 && await page.locator('text=No settings match').isVisible(), 'no-match message shows');
  await page.fill('.settings-search', ''); await page.waitForTimeout(100); ok((await vis()) === all, 'clearing the search restores everything');
  await page.evaluate(() => { localStorage.setItem('kuso:cloak.panicOn', 'true'); });
  await page.screenshot({ path: '/tmp/kuso-keys.png', clip: { x: 0, y: 0, width: 1280, height: 900 } });
  await sec.screenshot({ path: '/tmp/kuso-keys-section.png' });
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
} catch (e) { console.error(e.message); code = 1; } finally { await b.close(); app.server.close(); process.exit(code); }
