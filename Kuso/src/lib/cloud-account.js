// Server-backed account: log in anywhere and your Kuso data (favorites, apps, bookmarks, settings, theme...) follows you.
// Local data is saved to the account a moment after every change.
const EXCLUDED = (k) => k === 'accounts' || k.startsWith('account.') || k === 'music.lib';
const KEY_RE = /^[a-z0-9._-]{1,48}$/i;

export function createCloudAccount(store, api, { debounceMs = 1500 } = {}) {
  let name = null; let proxyOk = false; let open = false;
  let applying = false;
  let timer = null;
  let lastError = '';
  const subs = new Set();
  let markReady; const ready = new Promise((res) => { markReady = res; });
  const emit = () => subs.forEach((fn) => fn());

  const snapshot = () => { const d = {}; for (const k of store.keys()) if (!EXCLUDED(k)) d[k] = store.get(k); return d; };
  function applyRemote(data) {
    let changed = false; applying = true;
    try {
      for (const [k, v] of Object.entries(data || {})) {
        if (!KEY_RE.test(k) || EXCLUDED(k)) continue;
        if (JSON.stringify(store.get(k)) !== JSON.stringify(v)) { store.set(k, v); changed = true; }
      }
    } finally { applying = false; }
    return changed;
  }
  async function flush() {
    clearTimeout(timer); timer = null;
    if (!name) return { ok: false };
    const r = await api('/api/account', { method: 'POST', body: { action: 'save', data: snapshot() } });
    lastError = r.ok ? '' : r.message || 'Could not save your data.';
    if (r.ok) store.set('account.cloud', { at: r.data.updatedAt });
    emit();
    return r;
  }
  const saveSoon = () => { if (!name || applying) return; clearTimeout(timer); timer = setTimeout(flush, debounceMs); };
  store.subscribe('*', (key) => { if (!EXCLUDED(key)) saveSoon(); });

  return {
    get name() { return name; },
    /** True only for the owner account, the only one allowed to use the web proxy. */
    get proxy() { return open || (!!name && proxyOk); },
    /** The server lets everyone use the web proxy (SCRAMJET_REQUIRE_LOGIN is off). */
    setOpen(v) { if (open !== !!v) { open = !!v; emit(); } },
    get error() { return lastError; },
    /** Resolves once the first sign-in check has finished (signed in or not). */
    ready, markReady,
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
    /** Called at start-up: restores the session and pulls newer saved data. Returns true when the page should reload. */
    async init() {
      const r = await api('/api/account', { timeout: 6000 });
      if (!r.ok || !r.data.signedIn) { name = null; emit(); markReady(); return false; }
      name = r.data.name; proxyOk = !!r.data.proxy;
      const mine = store.get('account.cloud', { at: 0 }).at || 0;
      const changed = r.data.updatedAt > mine ? applyRemote(r.data.data) : false;
      if (r.data.updatedAt > mine) store.set('account.cloud', { at: r.data.updatedAt });
      emit(); markReady();
      return changed;
    },
    async signUp(username, password, confirm) {
      if (confirm !== undefined && confirm !== password) return { ok: false, error: 'The passwords do not match.' };
      const r = await api('/api/account', { method: 'POST', body: { action: 'signup', username, password, data: snapshot() } });
      if (!r.ok) return { ok: false, error: r.message };
      name = r.data.name; store.set('account.cloud', { at: r.data.updatedAt }); emit();
      return { ok: true, name, reload: false };
    },
    async logIn(username, password) {
      const r = await api('/api/account', { method: 'POST', body: { action: 'login', username, password } });
      if (!r.ok) return { ok: false, error: r.message };
      name = r.data.name; proxyOk = !!r.data.proxy;
      const hasSaved = Object.keys(r.data.data || {}).length > 0;
      const changed = hasSaved ? applyRemote(r.data.data) : false;
      store.set('account.cloud', { at: r.data.updatedAt });
      if (!hasSaved) await flush(); // a brand-new, empty account adopts what is on this device
      emit();
      return { ok: true, name, reload: changed };
    },
    async logOut() {
      const saved = name ? (await flush()).ok : true;
      await api('/api/account', { method: 'POST', body: { action: 'logout' } });
      name = null; proxyOk = false; store.remove('account.cloud');
      // on a shared device the next person should not inherit this account's data (only when it was safely saved)
      if (saved) { applying = true; try { for (const k of store.keys()) if (!EXCLUDED(k)) store.remove(k); } finally { applying = false; } }
      emit();
      return { reload: saved };
    },
    flush,
    keepalive() { if (!name) return; try { fetch('/api/account', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'save', data: snapshot() }) }); } catch { /* best effort */ } },
  };
}
