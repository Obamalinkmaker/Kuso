// Minimal IndexedDB blob store used for the custom wallpaper (localStorage is too small for images).
// Falls back to a per-session memory map when IndexedDB is unavailable (some private modes).
const DB = 'zyro'; // legacy database name, kept on purpose so wallpapers and files saved before the rename are still found
const _unused = null; const STORE = 'blobs';
const mem = new Map();

function open() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(r?.result); };
    t.onerror = () => { db.close(); reject(t.error); };
    t.onabort = () => { db.close(); reject(t.error || new Error('aborted')); };
  });
}

export async function putBlob(key, blob) {
  try { await tx('readwrite', (s) => s.put(blob, key)); return { persistent: true }; } catch { mem.set(key, blob); return { persistent: false }; }
}
export async function getBlob(key) {
  try { const v = await tx('readonly', (s) => s.get(key)); return v ?? mem.get(key) ?? null; } catch { return mem.get(key) ?? null; }
}
export async function deleteBlob(key) {
  mem.delete(key);
  try { await tx('readwrite', (s) => s.delete(key)); } catch { /* ignore */ }
}
