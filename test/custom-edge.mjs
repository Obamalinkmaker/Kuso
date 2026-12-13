// Odd file names and files: the custom folder keeps working, safely, and says what it skipped.
import { createRequire } from 'node:module'; import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const root = new URL('../custom/', import.meta.url).pathname; const G = root + 'games/', C = root + 'cloak/';
const made = [];
const put = (path, body) => { writeFileSync(path, body); made.push(path); };
const big = '<!doctype html><html><head><meta charset="utf-8"><title>Big one</title></head><body>' + '<p>filler filler filler</p>'.repeat(900) + '<b id=ok>big ok</b></body></html>';
put(G + 'my game.html', '<!doctype html><title>Spaced Game</title><b id=ok>spaced ok</b>');
put(G + 'a b.html', '<!doctype html><title>First</title>'); put(G + 'a-b.html', '<!doctype html><title>Second</title>');
put(G + 'bad&name.html', '<!doctype html><title>Bad</title>');
put(G + 'tags.html', '<!doctype html><title>Fish &amp; Chips <i>x</i></title><meta name="description" content="Tom &quot;T&quot; &lt;b&gt;bold&lt;/b&gt;">');
put(G + 'big.html', big);
mkdirSync(G + 'pack game', { recursive: true }); made.push(G + 'pack game');
writeFileSync(G + 'pack game/index.html', '<!doctype html><title>Pack Game</title><link rel="stylesheet" href="style.css"><b id=ok>pack</b><script src="app.js"></script>'); writeFileSync(G + 'pack game/style.css', '#ok{color:rgb(1,2,3)}'); writeFileSync(G + 'pack game/app.js', 'document.getElementById("ok").textContent="pack ran"');
put(C + 'my cloak.html', '<!doctype html><title>Spaced Cloak</title><meta name="kuso-glyph" content="Z"><p id=ok>cloak page</p>');
try { symlinkSync('/etc/hostname', G + 'link.html'); made.push(G + 'link.html'); } catch { /* not allowed here */ }
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'ce-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch();
try {
  const man = await (await fetch(base + '/custom/manifest.json')).json(); const ids = man.games.map((g) => g.id);
  ok(man.games.some((g) => g.title === 'Spaced Game' && g.url === '/custom/games/my%20game.html'), 'a file name with a space is listed with an encoded address');
  ok(new Set(ids).size === ids.length, 'ids are unique even when names clash (' + ids.filter((x) => x.includes('a-b')).join(', ') + ')');
  ok(man.skipped.includes('games/bad&name.html'), 'a file with an unusable name is reported, not silently dropped');
  ok(!man.games.some((g) => g.url.includes('link.html')), 'a symbolic link is never listed');
  ok((await fetch(base + '/custom/games/link.html')).status === 404, 'and never served');
  const tg = man.games.find((g) => g.id === 'custom-tags'); ok(tg && tg.title === 'Fish & Chips <i>x</i>' && /Tom "T" <b>bold<\/b>/.test(tg.description), 'tag characters stay plain text in the manifest');
  const gz = await fetch(base + '/custom/games/big.html', { headers: { 'Accept-Encoding': 'gzip' } }); const raw = await gz.text(); // fetch unpacks gzip itself
  ok(gz.headers.get('content-encoding') === 'gzip' && /_kuso\.js/.test(raw) && /big ok/.test(raw), 'a large custom page is sent compressed with the helper added');
  const gm = await fetch(base + '/games/' + (await (async () => { const j = await (await fetch(base + '/data/games.json')).json(); return j.games.find((x) => String(x.url).startsWith('/games/') && /\.html$/.test(x.url)).url.replace('/games/', ''); })())); ok(/kusoKey/.test(await gm.text()), 'built-in games get the panic-key forwarder');
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await p.goto(base + '/#/games'); await p.waitForSelector('.game-card'); await p.waitForTimeout(1200);
  const toastText = await p.locator('.toast, [role=status]').allInnerTexts(); ok(toastText.join(' ').includes('skipped 1 file'), 'the Games page tells you a file was skipped: ' + toastText.join('|').slice(0, 120));
  for (const id of ['custom-my-game', 'custom-pack-game', 'custom-a-b', 'custom-a-b-2', 'custom-tags', 'custom-big']) { await p.goto(base + '/#/games/' + id); await p.waitForSelector('button:has-text("Play")', { timeout: 6000 }).then(() => ok(true, 'game page opens for ' + id)).catch(() => ok(false, 'game page opens for ' + id)); }
  await p.goto(base + '/#/games/custom-pack-game'); await p.click('button:has-text("Play")'); const f = p.frameLocator('iframe.player-frame'); await f.locator('#ok').waitFor({ timeout: 6000 });
  ok((await f.locator('#ok').textContent()) === 'pack ran', 'a folder game runs its own script'); ok((await f.locator('#ok').evaluate((e) => getComputedStyle(e).color)) === 'rgb(1, 2, 3)', 'and its own stylesheet applies');
  await p.goto(base + '/#/games/custom-my-game'); await p.click('button:has-text("Play")'); ok((await p.frameLocator('iframe.player-frame').locator('#ok').textContent({ timeout: 6000 })) === 'spaced ok', 'a game with a space in its name plays');
  await p.goto(base + '/#/settings'); await p.waitForSelector('select[aria-label="Decoy page"]'); ok(await p.locator('select[aria-label="Decoy page"] option', { hasText: 'Spaced Cloak' }).count() === 1, 'a cloak with a space in its name is offered as a decoy');
  await p.selectOption('select[aria-label="Decoy page"]', { label: 'Spaced Cloak' }); await p.fill('input[aria-label="Seconds to show the decoy page"]', '2'); await p.locator('input[aria-label="Seconds to show the decoy page"]').dispatchEvent('change'); await p.evaluate(() => sessionStorage.clear()); await p.reload();
  await p.waitForSelector('.decoy iframe', { timeout: 4000 }); ok((await p.frameLocator('.decoy iframe').locator('#ok').textContent()) === 'cloak page', 'and it shows as the decoy');
  ok(errs.length === 0, 'no page errors ' + errs.join('|'));
} catch (e) { console.log('  FAIL threw: ' + e.message.split('\n')[0]); fails++; }
finally { for (const f of made.reverse()) rmSync(f, { recursive: true, force: true }); await b.close(); await app.close(); }
console.log(fails ? fails + ' FAILED' : 'custom-edge: all passed'); process.exit(fails ? 1 : 0);
