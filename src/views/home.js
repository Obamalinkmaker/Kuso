import { h, clear, toast, askForm, confirmDialog } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { formatClock, formatDate } from '../lib/clock.js';
import { MAX_APPS, validateApp, DISCORD_INVITE } from '../lib/apps.js';
import { isHttpUrl, hostOf } from '../shared/url.js';
import { siteIcon, siteIconUrl } from '../lib/site-icons.js';
import { LAYOUTS } from '../lib/widgets.js';
import { recommend, recentlyAdded } from '../lib/game-hub.js';
import { fmtTime } from '../lib/player.js';
import { HOME_STYLES, homeStyleOf, renderStyle } from './home-styles.js';

const DEFAULT_LINKS = [
  { name: 'Wikipedia', url: 'https://www.wikipedia.org/' },
  { name: 'itch.io games', url: 'https://itch.io/games/browser' },
  { name: 'Internet Archive', url: 'https://archive.org/' },
  { name: 'Hacker News', url: 'https://news.ycombinator.com/' },
  { name: 'DuckMath', url: 'https://duckmath.org/' },
];

export function appTile(ctx, app, { manage = false, rerender } = {}) {
  const ico = h('div', { class: 'ico', style: { background: app.color || '#6366f1' }, 'aria-hidden': 'true' });
  const iconSrc = app.icon || siteIconUrl(app.url);
  if (iconSrc) {
    const img = h('img', { src: iconSrc, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => { img.remove(); ico.textContent = app.name[0].toUpperCase(); });
    ico.append(img);
  } else ico.textContent = app.name[0].toUpperCase();
  // Apps open inside Kuso's own browser (through Scramjet for the owner). Ctrl/Cmd/middle-click still opens a real browser tab.
  const a = h('a', { class: 'app-tile', href: app.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': app.name }, ico, h('span', { text: app.name }));
  a.addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); ctx.openUrl(app.url, { newTab: true }); });
  if (!manage) return a;
  const wrap = h('div', { style: { position: 'relative' } }, a,
    h('div', { class: 'app-actions' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Edit ${app.name}`, onClick: async () => {
        const v = await askForm({ title: `Edit ${app.name}`, fields: [{ name: 'name', label: 'Name', value: app.name, maxlength: 24, required: true }, { name: 'url', label: 'Web address', value: app.url, type: 'url', required: true }, { name: 'icon', label: 'Icon image address (optional)', value: app.icon || '', type: 'url' }], validate: (x) => { const r = validateApp(x, ctx.apps.list(), app.id); return r.ok ? '' : r.error; } });
        if (v) { const r = ctx.apps.edit(app.id, v); if (r.ok) { toast('Saved'); rerender(); } else toast(r.error, 'err'); }
      } }, icon('edit', 16)),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Remove ${app.name}`, onClick: async () => {
        if (await confirmDialog(`Remove ${app.name} from your apps?`, 'Remove')) { ctx.apps.remove(app.id); toast('Removed'); rerender(); }
      } }, icon('trash', 16))));
  return wrap;
}

export function addAppTile(ctx, rerender) {
  return h('button', { class: 'app-tile add', type: 'button', 'aria-label': 'Add an app', onClick: async () => {
    const v = await askForm({ title: 'Add an app', note: `You can have up to ${MAX_APPS} apps.`, fields: [{ name: 'name', label: 'Name', maxlength: 24, required: true }, { name: 'url', label: 'Web address', placeholder: 'example.com', required: true }, { name: 'icon', label: 'Icon image address (optional)', type: 'url' }], validate: (x) => { const r = validateApp(x, ctx.apps.list()); return r.ok ? '' : r.error; } });
    if (v) { const r = ctx.apps.add(v); if (r.ok) { toast('Added ' + r.app.name); rerender(); } else toast(r.error, 'err'); }
  } }, h('div', { class: 'ico', style: { background: 'var(--surface-2)', color: 'var(--text)' } }, icon('plus', 22)), h('span', { text: 'Add app' }));
}

export function render(root, ctx) {
  const style = homeStyleOf(ctx.store);
  if (style !== 'classic') { // one of the full-screen home designs
    // The design takes over the whole window (the top bar is covered), so the layout chooser is a round button that floats above every design.
    const full = h('div', { class: 'hs-full' }); root.append(full);
    const choose = (id) => { ctx.store.set('settings.homeStyle', id); window.dispatchEvent(new HashChangeEvent('hashchange')); };
    const menu = h('div', { class: 'hs-menu', role: 'menu', 'aria-label': 'Home layout', hidden: true }, HOME_STYLES.map((o) => h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(o.id === style), 'data-style': o.id, onClick: () => choose(o.id) }, h('b', { text: o.label }), h('small', { text: o.note }))));
    const btn = h('button', { class: 'hs-switch-btn', type: 'button', 'aria-label': 'Change layout', 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: 'Change layout', onClick: (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) menu.querySelector('[aria-checked=true]')?.focus(); } }, icon('apps', 22));
    const closeMenu = (e) => { if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); } };
    const onKey = (e) => { if (e.key === 'Escape' && !menu.hidden) { e.stopPropagation(); menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); } };
    document.addEventListener('click', closeMenu); window.addEventListener('keydown', onKey, true);
    full.append(h('div', { class: 'hs-switcher' }, menu, btn));
    const stop = renderStyle(full, ctx, style);
    return () => { document.removeEventListener('click', closeMenu); window.removeEventListener('keydown', onKey, true); stop(); };
  }
  const cleanups = [];
  let editing = ctx.store.get('home.editOnOpen', false) === true; if (editing) ctx.store.remove('home.editOnOpen');
  const W = ctx.widgets;

  // ---- widget builders (each returns an element) ----
  function heroWidget() {
    const clockEl = h('div', { class: 'clock', 'aria-label': 'Current time' });
    const dateEl = h('div', { class: 'muted' });
    const tick = () => { const d = new Date(); clockEl.textContent = formatClock(d, ctx.store.get('settings.hour12', undefined)); dateEl.textContent = formatDate(d); };
    tick(); const timer = setInterval(tick, 1000); cleanups.push(() => clearInterval(timer));
    const hour = new Date().getHours();
    const greeting = hour < 5 ? 'Up late?' : hour < 12 ? 'Good morning.' : hour < 18 ? 'Good afternoon.' : 'Good evening.';
    const input = h('input', { type: 'search', name: 'q', placeholder: 'Search or enter an address', 'aria-label': 'Search the web or enter a web address', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 500 });
    const form = h('form', { class: 'hero-search', role: 'search', onSubmit: (e) => { e.preventDefault(); if (!ctx.openInput(input.value, { home: true })) input.focus(); } }, icon('search', 18), input, h('button', { class: 'btn primary', type: 'submit' }, 'Search'));
    return h('section', { class: 'hero', 'aria-label': 'Welcome' },
      h('h1', { class: 'wordmark', text: greeting.replace(/\.$/, '') }),
      h('div', { class: 'hero-line' }, clockEl, dateEl),
      form,
      h('a', { class: 'discord-link', href: DISCORD_INVITE, target: '_blank', rel: 'noopener noreferrer', text: 'Join the Discord' })
    );
  }

  function searchWidget() {
    const input = h('input', { type: 'search', name: 'q', placeholder: 'Search or enter an address', 'aria-label': 'Search the web or enter a web address', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 500 });
    const engine = h('select', { 'aria-label': 'Search engine', onChange: (e) => { ctx.engines.setHome(e.target.value === ctx.engines.defaultId() ? '' : e.target.value); } }, ctx.engines.list().map((e) => h('option', { value: e.id, text: e.name, selected: e.id === (ctx.engines.homeId() || ctx.engines.defaultId()) || undefined })));
    const f = h('form', { class: 'home-search', role: 'search', onSubmit: (e) => { e.preventDefault(); if (!ctx.openInput(input.value, { home: true })) input.focus(); } }, icon('search', 18), input, engine, h('button', { class: 'btn primary', type: 'submit' }, 'Go'));
    return h('section', { class: 'card', 'aria-label': 'Search' }, f);
  }

  function featuresWidget() {
    const FEATURES = [
      { id: 'browse', label: 'Browser', text: 'Tabs, bookmarks and private browsing.', ico: 'globe', tint: '#f97316' },
      { id: 'games', label: 'Games', text: 'Play games right in your browser.', ico: 'gamepad', tint: '#8b5cf6' },
      { id: 'chat', label: 'Chat', text: 'Talk with the Kuso community.', ico: 'chat', tint: '#38bdf8' },
      { id: 'settings', label: 'Settings', text: 'Themes, wallpapers and preferences.', ico: 'settings', tint: '#94a3b8' },
    ];
    return h('nav', { class: 'features', 'aria-label': 'Sections' }, FEATURES.map((f) =>
      h('a', { class: 'feature', href: '#/' + f.id, style: { '--tint': f.tint } },
        h('span', { class: 'f-ico', 'aria-hidden': 'true' }, icon(f.ico, 28)),
        h('b', { text: f.label }), h('span', { class: 'muted', text: f.text }), )));
  }

  function appsWidget() {
    const appsHost = h('div', { class: 'apps-grid' });
    const card = h('section', { class: 'card quick-apps', 'aria-label': 'Quick apps' }, h('h2', { text: 'Quick Apps' }), appsHost);
    const paintApps = () => {
      clear(appsHost); card.querySelector('.noapps')?.remove();
      const apps = ctx.apps.list();
      apps.forEach((a) => appsHost.append(appTile(ctx, a)));
      if (apps.length < MAX_APPS) appsHost.append(addAppTile(ctx, paintApps));
      if (!apps.length) appsHost.before(h('p', { class: 'muted noapps', text: 'No apps yet.' }));
    };
    paintApps();
    return card;
  }

  function linksWidget() {
    const linksHost = h('div', { class: 'links' });
    const getLinks = () => { const l = ctx.store.get('links', null); return Array.isArray(l) ? l.filter((x) => x && isHttpUrl(x.url)) : DEFAULT_LINKS; };
    const paintLinks = () => {
      clear(linksHost);
      const links = getLinks();
      links.forEach((l, i) => linksHost.append(h('div', { style: { display: 'flex', gap: '2px', minWidth: 0 } },
        h('a', { class: 'link-item', style: { flex: 1 }, href: l.url, target: '_blank', rel: 'noopener noreferrer', onClick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); ctx.openUrl(l.url, { newTab: true }); } }, siteIcon(l.url, { label: l.name, size: 20 }), h('span', { text: l.name })),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Remove link ${l.name}`, onClick: () => { const next = getLinks().filter((_, j) => j !== i); ctx.store.set('links', next); paintLinks(); } }, icon('close', 16)))));
      if (links.length < 12) linksHost.append(h('button', { class: 'link-item', type: 'button', style: { borderStyle: 'dashed', background: 'transparent' }, onClick: async () => {
        const v = await askForm({ title: 'Add a quick link', fields: [{ name: 'name', label: 'Name', maxlength: 30, required: true }, { name: 'url', label: 'Web address', placeholder: 'example.com', required: true }], validate: (x) => { if (!x.name.trim()) return 'Enter a name.'; const u = x.url.trim(); try { const p = new URL(/^[a-z]+:/i.test(u) ? u : 'https://' + u); return isHttpUrl(p.href) && p.hostname.includes('.') ? '' : 'Enter a valid web address.'; } catch { return 'Enter a valid web address.'; } } });
        if (!v) return;
        const url = new URL(/^[a-z]+:/i.test(v.url.trim()) ? v.url.trim() : 'https://' + v.url.trim()).href;
        if (getLinks().some((l) => l.url === url)) return toast('That link already exists.', 'err');
        ctx.store.set('links', [...getLinks(), { name: v.name.trim(), url }]); paintLinks();
      } }, icon('plus', 16), h('span', { text: 'Add link' })));
    };
    paintLinks();
    return h('section', { class: 'card', 'aria-label': 'Quick links' }, h('h2', { text: 'Quick Links' }), linksHost);
  }

  function playerWidget() {
    const p = ctx.player;
    const art = h('img', { alt: '', width: 44, height: 44 }); const title = h('b'); const sub = h('span', { class: 'muted small' });
    const bar2 = h('i'); const barWrap = h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Playback progress', 'aria-valuemin': 0, 'aria-valuemax': 100 }, bar2);
    const playBtn = h('button', { class: 'icon-btn play-btn', type: 'button', onClick: () => p.toggle() });
    const compact = h('section', { class: 'card compact-player', 'aria-label': 'Music player' },
      h('div', { class: 'top' }, art, h('div', { class: 'info' }, title, sub)), barWrap,
      h('div', { class: 'controls' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous track', onClick: () => p.prev() }, icon('prev')), playBtn,
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next track', onClick: () => p.next() }, icon('next')),
        h('a', { class: 'icon-btn', href: '#/music', 'aria-label': 'Open the full music player' }, icon('music'))));
    const paintPlayer = () => {
      const t = p.current;
      if (!t) { title.textContent = 'No music loaded'; sub.textContent = ctx.catalog.loaded ? 'The music library is unavailable.' : 'Loading…'; playBtn.disabled = true; clear(playBtn).append(icon('play')); art.style.visibility = 'hidden'; return; }
      playBtn.disabled = false; art.src = t.art || ''; art.style.visibility = t.art ? 'visible' : 'hidden';
      title.textContent = t.title;
      sub.textContent = p.state.error || `${t.artist || ''} · ${fmtTime(p.currentTime)} / ${fmtTime(p.duration)}`;
      const pct = p.duration ? (p.currentTime / p.duration) * 100 : 0; bar2.style.width = pct + '%'; barWrap.setAttribute('aria-valuenow', Math.round(pct));
      const playing = p.state.status === 'playing'; clear(playBtn).append(icon(playing ? 'pause' : 'play', 24)); playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    };
    paintPlayer(); cleanups.push(p.subscribe(paintPlayer));
    return compact;
  }

  const gameTiles = (list) => h('div', { class: 'mini-games' }, list.map((g) => h('a', { class: 'mini-game', href: '#/games/' + encodeURIComponent(g.id), title: g.title },
    h('img', { src: g.thumb || '', alt: '', loading: 'lazy', width: 160, height: 100, onError: (e) => { e.target.style.visibility = 'hidden'; } }), h('span', { text: g.title }))));
  // The games list loads in the background; until it is ready these widgets show a short placeholder and then swap in the real thing.
  function whenCatalog(build, label) {
    if (ctx.catalog.loaded) return build();
    const ph = h('section', { class: 'card', 'aria-label': label }, h('h2', { text: label }), h('p', { class: 'muted', role: 'status', text: 'Loading games…' }));
    ctx.catalogReady?.then(() => { if (ph.isConnected) ph.replaceWith(build()); });
    return ph;
  }
  function recentGamesWidget() { return whenCatalog(recentGamesBuild, 'Continue playing'); }
  function picksWidget() { return whenCatalog(picksBuild, 'Game Picks'); }
  function recentGamesBuild() {
    const byId = new Map(ctx.catalog.games.map((g) => [g.id, g]));
    const list = ctx.gameState.recent().map((id) => byId.get(id)).filter(Boolean).slice(0, 6);
    return h('section', { class: 'card', 'aria-label': 'Recently played games' }, h('h2', { text: 'Continue playing' }), list.length ? h('a', { class: 'btn primary sm', id: 'resume-game', href: '#/games/' + encodeURIComponent(list[0].id), style: { marginBottom: '.6rem' } }, icon('play', 14), 'Resume ' + list[0].title) : null, list.length ? gameTiles(list) : h('p', { class: 'muted', text: 'Games you play will show up here, so you can pick up where you left off.' }), h('a', { class: 'btn sm', href: '#/games' }, icon('gamepad', 14), ' All games'));
  }
  function picksBuild() {
    const gs = ctx.gameState; const games = ctx.catalog.games;
    let list = recommend(games, { favorites: gs.favorites(), recent: gs.recent(), plays: gs.plays() }, 6);
    const why = list.length ? 'Based on the games you play and favorite.' : 'Newest additions. Play or favorite a few games to get picks that match your taste.';
    if (!list.length) list = recentlyAdded(games, 6);
    return h('section', { class: 'card', 'aria-label': 'Game picks' }, h('h2', { text: 'Game Picks' }), h('p', { class: 'muted small', text: why }), list.length ? gameTiles(list) : h('p', { class: 'muted', text: 'The games catalogue is not loaded yet.' }));
  }
  function recentSitesWidget() {
    const recent = ctx.browser.recent(6);
    return h('section', { class: 'card', 'aria-label': 'Recent pages' }, h('h2', { text: 'Recent' }),
      recent.length ? h('ul', { class: 'list' }, recent.map((r) => h('li', null, icon('clock', 16), h('a', { class: 'grow', href: r.url, onClick: (e) => { e.preventDefault(); ctx.openUrl(r.url); }, text: r.title || hostOf(r.url) })))) : h('p', { class: 'muted', text: 'Pages you open in the Kuso browser will show up here.' }));
  }
  const BUILD = { hero: heroWidget, search: searchWidget, features: featuresWidget, apps: appsWidget, links: linksWidget, player: playerWidget, recentGames: recentGamesWidget, recentSites: recentSitesWidget, picks: picksWidget };

  // ---- layout + customise mode ----
  const host = h('div', { class: 'widgets' });
  const panel = h('section', { class: 'card stack customize', 'aria-label': 'Customize the home page', hidden: true });
  const toggle = h('button', { class: 'btn sm', type: 'button', 'aria-pressed': 'false', onClick: () => { editing = !editing; paint(); } });
  let dragId = null;

  function wrap(w) {
    let el;
    try { el = BUILD[w.id](); } catch (e) { console.error(e); el = h('div', { class: 'notice err', role: 'alert', text: `The ${w.label} widget failed to load.` }); }
    const box = h('div', { class: 'widget' + (w.wide ? ' w-wide' : '') + (editing ? ' editing' : ''), 'data-widget': w.id }, el);
    if (!editing) return box;
    const vis = W.visible(); const i = vis.findIndex((x) => x.id === w.id);
    const tool = (name, label, fn, disabled) => h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `${label}: ${w.label}`, title: label, disabled: disabled || undefined, onClick: fn }, icon(name, 16));
    box.append(h('div', { class: 'w-tools', role: 'toolbar', 'aria-label': `${w.label} controls` }, h('span', { class: 'w-grip', 'aria-hidden': 'true', title: 'Drag to rearrange' }, icon('move', 16)), h('b', { class: 'small', text: w.label }),
      tool('up', 'Move up', () => { W.move(w.id, -1); paint(); }, i <= 0), tool('down', 'Move down', () => { W.move(w.id, 1); paint(); }, i >= vis.length - 1), tool('eye-off', 'Hide', () => { W.setVisible(w.id, false); paint(); })));
    box.draggable = true;
    box.addEventListener('dragstart', (e) => { dragId = w.id; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', w.id); } catch { /* some browsers need this */ } box.classList.add('dragging'); });
    box.addEventListener('dragend', () => { dragId = null; host.querySelectorAll('.dragging, .drop-before, .drop-after').forEach((n) => n.classList.remove('dragging', 'drop-before', 'drop-after')); });
    box.addEventListener('dragover', (e) => { if (!dragId || dragId === w.id) return; e.preventDefault(); const r = box.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2; box.classList.toggle('drop-after', after); box.classList.toggle('drop-before', !after); });
    box.addEventListener('dragleave', () => box.classList.remove('drop-before', 'drop-after'));
    box.addEventListener('drop', (e) => { e.preventDefault(); if (!dragId) return; const r = box.getBoundingClientRect(); W.moveTo(dragId, w.id, e.clientY > r.top + r.height / 2); dragId = null; paint(); });
    return box;
  }

  function paintPanel() {
    panel.hidden = !editing;
    if (!editing) return;
    const hiddenW = W.all().filter((w) => !w.visible);
    clear(panel).append(h('div', { class: 'row between' }, h('h2', { style: { margin: 0 }, text: 'Customize your home page' }), h('button', { class: 'btn primary sm', type: 'button', onClick: () => { editing = false; paint(); } }, icon('check', 14), ' Done')),
      h('p', { class: 'muted small', text: 'Drag widgets to rearrange them, or use the arrows. Your layout is saved on this device.' }),
      h('div', { class: 'row', role: 'radiogroup', 'aria-label': 'Layout' }, LAYOUTS.map((l) => h('button', { class: 'chip', type: 'button', role: 'radio', 'aria-checked': String(W.layout === l.id), 'aria-pressed': String(W.layout === l.id), title: l.note, onClick: () => { W.setLayout(l.id); paint(); } }, l.label))),
      hiddenW.length ? h('div', null, h('h3', { text: 'Hidden widgets' }), h('div', { class: 'row' }, hiddenW.map((w) => h('button', { class: 'chip', type: 'button', onClick: () => { W.setVisible(w.id, true); paint(); } }, icon('plus', 12), ' ', w.label)))) : h('p', { class: 'muted small', text: 'All widgets are shown.' }),
      h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onClick: async () => { if (await confirmDialog('Restore the default home page layout?', 'Restore')) { W.reset(); paint(); toast('Home layout restored'); } } }, 'Reset layout'), h('a', { class: 'btn sm', href: '#/settings' }, icon('settings', 14), ' More in Settings')));
  }

  function paint() {
    cleanups.splice(0).forEach((f) => { try { f(); } catch { /* ignore */ } });
    host.className = 'widgets layout-' + W.layout + (editing ? ' is-editing' : '');
    clear(host).append(...W.visible().map(wrap));
    if (!W.visible().length) host.append(h('div', { class: 'empty' }, h('p', { text: 'Every widget is hidden.' }), h('button', { class: 'btn', type: 'button', onClick: () => { editing = true; paint(); } }, 'Add widgets')));
    clear(toggle).append(icon('sliders', 14), editing ? ' Editing…' : ' Customize'); toggle.setAttribute('aria-pressed', String(editing));
    paintPanel(); ctx.placeSearch?.();
  }
  paint();
  const stylePick = h('select', { id: 'home-style', 'aria-label': 'Home style', onChange: (e) => { ctx.store.set('settings.homeStyle', e.target.value); window.dispatchEvent(new HashChangeEvent('hashchange')); } }, HOME_STYLES.map((s) => h('option', { value: s.id, selected: s.id === 'classic' || undefined, text: s.label })));
  root.append(h('div', { class: 'home-bar' }, h('label', { class: 'muted small', for: 'home-style', text: 'Home style ' }), stylePick, toggle), panel, host);
  return () => { cleanups.splice(0).forEach((f) => { try { f(); } catch { /* ignore */ } }); };
}
