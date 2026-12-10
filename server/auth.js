// Accounts: scrypt password hashes, opaque session tokens (only their SHA-256 is stored), per-account data snapshot.
import { scrypt, scryptSync, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { validateUsername, validatePassword } from '../src/lib/accounts.js';
import { json, httpError, readJson, limitOrThrow, parseCookies, sessionCookie, COOKIE } from './http.js';

const scryptAsync = promisify(scrypt);
const N = 16384; // scrypt cost (16 MiB); stored per user so it can be raised later
export const MAX_DATA_BYTES = 1_000_000;
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

async function derive(password, salt, n) { return scryptAsync(String(password).normalize('NFKC'), salt, 64, { N: n, r: 8, p: 1 }); }
const DUMMY_SALT = randomBytes(16);

/**
 * Creates the owner account (the only one allowed to use the web proxy) if it does not exist yet, and makes sure it has the proxy flag.
 * An existing account keeps its password. OWNER_USERNAME= (empty) turns this off. The password only needs to be changed in Account settings afterwards.
 */
export function ensureOwner(ctx, now = Date.now()) {
  const { name, password } = ctx.cfg.owner || {};
  if (!name) return false;
  if (typeof password !== 'string' || password.length < 6) { // an empty or tiny OWNER_PASSWORD (e.g. left blank in a hosting dashboard) must never become the real password
    if (!ctx.cfg.quiet) console.warn('[kuso] OWNER_PASSWORD is empty or shorter than 6 characters, so the owner account was left untouched. Set a proper OWNER_PASSWORD.');
    return false;
  }
  if (password === '676767' && ctx.cfg.trustProxy && !ctx.cfg.quiet) console.warn('[kuso] The owner account still uses the built-in default password and this looks like a hosted deployment. Set OWNER_PASSWORD to something private.');
  const key = name.toLowerCase();
  const row = ctx.db.prepare('SELECT can_proxy FROM users WHERE name_key = ?').get(key);
  if (row) {
    if (!row.can_proxy) ctx.db.prepare('UPDATE users SET can_proxy = 1 WHERE name_key = ?').run(key);
    // The owner password follows OWNER_PASSWORD only when that value in .env CHANGES. Between changes, a password set on the Account page stays.
    const fp = createHash('sha256').update('zyro-owner:' + String(password)).digest('hex');
    const seen = ctx.db.prepare("SELECT value FROM meta WHERE key = 'owner_pw_fp'").get()?.value;
    if (seen !== fp) {
      const salt = randomBytes(16);
      ctx.db.prepare('UPDATE users SET salt = ?, hash = ?, iter = ?, updated_at = ? WHERE name_key = ?').run(salt.toString('hex'), scryptSync(String(password).normalize('NFKC'), salt, 64, { N, r: 8, p: 1 }).toString('hex'), N, now, key);
      try { ctx.db.prepare('DELETE FROM sessions WHERE name_key = ?').run(key); } catch { /* ignore */ }
      ctx.db.prepare("INSERT INTO meta (key, value) VALUES ('owner_pw_fp', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(fp);
    }
    return false;
  }
  const salt = randomBytes(16);
  const hash = scryptSync(String(password).normalize('NFKC'), salt, 64, { N, r: 8, p: 1 }).toString('hex');
  ctx.db.prepare('INSERT INTO users (name_key, name, salt, hash, iter, data, created_at, updated_at, can_proxy) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)').run(key, name, salt.toString('hex'), hash, N, '{}', now, now);
  ctx.db.prepare("INSERT INTO meta (key, value) VALUES ('owner_pw_fp', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(createHash('sha256').update('zyro-owner:' + String(password)).digest('hex'));
  return true;
}

export function currentUser(ctx, req, now = Date.now()) {
  const token = parseCookies(req)[COOKIE];
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return ctx.db.prepare(`SELECT u.name_key, u.name, u.data, u.updated_at, u.can_proxy FROM sessions s JOIN users u ON u.name_key = s.name_key
    WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha256(token), now) || null;
}
/** Same lookup for raw Node requests (websocket upgrades and proxy assets, which do not go through the Fetch-style router). */
export function currentUserFromHeaders(ctx, headers) {
  return currentUser(ctx, { headers: { get: (k) => headers[k.toLowerCase()] || null } });
}
/** Used by every private route. */
export function requireUser(ctx, req) {
  const u = currentUser(ctx, req);
  if (!u) throw httpError(401, 'not_signed_in', 'Log in to use this feature.');
  return u;
}

function startSession(ctx, req, key, now) {
  const token = randomBytes(32).toString('hex');
  const ttl = ctx.cfg.sessionDays * 86400;
  ctx.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  // keep at most 10 live sessions per account
  ctx.db.prepare(`DELETE FROM sessions WHERE name_key = ? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE name_key = ? ORDER BY expires_at DESC LIMIT 9)`).run(key, key);
  ctx.db.prepare('INSERT INTO sessions (token_hash, name_key, expires_at, created_at, user_agent) VALUES (?, ?, ?, ?, ?)').run(sha256(token), key, now + ttl * 1000, now, String(req.headers.get('user-agent') || '').slice(0, 300));
  return sessionCookie(token, ttl, req, ctx.cfg);
}
/** "Chrome on Windows" style label from a User-Agent string (best effort; only used for display). */
export function deviceLabel(ua = '') {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iOS/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'unknown system';
  return `${browser} on ${os}`;
}
const parseData = (t) => { try { const v = JSON.parse(t); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
const validSnapshot = (d) => d && typeof d === 'object' && !Array.isArray(d) && JSON.stringify(d).length <= MAX_DATA_BYTES;

function avatarOf(ctx, key) { const r = ctx.db.prepare('SELECT mime, updated_at FROM avatars WHERE name_key = ?').get(key); return r ? { mime: r.mime, v: r.updated_at } : null; }
export async function handleAccount(req, ctx) {
  const now = Date.now();
  if (req.method === 'GET') {
    const u = currentUser(ctx, req, now);
    return u ? json({ ok: true, signedIn: true, name: u.name, proxy: !!u.can_proxy, avatar: avatarOf(ctx, u.name_key), data: parseData(u.data), updatedAt: u.updated_at }) : json({ ok: true, signedIn: false });
  }
  if (req.method !== 'POST') throw httpError(405, 'method_not_allowed', 'Use GET or POST.', { Allow: 'GET, POST' });
  const b = await readJson(req, MAX_DATA_BYTES + 4096);
  const action = String(b.action || '');

  if (action === 'signup' || action === 'login') {
    const password = String(b.password ?? '');
    if (action === 'signup') {
      const u = validateUsername(b.username); if (!u.ok) throw httpError(400, 'invalid_username', u.error);
      const p = validatePassword(password); if (!p.ok) throw httpError(400, 'invalid_password', p.error);
      const key = u.name.toLowerCase();
      if (ctx.db.prepare('SELECT 1 FROM users WHERE name_key = ?').get(key)) throw httpError(409, 'name_taken', 'That username is already taken.');
      const salt = randomBytes(16);
      const hash = (await derive(password, salt, N)).toString('hex');
      const data = validSnapshot(b.data) ? JSON.stringify(b.data) : '{}';
      try {
        ctx.db.prepare('INSERT INTO users (name_key, name, salt, hash, iter, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(key, u.name, salt.toString('hex'), hash, N, data, now, now);
      } catch { throw httpError(409, 'name_taken', 'That username is already taken.'); }
      ctx.sec.log('signup', { ip: ctx.ip, owner: key });
      return json({ ok: true, name: u.name, proxy: false, data: parseData(data), updatedAt: now }, 200, { 'Set-Cookie': startSession(ctx, req, key, now) });
    }
    const key = String(b.username ?? '').trim().toLowerCase().slice(0, 64);
    ctx.guard.loginCheck(key, ctx.ip);
    const row = ctx.db.prepare('SELECT name_key, name, salt, hash, iter, data, updated_at, can_proxy FROM users WHERE name_key = ?').get(key);
    const got = await derive(password, row ? Buffer.from(row.salt, 'hex') : DUMMY_SALT, row ? row.iter : N); // same work whether or not the user exists
    const ok = row && (() => { const want = Buffer.from(row.hash, 'hex'); return want.length === got.length && timingSafeEqual(want, got); })();
    if (!ok) { ctx.guard.loginFailed(key, ctx.ip); throw httpError(401, 'bad_credentials', 'Wrong username or password.'); }
    ctx.guard.loginOk(key, ctx.ip); ctx.sec.log('login', { ip: ctx.ip, owner: key, detail: deviceLabel(req.headers.get('user-agent')) });
    return json({ ok: true, name: row.name, proxy: !!row.can_proxy, avatar: avatarOf(ctx, row.name_key), data: parseData(row.data), updatedAt: row.updated_at }, 200, { 'Set-Cookie': startSession(ctx, req, key, now) });
  }

  if (action === 'logout') {
    const token = parseCookies(req)[COOKIE];
    if (token) ctx.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0, req, ctx.cfg) });
  }

  if (action === 'save') {
    const u = requireUser(ctx, req);
    limitOrThrow(`acct:save:${u.name_key}`, 60, 60_000, 'Saving too often.');
    if (!validSnapshot(b.data)) throw httpError(413, 'too_large', 'Your saved data is invalid or too large to store.');
    ctx.db.prepare('UPDATE users SET data = ?, updated_at = ? WHERE name_key = ?').run(JSON.stringify(b.data), now, u.name_key);
    return json({ ok: true, updatedAt: now });
  }

  if (action === 'sessions') { // the devices signed in to this account
    const u = requireUser(ctx, req); const mine = sha256(parseCookies(req)[COOKIE]);
    const rows = ctx.db.prepare('SELECT token_hash, created_at, expires_at, user_agent FROM sessions WHERE name_key = ? AND expires_at > ? ORDER BY COALESCE(created_at, 0) DESC').all(u.name_key, now);
    return json({ ok: true, sessions: rows.map((r) => ({ id: r.token_hash.slice(0, 16), device: deviceLabel(r.user_agent || ''), createdAt: r.created_at, expiresAt: r.expires_at, current: r.token_hash === mine })) });
  }
  if (action === 'revoke') { // sign one device out, or every other device
    const u = requireUser(ctx, req); const mine = sha256(parseCookies(req)[COOKIE]);
    limitOrThrow(`acct:revoke:${u.name_key}`, 30, 60_000);
    if (b.all === true) { const r = ctx.db.prepare('DELETE FROM sessions WHERE name_key = ? AND token_hash != ?').run(u.name_key, mine); return json({ ok: true, removed: Number(r.changes) }); }
    const id = String(b.id || ''); if (!/^[0-9a-f]{16}$/.test(id)) throw httpError(400, 'invalid_session', 'Unknown device.');
    const row = ctx.db.prepare('SELECT token_hash FROM sessions WHERE name_key = ? AND substr(token_hash, 1, 16) = ?').get(u.name_key, id);
    if (!row) throw httpError(404, 'not_found', 'That device is already signed out.');
    if (row.token_hash === mine) throw httpError(400, 'current_session', 'Use Log out to sign out this device.');
    ctx.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(row.token_hash);
    return json({ ok: true, removed: 1 });
  }
  if (action === 'activity') { // the signed-in user's own recent security events
    const u = requireUser(ctx, req); limitOrThrow(`acct:activity:${u.name_key}`, 30, 60_000);
    return json({ ok: true, events: ctx.sec.recent(u.name_key, 30) });
  }
  if (action === 'password') { // change password; every other device is signed out
    const u = requireUser(ctx, req); const mine = sha256(parseCookies(req)[COOKIE]);
    limitOrThrow(`acct:password:${u.name_key}`, 6, 60_000, 'Too many attempts. Wait a minute and try again.');
    ctx.guard.loginCheck(u.name_key, ctx.ip);
    const row = ctx.db.prepare('SELECT salt, hash, iter FROM users WHERE name_key = ?').get(u.name_key);
    const got = await derive(String(b.current ?? ''), Buffer.from(row.salt, 'hex'), row.iter); const want = Buffer.from(row.hash, 'hex');
    if (want.length !== got.length || !timingSafeEqual(want, got)) { ctx.guard.loginFailed(u.name_key, ctx.ip); throw httpError(401, 'bad_credentials', 'Your current password is wrong.'); }
    const next = String(b.next ?? ''); const p = validatePassword(next); if (!p.ok) throw httpError(400, 'invalid_password', p.error);
    if (next === String(b.current)) throw httpError(400, 'same_password', 'Choose a password different from the current one.');
    const salt = randomBytes(16); const hash = (await derive(next, salt, N)).toString('hex');
    ctx.db.prepare('UPDATE users SET salt = ?, hash = ?, iter = ?, updated_at = updated_at WHERE name_key = ?').run(salt.toString('hex'), hash, N, u.name_key);
    const r = ctx.db.prepare('DELETE FROM sessions WHERE name_key = ? AND token_hash != ?').run(u.name_key, mine);
    ctx.sec.log('password_changed', { ip: ctx.ip, owner: u.name_key, detail: `signed out ${Number(r.changes)} other device(s)` });
    return json({ ok: true, signedOutOthers: Number(r.changes) });
  }
  if (action === 'delete') { // permanently delete the account and everything stored for it
    const u = requireUser(ctx, req);
    limitOrThrow(`acct:delete:${u.name_key}`, 5, 60_000);
    ctx.guard.loginCheck(u.name_key, ctx.ip);
    const row = ctx.db.prepare('SELECT salt, hash, iter FROM users WHERE name_key = ?').get(u.name_key);
    const got = await derive(String(b.password ?? ''), Buffer.from(row.salt, 'hex'), row.iter);
    const want = Buffer.from(row.hash, 'hex');
    if (want.length !== got.length || !timingSafeEqual(want, got)) { ctx.guard.loginFailed(u.name_key, ctx.ip); throw httpError(401, 'bad_credentials', 'Wrong password.'); }
    ctx.sec.log('account_deleted', { ip: ctx.ip, owner: u.name_key });
    ctx.db.prepare('DELETE FROM users WHERE name_key = ?').run(u.name_key); // sessions, music and cloud rows cascade
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0, req, ctx.cfg) });
  }
  throw httpError(400, 'bad_request', 'Unknown action.');
}
