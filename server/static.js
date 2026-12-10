// Static file server for the frontend. Only an allowlist of top-level entries is public, so server code,
// migrations, the database and .env files can never be downloaded. Headers come from the project's _headers file.
import { createReadStream, readFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { stat } from 'node:fs/promises';
import { join, resolve, extname, sep } from 'node:path';

const PUBLIC = new Set(['index.html', '404.html', 'manifest.webmanifest', 'src', 'audio', 'data', 'games', 'aero', 'img', 'wallpapers', 'scramjet', 'x', 'favicon.ico', 'robots.txt']);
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
    const top = path.split('/')[1] || '';
    const full = resolve(root, '.' + path);
    if (!PUBLIC.has(top) || (full !== resolve(root, top) && !full.startsWith(resolve(root, top) + sep)) || path.split('/').some((s) => s.startsWith('.'))) {
      return send(404, { 'Content-Type': 'text/html; charset=utf-8', ...headersFor('/index.html') }, notFound);
    }
    let st;
    try { st = await stat(full); if (st.isDirectory()) { if (!path.endsWith('/')) { const q = (req.url || '').includes('?') ? '?' + req.url.split('?').slice(1).join('?') : ''; return send(301, { Location: encodeURI(path) + '/' + q }); } const idx = join(full, 'index.html'); st = await stat(idx); path = path.replace(/\/?$/, '/') + 'index.html'; return serveFile(idx, st, path); } } catch {
      return send(404, { 'Content-Type': 'text/html; charset=utf-8', ...headersFor('/index.html') }, notFound);
    }
    return serveFile(full, st, path);

    function serveFile(file, stats, p) {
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
