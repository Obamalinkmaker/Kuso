// Opens every page (signed out and signed in; desktop and phone), clicks through the main controls, and fails on any page error,
// failed script/style/API request or console error. Outside sites are stubbed, so no real network is used.
import { createRequire } from 'node:module'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig, ROOT } from '../server/config.js'; import { startMockAudius } from './mock-audius.js'; import { createApp } from '../server/app.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const fake = { routeRequest(req, res) { if (req.url === '/bootstrap-init.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end('//fake'); return true; } return false; }, routeUpgrade() { return false; } };
const mock = await startMockAudius(join(ROOT, 'audio'));
const app = createApp(loadConfig({ AUDIUS_API_BASE: mock.base, AUDIUS_ALLOW_PRIVATE: 'true', AUDIUS_API_KEY: 'k', DB_PATH: join(mkdtempSync(join(tmpdir(), 'z-')), 't.sqlite'), SCRAMJET_ENABLED: 'true', QUIET: '1'}), { scramjet: fake });
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const b = await chromium.launch(); const problems = []; let pages = 0;
const ROUTES = ['home', 'browse', 'games', 'cloud', 'cloud/gaming', 'cloud/gaming/geforcenow', 'music', 'chat', 'proxy', 'account', 'settings', 'notes', 'apps', 'history', 'nonexistent-page'];
async function sweep(label, viewport, signIn) {
  const ctx = await b.newContext({ viewport }); const p = await ctx.newPage(); const tag = (m) => problems.push(`[${label}] ${m}`);
  await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { const u = r.request().url(); r.fulfill(/\.(png|jpe?g|gif|webp|svg|ico)(\?|$)/.test(u) || /image|thumb/.test(u) ? { status: 200, contentType: 'image/gif', body: Buffer.from('R0lGODlhAQABAAAAACw=', 'base64') } : { status: 200, contentType: 'text/html', body: '<body>stub</body>' }); });
  p.on('pageerror', (e) => tag('PAGEERROR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) tag('CONSOLE ' + m.text().slice(0, 160)); });
  p.on('response', (r) => { const u = r.url(); if (u.startsWith(base) && r.status() >= 400 && !/nonexistent/.test(u) && r.status() !== 401) tag(`HTTP ${r.status()} ${u.replace(base, '')}`); });
  await p.goto(base + '/?fresh=1#/home'); await p.waitForTimeout(500);
  if (signIn) { const r = await p.evaluate(async () => (await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signup', username: 'sweeper' + Math.floor(Math.random() * 1e6), password: 'correct-horse-9' }) })).status); if (r >= 400) tag('register failed ' + r); await p.reload(); await p.waitForTimeout(600); }
  for (const r of ROUTES) {
    await p.evaluate((x) => { location.hash = '#/' + x; }, r); await p.waitForTimeout(450); pages++;
    const text = await p.locator('#view').innerText().catch(() => ''); if (/This page failed to load/.test(text) && r !== 'nonexistent-page') tag(`route ${r}: "This page failed to load"`);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 1) tag(`route ${r}: sideways scroll of ${over}px`);
    // click every visible button/tab once that is safe (no navigation away, no downloads) and watch for errors
    const n = await p.locator('#view button:visible, #view [role=tab]:visible').count();
    for (let i = 0; i < Math.min(n, 12); i++) { await p.locator('#view button:visible, #view [role=tab]:visible').nth(i).click({ timeout: 800, trial: false }).catch(() => {}); await p.waitForTimeout(80); if (!p.url().includes('#/' + r.split('/')[0])) await p.evaluate((x) => { location.hash = '#/' + x; }, r); await p.keyboard.press('Escape').catch(() => {}); }
  }
  await ctx.close();
}
await sweep('desktop guest', { width: 1280, height: 780 }, false);
await sweep('desktop signed-in', { width: 1280, height: 780 }, true);
await sweep('phone signed-in', { width: 390, height: 780 }, true);
const uniq = [...new Set(problems)]; console.log(`${pages} page visits`); for (const x of uniq) console.log('  PROBLEM ' + x);
console.log(uniq.length ? `${uniq.length} problem(s)` : 'no errors found'); app.server.close(); await b.close(); process.exit(uniq.length ? 1 : 0);
