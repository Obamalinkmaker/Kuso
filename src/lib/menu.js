// Small popup menu used for context menus and toolbar menus.
// items: [{ label, icon, onClick, disabled, checked, danger, swatch, header, separator }]
import { h } from './dom.js';
import { icon } from './icons.js';

let open = null;
export function closeMenu() { if (open) { open.close(); open = null; } }

export function openMenu(items, { anchor, x, y, label = 'Menu' } = {}) {
  closeMenu();
  const menu = h('div', { class: 'popmenu', role: 'menu', 'aria-label': label });
  const buttons = [];
  for (const it of items) {
    if (!it) continue;
    if (it.separator) { menu.append(h('div', { class: 'sep', role: 'separator' })); continue; }
    if (it.header) { menu.append(h('div', { class: 'hdr', text: it.header })); continue; }
    const b = h('button', { class: 'mi' + (it.danger ? ' danger' : ''), type: 'button', role: it.checked !== undefined ? 'menuitemcheckbox' : 'menuitem', 'aria-checked': it.checked === undefined ? undefined : String(!!it.checked), disabled: it.disabled || undefined,
      onClick: (e) => { e.stopPropagation(); closeMenu(); it.onClick?.(); } },
      it.swatch ? h('i', { class: 'swatch', style: { background: it.swatch }, 'aria-hidden': 'true' }) : it.icon ? icon(it.icon, 16) : h('span', { class: 'ph', 'aria-hidden': 'true' }),
      h('span', { class: 'lbl', text: it.label }), it.checked ? icon('check', 14) : null);
    buttons.push(b); menu.append(b);
  }
  document.body.append(menu);
  const r = anchor?.getBoundingClientRect?.();
  const w = menu.offsetWidth, hgt = menu.offsetHeight;
  let left = x ?? (r ? r.left : 8), top = y ?? (r ? r.bottom + 4 : 8);
  if (left + w > window.innerWidth - 8) left = Math.max(8, window.innerWidth - w - 8);
  if (top + hgt > window.innerHeight - 8) top = Math.max(8, (r && y === undefined ? r.top - hgt - 4 : window.innerHeight - hgt - 8));
  menu.style.left = left + 'px'; menu.style.top = top + 'px';
  const outside = (e) => { if (!menu.contains(e.target)) closeMenu(); };
  const key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeMenu(); anchor?.focus?.(); return; }
    const enabled = buttons.filter((b) => !b.disabled); const i = enabled.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); enabled[(i + 1) % enabled.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); enabled[(i - 1 + enabled.length) % enabled.length]?.focus(); }
    else if (e.key === 'Tab') closeMenu();
  };
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', key, true); }, 0);
  window.addEventListener('resize', closeMenu, { once: true });
  open = { close() { menu.remove(); document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', key, true); } };
  buttons.find((b) => !b.disabled)?.focus();
  return menu;
}

/** Opens a menu on right-click, and on a long press for touch screens. */
export function contextMenu(el, build) {
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); openMenu(build(), { x: e.clientX, y: e.clientY }); });
  let timer = null;
  el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; const { clientX, clientY } = e; timer = setTimeout(() => openMenu(build(), { x: clientX, y: clientY }), 550); });
  for (const t of ['pointerup', 'pointercancel', 'pointermove']) el.addEventListener(t, () => clearTimeout(timer));
}
