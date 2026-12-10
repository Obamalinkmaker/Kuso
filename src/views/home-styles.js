// Home page styles. Classic is the widget page; the others are full-screen console / desktop menus:
//  shelf     PS4-like: round icons on top, a row of square tiles (arrow keys work)
//  mosaic    Xbox Series X-like: a row of small tiles, four wide tiles under
//  desktop   Windows 11-like: wallpaper, shortcuts, centred taskbar, Start menu
import { h, toast } from '../lib/dom.js';
import { hasCustomWallpaper, customWallpaperUrl, processWallpaperFile, saveCustomWallpaper } from '../lib/appearance.js';
import { icon } from '../lib/icons.js';
import { formatClock, formatDate } from '../lib/clock.js';
import { DISCORD_INVITE } from '../lib/apps.js';
import { avatarNode } from '../lib/avatar.js';

export const HOME_STYLES = [
  { id: 'classic', label: 'Classic', note: 'Widgets you can rearrange: welcome, search and section tiles.' },
  { id: 'shelf', label: 'PS4 style', note: 'Blue home screen: round icons on top and a row of square tiles; the chosen one is bigger.' },
  { id: 'mosaic', label: 'Xbox Series X style', note: 'Dark home screen: a row of small tiles with the first one big and framed in green, four wide tiles under.' },
  { id: 'switch', label: 'Switch style', note: 'Dark home screen: a row of big tiles with the chosen one framed in cyan, round buttons underneath.' },
  { id: 'desktop', label: 'Windows style', note: 'Wallpaper, desktop shortcuts, a centred taskbar and a Start menu.' },
];
export const homeStyleOf = (store) => { const v = store.get('settings.homeStyle', 'classic'); return HOME_STYLES.some((s) => s.id === v) ? v : 'classic'; };

// One list of places, used by every style so they all stay in step.
const CATS = [
  { id: 'games', label: 'Games', ico: 'gamepad', color: '#2e7d32', sub: 'Every library, one place', items: [
    { t: 'Browse all games', s: 'Search the whole catalogue', href: '#/games' }, { t: 'Surprise me', s: 'Open a random game', act: 'random', href: '#/games' }] },
  { id: 'browse', label: 'Browser', ico: 'globe', color: '#1565c0', sub: 'Tabs, bookmarks and private browsing', items: [
    { t: 'Open the browser', s: 'Search or type an address', href: '#/browse' }, { t: 'Game history', s: 'Games you played and for how long', href: '#/history' }] },
  { id: 'music', label: 'Music', ico: 'music', color: '#6a1b9a', sub: 'Listen while you play', items: [
    { t: 'Open the player', s: 'Search, favourites and playlists', href: '#/music' }] },
  { id: 'chat', label: 'Chat', ico: 'chat', color: '#00796b', sub: 'Talk with the community', items: [
    { t: 'Join the chat', s: 'Pick a room and say hi', href: '#/chat' }, { t: 'Discord', s: 'Open the Kuso server', href: DISCORD_INVITE, ext: true }] },
  { id: 'cloud', label: 'Cloud', ico: 'cloud', color: '#455a64', sub: 'Cloud gaming and saved bookmarks', items: [
    { t: 'CloudMoon', s: 'Cloud gaming in a frame', href: '#/cloud/gaming' }, { t: 'GeForce NOW', s: 'NVIDIA cloud gaming', href: '#/cloud/gaming/geforcenow' }, { t: 'Cloud bookmarks', s: 'Saved to your account', href: '#/cloud' }] },
  { id: 'apps', label: 'Apps', ico: 'apps', color: '#ef6c00', sub: 'Your shortcuts', items: [{ t: 'Open apps', s: 'Your saved sites', href: '#/apps' }, { t: 'Notes', s: 'Jot something down', href: '#/notes' }] },
  { id: 'you', label: 'You', ico: 'user', color: '#37474f', sub: 'Account, profile and settings', items: [
    { t: 'Account', s: 'Log in, picture, password', href: '#/account' }, { t: 'Profile', s: 'Your bio and picture', href: '#/profile' }, { t: 'Settings', s: 'Themes, wallpaper, privacy', href: '#/settings' }] },
];
// Icon colours that read well on dark backgrounds, one per icon.
const IC = { gamepad: '#5fd068', globe: '#4aa3ff', music: '#c07bff', chat: '#3fd6bd', cloud: '#8fc7e8', apps: '#ffa24a', user: '#f58ab5', settings: '#b8c2cc', history: '#4dd0e1', file: '#e6e36a', palette: '#ff7ab6', search: '#9bd0ff', shuffle: '#ffd34d' };
const cicon = (name, size) => { const e = icon(name, size); if (IC[name]) e.style.color = IC[name]; return e; };
const byId = Object.fromEntries(CATS.map((c) => [c.id, c]));

function randomGame(ctx) {
  const pool = (ctx.catalog.games || []).filter((g) => g.status !== 'unavailable');
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}
function open(ctx, it) {
  if (it.act === 'random') { const g = randomGame(ctx); location.hash = g ? '#/games/' + encodeURIComponent(g.id) : '#/games'; return; }
  if (it.ext) { window.open(it.href, '_blank', 'noopener,noreferrer'); return; }
  location.hash = it.href;
}
const plainClick = (e) => !(e.ctrlKey || e.metaKey || e.shiftKey || e.button);
function clockEls(ctx, cleanups) {
  const time = h('span', { class: 'hs-time' }), date = h('span', { class: 'hs-date' });
  const tick = () => { const d = new Date(); time.textContent = formatClock(d, ctx.store.get('settings.hour12', undefined)); date.textContent = formatDate(d); };
  tick(); const t = setInterval(tick, 1000); cleanups.push(() => clearInterval(t));
  return { time, date };
}
/** Left/right/up/down keys, only while nothing that takes typing has focus. */
function keys(cleanups, fn) {
  const on = (e) => { if (e.altKey || e.ctrlKey || e.metaKey) return; if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable) return; if (fn(e.key)) e.preventDefault(); };
  window.addEventListener('keydown', on); cleanups.push(() => window.removeEventListener('keydown', on));
}

function shelf(ctx, cleanups, extra) {
  // PS4 home: avatar and name left, a row of round function icons in the middle with the section name under the chosen one,
  // clock right, a row of dark-blue square tiles (the chosen one bigger with a white frame and its name underneath), button hints at the bottom.
  let s = 0; const { time } = clockEls(ctx, cleanups);
  const who = ctx.cloudAccount?.name || 'Guest';
  const row = h('div', { class: 'sh-row', role: 'tablist', 'aria-label': 'Apps' });
  const acts = h('div', { class: 'sh-acts' });
  const info = h('div', { class: 'sh-info' });
  const fn = [['gamepad', 'Games & media', '#/games'], ['globe', 'Browser', '#/browse'], ['chat', 'Chat', '#/chat'], ['user', 'Account', '#/account'], ['history', 'Game history', '#/history'], ['file', 'Notes', '#/notes'], ['settings', 'Settings', '#/settings']];
  function paint() {
    row.replaceChildren(...CATS.map((x, i) => h('button', { class: 'sh-tile', type: 'button', role: 'tab', 'aria-selected': String(i === s), 'data-cat': x.id, 'aria-label': x.label, onClick: () => { s = i; paint(); } }, cicon(x.ico, i === s ? 70 : 52), h('span', { class: 'sh-name', text: x.label }))));
    info.replaceChildren(h('h2', { text: CATS[s].label }), h('p', { text: CATS[s].sub }));
    acts.replaceChildren(...CATS[s].items.map((it, i) => h('a', { class: 'sh-act' + (i === 0 ? ' first' : ''), href: it.href, ...(it.ext ? { target: '_blank', rel: 'noopener noreferrer' } : {}), onClick: (e) => { if (!plainClick(e)) return; e.preventDefault(); open(ctx, it); } }, it.t)));
  }
  keys(cleanups, (k) => { if (k === 'ArrowRight') { s = Math.min(CATS.length - 1, s + 1); paint(); return true; } if (k === 'ArrowLeft') { s = Math.max(0, s - 1); paint(); return true; } if (k === 'Enter' && !document.activeElement?.closest?.('a, button:not(.sh-tile)')) { open(ctx, CATS[s].items[0]); return true; } return false; });
  paint();
  return h('div', { class: 'hs hs-shelf' },
    h('div', { class: 'sh-top' }, h('div', { class: 'sh-who' }, avatarNode(who, ctx.cloudAccount?.avatar, 'sh-av'), h('span', { text: who })),
      h('nav', { class: 'sh-fn', 'aria-label': 'Quick links' }, fn.map(([i, l, href], n) => h('a', { href, 'aria-label': l, title: l, class: n === 0 ? 'on' : '', onClick: (e) => { if (!plainClick(e)) return; e.preventDefault(); location.hash = href; } }, cicon(i, 24)))),
      time),
    h('div', { class: 'sh-section', text: 'Games & media' }), row, h('div', { class: 'sh-lower' }, info, acts),
    h('div', { class: 'sh-hints' }, h('span', { text: '← → Move' }), h('span', { text: 'Enter Open' }), extra));
}

function mosaic(ctx, cleanups, extra) {
  // Xbox Series X home: artwork backdrop, profile left, icon row centred, clock right; a row of small tiles with the first one big and framed
  // in green, then a row of four wide tiles.
  const { time } = clockEls(ctx, cleanups);
  const who = ctx.cloudAccount?.name || 'Guest';
  const G = byId;
  const go = (k, href) => (e) => { if (!plainClick(e)) return; e.preventDefault(); open(ctx, k); };
  const extra1 = { settings: { id: 'settings', label: 'Settings', ico: 'settings', color: '#455a64', sub: 'Themes, wallpaper, privacy', items: [{ href: '#/settings' }] }, history: { id: 'history', label: 'Game history', ico: 'history', color: '#00838f', sub: 'Games you played', items: [{ href: '#/history' }] }, notes: { id: 'notes', label: 'Notes', ico: 'file', color: '#9e9d24', sub: 'Jot something down', items: [{ href: '#/notes' }] } };
  const heroT = h('h1'), heroP = h('p'); const hero = h('div', { class: 'ms-hero' }, heroT, heroP);
  const info = {}; for (const k of [...CATS, ...Object.values(extra1)]) info[k.id] = k;
  const setHero = (id) => { const k = info[id]; if (k) { heroT.textContent = k.label; heroP.textContent = k.sub; } }; setHero('games');
  const small = (k, on) => h('a', { class: 'ms-tile sq' + (on ? ' on' : ''), href: k.items[0].href, style: { '--c': k.color }, 'data-tile': k.id, onClick: go(k.items[0]) }, icon(k.ico, 40), h('span', { class: 'ms-name', text: k.label }));
  const wide = (id, ico, title, it) => h('a', { class: 'ms-tile wide', href: it.href, 'data-tile': id, onClick: go(it) }, cicon(ico, 30), h('b', { text: title }));
  const arrows = (e) => { const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key]; const cur = document.activeElement; if (!d || !cur?.classList?.contains('ms-tile')) return; const r0 = cur.getBoundingClientRect(); const horiz = d[0] !== 0; let best = null, bd = 1e9, bo = false; for (const t of e.currentTarget.querySelectorAll('.ms-tile')) { if (t === cur) continue; const r = t.getBoundingClientRect(); const along = horiz ? (d[0] > 0 ? r.left - r0.right : r0.left - r.right) : (d[1] > 0 ? r.top - r0.bottom : r0.top - r.bottom); if (along < -4) continue; const overlap = horiz ? Math.min(r.bottom, r0.bottom) - Math.max(r.top, r0.top) : Math.min(r.right, r0.right) - Math.max(r.left, r0.left); const ov = overlap > 4; const mid = horiz ? Math.abs((r.top + r.bottom) / 2 - (r0.top + r0.bottom) / 2) : Math.abs((r.left + r.right) / 2 - (r0.left + r0.right) / 2); const sc = along + mid * 0.01; if ((ov && !bo) || (ov === bo && sc < bd)) { best = t; bd = sc; bo = ov; } } if (best) { best.focus(); e.preventDefault(); } };
  const grid = h('div', { class: 'ms-grid', onKeydown: arrows, onFocusin: (e) => { const t = e.target.closest?.('.ms-tile.sq'); if (t) { grid.querySelectorAll('.ms-tile.sq').forEach((x) => x.classList.toggle('on', x === t)); setHero(t.dataset.tile); } } },
    h('div', { class: 'ms-row1' }, small(G.games, true), small(G.browse), small(G.music), small(G.chat), small(G.cloud), small(G.apps), small(G.you), small(extra1.settings), small(extra1.history), small(extra1.notes)),
    h('div', { class: 'ms-row2' }, wide('library', 'gamepad', 'Browse your games', { href: '#/games' }), wide('customize', 'palette', 'Customize your Home', { href: '#/settings' }),
      wide('cloudgaming', 'cloud', 'Cloud gaming', { href: '#/cloud/gaming/geforcenow' }), wide('surprise', 'shuffle', 'Play something random', { act: 'random', href: '#/games' })));
  keys(cleanups, (k) => { if (!/^Arrow/.test(k) || grid.contains(document.activeElement)) return false; grid.querySelector('.ms-tile')?.focus(); return true; });
  const top = [['globe', 'Browser', '#/browse'], ['history', 'Game history', '#/history'], ['file', 'Notes', '#/notes'], ['apps', 'Apps', '#/apps'], ['settings', 'Settings', '#/settings']];
  return h('div', { class: 'hs hs-ms' }, h('div', { class: 'ms-art', 'aria-hidden': 'true' }),
    h('div', { class: 'ms-head' }, h('div', { class: 'ms-who' }, avatarNode(who, ctx.cloudAccount?.avatar, 'ms-av'), h('span', { text: who })),
      h('nav', { class: 'ms-top', 'aria-label': 'Quick links' }, top.map(([i, l, href]) => h('a', { href, 'aria-label': l, title: l, onClick: (e) => { if (!plainClick(e)) return; e.preventDefault(); location.hash = href; } }, cicon(i, 20)))), time),
    hero, grid, h('div', { class: 'ms-foot' }, extra));
}

// Wallpapers for the Windows style. Drawn here as plain shapes, so there are no image files to ship.
const GRAIN = '<filter id="gr" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .55 0"/></filter>';
const grain = (o) => `<rect width="800" height="500" filter="url(#gr)" opacity="${o}"/>`;
const OPEN = (id) => `<svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice" data-wall="${id}">`;
// Flat two-tone petals (each has a lighter facet) on a flat ground with one diagonal band of a second tone.
const petal = 'M0 0C30-95 120-190 210-150 250-90 170-20 0 0Z';
const facet = 'M0 0C30-95 120-190 210-150 150-110 80-50 0 0Z';
const bloom = (id, ground, band, dark, light, centre) => OPEN(id) + `<defs>${GRAIN}</defs><rect width="800" height="500" fill="${ground}"/><path d="M0 500V300L800 60V500Z" fill="${band}"/><g transform="translate(400 270) scale(1.15)">${[0, 1, 2, 3, 4, 5].map((i) => `<g transform="rotate(${i * 60})"><path d="${petal}" fill="${dark}"/><path d="${facet}" fill="${light}"/></g>`).join('')}<circle r="12" fill="${centre}"/></g>${grain(.16)}</svg>`;
// Contour lines: closed wobbly rings from a few summed sine waves, like a survey map.
function topo() {
  const rings = []; const cx = 470, cy = 230;
  for (let k = 1; k <= 22; k++) {
    const r = k * 17; const pts = [];
    for (let i = 0; i < 90; i++) {
      const t = (i / 90) * Math.PI * 2;
      const w = 1 + 0.16 * Math.sin(2 * t + 0.7 + k * 0.07) + 0.09 * Math.sin(3 * t + 2.1 - k * 0.05) + 0.05 * Math.sin(5 * t + k * 0.11);
      pts.push([cx + Math.cos(t) * r * w * 1.45, cy + Math.sin(t) * r * w * 0.95]);
    }
    rings.push(`<path d="M${pts.map((q) => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L')}Z" fill="none" stroke="#8fc3a6" stroke-width="${k % 5 === 0 ? 1.8 : 0.9}" opacity="${k % 5 === 0 ? 0.7 : 0.38}"/>`);
  }
  return OPEN('topo') + `<defs>${GRAIN}</defs><rect width="800" height="500" fill="#10261f"/>${rings.join('')}${grain(.14)}</svg>`;
}
// Paper-cut landscape: flat layers in a warm, muted palette.
const dunes = () => OPEN('dunes') + `<defs>${GRAIN}</defs><rect width="800" height="500" fill="#e8d6b0"/><rect y="250" width="800" height="90" fill="#ecc99a"/><circle cx="570" cy="285" r="58" fill="#cf5f3a"/><path d="M0 330C130 296 240 322 340 306S590 280 800 326V500H0Z" fill="#c68a55"/><path d="M0 388C150 348 270 396 410 362S650 338 800 380V500H0Z" fill="#9a6640"/><path d="M0 440C140 408 300 452 470 424S710 402 800 436V500H0Z" fill="#6b4630"/><path d="M0 482C200 462 420 494 800 470V500H0Z" fill="#3c2a20"/>${grain(.2)}</svg>`;
const WALLS = [
  { id: 'blossom', label: 'Blossom Night (live)', swatch: "center / cover url('/wallpapers/blossom-night.jpg')" },
  { id: 'bloom', label: 'Bloom', swatch: '#1d5fd6' },
  { id: 'night', label: 'Night bloom', swatch: '#2b2f7a' },
  { id: 'topo', label: 'Contours', swatch: '#10261f' },
  { id: 'dunes', label: 'Dunes', swatch: '#c68a55' },
  { id: 'photo', label: 'Your picture', swatch: '#2a2a2a' },
];
function wallSvg(id) {
  if (id === 'night') return bloom('night', '#0a0b18', '#10132b', '#2a2f86', '#4a52c4', '#c9cdf5');
  if (id === 'topo') return topo();
  if (id === 'dunes') return dunes();
  return bloom('bloom', '#0a3a8c', '#0d4aa8', '#1d6fe0', '#6fb2ff', '#e4f1ff');
}

function desktop(ctx, cleanups, extra) {
  // Windows 11-like: bloom wallpaper, shortcuts top-left, centred taskbar (Start, search, pinned pages, clock at right) and a Start menu
  // with a search box, pinned pages, a recommended list and your name at the bottom.
  const { time, date } = clockEls(ctx, cleanups);
  const who = ctx.cloudAccount?.name || 'Guest';
  const sc = [byId.games, byId.browse, byId.music, byId.chat, byId.apps, { id: 'settings', label: 'Settings', ico: 'settings', items: [{ href: '#/settings' }] }];
  const bar = ['browse', 'games', 'music', 'chat', 'cloud', 'you'].map((id) => byId[id]);
  const wall = h('div', { class: 'dt-wall', 'aria-hidden': 'true' });
  const WALL_IDS = WALLS.map((w) => w.id); const savedWall = ctx.store.get('settings.dtWall', 'blossom'); let wallId = WALL_IDS.includes(savedWall) && (savedWall !== 'photo' || hasCustomWallpaper()) ? savedWall : 'blossom';
  const paintWall = () => {
    if (wallId === 'blossom') {
      const still = h('img', { class: 'dt-photo', src: '/wallpapers/blossom-night.jpg', alt: '', 'data-wall': 'blossom' });
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { wall.replaceChildren(still); return; }
      const v = h('video', { class: 'dt-photo', src: '/wallpapers/blossom-night.mp4', poster: '/wallpapers/blossom-night.jpg', loop: '', playsinline: '', autoplay: '', 'aria-hidden': 'true', 'data-wall': 'blossom' }); v.muted = true; v.defaultMuted = true;
      wall.replaceChildren(v); v.play?.().catch(() => wall.replaceChildren(still)); return;
    }
    if (wallId === 'photo' && hasCustomWallpaper()) { wall.replaceChildren(h('img', { class: 'dt-photo', src: customWallpaperUrl(), alt: '', 'data-wall': 'photo' })); } else wall.innerHTML = wallSvg(wallId); };
  const setWall = (id) => { wallId = id; paintWall(); ctx.store.set('settings.dtWall', id); menu?.querySelectorAll?.('.dt-wp').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wall === id))); };
  paintWall();
  const link = (k, cls) => h('a', { class: cls, href: k.items[0].href, 'aria-label': k.label, title: k.label, 'data-tile': k.id, onClick: (e) => { if (!plainClick(e)) return; e.preventDefault(); open(ctx, k.items[0]); }, onFocus: cls === 'dt-ico' ? (e) => { e.currentTarget.parentNode.querySelectorAll('.dt-ico').forEach((x) => x.classList.toggle('sel', x === e.currentTarget)); } : undefined }, cls === 'dt-tb' ? cicon(k.ico, 24) : h('span', { class: 'dt-ib' }, cicon(k.ico, 32)), cls === 'dt-tb' ? null : h('span', { text: k.label }));
  const all = CATS.flatMap((k) => k.items.map((it) => ({ ...it, ico: k.ico })));
  const rec = [['Cloud bookmarks', 'Saved to your account', '#/cloud', 'cloud'], ['Game history', 'Games you played', '#/history', 'history'], ['Notes', 'Jot something down', '#/notes', 'file'], ['Profile', 'Your bio and picture', '#/profile', 'user']];
  const grid = h('div', { class: 'dt-pins' });
  const recent = h('div', { class: 'dt-rec' });
  const q = h('input', { type: 'search', placeholder: 'Search for pages and settings', 'aria-label': 'Search pages', onInput: () => paint() });
  const goto = (it, e) => { if (e && !plainClick(e)) return; e?.preventDefault(); menu.hidden = true; startBtn.setAttribute('aria-expanded', 'false'); open(ctx, it); };
  const pick = h('input', { type: 'file', accept: 'image/*', class: 'sr-only', 'aria-label': 'Choose a wallpaper picture', onChange: async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; toast('Processing image…'); const r = await processWallpaperFile(f); if (!r.ok) return toast(r.error, 'err'); const res = await saveCustomWallpaper(r.blob); if (!res.persistent) toast('Storage is unavailable, so this wallpaper lasts only until you close the tab.'); const sw = menu.querySelector('.dt-wp[data-wall=photo]'); if (sw && hasCustomWallpaper()) sw.style.background = `center / cover url(${customWallpaperUrl()})`; setWall('photo'); } });
  const menu = h('div', { class: 'dt-start', hidden: true, role: 'dialog', 'aria-label': 'Start' }, pick, h('div', { class: 'dt-search' }, icon('search', 18), q),
    h('div', { class: 'dt-sec' }, h('h2', { text: 'Pinned' })), grid, recent,
    h('div', { class: 'dt-wps' }, h('span', { text: 'Wallpaper' }), WALLS.map((w) => h('button', { class: 'dt-wp', type: 'button', 'data-wall': w.id, title: w.label, 'aria-label': w.label + ' wallpaper', 'aria-pressed': String(w.id === wallId), style: { background: w.id === 'photo' && hasCustomWallpaper() ? `center / cover url(${customWallpaperUrl()})` : w.swatch }, onClick: () => { if (w.id === 'photo' && !hasCustomWallpaper()) pick.click(); else setWall(w.id); } })), h('button', { class: 'dt-wp-up', type: 'button', onClick: () => pick.click(), text: 'Upload…' })),
    h('div', { class: 'dt-user' }, h('div', { class: 'dt-who' }, avatarNode(who, ctx.cloudAccount?.avatar, 'dt-av'), h('span', { text: who })), h('a', { href: '#/settings', 'aria-label': 'Settings', title: 'Settings', onClick: (e) => { if (!plainClick(e)) return; e.preventDefault(); menu.hidden = true; location.hash = '#/settings'; } }, icon('settings', 20))));
  function paint() {
    const f = q.value.trim().toLowerCase();
    const hit = all.filter((it) => !f || (it.t + ' ' + it.s).toLowerCase().includes(f));
    grid.replaceChildren(...(hit.length ? hit.map((it) => h('a', { class: 'dt-pin', href: it.href, ...(it.ext ? { target: '_blank', rel: 'noopener noreferrer' } : {}), onClick: (e) => goto(it, e) }, h('span', { class: 'dt-pi' }, cicon(it.ico, 26)), h('span', { text: it.t }))) : [h('p', { class: 'dt-none', text: 'No pages match “' + q.value + '”.' })]));
    recent.hidden = !!f;
    recent.replaceChildren(h('div', { class: 'dt-sec' }, h('h2', { text: 'Recommended' })), h('div', { class: 'dt-recgrid' }, rec.map(([t, sub, href, ico]) => h('a', { class: 'dt-recitem', href, onClick: (e) => goto({ href }, e) }, cicon(ico, 22), h('span', {}, h('b', { text: t }), h('small', { text: sub }))))));
  }
  const startBtn = h('button', { class: 'dt-start-btn', type: 'button', 'aria-label': 'Start', 'aria-expanded': 'false', onClick: (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; startBtn.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) q.focus(); } }, icon('apps', 24));
  const away = (e) => { if (!menu.hidden && !menu.contains(e.target) && !startBtn.contains(e.target)) { menu.hidden = true; startBtn.setAttribute('aria-expanded', 'false'); } };
  const esc = (e) => { if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; startBtn.setAttribute('aria-expanded', 'false'); startBtn.focus(); } };
  document.addEventListener('click', away); window.addEventListener('keydown', esc); cleanups.push(() => { document.removeEventListener('click', away); window.removeEventListener('keydown', esc); });
  paint();
  const searchBtn = h('button', { class: 'dt-tsearch', type: 'button', 'aria-label': 'Search', onClick: (e) => { e.stopPropagation(); menu.hidden = false; startBtn.setAttribute('aria-expanded', 'true'); q.focus(); } }, icon('search', 16), h('span', { text: 'Search' }));
  return h('div', { class: 'hs hs-dt' }, wall, h('nav', { class: 'dt-icons', 'aria-label': 'Shortcuts' }, sc.map((k) => link(k, 'dt-ico'))), menu,
    h('div', { class: 'dt-taskbar' }, searchBtn, h('nav', { class: 'dt-tbicons', 'aria-label': 'Taskbar' }, startBtn, bar.map((k) => link(k, 'dt-tb'))), h('div', { class: 'dt-tray' }, extra, h('div', { class: 'dt-clock' }, time, date))));
}

function switchStyle(ctx, cleanups, extra) {
  // Handheld-console home: users and clock on top, one row of big tiles (the chosen one framed in cyan, its name above),
  // a row of round buttons, and button hints along the bottom.
  let s = 0; const { time } = clockEls(ctx, cleanups);
  const who = ctx.cloudAccount?.name || 'Guest';
  const row = h('div', { class: 'sw-row', role: 'tablist', 'aria-label': 'Apps' });
  const title = h('div', { class: 'sw-title' });
  const under = h('div', { class: 'sw-under' });
  const round = [['globe', 'Browser', '#/browse', '#e60012'], ['chat', 'Chat', '#/chat', '#2e9e57'], ['apps', 'Apps', '#/apps', '#f26a1b'], ['history', 'Game history', '#/history', '#2f7fd1'], ['file', 'Notes', '#/notes', '#3aa7d9'], ['user', 'Profile', '#/profile', '#555'], ['settings', 'Settings', '#/settings', '#555']];
  function paint() {
    const k = CATS[s];
    row.replaceChildren(...CATS.map((x, i) => h('button', { class: 'sw-tile', type: 'button', role: 'tab', 'aria-selected': String(i === s), 'data-cat': x.id, 'aria-label': x.label, style: { '--c': x.color }, onClick: () => { if (i === s) open(ctx, k.items[0]); else { s = i; paint(); } } }, icon(x.ico, i === s ? 80 : 56), i === s ? h('span', { class: 'sw-name' }, h('b', { text: x.label }), h('small', { text: x.sub })) : null, i === s ? h('span', { class: 'sw-pill' }, avatarNode(who, ctx.cloudAccount?.avatar, 'sw-pav'), h('b', { text: 'Open' })) : null)));
    title.textContent = k.label;
    under.replaceChildren(...k.items.slice(0, 3).map((it, i) => h('a', { class: 'sw-act' + (i === 0 ? ' first' : ''), href: it.href, ...(it.ext ? { target: '_blank', rel: 'noopener noreferrer' } : {}), onClick: (e) => { if (!plainClick(e)) return; e.preventDefault(); open(ctx, it); } }, it.t)));
    row.querySelector('[aria-selected=true]')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }
  keys(cleanups, (k) => { if (k === 'ArrowRight') { s = Math.min(CATS.length - 1, s + 1); paint(); return true; } if (k === 'ArrowLeft') { s = Math.max(0, s - 1); paint(); return true; } if (k === 'Enter' && !document.activeElement?.closest?.('a, button:not(.sw-tile)')) { open(ctx, CATS[s].items[0]); return true; } return false; });
  paint();
  return h('div', { class: 'hs hs-sw' },
    h('div', { class: 'sw-top' }, h('div', { class: 'sw-who' }, avatarNode(who, ctx.cloudAccount?.avatar, 'sw-av'), h('span', { text: who })), h('div', { class: 'sw-clock' }, time)),
    title, row, under,
    h('nav', { class: 'sw-round', 'aria-label': 'Quick links' }, round.map(([i, l, href, c]) => h('a', { href, title: l, 'aria-label': l, style: { '--c': c }, onClick: (e) => { if (!plainClick(e)) return; e.preventDefault(); location.hash = href; } }, icon(i, 22)))),
    h('div', { class: 'sw-hints' }, h('span', {}, h('i', { class: 'sw-key', text: '↔' }), ' Move'), h('span', {}, h('i', { class: 'sw-key', text: 'A' }), ' Open'), h('span', {}, h('i', { class: 'sw-key', text: '⌨' }), ' Arrow keys and Enter'), extra));
}

const BUILD = { shelf, mosaic, desktop, switch: switchStyle };
/** Renders the chosen style (not 'classic') into root. Returns a cleanup function. */
export function renderStyle(root, ctx, style, extra) {
  const cleanups = [];
  root.append(BUILD[style](ctx, cleanups, extra));
  return () => cleanups.splice(0).forEach((f) => { try { f(); } catch { /* ignore */ } });
}
