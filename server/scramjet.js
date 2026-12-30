// Gatekeeper for the Scramjet web proxy. Two modes:
//  * same-host (default): proxy assets, /scramjet/ and the /wisp/ websocket live on the Kuso origin, behind the normal Kuso login cookie.
//  * separate-host (SCRAMJET_ORIGIN=https://proxy.example.com): the proxy lives on its own origin, so proxied pages can NOT reach Kuso's
//    cookies, storage or /api. Kuso's main host hands out a short-lived one-time ticket; the proxy host swaps it for its own proxy-only cookie.
import { randomBytes } from 'node:crypto';
import { currentUserFromHeaders } from './auth.js';
import { json, parseCookies } from './http.js';

const ASSET_PREFIXES = ['/scram/', '/controller/', '/clients/', '/libcurl/', '/baremux/', '/uvlib/', '/epoxy/', '/uvbare/'];
const ASSET = (p) => p === '/bootstrap-init.js' || p === '/sjsw.js' || p === '/uvsw.js' || ASSET_PREFIXES.some((x) => p.startsWith(x));
const PX_COOKIE = 'kuso_px';
const TICKET_MS = 60_000, SESSION_MS = 12 * 3600_000, MAX = 5000;

export function createScramjetGate(cfg, ctxBase, scramjet) {
  const sj = cfg.scramjet;
  const proxyOrigin = sj.origin || '';
  const proxyHost = proxyOrigin ? new URL(proxyOrigin).host : '';
  const separate = !!proxyHost;
  const tickets = new Map(), sessions = new Map();
  const sweep = (m) => { const now = Date.now(); for (const [k, v] of m) if (v.exp < now) m.delete(k); while (m.size > MAX) m.delete(m.keys().next().value); };
  const hostOf = (req) => String((cfg.trustProxy && req.headers['x-forwarded-host']) || req.headers.host || '').toLowerCase();
  const onProxyHost = (req) => separate && hostOf(req) === proxyHost;
  const isHttpsOrigin = proxyOrigin.startsWith('https:');
  const proxyAuthed = (req) => { const t = parseCookies({ headers: { get: (k) => req.headers[k.toLowerCase()] || null } })[PX_COOKIE]; const s = t && sessions.get(t); return !!s && s.exp > Date.now(); };
  const mayProxy = (u) => !sj.requireLogin || (!!u && !!u.can_proxy);
  const authed = (req) => !sj.requireLogin || (separate ? proxyAuthed(req) : mayProxy(currentUserFromHeaders(ctxBase, req.headers)));

  function deny(res, status, text) { if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(text); return true; }
  const safeNext = (n) => typeof n === 'string' && /^\/scramjet\/[^\s\\]*$/.test(n) && !n.startsWith('//') ? n : '/scramjet/';

  /** Returns true when the request was fully handled here. `serveStatic` is called for /scramjet/* on the proxy host. */
  function handleRequest(req, res, pathname, serveStatic) {
    const url = new URL(req.url, 'http://x');
    if (separate && !onProxyHost(req)) {
      if (pathname === '/scramjet' || pathname.startsWith('/scramjet/')) { res.writeHead(302, { Location: proxyOrigin + '/scramjet/' }); res.end(); return true; }
      return false; // the main host never serves proxy assets
    }
    if (pathname === '/scramjet-status') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, engine: scramjet.engine || 'bootstrap', signedIn: authed(req) || !sj.requireLogin, login: separate ? (sj.mainOrigin || '') + '/#/account' : '/#/account' })); return true;
    }
    if (separate && pathname === '/scramjet-session') {
      sweep(tickets); const t = tickets.get(url.searchParams.get('ticket') || ''); tickets.delete(url.searchParams.get('ticket') || '');
      if (!t || t.exp < Date.now()) return deny(res, 403, 'This sign-in link expired. Go back to Kuso and try again.');
      sweep(sessions); const token = randomBytes(32).toString('base64url'); sessions.set(token, { exp: Date.now() + SESSION_MS, user: t.user });
      res.writeHead(302, { Location: safeNext(url.searchParams.get('next')), 'Set-Cookie': `${PX_COOKIE}=${token}; Path=/; HttpOnly; Max-Age=${SESSION_MS / 1000}; ${isHttpsOrigin ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax'}`, 'Cache-Control': 'no-store' });
      res.end(); return true;
    }
    if (ASSET(pathname) && !authed(req)) return deny(res, 401, 'Log in to Kuso to use the web proxy.');
    try { if (scramjet.routeRequest(req, res)) return true; } catch (e) { console.error('[scramjet]', e); return deny(res, 500, 'Proxy error.'); }
    if (separate) {
      if (!(pathname === '/scramjet' || pathname.startsWith('/scramjet/'))) return deny(res, 404, 'Not found.');
      if (sj.mainOrigin) { const wh = res.writeHead.bind(res); res.writeHead = (status, ...a) => { const h = a.find((x) => x && typeof x === 'object' && !Array.isArray(x)); if (h) for (const k of Object.keys(h)) if (k.toLowerCase() === 'content-security-policy') h[k] = String(h[k]).replace(/frame-ancestors [^;]*/, `frame-ancestors ${sj.mainOrigin}`); return wh(status, ...a); }; }
      return false; // fall through to the static server
    }
    return false;
  }

  function handleUpgrade(req, socket, head) {
    const refuse = () => { socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); socket.destroy(); };
    let originHost = ''; try { originHost = new URL(req.headers.origin).host.toLowerCase(); } catch { /* none */ }
    if (!originHost || originHost !== hostOf(req)) return refuse();       // same-origin only: no cross-site hijacking
    if (separate && !onProxyHost(req)) return refuse();                   // the main host never proxies
    if (!authed(req)) return refuse();
    try { if (!scramjet.routeUpgrade(req, socket, head)) socket.destroy(); } catch (e) { console.error('[scramjet upgrade]', e); socket.destroy(); }
  }

  /** POST /api/scramjet/ticket (logged-in users, main host). */
  function issueTicket(user) {
    if (!separate) return { origin: null };
    sweep(tickets); const ticket = randomBytes(24).toString('base64url'); tickets.set(ticket, { exp: Date.now() + TICKET_MS, user });
    return { origin: proxyOrigin, ticket };
  }
  return { onProxyHost, handleRequest, handleUpgrade, issueTicket, separate, proxyOrigin };
}
