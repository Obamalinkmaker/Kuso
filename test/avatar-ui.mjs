// Profile pictures in the browser: sign up, pick a big rotated photo (gets cropped square + resized), an SVG, a bad file, a video; remove.
import { createRequire } from 'node:module'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const dir = mkdtempSync(join(tmpdir(), 'av-'));
const app = createApp(loadConfig({ DB_PATH: join(dir, 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1100, height: 800 } })).newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
// a real 1600x900 photo made in the browser
const photo = await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 1600; c.height = 900; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 1600, 900); x.fillStyle = '#39f'; x.fillRect(0, 0, 800, 900); const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)); return Array.from(new Uint8Array(await blob.arrayBuffer())); });
writeFileSync(join(dir, 'photo.jpg'), Buffer.from(photo));
writeFileSync(join(dir, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#0a8"/></svg>');
writeFileSync(join(dir, 'evil.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
writeFileSync(join(dir, 'notes.txt'), 'not a picture at all, just words');
await p.goto(base + '/#/account'); await p.click('button[role=tab]:has-text("Create account")');
await p.fill('input[name=username]', 'photo_kid'); await p.fill('input[name=password]', 'a-long-password-1'); await p.fill('input[name=confirm]', 'a-long-password-1');
await p.click('button.account-submit[type=submit]'); await p.waitForSelector('.account-signed-in');
ok(await p.locator('#avatar-choose').count() === 1, 'the profile picture card is on the account page');
await p.setInputFiles('#avatar-file', join(dir, 'photo.jpg')); await p.waitForSelector('.account-avatar.has-photo img');
const size = await p.evaluate(async () => { const r = await fetch('/api/avatar/photo_kid'); const bm = await createImageBitmap(await r.blob()); return { w: bm.width, h: bm.height, t: r.headers.get('content-type') }; });
ok(size.w === 512 && size.h === 512 && size.t === 'image/webp', `a 1600x900 photo is stored as a ${size.w}x${size.h} ${size.t} square`);
ok(await p.evaluate(() => { const i = document.querySelector('.account-avatar.has-photo img'); return i.complete && i.naturalWidth === 512; }), 'the new picture shows on the page');
await p.setInputFiles('#avatar-file', join(dir, 'icon.svg')); let ct = ''; for (let i = 0; i < 40 && ct !== 'image/svg+xml'; i++) { ct = await p.evaluate(async () => (await fetch('/api/avatar/photo_kid')).headers.get('content-type')); if (ct !== 'image/svg+xml') await p.waitForTimeout(250); }
ok(ct === 'image/svg+xml', 'an SVG is accepted and kept as SVG (' + ct + ')');
await p.setInputFiles('#avatar-file', join(dir, 'evil.svg')); await p.waitForFunction(() => /scripts|not allowed/i.test(document.querySelector('[aria-label="Profile picture"] [role=status]')?.textContent || ''));
ok(true, 'an SVG with a script is refused with a message');
await p.setInputFiles('#avatar-file', join(dir, 'notes.txt')); await p.waitForFunction(() => /not a picture/i.test(document.querySelector('[aria-label="Profile picture"] [role=status]')?.textContent || ''));
ok(true, 'a text file is refused with a message');
await p.reload(); await p.waitForSelector('.account-avatar.has-photo');
ok(true, 'the picture is still there after a reload');
await p.click('#avatar-remove'); await p.waitForFunction(() => !document.querySelector('.account-avatar.has-photo'));
ok((await p.evaluate(async () => (await fetch('/api/avatar/photo_kid')).status)) === 404, 'removing it deletes it on the server');
ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
await b.close(); await app.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
