// Sidebar preferences: layout, collapse state, theme, which destinations show (and in what order), their icons and custom shortcuts.
import { isHttpUrl } from '../shared/url.js';

export const LAYOUTS = [{ id: 'top', label: 'Top bar' }, { id: 'side', label: 'Side panel' }];
export const STYLES = [
  { id: 'glass', label: 'Glass' }, { id: 'solid', label: 'Solid' }, { id: 'accent', label: 'Accent' }, { id: 'minimal', label: 'Minimal' },
];
export const ICON_CHOICES = ['home', 'globe', 'chat', 'bolt', 'flame', 'trophy', 'layers', 'gamepad', 'cloud', 'music', 'film', 'sparkles', 'user', 'settings', 'apps', 'star', 'heart', 'bookmark', 'history', 'tabs', 'download', 'shield', 'wifi', 'controller', 'monitor', 'phone', 'clock', 'external'];
export const MAX_SHORTCUTS = 16;
export const PIN_KINDS = ['link', 'app', 'game', 'bookmark'];
const DEFAULT = { layout: 'top', collapsed: false, style: 'glass', hidden: [], order: [], icons: {}, shortcuts: [], showBookmarks: true, showRecent: true };

export function normalizeSidebar(raw, navIds = []) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const ids = new Set(navIds);
  const seen = new Set();
  const order = [];
  for (const id of Array.isArray(r.order) ? r.order : []) if ((!ids.size || ids.has(id)) && !seen.has(id)) { seen.add(id); order.push(id); }
  for (const id of navIds) if (!seen.has(id)) order.push(id);
  const icons = {};
  for (const [k, v] of Object.entries(r.icons && typeof r.icons === 'object' ? r.icons : {})) if ((!ids.size || ids.has(k)) && ICON_CHOICES.includes(v)) icons[k] = v;
  const shortcuts = [];
  for (const s of Array.isArray(r.shortcuts) ? r.shortcuts : []) {
    if (!s || typeof s.id !== 'string' || typeof s.label !== 'string' || shortcuts.length >= MAX_SHORTCUTS || shortcuts.some((x) => x.id === s.id)) continue;
    const kind = PIN_KINDS.includes(s.kind) ? s.kind : 'link';
    const item = { id: s.id.slice(0, 40), label: s.label.slice(0, 24), kind, url: '', ref: '', icon: ICON_CHOICES.includes(s.icon) ? s.icon : kind === 'game' ? 'gamepad' : 'external' };
    if (kind === 'game') { if (!/^[A-Za-z0-9._-]{1,80}$/.test(String(s.ref ?? ''))) continue; item.ref = String(s.ref); }
    else { if (!isHttpUrl(s.url)) continue; item.url = s.url; }
    shortcuts.push(item);
  }
  return {
    layout: LAYOUTS.some((l) => l.id === r.layout) ? r.layout : DEFAULT.layout,
    collapsed: r.collapsed === true,
    style: STYLES.some((s) => s.id === r.style) ? r.style : DEFAULT.style,
    // never allow every destination to be hidden, and Home plus Settings always stay reachable
    hidden: (Array.isArray(r.hidden) ? r.hidden : []).filter((id, i, a) => (!ids.size || ids.has(id)) && id !== 'home' && id !== 'settings' && a.indexOf(id) === i),
    order, icons, shortcuts,
    showBookmarks: r.showBookmarks !== false,
    showRecent: r.showRecent !== false,
  };
}

export function createSidebar(store, navIds) {
  const KEY = 'sidebar';
  let state = normalizeSidebar(store.get(KEY, null), navIds);
  const listeners = new Set();
  const commit = () => { store.set(KEY, state); listeners.forEach((f) => f(state)); };
  const api = {
    navIds,
    get state() { return JSON.parse(JSON.stringify(state)); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    set(patch) { state = normalizeSidebar({ ...state, ...patch }, navIds); commit(); },
    toggleCollapsed() { api.set({ collapsed: !state.collapsed }); },
    isHidden(id) { return state.hidden.includes(id); },
    setHidden(id, hide) { if (id === 'home' || id === 'settings' || !navIds.includes(id)) return false; api.set({ hidden: hide ? [...state.hidden, id] : state.hidden.filter((x) => x !== id) }); return true; },
    move(id, delta) {
      const i = state.order.indexOf(id); const j = i + delta; if (i < 0 || j < 0 || j >= state.order.length) return false;
      const o = state.order.slice(); o.splice(i, 1); o.splice(j, 0, id); api.set({ order: o }); return true;
    },
    iconFor(id, fallback) { return state.icons[id] || fallback; },
    setIcon(id, name) { if (!navIds.includes(id) || !ICON_CHOICES.includes(name)) return false; api.set({ icons: { ...state.icons, [id]: name } }); return true; },
    clearIcon(id) { const i = { ...state.icons }; delete i[id]; api.set({ icons: i }); },
    addShortcut(label, url, iconName = 'external') {
      const l = String(label ?? '').trim().slice(0, 24); if (!l) return { ok: false, error: 'Give the shortcut a name.' };
      let u = String(url ?? '').trim(); if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
      if (!isHttpUrl(u)) return { ok: false, error: 'Enter a full http or https address.' };
      if (state.shortcuts.length >= MAX_SHORTCUTS) return { ok: false, error: `You can have up to ${MAX_SHORTCUTS} shortcuts.` };
      const s = { id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), label: l, url: new URL(u).href, icon: ICON_CHOICES.includes(iconName) ? iconName : 'external' };
      api.set({ shortcuts: [...state.shortcuts, s] }); return { ok: true, shortcut: s };
    },
    /** Pin an app, game, bookmark or custom link. item: { kind, label, url | ref, icon? } */
    pin(item) {
      const n = normalizeSidebar({ shortcuts: [{ id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), icon: undefined, ...item }] }, navIds).shortcuts[0];
      if (!n) return { ok: false, error: 'That cannot be pinned.' };
      if (state.shortcuts.length >= MAX_SHORTCUTS) return { ok: false, error: `You can pin up to ${MAX_SHORTCUTS} items.` };
      if (state.shortcuts.some((x) => x.kind === n.kind && x.url === n.url && x.ref === n.ref)) return { ok: false, error: 'That is already pinned.' };
      api.set({ shortcuts: [...state.shortcuts, n] }); return { ok: true, pin: n };
    },
    isPinned(kind, key) { return state.shortcuts.some((x) => x.kind === kind && (x.url === key || x.ref === key)); },
    /** Move a pinned item so it ends up at index `to`. */
    movePin(id, to) {
      const from = state.shortcuts.findIndex((x) => x.id === id); if (from < 0 || to < 0 || to >= state.shortcuts.length) return false;
      const l = state.shortcuts.slice(); const [it] = l.splice(from, 1); l.splice(to, 0, it); api.set({ shortcuts: l }); return true;
    },
    removeShortcut(id) { api.set({ shortcuts: state.shortcuts.filter((s) => s.id !== id) }); },
    reset() { state = normalizeSidebar(null, navIds); store.remove(KEY); listeners.forEach((f) => f(state)); },
  };
  return api;
}
