// Fallback Scramjet engine: the classic "service worker + bare-mux + libcurl + Wisp" set-up (Scramjet 1.x), used when the
// newer @mercuryworkshop/proxy-bootstrap package is not available. Presents the same { routeRequest, routeUpgrade } shape.
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.map': 'application/json', '.json': 'application/json', '.html': 'text/html', '.css': 'text/css' };
export const LEGACY_PREFIX = '/~/sj/';
// The service worker only controls LEGACY_PREFIX, so it never touches Kuso's own pages.
export const SW_SOURCE = `importScripts("/scram/scramjet.all.js");
const { ScramjetServiceWorker } = $scramjetLoadWorker();
const scramjet = new ScramjetServiceWorker();
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  event.respondWith((async () => { await scramjet.loadConfig(); return scramjet.route(event) ? scramjet.fetch(event) : fetch(event.request); })());
});
`;

export function createLegacyScramjet({ scramjetPath, libcurlPath, baremuxPath, wisp }) {
  const mounts = [['/scram/', scramjetPath], ['/libcurl/', libcurlPath], ['/baremux/', baremuxPath]];
  const serve = async (res, root, rel) => {
    let p; try { p = decodeURIComponent(rel); } catch { res.writeHead(400); return res.end(); }
    const full = resolve(root, '.' + (p.startsWith('/') ? p : '/' + p));
    const base = resolve(root);
    if (p.includes('\0') || (full !== base && !full.startsWith(base + sep)) || !extname(full)) { res.writeHead(404); return res.end(); }
    try { const st = await stat(full); if (!st.isFile()) throw 0; const body = await readFile(full);
      res.writeHead(200, { 'Content-Type': TYPES[extname(full).toLowerCase()] || 'application/octet-stream', 'Content-Length': body.length, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' }); res.end(body);
    } catch { res.writeHead(404); res.end(); }
  };
  return {
    engine: 'legacy',
    assetPrefixes: ['/scram/', '/libcurl/', '/baremux/', '/sjsw.js'],
    routeRequest(req, res) {
      const path = (req.url || '').split('?')[0];
      if (path === '/sjsw.js') { res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': LEGACY_PREFIX }); res.end(SW_SOURCE); return true; }
      for (const [prefix, root] of mounts) if (path.startsWith(prefix)) { serve(res, root, path.slice(prefix.length - 1)); return true; }
      return false;
    },
    routeUpgrade(req, socket, head) { if (!(req.url || '').startsWith('/wisp/')) return false; wisp.routeRequest(req, socket, head); return true; },
  };
}
