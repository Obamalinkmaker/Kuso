// Panic key works while a game or custom page has focus, nested Kuso is blocked, and the bottom player stays hidden until you play something.
import { createRequire } from 'node:module'; import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const dir = new URL('../custom/notes/', import.meta.url).pathname; const made = !existsSync(dir); mkdirSync(dir, { recursive: true });
writeFileSync(dir + 'focus.html', '<!doctype html><title>focus</title><button id=b>focus me</button><input id=i>');
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'pn-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch();
const mk = async () => { const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); await p.addInitScript(() => { try { localStorage.setItem('kuso:custom.full.music/player.html', 'false'); } catch {} }); await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort()); return p; };
try {
  // 1. the bottom player is not shown for a song you never played
  let p = await mk(); await p.goto(base + '/#/home'); await p.waitForTimeout(1500);
  ok(await p.locator('#miniplayer').isHidden(), 'no song bar at the bottom before you play anything');
  await p.goto(base + '/#/music'); await p.waitForTimeout(800); ok(await p.locator('#miniplayer').isHidden(), 'and still none on the Music page');
  await p.click('#view >> text=Kuso Originals'); await p.click('button[aria-label^="Play Home"], button[aria-label^="Play Daybreak"]'); await p.waitForTimeout(800);
  await p.goto(base + '/#/settings'); await p.waitForTimeout(800); ok(await p.locator('#miniplayer').isVisible(), 'it appears (on other pages) once a song is played');
  await p.reload(); await p.waitForTimeout(1200); ok(await p.locator('#miniplayer').isVisible(), 'and stays after a reload (that queue was really played)');
  await p.context().close();

  // 2. panic key
  p = await mk(); await p.goto(base + '/#/settings'); await p.waitForTimeout(600);
  await p.evaluate((u) => { localStorage.setItem('kuso:cloak.panicOn', 'true'); localStorage.setItem('kuso:cloak.panicKey', JSON.stringify('x')); localStorage.setItem('kuso:cloak.panicUrl', JSON.stringify(u)); }, base + '/api/health');
  await p.reload(); await p.waitForTimeout(800); await p.locator('body').click({ position: { x: 5, y: 5 } }); await p.keyboard.press('x'); await p.waitForURL(/\/api\/health/, { timeout: 5000 }); ok(true, 'the panic key leaves Kuso from a normal page');
  await p.goto(base + '/#/games/2048'); await p.waitForSelector('button:has-text("Play")'); await p.click('button:has-text("Play")'); await p.frameLocator('iframe.player-frame').locator('body').waitFor({ timeout: 8000 });
  await p.frameLocator('iframe.player-frame').locator('body').click({ position: { x: 5, y: 5 } }); await p.waitForTimeout(300); await p.keyboard.press('x');
  await p.waitForURL(/\/api\/health/, { timeout: 5000 }); ok(true, 'the panic key works while a game has focus');
  await p.goto(base + '/#/games/2048'); await p.waitForTimeout(400); // typing x in a text box must not trigger it
  await p.goto(base + '/#/notes'); await p.waitForSelector('iframe.custom-frame', { timeout: 6000 }).catch(() => {});
  await p.context().close();

  // 3. custom page focus + typing in a custom page's text box does not trigger
  p = await mk(); await p.goto(base + '/#/settings'); await p.evaluate((u) => { localStorage.setItem('kuso:cloak.panicOn', 'true'); localStorage.setItem('kuso:cloak.panicKey', JSON.stringify('x')); localStorage.setItem('kuso:cloak.panicUrl', JSON.stringify(u)); }, base + '/api/health'); await p.goto(base + '/#/notes'); await p.reload();
  await p.waitForSelector('iframe[title="focus.html"]', { timeout: 8000 }); const fl = p.frameLocator('iframe[title="focus.html"]');
  await fl.locator('#i').click(); await p.keyboard.press('x'); await p.waitForTimeout(700); ok(!/api\/health/.test(p.url()), 'typing the key in a text box does not trigger it');
  await fl.locator('#b').click(); await p.keyboard.press('x'); await p.waitForURL(/\/api\/health/, { timeout: 5000 }); ok(true, 'the panic key works while a custom page has focus');
  await p.context().close();

  // 4. Kuso inside Kuso is blocked
  p = await mk(); await p.goto(base + '/#/home'); await p.waitForTimeout(800);
  await p.evaluate(() => { const f = document.createElement('iframe'); f.id = 'nest'; f.src = '/'; f.style.cssText = 'position:fixed;left:0;top:0;width:500px;height:300px;z-index:9999'; document.body.append(f); });
  await p.waitForFunction(() => document.getElementById('nest')?.contentDocument?.body?.textContent?.includes('inside itself'), null, { timeout: 8000 }).catch(() => {});
  const inner = p.frames().find((f) => f !== p.mainFrame() && f.url() === base + '/'); ok(!!inner, 'the nested copy did load the Kuso address');
  ok(!!inner && (await inner.locator('h1').textContent()) === 'Kuso can’t open inside itself' && (await inner.locator('#view').count()) === 0, 'but it shows a message instead of a second Kuso');
  await p.context().close();
} catch (e) { console.log('  FAIL threw: ' + e.message.split('\n')[0]); fails++; }
finally { rmSync(dir + 'focus.html', { force: true }); if (made) rmSync(dir, { recursive: true, force: true }); await b.close(); await app.close(); }
console.log(fails ? fails + ' FAILED' : 'panic-ui: all passed'); process.exit(fails ? 1 : 0);
