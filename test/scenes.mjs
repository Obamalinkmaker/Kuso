// Themes and the optional particle layer in a real browser: plain by default, particles drawn when chosen, off switch, reduced motion.
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
import { THEMES, FAMILIES, getTheme, contrast, readableOn } from '../src/lib/themes.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
// palette contrast for every theme (text on bg and surface, button label on accent)
for (const t of THEMES) { ok(contrast(t.text, t.bg) >= 4.5 && contrast(t.text, t.surface) >= 4.5 && contrast(readableOn(t.accent), t.accent) >= 4.5, `contrast ok: ${t.id}`); }
const shots = '/tmp/kuso-scenes'; mkdirSync(shots, { recursive: true });
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'kuso-sc-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const browser = await chromium.launch(); let code = 0;
const painted = (page) => page.evaluate(() => { const c = document.getElementById('fx'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 20) n++; return n; });
ok(!FAMILIES.includes('seasonal') && THEMES.every((t) => !t.scene), 'no seasonal or scene themes remain');
ok(['christmas', 'halloween', 'winter-snow', 'spring-bloom', 'summer-beach', 'autumn-leaves'].every((id) => !THEMES.some((t) => t.id === id) && getTheme(id).id === 'kuso-red'), 'a saved seasonal theme falls back to the default');
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await page.goto(base + '/'); await page.waitForSelector('#sidebar');
  const key = await page.evaluate(() => Object.keys(localStorage).find((k) => k.endsWith('appearance')) || 'kuso:appearance');
  const setA = async (patch) => { await page.evaluate(([k, p]) => { const raw = JSON.parse(localStorage.getItem(k) || 'null') || {}; localStorage.setItem(k, JSON.stringify({ ...raw, ...p })); }, [key, patch]); await page.reload(); await page.waitForSelector('#sidebar'); await page.waitForTimeout(900); };
  await setA({ theme: 'christmas', fx: 'auto' });
  ok(await page.evaluate(() => document.documentElement.dataset.theme === 'kuso-red' && !document.getElementById('scene-bg') && document.documentElement.dataset.scene === ''), 'a saved Christmas theme opens as the default look, with no scenery');
  for (const id of ['ocean', 'matrix', 'sakura']) { await setA({ theme: id, fx: 'auto' }); ok(!(await page.evaluate(() => document.getElementById('fx').hidden)), `${id}: the drifting network is the default background`); await setA({ theme: id, fx: 'off' }); ok(await page.evaluate(() => document.getElementById('fx').hidden), `${id}: turning effects off hides it`); }
  await setA({ theme: 'kuso-night', fx: 'network' });
  ok((await painted(page)) > 100, 'connected dots can be chosen: they are drawn');
  const n1 = await page.evaluate(() => document.getElementById('fx').toDataURL()); await page.waitForTimeout(500); ok(n1 !== await page.evaluate(() => document.getElementById('fx').toDataURL()), 'connected dots animate');
  const before = await painted(page); await page.mouse.move(640, 400); for (let i = 0; i < 12; i++) { await page.mouse.move(600 + i * 8, 380 + i * 5); await page.waitForTimeout(60); } const near = await painted(page);
  ok(near > 0, `pointer interaction runs (${before} -> ${near} painted pixels)`);
  await setA({ theme: 'ocean', fx: 'snow' }); ok((await painted(page)) > 50, 'snow can be added to a normal theme');
  await page.screenshot({ path: `${shots}/ocean-snow.png` });
  await setA({ fx: 'off' }); ok(await page.evaluate(() => document.getElementById('fx').hidden), 'particles off hides the layer');
  // reduced motion: one still frame, no animation
  const rm = await (await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 } })).newPage(); await rm.goto(base + '/');
  await rm.evaluate(([k]) => localStorage.setItem(k, JSON.stringify({ theme: 'ocean', fx: 'snow', motion: 'reduce' })), [key]); await rm.reload(); await rm.waitForTimeout(900);
  const s1 = await rm.evaluate(() => document.getElementById('fx').toDataURL()); await rm.waitForTimeout(600); const s2 = await rm.evaluate(() => document.getElementById('fx').toDataURL());
  ok(s1 === s2 && (await painted(rm)) > 50, 'Always reduce motion (app setting): particles are a still picture, not animated');
  // the device's own reduced-motion flag no longer freezes the particles: they must still move
  await rm.evaluate(([k]) => localStorage.setItem(k, JSON.stringify({ theme: 'ocean', fx: 'snow' })), [key]); await rm.reload(); await rm.waitForTimeout(900);
  const m1 = await rm.evaluate(() => document.getElementById('fx').toDataURL()); await rm.waitForTimeout(600); const m2 = await rm.evaluate(() => document.getElementById('fx').toDataURL());
  ok(m1 !== m2, 'device reduced-motion flag alone: particles still animate (frames differ over time)');
  // settings UI
  const sp = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); await sp.goto(base + '/#/settings');
  await sp.waitForSelector('select[aria-label="Particles"]'); await sp.click('button.theme-swatch:has-text("Ocean")');
  await sp.waitForFunction(() => document.documentElement.dataset.theme === 'ocean'); ok(true, 'settings: picking Ocean previews it live');
  ok(!(await sp.locator('button.theme-swatch', { hasText: /Christmas|Halloween|Winter Snow/ }).count()), 'settings: no seasonal themes are listed');
  await sp.locator('select[aria-label="Particles"]').last().selectOption('snow'); await sp.waitForTimeout(800); ok((await painted(sp)) > 50, 'settings: particle choice applies');
  // games count + favorites switch
  await sp.evaluate(() => { location.hash = '#/games'; }); await sp.waitForSelector('.toolbar .pill', { timeout: 90000 }); ok(/\d+ games?/.test(await sp.locator('.toolbar .pill').first().innerText()), 'games: count shown');
} catch (e) { console.error(e.message); code = 1; }
await browser.close(); await app.close(); process.exit(code);
