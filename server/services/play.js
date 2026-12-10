// "Relay" games: some catalogue entries live on hosts such as jsDelivr that serve .html files as plain text, so a browser shows
// the source instead of running the game. For those entries (marked relay:true in data/games.json) the server fetches the page
// and serves it as HTML from /api/play, with a <base> tag and a storage stand-in injected. Only addresses that are in the
// catalogue can be fetched, so this is not an open proxy.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export const MAX_BYTES = 30 * 1024 * 1024;
const SHIM = '<script>(function(){function m(){var d={};return{getItem:function(k){return d[k]??null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]??null},get length(){return Object.keys(d).length}}}for(var n of ["localStorage","sessionStorage"]){try{window[n].length}catch(e){try{Object.defineProperty(window,n,{value:m()})}catch(e){}}}})();</script>';

/** Adds a <base> (so relative files load from the game's own folder) and the storage stand-in right after <head>. */
export function prepareHtml(html, url) {
  const base = /<base\s/i.test(html) ? '' : '<base href="' + url.replace(/[^/]*$/, '').replaceAll('"', '%22') + '">';
  const inject = base + SHIM;
  return /<head\b[^>]*>/i.test(html) ? html.replace(/<head\b[^>]*>/i, (m) => m + inject) : inject + html;
}

export function createPlay(cfg, { fetchImpl = fetch } = {}) {
  let allowed = null;
  const load = () => {
    if (allowed) return allowed; allowed = new Set();
    const file = join(cfg.root, 'data', 'games.json');
    if (existsSync(file)) { try { for (const g of JSON.parse(readFileSync(file, 'utf8')).games || []) if (g.relay === true && typeof g.url === 'string') allowed.add(g.url); } catch { /* an unreadable catalogue means nothing is allowed */ } }
    return allowed;
  };
  return {
    isAllowed: (u) => load().has(u),
    async fetchPage(u) {
      const r = await fetchImpl(u, { redirect: 'follow', signal: AbortSignal.timeout(20_000), headers: { Accept: 'text/html,*/*', 'User-Agent': 'Mozilla/5.0 (Kuso)' } });
      if (!r.ok) return { ok: false, status: r.status };
      const len = Number(r.headers.get('content-length')) || 0; if (len > MAX_BYTES) return { ok: false, status: 413 };
      const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > MAX_BYTES) return { ok: false, status: 413 };
      return { ok: true, html: prepareHtml(buf.toString('utf8'), u) };
    },
  };
}
