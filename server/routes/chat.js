// Community chat (public lobby). Messages are plain text; the client renders them with textContent.
import { json, httpError, readJson, limitOrThrow } from '../http.js';
import { currentUser } from '../auth.js';

const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g; // direction overrides can make one name look like another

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
  const b = await readJson(req, 4096);
  const room = String(b.room || 'lobby').toLowerCase();
  let name = String(b.name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(BIDI, '').trim();
  const text = String(b.text ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(BIDI, '').trim();
  const me = currentUser(ctx, req);
  if (me) name = me.name; // a signed-in account always chats under its own name
  else if (name && ctx.db.prepare('SELECT 1 FROM users WHERE name_key = ?').get(name.toLowerCase())) throw httpError(409, 'name_reserved', 'That name belongs to a Kuso account. Log in to use it, or pick another name.');
  if (!ROOM_RE.test(room)) throw httpError(400, 'bad_request', 'Invalid room name.');
  limitOrThrow('chat:' + name.toLowerCase(), 30, 60_000, 'You are sending messages too quickly.'); // per name, never per network address (a school or proxy shares one)
  if (name.length < 1 || name.length > 24) throw httpError(400, 'bad_request', 'Name must be 1-24 characters.');
  if (text.length < 1 || text.length > 500) throw httpError(400, 'bad_request', 'Message must be 1-500 characters.');
  if (!ctx.db.prepare('SELECT 1 FROM messages WHERE room = ? LIMIT 1').get(room) && ctx.db.prepare('SELECT COUNT(DISTINCT room) AS n FROM messages').get().n >= 100) throw httpError(400, 'bad_request', 'Too many chat rooms already exist. Use an existing room.');
  ctx.db.prepare('INSERT INTO messages (room, name, text, created_at) VALUES (?, ?, ?, ?)').run(room, name, text, Date.now());
  ctx.db.prepare('DELETE FROM messages WHERE room = ? AND id NOT IN (SELECT id FROM messages WHERE room = ? ORDER BY id DESC LIMIT 500)').run(room, room); // keep each room to its latest 500 messages
  return json({ ok: true }, 201);
}
