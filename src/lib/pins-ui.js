// Sidebar "Pinned" group: pin apps, games, bookmarks and custom links; drag to reorder; unpin; all saved with the sidebar preferences (and so synced with your account).
import { h, clear, toast, askForm } from './dom.js';
import { icon } from './icons.js';
import { openMenu } from './menu.js';
import { MAX_SHORTCUTS } from './sidebar.js';
import { hostOf } from '../shared/url.js';


export function activatePin(ctx, pin, open) {
  if (pin.kind === 'game') { location.hash = '#/games/' + encodeURIComponent(pin.ref); return; }
  open(pin.url);
}

function picker(ctx, { title, items, empty, search = false, onPick }) {
  const list = h('ul', { class: 'list', role: 'listbox', 'aria-label': title });
  const q = h('input', { type: 'search', placeholder: 'Search…', 'aria-label': `Search ${title}`, autocomplete: 'off' });
  const dlg = h('dialog', { 'aria-label': title, 'data-ui': 'pin-picker' }, h('div', { class: 'stack', style: { minWidth: 'min(86vw, 380px)' } }, h('h2', { text: title }), search ? q : null, list,
    h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn', type: 'button', onClick: () => dlg.close() }, 'Close'))));
  dlg.addEventListener('close', () => dlg.remove());
  const draw = () => {
    clear(list); const t = q.value.trim().toLowerCase();
    const shown = items.filter((i) => !t || i.label.toLowerCase().includes(t)).slice(0, 40);
    if (!shown.length) list.append(h('li', { class: 'muted', text: t ? 'No matches.' : empty }));
    for (const i of shown) list.append(h('li', null, h('button', { class: 'btn', type: 'button', style: { width: '100%', justifyContent: 'flex-start' }, 'data-pick': i.label, onClick: () => { const r = onPick(i); if (r?.ok === false) toast(r.error, 'err'); else { toast(`Pinned ${i.label}`); dlg.close(); } } }, icon(i.icon || 'external', 16), ' ', i.label)));
  };
  q.addEventListener('input', draw); draw(); document.body.append(dlg); dlg.showModal(); (search ? q : dlg).focus?.();
}

export function openPinMenu(ctx, anchor) {
  const sb = ctx.sidebarPrefs;
  openMenu([
    { header: 'Pin to the sidebar' },
    { label: 'An app…', icon: 'apps', onClick: () => setTimeout(() => picker(ctx, { title: 'Pin an app', empty: 'No apps.', items: ctx.apps.list().map((a) => ({ label: a.name, url: a.url, icon: 'apps' })), onPick: (i) => sb.pin({ kind: 'app', label: i.label, url: i.url }) }), 0) },
    { label: 'A game…', icon: 'gamepad', onClick: () => setTimeout(() => picker(ctx, { title: 'Pin a game', empty: 'The games catalogue is not loaded yet.', search: true, items: (ctx.catalog?.games || []).filter((g) => g.status !== 'unavailable').map((g) => ({ label: g.title, ref: g.id, icon: 'gamepad' })), onPick: (i) => sb.pin({ kind: 'game', label: i.label, ref: i.ref }) }), 0) },
    { label: 'A bookmark…', icon: 'star', onClick: () => setTimeout(() => picker(ctx, { title: 'Pin a bookmark', empty: 'You have no bookmarks yet.', search: true, items: ctx.browser.bookmarks().map((b) => ({ label: b.title || hostOf(b.url), url: b.url, icon: 'star' })), onPick: (i) => sb.pin({ kind: 'bookmark', label: i.label, url: i.url }) }), 0) },
    { label: 'A custom shortcut…', icon: 'plus', onClick: async () => {
      const v = await askForm({ title: 'Custom shortcut', fields: [{ name: 'label', label: 'Name', maxlength: 24, required: true }, { name: 'url', label: 'Web address', placeholder: 'example.com', required: true, maxlength: 400 }], submitLabel: 'Pin' }); if (!v) return;
      let url = v.url.trim(); if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
      const r = sb.pin({ kind: 'link', label: v.label, url }); toast(r.ok ? `Pinned ${v.label}` : r.error, r.ok ? '' : 'err');
    } },
  ], { anchor, label: 'Pin to the sidebar' });
}

/** The Pinned group: draggable list plus a "+" button. */
export function pinnedGroup(ctx, { open, close }) {
  const sb = ctx.sidebarPrefs; const pins = sb.state.shortcuts;
  const add = h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Pin something to the sidebar', title: pins.length >= MAX_SHORTCUTS ? `Up to ${MAX_SHORTCUTS} pins` : 'Pin something', 'data-act': 'pin-add', disabled: pins.length >= MAX_SHORTCUTS || undefined, onClick: (e) => openPinMenu(ctx, e.currentTarget) }, icon('plus', 14));
  const ul = h('ul', { class: 'sb-list', 'data-ui': 'pins' });
  pins.forEach((p, i) => {
    const li = h('li', { class: 'sb-pin', draggable: 'true', 'data-pin': p.label, 'data-kind': p.kind });
    li.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', 'kuso-pin:' + p.id); e.dataTransfer.effectAllowed = 'move'; li.classList.add('dragging'); });
    li.addEventListener('dragend', () => { li.classList.remove('dragging'); ul.querySelectorAll('.over').forEach((x) => x.classList.remove('over')); });
    li.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; li.classList.add('over'); });
    li.addEventListener('dragleave', () => li.classList.remove('over'));
    li.addEventListener('drop', (e) => { e.preventDefault(); li.classList.remove('over'); const t = e.dataTransfer.getData('text/plain'); if (t.startsWith('kuso-pin:')) sb.movePin(t.slice(9), i); });
    li.append(
      h('button', { class: 'sb-link', type: 'button', title: p.kind === 'game' ? `Game: ${p.label}` : p.url, onClick: () => { close(); activatePin(ctx, p, open); },
        onKeydown: (e) => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const to = i + (e.key === 'ArrowUp' ? -1 : 1); if (sb.movePin(p.id, to)) setTimeout(() => document.querySelector(`[data-pin="${CSS.escape(p.label)}"] .sb-link`)?.focus(), 200); } } }, icon(p.icon, 16), h('span', { text: p.label })),
      h('button', { class: 'icon-btn sm sb-unpin', type: 'button', 'aria-label': `Unpin ${p.label}`, title: 'Unpin', 'data-act': 'unpin', onClick: () => sb.removeShortcut(p.id) }, icon('close', 12)));
    ul.append(li);
  });
  return h('div', { class: 'sb-group', 'data-ui': 'pinned' }, h('h3', { class: 'row between' }, h('span', { text: 'Pinned' }), add),
    pins.length ? ul : h('p', { class: 'muted small', text: 'Pin apps, games, bookmarks or links. Drag to reorder.' }));
}
