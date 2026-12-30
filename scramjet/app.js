// Web proxy page. Adapted from the create-proxy-app template in https://github.com/MercuryWorkshop/scramjet (AGPL-3.0).
// /bootstrap-init.js (served by @mercuryworkshop/proxy-bootstrap on the server) defines initBootstrap(); $scramjetUtils comes from the same package.
const $ = (id) => document.getElementById(id);
const form = $('sj-form'), address = $('sj-address'), wrapper = $('sj-frame-wrapper'), frameEl = $('sj-frame'), urlBar = $('sj-frame-url'), status = $('sj-status');
let controller = null, frame = null;
const EMBED = new URL(location.href).searchParams.get('embed') === '1';
if (EMBED) document.documentElement.classList.add('embed');

function showError(message, details = '') { wrapper.hidden = true; $('sj-error-box').hidden = false; $('sj-error').textContent = message; $('sj-error-code').textContent = details; }

const loadScript = (src) => new Promise((ok, no) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => no(new Error('Could not load ' + src)); document.head.append(el); });
let engine = 'bootstrap';
const PARAMS = new URL(location.href).searchParams;
const USE_UV = PARAMS.get('engine') === 'uv'; // chosen on the Proxy page: Ultraviolet instead of Scramjet
const TRANSPORT = PARAMS.get('transport') === 'epoxy' ? 'epoxy' : 'libcurl'; // how the connection to the site is made (libcurl, or Epoxy's end-to-end encryption)
const wispUrl = () => (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/wisp/';
async function setTransport() { // shared by the legacy Scramjet engine and Ultraviolet (both talk through bare-mux)
  const conn = new globalThis.BareMux.BareMuxConnection(USE_UV ? '/uvbare/worker.js' : '/baremux/worker.js');
  const path = TRANSPORT === 'epoxy' ? '/epoxy/index.mjs' : '/libcurl/index.mjs';
  if ((await conn.getTransport()) !== path) await conn.setTransport(path, [TRANSPORT === 'epoxy' ? { wisp: wispUrl() } : { websocket: wispUrl() }]);
}
// Ultraviolet (from Interstellar's browser): a service worker that controls only /~/uv/.
async function initUvEngine() {
  await loadScript('/uvlib/uv.bundle.js'); await loadScript('/uvlib/uv.config.js'); await loadScript('/uvbare/index.js');
  if (!navigator.serviceWorker) throw new Error(location.protocol !== 'https:' ? 'Service workers need https (or localhost).' : 'This browser does not support service workers.');
  const reg = await navigator.serviceWorker.register('/uvsw.js', { scope: '/~/uv/' });
  if (!reg.active) await new Promise((ok) => { const w = reg.installing || reg.waiting; if (!w) return ok(); const on = () => { if (w.state === 'activated') { w.removeEventListener('statechange', on); ok(); } }; w.addEventListener('statechange', on); on(); });
  await setTransport();
  controller = { uv: true };
}

async function initBootstrapEngine() {
  await loadScript('/bootstrap-init.js');
  if (typeof globalThis.initBootstrap !== 'function') throw new Error('The web proxy is not enabled on this server (set SCRAMJET_ENABLED=true and run npm install).');
  controller = await globalThis.initBootstrap();
  const U = globalThis.$scramjetUtils;
  const plugins = [new U.HttpCachePlugin(), new U.UrlWatcherPlugin((u) => { urlBar.textContent = u; }), new U.CatchEscapedLinksPlugin((u) => new URL(`/scramjet/?goto=${encodeURIComponent(u.href)}`, location.origin))];
  // The controller reads plugin.dependencies of every plugin. Give any plugin that lacks it an empty list, then fall back step by step so the browser always starts.
  const fix = (list) => list.map((p) => { try { if (p && typeof p === 'object' && !p.dependencies) p.dependencies = []; } catch {} return p; });
  const attempts = [plugins, []].filter((l, i, all) => i === 0 || l.length !== all[i - 1].length);
  let lastErr;
  for (const list of attempts) {
    try { frame = controller.createFrame(frameEl, { plugins: fix(list) }); if (list !== plugins) console.warn('The web proxy started with fewer plugins (' + list.length + ') because this Scramjet version rejected the others:', lastErr); return; }
    catch (e) { lastErr = e; console.warn('createFrame failed with ' + list.length + ' plugin(s):', e); }
  }
  throw lastErr;
}

// Fallback engine (Scramjet 1.x: service worker + bare-mux + libcurl + Wisp). Service worker controls only /~/sj/.
async function initLegacyEngine() {
  await loadScript('/scram/scramjet.all.js'); await loadScript('/baremux/index.js');
  if (!navigator.serviceWorker) throw new Error(location.protocol !== 'https:' ? 'Service workers need https (or localhost).' : 'This browser does not support service workers.');
  const sj = new (globalThis.$scramjetLoadController().ScramjetController)({ prefix: '/~/sj/', files: { wasm: '/scram/scramjet.wasm.wasm', all: '/scram/scramjet.all.js', sync: '/scram/scramjet.sync.js' } });
  await sj.init();
  const reg = await navigator.serviceWorker.register('/sjsw.js', { scope: '/~/sj/' });
  if (!reg.active) await new Promise((ok) => { const w = reg.installing || reg.waiting; if (!w) return ok(); const on = () => { if (w.state === 'activated') { w.removeEventListener('statechange', on); ok(); } }; w.addEventListener('statechange', on); on(); });
  await setTransport();
  controller = sj;
}

async function init() {
  if (USE_UV) { await initUvEngine(); } else if (engine === 'legacy') { await initLegacyEngine(); } else { await initBootstrapEngine(); }
}

// Anything that is not a web address is searched (DuckDuckGo by default; the KUSO browser passes its own engine's results page).
function toUrl(raw) {
  const t = raw.trim();
  if (/^https?:\/\//i.test(t)) return t;
  if (!/\s/.test(t) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#].*)?$/i.test(t)) return 'https://' + t;
  return 'https://www.google.com/search?q=' + encodeURIComponent(t);
}

async function navigate(raw) {
  $('sj-error-box').hidden = true;
  if (!controller) await init();
  let url = toUrl(raw);
  let parsed; try { parsed = new URL(url); } catch { throw new Error('That does not look like a web address.'); }
  if (USE_UV) {
    if (!frame) { frame = { frame: document.createElement('iframe') }; frame.frame.id = 'sj-frame'; frame.frame.title = 'Proxied page'; frameEl.replaceWith(frame.frame); }
    frame.frame.src = globalThis.__uv$config.prefix + globalThis.__uv$config.encodeUrl(parsed.href); urlBar.textContent = parsed.href;
  } else if (engine === 'legacy') {
    if (!frame) { frame = controller.createFrame(); frame.frame.id = 'sj-frame'; frame.frame.title = 'Proxied page'; frameEl.replaceWith(frame.frame); }
    frame.go(parsed.href); urlBar.textContent = parsed.href;
  } else await frame.go(parsed.href);
  wrapper.hidden = false;
}

form.addEventListener('submit', (e) => { e.preventDefault(); navigate(address.value).catch((err) => showError(err.message, err.stack || '')); });

(async function start() {
  try {
    const st = await (await fetch('/scramjet-status')).json();
    if (!st.signedIn) { status.textContent = ''; const a = document.createElement('a'); a.href = st.login || '/#/account'; a.target = '_top'; a.textContent = 'Log in to KUSO'; status.append(a, ' and open the web proxy from there.'); form.querySelector('button').disabled = true; return; }
    engine = st.engine === 'legacy' ? 'legacy' : 'bootstrap';
    status.textContent = 'Ready.'; if (EMBED) status.hidden = true;
    const qs = new URL(location.href).searchParams; const goto = qs.get('goto') || qs.get('url'); // ?url= works too, for links and bookmarks
    if (goto) { history.replaceState(null, '', (EMBED ? location.pathname + '?embed=1' : location.pathname) + (USE_UV ? (EMBED ? '&' : '?') + 'engine=uv' : '') + (TRANSPORT === 'epoxy' ? (EMBED || USE_UV ? '&' : '?') + 'transport=epoxy' : '')); address.value = goto; navigate(goto).catch((err) => showError(err.message, err.stack || '')); }
  } catch (e) { status.textContent = 'The web proxy is not available on this server (' + e.message + ').'; form.hidden = true; }
})();
