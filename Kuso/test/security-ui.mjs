// Account page: change password + devices panel in a real browser.
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'sec-')), 't.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); let code = 0; const ok = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('  ok  ' + m); };
try {
  const c1 = await b.newContext(); const p1 = await c1.newPage(); await p1.goto(base + '/#/account'); await p1.waitForSelector('input[name=username]');
  await p1.click('button.account-tab:has-text("Create account")'); await p1.fill('input[name=username]', 'secui'); await p1.fill('input[name=password]', 'first password 1'); await p1.fill('input[name=confirm]', 'first password 1');
  await p1.click('button.account-submit[type=submit]'); await p1.waitForSelector('text=Your devices');
  const c2 = await b.newContext(); const p2 = await c2.newPage(); await p2.goto(base + '/#/account'); await p2.waitForSelector('input[name=username]');
  await p2.fill('input[name=username]', 'secui'); await p2.fill('input[name=password]', 'first password 1'); await p2.click('button.account-submit[type=submit]'); await p2.waitForSelector('text=Your devices');
  await p1.reload(); await p1.waitForSelector('text=Your devices'); await p1.waitForSelector('ul[aria-label="Devices signed in to your account"] li >> nth=1');
  ok((await p1.locator('ul[aria-label="Devices signed in to your account"] li').count()) === 2 && (await p1.locator('.pill:has-text("This device")').count()) === 1, 'devices panel lists both browsers and marks this one');
  await p1.fill('input[name=current]', 'wrong wrong 1'); await p1.fill('input[name=next]', 'second password 2'); await p1.fill('input[name=again]', 'second password 2'); await p1.click('button:has-text("Change password")');
  await p1.waitForSelector('text=current password is wrong'); ok(true, 'wrong current password is refused with a message');
  await p1.fill('input[name=current]', 'first password 1'); await p1.fill('input[name=again]', 'mismatch'); await p1.click('button:has-text("Change password")'); await p1.waitForSelector('text=do not match'); ok(true, 'mismatched confirmation is refused');
  await p1.fill('input[name=again]', 'second password 2'); await p1.click('button:has-text("Change password")'); await p1.waitForSelector('text=Password changed'); ok(true, 'password changed');
  await p2.reload(); await p2.waitForSelector('input[name=username]'); ok(true, 'the other browser was signed out');
  await p1.screenshot({ path: '/tmp/kuso-scenes/security.png', fullPage: true });
} catch (e) { console.error(e.message); code = 1; }
await b.close(); await app.close(); process.exit(code);
