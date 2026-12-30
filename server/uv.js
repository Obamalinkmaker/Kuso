// Extra proxy engines, taken from Interstellar's browser: Ultraviolet (service-worker proxy) and the Epoxy transport (end-to-end encrypted Wisp).
// Both are optional npm packages. When they are not installed, nothing here is mounted and Kuso behaves exactly as before.
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.map': 'application/json', '.json': 'application/json' };
export const UV_PREFIX = '/~/uv/';
export const UV_CONFIG = `self.__uv$config = {
  prefix: ${JSON.stringify(UV_PREFIX)},
  encodeUrl: Ultraviolet.codec.xor.encode,
  decodeUrl: Ultraviolet.codec.xor.decode,
  handler: "/uvlib/uv.handler.js",
  client: "/uvlib/uv.client.js",
  bundle: "/uvlib/uv.bundle.js",
  config: "/uvlib/uv.config.js",
  sw: "/uvlib/uv.sw.js",
};
`;
// The service worker controls only UV_PREFIX, so it never touches Kuso's own pages.
export const UV_SW = `importScripts("/uvlib/uv.bundle.js");
importScripts("/uvlib/uv.config.js");
importScripts(self.__uv$config.sw);
const uv = new UVServiceWorker();
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  event.respondWith(event.request.url.startsWith(self.location.origin + self.__uv$config.prefix) ? uv.fetch(event) : fetch(event.request));
});
`;

/** `uvPath`, `epoxyPath`, `baremuxPath` are the folders the npm packages export; any of them may be missing. */
export function createProxyExtras({ uvPath, epoxyPath, baremuxPath }) {
  const mounts = [];
  if (uvPath) mounts.push(['/uvlib/', uvPath]);
  if (epoxyPath) mounts.push(['/epoxy/', epoxyPath]);
  if (baremuxPath && (uvPath || epoxyPath)) mounts.push(['/uvbare/', baremuxPath]); // its own address, so it works whichever Scramjet engine is running
  const serve = async (res, root, rel) => {
    let p; try { p = decodeURIComponent(rel); } catch { res.writeHead(400); return res.end(); }
    const base = resolve(root); const full = resolve(base, '.' + (p.startsWith('/') ? p : '/' + p));
    if (p.includes('\0') || (full !== base && !full.startsWith(base + sep)) || !extname(full)) { res.writeHead(404); return res.end(); }
    try { const st = await stat(full); if (!st.isFile()) throw 0; const body = await readFile(full);
      res.writeHead(200, { 'Content-Type': TYPES[extname(full).toLowerCase()] || 'application/octet-stream', 'Content-Length': body.length, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' }); res.end(body);
    } catch { res.writeHead(404); res.end(); }
  };
  const text = (res, body, extra = {}) => { res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache', ...extra }); res.end(body); };
  return {
    uv: Boolean(uvPath), epoxy: Boolean(epoxyPath),
    routeRequest(req, res) {
      const path = (req.url || '').split('?')[0];
      if (uvPath && path === '/uvsw.js') { text(res, UV_SW, { 'Service-Worker-Allowed': UV_PREFIX }); return true; }
      if (uvPath && path === '/uvlib/uv.config.js') { text(res, UV_CONFIG); return true; }
      for (const [prefix, root] of mounts) if (path.startsWith(prefix)) { serve(res, root, path.slice(prefix.length - 1)); return true; }
      return false;
    },
  };
}

/** Adds the extras in front of an existing Scramjet engine object (same shape: routeRequest / routeUpgrade). */
export function withExtras(scramjet, extras) {
  if (!scramjet || (!extras.uv && !extras.epoxy)) return scramjet;
  return { ...scramjet, extras: { uv: extras.uv, epoxy: extras.epoxy }, routeRequest: (req, res) => extras.routeRequest(req, res) || scramjet.routeRequest(req, res) };
}
