import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { renderBookmarks } from './cloud-bookmarks.js';
import { scramjetActive, scramjetEmbedUrl, SCRAMJET_SANDBOX } from '../lib/scramjet.js';

export const CLOUD_URL = 'https://web.cloudmoonapp.com/';
export const GFN_URL = 'https://play.geforcenow.com/';

/** A cloud-gaming site (CloudMoon, NVIDIA GeForce NOW) shown in an iframe. It goes through the Scramjet web proxy automatically when that is running, otherwise it loads directly; the button switches between the two, via the
 *  Scramjet web proxy when the site refuses to be framed. The game stream itself is WebRTC straight to the service. */
function renderService(root, ctx, { id, name, url, sandboxNote }) {
  const status = h('p', { class: 'muted small', role: 'status', text: `Loading ${name}…` });
  const direct = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-pointer-lock allow-modals';
  const allow = 'fullscreen; autoplay; clipboard-write; gamepad; microphone; camera; display-capture';
  const frame = h('iframe', { title: name, src: url, class: 'cloud-frame', 'data-service': id, loading: 'eager', allow, sandbox: direct, referrerpolicy: 'strict-origin-when-cross-origin' });
  let proxied = false; let dead = false; let slow = null;
  const arm = () => { clearTimeout(slow); slow = setTimeout(() => { status.textContent = `Still loading. If ${name} stays blank, its site is refusing to open inside another page. “Open in its own window” always works; “Use proxy” and “Open in the Kuso browser” are the other options.`; }, 10000); };
  frame.addEventListener('load', () => { clearTimeout(slow); status.textContent = `${name} is open${proxied ? ' through the Kuso proxy' : ''}. ${sandboxNote}`; });
  const proxyBtn = h('button', { class: 'btn sm', type: 'button', id: id + '-proxy', onClick: async () => {
    if (!proxied) {
      if (!(await scramjetActive(ctx))) { status.textContent = 'The web proxy is not running on this server. Run npm install, then restart Kuso.'; return; }
      const src = await scramjetEmbedUrl(url); if (dead) return;
      frame.setAttribute('sandbox', SCRAMJET_SANDBOX + ' allow-modals'); frame.src = src; proxied = true; proxyBtn.lastChild.textContent = ' Use direct'; status.textContent = `Loading ${name} through the Kuso proxy…`;
    } else { frame.setAttribute('sandbox', direct); frame.src = url; proxied = false; proxyBtn.lastChild.textContent = ' Use proxy'; status.textContent = `Loading ${name}…`; }
    arm();
  } }, icon('wifi'), ' Use proxy');
  const tab = h('a', { class: 'btn sm', id: id === 'geforcenow' ? 'gfn-tab' : id + '-tab', href: url, target: '_blank', rel: 'noopener noreferrer' }, icon('external'), ' Open in a new tab');
  // Cloud gaming needs a normal top-level window (the stream, sign-in pop-ups and controller access all work there). This opens one, sized for gaming.
  const own = h('button', { class: 'btn sm primary', type: 'button', id: id + '-window', onClick: () => {
    const w = window.open(url, 'kuso-' + id, `popup=yes,width=${Math.min(1400, screen.availWidth)},height=${Math.min(860, screen.availHeight)}`);
    if (w) { try { w.opener = null; } catch { /* already isolated */ } } else { status.textContent = `Your browser blocked the pop-up. Allow pop-ups for this site, or use “Open in a new tab”.`; }
  } }, icon('external'), ' Open in its own window');
  const kuso = h('button', { class: 'btn sm', type: 'button', id: id === 'geforcenow' ? 'gfn-kuso' : id + '-kuso', onClick: () => { ctx.browser.openTab(url, { private: false }); ctx.go('browse'); } }, icon('globe'), ' Open in the Kuso browser');
  const reload = h('button', { class: 'btn sm', type: 'button', onClick: () => { frame.src = frame.src; arm(); } }, icon('reload'), ' Reload');
  const full = h('button', { class: 'btn sm', type: 'button', onClick: () => { (frame.requestFullscreen || (() => {})).call(frame); } }, icon('fullscreen'), ' Fullscreen');
  const goProxy = async () => {
    if (!(await scramjetActive(ctx)) || dead || proxied) return;
    const src = await scramjetEmbedUrl(url); if (dead) return;
    frame.setAttribute('sandbox', SCRAMJET_SANDBOX + ' allow-modals'); frame.src = src; proxied = true; proxyBtn.lastChild.textContent = ' Use direct'; status.textContent = `Loading ${name} through the Kuso proxy…`; arm();
  };
  frame.removeAttribute('src'); // decide first: the proxy is used automatically whenever it is running
  scramjetActive(ctx).then(async (live) => { if (dead) return; if (live) await goProxy(); if (!proxied && !dead) frame.src = url; });
  arm();
  root.append(h('div', { style: { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0, gap: '.4rem' } },
    h('div', { class: 'row between' }, h('h2', { style: { margin: 0 }, text: name }), h('div', { class: 'row' }, own, reload, full, proxyBtn, kuso, tab)), status, frame));
  return () => { dead = true; clearTimeout(slow); frame.src = 'about:blank'; };
}
// The cloud-gaming list. Add a service here and it gets its own tab and the same buttons (own window, proxy, Kuso browser, new tab).
const SERVICES = [
  { id: 'cloudmoon', label: 'CloudMoon', name: 'CloudMoon', url: CLOUD_URL, note: 'Log in or sign up on the page, then pick a game.' },
  { id: 'geforcenow', label: 'GeForce NOW', name: 'NVIDIA GeForce NOW', url: GFN_URL, note: 'Sign in with your NVIDIA account.' },
];
const renderSvc = (root, ctx, x) => renderService(root, ctx, { id: x.id, name: x.name, url: x.url, sandboxNote: x.note });

const TABS = [{ id: '', label: 'Bookmarks', icon: 'star' }, { id: 'gaming', label: 'Cloud gaming', icon: 'gamepad' }];

/** Cloud: Kuso Cloud storage (bookmarks) plus the CloudMoon cloud-gaming page, as tabs of one destination. */
export async function render(root, ctx, parts = []) {
  const tab = TABS.some((t) => t.id === parts[0]) ? parts[0] : '';
  const body = h('div', { class: 'stack', style: { marginTop: '1rem' } });
  root.append(h('h1', { text: 'Cloud' }),
    h('nav', { class: 'subtabs', 'aria-label': 'Cloud sections' }, TABS.map((t) => h('a', { class: 'subtab', href: '#/cloud' + (t.id ? '/' + t.id : ''), 'aria-current': t.id === tab ? 'page' : undefined, 'data-tab': t.id || 'bookmarks' }, icon(t.icon, 16), ' ', t.label))),
    body);
  if (tab === 'gaming') {
    const svc = SERVICES.some((x) => x.id === parts[1]) ? parts[1] : 'cloudmoon';
    body.append(h('nav', { class: 'subtabs', 'aria-label': 'Cloud gaming services' }, SERVICES.map((x) => h('a', { class: 'subtab', href: '#/cloud/gaming' + (x.id === 'cloudmoon' ? '' : '/' + x.id), 'aria-current': x.id === svc ? 'page' : undefined, 'data-service-tab': x.id }, x.label))));
    return renderSvc(body, ctx, SERVICES.find((x) => x.id === svc));
  }
  await renderBookmarks(body, ctx);
  return undefined;
}
