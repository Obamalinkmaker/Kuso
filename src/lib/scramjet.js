// Scramjet routing (always on; the server needs `npm install` for its packages; no account is needed unless the server sets SCRAMJET_REQUIRE_LOGIN=true; there is no off switch).
// Pages are loaded in a frame that points at /scramjet/ (its own page and CSP), so the main app's CSP stays strict.
export const SCRAMJET_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox';
export async function scramjetActive(ctx) {
  try { await ctx.cloudAccount?.ready; const hl = await ctx.health(); return Boolean(hl.features?.scramjet && (hl.scramjetOpen || ctx.cloudAccount?.proxy)); } catch { return false; }
}
export async function scramjetAvailable(ctx) {
  try { await ctx.cloudAccount?.ready; const hl = await ctx.health(); return Boolean(hl.features?.scramjet && (hl.scramjetOpen || ctx.cloudAccount?.proxy)); } catch { return false; }
}
/** Resolves to the address to put in a frame. With a separate proxy domain the server first issues a one-time ticket. */
const pref = (k) => { try { return JSON.parse(localStorage.getItem('kuso:' + k)); } catch { return null; } };
/** The engine and connection chosen on the Proxy page. Defaults add nothing to the address. */
export function proxyChoice() { return { engine: pref('proxy.engine') === 'uv' ? 'uv' : 'scramjet', transport: pref('proxy.transport') === 'epoxy' ? 'epoxy' : 'libcurl' }; }
export async function scramjetEmbedUrl(url) {
  const c = proxyChoice();
  const next = `/scramjet/?embed=1&goto=${encodeURIComponent(url)}${c.engine === 'uv' ? '&engine=uv' : ''}${c.transport === 'epoxy' ? '&transport=epoxy' : ''}`;
  try {
    const hl = await (await fetch('/api/health')).json();
    if (!hl.scramjetOrigin) return next;
    const r = await fetch('/api/scramjet/ticket', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const t = await r.json(); if (!t.ok || !t.ticket) return hl.scramjetOpen ? hl.scramjetOrigin + next : next; // guests need no ticket when login is not required
    return `${t.origin}/scramjet-session?ticket=${encodeURIComponent(t.ticket)}&next=${encodeURIComponent(next)}`;
  } catch { return next; }
}
