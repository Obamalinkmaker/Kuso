import './start.js'; // must stay first: stops Kuso from starting when it is nested inside another page
import { mountCustom } from './lib/custom.js';
import { store } from './lib/store.js';
import { h, clear, toast } from './lib/dom.js';
import { icon } from './lib/icons.js';
import { createAppsModel, DISCORD_INVITE } from './lib/apps.js';
import { createBrowserModel } from './lib/browser.js';
import { createGameState, buildCatalog } from './lib/games.js';
import { createAccounts } from './lib/accounts.js';
import { classifyInput, buildSearchUrl, hostOf } from './shared/url.js';
import { normalizeAppearance, applyAppearance, loadCustomWallpaper, loadCustomFont } from './lib/appearance.js';
import { backendHealth, api } from './lib/api.js';
import { createCloudAccount } from './lib/cloud-account.js';
import { createEngines } from './lib/engines.js';
import { createCollections } from './lib/game-hub.js';
import { createGamepad } from './lib/gamepad.js';
import { createWidgets } from './lib/widgets.js';
import { createSidebar } from './lib/sidebar.js';
import { openMenu } from './lib/menu.js';
import { createCloak, addCustomCloaks } from './lib/cloak.js';
import { showDecoy } from './lib/decoy.js';
import { createTabSearch } from './lib/tabsearch.js';
import { pinnedGroup, activatePin } from './lib/pins-ui.js';
import { createPlayer, BUILTIN_ART } from './lib/player.js';
import { createMusicStore } from './lib/music-store.js';
import { renderMini } from './views/mini.js';
import { createOmnibar } from './views/omnibar.js';

const navAllowed = (id) => id !== 'proxy' || ctx.cloudAccount.proxy;
const NAV = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'browse', label: 'Browser', icon: 'globe' },
  { id: 'games', label: 'Games', icon: 'gamepad' },
  { id: 'movies', label: 'Movies', icon: 'film' },
  { id: 'cloud', label: 'Cloud', icon: 'cloud' },
  { id: 'music', label: 'Music', icon: 'music' },
  { id: 'chat', label: 'Chat', icon: 'chat' },
  { id: 'proxy', label: 'Proxy', icon: 'shield' },
  { id: 'account', label: 'Account', icon: 'user' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'notes', label: 'Notes', icon: 'edit' },
  { id: 'apps', label: 'Apps', icon: 'apps' },
  { id: 'discord', label: 'Discord', icon: 'discord', external: DISCORD_INVITE },
];
const VIEWS = {
  home: () => import('./views/home.js'),
  browse: () => import('./views/browse.js'),
  games: () => import('./views/games.js'),
  movies: () => import('./views/movies.js'),
  cloud: () => import('./views/cloud.js'),
  proxy: () => import('./views/proxy.js'),
  account: () => import('./views/account.js'),
  music: () => import('./views/music.js'),
  chat: () => import('./views/chat.js'),
  profile: () => import('./views/profile.js'),
  settings: () => import('./views/settings.js'),
  apps: () => import('./views/apps.js'),
  notes: () => import('./views/notes.js'),
  history: () => import('./views/history.js'),
};

const cloud = createCloudAccount(store, api);
const player = createPlayer({ store });
const ctx = {
  store,
  api,
  engines: createEngines(store),
  collections: createCollections(store),
  music: createMusicStore({ store, cloud, getBuiltin: () => ctx.tracks }),
  tracks: [],
  player,
  gamepad: createGamepad(),
  widgets: createWidgets(store),
  sidebarPrefs: null,
  apps: createAppsModel(store),
  browser: createBrowserModel(store),
  gameState: createGameState(store),
  accounts: createAccounts(store),
  cloudAccount: cloud,
  health: backendHealth,
  catalog: { games: [], loaded: false, error: '' },
  appearance: normalizeAppearance(store.get('appearance', null)),
  setAppearance(next, { save = true } = {}) {
    ctx.appearance = normalizeAppearance(next);
    if (save) store.set('appearance', ctx.appearance);
    applyAppearance(ctx.appearance);
  },
  searchTemplate() {
    return ctx.engines.template();
  },
  /** Open whatever the user typed (URL or query) in a browser tab. */
  openInput(text, { home = false } = {}) {
    const r = classifyInput(text, home ? ctx.engines.homeTemplate() : ctx.searchTemplate(), ctx.engines.shortcuts());
    if (r.type === 'empty') return false;
    ctx.openUrl(r.url);
    return true;
  },
  openUrl(url, { newTab = false, private: priv = false } = {}) {
    const b = ctx.browser;
    const blank = b.active && !b.urlOf(b.active);
    const res = priv ? b.openTab(url, { private: true }) : newTab && !blank ? b.openTab(url) : b.navigate(b.activeId, url);
    if (res.ok === false) { toast(res.error, 'err'); return; }
    ctx.go('browse');
  },
  go(path) { location.hash = '#/' + path; },
  placeSearch: () => placeSearch(),
  searchUrl: (q) => buildSearchUrl(ctx.searchTemplate(), q),
};
ctx.cloak = createCloak(store);
ctx.navAllowed = navAllowed;
ctx.tabSearch = createTabSearch(ctx);

player.onTrackStart((t) => { if (!t.local) ctx.music.recordPlay(t); });
ctx.sidebarPrefs = createSidebar(store, NAV.map((n) => n.id));
ctx.catalogReady = null; // set to the loading promise below

// The games list is ~18 MB of JSON, so it loads in the background; only pages that need it wait for it.
ctx.catalog = { games: [], loaded: false, error: '' }; ctx.blockedGames = new Set();
async function loadData() {
  try {
    const [g, dead] = await Promise.all([
      fetch('/data/games.json').then((r) => { if (!r.ok) throw new Error('games ' + r.status); return r.json(); }),
      fetch('/data/dead-games.json').then((r) => (r.ok ? r.json() : null)).catch(() => null), // optional: written by scripts/check-games.mjs
    ]);
    const deadIds = new Set(dead?.dead || []); ctx.blockedGames = new Set(dead?.blocked || []);
    const mine = await fetch('/custom/manifest.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null); // your own games and cloaks from custom/
    if (mine && Array.isArray(mine.skipped) && mine.skipped.length) setTimeout(() => toast(`Kuso skipped ${mine.skipped.length} file${mine.skipped.length > 1 ? 's' : ''} in custom/ (names can use letters, numbers, spaces, dots, dashes and underscores only): ${mine.skipped.slice(0, 3).join(', ')}`, 'error'), 1500);
    ctx.customCloaks = mine && Array.isArray(mine.cloaks) ? mine.cloaks : [];
    if (ctx.customCloaks.length) { addCustomCloaks(ctx.customCloaks); ctx.cloak.apply(); }
    const own = mine && Array.isArray(mine.games) ? mine.games : [];
    ctx.catalog = { ...buildCatalog([...own.map((raw) => ({ raw, source: 'custom' })), ...(g.games || []).filter((raw) => !deadIds.has(raw.id)).map((raw) => ({ raw, source: raw.source || 'catalog' }))]), loaded: true, error: '' };
  } catch (e) {
    ctx.catalog = { games: [], loaded: true, error: 'The games catalogue could not be loaded (' + e.message + ').' };
  }
}
// The bundled tracks are small, so they load straight away. They share the server's id scheme ("zy:<id>") so playlists and favourites can mix them with Audius tracks.
async function loadTracks() {
  try {
    const t = await fetch('/audio/tracks.json').then((r) => { if (!r.ok) throw new Error('tracks ' + r.status); return r.json(); });
    ctx.tracks = (t.tracks || []).map((x) => ({ ...x, id: 'zy:' + x.id, source: 'builtin', art: BUILTIN_ART(x.id), streamable: true }));
    player.setCatalogue(ctx.tracks, { fillQueue: false });
  } catch { ctx.tracks = []; }
}

// ---- shell -----------------------------------------------------------------------------------
const sidebar = document.getElementById('sidebar');
const view = document.getElementById('view');
const menuBtn = document.getElementById('menu-btn');
const scrim = document.getElementById('scrim');
const mobile = window.matchMedia('(max-width: 820px)');

function quickAccess() {
  const p = ctx.sidebarPrefs.state; const b = ctx.browser;
  const open = (url) => ctx.openUrl(url, { newTab: true });
  const marks = p.showBookmarks ? b.bookmarks().slice(0, 6) : [];
  const tabs = p.showRecent ? b.tabs.filter((t) => !t.private && b.urlOf(t)).slice(-5).reverse() : [];
  return { shortcuts: p.shortcuts, marks, tabs, open };
}
function buildPanels(host) {
  clear(host);
  const q = quickAccess();
  const group = (title, items) => items.length ? h('div', { class: 'sb-group' }, h('h3', { text: title }), h('ul', { class: 'sb-list' }, items)) : null;
  const link = (ico, label, title, onClick) => h('li', null, h('button', { class: 'sb-link', type: 'button', title, onClick }, icon(ico, 16), h('span', { text: label })));
  host.append(
    pinnedGroup(ctx, { open: q.open, close: () => setDrawer(false) }),
    group('Bookmarks', q.marks.map((m) => link('star', m.title || hostOf(m.url), m.url, () => { setDrawer(false); ctx.openUrl(m.url, { newTab: true }); }))),
    group('Recent tabs', q.tabs.map((t) => link('tabs', t.title || hostOf(ctx.browser.urlOf(t)), ctx.browser.urlOf(t), () => { setDrawer(false); ctx.browser.activate(t.id); ctx.go('browse'); }))));
}
function openQuickMenu(anchor) {
  const q = quickAccess();
  const items = [];
  if (q.shortcuts.length) items.push({ header: 'Pinned' }, ...q.shortcuts.map((s) => ({ label: s.label, icon: s.icon, onClick: () => activatePin(ctx, s, q.open) })));
  if (q.marks.length) items.push({ header: 'Bookmarks' }, ...q.marks.map((m) => ({ label: m.title || hostOf(m.url), icon: 'star', onClick: () => ctx.openUrl(m.url, { newTab: true }) })));
  if (q.tabs.length) items.push({ header: 'Recent tabs' }, ...q.tabs.map((t) => ({ label: t.title || hostOf(ctx.browser.urlOf(t)), icon: 'tabs', onClick: () => { ctx.browser.activate(t.id); ctx.go('browse'); } })));
  if (!items.length) items.push({ label: 'Nothing here yet. Add shortcuts in Settings.', icon: 'settings', onClick: () => ctx.go('settings') });
  openMenu(items, { anchor, label: 'Quick access' });
}

function applySidebarPrefs() {
  const p = ctx.sidebarPrefs.state;
  document.body.dataset.sidebar = p.layout; document.body.dataset.sbstyle = p.style; document.body.dataset.sbcollapsed = String(p.collapsed);
}
function buildSidebar() {
  clear(sidebar);
  const p = ctx.sidebarPrefs.state;
  applySidebarPrefs();
  sidebar.append(h('a', { class: 'brand', href: '#/home', 'aria-label': 'Kuso home' }, h('span', { class: 'logo', 'aria-hidden': 'true' }), h('span', { text: 'Kuso' })),
    h('button', { class: 'icon-btn sb-collapse', type: 'button', 'aria-label': p.collapsed ? 'Expand the sidebar' : 'Collapse the sidebar', 'aria-pressed': String(p.collapsed), title: p.collapsed ? 'Expand the sidebar' : 'Collapse the sidebar', onClick: () => ctx.sidebarPrefs.toggleCollapsed() }, icon('sidebar', 18)));
  for (const n of p.order.map((id) => NAV.find((x) => x.id === id)).filter((x) => x && !p.hidden.includes(x.id) && navAllowed(x.id))) {
    const a = h('a', { class: 'nav-link', id: 'nav-' + n.id, title: n.label, href: n.external || '#/' + n.id, ...(n.external ? { target: '_blank', rel: 'noopener noreferrer' } : {}) },
      icon(ctx.sidebarPrefs.iconFor(n.id, n.icon)), h('span', { text: n.label }), n.external ? h('span', { class: 'sr-only', text: '(opens in a new tab)' }) : null);
    sidebar.append(a);
  }
  const panels = h('div', { class: 'sb-panels', 'aria-label': 'Quick access' });
  buildPanels(panels);
  sidebar.append(h('button', { class: 'icon-btn sb-quick', type: 'button', 'aria-haspopup': 'menu', 'aria-label': 'Quick access: shortcuts, bookmarks and recent tabs', title: 'Quick access', onClick: (e) => openQuickMenu(e.currentTarget) }, icon('bookmark', 18)),
    h('div', { class: 'nav-spacer' }), panels, h('div', { class: 'nav-foot', text: store.persistent ? 'Settings are saved on this device.' : 'Storage is unavailable: settings last for this session only.' }));
  if (typeof topSearch !== 'undefined') placeSearch();
  const cur = location.hash.replace(/^#\/?/, '').split('/')[0] || 'home';
  document.getElementById('nav-' + cur)?.setAttribute('aria-current', 'page');
}
ctx.sidebarPrefs.subscribe(() => buildSidebar());
// the web proxy page exists only for the owner account
ctx.cloudAccount.onChange(() => { buildSidebar(); if (currentName === 'proxy' && !ctx.cloudAccount.proxy) location.hash = '#/home'; });
let panelTimer = 0;
const refreshPanels = () => { clearTimeout(panelTimer); panelTimer = setTimeout(() => { const host = sidebar.querySelector('.sb-panels'); if (host) buildPanels(host); }, 150); };
ctx.browser.subscribe(refreshPanels); store.subscribe('bookmarks', refreshPanels);

// One global search/address bar. It lives in the header on desktop and in the top bar on phones.
const topSearch = createOmnibar(ctx, { template: () => (currentName === 'home' ? ctx.engines.homeTemplate() : ctx.searchTemplate()), onSubmit: (t) => ctx.openInput(t, { home: currentName === 'home' }), placeholder: 'Search or enter a web address', label: 'Search or enter a web address' });
topSearch.el.classList.add('topsearch');
topSearch.el.querySelector('form').append(h('kbd', { class: 'kbd', 'aria-hidden': 'true', text: 'Ctrl K' }));
let currentName = 'home';
function placeSearch() {
  if (currentName === 'browse' || (currentName === 'home' && ctx.widgets.isVisible('search'))) { topSearch.el.remove(); return; } // the browser view and the home search widget have their own bar
  if (mobile.matches) document.getElementById('topbar').append(topSearch.el);
  else sidebar.querySelector('.nav-foot').before(topSearch.el);
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && topSearch.el.isConnected) { e.preventDefault(); topSearch.input.focus(); }
});

function setDrawer(open) {
  document.body.classList.toggle('nav-open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  scrim.hidden = !open;
  syncInert();
  if (open) sidebar.querySelector('a.nav-link')?.focus();
}
function syncInert() {
  const hidden = mobile.matches && !document.body.classList.contains('nav-open');
  if (hidden) sidebar.setAttribute('inert', ''); else sidebar.removeAttribute('inert');
}
menuBtn.append(icon('menu', 22));
menuBtn.addEventListener('click', () => setDrawer(!document.body.classList.contains('nav-open')));
scrim.addEventListener('click', () => { setDrawer(false); menuBtn.focus(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('nav-open')) { setDrawer(false); menuBtn.focus(); } });
mobile.addEventListener('change', () => { setDrawer(false); placeSearch(); });

// ---- routing ---------------------------------------------------------------------------------
let cleanup = null;
let routeToken = 0;
/** Height of the navigation bar that sits above the page (0 when the navigation is a side panel). Full-window pages use it to size themselves. */
function syncChrome() {
  const mob = mobile.matches; const bar = mob ? document.getElementById('topbar') : sidebar;
  const top = !mob && document.body.dataset.sidebar === 'side' ? 0 : Math.ceil(bar?.getBoundingClientRect().height || 0);
  document.body.style.setProperty('--chrome-h', top + 'px');
  // Space taken by the mini player along the bottom, so full-window pages end above it instead of running underneath. An open (expanded) player floats over the page, so it keeps the last collapsed size.
  const mp = document.getElementById('miniplayer');
  if (mp && !mp.classList.contains('expanded')) { const ph = mp.hidden ? 0 : Math.ceil(mp.getBoundingClientRect().height) + 14; document.body.style.setProperty('--player-h', ph + 'px'); }
}
window.addEventListener('resize', syncChrome); mobile.addEventListener('change', syncChrome);
if (window.ResizeObserver) { const ro = new ResizeObserver(syncChrome); ro.observe(sidebar); ro.observe(document.getElementById('topbar')); const mpEl = document.getElementById('miniplayer'); if (mpEl) { ro.observe(mpEl); new MutationObserver(syncChrome).observe(mpEl, { attributes: true, attributeFilter: ['hidden', 'class'] }); } }
let firstRoute = true; // do not steal focus on the initial page load (keeps the skip link as the first Tab stop)
const titles = { home: 'Home', browse: 'Browse', games: 'Games', movies: 'Movies & Shows', cloud: 'Cloud', account: 'Account', music: 'Music', chat: 'Community Chat', settings: 'Settings', apps: 'Apps & Tools', notes: 'Notes', history: 'Game history', proxy: 'Proxy', profile: 'Profile' };

async function route() {
  const token = ++routeToken;
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  let name = parts[0] || 'home';
  if (name === 'proxy' && !ctx.cloudAccount.proxy) { const hl = await ctx.health().catch(() => null); ctx.cloudAccount.setOpen(hl?.scramjetOpen); }
  if (name === 'proxy' && !ctx.cloudAccount.proxy) { await Promise.race([ctx.cloudAccount.ready, new Promise((r) => setTimeout(r, 4000))]); if (token !== routeToken) return; } // a reload on #/proxy must wait until we know who is signed in
  if (!VIEWS[name] || !navAllowed(name)) { name = 'home'; try { history.replaceState(null, '', '#/home'); } catch { /* ignore */ } } // unknown address: show Home and fix the URL
  currentName = name; placeSearch();
  document.body.toggleAttribute('data-fill', name === 'browse' || (name === 'cloud' && parts[1] === 'gaming')); // these pages fill the window; the navigation stays
  syncChrome();
  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  setDrawer(false);
  sidebar.querySelectorAll('.nav-link').forEach((a) => a.removeAttribute('aria-current'));
  document.getElementById('nav-' + name)?.setAttribute('aria-current', 'page');
  document.title = `${titles[name]} · Kuso`;
  clear(view).append(h('div', { class: 'empty' }, h('span', { class: 'spinner', role: 'status', 'aria-label': 'Loading' })));
  if ((name === 'games' || name === 'history') && !ctx.catalog.loaded) { await ctx.catalogReady; if (token !== routeToken) return; } // these pages need the games list
  try {
    const mod = await VIEWS[name]();
    if (token !== routeToken) return;
    clear(view);
    const done = (await mod.render(view, ctx, parts.slice(1))) || null;
    if (token !== routeToken) { if (done) { try { done(); } catch { /* ignore */ } } return; } // navigated away mid-render
    cleanup = done;
    if (name !== 'browse') mountCustom(view, name, ctx).catch(() => {}); // pages you dropped in custom/<page>/
  } catch (e) {
    if (token !== routeToken) return;
    console.error(e);
    clear(view).append(h('div', { class: 'card stack', role: 'alert' }, h('h2', { text: 'This page failed to load' }), h('p', { class: 'muted', text: 'Something went wrong while opening this section. Reloading usually fixes it.' }), h('button', { class: 'btn primary', type: 'button', onClick: () => location.reload(), text: 'Reload' })));
  }
  const showMini = name !== 'home' && name !== 'music';
  renderMini(document.getElementById('miniplayer'), ctx, showMini);
  document.body.classList.toggle('has-mini', showMini && !!player.current && player.engaged);
  if (!firstRoute) view.focus({ preventScroll: true }); // move focus to the new page content for keyboard and screen-reader users
  firstRoute = false;
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);
player.subscribe(() => { const showMini = !['', 'home', 'music'].includes(location.hash.replace(/^#\/?/, '').split('/')[0]); document.body.classList.toggle('has-mini', showMini && !!player.current && player.engaged); });

showDecoy(ctx.store); // before anything else paints
ctx.catalogReady = loadData();
const tracksReady = loadTracks();
(async function boot() {
  buildSidebar();
  syncInert();
  applyAppearance(ctx.appearance);
  await Promise.all([loadCustomWallpaper().then((has) => { if (has) applyAppearance(ctx.appearance); }), loadCustomFont().then((has) => { if (has) applyAppearance(ctx.appearance); })]);
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (ctx.appearance.mode === 'system') applyAppearance(ctx.appearance); });
  const hp = ctx.health(); hp.then((hl) => cloud.setOpen(hl?.scramjetOpen)).catch(() => {}); // warm the backend probe; views read the cached result
  hp.then(async (hh) => {
    let changed = false;
    if (hh.features?.accounts) changed = await ctx.cloudAccount.init().catch(() => false); else ctx.cloudAccount.markReady();
    if (changed) { location.reload(); return; }
    await tracksReady; await startMusic();
  });
  await route();
})();


// ---- music: load the library, put back the saved queue and preferences, then keep saving them -------------------------
let musicSaveTimers = {};
function queueSnapshot() {
  const items = player.queue.items.filter((t) => !t.local);
  const cur = player.queue.current;
  const index = Math.max(0, items.findIndex((t) => t.id === cur?.id));
  return { items, index, position: Math.floor(player.currentTime || 0) };
}
async function startMusic() {
  await ctx.music.init();
  const [q, prefs] = await Promise.all([ctx.music.loadQueue(), ctx.music.loadPrefs()]);
  if (prefs && Object.keys(prefs).length) player.applyPrefs(prefs);
  if (q?.items?.length) player.restore(q.items, q.index, q.position); else player.fillFromCatalogue();
  let qSig = ''; let pSig = '';
  const saveQueue = (force) => {
    if (!player.engaged) return; // a default queue you never played is not saved
    const snap = queueSnapshot(); const sig = snap.items.map((t) => t.id).join('|') + '#' + snap.index;
    if (!force && sig === qSig) return; qSig = sig;
    clearTimeout(musicSaveTimers.q); musicSaveTimers.q = setTimeout(() => ctx.music.saveQueue(queueSnapshot()), force ? 0 : 700);
  };
  qSig = (() => { const s = queueSnapshot(); return s.items.map((t) => t.id).join('|') + '#' + s.index; })();
  const savePrefs = () => {
    const p = { volume: player.state.volume, muted: !!player.state.muted, shuffle: !!player.state.shuffle, repeat: player.queue.repeat };
    const sig = JSON.stringify(p); if (sig === pSig) return; const first = pSig === ''; pSig = sig; if (first) return;
    clearTimeout(musicSaveTimers.p); musicSaveTimers.p = setTimeout(() => ctx.music.savePrefs(p), 800);
  };
  player.subscribe(() => { saveQueue(false); savePrefs(); });
  player.audio.addEventListener('pause', () => saveQueue(true)); // remember the position when playback stops
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') ctx.music.saveQueueBeacon(queueSnapshot()); });
  ctx.musicReady = true;
  if (ctx.music.imported && (ctx.music.imported.favorites || ctx.music.imported.playlists)) toast('Music saved on this device was added to your account.');
}

// ---- one-time clean-up of data left behind by a removed feature ----------------------------------------------------
(function removeLegacyAiData() {
  try { for (const k of store.keys()) if (k === 'ai' || k.startsWith('ai.')) store.remove(k); } catch { /* ignore */ }
  try { globalThis.caches?.keys().then((names) => names.filter((n) => /webllm|mlc|tvmjs/i.test(n)).forEach((n) => globalThis.caches.delete(n))); } catch { /* ignore */ }
  try { globalThis.indexedDB?.databases?.().then((dbs) => dbs.filter((d) => /webllm|mlc|tvmjs/i.test(d.name || '')).forEach((d) => globalThis.indexedDB.deleteDatabase(d.name))); } catch { /* ignore */ }
})();

document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') ctx.cloudAccount.keepalive(); });
window.__kuso = ctx; // exposed for debugging and automated browser tests
