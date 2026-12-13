// Static file server for the frontend. Only an allowlist of top-level entries is public, so server code,
// migrations, the database and .env files can never be downloaded. Headers come from the project's _headers file.
import { createReadStream, readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { scanCustom } from './custom-scan.js';
import { stat, readdir, realpath } from 'node:fs/promises';
import { join, resolve, extname, sep } from 'node:path';

// Sent to the parent Kuso page for plain key presses outside text boxes; Kuso decides whether it is the panic key.
const KEY_FORWARDER = `<script>addEventListener('keydown',function(e){var t=e.target||{},n=String(t.tagName||'').toUpperCase();if(n==='INPUT'||n==='TEXTAREA'||n==='SELECT'||t.isContentEditable||e.ctrlKey||e.metaKey||e.altKey)return;try{parent.postMessage({kusoKey:1,key:e.key},'*')}catch(x){}},true)</script>`;
const PUBLIC = new Set(['index.html', '404.html', 'manifest.webmanifest', 'src', 'custom', 'audio', 'data', 'games', 'aero', 'img', 'wallpapers', 'scramjet', 'x', 'favicon.ico', 'robots.txt']);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm', '.xml': 'application/xml' };

export function parseHeadersFile(file) {
  const rules = [];
  if (!existsSync(file)) return rules;
  let cur = null;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (/^\S/.test(line)) { cur = { pattern: line.trim(), headers: {} }; rules.push(cur); }
    else if (cur) { const i = line.indexOf(':'); if (i > 0) cur.headers[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  }
  return rules;
}
const matches = (pattern, path) => (pattern.endsWith('/*') ? path.startsWith(pattern.slice(0, -1)) : pattern === path);

const GZIP_EXT = new Set(['.json', '.js', '.mjs', '.css', '.html', '.svg', '.txt', '.map', '.wasm']);
const gzCache = new Map();

export function createStatic(root) {
  const rules = parseHeadersFile(join(root, '_headers'));
  const notFound = existsSync(join(root, '404.html')) ? readFileSync(join(root, '404.html')) : Buffer.from('Not found');
  const headersFor = (path) => { const h = {}; for (const r of rules) if (matches(r.pattern, path)) Object.assign(h, r.headers); return h; };

  return async function serve(req, res) {
    const send = (status, headers, body) => { res.writeHead(status, headers); res.end(req.method === 'HEAD' ? undefined : body); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { Allow: 'GET, HEAD' }, 'Method not allowed');
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return send(400, {}, 'Bad request'); }
    if (path.includes('\0') || path.includes('\\')) return send(400, {}, 'Bad request');
    if (path === '/') path = '/index.html';
    if (path === '/custom/index.json') { // lists what you dropped into custom/<page>/: any .html page, a folder with an index.html, or a lone .js/.css/.svg/.md/.txt file (those are wrapped in a page for you)
      const out = {}; const OK = /\.(html?|m?js|css|svg|md|txt|json)$/i;
      try { for (const d of await readdir(join(root, 'custom'), { withFileTypes: true })) { if (!d.isDirectory() || d.name.startsWith('.') || !/^[a-z0-9-]+$/.test(d.name) || d.name === 'games' || d.name === 'cloak') continue; /* games/ and cloak/ go into Kuso's own lists instead (manifest.json) */ const items = []; for (const e of await readdir(join(root, 'custom', d.name), { withFileTypes: true })) { if (e.name.startsWith('.') || e.name.startsWith('_') || e.name.length > 100 || e.isSymbolicLink()) continue; if (e.isDirectory() ? existsSync(join(root, 'custom', d.name, e.name, 'index.html')) : OK.test(e.name)) items.push(e.isDirectory() ? e.name + '/' : e.name); } items.sort(); if (items.length) out[d.name] = items.slice(0, 50); } } catch { /* no custom folder */ }
      return send(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }, JSON.stringify(out));
    }
    if (path === '/custom/manifest.json') { // games and cloaks described by the pages in custom/games and custom/cloak
      let out = { games: [], cloaks: [] }; try { out = await scanCustom(root); } catch { /* none */ }
      return send(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }, JSON.stringify(out));
    }
    const wrap = /^\/custom\/run\/([a-z0-9-]+)\/([^/]+)$/.exec(path); // lone script/style/text files run inside a generated page
    if (wrap && !wrap[2].startsWith('.') && existsSync(join(root, 'custom', wrap[1], wrap[2]))) {
      const f = '/custom/' + wrap[1] + '/' + encodeURIComponent(wrap[2]); const ext = extname(wrap[2]).toLowerCase();
      const body = ext === '.js' || ext === '.mjs' ? `<script type="${ext === '.mjs' ? 'module' : 'text/javascript'}" src="${f}"></script>`
        : ext === '.css' ? `<link rel="stylesheet" href="${f}"><h3>Your CSS is loaded on this blank page.</h3><p>Put an .html file next to it to see it applied.</p>`
        : ext === '.svg' ? `<img src="${f}" style="max-width:100%">`
        : `<iframe src="${f}" style="width:100%;height:95vh;border:0;background:#fff"></iframe>`;
      return send(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...headersFor('/custom/x') }, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><script src="/custom/_kuso.js"></script><body style="font:16px system-ui;margin:1rem">${body}`);
    }
    const top = path.split('/')[1] || '';
    const full = resolve(root, '.' + path);
    if (!PUBLIC.has(top) || (full !== resolve(root, top) && !full.startsWith(resolve(root, top) + sep)) || path.split('/').some((s) => s.startsWith('.'))) {
      return send(404, { 'Content-Type': 'text/html; charset=utf-8', ...headersFor('/index.html') }, notFound);
    }
    let st;
    try { const real = await realpath(full), base = await realpath(resolve(root, top)); if (real !== base && !real.startsWith(base + sep)) return send(404, { 'Content-Type': 'text/html; charset=utf-8', ...headersFor('/index.html') }, notFound); } catch { /* missing: handled below */ } // a link inside a public folder may not point outside it
    try { st = await stat(full); if (st.isDirectory()) { if (!path.endsWith('/')) { const q = (req.url || '').includes('?') ? '?' + req.url.split('?').slice(1).join('?') : ''; return send(301, { Location: encodeURI(path) + '/' + q }); } const idx = join(full, 'index.html'); st = await stat(idx); path = path.replace(/\/?$/, '/') + 'index.html'; return serveFile(idx, st, path); } } catch {
      return send(404, { 'Content-Type': 'text/html; charset=utf-8', ...headersFor('/index.html') }, notFound);
    }
    return serveFile(full, st, path);

    function sendPage(html, p) { // pages we add a script to are still sent compressed when large and the browser accepts it
      const headers = { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...headersFor(p) };
      if (html.length > 8192 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { const gz = gzipSync(html, { level: 6 }); headers['Content-Encoding'] = 'gzip'; headers.Vary = 'Accept-Encoding'; headers['Content-Length'] = gz.length; return send(200, headers, gz); }
      return send(200, headers, html);
    }

    function serveFile(file, stats, p) {
      if (p.startsWith('/games/') && /\.html?$/i.test(file) && stats.size < 8 * 1024 * 1024) { // games get a tiny key forwarder so the panic key works while a game has focus
        const src = readFileSync(file, 'utf8'); const m = /<head[^>]*>/i.exec(src) || /<html[^>]*>/i.exec(src) || /<!doctype[^>]*>/i.exec(src);
        const html = m ? src.slice(0, m.index + m[0].length) + KEY_FORWARDER + src.slice(m.index + m[0].length) : KEY_FORWARDER + src;
        return sendPage(html, p);
      }
      if (p.startsWith('/custom/') && /\.html?$/i.test(file) && stats.size < 8 * 1024 * 1024) { // your pages get the kuso helper script added automatically
        const tag = '<script src="/custom/_kuso.js"></script>'; const src = readFileSync(file, 'utf8'); const m = /<head[^>]*>/i.exec(src) || /<html[^>]*>/i.exec(src) || /<!doctype[^>]*>/i.exec(src); // goes first, so your own scripts can use kuso right away
        const html = m ? src.slice(0, m.index + m[0].length) + tag + src.slice(m.index + m[0].length) : tag + src;
        return sendPage(html, p);
      }
      const etag = `W/"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`;
      const headers = { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', ETag: etag, 'Last-Modified': stats.mtime.toUTCString(), 'X-Content-Type-Options': 'nosniff', ...headersFor(p) };
      if (req.headers['if-none-match'] === etag || req.headers['if-none-match'] === etag + '-gz') return send(304, headers);
      let start = 0, end = stats.size - 1, status = 200;
      const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (range && (range[1] || range[2])) {
        if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(end, Number(range[2])); } else { start = Math.max(0, stats.size - Number(range[2])); }
        if (start > end || start >= stats.size) return send(416, { 'Content-Range': `bytes */${stats.size}` });
        status = 206; headers['Content-Range'] = `bytes ${start}-${end}/${stats.size}`;
      }
      // text-like files over 8 KB are sent gzipped when the browser accepts it (the games list alone is ~18 MB); the compressed copy is cached in memory per file version
      const ext = extname(file).toLowerCase();
      if (status === 200 && GZIP_EXT.has(ext) && stats.size > 8192 && stats.size < 64 * 1024 * 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
        const key = `${file}:${etag}`; let gz = gzCache.get(key);
        if (!gz) { gz = gzipSync(readFileSync(file), { level: stats.size > 4 * 1024 * 1024 ? 6 : 9 }); if (gzCache.size > 24) gzCache.clear(); gzCache.set(key, gz); }
        headers['Content-Encoding'] = 'gzip'; headers.Vary = 'Accept-Encoding'; headers['Content-Length'] = gz.length; headers.ETag = etag + '-gz';
        res.writeHead(200, headers); return res.end(req.method === 'HEAD' ? undefined : gz);
      }
      headers['Content-Length'] = end - start + 1;
      res.writeHead(status, headers);
      if (req.method === 'HEAD') return res.end();
      const stream = createReadStream(file, { start, end });
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    }
  };
}
