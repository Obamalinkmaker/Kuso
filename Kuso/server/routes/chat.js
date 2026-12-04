// Community chat (public lobby). Messages are plain text; the client renders them with textContent.
import { json, httpError, readJson, limitOrThrow } from '../http.js';

const ROOM_RE = /^[a-z0-9-]{1,32}$/;
export async function handleChat(req, ctx) {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const room = (url.searchParams.get('room') || 'lobby').toLowerCase();
    const after = Number.parseInt(url.searchParams.get('after') || '0', 10) || 0;
    if (!ROOM_RE.test(room)) throw httpError(400, 'bad_request', 'Invalid room name.');
    const rows = ctx.db.prepare('SELECT id, name, text, created_at FROM messages WHERE room = ? AND id > ? ORDER BY id DESC LIMIT 50').all(room, after);
    return json({ ok: true, messages: rows.reverse() });
  }
  if (req.method !== 'POST') throw httpError(405, 'method_not_allowed', 'Use GET or POST.', { Allow: 'GET, POST' });
  limitOrThrow('chat:' + ctx.ip, 10, 60_000, 'You are sending messages too quickly.');
  const b = await readJson(req, 4096);
  const room = String(b.room || 'lobby').toLowerCase();
  const name = String(b.name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  const text = String(b.text ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  if (!ROOM_RE.test(room)) throw httpError(400, 'bad_request', 'Invalid room name.');
  if (name.length < 1 || name.length > 24) throw httpError(400, 'bad_request', 'Name must be 1-24 characters.');
  if (text.length < 1 || text.length > 500) throw httpError(400, 'bad_request', 'Message must be 1-500 characters.');
  ctx.db.prepare('INSERT INTO messages (room, name, text, created_at) VALUES (?, ?, ?, ?)').run(room, name, text, Date.now());
  ctx.db.prepare('DELETE FROM messages WHERE room = ? AND id NOT IN (SELECT id FROM messages WHERE room = ? ORDER BY id DESC LIMIT 500)').run(room, room); // keep each room to its latest 500 messages
  return json({ ok: true }, 201);
}
