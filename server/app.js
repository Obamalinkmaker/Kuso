// Builds the HTTP server: API router (Fetch-API style handlers) + static frontend.
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { join } from 'node:path';
import { openDb } from './db.js';
import { createStatic } from './static.js';
import { json, fail, HttpError, httpError, checkOrigin, corsHeaders, SECURITY_HEADERS } from './http.js';
import { handleAccount, requireUser, ensureOwner } from './auth.js';
import { createScramjetGate } from './scramjet.js';
import { createGuard } from './guard.js';
import { createSecurityLog } from './security-log.js';
import { handleCloud } from './routes/cloud.js';
import { handleTranslate } from './routes/translate.js';
import { handleChat } from './routes/chat.js';
import { handleMusic } from './routes/music.js';
import { handleProfile } from './routes/profile.js';
import { handleAvatar } from './routes/avatar.js';
import { handlePlay } from './routes/play.js';
import { createPlay } from './services/play.js';
import { createAudius } from './services/audius.js';
import { createMusicDb, loadBuiltin } from './services/music-db.js';

const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

export function createApp(cfg, { fetchImpl, scramjet = null, backupStatus = null } = {}) {
  const { db, applied } = openDb(cfg.dbPath, join(cfg.root, 'migrations'));
  const audius = createAudius(cfg, { fetchImpl });
  const play = createPlay(cfg, { fetchImpl });
  const music = createMusicDb(db, audius, loadBuiltin(cfg.root));
  const serveStatic = createStatic(cfg.root);
  const sec = createSecurityLog(db);
  const guard = createGuard(cfg, { onEvent: (kind, e) => sec.log(kind, e) });
  const ctxBase = { cfg, db, audius, music, play, fetchImpl, guard, sec };
  ensureOwner(ctxBase);
  const gate = scramjet ? createScramjetGate(cfg, ctxBase, scramjet) : null;

  async function handleApi(req, ip) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '');
    const cors = corsHeaders(req, cfg);
    if (req.headers.get('sec-fetch-site') === 'cross-site' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !cfg.allowedOrigins.includes(req.headers.get('origin') || '')) return fail(403, 'forbidden_origin', 'Cross-site requests are not allowed.', cors);
    if (req.headers.get('origin') && req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS' && !checkOrigin(req, cfg)) return fail(403, 'forbidden_origin', 'This origin is not allowed.');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...cors } });
    const ctx = { ...ctxBase, ip };
    let res;
    try {
      if (path === '/api/health') {
        res = json({ ok: true, service: 'kuso', features: { accounts: true, chat: true, music: true, cloud: true, translate: cfg.translate.provider !== 'none', scramjet: !!scramjet, uv: !!scramjet?.extras?.uv, epoxy: !!scramjet?.extras?.epoxy }, scramjetOrigin: gate?.proxyOrigin || null, scramjetLogin: !!gate, scramjetOpen: !!gate && !cfg.scramjet.requireLogin, backup: backupStatus ? backupStatus() : { enabled: false } });
      }
      else if (path === '/api/scramjet/ticket' && req.method === 'POST') { if (!gate) throw httpError(404, 'not_found', 'The web proxy is not enabled.'); { const u = requireUser(ctx, req); if (!u.can_proxy) { ctx.sec.log('proxy_refused', { ip: ctx.ip, owner: u.name_key }); throw httpError(403, 'proxy_not_allowed', 'The web proxy is not available for this account.'); } res = json({ ok: true, ...gate.issueTicket(u.name_key) }); } }
      else if (path === '/api/chat') res = await handleChat(req, ctx);
      else if (path === '/api/account') res = await handleAccount(req, ctx);
      else if (path === '/api/cloud' || path.startsWith('/api/cloud/')) res = await handleCloud(req, ctx, path);
      else if (path === '/api/translate' || path.startsWith('/api/translate/')) res = await handleTranslate(req, ctx, path);
      else if (path === '/api/profile' || path.startsWith('/api/profile/')) res = await handleProfile(req, ctx, path);
      else if (path === '/api/avatar' || path.startsWith('/api/avatar/')) res = await handleAvatar(req, ctx, path);
      else if (path === '/api/play') res = await handlePlay(req, ctx);
      else if (path === '/api/music' || path.startsWith('/api/music/')) res = await handleMusic(req, ctx, path);
      else res = fail(404, 'not_found', 'Unknown API route.');
    } catch (e) {
      if (e instanceof HttpError) res = fail(e.status, e.code, e.message, e.headers || {});
      else { console.error('[api error]', req.method, path, e); res = fail(500, 'internal_error', 'Something went wrong.'); }
    }
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  }

  const server = createServer(async (nreq, nres) => {
    const ip = (cfg.trustProxy && String(nreq.headers['x-forwarded-for'] || '').split(',').pop().trim() /* rightmost = the address our own proxy saw; the leftmost is client-controlled */) || nreq.socket.remoteAddress || 'unknown';
    const pathname = (nreq.url || '/').split('?')[0];
    if (gate?.separate && gate.onProxyHost(nreq) && (pathname === '/api' || pathname.startsWith('/api/'))) { nres.writeHead(404, { 'Content-Type': 'text/plain' }); return nres.end('Not found.'); }
    if (gate && !(pathname === '/api' || pathname.startsWith('/api/'))) { let handled = false; try { handled = gate.handleRequest(nreq, nres, pathname); } catch (e) { console.error('[scramjet gate]', e); if (!nres.headersSent) nres.writeHead(500); nres.end(); return; } if (handled) return; }
    if (pathname !== '/api' && !pathname.startsWith('/api/')) return serveStatic(nreq, nres).catch(() => { if (!nres.headersSent) nres.writeHead(500); nres.end(); });
    // ---- request hygiene before any API work: method allowlist and URL length ----
    const reject = (status, code, message, headers = {}) => { nres.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS, ...headers, Connection: 'close' }); nres.end(JSON.stringify({ ok: false, code, message })); };
    if (!METHODS.has(nreq.method)) { return reject(405, 'method_not_allowed', 'Method not allowed.', { Allow: [...METHODS].join(', ') }); }
    if ((nreq.url || '').length > cfg.guard.maxUrlLength) { return reject(414, 'uri_too_long', 'The address is too long.'); }
    const abort = new AbortController();
    nres.on('close', () => abort.abort());
    try {
      const hasBody = !['GET', 'HEAD'].includes(nreq.method);
      const req = new Request(`http://${nreq.headers.host || 'localhost'}${nreq.url}`, { method: nreq.method, headers: nreq.headers, body: hasBody ? Readable.toWeb(nreq) : undefined, duplex: hasBody ? 'half' : undefined, signal: abort.signal });
      const res = await handleApi(req, ip);
      const headers = {}; res.headers.forEach((v, k) => { headers[k] = v; });
      const setCookie = res.headers.getSetCookie?.() || []; if (setCookie.length) headers['set-cookie'] = setCookie;
      if (hasBody && !nreq.readableEnded) headers.connection = 'close'; // unread request body (e.g. rejected as too large): do not reuse the socket
      nres.writeHead(res.status, headers);
      if (!res.body) return nres.end();
      const stream = Readable.fromWeb(res.body);
      stream.on('error', () => nres.destroy());
      nres.on('close', () => stream.destroy());
      stream.pipe(nres);
    } catch (e) {
      if (!nres.headersSent) { nres.writeHead(400, { 'Content-Type': 'application/json' }); nres.end(JSON.stringify({ ok: false, code: 'bad_request', message: 'Bad request.' })); } else nres.destroy();
    }
  });
  if (gate) server.on('upgrade', (nreq, socket, head) => { try { gate.handleUpgrade(nreq, socket, head); } catch (e) { console.error('[scramjet upgrade]', e); socket.destroy(); } });
  server.requestTimeout = 0; // long audio streams
  server.headersTimeout = 20_000;
  return { server, db, audius, music, applied, close: () => new Promise((r) => { guard.stop(); server.close(() => { try { db.close(); } catch { /* ignore */ } r(); }); server.closeAllConnections?.(); }) };
}
