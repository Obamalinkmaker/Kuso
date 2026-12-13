// Pages you add yourself: put files in custom/<page>/ (for example custom/music/player.html) and they show up on that page.
// Each runs in its own sandboxed frame: its scripts work, but it cannot read your Kuso account, saved data or cookies.
// The frame gets a small "kuso" helper automatically (custom/_kuso.js) that talks to this file through postMessage, so a custom page can drive the music player.
import { h } from './dom.js';
import { api } from './api.js';

let index = null;
export async function customIndex(force) {
  if (index && !force) return index;
  try { const r = await fetch('/custom/index.json', { cache: 'no-cache' }); const j = r.ok ? await r.json() : {}; index = j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch { index = {}; }
  return index;
}

const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo; };
const safeUrl = (u) => { try { const x = new URL(String(u), location.href); return (x.protocol === 'https:' || x.protocol === 'http:' || x.protocol === 'blob:') ? x.href : ''; } catch { return ''; } };
const cleanTrack = (t) => { if (!t || typeof t !== 'object') return null; const file = safeUrl(t.file); if (!file) return null; return { id: String(t.id ?? file).slice(0, 200), title: String(t.title ?? 'Untitled').slice(0, 200), artist: String(t.artist ?? '').slice(0, 200), file, art: safeUrl(t.art) || null, duration: num(t.duration, 0, 86400), streamable: true }; };
const view = (t) => (t ? { id: t.id, title: t.title, artist: t.artist || '', art: t.art || null, duration: t.duration || 0 } : null);

/** What a custom page may ask for. Everything it gets back is plain data. */
export function createBridge(ctx) {
  const p = ctx.player;
  const snap = () => ({ status: p.state.status, error: p.state.error, playing: p.playing, time: p.currentTime, duration: p.duration, volume: p.state.volume, muted: p.state.muted, shuffle: p.state.shuffle, repeat: p.queue.repeat, index: p.queue.index, track: view(p.current), queue: p.queue.items.slice(0, 500).map(view) });
  const cmds = {
    'music.state': () => snap(),
    'music.play': () => { p.play(); return snap(); }, 'music.pause': () => { p.pause(); return snap(); }, 'music.toggle': () => { p.toggle(); return snap(); },
    'music.next': () => { p.next(); return snap(); }, 'music.prev': () => { p.prev(); return snap(); },
    'music.seek': (a) => { p.seek(num(a?.seconds, 0, 86400)); return snap(); },
    'music.volume': (a) => { p.setVolume(num(a?.volume, 0, 1)); return snap(); },
    'music.mute': () => { p.toggleMute(); return snap(); }, 'music.shuffle': () => { p.toggleShuffle(); return snap(); }, 'music.repeat': () => { p.cycleRepeat(); return snap(); },
    'music.playIndex': (a) => { p.playIndex(Math.floor(num(a?.index, 0, 5000))); return snap(); },
    'music.playTracks': (a) => { const list = (Array.isArray(a?.tracks) ? a.tracks : []).slice(0, 200).map(cleanTrack).filter(Boolean); if (!list.length) throw new Error('No playable tracks (each needs a file URL).'); p.playList(list, Math.floor(num(a?.start, 0, list.length - 1))); return snap(); },
    'music.enqueue': (a) => { const t = cleanTrack(a?.track); if (!t) throw new Error('That track has no file URL.'); p.enqueue(t, !!a?.next); return snap(); },
    'music.catalogue': () => p.tracks.slice(0, 500).map((t) => ({ ...view(t), file: t.file })),
    'music.search': async (a) => { const q = String(a?.q ?? '').trim().slice(0, 100); if (!q) return []; const r = await api(`/api/music/search?q=${encodeURIComponent(q)}&type=tracks&limit=${Math.floor(num(a?.limit ?? 20, 1, 30))}`, { timeout: 20000 }); if (!r.ok) throw new Error(r.error?.message || 'Search failed.'); return (r.data.tracks || []).map((t) => ({ ...view(t), file: t.file, streamable: t.streamable !== false })); },
    'nav.go': (a) => { const to = String(a?.to ?? '').replace(/^#?\/?/, ''); if (!/^[a-z0-9/_-]{1,60}$/i.test(to)) throw new Error('Bad address.'); location.hash = '#/' + to; return true; },
  };
  return cmds;
}

let mountSeq = 0;
export async function mountCustom(root, page, ctx) {
  const mine = ++mountSeq; // a slow first load must not add panels to a page you already left, or twice to one you re-rendered
  const files = (await customIndex())[page];
  const here = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'home';
  if (mine !== mountSeq || here !== page || !Array.isArray(files) || !files.length || !root.isConnected) return;
  const cmds = ctx ? createBridge(ctx) : {};
  const infos = []; // { frame, panel, sub }
  const infoOf = (w) => infos.find((i) => i.frame.contentWindow === w);
  const urlOf = (f) => (/\.html?$/i.test(f) ? `/custom/${page}/${encodeURIComponent(f)}` : f.endsWith('/') ? `/custom/${page}/${encodeURIComponent(f.slice(0, -1))}/` : `/custom/run/${page}/${encodeURIComponent(f)}`);
  const SB = 'allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock allow-downloads';
  let openFull = null;
  const setFull = (panel, on) => {
    if (openFull && openFull !== panel) openFull.classList.remove('full');
    panel.classList.toggle('full', on); openFull = on ? panel : null; document.body.classList.toggle('custom-full', on);
    const b = panel.querySelector('[data-full]'); if (b) b.textContent = on ? 'Exit full screen' : 'Full screen';
  };
  const key = (f) => 'custom.full.' + page + '/' + f;
  const panels = files.filter((f) => typeof f === 'string').map((f) => {
    const frame = h('iframe', { class: 'custom-frame', src: urlOf(f), title: f, sandbox: SB, allow: 'autoplay; fullscreen; clipboard-write', referrerpolicy: 'no-referrer' });
    const panel = h('section', { class: 'card stack custom-panel', 'aria-label': 'Custom: ' + f },
      h('div', { class: 'row custom-bar' }, h('b', { text: f.replace(/\.html?$/i, '').replace(/\/$/, '') }), h('span', { class: 'grow' }),
        h('button', { class: 'btn sm', type: 'button', 'data-full': '1', onClick: () => { const on = !panel.classList.contains('full'); setFull(panel, on); try { ctx?.store.set(key(f), on); } catch { /* ignore */ } } }, 'Full screen'),
        h('a', { class: 'btn sm', href: urlOf(f), target: '_blank', rel: 'noopener', text: 'Open alone' })),
      frame);
    infos.push({ frame, panel, file: f, sub: false });
    if (ctx?.store.get(key(f), false) === true) queueMicrotask(() => setFull(panel, true));
    return panel;
  });
  const onMsg = async (e) => {
    const d = e.data; if (!d || d.kuso !== 1 || typeof d.cmd !== 'string' || !e.source) return;
    const info = infoOf(e.source); if (!info) return;
    const reply = (m) => { try { e.source.postMessage({ kuso: 1, id: d.id, ...m }, '*'); } catch { /* frame is gone */ } };
    if (d.cmd === 'music.subscribe') { info.sub = true; return reply({ ok: true, data: cmds['music.state']?.() ?? null }); }
    if (d.cmd === 'ui.full') { // a page may ask for full screen once; if you turned it off yourself, that choice is remembered and respected
      const on = d.args?.on !== false; const k = key(info.file);
      if (on && ctx?.store.get(k, null) === false) return reply({ ok: true, data: false });
      setFull(info.panel, on); if (!on) { try { ctx?.store.set(k, false); } catch { /* ignore */ } }
      return reply({ ok: true, data: on });
    }
    const fn = Object.prototype.hasOwnProperty.call(cmds, d.cmd) ? cmds[d.cmd] : null;
    if (!fn) return reply({ ok: false, error: 'Unknown command: ' + String(d.cmd).slice(0, 40) });
    try { reply({ ok: true, data: await fn(d.args || {}) }); } catch (err) { reply({ ok: false, error: String(err?.message || err).slice(0, 200) }); }
  };
  window.addEventListener('message', onMsg);
  let last = 0, timer = 0;
  const push = () => { clearTimeout(timer); const wait = Math.max(0, 250 - (Date.now() - last)); timer = setTimeout(() => { last = Date.now(); if (!cmds['music.state']) return; const s = cmds['music.state'](); for (const i of infos) if (i.sub) { try { i.frame.contentWindow.postMessage({ kuso: 1, event: 'music', data: s }, '*'); } catch { /* ignore */ } } }, wait); };
  const un = ctx?.player.subscribe(push);
  const onKey = (e) => { if (e.key === 'Escape' && openFull) { setFull(openFull, false); } };
  window.addEventListener('keydown', onKey);
  root.append(...panels);
  // clean up when the page is left: the router replaces #view's contents, so watch for the panels disappearing
  const mo = new MutationObserver(() => { if (!panels[0].isConnected) { mo.disconnect(); window.removeEventListener('message', onMsg); window.removeEventListener('keydown', onKey); un?.(); clearTimeout(timer); document.body.classList.remove('custom-full'); } });
  mo.observe(root, { childList: true });
}
