// Search engines: the built-in list plus the user's own (a template with %s where the query goes).
import { SEARCH_ENGINES, BUILTIN_SHORTCUTS, isHttpUrl, hostOf } from '../shared/url.js';

export function validateTemplate(t) {
  const s = String(t ?? '').trim();
  if (!s.includes('%s')) return { ok: false, error: 'The address must contain %s where the search words go, e.g. https://example.com/search?q=%s' };
  if ((s.match(/%s/g) || []).length > 1) return { ok: false, error: 'Use %s only once.' };
  if (!isHttpUrl(s.replace('%s', 'test'))) return { ok: false, error: 'Enter a full http or https address.' };
  return { ok: true, template: s };
}

export function createEngines(store) {
  const customs = () => (store.get('search.engines', []) || []).filter((e) => e && typeof e.id === 'string' && validateTemplate(e.template).ok);
  const customShortcuts = () => (store.get('search.shortcuts', []) || []).filter((x) => x && /^[a-z0-9]{1,12}$/.test(String(x.key)) && validateTemplate(x.template).ok);
  const api = {
    /** keyword -> template, built-ins first then the user's own (which can override a built-in). */
    shortcuts() { return Object.fromEntries([...Object.entries(BUILTIN_SHORTCUTS), ...customShortcuts().map((x) => [x.key, x.template])]); },
    customShortcuts,
    addShortcut(key, template) {
      const k = String(key ?? '').trim().toLowerCase(); if (!/^[a-z0-9]{1,12}$/.test(k)) return { ok: false, error: 'Use 1–12 letters or numbers for the keyword.' };
      const v = validateTemplate(template); if (!v.ok) return v;
      store.set('search.shortcuts', [...customShortcuts().filter((x) => x.key !== k), { key: k, template: v.template }]); return { ok: true };
    },
    removeShortcut(key) { store.set('search.shortcuts', customShortcuts().filter((x) => x.key !== key)); },
    list() { return [...SEARCH_ENGINES.map((e) => ({ ...e, builtin: true })), ...customs().map((e) => ({ ...e, builtin: false }))]; },
    defaultId() { const s = store.get('settings.search', null) || { id: SEARCH_ENGINES[0].id }; return api.list().some((e) => e.id === s.id) ? s.id : (s.id === 'custom' && s.custom && validateTemplate(s.custom).ok ? 'custom' : SEARCH_ENGINES[0].id); },
    template() {
      const s = store.get('settings.search', null) || { id: SEARCH_ENGINES[0].id, custom: '' };
      if (s.id === 'custom' && s.custom && validateTemplate(s.custom).ok) return s.custom; // older single custom engine
      return (api.list().find((e) => e.id === s.id) || SEARCH_ENGINES[0]).template;
    },
    /** The home page can use its own engine; '' means "same as the default". */
    homeId() { const id = store.get('settings.homeSearch', ''); return typeof id === 'string' && api.list().some((e) => e.id === id) ? id : ''; },
    homeTemplate() { const id = api.homeId(); return id ? api.list().find((e) => e.id === id).template : api.template(); },
    setHome(id) { if (id && !api.list().some((e) => e.id === id)) return false; store.set('settings.homeSearch', id || ''); return true; },
    setDefault(id) { if (!api.list().some((e) => e.id === id)) return false; store.set('settings.search', { ...store.get('settings.search', {}), id }); return true; },
    add(name, template) {
      const n = String(name ?? '').trim().slice(0, 24); if (!n) return { ok: false, error: 'Give the search engine a name.' };
      const v = validateTemplate(template); if (!v.ok) return v;
      if (api.list().some((e) => e.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: 'A search engine with that name already exists.' };
      const engine = { id: 'c-' + Date.now().toString(36) + Math.floor(Math.random() * 1e3).toString(36), name: n, template: v.template };
      store.set('search.engines', [...customs(), engine]); return { ok: true, engine };
    },
    edit(id, name, template) {
      const list = customs(); const e = list.find((x) => x.id === id); if (!e) return { ok: false, error: 'Search engine not found.' };
      const v = validateTemplate(template); if (!v.ok) return v;
      const n = String(name ?? '').trim().slice(0, 24); if (!n) return { ok: false, error: 'Give the search engine a name.' };
      e.name = n; e.template = v.template; store.set('search.engines', list); return { ok: true };
    },
    remove(id) {
      store.set('search.engines', customs().filter((e) => e.id !== id));
      if (store.get('settings.homeSearch', '') === id) store.set('settings.homeSearch', '');
      if (store.get('settings.search', {}).id === id) store.set('settings.search', { ...store.get('settings.search', {}), id: SEARCH_ENGINES[0].id });
    },
    hostOf,
  };
  return api;
}
