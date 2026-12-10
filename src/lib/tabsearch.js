// Tab search (Ctrl+Shift+A): find an open tab by title or address, jump to it, or reopen a recently closed one.
// Matching is in memory and instant; only the first 50 results are drawn so hundreds of tabs stay fast.
import { h } from './dom.js';
import { icon } from './icons.js';
import { hostOf } from '../shared/url.js';

const SHOW = 50;

export function createTabSearch(ctx) {
  let root = null; let prev = null;
  const close = () => { if (!root) return; root.remove(); root = null; prev?.focus?.(); prev = null; };
  function open() {
    if (root) { close(); return; }
    prev = document.activeElement;
    const b = ctx.browser;
    let rows = []; let idx = 0;
    const list = h('div', { class: 'pal-list', role: 'listbox', id: 'ts-list' });
    const input = h('input', { type: 'text', class: 'pal-input', placeholder: 'Search open tabs by title or address…', 'aria-label': 'Search tabs', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'ts-list', autocomplete: 'off', spellcheck: 'false' });
    const count = h('span', { class: 'muted small', 'aria-live': 'polite' });
    function choose(r) {
      close();
      if (r.kind === 'open') { b.activate(r.id); ctx.go('browse'); }
      else { const res = b.reopenClosed(r.index); if (res.ok) ctx.go('browse'); }
    }
    function line(r, i) {
      const sub = r.url ? hostOf(r.url) + (r.url.length > 60 ? '' : '') : 'Blank tab';
      return h('button', { type: 'button', class: 'pal-item' + (i === idx ? ' on' : ''), role: 'option', 'aria-selected': String(i === idx), id: 'ts-' + i, 'data-kind': r.kind, onClick: () => choose(r), onMouseenter: () => { idx = i; mark(); } },
        icon(r.kind === 'closed' ? 'history' : r.private ? 'lock' : r.pinned ? 'pin' : 'tabs', 16),
        h('span', { class: 'grow', style: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, text: r.title }),
        h('span', { class: 'muted small', style: { maxWidth: '40%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, text: r.active ? 'Current tab' : sub }));
    }
    function draw() {
      const res = b.searchTabs(input.value, { limit: SHOW });
      rows = [...res.open, ...res.closed];
      idx = Math.min(idx, Math.max(0, rows.length - 1));
      list.replaceChildren();
      count.textContent = `${res.totalOpen} open · ${res.totalClosed} recently closed`;
      if (!rows.length) { list.append(h('div', { class: 'pal-empty', text: input.value.trim() ? 'No tabs match your search.' : 'No tabs yet.' })); return; }
      let i = 0;
      if (res.open.length) { list.append(h('div', { class: 'pal-group', text: res.totalOpen > SHOW ? `Open tabs (showing ${SHOW} of ${res.totalOpen}, keep typing to narrow)` : 'Open tabs' })); res.open.forEach((r) => list.append(line(r, i++))); }
      if (res.closed.length) { list.append(h('div', { class: 'pal-group', text: 'Recently closed' })); res.closed.forEach((r) => list.append(line(r, i++))); }
      input.setAttribute('aria-activedescendant', 'ts-' + idx);
    }
    function mark() { list.querySelectorAll('.pal-item').forEach((el, i) => { el.classList.toggle('on', i === idx); el.setAttribute('aria-selected', String(i === idx)); if (i === idx) el.scrollIntoView?.({ block: 'nearest' }); }); input.setAttribute('aria-activedescendant', 'ts-' + idx); }
    input.addEventListener('input', () => { idx = 0; draw(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(rows.length - 1, idx + 1); mark(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); mark(); }
      else if (e.key === 'Enter') { e.preventDefault(); if (rows[idx]) choose(rows[idx]); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    root = h('div', { class: 'pal-scrim', 'data-ui': 'tab-search', onMousedown: (e) => { if (e.target === root) close(); } },
      h('div', { class: 'pal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search tabs' },
        h('div', { class: 'pal-top' }, icon('search', 18), input, h('kbd', { text: 'Esc' })),
        list, h('div', { class: 'pal-foot' }, count)));
    document.body.append(root); draw(); input.focus();
  }
  document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') { e.preventDefault(); open(); } });
  return { open, close };
}
