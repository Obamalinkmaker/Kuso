// /api/profile/<username>: public profile (name, picture, bio, join date). PUT /api/profile saves your own bio.
import { requireUser } from '../auth.js';
import { json, httpError, limitOrThrow, readJson } from '../http.js';

export const BIO_MAX = 500;
// control characters, line/paragraph separators and the bidi override characters that can make text look like something else
const UNSAFE = new RegExp('[\\u0000-\\u0008\\u000b-\\u001f\\u007f\\u2028\\u2029\\u202a-\\u202e\\u2066-\\u2069]', 'g');
export function cleanBio(v) {
  const s = String(v ?? '').replace(/\r\n?/g, '\n').replace(UNSAFE, '');
  return [...s].slice(0, BIO_MAX).join('').replace(/\n{4,}/g, '\n\n\n');
}

export async function handleProfile(req, ctx, path) {
  const rest = path.slice('/api/profile'.length).replace(/^\//, '');
  if (req.method === 'GET') {
    if (!rest) throw httpError(400, 'bad_request', 'Say whose profile you want: /api/profile/<username>.');
    let key; try { key = decodeURIComponent(rest).toLowerCase().slice(0, 64); } catch { throw httpError(400, 'bad_request', 'That username is not valid.'); }
    const u = ctx.db.prepare('SELECT name_key, name, created_at FROM users WHERE name_key = ?').get(key);
    if (!u) throw httpError(404, 'no_user', 'No one has that username.');
    const p = ctx.db.prepare('SELECT bio, updated_at FROM profiles WHERE name_key = ?').get(key);
    const a = ctx.db.prepare('SELECT mime, updated_at FROM avatars WHERE name_key = ?').get(key);
    return json({ ok: true, name: u.name, bio: p?.bio || '', avatar: a ? { mime: a.mime, v: a.updated_at } : null, joined: u.created_at, owner: key === String(ctx.cfg.owner?.name || '').toLowerCase() });
  }
  if (req.method !== 'PUT' && req.method !== 'POST') throw httpError(405, 'method_not_allowed', 'Use GET or PUT.', { Allow: 'GET, PUT' });
  const u = requireUser(ctx, req);
  limitOrThrow(`profile:${u.name_key}`, 120, 60_000, 'Saving too often. Wait a moment.');
  const b = await readJson(req, 8192);
  const bio = cleanBio(b.bio); const now = Date.now();
  ctx.db.prepare('INSERT INTO profiles (name_key, bio, updated_at) VALUES (?, ?, ?) ON CONFLICT(name_key) DO UPDATE SET bio = excluded.bio, updated_at = excluded.updated_at').run(u.name_key, bio, now);
  return json({ ok: true, bio, updatedAt: now });
}
