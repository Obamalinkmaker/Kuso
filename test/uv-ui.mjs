// The Proxy page's engine choice, and the /scramjet/ page's Ultraviolet path, run in a real browser against FAKE Ultraviolet,
// Epoxy and bare-mux files (the real packages could not be installed where this was written). This tests Kuso's wiring, not Ultraviolet.
import { createRequire } from 'node:module'; import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js'; import { createProxyExtras, withExtras } from '../server/uv.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const d = mkdtempSync(join(tmpdir(), 'uvui-')); for (const x of ['uv', 'epoxy', 'bare']) mkdirSync(join(d, x));
writeFileSync(join(d, 'uv/uv.bundle.js'), 'self.Ultraviolet={codec:{xor:{encode:(s)=>encodeURIComponent(s),decode:(s)=>decodeURIComponent(s)}}};');
writeFileSync(join(d, 'uv/uv.sw.js'), 'self.UVServiceWorker=class{async fetch(e){return new Response("<h1>UV-FAKE "+decodeURIComponent(new URL(e.request.url).pathname.slice(self.__uv$config.prefix.length))+"</h1>",{headers:{"content-type":"text/html"}})}};');
writeFileSync(join(d, 'epoxy/index.mjs'), '');
writeFileSync(join(d, 'bare/index.js'), 'globalThis.BareMux={BareMuxConnection:class{constructor(w){sessionStorage.setItem("bm.worker",w)}async getTransport(){return null}async setTransport(p,a){sessionStorage.setItem("bm.transport",p+" "+JSON.stringify(a))}}};');
const stand = { engine: 'legacy', routeRequest: () => false, routeUpgrade: () => false };
const app = createApp(loadConfig({ DB_PATH: join(d, 't.sqlite'), SCRAMJET_ENABLED: 'true', SCRAMJET_REQUIRE_LOGIN: 'false', QUIET: '1' }), { scramjet: withExtras(stand, createProxyExtras({ uvPath: join(d, 'uv'), epoxyPath: join(d, 'epoxy'), baremuxPath: join(d, 'bare') })) });
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
await p.goto(base + '/#/proxy'); await p.waitForSelector('select[data-pref="proxy.engine"]');
ok(await p.locator('select[data-pref="proxy.transport"]').count() === 1, 'the Proxy page offers the engine and the connection when the server has them');
ok(await p.evaluate(() => import('/src/lib/scramjet.js').then((m) => m.proxyChoice().engine === 'scramjet' && m.proxyChoice().transport === 'libcurl')), 'defaults stay Scramjet and libcurl');
ok((await p.evaluate(() => import('/src/lib/scramjet.js').then((m) => m.scramjetEmbedUrl('https://example.com')))) === '/scramjet/?embed=1&goto=https%3A%2F%2Fexample.com', 'the default address is unchanged');
await p.selectOption('select[data-pref="proxy.engine"]', 'uv'); await p.selectOption('select[data-pref="proxy.transport"]', 'epoxy');
const emb = await p.evaluate(() => import('/src/lib/scramjet.js').then((m) => m.scramjetEmbedUrl('https://example.com')));
ok(emb === '/scramjet/?embed=1&goto=https%3A%2F%2Fexample.com&engine=uv&transport=epoxy', 'the choice is added to the address: ' + emb);
await p.goto(base + emb); await p.waitForSelector('iframe#sj-frame', { timeout: 8000 });
const fr = p.frameLocator('#sj-frame'); await fr.locator('h1').waitFor({ timeout: 8000 });
ok((await fr.locator('h1').innerText()) === 'UV-FAKE https://example.com/', 'the page loads through the Ultraviolet service worker path (fake worker)');
ok(await p.evaluate(() => sessionStorage.getItem('bm.transport')) === '/epoxy/index.mjs [{"wisp":"ws://' + new URL(base).host + '/wisp/"}]', 'the Epoxy transport is set with the Wisp address');
ok(await p.evaluate(() => sessionStorage.getItem('bm.worker')) === '/uvbare/worker.js', 'bare-mux is started from its own address');
await b.close(); await app.close(); console.log(fails ? fails + ' FAILED' : 'uv-ui: all passed'); process.exit(fails ? 1 : 0);
