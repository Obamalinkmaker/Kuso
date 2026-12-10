// /api/avatar: a profile picture per account. Accepts photos (PNG, JPEG, WebP, GIF, AVIF), SVG and short videos (MP4, WebM).
// The type is decided from the file's own bytes, never from what the browser claims. SVG is sanitised and every response is locked down.
import { requireUser } from '../auth.js';
import { httpError, limitOrThrow, SECURITY_HEADERS } from '../http.js';

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 8 * 1024 * 1024;

const startsWith = (b, sig, off = 0) => sig.every((v, i) => b[off + i] === v);
const ascii = (b, from, to) => String.fromCharCode(...b.subarray(from, to));
/** Returns a mime type the server is willing to store, or '' for anything else. */
export function sniff(b) {
  if (b.length < 12) return '';
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47])) return 'image/png';
  if (startsWith(b, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (ascii(b, 0, 4) === 'GIF8') return 'image/gif';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return 'image/webp';
  if (startsWith(b, [0x1a, 0x45, 0xdf, 0xa3])) return 'video/webm';
  if (ascii(b, 4, 8) === 'ftyp') { const brand = ascii(b, 8, 12); return brand === 'avif' || brand === 'avis' ? 'image/avif' : /^(heic|heix|hevc|mif1|msf1)/.test(brand) ? '' : 'video/mp4'; }
  const head = Buffer.from(b.subarray(0, 600)).toString('utf8').replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'image/svg+xml';
  return '';
}
const BAD_SVG = /<\s*(script|foreignObject|iframe|object|embed|audio|video|link|meta|base|animate|set|handler|use)\b|\son[a-z]+\s*=|javascript:|data:text\/html|<!ENTITY|<!DOCTYPE[^>]*\[|(?:xlink:)?href\s*=\s*["']\s*(?!#)[^"']*["']|@import|url\(\s*["']?\s*(?!#)(?:https?:|\/\/|data:)/i;
export function svgIsSafe(text) { return text.length < 1_500_000 && !BAD_SVG.test(text); }

export async function handleAvatar(req, ctx, path) {
  const rest = path.slice('/api/avatar'.length).replace(/^\//, '');
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (!rest) throw httpError(400, 'bad_request', 'Say whose picture you want: /api/avatar/<username>.');
    let key; try { key = decodeURIComponent(rest).toLowerCase().slice(0, 64); } catch { throw httpError(400, 'bad_request', 'That username is not valid.'); }
    const row = ctx.db.prepare('SELECT mime, data, updated_at FROM avatars WHERE name_key = ?').get(key);
    if (!row) throw httpError(404, 'no_avatar', 'No profile picture.');
    const etag = `"${row.updated_at}"`;
    const headers = { ...SECURITY_HEADERS, 'Content-Type': row.mime, 'Cache-Control': 'private, max-age=0, must-revalidate', ETag: etag, 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" };
    if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    const body = Buffer.from(row.data);
    return new Response(req.method === 'HEAD' ? null : body, { status: 200, headers: { ...headers, 'Content-Length': String(body.length) } });
  }
  const u = requireUser(ctx, req);
  if (req.method === 'DELETE') { ctx.db.prepare('DELETE FROM avatars WHERE name_key = ?').run(u.name_key); return Response.json({ ok: true }, { headers: SECURITY_HEADERS }); }
  if (req.method !== 'PUT' && req.method !== 'POST') throw httpError(405, 'method_not_allowed', 'Use GET, PUT or DELETE.', { Allow: 'GET, HEAD, PUT, DELETE' });
  limitOrThrow(`avatar:${u.name_key}`, 12, 60_000, 'Changing your picture too often. Try again shortly.');
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > MAX_VIDEO_BYTES + 1024) throw httpError(413, 'too_large', 'That file is too big. Pictures can be up to 3 MB and videos up to 8 MB.');
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.length > MAX_VIDEO_BYTES) throw httpError(413, 'too_large', 'That file is too big. Pictures can be up to 3 MB and videos up to 8 MB.');
  const mime = sniff(buf);
  if (!mime) throw httpError(415, 'bad_type', 'That file type is not supported. Use a PNG, JPEG, WebP, GIF, AVIF or SVG picture, or an MP4 or WebM video.');
  if (!mime.startsWith('video/') && buf.length > MAX_IMAGE_BYTES) throw httpError(413, 'too_large', 'Pictures can be up to 3 MB. Pick a smaller one.');
  if (mime === 'image/svg+xml' && !svgIsSafe(Buffer.from(buf).toString('utf8'))) throw httpError(400, 'unsafe_svg', 'That SVG contains scripts, links or embedded content, which are not allowed in a profile picture.');
  const now = Date.now();
  ctx.db.prepare('INSERT INTO avatars (name_key, mime, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(name_key) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at').run(u.name_key, mime, buf, now);
  return Response.json({ ok: true, mime, v: now }, { headers: SECURITY_HEADERS });
}
