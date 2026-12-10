// Kuso Cloud: synced bookmarks (each item is merged, never overwritten wholesale). Every query is scoped to the signed-in owner.
import { randomBytes } from 'node:crypto';
import { json, httpError, readJson, limitOrThrow } from '../http.js';
import { requireUser } from '../auth.js';
import { isHttpUrl } from '../../src/shared/url.js';

const newId = () => randomBytes(12).toString('hex');
const ID_RE = /^[0-9a-f]{24}$/;

export async function handleCloud(req, ctx, path) {
  const { db } = ctx; const owner = requireUser(ctx, req).name_key; const m = req.method;
  const seg = path.replace(/^\/api\/cloud\/?/, '').split('/').filter(Boolean);
  const read = () => limitOrThrow('cloud:r:' + owner, 240, 60_000);
  const write = () => limitOrThrow('cloud:w:' + owner, 90, 60_000, 'Too many changes. Try again shortly.');

  if (seg[0] === 'bookmarks') { // bookmarks that follow the account, merged per item rather than overwritten wholesale
    const view = (r) => ({ id: r.id, title: r.title, url: r.url, folder: r.folder, createdAt: r.created_at });
    const clean = (b) => { const url = String(b?.url ?? '').trim(); if (!isHttpUrl(url) || url.length > 2000) return null; return { title: String(b.title || new URL(url).hostname).replace(/[\u0000-\u001f]/g, '').slice(0, 120), url: new URL(url).href, folder: String(b.folder || '').replace(/[\u0000-\u001f]/g, '').slice(0, 40) }; };
    if (m === 'GET' && seg.length === 1) { read(); return json({ ok: true, bookmarks: db.prepare('SELECT * FROM cloud_bookmarks WHERE owner = ? ORDER BY created_at DESC LIMIT 2000').all(owner).map(view) }); }
    if (m === 'POST' && seg.length === 1) {
      write(); const b = await readJson(req, 4096); const x = clean(b); if (!x) throw httpError(400, 'bad_request', 'Enter a full http or https address.');
      if (db.prepare('SELECT COUNT(*) AS n FROM cloud_bookmarks WHERE owner = ?').get(owner).n >= 2000) throw httpError(409, 'limit', 'You can save up to 2000 cloud bookmarks.');
      db.prepare('INSERT INTO cloud_bookmarks (id, owner, title, url, folder, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(owner, url) DO UPDATE SET title = excluded.title, folder = excluded.folder').run(newId(), owner, x.title, x.url, x.folder, Date.now());
      return json({ ok: true, bookmark: view(db.prepare('SELECT * FROM cloud_bookmarks WHERE owner = ? AND url = ?').get(owner, x.url)) }, 201);
    }
    if (m === 'POST' && seg[1] === 'import') { // merge a list (for example this device's bookmarks) into the account
      write(); const b = await readJson(req, 400_000); const items = (Array.isArray(b.items) ? b.items : []).slice(0, 500).map(clean).filter(Boolean); let added = 0;
      let have = db.prepare('SELECT COUNT(*) AS n FROM cloud_bookmarks WHERE owner = ?').get(owner).n;
      const ins = db.prepare('INSERT OR IGNORE INTO cloud_bookmarks (id, owner, title, url, folder, created_at) VALUES (?, ?, ?, ?, ?, ?)');
      for (const x of items) { if (have >= 2000) break; if (Number(ins.run(newId(), owner, x.title, x.url, x.folder, Date.now()).changes)) { added++; have++; } }
      return json({ ok: true, added, bookmarks: db.prepare('SELECT * FROM cloud_bookmarks WHERE owner = ? ORDER BY created_at DESC LIMIT 2000').all(owner).map(view) });
    }
    if (m === 'DELETE' && seg.length === 2) { write(); if (!ID_RE.test(seg[1])) throw httpError(404, 'not_found', 'Bookmark not found.'); const r = db.prepare('DELETE FROM cloud_bookmarks WHERE id = ? AND owner = ?').run(seg[1], owner); if (!Number(r.changes)) throw httpError(404, 'not_found', 'Bookmark not found.'); return json({ ok: true }); }
  }
  throw httpError(404, 'not_found', 'Unknown cloud route.');
}
