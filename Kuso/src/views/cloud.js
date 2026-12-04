import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { renderBookmarks } from './cloud-bookmarks.js';
import { scramjetActive, scramjetEmbedUrl, SCRAMJET_SANDBOX } from '../lib/scramjet.js';

export const CLOUD_URL = 'https://web.cloudmoonapp.com/';
export const GFN_URL = 'https://play.geforcenow.com/';

/** NVIDIA GeForce NOW. Its site refuses to open in a plain frame, so, like other proxy sites do, it is loaded through the Scramjet web proxy (owner account with the proxy on).
 *  Without the proxy it falls back to launch buttons. The game stream itself is WebRTC straight to NVIDIA, so it can still fail on networks that block NVIDIA. */
function renderGeforce(root, ctx) {
  const open = () => { ctx.browser.openTab(GFN_URL, { private: false }); ctx.go('browse'); };
  const tab = h('a', { class: 'btn sm', id: 'gfn-tab', href: GFN_URL, target: '_blank', rel: 'noopener noreferrer' }, icon('external'), ' Open in a new tab');
  const note = h('p', { class: 'muted small', role: 'status', text: 'Loading GeForce NOW through the Kuso proxy…' });
  const holder = h('div', { class: 'gfn-holder', style: { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0, gap: '.4rem' } });
  let frame = null; let dead = false;
  const launchPanel = () => h('div', { class: 'card stack', 'data-service': 'geforcenow' },
    h('h2', { style: { margin: 0 }, text: 'NVIDIA GeForce NOW' }),
    h('p', { class: 'muted', text: 'GeForce NOW streams PC games from NVIDIA’s servers; you sign in with your own NVIDIA account. To load it inside Kuso the web proxy has to be on (Scramjet has to be running on the server). Until then, open it in the Kuso browser or a new tab.' }),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', id: 'gfn-kuso', onClick: open }, icon('globe'), ' Open in the Kuso browser'), tab));
  (async () => {
    const live = await scramjetActive(ctx); if (dead) return;
    if (!live) { holder.replaceChildren(launchPanel()); return; }
    const src = await scramjetEmbedUrl(GFN_URL); if (dead) return;
    frame = h('iframe', { title: 'NVIDIA GeForce NOW (through the Kuso proxy)', src, class: 'cloud-frame', 'data-service': 'geforcenow', loading: 'eager', allow: 'fullscreen; autoplay; clipboard-write; gamepad; microphone; camera; display-capture; pointer-lock', allowfullscreen: '', sandbox: SCRAMJET_SANDBOX + ' allow-modals' });
    frame.addEventListener('load', () => { note.textContent = 'GeForce NOW is open through the Kuso proxy. Sign in with your NVIDIA account. If the game stream will not start, your network may block NVIDIA’s servers: try “Open in a new tab”.'; });
    holder.replaceChildren(h('div', { class: 'row between' }, h('h2', { style: { margin: 0 }, text: 'NVIDIA GeForce NOW' }), h('div', { class: 'row' },
      h('button', { class: 'btn sm', type: 'button', onClick: () => { frame.src = src; } }, icon('reload'), ' Reload'),
      h('button', { class: 'btn sm', type: 'button', onClick: () => { (frame.requestFullscreen || (() => {})).call(frame); } }, icon('fullscreen'), ' Fullscreen'), tab)), note, frame);
  })();
  root.append(holder);
  return () => { dead = true; if (frame) frame.src = 'about:blank'; };
}

function renderGaming(root) {
  const status = h('p', { class: 'muted small', role: 'status', text: 'Loading CloudMoon…' });
  const frame = h('iframe', {
    title: 'CloudMoon cloud gaming', src: CLOUD_URL, referrerpolicy: 'strict-origin-when-cross-origin', loading: 'eager',
    allow: 'fullscreen; autoplay; clipboard-write; gamepad; microphone', allowfullscreen: '',
    sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-pointer-lock allow-modals',
    class: 'cloud-frame',
  });
  const slow = setTimeout(() => { status.textContent = 'Still loading. If CloudMoon stays blank, its site may be refusing to open inside other pages: use "Open in a new tab".'; }, 10000);
  frame.addEventListener('load', () => { status.textContent = 'CloudMoon is open inside Kuso. Log in or sign up on the page below, then pick a game. If the page stays blank, use "Open in a new tab".'; });
  root.append(
    h('div', { class: 'row between' },
      h('h2', { style: { margin: 0 }, text: 'Cloud gaming' }),
      h('div', { class: 'row' },
        h('button', { class: 'btn sm', type: 'button', onClick: () => { frame.src = CLOUD_URL; } }, icon('reload'), ' Reload'),
        h('button', { class: 'btn sm', type: 'button', onClick: () => { (frame.requestFullscreen || (() => {})).call(frame); } }, icon('fullscreen'), ' Fullscreen'),
        h('a', { class: 'btn sm', href: CLOUD_URL, target: '_blank', rel: 'noopener noreferrer' }, icon('external'), ' Open in a new tab'))),
    status, frame);
  return () => { clearTimeout(slow); frame.src = 'about:blank'; };
}

const SERVICES = [{ id: 'cloudmoon', label: 'CloudMoon' }, { id: 'geforcenow', label: 'GeForce NOW' }];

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
    return svc === 'geforcenow' ? renderGeforce(body, ctx) : renderGaming(body);
  }
  await renderBookmarks(body, ctx);
  return undefined;
}
