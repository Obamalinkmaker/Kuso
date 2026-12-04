// A "relay" game (its host serves the page as plain text) runs inside Kuso: the server fetches it, the page runs its own scripts in a
// sandbox with no access to Kuso, and its saves go to a stand-in store instead of crashing. The game's host is replaced by a stub.
import { createRequire } from 'node:module'; import { readFileSync, mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig, ROOT } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
let failed = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) failed++; };
const game = JSON.parse(readFileSync(join(ROOT, 'data', 'games.json'), 'utf8')).games.find((g) => g.relay && /cdn\.jsdelivr\.net/.test(g.url));
const PAGE = `<!doctype html><html><head><title>Stub game</title></head><body><p id="o">starting</p><script>
  var out = []; try { localStorage.setItem('k', 'v'); out.push('storage:' + localStorage.getItem('k')); } catch (e) { out.push('storage-failed'); }
  try { out.push('parent:' + typeof parent.document.body); } catch (e) { out.push('parent-blocked'); }
  try { out.push('cookie:' + document.cookie.length); } catch (e) { out.push('cookie-blocked'); }
  document.getElementById('o').textContent = 'GAME RUNNING ' + out.join(' ');</script></body></html>`;
const fetchImpl = async (u) => new Response(PAGE, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'r-')), 't.sqlite'), QUIET: '1' }), { fetchImpl });
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
try {
  await p.goto(base + '/#/games/' + game.id); await p.waitForSelector('#play-btn, button:has-text("Play")', { timeout: 20000 });
  await p.click('button:has-text("Play")'); await p.waitForSelector('iframe.player-frame');
  const sb = await p.getAttribute('iframe.player-frame', 'sandbox'); ok(!/allow-same-origin/.test(sb), 'the game frame has no access to Kuso (sandbox: ' + sb + ')');
  ok(/^\/api\/play\?u=/.test(await p.getAttribute('iframe.player-frame', 'src')), 'the frame loads the game through the relay');
  const frame = p.frames().find((f) => /\/api\/play/.test(f.url())); await frame.waitForFunction(() => /GAME RUNNING/.test(document.body.textContent), null, { timeout: 10000 });
  const txt = await frame.evaluate(() => document.getElementById('o').textContent);
  ok(/storage:v/.test(txt), 'the game can save (stand-in storage works): ' + txt); ok(/parent-blocked/.test(txt), 'the game cannot touch the Kuso page'); ok(/cookie-blocked/.test(txt), 'the game cannot read cookies');
  ok(errs.length === 0, 'no page errors ' + errs.join('|').slice(0, 200));
} catch (e) { failed++; console.log('  FAIL ' + e.message.split('\n')[0]); }
await b.close(); await app.close(); console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
