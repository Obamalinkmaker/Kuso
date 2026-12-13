// Custom pages: .html files dropped in custom/<page>/ show on that page, run their scripts, and stay sandboxed.
import { createRequire } from 'node:module'; import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const dir = new URL('../custom/notes/', import.meta.url).pathname; const made = !existsSync(dir); mkdirSync(dir, { recursive: true });
const mdir = new URL('../custom/music/', import.meta.url).pathname; writeFileSync(mdir + 'example.html', '<!doctype html><meta charset=utf-8><body><button id=b>Click me</button> <span id=o></span><script>let n=0;document.getElementById("b").onclick=()=>{document.getElementById("o").textContent="clicks: "+(++n)}</script>');
writeFileSync(dir + 'probe.html', '<!doctype html><body><p id=t>hi</p><script>document.getElementById("t").textContent="ran";var r="none";try{r=String(parent.document.title)}catch(e){r="blocked"}document.title=r;</script>');
writeFileSync(dir + 'lone.js', 'document.body.insertAdjacentHTML("beforeend","<b id=lj>js ran</b>")'); writeFileSync(dir + 'blob.exe', 'x'); mkdirSync(dir + 'pack', { recursive: true }); writeFileSync(dir + 'pack/index.html', '<b id=pk>folder ok</b>'); writeFileSync(dir + '.hidden.html', 'x');
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'cu-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); const p = await (await b.newContext()).newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
try {
  const idx = await (await fetch(base + '/custom/index.json')).json();
  ok(JSON.stringify(idx.notes) === '["lone.js","pack/","probe.html"]', 'index lists pages, folders and lone scripts, not hidden or unknown files: ' + JSON.stringify(idx.notes));
  ok(idx.music?.includes('example.html'), 'the music example is listed');
  for (const u of ['/custom/../.env', '/custom/%2e%2e/server/app.js', '/custom/notes/.hidden.html', '/custom/..%2fpackage.json']) { const r = await fetch(base + u); ok(r.status === 404 || r.status === 400, u + ' is refused (' + r.status + ')'); }
  const lj = await fetch(base + '/custom/run/notes/lone.js'); ok(lj.status === 200 && /script/.test(await lj.text()), 'a lone .js gets a wrapper page');
  ok((await fetch(base + '/custom/run/notes/..%2f..%2f.env')).status === 404 && (await fetch(base + '/custom/run/notes/.hidden.html')).status === 404, 'the wrapper refuses hidden files and traversal');
  const r = await fetch(base + '/custom/notes/probe.html'); ok(/sandbox/.test(r.headers.get('content-security-policy') || ''), 'custom files are served with a sandbox policy');
  const man = await (await fetch(base + '/custom/manifest.json')).json();
  ok(man.games.some((g) => g.id === 'custom-example-game' && g.title === 'Example: Click Rush' && g.url === '/custom/games/example-game.html'), 'the sample game is in the manifest with its own title');
  ok(man.cloaks.some((c) => c.id === 'c-example-cloak' && c.title === 'Reading list' && c.glyph === '📚'), 'the sample cloak is in the manifest');
  ok(!('games' in idx) && !('cloak' in idx), 'games/ and cloak/ do not also appear as panels');
  await p.goto(base + '/#/games'); await p.waitForSelector('.game-card'); await p.fill('input[type=search]', 'Click Rush').catch(() => {});
  await p.waitForSelector('a.game-card[href="#/games/custom-example-game"]', { timeout: 8000 }); ok(true, 'your game shows up in the Games list');
  await p.goto(base + '/#/games/custom-example-game'); await p.click('button:has-text("Play")'); const gf = p.frameLocator('iframe.player-frame'); await gf.locator('#b').waitFor({ timeout: 5000 }); await gf.locator('#b').dispatchEvent('click'); const sc = await gf.locator('#s').textContent(); ok(sc === '1', 'the game opens in the Kuso player and works (score ' + sc + ')');
  await p.goto(base + '/#/settings'); await p.waitForSelector('select[aria-label="Tab label"]'); ok(await p.locator('select[aria-label="Tab label"] option[value="c-example-cloak"]').count() === 1, 'your cloak is a choice in Settings');
  await p.selectOption('select[aria-label="Tab label"]', 'c-example-cloak'); await p.waitForTimeout(300); ok((await p.title()) === 'Reading list', 'choosing it changes the tab title');
  await p.reload(); await p.waitForTimeout(1500); ok((await p.title()) === 'Reading list', 'and it is still applied after a reload');
  { // decoy page: shows your page first, then Kuso
    const dp = await (await b.newContext()).newPage(); await dp.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    await dp.goto(base + '/#/settings'); await dp.waitForSelector('select[aria-label="Decoy page"]'); ok(await dp.locator('select[aria-label="Decoy page"] option').count() === 2, 'Settings lists your custom/cloak page as a decoy choice');
    await dp.selectOption('select[aria-label="Decoy page"]', '/custom/cloak/example-cloak.html'); await dp.fill('input[aria-label="Seconds to show the decoy page"]', '2'); await dp.locator('input[aria-label="Seconds to show the decoy page"]').dispatchEvent('change');
    await dp.evaluate(() => sessionStorage.clear()); await dp.reload(); await dp.waitForSelector('.decoy iframe', { timeout: 4000 }); ok(true, 'the decoy page covers Kuso when it opens');
    ok((await dp.frameLocator('.decoy iframe').locator('h1').textContent()) === 'Reading list', 'and shows your page');
    await dp.waitForSelector('.decoy', { state: 'detached', timeout: 6000 }); ok(await dp.locator('#view').isVisible(), 'after the seconds are up the real Kuso is there');
    await dp.reload(); await dp.waitForTimeout(800); ok(await dp.locator('.decoy').count() === 0, 'it does not repeat within the same browser session');
    await dp.evaluate(() => { sessionStorage.clear(); localStorage.setItem('kuso:decoy.url', JSON.stringify('https://example.com/x')); }); await dp.reload(); await dp.waitForTimeout(800); ok(await dp.locator('.decoy').count() === 0, 'an outside address is never used as a decoy');
    await dp.context().close();
  }
  await p.goto(base + '/#/notes'); await p.waitForSelector('iframe.custom-frame', { timeout: 6000 }); ok(true, 'the panel appears on the Notes page');
  const fl = (n) => p.frameLocator('iframe.custom-frame').nth(n);
  await fl(0).locator('#lj').waitFor({ timeout: 4000 }); ok(true, 'a lone .js file ran'); await fl(1).locator('#pk').waitFor({ timeout: 4000 }); ok(true, 'a folder with index.html loaded');
  const fr = fl(2); await fr.locator('#t').waitFor({ timeout: 4000 });
  ok((await fr.locator('#t').textContent()) === 'ran', 'its script ran');
  const title = await p.frames().find((f) => f !== p.mainFrame() && f.url().includes('probe.html'))?.evaluate(() => document.title); ok(title === 'blocked', 'it cannot read the Kuso page (' + title + ')');
  await p.goto(base + '/#/music'); await p.waitForSelector('iframe.custom-frame');
  const pl = p.frameLocator('iframe[title="player.html"]');
  await p.waitForSelector('.custom-panel.full', { timeout: 6000 }); ok(true, 'the custom music player opens full screen by itself');
  ok(await p.evaluate(() => { const r = document.querySelector('.custom-panel.full').getBoundingClientRect(); return r.width >= innerWidth - 1 && r.height >= innerHeight - 1; }), 'and covers the whole window');
  await pl.locator('#title').waitFor(); const st = await p.frames().find((f) => f.url().includes('player.html')).evaluate(() => kuso.music.state()); ok(st && Array.isArray(st.queue) && typeof st.volume === 'number', 'kuso.music.state() answers with the player state');
  ok(!!(await pl.locator('#list li').count()), 'the queue is listed in the custom player');
  const pf = p.frames().find((f) => f.url().includes('player.html'));
  await pf.evaluate(() => kuso.music.volume(0.33)); ok(Math.abs((await pf.evaluate(() => kuso.music.state())).volume - 0.33) < 0.01, 'volume from the custom page reaches the real player');
  ok(await pf.evaluate(() => kuso.music.playTracks([{ title: 'x', file: 'javascript:alert(1)' }]).then(() => false, (e) => /No playable/.test(e.message))), 'tracks with a javascript: address are refused');
  ok(await pf.evaluate(() => new Promise((res) => { const id = 99; addEventListener('message', function f(e) { if (e.data && e.data.id === id) { removeEventListener('message', f); res(e.data.ok === false); } }); parent.postMessage({ kuso: 1, id, cmd: 'constructor' }, '*'); })), 'unknown commands (even "constructor") are refused');
  await pl.locator('#pp').click(); await p.waitForTimeout(400); ok(true, 'the play button can be pressed');
  await p.click('.custom-panel.full [data-full]'); await p.waitForSelector('.custom-panel.full', { state: 'detached', timeout: 3000 }); ok(true, 'Exit full screen returns to the page');
  await p.reload(); await p.waitForSelector('iframe[title="player.html"]'); await p.waitForTimeout(800); ok(await p.locator('.custom-panel.full').count() === 0, 'after you exit, it stays out of your way on the next visit');
  await p.click('.custom-panel:has(iframe[title="player.html"]) [data-full]'); ok(await p.locator('.custom-panel.full').count() === 1, 'the Full screen button brings it back');
  await p.keyboard.press('Escape'); await p.waitForSelector('.custom-panel.full', { state: 'detached', timeout: 3000 }); ok(true, 'Escape leaves full screen');
  const mf = p.frameLocator('iframe[title="example.html"]'); await mf.locator('#b').click(); ok((await mf.locator('#o').textContent()) === 'clicks: 1', 'the music example is interactive');

    await p.goto(base + '/#/settings'); await p.waitForSelector('#view h1, #view h2'); ok(await p.locator('iframe.custom-frame').count() === 0, 'pages with no files show nothing extra');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
} finally { rmSync(mdir + 'example.html', { force: true }); rmSync(dir + 'probe.html', { force: true }); rmSync(dir + 'lone.js', { force: true }); rmSync(dir + 'blob.exe', { force: true }); rmSync(dir + 'pack', { recursive: true, force: true }); rmSync(dir + '.hidden.html', { force: true }); if (made) rmSync(dir, { recursive: true, force: true }); await b.close(); await app.close(); }
console.log(fails ? fails + ' FAILED' : 'custom-ui: all passed'); process.exit(fails ? 1 : 0);
