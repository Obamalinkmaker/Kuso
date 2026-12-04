// Notes: plain-text notes kept in your account data (they sync with your account). No formatting, no uploads.
import { h, clear, toast, confirmDialog } from '../lib/dom.js';
import { icon } from '../lib/icons.js';

const KEY = 'notes';
const MAX_NOTES = 200, MAX_CHARS = 50_000;
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const load = (store) => { const v = store.get(KEY, []); return (Array.isArray(v) ? v : []).filter((n) => n && typeof n.id === 'string').slice(0, MAX_NOTES).map((n) => ({ id: n.id, title: String(n.title || '').slice(0, 120), body: String(n.body || '').slice(0, MAX_CHARS), updated: Number(n.updated) || 0, pinned: !!n.pinned })); };

export async function render(root, ctx) {
  let notes = load(ctx.store); let sel = notes[0]?.id || null; let q = '';
  const save = () => ctx.store.set(KEY, notes);
  const list = h('div', { class: 'notes-list', role: 'list' });
  const title = h('input', { class: 'input', id: 'note-title', placeholder: 'Title', 'aria-label': 'Note title', maxlength: 120 });
  const body = h('textarea', { class: 'input notes-body', id: 'note-body', placeholder: 'Start typing…', 'aria-label': 'Note text', maxlength: MAX_CHARS, rows: 16 });
  const meta = h('span', { class: 'muted small' });
  const search = h('input', { class: 'input', type: 'search', id: 'note-search', placeholder: 'Search notes', 'aria-label': 'Search notes', onInput: (e) => { q = e.target.value.trim().toLowerCase(); paintList(); } });
  const cur = () => notes.find((n) => n.id === sel);
  const sorted = () => notes.filter((n) => !q || (n.title + ' ' + n.body).toLowerCase().includes(q)).sort((a, b) => (b.pinned - a.pinned) || (b.updated - a.updated));
  function paintList() {
    clear(list);
    const rows = sorted();
    if (!rows.length) list.append(h('p', { class: 'muted small', text: q ? 'No notes match.' : 'No notes yet. Press “New note”.' }));
    rows.forEach((n) => list.append(h('button', { class: 'note-row' + (n.id === sel ? ' active' : ''), type: 'button', role: 'listitem', 'data-note': n.id, onClick: () => { sel = n.id; paintList(); paintEditor(); } },
      n.pinned ? icon('star', 14) : null, h('b', { text: n.title || 'Untitled' }), h('span', { class: 'muted small', text: (n.body.split('\n')[0] || '').slice(0, 60) }))));
  }
  function paintEditor() { const n = cur(); title.value = n?.title || ''; body.value = n?.body || ''; title.disabled = body.disabled = !n; pin.textContent = n?.pinned ? 'Unpin' : 'Pin'; meta.textContent = n ? 'Saved ' + new Date(n.updated).toLocaleString() : ''; }
  let t; const edited = () => { const n = cur(); if (!n) return; n.title = title.value; n.body = body.value; n.updated = Date.now(); clearTimeout(t); t = setTimeout(() => { save(); meta.textContent = 'Saved ' + new Date(n.updated).toLocaleString(); paintList(); }, 350); };
  title.addEventListener('input', edited); body.addEventListener('input', edited);
  const pin = h('button', { class: 'btn sm', type: 'button', id: 'note-pin', onClick: () => { const n = cur(); if (!n) return; n.pinned = !n.pinned; save(); paintList(); paintEditor(); } }, 'Pin');
  const add = () => { if (notes.length >= MAX_NOTES) return toast('You can keep up to ' + MAX_NOTES + ' notes'); const n = { id: uid(), title: '', body: '', updated: Date.now(), pinned: false }; notes.unshift(n); sel = n.id; save(); paintList(); paintEditor(); title.focus(); };
  const del = h('button', { class: 'btn sm danger', type: 'button', id: 'note-delete', onClick: async () => { const n = cur(); if (!n || !(await confirmDialog('Delete this note? This cannot be undone.', 'Delete'))) return; notes = notes.filter((x) => x.id !== n.id); sel = notes[0]?.id || null; save(); paintList(); paintEditor(); } }, 'Delete');
  const copy = h('button', { class: 'btn sm', type: 'button', onClick: async () => { try { await navigator.clipboard.writeText(body.value); toast('Copied'); } catch { toast('Could not copy'); } } }, 'Copy');
  const dl = h('button', { class: 'btn sm', type: 'button', onClick: () => { const n = cur(); if (!n) return; const a = h('a', { href: URL.createObjectURL(new Blob([n.body], { type: 'text/plain' })), download: (n.title || 'note').replace(/[^\w -]+/g, '').slice(0, 60) + '.txt' }); document.body.append(a); a.click(); a.remove(); } }, 'Download .txt');
  root.append(h('h1', { text: 'Notes' }),
    h('div', { class: 'notes-layout' },
      h('aside', { class: 'card stack notes-side' }, h('button', { class: 'btn primary', type: 'button', id: 'note-new', onClick: add }, icon('plus', 16), ' New note'), search, list),
      h('section', { class: 'card stack notes-main', 'aria-label': 'Editor' }, title, body, h('div', { class: 'row' }, pin, copy, dl, del, h('span', { class: 'grow' }), meta))));
  paintList(); paintEditor();
  return () => { clearTimeout(t); save(); };
}
