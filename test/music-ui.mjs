// The Audius music player in a real browser: bundled tracks play, Audius search and streaming work through the server,
// gated tracks are refused, the mini player follows you around, and an account keeps favourites and playlists.
// Audius itself is replaced by test/mock-audius.js, so this checks Kuso's player and server, not audius.co.
import { createRequire } from 'node:module'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig, ROOT } from '../server/config.js'; import { createApp } from '../server/app.js'; import { startMockAudius } from './mock-audius.js';
const { chromium } = createRequire(import.meta.url)('playwright');
let failed = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) failed++; };
const mock = await startMockAudius(join(ROOT, 'audio'));
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'm-')), 't.sqlite'), AUDIUS_API_BASE: mock.base, AUDIUS_ALLOW_PRIVATE: 'true', AUDIUS_API_KEY: 'k', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); const p = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage(); await p.addInitScript(() => { try { localStorage.setItem('kuso:custom.full.music/player.html', 'false'); } catch {} }); // keep the shipped full-screen custom player from opening over the page under test
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
await p.addInitScript(() => { window.__audios = []; const A = window.Audio; window.Audio = function (...a) { const el = new A(...a); window.__audios.push(el); return el; }; window.Audio.prototype = A.prototype; });
const time = () => p.evaluate(() => window.__audios[0]?.currentTime || 0);
try {
  await p.goto(base + '/#/music'); await p.waitForSelector('.track-row, .card');
  ok(/Trending on Kuso|Trending on Audius/.test(await p.innerText('#view')), 'Discover shows Audius trending');
  ok(!/SoundCloud|Movies/.test(await p.innerText('body')), 'no SoundCloud or Movies anywhere in the page');
  await p.click('button[aria-label^="Play Daybreak"]'); await p.waitForFunction(() => (window.__audios[0]?.currentTime || 0) > 0.3, null, { timeout: 15000 });
  ok(/\/api\/music\/stream\/TRK1/.test(await p.evaluate(() => window.__audios[0].src)), 'an Audius track plays through the server stream');
  await p.fill('input[aria-label="Search music"]', 'premium'); await p.keyboard.press('Enter'); await p.waitForSelector('.track-row.unavailable');
  ok((await p.getAttribute('.track-row.unavailable button[aria-label^="Play"]', 'disabled')) !== null, 'a gated track cannot be played and says why');
  await p.fill('input[aria-label="Search music"]', 'fate'); await p.keyboard.press('Enter'); await p.waitForSelector('button[aria-label^="Play Fate"]');
  await p.click('button[aria-label^="Add Fate (stand-in) to favorites"]'); await p.waitForSelector('button[aria-label^="Remove Fate"]'); ok(true, 'liking works for a guest');
  await p.click('#view >> text=Kuso Originals'); await p.waitForSelector('button[aria-label^="Play Home"], button[aria-label^="Play Daybreak"]');
  ok((await p.locator('.track-row').count()) >= 16, 'the bundled Kuso Originals list has every track');
  await p.evaluate(() => { location.hash = '#/games'; }); await p.waitForSelector('#miniplayer:not([hidden])'); ok(true, 'the mini player follows you to other pages');
  const t0 = await time(); await p.waitForTimeout(1200); ok((await time()) > t0, 'playback continues while browsing');
  await p.click('#miniplayer button[aria-label="Pause"]'); const t1 = await time(); await p.waitForTimeout(700); ok(Math.abs((await time()) - t1) < 0.2, 'pause from the mini player works');
  await p.evaluate(() => { location.hash = '#/home'; }); await p.waitForTimeout(600);
  await p.evaluate(() => { const w = JSON.parse(localStorage.getItem('kuso.widgets') || 'null'); void w; });
  // signed in: favourites and playlists live on the server
  await p.evaluate(async () => { await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signup', username: 'mus1c', password: 'correct horse battery' }) }); });
  await p.goto(base + '/#/music'); await p.reload(); await p.waitForSelector('#view .card');
  await p.fill('input[aria-label="Search music"]', 'daybreak'); await p.keyboard.press('Enter'); await p.waitForSelector('button[aria-label^="Add Daybreak (stand-in) to favorites"]');
  await p.click('button[aria-label^="Add Daybreak (stand-in) to favorites"]'); await p.waitForSelector('button[aria-label^="Remove Daybreak"]');
  const favs = await p.evaluate(async () => (await (await fetch('/api/music/favorites')).json()).tracks.map((t) => t.id)); ok(favs.includes('au:TRK1'), 'the favourite is saved on the account (server)');
  await p.reload(); await p.fill('input[aria-label="Search music"]', 'daybreak'); await p.keyboard.press('Enter'); await p.waitForSelector('button[aria-label^="Remove Daybreak"]'); ok(true, 'it is still liked after a reload');
  await p.setViewportSize({ width: 390, height: 800 }); await p.goto(base + '/#/music'); await p.waitForTimeout(800);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll on a phone');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | ').slice(0, 300));
} catch (e) { failed++; console.log('  FAIL ' + e.message.split('\n')[0]); }
await b.close(); await app.close(); await mock.close(); console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
