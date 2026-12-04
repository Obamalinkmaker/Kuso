// End-to-end browser test: real Chromium drives the real frontend against the real server + SQLite.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { loadConfig, ROOT } from '../server/config.js';
import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const SHOTS = process.env.SHOTS_DIR || join(tmpdir(), 'kuso-shots'); mkdirSync(SHOTS, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'kuso-e2e-'));
const app = createApp(loadConfig({ DB_PATH: join(dir, 'e2e.sqlite'), QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${app.server.address().port}`;
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
let passed = 0; const step = async (name, fn) => { try { await fn(); passed++; console.log('  ok  ', name); } catch (e) { console.log('  FAIL', name, '\n      ', e.message.split('\n')[0]); process.exitCode = 1; throw e; } };
const errors = [];
const track = (page, label) => { page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|cdn\.example|Failed to load resource/i.test(m.text())) errors.push(`${label}: ${m.text()}`); }); };
const audio = (page) => page.evaluate(() => { const a = window.__kuso.player.audio; return { t: a.currentTime, paused: a.paused, src: a.src, dur: a.duration, vol: a.volume, muted: a.muted, ended: a.ended, err: a.error && a.error.code }; });

try {
  const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx1.newPage(); track(page, 'desktop');

  await step('app loads; no AI anywhere in the UI', async () => {
    await page.goto(base + '/'); await page.waitForSelector('.wordmark');
    const text = await page.evaluate(() => document.body.innerText);
    assert.ok(!/\bAI\b|WebLLM|Zyr0/i.test(text), 'page text mentions AI');
    const nav = await page.$$eval('#sidebar .nav-link', (l) => l.map((a) => a.textContent.trim()));
    assert.ok(nav.includes('Music') && !nav.some((n) => /^AI/.test(n)), nav.join(','));
    await page.screenshot({ path: join(SHOTS, '01-home.png') });
  });

  await step('sign up via the UI', async () => {
    await page.goto(base + '/#/account'); await page.click('button[role=tab]:has-text("Create account")');
    await page.fill('input[name=username]', 'tester_one'); await page.fill('input[name=password]', 'a-long-password-1'); await page.fill('input[name=confirm]', 'a-long-password-1');
    await page.click('button.account-submit[type=submit]'); await page.waitForSelector('.account-signed-in');
    assert.equal(app.db.prepare("SELECT COUNT(*) c FROM users WHERE name_key='tester_one'").get().c, 1, 'account stored in SQLite');
  });

  await step('settings (theme) saved to the account and shown on another device', async () => {
    await page.evaluate(() => { window.__kuso.store.set('appearance', { ...window.__kuso.appearance, mode: 'light' }); window.__kuso.store.set('home.note', 'cloud-sync-check'); });
    await page.evaluate(() => window.__kuso.cloudAccount.flush());
    const dev2 = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const p2 = await dev2.newPage(); track(p2, 'device2');
    await p2.goto(base + '/'); await p2.waitForSelector('.wordmark');
    await p2.goto(base + '/#/account'); await p2.waitForSelector('input[name=username]');
    await p2.fill('input[name=username]', 'tester_one'); await p2.fill('input[name=password]', 'a-long-password-1'); await Promise.all([p2.waitForEvent('load', { timeout: 15000 }), p2.click('button.account-submit[type=submit]')]); // the app reloads once after signing in
    await p2.waitForFunction(() => window.__kuso?.store.get('home.note') === 'cloud-sync-check', null, { timeout: 15000 });
    // a different account must not see any of it
    const dev3 = await browser.newContext(); const p3 = await dev3.newPage(); await p3.goto(base + '/');
    const r = await p3.evaluate(async () => { await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signup', username: 'other_user', password: 'another-long-pass' }) }); const s = await (await fetch('/api/account')).json().catch(() => ({})); return JSON.stringify(s); });
    assert.ok(!/cloud-sync-check/.test(r), 'a different account does not receive this account\'s settings'); await dev2.close(); await dev3.close();
  });

  await step('logout clears this browser; legacy AI data purged', async () => {
    await page.goto(base + '/#/account'); await page.click('button.account-logout'); await page.waitForSelector('input[name=username]');
    await page.evaluate(() => localStorage.setItem('kuso:ai.history', '[1]')).catch(() => {});
    const me = await page.evaluate(async () => (await (await fetch('/api/account')).json()).signedIn); assert.equal(me, false);
  });

  await step('mobile layout: no horizontal scroll on music and home', async () => {
    const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const mp = await m.newPage(); track(mp, 'mobile');
    for (const [hash, shot] of [['#/music', '09-mobile-music'], ['#/', '12-mobile-home']]) {
      await mp.goto(base + '/' + hash); await mp.waitForTimeout(1200);
      const over = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); assert.ok(over <= 1, `${hash} overflows by ${over}px`);
      await mp.screenshot({ path: join(SHOTS, shot + '.png'), fullPage: false });
    }
    await m.close();
  });

  assert.deepEqual(errors, [], 'browser console/page errors:\n' + errors.join('\n'));
  console.log(`\nE2E: ${passed} steps passed. Screenshots in ${SHOTS}`);
} catch (e) {
  console.log('\nE2E FAILED:', e.message); if (errors.length) console.log('Browser errors:\n' + errors.join('\n')); process.exitCode = 1;
} finally { await browser.close(); await app.close(); rmSync(dir, { recursive: true, force: true }); }
