// Browser checks for the seven Enhanced-Edition features, in a real Chromium against a real server.
// The translation provider is a stand-in (no network in the test), everything else is the real code path.
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = mkdtempSync(join(tmpdir(), 'feat-'));
const fakeFetch = async (url, o = {}) => { const u = new URL(String(url)); if (u.host === 'api.mymemory.translated.net') return new Response(JSON.stringify({ responseData: { translatedText: `ES<${u.searchParams.get('q')}>` }, responseStatus: 200 }), { status: 200, headers: { 'Content-Type': 'application/json' } }); return new Response('no network in tests', { status: 502 }); };
const app = createApp(loadConfig({ DB_PATH: join(dir, 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }), { fetchImpl: fakeFetch });
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); let code = 0; const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const post = (page, path, body) => page.evaluate(async ([p, bd]) => { const r = await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bd) }); return { status: r.status, data: await r.json().catch(() => null) }; }, [path, body]);
const newUser = async (name, viewport = { width: 1280, height: 900 }) => { const ctx = await b.newContext({ viewport, acceptDownloads: true }); const page = await ctx.newPage(); page.errs = []; page.on('pageerror', (e) => page.errs.push(e.message)); await page.goto(base + '/#/home'); await page.waitForSelector('#sidebar .nav-link'); if (name) { const r = await post(page, '/api/account', { action: 'signup', username: name, password: 'a-long-password-1' }); if (r.status !== 200 && r.status !== 201) throw new Error('signup ' + r.status + JSON.stringify(r.data)); await page.reload(); await page.waitForSelector('#sidebar .nav-link'); } return page; };
try {
  // ================= guest: browser tabs, rename, tab search, sessions =================
  const g = await newUser(null);
  await g.goto(base + '/#/browse'); await g.waitForSelector('[data-act=tab-search]');
  await g.evaluate(() => { const b = window.__kuso.browser; b.navigate(b.activeId, 'https://example.org/alpha'); b.openTab('https://wikipedia.org/wiki/Cats'); b.openTab('https://news.example.net/today'); });
  await g.waitForTimeout(300);
  const tabsBefore = await g.evaluate(() => window.__kuso.browser.tabs.length); ok(tabsBefore === 3, 'three tabs open');
  // rename by double click
  await g.locator('[role=tab]').first().dblclick(); await g.waitForSelector('dialog input[name=name]');
  await g.fill('dialog input[name=name]', 'My Alpha'); await g.click('dialog button[type=submit]'); await g.waitForTimeout(200);
  ok((await g.locator('[role=tab]').first().innerText()).includes('My Alpha'), 'a tab can be renamed');
  await g.evaluate(() => { const b = window.__kuso.browser; b.navigate(b.tabs[0].id, 'https://example.org/beta'); });
  ok((await g.evaluate(() => window.__kuso.browser.tabs[0].title)) === 'My Alpha', 'a custom tab name survives navigation');
  // close one, then search
  await g.evaluate(() => { const b = window.__kuso.browser; b.closeTab(b.tabs[2].id); });
  await g.keyboard.press('Control+Shift+A'); await g.waitForSelector('[data-ui=tab-search] .pal-input');
  ok(await g.evaluate(() => document.activeElement.classList.contains('pal-input')), 'Ctrl+Shift+A opens tab search focused');
  await g.keyboard.type('wiki'); await g.waitForTimeout(80);
  ok((await g.locator('[data-ui=tab-search] .pal-item[data-kind=open]').count()) === 1, 'tab search matches the address instantly');
  await g.keyboard.press('Control+a'); await g.keyboard.type('news');
  ok((await g.locator('[data-ui=tab-search] .pal-item[data-kind=closed]').count()) === 1 && (await g.locator('[data-ui=tab-search] .pal-item[data-kind=open]').count()) === 0, 'recently closed tabs are listed separately');
  await g.keyboard.press('Control+a'); await g.keyboard.type('my alpha'); await g.waitForTimeout(80); await g.keyboard.press('Enter');
  await g.waitForTimeout(150); ok(!(await g.locator('[data-ui=tab-search]').count()), 'choosing a result closes tab search'); ok((await g.evaluate(() => { const b = window.__kuso.browser; return b.active.title; })) === 'My Alpha', 'choosing a result switches to that tab');
  await g.keyboard.press('Control+Shift+A'); await g.keyboard.type('news'); await g.locator('[data-kind=closed]').first().click(); await g.waitForTimeout(150);
  ok((await g.evaluate(() => window.__kuso.browser.tabs.length)) === 3, 'a recently closed tab can be reopened from tab search');
  // many tabs stay fast
  await g.evaluate(() => { const b = window.__kuso.browser; for (let i = 0; i < 250; i++) b.openTab(`https://site${i}.example.com/page`); });
  await g.keyboard.press('Control+Shift+A'); await g.keyboard.type('site24'); await g.waitForTimeout(150);
  const t0 = Date.now(); await g.keyboard.press('Control+a'); await g.keyboard.type('site199'); await g.waitForTimeout(50);
  ok(await g.locator('[data-ui=tab-search] .pal-item').count() >= 1 && Date.now() - t0 < 1500, 'tab search stays instant with 250 tabs');
  await g.keyboard.press('Escape');
  await g.evaluate(() => { const b = window.__kuso.browser; for (const t of [...b.tabs].slice(4)) b.closeTab(t.id); });
  // sessions
  await g.click('[aria-label="More browser actions"]');
  await g.getByRole('menuitem', { name: /Saved sessions/ }).click(); await g.waitForSelector('[data-ui=sessions]');
  await g.fill('[data-ui=sessions] input[type=text]', 'Homework'); await g.click('[data-act=save-session]'); await g.waitForSelector('[data-session="Homework"]');
  ok(true, 'a session can be saved');
  await g.keyboard.press('Escape');
  await g.evaluate(() => { const b = window.__kuso.browser; for (const t of [...b.tabs].slice(1)) b.closeTab(t.id); });
  await g.click('[aria-label="More browser actions"]'); await g.getByRole('menuitem', { name: /Saved sessions/ }).click();
  await g.click('[data-session="Homework"] [data-act=restore-add]'); await g.waitForTimeout(200);
  ok((await g.evaluate(() => window.__kuso.browser.tabs.length)) >= 4, 'a saved session restores its tabs');
  ok((await g.evaluate(() => JSON.parse(localStorage.getItem('kuso:browser.sessions') || '[]').length)) === 1, 'sessions are persisted');

  // ================= guest: translation =================
  await g.evaluate(() => { const b = window.__kuso.browser; b.openTab(location.origin + '/404.html'); });
  await g.waitForTimeout(800);
  await g.click('[data-act=translate]'); await g.waitForSelector('[data-ui=translate]');
  await g.selectOption('[data-ui=translate] select[name=target]', 'es'); await g.click('[data-act=go]');
  await g.waitForSelector('[data-act=allow]'); ok(/sent to MyMemory/.test(await g.locator('[data-ui=translate]').innerText()), 'translation asks consent and names the provider before sending text');
  await g.click('[data-act=allow]'); await g.waitForSelector('[data-ui=translate] >> text=Show original', { timeout: 15000 });
  const frameText = () => g.evaluate(() => [...document.querySelectorAll('#view iframe')].filter((f) => f.offsetParent !== null).map((f) => { try { return f.contentDocument.body.textContent; } catch { return ''; } }).join(' '));
  if (!/ES</.test(await frameText())) console.log('DIALOG:', await g.locator('[data-ui=translate]').innerText(), '\nFRAME:', (await frameText()).slice(0, 200));
  ok(/ES</.test(await frameText()), 'page text is translated (stand-in provider)');
  await g.locator('[data-ui=translate] button', { hasText: 'Show original' }).click(); await g.waitForTimeout(200);
  if (/ES</.test(await frameText())) console.log('AFTER:', JSON.stringify(await g.evaluate(() => [...document.querySelectorAll('#view iframe')].filter((f) => f.offsetParent !== null).map((f) => { const d = f.contentDocument; const hits = []; const w = d.createTreeWalker(d.body, 4); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.includes('ES<')) hits.push(n.nodeValue.slice(0, 40) + ' @' + n.parentElement.outerHTML.slice(0, 80) + ' conn=' + n.isConnected); return { n: hits.length, hits: hits.slice(0, 3), href: d.location.href }; }))));
  ok(!/ES</.test(await frameText()) && (await frameText()).length > 5, 'Show original restores the page');
  await g.evaluate(() => { const b = window.__kuso.browser; b.openTab('https://example.org/'); }); await g.waitForTimeout(500);
  await g.click('[data-act=translate]'); await g.waitForSelector('[data-ui=translate]');
  ok(/can't be translated from here/.test(await g.locator('[data-ui=translate]').innerText()), 'a page that cannot be read gets a clear message, not a fake translation');
  await g.keyboard.press('Escape');

  // ================= guest: search engines =================
  await g.goto(base + '/#/settings'); await g.waitForSelector('[data-act=home-engine]');
  const names = await g.locator('#sidebar').count(); void names;
  const optNames = await g.evaluate(() => window.__kuso.engines.list().map((e) => e.name)); ok(['Google', 'DuckDuckGo', 'Bing'].every((n) => optNames.includes(n)), 'Google, DuckDuckGo and Bing are built in');
  await g.fill('input[aria-label="Search engine name"]', 'Evil'); await g.fill('input[aria-label="Search address"]', 'javascript:alert(%s)'); await g.click('form.dl-row button[type=submit]');
  ok(/./.test(await g.locator('p[role=alert]').first().innerText()), 'an unsafe javascript: search address is rejected');
  await g.fill('input[aria-label="Search engine name"]', 'Wiki'); await g.fill('input[aria-label="Search address"]', 'https://en.wikipedia.org/w/index.php?search=%s'); await g.click('form.dl-row button[type=submit]');
  await g.waitForFunction(() => window.__kuso.engines.list().some((e) => e.name === 'Wiki')); ok((await g.evaluate(() => window.__kuso.engines.list().some((e) => e.name === 'Wiki'))), 'a custom engine can be added');
  await g.selectOption('[data-act=home-engine]', await g.evaluate(() => window.__kuso.engines.list().find((e) => e.name === 'Bing').id));
  ok((await g.evaluate(() => window.__kuso.engines.homeTemplate())).includes('bing.com') && (await g.evaluate(() => window.__kuso.engines.template())).includes('duckduckgo'), 'the home page can use a different engine from the address bar');
  await g.goto(base + '/#/home'); await g.waitForSelector('.topsearch input'); await g.fill('.topsearch input', 'zebra'); await g.keyboard.press('Enter'); await g.waitForFunction(() => location.hash === '#/browse');
  ok((await g.evaluate(() => window.__kuso.browser.urlOf(window.__kuso.browser.active))).startsWith('https://www.bing.com/search?q=zebra'), 'home search uses the home engine');
  ok((await g.evaluate(() => JSON.parse(localStorage.getItem('kuso:settings.homeSearch')))) !== '', 'the home engine is persisted');

  // ================= guest: sidebar pins =================
  await g.evaluate(() => window.__kuso.sidebarPrefs.set({ layout: 'side' }));
  await g.goto(base + '/#/home'); await g.waitForSelector('[data-ui=pinned]');
  ok(await g.locator('[data-act=pin-add]').count() === 1, 'the sidebar has a Pinned list');
  await g.click('[data-act=pin-add]'); await g.getByRole('menuitem', { name: /A custom shortcut/ }).click(); await g.fill('dialog input[name=label]', 'Wiki'); await g.fill('dialog input[name=url]', 'en.wikipedia.org'); await g.click('dialog button[type=submit]');
  await g.waitForSelector('[data-pin="Wiki"]');
  await g.click('[data-act=pin-add]'); await g.getByRole('menuitem', { name: /An app/ }).click(); await g.click('[data-ui=pin-picker] [data-pick=YouTube]');
  await g.click('[data-act=pin-add]'); await g.getByRole('menuitem', { name: /A game/ }).click(); await g.waitForSelector('[data-ui=pin-picker] [data-pick]'); await g.locator('[data-ui=pin-picker] [data-pick]').first().click();
  ok((await g.locator('[data-ui=pins] li').count()) === 3, 'apps, games and custom links can be pinned');
  const order = () => g.locator('[data-ui=pins] li').evaluateAll((els) => els.map((e) => e.dataset.pin));
  const o1 = await order();
  { await g.locator('[data-ui=pins] li').nth(0).scrollIntoViewIfNeeded(); await g.locator('[data-ui=pins] li').nth(1).scrollIntoViewIfNeeded(); await g.locator('[data-ui=pins] li').nth(0).scrollIntoViewIfNeeded();
    const src = await g.locator('[data-ui=pins] li').nth(1).boundingBox(); const dst = await g.locator('[data-ui=pins] li').nth(0).boundingBox();
    await g.mouse.move(src.x + 20, src.y + src.height / 2); await g.mouse.down(); await g.mouse.move(src.x + 22, src.y + src.height / 2 - 3, { steps: 3 }); await g.mouse.move(dst.x + 30, dst.y + dst.height / 2, { steps: 10 }); await g.mouse.up(); await g.waitForTimeout(400); }
  if ((await order())[0] === o1[0]) { // real drag did nothing: check whether the handlers work with synthetic drag events, to tell a test problem from a code problem
    const r = await g.evaluate(() => { const lis = [...document.querySelectorAll('[data-ui=pins] li')]; const dt = new DataTransfer(); const ev = (t, el) => el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt })); ev('dragstart', lis[3]); ev('dragover', lis[0]); ev('drop', lis[0]); ev('dragend', lis[3]); return [lis[0].draggable, getComputedStyle(lis[0]).userSelect, document.elementFromPoint(lis[0].getBoundingClientRect().x + 30, lis[0].getBoundingClientRect().y + 8)?.outerHTML.slice(0, 120)]; });
    console.log('SYNTH', r, await order());
  }
  const o2 = await order();
  ok(o2[0] === o1[1] && o2.length === 3, 'drag and drop reorders pins (real mouse drag)');
  ok((await g.evaluate(() => window.__kuso.store.get('sidebar').shortcuts.map((s) => s.label).join())) === o2.join(), 'the new order is saved');
  await g.locator('[data-pin="YouTube"]').hover(); await g.click('[data-pin="YouTube"] [data-act=unpin]'); await g.waitForTimeout(300);
  ok((await g.locator('[data-ui=pins] li').count()) === 2, 'a pin can be removed');
  await g.click('.sb-collapse'); ok((await g.evaluate(() => document.body.dataset.sbcollapsed)) === 'true', 'the sidebar collapses'); await g.click('.sb-collapse');
  ok(g.errs.length === 0, 'no page errors (guest) ' + g.errs.join('|'));

  // ================= signed in: Cloud =================
  const a = await newUser('alice_t');
  await a.goto(base + '/#/cloud'); await a.waitForSelector('.subtab');
  ok(await a.locator('#sidebar .nav-link:has-text("Cloud")').count() === 1, 'one Cloud navigation item (no duplicates)');
  ok((await a.locator('.subtab').allInnerTexts()).join('|').includes('Cloud gaming'), 'Cloud gaming is still there as a tab');
  ok(!(await a.locator('.subtab').allInnerTexts()).join('|').includes('My files') && await a.locator('[data-ui=dropzone]').count() === 0, 'there is no My files tab or upload area');
  ok(await a.evaluate(async () => (await fetch('/api/cloud')).status) === 404, 'file storage endpoints are off by default (404)');
  // cloud bookmarks
  await a.goto(base + '/#/cloud/bookmarks'); await a.waitForSelector('[data-act=add-bookmark]'); await a.click('[data-act=add-bookmark]');
  await a.fill('dialog input[name=url]', 'https://cloudmark.example.org/'); await a.fill('dialog input[name=title]', 'Cloud mark'); await a.click('dialog button[type=submit]'); await a.waitForSelector('[data-bookmark="https://cloudmark.example.org/"]'); ok(true, 'cloud bookmarks can be added');

  // ================= isolation: bob cannot see or fetch alice's data =================
  const bob = await newUser('tester_two');
  await bob.goto(base + '/#/cloud'); await bob.waitForSelector('.subtab');
  ok((await bob.evaluate(async () => (await (await fetch('/api/cloud/bookmarks')).json()).bookmarks.length)) === 0, "another account's cloud bookmarks are empty");
  ok((await bob.evaluate(async () => (await (await fetch('/api/cloud/bookmarks')).json()).bookmarks.length)) === 0, "nor see its cloud bookmarks");

  // ================= signed in: sync of sidebar/engines to a second device =================
  await a.goto(base + '/#/settings'); await a.waitForSelector('#sidebar .nav-link');
  await a.evaluate(() => { const c = window.__kuso; c.sidebarPrefs.pin({ kind: 'link', label: 'Synced', url: 'https://synced.example.org/' }); c.engines.add('SyncEng', 'https://sync.example.org/?q=%s'); c.browser.navigate(c.browser.activeId, 'https://example.org/s'); c.browser.saveSession('SyncSession'); });
  await a.waitForTimeout(2500);
  const a2 = await b.newContext({ viewport: { width: 1280, height: 900 } }).then((c) => c.newPage()); a2.errs = []; a2.on('pageerror', (e) => a2.errs.push(e.message)); await a2.goto(base + '/#/account'); await a2.waitForSelector('input[name=username]');
  await a2.fill('input[name=username]', 'alice_t'); await a2.fill('input[name=password]', 'a-long-password-1'); await Promise.all([a2.waitForEvent('load', { timeout: 15000 }), a2.click('button.account-submit[type=submit]')]);
  await a2.waitForSelector('#sidebar .nav-link'); await a2.waitForTimeout(800);
  const synced = await a2.evaluate(() => ({ pins: window.__kuso.sidebarPrefs.state.shortcuts.map((s) => s.label), engines: window.__kuso.engines.list().map((e) => e.name), sessions: window.__kuso.browser.sessions().map((s) => s.name) }));
  ok(synced.pins.includes('Synced') && synced.engines.includes('SyncEng') && synced.sessions.includes('SyncSession'), 'pins, search engines and saved sessions sync to a second device');
  // activity list
  await a.goto(base + '/#/account'); await a.waitForSelector('[data-ui=activity] li'); ok(/Signed in/.test(await a.locator('[data-ui=activity]').innerText()), 'the account page shows recent security activity');
  ok(a.errs.length === 0 && a2.errs.length === 0 && bob.errs.length === 0, 'no page errors (accounts) ' + [...a.errs, ...a2.errs, ...bob.errs].join('|'));
  await a.screenshot({ path: '/tmp/kuso-feat-account.png' });
} catch (e) { console.error(e.message); code = 1; } finally { await b.close(); app.server.close(); process.exit(code); }
