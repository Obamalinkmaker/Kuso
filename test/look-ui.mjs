// The calmer default look: new default theme, no wallpaper by default, old untouched default migrates, flat covers, no glow.
import { createRequire } from 'node:module'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'kuso-lk-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); let code = 0;
const state = (p) => p.evaluate(() => ({ theme: window.__kuso.appearance.theme, wall: window.__kuso.appearance.wallpaper, img: getComputedStyle(document.getElementById('wall')).backgroundImage }));
try {
  const c1 = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await c1.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(base + '/#/home'); await p.waitForSelector('#sidebar');
  let s = await state(p); ok(s.theme === 'kuso-red' && s.wall.type === 'none' && s.img === 'none', 'a new visitor gets the Kuso Ink theme and no wallpaper');
  const btn = await p.evaluate(() => { const e = document.querySelector('.btn.primary') || document.querySelector('#sidebar'); return getComputedStyle(e).boxShadow; });
  ok(btn === 'none', 'primary buttons have no glow: ' + btn);
  await p.goto(base + '/#/games'); await p.waitForSelector('.game-card img');
  const shape = await p.evaluate(() => { const i = document.querySelector('.game-card img'); const r = i.getBoundingClientRect(); return r.width / r.height; });
  ok(Math.abs(shape - 1.6) < 0.05, 'game covers keep their 16:10 shape: ' + shape.toFixed(2));
  // someone on the untouched old look moves to the new default; someone who chose their own keeps it
  const c2 = await b.newContext(); const p2 = await c2.newPage(); await p2.goto(base + '/');
  await p2.evaluate(() => localStorage.setItem('kuso:appearance', JSON.stringify({ theme: 'kuso-night', wallpaper: { type: 'builtin', id: 'purple-mountains' }, accent: '' })));
  await p2.reload(); await p2.waitForSelector('#sidebar'); s = await state(p2); ok(s.theme === 'kuso-red' && s.wall.type === 'none', 'the untouched old default is moved to the new look');
  await p2.evaluate(() => localStorage.setItem('kuso:appearance', JSON.stringify({ theme: 'kuso-night', wallpaper: { type: 'builtin', id: 'purple-mountains' }, accent: '#ff0000' })));
  await p2.reload(); await p2.waitForSelector('#sidebar'); s = await state(p2); ok(s.theme === 'kuso-night' && s.wall.id === 'purple-mountains', 'a chosen accent keeps the old look');
  await p2.evaluate(() => localStorage.setItem('kuso:appearance', JSON.stringify({ theme: 'ocean', wallpaper: { type: 'builtin', id: 'purple-mountains' } })));
  await p2.reload(); await p2.waitForSelector('#sidebar'); s = await state(p2); ok(s.theme === 'ocean', 'a chosen theme is kept');
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
} catch (e) { console.error(e.message); code = 1; } finally { await b.close(); app.server.close(); }
process.exit(code);
