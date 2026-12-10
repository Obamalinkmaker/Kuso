// Bios in the browser: formatting, links, mentions, custom emojis, colours, toolbar, emoji picker, live preview, 500 limit, autosave, profile page, mobile, injection attempts.
import { createRequire } from 'node:module'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'bio-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1100, height: 900 } }); const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); let dialogs = 0; p.on('dialog', (d) => { dialogs++; d.dismiss(); });
await p.goto(base + '/#/account'); await p.click('button[role=tab]:has-text("Create account")');
await p.fill('input[name=username]', 'bio_kid'); await p.fill('input[name=password]', 'a-long-password-1'); await p.fill('input[name=confirm]', 'a-long-password-1');
await p.click('button.account-submit[type=submit]'); await p.waitForSelector('#bio-text'); await p.waitForFunction(() => /Saved/.test(document.getElementById('bio-status').textContent));
const prev = (sel) => p.locator('#bio-preview ' + sel);
await p.fill('#bio-text', '**bold** *it* _it2_ __under__ ~~gone~~ [color=red]red[/color] [color=#00ff88]hex[/color]\nline two https://example.com/a?b=1, hi @friend_1 :fire: :kuso_heart: \nmail@notmention.com');
ok(await prev('strong').innerText() === 'bold', 'bold'); ok(await prev('em').count() === 2, 'italic with * and _'); ok(await prev('u').innerText() === 'under', 'underline'); ok(await prev('s').innerText() === 'gone', 'strikethrough');
ok(await prev('span.bio-color').count() === 2, 'two coloured spans'); ok((await prev('span.bio-color').first().evaluate((e) => e.style.color)) !== '', 'named colour applied');
ok(await prev('br').count() === 2, 'multiple lines are kept');
ok((await prev('a.bio-link').getAttribute('href')) === 'https://example.com/a?b=1' && (await prev('a.bio-link').getAttribute('rel')).includes('noopener'), 'link is clickable, trailing comma left out, opens safely');
ok((await prev('a.bio-mention').getAttribute('href')) === '#/profile/friend_1' && await prev('a.bio-mention').count() === 1, '@username links to a profile (an email address is not a mention)');
ok(await prev('img.bio-emoji').count() === 1 && /🔥/.test(await p.locator('#bio-preview').innerText()), 'custom emoji is an image and :fire: becomes the emoji');
// toolbar and picker
await p.fill('#bio-text', 'hello world'); await p.evaluate(() => { const t = document.getElementById('bio-text'); t.focus(); t.setSelectionRange(6, 11); });
await p.click('#bio-bold'); ok((await p.inputValue('#bio-text')) === 'hello **world**', 'Bold button wraps the selected text');
await p.click('#bio-emoji-toggle'); await p.click('#bio-picker [data-tab=kuso]'); await p.click('#bio-picker [data-emoji=kuso_star]');
ok((await p.inputValue('#bio-text')).includes(':kuso_star:'), 'picking a custom emoji inserts its code');
await p.click('#bio-picker [data-tab=faces]'); await p.click('#bio-picker [data-emoji=smile]'); ok((await p.inputValue('#bio-text')).includes('😄'), 'picking a standard emoji inserts it');
await p.selectOption('#bio-color', 'blue'); ok((await p.inputValue('#bio-text')).includes('[color=blue]'), 'colour menu adds a colour tag');
// limit
await p.fill('#bio-text', 'x'.repeat(700)); ok((await p.inputValue('#bio-text')).length === 500 && /500 \/ 500/.test(await p.innerText('#bio-count')), 'limited to 500 characters, with a counter');
await p.fill('#bio-text', '😄'.repeat(499) + 'ab'); ok(/500 \/ 500/.test(await p.innerText('#bio-count')), 'emoji count as one character');
// autosave
const text = '**Hello** from a bio :kuso_crown:\nsecond line @bio_kid';
await p.fill('#bio-text', text); await p.waitForFunction(() => document.getElementById('bio-status').textContent === 'Saved', null, { timeout: 8000 });
const row = app.db.prepare("SELECT bio FROM profiles WHERE name_key='bio_kid'").get(); ok(row?.bio === text, 'it saved on its own, without a button');
await p.reload(); await p.waitForFunction(() => document.getElementById('bio-text')?.value.length > 0); ok((await p.inputValue('#bio-text')) === text, 'the bio is back after a reload');
// profile page, desktop and mobile
await p.click('#view-profile'); await p.waitForSelector('.profile-bio');
ok(await p.locator('.profile-bio strong').innerText() === 'Hello' && await p.locator('.profile-bio img.bio-emoji').count() === 1 && await p.locator('.profile-bio br').count() === 1, 'the profile page shows the formatting, emoji and lines');
ok(await p.locator('#profile-edit').count() === 1, 'my own profile has an edit button');
const m = await (await b.newContext({ viewport: { width: 375, height: 700 }, isMobile: true, hasTouch: true })).newPage();
await m.goto(base + '/#/profile/bio_kid'); await m.waitForSelector('.profile-bio');
ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'the profile fits a phone screen without sideways scrolling');
await m.goto(base + '/#/profile/nobody_at_all'); await m.waitForSelector('[role=alert]'); ok(/No one has that name/.test(await m.innerText('[role=alert]')), 'an unknown profile says so');
// mobile editor
const e2 = await (await b.newContext({ viewport: { width: 375, height: 800 }, isMobile: true, hasTouch: true })).newPage();
await e2.goto(base + '/#/account'); await e2.fill('input[name=username]', 'bio_kid'); await e2.fill('input[name=password]', 'a-long-password-1'); await e2.click('button.account-submit[type=submit]');
await e2.waitForSelector('#bio-text'); await e2.click('#bio-emoji-toggle'); ok(await e2.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'the editor and emoji picker fit a phone screen');
// injection attempts stay text
const evil = '<img src=x onerror=alert(1)> <script>alert(2)</script> [color=red;background:url(http://x/y)]c[/color] [color=javascript:alert(3)]d[/color] javascript:alert(4) [x](javascript:alert(5)) <a href="javascript:alert(6)">k</a>';
await p.goto(base + '/#/account'); await p.waitForSelector('#bio-text'); await p.fill('#bio-text', evil);
const bad = await p.evaluate(() => { const pv = document.getElementById('bio-preview'); return { imgs: [...pv.querySelectorAll('img')].filter((i) => !i.classList.contains('bio-emoji')).length, scripts: pv.querySelectorAll('script').length, anchors: [...pv.querySelectorAll('a')].filter((a) => !/^https?:\/\//.test(a.href) && !a.getAttribute('href').startsWith('#/profile/')).length, styled: [...pv.querySelectorAll('[style]')].length, handlers: [...pv.querySelectorAll('*')].some((e) => [...e.attributes].some((a) => /^on/i.test(a.name))), text: pv.textContent.includes('<script>') }; });
ok(bad.imgs === 0 && bad.scripts === 0 && bad.anchors === 0 && bad.styled === 0 && !bad.handlers && bad.text, 'HTML, bad colours and javascript: links stay plain text');
await p.waitForTimeout(300); ok(dialogs === 0, 'no script ran');
ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
// a failed load must not let the editor overwrite the saved bio
await p.fill('#bio-text', 'keep me safe'); await p.waitForFunction(() => /Saved/.test(document.getElementById('bio-status').textContent)); 
await p.route('**/api/profile/bio_kid', (r) => r.abort()); await p.reload(); await p.waitForFunction(() => /Could not load/.test(document.getElementById('bio-status')?.textContent || ''));
ok(await p.locator('#bio-text').isDisabled(), 'if the bio cannot be loaded the editor is locked, so it cannot wipe the saved one');
await p.unroute('**/api/profile/bio_kid'); await p.reload(); await p.waitForFunction(() => document.getElementById('bio-text')?.value === 'keep me safe'); ok(true, 'the saved bio is untouched after the failed load');
await p.fill('#bio-text', 'hi @bob. and @alice_1!'); ok((await p.locator('#bio-preview a.bio-mention').allInnerTexts()).join('|') === '@bob|@alice_1', 'a trailing full stop is not part of a mention');
await b.close(); await app.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
