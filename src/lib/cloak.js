// Tab cloak: change how this browser tab is labelled (title + icon), an about:blank launcher and a panic key.
// Presets are neutral (no real brands). Settings live in the store ("cloak.*") so they sync with the account.
export const CLOAK_PRESETS = [
  { id: 'off', label: 'Off (Kuso)', title: '', glyph: '' },
  { id: 'docs', label: 'Documents', title: 'Documents', glyph: '📄' },
  { id: 'notes', label: 'Notes', title: 'Notes', glyph: '📝' },
  { id: 'calc', label: 'Calculator', title: 'Calculator', glyph: '🧮' },
  { id: 'newtab', label: 'New Tab', title: 'New Tab', glyph: '⬜' },
  { id: 'files', label: 'My Files', title: 'My Files', glyph: '📁' },
  { id: 'sheet', label: 'Spreadsheet', title: 'Untitled spreadsheet', glyph: '📊' },
  { id: 'slides', label: 'Slides', title: 'Untitled presentation', glyph: '📽️' },
  { id: 'inbox', label: 'Inbox', title: 'Inbox', glyph: '✉️' },
  { id: 'calendar', label: 'Calendar', title: 'Calendar', glyph: '📅' },
  { id: 'homework', label: 'Homework', title: 'Homework', glyph: '📚' },
  { id: 'study', label: 'Study guide', title: 'Study guide', glyph: '🎓' },
  { id: 'research', label: 'Research', title: 'Research notes', glyph: '🔬' },
  { id: 'dictionary', label: 'Dictionary', title: 'Dictionary', glyph: '📖' },
  { id: 'translate', label: 'Translator', title: 'Translator', glyph: '🌐' },
  { id: 'maps', label: 'Maps', title: 'Maps', glyph: '🗺️' },
  { id: 'weather', label: 'Weather', title: 'Weather', glyph: '⛅' },
  { id: 'photos', label: 'Photos', title: 'Photos', glyph: '🖼️' },
  { id: 'custom', label: 'Custom…', title: '', glyph: '' },
];
export const DEFAULT_PANIC = { key: '`', url: 'https://www.wikipedia.org/' };

const svgIcon = (glyph) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text x="32" y="50" font-size="52" text-anchor="middle">${glyph.replace(/[<>&]/g, '')}</text></svg>`);
export function safeUrl(v) { try { const u = new URL(String(v).trim()); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } }

export function resolveCloak(store) {
  const id = store.get('cloak.preset', 'off');
  const p = CLOAK_PRESETS.find((x) => x.id === id) || CLOAK_PRESETS[0];
  if (p.id === 'off') return null;
  if (p.id === 'custom') {
    const title = String(store.get('cloak.title', '')).trim().slice(0, 60); const glyph = String(store.get('cloak.glyph', '')).trim().slice(0, 4);
    return title || glyph ? { title: title || 'New Tab', icon: glyph ? svgIcon(glyph) : null } : null;
  }
  return { title: p.title, icon: p.icon || (p.glyph ? svgIcon(p.glyph) : null) };
}

export function createCloak(store, { nav = (u) => location.replace(u) } = {}) {
  const iconEl = () => document.querySelector('link[rel="icon"]');
  const original = { icon: iconEl()?.getAttribute('href') || '/img/icon.svg' };
  let obs = null, applying = false, realTitle = document.title, cloaked = false;
  function apply() {
    const c = resolveCloak(store);
    obs?.disconnect(); obs = null;
    const link = iconEl();
    if (!c) { if (link) link.setAttribute('href', original.icon); if (cloaked) document.title = realTitle; cloaked = false; return; }
    if (!cloaked) realTitle = document.title;
    cloaked = true;
    const set = () => { applying = true; if (document.title !== c.title) document.title = c.title; applying = false; };
    set();
    if (link) link.setAttribute('href', c.icon || original.icon);
    const t = document.querySelector('title');
    if (t) { obs = new MutationObserver(() => { if (document.title !== c.title) { realTitle = document.title; set(); } }); obs.observe(t, { childList: true, characterData: true, subtree: true }); }
  }
  function panic() { const u = safeUrl(store.get('cloak.panicUrl', DEFAULT_PANIC.url)) || DEFAULT_PANIC.url; nav(u); }
  function onKey(e) {
    if (store.get('cloak.panicOn', false) !== true) return;
    const tag = (e.target?.tagName || '').toLowerCase(); if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
    const key = String(store.get('cloak.panicKey', DEFAULT_PANIC.key)); if (e.key === key && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); panic(); }
  }
  // Keys pressed while a game, custom page or proxied site has focus never reach this page, so those are picked up too:
  // games and custom pages send a message, and frames that share Kuso's origin (the web proxy) get the same listener attached.
  const fromChildFrame = (w) => [...document.querySelectorAll('iframe')].some((f) => f.contentWindow === w);
  function onMessage(e) { const d = e.data; if (d && d.kusoKey === 1 && typeof d.key === 'string' && fromChildFrame(e.source)) onKey({ key: d.key, target: null, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {} }); }
  const watched = new WeakSet();
  function onFrameLoad(e) {
    const f = e.target; if (!f || f.tagName !== 'IFRAME') return;
    try { const w = f.contentWindow; if (w && w.document && !watched.has(w.document)) { watched.add(w.document); w.addEventListener('keydown', onKey, true); } } catch { /* another origin: nothing to attach to */ }
  }
  window.addEventListener('message', onMessage); document.addEventListener('load', onFrameLoad, true);
  /** Opens an about:blank tab that shows Kuso in a full-page frame. Returns false if the browser blocked the popup. */
  function openBlank() {
    const w = window.open('about:blank', '_blank'); if (!w) return false;
    const d = w.document; d.title = resolveCloak(store)?.title || 'New Tab';
    const f = d.createElement('iframe'); f.src = location.origin + '/?launcher=1'; f.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0'; f.allow = 'fullscreen; autoplay; gamepad; clipboard-write';
    d.body.style.margin = '0'; d.body.append(f);
    return true;
  }
  document.addEventListener('keydown', onKey, true);
  apply(); const unsub = store.subscribe('*', (k) => { if (typeof k === 'string' && k.startsWith('cloak.')) apply(); });
  return { apply, panic, openBlank, destroy() { document.removeEventListener('keydown', onKey, true); window.removeEventListener('message', onMessage); document.removeEventListener('load', onFrameLoad, true); obs?.disconnect(); unsub?.(); } };
}

/** Adds the cloaks you dropped into custom/cloak (just before "Custom…"). Safe to call twice. */
export function addCustomCloaks(list) {
  const at = CLOAK_PRESETS.findIndex((p) => p.id === 'custom');
  for (const c of Array.isArray(list) ? list : []) {
    if (!c || typeof c.id !== 'string' || CLOAK_PRESETS.some((p) => p.id === c.id)) continue;
    CLOAK_PRESETS.splice(at < 0 ? CLOAK_PRESETS.length : CLOAK_PRESETS.findIndex((p) => p.id === 'custom'), 0, { id: c.id, label: String(c.label || c.title).slice(0, 60), title: String(c.title || '').slice(0, 60), glyph: String(c.glyph || ''), icon: typeof c.icon === 'string' ? c.icon : undefined });
  }
}
