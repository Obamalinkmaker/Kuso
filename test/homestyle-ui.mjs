// Home styles: pick each from the home page and from Settings; each renders its pieces, tiles navigate, choice survives a reload, mobile has no sideways scroll.
import { createRequire } from 'node:module'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'hs-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const shots = process.env.SHOTS; const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1200, height: 800 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
const pickStyle = async (pg, id) => { if (await pg.locator('select#home-style').count()) await pg.selectOption('#home-style', id); else { await pg.click('.hs-switch-btn'); await pg.click(`.hs-menu [data-style="${id}"]`); } };
await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
await p.goto(base + '/#/home'); await p.waitForSelector('#home-style');
ok(await p.locator('.features, .hero').count() > 0, 'classic is the default');
for (const [id, sel] of [['shelf', '.hs-shelf .sh-tile'], ['switch', '.hs-sw .sw-tile'], ['mosaic', '.hs-ms .ms-tile'], ['desktop', '.hs-dt .dt-taskbar']]) {
  await pickStyle(p, id); await p.waitForSelector(sel, { timeout: 5000 }); ok(true, id + ' renders');
  ok(await p.locator(`.hs-menu [data-style="${id}"][aria-checked=true]`).count() === 1 || false, id + ' is marked in the layout menu');
  if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${id}.png` }); }
}
ok(await p.locator('.hs-menu [data-style=deck]').count() === 0, 'the old deck style is gone'); ok(await p.locator('.hs-menu [data-style=crossbar]').count() === 0, 'the old crossbar style is gone');
await p.goto(base + '/#/home'); await pickStyle(p, 'shelf'); await p.waitForSelector('.hs-shelf');
await p.keyboard.press('ArrowRight'); ok(await p.evaluate(() => document.querySelector('.sh-tile[aria-selected=true]').dataset.cat) === 'browse', 'shelf: right arrow moves tile');
await p.keyboard.press('Enter'); await p.waitForFunction(() => location.hash === '#/browse'); ok(true, 'shelf: Enter opens the chosen tile'); await p.goto(base + '/#/home'); await p.waitForSelector('.hs-shelf'); await p.keyboard.press('ArrowRight'); await p.click('.sh-act.first'); await p.waitForFunction(() => location.hash === '#/browse'); ok(true, 'shelf: first action opens the page');
await p.goto(base + '/#/home'); await pickStyle(p, 'switch'); await p.waitForSelector('.hs-sw'); await p.keyboard.press('ArrowRight'); ok(await p.evaluate(() => document.querySelector('.sw-tile[aria-selected=true]').dataset.cat) === 'browse', 'switch: right arrow moves the frame'); await p.keyboard.press('Enter'); await p.waitForFunction(() => location.hash === '#/browse'); ok(true, 'switch: Enter opens the chosen tile');
await p.goto(base + '/#/home'); await p.waitForSelector('.hs-sw'); await p.click('.sw-round a[href="#/settings"]'); await p.waitForFunction(() => location.hash === '#/settings'); ok(true, 'switch: round Settings button works');
await p.goto(base + '/#/home'); await pickStyle(p, 'mosaic'); await p.waitForSelector('.hs-ms');
ok(await p.locator('.ms-tile').count() === 14, 'xbox home has 14 tiles'); await p.click('body', { position: { x: 5, y: 300 } }); await p.keyboard.press('ArrowRight'); ok(await p.evaluate(() => document.activeElement.dataset.tile) === 'games', 'xbox: an arrow key with nothing focused picks the first tile'); await p.keyboard.press('ArrowRight'); ok(await p.evaluate(() => document.activeElement.dataset.tile) === 'browse', 'xbox: right from the hero goes to the wide tile'); await p.keyboard.press('ArrowDown'); ok(await p.evaluate(() => document.activeElement.dataset.tile) === 'library', 'xbox: down goes to the wide row'); await p.click('.ms-tile[data-tile=chat]'); await p.waitForFunction(() => location.hash === '#/chat'); ok(true, 'mosaic: a tile opens its page');
await p.goto(base + '/#/home'); await pickStyle(p, 'desktop'); await p.waitForSelector('.hs-dt');
await p.click('.dt-start-btn'); ok(await p.locator('.dt-start:not([hidden])').count() === 1, 'desktop: Start opens'); await p.fill('.dt-search input', 'notes'); ok(await p.locator('.dt-pin').count() === 1 && await p.locator('.dt-rec:not([hidden])').count() === 0, 'desktop: Start search filters pages'); await p.fill('.dt-search input', ''); ok(await p.locator('.dt-wall video[data-wall=blossom], .dt-wall img[data-wall=blossom]').count() === 1, 'desktop: the live Blossom Night wallpaper is the default'); for (const w of ['dunes', 'topo', 'night', 'bloom']) { await p.click(`.dt-wp[data-wall=${w}]`); ok(await p.locator(`.dt-wall svg[data-wall=${w}]`).count() === 1, 'desktop: wallpaper ' + w); }
{ const png = await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d'); g.fillStyle = '#336'; g.fillRect(0, 0, 640, 360); g.fillStyle = '#fc6'; g.fillRect(100, 80, 200, 120); return c.toDataURL('image/png').split(',')[1]; });
await p.setInputFiles('.dt-start input[type=file]', { name: 'pic.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
await p.waitForSelector('.dt-wall img.dt-photo', { timeout: 8000 }); ok(true, 'desktop: your own picture becomes the wallpaper'); }
await p.click('.dt-wp[data-wall=dunes]'); await p.reload(); await p.waitForSelector('.dt-wall svg[data-wall=dunes]', { timeout: 5000 }); ok(true, 'desktop: wallpaper choice survives a reload'); await p.click('.dt-start-btn');
await p.keyboard.press('Escape'); ok(await p.locator('.dt-start:not([hidden])').count() === 0, 'desktop: Escape closes Start');
await p.click('.dt-tb[data-tile=music]'); await p.waitForFunction(() => location.hash === '#/music'); ok(true, 'desktop: taskbar icon opens its page');
await p.goto(base + '/#/settings'); await p.click('[data-home-style=shelf]'); await p.goto(base + '/#/home'); await p.waitForSelector('.hs-shelf'); ok(true, 'Settings choice shows on the home page');
await p.reload(); await p.waitForSelector('.hs-shelf'); ok(true, 'the choice survives a reload');
await pickStyle(p, 'classic'); await p.waitForSelector('.features, .hero'); ok(true, 'back to classic');
const m = await (await b.newContext({ viewport: { width: 360, height: 740 } })).newPage(); await m.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
for (const id of ['shelf', 'switch', 'mosaic', 'desktop']) { await m.goto(base + '/#/home'); await m.evaluate((x) => localStorage.setItem('kuso:settings.homeStyle', JSON.stringify(x)), id); await m.reload(); await m.waitForSelector('.hs'); ok(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), id + ' fits a 360px phone with no sideways scroll'); ok(await m.waitForFunction(() => [[5, 5], [180, 30], [340, 60]].every(([x, y]) => document.elementFromPoint(x, y)?.closest('.hs-full')), null, { timeout: 4000 }).then(() => true, () => false), id + ': covers the top bar on a phone'); ok(await m.locator('.hs a[href="#/browse"], .hs a[href="#/settings"]').evaluateAll((a) => a.filter((e) => e.offsetParent).length >= 2), id + ': Browser and Settings are visible on a phone'); if (shots) { await m.waitForTimeout(600); await m.screenshot({ path: `${shots}/${id}-mobile.png` }); } }
ok(errs.length === 0, 'no page errors ' + errs.join('|'));
await b.close(); await app.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
