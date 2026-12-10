// Persistent local settings with a safe in-memory fallback (private mode, blocked storage, quota errors).
const PREFIX = 'kuso:';
// Earlier versions were called Zyro and saved everything under "zyro…" keys. Copy those over once so nobody loses settings.
(function moveLegacyKeys() {
  try {
    const ls = globalThis.localStorage; if (!ls) return;
    for (const k of Object.keys(ls)) {
      if (!/^zyro/i.test(k)) continue;
      const nk = 'kuso' + k.slice(4); if (ls.getItem(nk) === null) ls.setItem(nk, ls.getItem(k));
      ls.removeItem(k);
    }
  } catch { /* storage blocked: nothing to move */ }
})();
export const SCHEMA_VERSION = 1;

function probe(storage) {
  try {
    const k = PREFIX + '__probe';
    storage.setItem(k, '1');
    storage.removeItem(k);
    return true;
  } catch { return false; }
}

export function createStore(storage) {
  const mem = new Map();
  let usable = !!storage && probe(storage);
  const listeners = new Map();

  const store = {
    get persistent() { return usable; },
    get(key, fallback) {
      try {
        const raw = usable ? storage.getItem(PREFIX + key) : mem.get(key);
        if (raw === null || raw === undefined) return fallback;
        return JSON.parse(raw);
      } catch { return fallback; }
    },
    set(key, value) {
      const raw = JSON.stringify(value);
      if (usable) {
        try { storage.setItem(PREFIX + key, raw); } catch { usable = false; mem.set(key, raw); }
      } else mem.set(key, raw);
      (listeners.get(key) || []).forEach((fn) => fn(value));
      (listeners.get('*') || []).forEach((fn) => fn(key));
      return value;
    },
    remove(key) {
      try { if (usable) storage.removeItem(PREFIX + key); } catch { /* ignore */ }
      mem.delete(key);
      (listeners.get(key) || []).forEach((fn) => fn(undefined));
      (listeners.get('*') || []).forEach((fn) => fn(key));
    },
    subscribe(key, fn) {
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(fn);
      return () => listeners.get(key).delete(fn);
    },
    keys() {
      const out = new Set(mem.keys());
      if (usable) {
        try {
          for (let i = 0; i < storage.length; i++) {
            const k = storage.key(i);
            if (k && k.startsWith(PREFIX) && k !== PREFIX + '__probe') out.add(k.slice(PREFIX.length));
          }
        } catch { /* ignore */ }
      }
      return [...out];
    },
    exportAll() {
      const data = {};
      for (const k of store.keys()) data[k] = store.get(k);
      return { app: 'kuso', version: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data };
    },
    importAll(payload) {
      if (!payload || (payload.app !== 'kuso' && payload.app !== 'zyro') || typeof payload.data !== 'object' || payload.data === null) {
        throw new Error('This file is not a Kuso export.');
      }
      if (typeof payload.version !== 'number' || payload.version > SCHEMA_VERSION) throw new Error('This export was made by a newer version of Kuso.');
      let count = 0;
      for (const [k, v] of Object.entries(payload.data)) {
        if (!/^[a-z0-9._-]{1,48}$/i.test(k)) continue; // ignore unexpected keys
        store.set(k, v);
        count++;
      }
      return count;
    },
    resetAll() {
      for (const k of store.keys()) store.remove(k);
    },
  };
  return store;
}

let localStore;
try { localStore = globalThis.localStorage; } catch { localStore = undefined; }
export const store = createStore(localStore);
