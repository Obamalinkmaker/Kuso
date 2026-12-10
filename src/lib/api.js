// Client for the optional Kuso backend (/api/*). Every call resolves (never throws) with a normalised result,
// so views can show honest states: backend missing, feature not configured, or a real error.

export async function api(path, { method = 'GET', body, timeout = 15000, signal } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  if (signal) signal.addEventListener('abort', () => ctrl.abort(), { once: true });
  try {
    const res = await fetch(path, {
      method,
      signal: ctrl.signal,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    const type = res.headers.get('Content-Type') || '';
    if (!type.includes('application/json')) {
      // A static host without Functions answers /api/* with HTML (404 or the SPA shell).
      return { ok: false, status: res.status, code: 'backend_unavailable', message: 'The Kuso backend is not available here. Features that need it (accounts, chat, music search) are disabled.' };
    }
    const data = await res.json();
    if (!res.ok || data.ok === false) return { ok: false, status: res.status, code: data.code || data.error || 'error', message: data.message || `Request failed (HTTP ${res.status}).` };
    return { ok: true, status: res.status, data };
  } catch (e) {
    if (e?.name === 'AbortError') return { ok: false, status: 0, code: 'timeout', message: 'The request timed out.' };
    return { ok: false, status: 0, code: 'network', message: 'Could not reach the server. Check your connection.' };
  } finally {
    clearTimeout(timer);
  }
}

let healthPromise; let healthAt = 0;
/** Cached /api/health probe: { available, features } */
export function backendHealth(force = false) {
  if (healthPromise && !force && healthAt && Date.now() - healthAt > 3000) { /* a failed probe is only remembered for 3 s, so a slow start never leaves chat/music/accounts switched off */ healthPromise = null; healthAt = 0; }
  if (!healthPromise || force) {
    healthAt = 0;
    healthPromise = api('/api/health', { timeout: 5000 }).then((r) => (r.ok ? { available: true, features: r.data.features, scramjetOpen: !!r.data.scramjetOpen } : { available: false, features: { chat: false, accounts: false, music: false }, message: r.message }));
    healthPromise.then((h) => { if (!h.available) healthAt = Date.now(); });
  }
  return healthPromise;
}
