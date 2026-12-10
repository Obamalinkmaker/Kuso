// Browser state: unlimited tabs with per-tab history, pinned tabs, tab groups, private tabs, recently closed tabs,
// bookmarks with folders, searchable history, per-site permissions and per-tab desktop/mobile view.
// Everything is local to this device. A web page cannot read the user's real browser history.
import { isHttpUrl, hostOf } from '../shared/url.js';

const MAX_HISTORY = 2000;
const MAX_CLOSED = 25;
const MAX_BOOKMARKS = 2000;
const MAX_SESSIONS = 20;
export const GROUP_COLORS = ['#8b5cf6', '#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#ec4899', '#14b8a6', '#94a3b8'];
export const PERMISSIONS = [
  { id: 'camera', label: 'Camera', allow: 'camera' },
  { id: 'microphone', label: 'Microphone', allow: 'microphone' },
  { id: 'geolocation', label: 'Location', allow: 'geolocation' },
  { id: 'clipboard', label: 'Clipboard', allow: 'clipboard-read; clipboard-write' },
  { id: 'fullscreen', label: 'Fullscreen', allow: 'fullscreen', default: true },
  { id: 'autoplay', label: 'Autoplay media', allow: 'autoplay', default: true },
  { id: 'popups', label: 'Pop-ups and new windows', sandbox: 'allow-popups allow-popups-to-escape-sandbox', default: true },
  { id: 'forms', label: 'Forms', sandbox: 'allow-forms', default: true },
  { id: 'pointerlock', label: 'Pointer lock (games)', sandbox: 'allow-pointer-lock', default: true },
];

let seq = 0;
const newId = (p = '') => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;
const blankTab = (extra = {}) => ({ id: newId(), title: '', stack: [''], index: 0, pinned: false, group: null, private: false, view: 'desktop', ...extra });
const cleanTab = (t) => ({
  id: String(t.id), title: String(t.title || '').slice(0, 80),
  stack: t.stack.filter((u) => u === '' || isHttpUrl(u)).slice(-100), index: 0,
  pinned: !!t.pinned, group: typeof t.group === 'string' ? t.group : null, private: !!t.private, view: t.view === 'mobile' ? 'mobile' : 'desktop', custom: t.custom === true,
});

export function createBrowserModel(store) {
  const loadState = () => {
    const s = store.get('session', null);
    const groups = Array.isArray(s?.groups) ? s.groups.filter((g) => g && typeof g.id === 'string').map((g) => ({ id: g.id, name: String(g.name || '').slice(0, 30), color: GROUP_COLORS.includes(g.color) ? g.color : GROUP_COLORS[0], collapsed: !!g.collapsed })) : [];
    if (s && Array.isArray(s.tabs) && s.tabs.length) {
      const tabs = s.tabs.filter((t) => t && typeof t.id === 'string' && Array.isArray(t.stack) && !t.private).map((t) => {
        const c = cleanTab(t); if (!c.stack.length) c.stack.push(''); const removed = t.stack.length - c.stack.length; c.index = Math.min(Math.max(0, (t.index | 0) - Math.max(0, removed)), Math.max(0, c.stack.length - 1)); return c;
      });
      if (tabs.length) {
        for (const t of tabs) if (t.group && !groups.some((g) => g.id === t.group)) t.group = null;
        return { tabs, groups, active: tabs.some((t) => t.id === s.active) ? s.active : tabs[0].id };
      }
    }
    const t = blankTab();
    return { tabs: [t], groups: [], active: t.id };
  };
  const state = loadState();
  const listeners = new Set();
  const arr = (k) => { const v = store.get(k, []); return Array.isArray(v) ? v : []; };
  const obj = (k) => { const v = store.get(k, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
  const closedList = () => arr('tabs.closed').filter((c) => c && Array.isArray(c.stack));
  const save = () => {
    const persist = state.tabs.filter((t) => !t.private);
    const active = persist.some((t) => t.id === state.active) ? state.active : persist[0]?.id;
    store.set('session', { tabs: persist, groups: state.groups, active });
    listeners.forEach((fn) => fn());
  };
  const find = (id) => state.tabs.find((t) => t.id === id);
  /** Keeps pinned tabs first and tabs of one group side by side (the order within each block is preserved). */
  function normalise() {
    const pinned = state.tabs.filter((t) => t.pinned);
    const rest = state.tabs.filter((t) => !t.pinned);
    const out = []; const placed = new Set();
    for (const t of rest) {
      if (placed.has(t.id)) continue;
      if (t.group) { for (const m of rest) if (m.group === t.group && !placed.has(m.id)) { out.push(m); placed.add(m.id); } }
      else { out.push(t); placed.add(t.id); }
    }
    for (const t of pinned) t.group = null; // pinned tabs are never grouped
    state.tabs = [...pinned, ...out];
  }
  const dropEmptyGroups = () => { state.groups = state.groups.filter((g) => state.tabs.some((t) => t.group === g.id)); };
  const remember = (t) => {
    if (t.private || (!t.stack[t.index] && t.stack.length <= 1)) return; // private and blank tabs are not remembered
    const list = closedList(); list.unshift({ title: t.title, stack: t.stack, index: t.index, pinned: t.pinned, view: t.view, custom: !!t.custom, closedAt: Date.now() });
    store.set('tabs.closed', list.slice(0, MAX_CLOSED));
  };

  const model = {
    get tabs() { return state.tabs; },
    get groups() { return state.groups; },
    get activeId() { return state.active; },
    get active() { return state.tabs.find((t) => t.id === state.active); },
    tab: find,
    urlOf(tab) { return tab.stack[tab.index] || ''; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    // ---- tabs (there is no limit on how many can be open) ----
    openTab(url = '', opts = {}) {
      if (url && !isHttpUrl(url)) return { ok: false, error: 'Only http and https addresses can be opened.' };
      const tab = blankTab({ stack: [url], private: !!opts.private, group: opts.group || null, view: opts.view === 'mobile' ? 'mobile' : 'desktop' });
      if (url) tab.title = hostOf(url);
      const after = opts.afterActive ? state.tabs.findIndex((t) => t.id === state.active) : -1;
      if (after >= 0) state.tabs.splice(after + 1, 0, tab); else state.tabs.push(tab);
      state.active = tab.id; normalise(); save();
      return { ok: true, tab };
    },
    closeTab(id) {
      const i = state.tabs.findIndex((t) => t.id === id);
      if (i < 0) return;
      remember(state.tabs[i]);
      state.tabs.splice(i, 1);
      if (!state.tabs.length) state.tabs.push(blankTab());
      if (state.active === id) state.active = state.tabs[Math.min(i, state.tabs.length - 1)].id;
      dropEmptyGroups(); save();
    },
    closeOthers(id) { for (const t of [...state.tabs]) if (t.id !== id && !t.pinned) { remember(t); state.tabs.splice(state.tabs.indexOf(t), 1); } if (state.tabs.some((t) => t.id === id)) state.active = id; dropEmptyGroups(); save(); },
    closeAll({ keepPinned = true } = {}) { for (const t of [...state.tabs]) if (!(keepPinned && t.pinned)) { remember(t); state.tabs.splice(state.tabs.indexOf(t), 1); } if (!state.tabs.length) state.tabs.push(blankTab()); state.active = state.tabs[0].id; dropEmptyGroups(); save(); },
    activate(id) { if (find(id)) { state.active = id; const t = find(id); const g = state.groups.find((x) => x.id === t.group); if (g?.collapsed) g.collapsed = false; save(); } },
    duplicate(id) { const t = find(id); if (!t) return null; const c = { ...t, id: newId(), stack: [...t.stack], pinned: false }; state.tabs.splice(state.tabs.indexOf(t) + 1, 0, c); state.active = c.id; normalise(); save(); return c; },
    navigate(id, url) {
      const t = find(id);
      if (!t) return { ok: false, error: 'Tab not found.' };
      if (url && !isHttpUrl(url)) return { ok: false, error: 'Only http and https addresses can be opened.' };
      t.stack = t.stack.slice(0, t.index + 1);
      if (t.stack[t.index] !== url) { t.stack.push(url); t.index = t.stack.length - 1; }
      if (t.stack.length > 100) { t.stack.shift(); t.index--; }
      if (!t.custom) t.title = url ? hostOf(url) : '';
      save();
      return { ok: true };
    },
    canBack(t = model.active) { return t.index > 0; },
    canForward(t = model.active) { return t.index < t.stack.length - 1; },
    back() { const t = model.active; if (model.canBack(t)) { t.index--; if (!t.custom) t.title = hostOf(model.urlOf(t)); save(); } },
    forward() { const t = model.active; if (model.canForward(t)) { t.index++; if (!t.custom) t.title = hostOf(model.urlOf(t)); save(); } },
    setTitle(id, title) { const t = find(id); if (t && title && !t.custom) { t.title = String(title).slice(0, 80); save(); } },
    setView(id, view) { const t = find(id); if (t) { t.view = view === 'mobile' ? 'mobile' : 'desktop'; save(); } },

    // ---- pinned tabs ----
    pin(id) { const t = find(id); if (t) { t.pinned = true; t.group = null; normalise(); dropEmptyGroups(); save(); } },
    unpin(id) { const t = find(id); if (t) { t.pinned = false; normalise(); save(); } },

    // ---- drag-and-drop / reordering. `to` is the index the tab should end up at ----
    moveTab(id, to) {
      const from = state.tabs.findIndex((t) => t.id === id);
      if (from < 0 || to < 0 || to >= state.tabs.length) return false;
      const t = state.tabs[from];
      const [it] = state.tabs.splice(from, 1);
      const lastPinned = state.tabs.reduce((n, x, i) => (x.pinned ? i + 1 : n), 0);
      let target = Math.min(to, state.tabs.length);
      if (t.pinned) target = Math.min(target, lastPinned); else target = Math.max(target, lastPinned);
      // dropping next to a grouped tab joins that group; dropping between blocks leaves any group
      const left = state.tabs[target - 1], right = state.tabs[target];
      if (!t.pinned) it.group = left && right && left.group && left.group === right.group ? left.group : (it.group && ((left && left.group === it.group) || (right && right.group === it.group)) ? it.group : null);
      state.tabs.splice(target, 0, it);
      normalise(); dropEmptyGroups(); save();
      return true;
    },
    moveBy(id, delta) { const i = state.tabs.findIndex((t) => t.id === id); return i < 0 ? false : model.moveTab(id, Math.min(state.tabs.length - 1, Math.max(0, i + delta))); },

    // ---- tab groups ----
    createGroup(name, tabIds = [], color) {
      const ids = tabIds.filter((id) => find(id) && !find(id).pinned);
      const g = { id: newId('g'), name: String(name || '').trim().slice(0, 30), color: GROUP_COLORS.includes(color) ? color : GROUP_COLORS[state.groups.length % GROUP_COLORS.length], collapsed: false };
      state.groups.push(g); for (const id of ids) find(id).group = g.id;
      normalise(); dropEmptyGroups(); save();
      return g;
    },
    addToGroup(tabId, groupId) { const t = find(tabId); if (t && !t.pinned && state.groups.some((g) => g.id === groupId)) { t.group = groupId; normalise(); dropEmptyGroups(); save(); return true; } return false; },
    removeFromGroup(tabId) { const t = find(tabId); if (t) { t.group = null; normalise(); dropEmptyGroups(); save(); } },
    renameGroup(id, name) { const g = state.groups.find((x) => x.id === id); if (g) { g.name = String(name || '').trim().slice(0, 30); save(); } },
    setGroupColor(id, color) { const g = state.groups.find((x) => x.id === id); if (g && GROUP_COLORS.includes(color)) { g.color = color; save(); } },
    toggleGroup(id) { const g = state.groups.find((x) => x.id === id); if (g) { g.collapsed = !g.collapsed; if (g.collapsed && find(state.active)?.group === id) { const other = state.tabs.find((t) => t.group !== id); if (other) state.active = other.id; } save(); } },
    ungroup(id) { for (const t of state.tabs) if (t.group === id) t.group = null; state.groups = state.groups.filter((g) => g.id !== id); save(); },
    closeGroup(id) { for (const t of [...state.tabs]) if (t.group === id) { remember(t); state.tabs.splice(state.tabs.indexOf(t), 1); } if (!state.tabs.length) state.tabs.push(blankTab()); if (!find(state.active)) state.active = state.tabs[0].id; state.groups = state.groups.filter((g) => g.id !== id); save(); },

    // ---- recently closed ----
    closedTabs: closedList,
    reopenClosed(i = 0) {
      const list = closedList(); const c = list[i];
      if (!c) return { ok: false, error: 'No recently closed tabs.' };
      list.splice(i, 1); store.set('tabs.closed', list);
      const tab = blankTab({ title: c.title, stack: c.stack, index: Math.min(c.index | 0, c.stack.length - 1), pinned: !!c.pinned, view: c.view, custom: c.custom === true });
      state.tabs.push(tab); state.active = tab.id; normalise(); save();
      return { ok: true, tab };
    },
    clearClosed() { store.set('tabs.closed', []); listeners.forEach((fn) => fn()); },


    // ---- rename a tab (a custom name sticks while you browse; an empty name goes back to the page's own) ----
    rename(id, name) {
      const t = find(id); if (!t) return { ok: false, error: 'Tab not found.' };
      const n = String(name ?? '').trim().slice(0, 40);
      if (!n) { t.custom = false; t.title = model.urlOf(t) ? hostOf(model.urlOf(t)) : ''; } else { t.custom = true; t.title = n; }
      save(); return { ok: true };
    },

    // ---- saved sessions: named snapshots of the open (non-private) tabs and groups, kept in your settings and synced with your account ----
    sessions() { return arr('browser.sessions').filter((x) => x && typeof x.id === 'string' && Array.isArray(x.tabs)); },
    saveSession(name) {
      const n = String(name ?? '').trim().slice(0, 40); if (!n) return { ok: false, error: 'Give the session a name.' };
      const tabs = state.tabs.filter((t) => !t.private && (t.stack[t.index] || '')).map((t) => ({ ...cleanTab(t), index: Math.min(t.index, 99) }));
      if (!tabs.length) return { ok: false, error: 'Open at least one page before saving a session.' };
      const list = model.sessions(); if (list.length >= MAX_SESSIONS) return { ok: false, error: `You can keep up to ${MAX_SESSIONS} saved sessions. Delete one first.` };
      const used = new Set(tabs.map((t) => t.group).filter(Boolean));
      const entry = { id: newId('s'), name: n, savedAt: Date.now(), active: tabs.some((t) => t.id === state.active) ? state.active : tabs[0].id, tabs, groups: state.groups.filter((g) => used.has(g.id)).map((g) => ({ ...g })) };
      store.set('browser.sessions', [entry, ...list]); listeners.forEach((fn) => fn()); return { ok: true, session: entry };
    },
    renameSession(id, name) { const n = String(name ?? '').trim().slice(0, 40); if (!n) return { ok: false, error: 'Give the session a name.' }; store.set('browser.sessions', model.sessions().map((x) => (x.id === id ? { ...x, name: n } : x))); return { ok: true }; },
    deleteSession(id) { store.set('browser.sessions', model.sessions().filter((x) => x.id !== id)); listeners.forEach((fn) => fn()); },
    /** mode "replace" closes the current tabs (they go to Recently closed); "add" keeps them and opens the session's tabs after them. */
    restoreSession(id, { mode = 'add' } = {}) {
      const s = model.sessions().find((x) => x.id === id); if (!s) return { ok: false, error: 'Session not found.' };
      if (mode === 'replace') for (const t of [...state.tabs]) { remember(t); }
      const idMap = new Map(); const gMap = new Map();
      const groups = (s.groups || []).map((g) => { const ng = { id: newId('g'), name: String(g.name || '').slice(0, 30), color: GROUP_COLORS.includes(g.color) ? g.color : GROUP_COLORS[0], collapsed: false }; gMap.set(g.id, ng.id); return ng; });
      const tabs = s.tabs.filter((t) => t && Array.isArray(t.stack)).map((t) => { const c = cleanTab(t); c.id = newId(); c.index = Math.min(Math.max(0, t.index | 0), Math.max(0, c.stack.length - 1)); c.group = t.group && gMap.has(t.group) ? gMap.get(t.group) : null; idMap.set(t.id, c.id); return c; });
      if (!tabs.length) return { ok: false, error: 'That session has no tabs.' };
      state.tabs = mode === 'replace' ? tabs : [...state.tabs.filter((t) => t.private || t.stack[t.index]), ...tabs];
      state.groups = mode === 'replace' ? groups : [...state.groups, ...groups];
      state.active = idMap.get(s.active) || tabs[0].id;
      normalise(); dropEmptyGroups(); save(); return { ok: true, count: tabs.length };
    },

    // ---- tab search: matches the title, the address and the host of every open tab (and, separately, recently closed ones) ----
    searchTabs(q, { limit = 50 } = {}) {
      const terms = String(q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const score = (title, url) => {
        const ti = String(title || '').toLowerCase(); const u = String(url || '').toLowerCase(); let sc = 0;
        for (const w of terms) { const a = ti.indexOf(w); const b2 = u.indexOf(w); if (a < 0 && b2 < 0) return -1; sc += (a === 0 ? 3 : a > 0 ? 2 : 0) + (b2 >= 0 ? 1 : 0); }
        return sc;
      };
      const open = []; const closed = [];
      state.tabs.forEach((t, i) => { const url = model.urlOf(t); const sc = terms.length ? score(t.title || hostOf(url), url) : 0; if (sc >= 0) open.push({ kind: 'open', id: t.id, title: t.title || (url ? hostOf(url) : 'New tab'), url, pinned: t.pinned, private: t.private, active: t.id === state.active, order: i, score: sc }); });
      closedList().forEach((c, i) => { const url = c.stack[c.index] || ''; const sc = terms.length ? score(c.title || hostOf(url), url) : 0; if (sc >= 0) closed.push({ kind: 'closed', index: i, title: c.title || (url ? hostOf(url) : 'Closed tab'), url, closedAt: c.closedAt, score: sc }); });
      open.sort((a, b2) => b2.score - a.score || a.order - b2.order);
      return { open: open.slice(0, limit), closed: closed.slice(0, limit), totalOpen: open.length, totalClosed: closed.length };
    },

    // ---- bookmarks (with folders) ----
    bookmarks() { return arr('bookmarks'); },
    folders() { return arr('bookmarks.folders'); },
    isBookmarked(url) { return model.bookmarks().some((b) => b.url === url); },
    toggleBookmark(url, title, folder = '') {
      if (!isHttpUrl(url)) return { ok: false, error: 'Open a page first.' };
      const list = model.bookmarks();
      const i = list.findIndex((b) => b.url === url);
      if (i >= 0) { list.splice(i, 1); store.set('bookmarks', list); return { ok: true, added: false }; }
      if (list.length >= MAX_BOOKMARKS) return { ok: false, error: `Bookmark limit reached (${MAX_BOOKMARKS}).` };
      list.unshift({ url, title: String(title || hostOf(url)).slice(0, 80), added: Date.now(), folder: model.folders().includes(folder) ? folder : '' });
      store.set('bookmarks', list);
      return { ok: true, added: true };
    },
    removeBookmark(url) { store.set('bookmarks', model.bookmarks().filter((b) => b.url !== url)); },
    editBookmark(url, { title, newUrl, folder }) {
      const list = model.bookmarks(); const b = list.find((x) => x.url === url);
      if (!b) return { ok: false, error: 'Bookmark not found.' };
      if (newUrl !== undefined && newUrl !== url) { if (!isHttpUrl(newUrl)) return { ok: false, error: 'Enter a valid http or https address.' }; if (list.some((x) => x.url === newUrl)) return { ok: false, error: 'You already have a bookmark for that address.' }; b.url = newUrl; }
      if (title !== undefined) b.title = String(title).trim().slice(0, 80) || hostOf(b.url);
      if (folder !== undefined) b.folder = model.folders().includes(folder) ? folder : '';
      store.set('bookmarks', list); return { ok: true };
    },
    addFolder(name) {
      const n = String(name || '').trim().slice(0, 30);
      if (!n) return { ok: false, error: 'Give the folder a name.' };
      const f = model.folders(); if (f.some((x) => x.toLowerCase() === n.toLowerCase())) return { ok: false, error: 'That folder already exists.' };
      store.set('bookmarks.folders', [...f, n]); return { ok: true, name: n };
    },
    removeFolder(name, { deleteBookmarks = false } = {}) {
      store.set('bookmarks.folders', model.folders().filter((f) => f !== name));
      store.set('bookmarks', deleteBookmarks ? model.bookmarks().filter((b) => b.folder !== name) : model.bookmarks().map((b) => (b.folder === name ? { ...b, folder: '' } : b)));
    },
    renameFolder(name, next) {
      const n = String(next || '').trim().slice(0, 30);
      if (!n) return { ok: false, error: 'Give the folder a name.' };
      if (model.folders().some((f) => f.toLowerCase() === n.toLowerCase() && f !== name)) return { ok: false, error: 'That folder already exists.' };
      store.set('bookmarks.folders', model.folders().map((f) => (f === name ? n : f)));
      store.set('bookmarks', model.bookmarks().map((b) => (b.folder === name ? { ...b, folder: n } : b))); return { ok: true };
    },
    searchBookmarks(q) { const s = String(q || '').toLowerCase().trim(); return model.bookmarks().filter((b) => !s || (b.title + ' ' + b.url).toLowerCase().includes(s)); },
    exportBookmarks() { return { app: 'kuso-bookmarks', version: 1, folders: model.folders(), bookmarks: model.bookmarks() }; },
    importBookmarks(data) {
      const arr = Array.isArray(data) ? data : data?.bookmarks;
      if (!Array.isArray(arr)) return { ok: false, error: 'That file does not contain bookmarks.' };
      const list = model.bookmarks(); let added = 0;
      const folders = new Set(model.folders()); for (const f of data?.folders || []) if (typeof f === 'string' && f.trim()) folders.add(f.trim().slice(0, 30));
      for (const b of arr) { if (!b || !isHttpUrl(b.url) || list.some((x) => x.url === b.url) || list.length >= MAX_BOOKMARKS) continue; list.push({ url: b.url, title: String(b.title || hostOf(b.url)).slice(0, 80), added: Number(b.added) || Date.now(), folder: folders.has(b.folder) ? b.folder : '' }); added++; }
      store.set('bookmarks', list); store.set('bookmarks.folders', [...folders]); return { ok: true, added };
    },

    // ---- history ----
    history() { return arr('history'); },
    record(url, title, { private: isPrivate = false } = {}) {
      if (isPrivate || !isHttpUrl(url) || store.get('settings.recordHistory', true) === false) return;
      const list = model.history().filter((h) => h.url !== url);
      list.unshift({ url, title: String(title || hostOf(url)).slice(0, 80), ts: Date.now() });
      store.set('history', list.slice(0, MAX_HISTORY));
    },
    removeHistory(url) { store.set('history', model.history().filter((h) => h.url !== url)); },
    clearHistory(sinceMs = 0) { store.set('history', sinceMs ? model.history().filter((h) => h.ts < Date.now() - sinceMs) : []); },
    searchHistory(q) { const s = String(q || '').toLowerCase().trim(); return model.history().filter((h) => !s || (h.title + ' ' + h.url).toLowerCase().includes(s)); },
    recent(n = 8) { return model.history().slice(0, n); },
    /** Local suggestions from the user's own bookmarks and history (no network provider is used). */
    suggest(query, n = 6) {
      const q = String(query || '').trim().toLowerCase();
      if (q.length < 2) return [];
      const seen = new Set(); const out = [];
      for (const e of [...model.bookmarks().map((b) => ({ ...b, kind: 'bookmark' })), ...model.history().map((h) => ({ ...h, kind: 'history' }))]) {
        if (seen.has(e.url)) continue;
        if ((e.title + ' ' + e.url).toLowerCase().includes(q)) { seen.add(e.url); out.push(e); }
        if (out.length >= n) break;
      }
      return out;
    },

    // ---- website permissions (applied to the page frame: Permissions-Policy `allow` + sandbox flags) ----
    permissions(host) { return { ...Object.fromEntries(PERMISSIONS.map((p) => [p.id, !!p.default])), ...(obj('site.permissions')[host] || {}) }; },
    setPermission(host, id, allowed) {
      if (!host || !PERMISSIONS.some((p) => p.id === id)) return false;
      const all = obj('site.permissions');
      all[host] = { ...(all[host] || {}), [id]: !!allowed };
      store.set('site.permissions', all); return true;
    },
    resetPermissions(host) { const all = obj('site.permissions'); delete all[host]; store.set('site.permissions', all); },
    permissionSites() { return Object.keys(obj('site.permissions')); },
    /** Frame attributes for a page: only what the user (or the safe defaults) allows. */
    frameAttrs(url) {
      const perms = model.permissions(hostOf(url));
      const allow = []; const sandbox = ['allow-scripts', 'allow-same-origin', 'allow-presentation'];
      for (const p of PERMISSIONS) if (perms[p.id]) { if (p.allow) allow.push(p.allow.split('; ').map((x) => x).join('; ')); if (p.sandbox) sandbox.push(...p.sandbox.split(' ')); }
      return { allow: allow.join('; '), sandbox: sandbox.join(' ') };
    },
  };
  return model;
}
