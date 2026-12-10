// Game history + play time, similar games, continue playing, owner password change, tab grouping shortcut.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'kuso-m2-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); let code = 0;
try {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.context().addInitScript(() => { try { if (!localStorage.getItem('kuso:home.widgets')) localStorage.setItem('kuso:home.widgets', JSON.stringify({ hidden: ['search', 'picks'] })); } catch {} });
  await p.goto(base + '/#/history'); await p.waitForSelector('#sidebar'); await p.waitForSelector('.empty');
  ok(/Nothing here yet/.test(await p.innerText('.empty')), 'history is empty before playing');
  // play a built-in game for a few seconds
  await p.goto(base + '/#/games/2048'); await p.click('button.btn.primary:has-text("Play")'); await p.waitForSelector('iframe.player-frame');
  ok((await p.locator('#similar-games a.mini-game').count()) > 0, 'similar games are listed under a game (' + (await p.locator('#similar-games a.mini-game').count()) + ')');
  const sim = await p.locator('#similar-games a.mini-game').first().getAttribute('href'); ok(!sim.endsWith('/2048'), 'similar games never include the game itself');
  await p.waitForTimeout(12500); // > 10 s: one flush while still open
  const t1 = await p.evaluate(() => JSON.parse(localStorage.getItem('kuso:games.time') || '{}')['2048'] || 0); ok(t1 >= 9, 'play time saved while the game is open: ' + t1 + 's');
  await p.goto(base + '/#/history'); await p.waitForSelector('#history-summary');
  ok(/1 game played, 1 play,/.test(await p.innerText('#history-summary')), 'history summary: ' + (await p.innerText('#history-summary')));
  ok((await p.locator('tr[data-game="2048"]').count()) === 1, 'the game appears in the history table');
  // time does not count while the game is closed
  await p.goto(base + '/#/games/2048'); await p.waitForTimeout(11500);
  const t2 = await p.evaluate(() => JSON.parse(localStorage.getItem('kuso:games.time') || '{}')['2048'] || 0); ok(t2 - t1 <= 3, 'no time counted while the game is not open: +' + (t2 - t1) + 's');
  // home: continue playing
  await p.goto(base + '/#/home'); await p.waitForSelector('#resume-game'); ok(/Resume/.test(await p.innerText('#resume-game')), 'Home has a Resume button: ' + (await p.innerText('#resume-game')).trim());
  await p.goto(base + '/#/history'); await p.waitForSelector('#history-clear'); await p.click('#history-clear'); await p.click('dialog button:has-text("Clear")'); await p.waitForSelector('.empty');
  ok(true, 'clear history works');
  // tab grouping shortcut
  await p.goto(base + '/#/browse'); await p.waitForSelector('.tabstrip');
  await p.evaluate(() => { const b = window.__kuso.browser; b.openTab?.('https://a.example.org/1'); b.openTab?.('https://a.example.org/2'); b.openTab?.('https://other.example.net/'); });
  const n = await p.evaluate(() => window.__kuso.browser.tabs.length); ok(n >= 3, 'tabs opened: ' + n);
  await p.locator('.tabitem', { hasText: 'a.example.org' }).first().click({ button: 'right' });
  await p.click('text=/Group all 2 tabs from a.example.org/'); await p.waitForTimeout(300);
  const g = await p.evaluate(() => { const b = window.__kuso.browser; return { groups: b.groups.map((x) => ({ name: x.name, color: x.color })), grouped: b.tabs.filter((t) => t.group).length }; });
  ok(g.groups.length === 1 && g.groups[0].name === 'a.example.org' && g.grouped === 2 && !!g.groups[0].color, 'both tabs from the site are in one coloured group: ' + JSON.stringify(g));
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
} catch (e) { console.error(e.message); code = 1; } finally { await b.close(); app.server.close(); }
process.exit(code);
