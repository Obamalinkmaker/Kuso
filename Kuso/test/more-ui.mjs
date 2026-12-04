// Cloak presets, game genres/random, notes, calculator, new themes + theme creator, in a real browser.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'kuso-more-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); let code = 0;
const snap = (p) => p.evaluate(() => { const c = document.getElementById('fx'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0, n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) { n++; h = (h * 31 + i + d[i]) | 0; } return { n, h }; });
try {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(base + '/#/settings'); await p.waitForSelector('.settings-nav');
  // 1 cloak presets
  await p.click('.settings-nav button:has-text("Tab cloaking")');
  const opts = await p.locator('select[aria-label="Tab label"] option').allInnerTexts();
  ok(['Spreadsheet', 'Slides', 'Inbox', 'Homework', 'Study guide', 'Translator'].every((x) => opts.includes(x)), 'cloak presets list has the new labels (' + opts.length + ' options)');
  // 2 + 3 games: genres, random
  await p.goto(base + '/#/games'); await p.waitForSelector('.game-card', { timeout: 20000 });
  const chips = await p.locator('.chip').allInnerTexts();
  ok(['Racing', 'Shooter', 'Platformer', 'Horror'].every((x) => chips.includes(x)), 'game genre chips present');
  await p.locator('.chip', { hasText: /^Racing$/ }).first().click(); await p.waitForTimeout(400);
  const nRace = await p.locator('.game-card').count(); ok(nRace > 0 && nRace <= 48, 'Racing filter shows a page of cards: ' + nRace);
  await p.fill('input[type=search]', 'zzzzqqqq'); await p.waitForTimeout(500); ok((await p.locator('.game-card').count()) === 0, 'search with no match shows nothing');
  await p.fill('input[type=search]', ''); await p.click('#random-game'); await p.waitForTimeout(600);
  ok(/#\/games\/.+/.test(p.url()), 'Random game opens a game: ' + decodeURIComponent(p.url().split('/').pop()).slice(0, 40));
  // 9 notes
  await p.goto(base + '/#/notes'); await p.waitForSelector('#note-new'); await p.click('#note-new');
  await p.fill('#note-title', 'Shopping'); await p.fill('#note-body', 'milk\neggs'); await p.waitForTimeout(700);
  await p.click('#note-new'); await p.fill('#note-title', 'Ideas'); await p.fill('#note-body', 'build a robot'); await p.waitForTimeout(700);
  ok((await p.locator('.note-row').count()) === 2, 'two notes created');
  await p.fill('#note-search', 'robot'); ok((await p.locator('.note-row').count()) === 1, 'note search filters by body text');
  await p.fill('#note-search', ''); await p.reload(); await p.waitForSelector('.note-row');
  ok((await p.locator('.note-row').count()) === 2 && (await p.locator('.note-row', { hasText: 'Shopping' }).count()) === 1, 'notes survive a reload');
  await p.locator('.note-row', { hasText: 'Shopping' }).click(); ok((await p.inputValue('#note-body')) === 'milk\neggs', 'opening a note shows its text');
  await p.click('#note-pin'); ok((await p.locator('.note-row').first().innerText()).includes('Shopping'), 'pinned note moves to the top');
  await p.click('#note-delete'); await p.click('dialog button:has-text("Delete"), [role=dialog] button:has-text("Delete")'); await p.waitForTimeout(300);
  ok((await p.locator('.note-row').count()) === 1, 'delete removes a note');
  // 10 calculator
  await p.goto(base + '/#/apps'); await p.waitForSelector('#calc-in');
  await p.fill('#calc-in', '12*(3+4)'); await p.press('#calc-in', 'Enter'); ok((await p.innerText('#calc-out')) === '84', 'calculator: 12*(3+4) = 84');
  await p.fill('#calc-in', '2^10'); await p.click('#calc-eq'); ok((await p.innerText('#calc-out')) === '1024', 'calculator: = button works (2^10 = 1024)');
  await p.fill('#calc-in', 'alert(1)'); await p.press('#calc-in', 'Enter'); ok(/Unknown/.test(await p.innerText('#calc-out')), 'calculator rejects code instead of running it');
  // 5 themes: each new theme paints moving particles
  await p.goto(base + '/#/home'); await p.waitForSelector('#sidebar');
  for (const id of ['synthwave', 'cyberpunk', 'aurora-borealis', 'deep-sea', 'volcano', 'galaxy', 'mint-fresh', 'cotton-candy']) {
    await p.evaluate((v) => { const k = Object.keys(localStorage).find((x) => x.endsWith('appearance')) || 'kuso:appearance'; const r = JSON.parse(localStorage.getItem(k) || 'null') || {}; localStorage.setItem(k, JSON.stringify({ ...r, theme: v, fx: 'stars' })); }, id); // ordinary themes are plain by default; stars are chosen here to check the layer still paints
    await p.reload(); await p.waitForFunction((v) => document.documentElement.dataset.theme === v, id); await p.waitForTimeout(900);
    const a = await snap(p); await p.waitForTimeout(500); const c = await snap(p); ok(a.n > 0 && a.h !== c.h, 'theme ' + id + ': particles painted and moving');
  }
  // 6 theme creator
  await p.goto(base + '/#/settings'); await p.waitForSelector('.settings-nav'); await p.click('.settings-nav button:has-text("Themes")'); await p.waitForSelector('#my-theme');
  await p.locator('input[name=mytheme-bg]').fill('#102030'); await p.locator('input[name=mytheme-surface]').fill('#1c3047'); await p.locator('input[name=mytheme-accent]').fill('#ff8800');
  await p.selectOption('select[name=mytheme-particles]', 'fireflies'); await p.click('#my-theme-use'); await p.waitForTimeout(400);
  const v = await p.evaluate(() => ({ t: document.documentElement.dataset.theme, bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), ac: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() }));
  ok(v.t === 'custom' && v.bg === '#102030' && v.ac === '#ff8800', 'my theme applies the chosen colours: ' + JSON.stringify(v));
  await p.click('.preview-bar button:has-text("Apply")'); await p.reload(); await p.waitForFunction(() => document.documentElement.dataset.theme === 'custom'); await p.waitForTimeout(900);
  const a = await snap(p); await p.waitForTimeout(500); const c = await snap(p); ok(a.n > 0 && a.h !== c.h, 'my theme: chosen particles are painted and moving after a reload (saved)');
  const txt = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--text').trim()); ok(/^#/.test(txt), 'my theme picks a text colour automatically: ' + txt);
  ok(errs.length === 0, 'no page errors: ' + errs.join(' | '));
} catch (e) { console.error(e.message); code = 1; } finally { await b.close(); app.server.close(); }
process.exit(code);
