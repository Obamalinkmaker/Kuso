// Finds dead and un-embeddable game links. Run on your own machine (needs internet): node scripts/check-games.mjs [--limit=500] [--concurrency=40]
// Writes data/dead-games.json: { checked, dead: [ids], blocked: [ids] }. The app hides `dead` games and tells you when a game refuses to be framed.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? Number(a.split('=')[1]) : d; };
const LIMIT = arg('limit', Infinity), CONC = arg('concurrency', 40), TIMEOUT = arg('timeout', 12000);
const OUT = process.env.CHECK_OUT || 'data/dead-games.json';
const games = JSON.parse(readFileSync(process.env.CHECK_IN || 'data/games.json', 'utf8')).games.filter((g) => /^https?:/i.test(g.url));
const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { done: {} };
const done = prev.done || {};
const todo = games.filter((g) => !(g.id in done)).slice(0, LIMIT);
console.log(`${games.length} online games, ${todo.length} to check now (${Object.keys(done).length} already checked)`);
async function check(url) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { method: 'GET', redirect: 'follow', signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 Kuso-linkcheck', Accept: 'text/html,*/*' } });
    try { await r.body?.cancel(); } catch { /* ignore */ }
    if (r.status === 404 || r.status === 410 || r.status >= 500) return 'dead';
    if (r.status >= 400 && r.status !== 403 && r.status !== 429) return 'dead';
    const xfo = (r.headers.get('x-frame-options') || '').toLowerCase(); const csp = r.headers.get('content-security-policy') || '';
    const fa = /frame-ancestors\s+([^;]*)/i.exec(csp)?.[1] || '';
    if (xfo.includes('deny') || xfo.includes('sameorigin') || (fa && !fa.includes('*') && !/https?:\/\/\*?/.test(fa.replace(/'self'|'none'/g, '')) ) || /'none'/.test(fa)) return 'blocked';
    return 'ok';
  } catch { return 'dead'; } finally { clearTimeout(t); }
}
let i = 0, n = 0;
async function worker() { while (i < todo.length) { const g = todo[i++]; done[g.id] = await check(g.url); if (++n % 100 === 0) { console.log(n + '/' + todo.length); save(); } } }
function save() { const dead = Object.keys(done).filter((k) => done[k] === 'dead'), blocked = Object.keys(done).filter((k) => done[k] === 'blocked'); writeFileSync(OUT, JSON.stringify({ checked: new Date().toISOString(), done, dead, blocked })); return { dead, blocked }; }
await Promise.all(Array.from({ length: CONC }, worker));
const { dead, blocked } = save(); console.log(`done. dead: ${dead.length}, refuse framing: ${blocked.length}, ok: ${Object.keys(done).length - dead.length - blocked.length}. Restart Kuso to apply.`);
