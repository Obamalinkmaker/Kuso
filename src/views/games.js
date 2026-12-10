import { similarGames } from '../lib/game-hub.js';
import { scramjetActive, scramjetEmbedUrl, SCRAMJET_SANDBOX } from '../lib/scramjet.js';
import { h, clear, toast, debounce, askForm, confirmDialog } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { CATEGORIES, isNew } from '../lib/games.js';
import { FACETS, SORTS, facetCounts, filterGames, recommend, recentlyAdded } from '../lib/game-hub.js';
import { openMenu } from '../lib/menu.js';

function thumb(g) {
  const img = h('img', { src: g.thumb || '', alt: '', loading: 'lazy', width: 320, height: 200 });
  img.addEventListener('error', () => { img.replaceWith(h('div', { style: { aspectRatio: '16 / 10', display: 'grid', placeItems: 'center', background: 'var(--surface-2)', fontSize: '2rem', fontWeight: 800 }, text: g.title[0] })); });
  return img;
}

let showNew = true; // set per render: "New" is meaningless if (nearly) every game is new
function collectionMenu(ctx, g, anchor, rerender) {
  const cols = ctx.collections.list();
  openMenu([
    { header: 'Add to collection' },
    ...cols.map((c) => ({ label: `${c.name} (${c.games.length})`, checked: c.games.includes(g.id), onClick: () => { const r = ctx.collections.toggle(c.id, g.id); toast(r === false ? `Removed from ${c.name}` : r ? `Added to ${c.name}` : 'That collection is full.', r === null ? 'err' : undefined); rerender(); } })),
    cols.length ? { separator: true } : null,
    { label: 'New collection…', icon: 'plus', onClick: async () => {
      const v = await askForm({ title: 'New collection', fields: [{ name: 'name', label: 'Collection name', maxlength: 30, required: true }], submitLabel: 'Create', validate: (x) => { const r = ctx.collections.create(x.name); return r.ok ? (ctx.collections.add(r.collection.id, g.id), '') : r.error; } });
      if (v) { toast('Collection created'); rerender(); }
    } },
  ], { anchor, label: 'Collections' });
}

function gameCard(ctx, g, rerender) {
  const fav = ctx.gameState.isFavorite(g.id);
  const inCols = ctx.collections.containing(g.id).length;
  const link = h('a', { class: 'game-card', href: '#/games/' + encodeURIComponent(g.id), 'aria-label': `${g.title}. ${g.categories.join(', ')}.${g.status === 'unavailable' ? ' Currently unavailable.' : ''}` },
    thumb(g),
    showNew && isNew(g) ? h('span', { class: 'badge new-badge', text: 'New' }) : null,
    h('div', { class: 'meta' }, h('b', { text: g.title }), h('span', { class: 'muted small', text: g.status === 'unavailable' ? 'Unavailable' : g.categories.join(' \u00b7 ') })));
  const favBtn = h('button', { class: 'icon-btn fav' + (fav ? ' on' : ''), type: 'button', 'aria-pressed': String(fav), 'aria-label': `${fav ? 'Remove' : 'Add'} ${g.title} ${fav ? 'from' : 'to'} favorites`, onClick: () => { const now = ctx.gameState.toggleFavorite(g.id); toast(now ? 'Added to favorites' : 'Removed from favorites'); rerender(); } }, icon('star', 18));
  if (fav) favBtn.querySelector('svg').setAttribute('fill', 'currentColor');
  const colBtn = h('button', { class: 'icon-btn fav col' + (inCols ? ' on' : ''), type: 'button', 'aria-haspopup': 'menu', 'aria-label': `Add ${g.title} to a collection`, title: 'Add to collection', onClick: (e) => collectionMenu(ctx, g, e.currentTarget, rerender) }, icon('bookmark', 18));
  return h('div', { class: 'game-wrap', style: { position: 'relative', display: 'flex', flexDirection: 'column' } }, link, favBtn, colBtn);
}

const PAGE = 48;
/** A grid that draws 48 cards, then 48 more each time you scroll near the end (34,000 cards at once froze the page). */
function pagedGrid(list, layout, make) {
  const grid = h('div', { class: 'games-grid' + (layout === 'list' ? ' list' : '') });
  const wrap = h('div', { class: 'stack' }, grid);
  let n = 0; let io = null;
  const more = h('button', { class: 'btn', type: 'button', 'data-act': 'more-games', onClick: () => load() });
  function load() {
    const frag = document.createDocumentFragment();
    for (const g of list.slice(n, n + PAGE)) frag.append(make(g));
    n = Math.min(list.length, n + PAGE); grid.append(frag);
    if (n >= list.length) { more.remove(); io?.disconnect(); } else more.textContent = `Show more (${list.length - n} left)`;
  }
  load();
  if (n < list.length) {
    wrap.append(h('div', { class: 'row', style: { justifyContent: 'center' } }, more));
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver((es) => { if (!wrap.isConnected) { io.disconnect(); return; } if (es.some((e) => e.isIntersecting) && n < list.length) { load(); if (n < list.length) requestAnimationFrame(() => { io.unobserve(more); io.observe(more); }); } }, { rootMargin: '900px 0px' });
      io.observe(more);
    }
  }
  return wrap;
}

function section(title, list, ctx, layout, rerender, extra) {
  if (!list.length) return null;
  return h('section', { class: 'stack', 'aria-label': title }, h('div', { class: 'row between' }, h('h2', { style: { margin: 0 }, text: title }), extra || null), pagedGrid(list, layout, (g) => gameCard(ctx, g, rerender)));
}

function library(root, ctx) {
  const { games: allGames, error } = ctx.catalog;
  const gs = ctx.gameState;
  // Games the visitor hid because they did not load for them (stored on this device only).
  const hidden = new Set(ctx.store.get('games.hidden', []));
  const games = allGames.filter((g) => !hidden.has(g.id));
  const prefs0 = gs.prefs();
  let query = ''; let category = 'All'; let collectionId = ''; let sort = SORTS.some((x) => x.id === prefs0.sort) ? prefs0.sort : 'az';
  const facets = new Set(Array.isArray(prefs0.facets) ? prefs0.facets.filter((f) => FACETS.some((x) => x.id === f)) : []);
  showNew = games.filter((g) => isNew(g)).length < games.length / 2;
  const counts = facetCounts(games);
  const results = h('div', { class: 'stack' });
  const search = h('input', { type: 'search', placeholder: `Search ${games.length} games  ( / )`, 'aria-label': 'Search games', autocomplete: 'off', maxlength: 80 });
  const chips = h('div', { class: 'row chips', role: 'group', 'aria-label': 'Categories' });
  const facetRow = h('div', { class: 'row chips', role: 'group', 'aria-label': 'Play style filters' });
  const colRow = h('div', { class: 'row chips', role: 'group', 'aria-label': 'Collections' });
  const padPill = h('span', { class: 'pill pad', role: 'status', hidden: true });
  const sortSel = h('select', { 'aria-label': 'Sort games', onChange: (e) => { sort = e.target.value; gs.setPrefs({ sort }); paint(); } }, SORTS.map((x) => h('option', { value: x.id, text: x.label, selected: x.id === sort || undefined })));
  const countPill = h('span', { class: 'pill', role: 'status', 'aria-live': 'polite' });
  const favSwitch = h('button', { class: 'btn sm', type: 'button', 'aria-pressed': 'false', onClick: () => { category = category === 'Favorites' ? 'All' : 'Favorites'; collectionId = ''; paint(); } });
  const layoutBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Switch layout', onClick: () => { gs.setPrefs({ layout: gs.prefs().layout === 'grid' ? 'list' : 'grid' }); paint(); } });

  const available = ['All', 'Favorites', ...CATEGORIES.filter((c) => games.some((g) => g.categories.includes(c)))];
  function paintChips() {
    clear(chips);
    available.forEach((c) => chips.append(h('button', { class: 'chip', type: 'button', 'aria-pressed': String(c === category && !collectionId), onClick: () => { category = c; collectionId = ''; paint(); } }, c === 'Favorites' ? [icon('star', 14), ' Favorites'] : c)));
    clear(facetRow).append(h('span', { class: 'muted small', text: 'Play style:' }), ...FACETS.map((f) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(facets.has(f.id)), disabled: !counts[f.id] || undefined, title: counts[f.id] ? `${counts[f.id]} games` : 'No games with this style yet', onClick: () => { if (facets.has(f.id)) facets.delete(f.id); else facets.add(f.id); gs.setPrefs({ facets: [...facets] }); paint(); } }, f.label, ' ', h('span', { class: 'muted', text: String(counts[f.id]) }))),
      facets.size ? h('button', { class: 'chip', type: 'button', onClick: () => { facets.clear(); gs.setPrefs({ facets: [] }); paint(); } }, icon('close', 12), ' Clear') : null);
    clear(colRow).append(h('span', { class: 'muted small', text: 'My collections:' }),
      ...ctx.collections.list().map((c) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(collectionId === c.id), onClick: () => { collectionId = collectionId === c.id ? '' : c.id; category = 'Collection'; if (!collectionId) category = 'All'; paint(); } }, icon('bookmark', 12), ` ${c.name} `, h('span', { class: 'muted', text: String(c.games.length) }))),
      h('button', { class: 'chip', type: 'button', onClick: async () => { const v = await askForm({ title: 'New collection', fields: [{ name: 'name', label: 'Collection name', maxlength: 30, required: true }], submitLabel: 'Create', validate: (x) => { const r = ctx.collections.create(x.name); return r.ok ? '' : r.error; } }); if (v) { toast('Collection created'); paint(); } } }, icon('plus', 12), ' New'));
  }
  function collectionTools() {
    const c = collectionId && ctx.collections.get(collectionId); if (!c) return null;
    return h('div', { class: 'row' }, h('b', { text: c.name }),
      h('button', { class: 'btn sm', type: 'button', onClick: async () => { const v = await askForm({ title: 'Rename collection', fields: [{ name: 'name', label: 'Name', value: c.name, maxlength: 30, required: true }], validate: (x) => { const r = ctx.collections.rename(c.id, x.name); return r.ok ? '' : r.error; } }); if (v) paint(); } }, icon('edit', 14), ' Rename'),
      h('button', { class: 'btn sm danger', type: 'button', onClick: async () => { if (await confirmDialog(`Delete the collection "${c.name}"? The games themselves are not deleted.`, 'Delete')) { ctx.collections.remove(c.id); collectionId = ''; category = 'All'; paint(); } } }, icon('trash', 14), ' Delete'));
  }
  function paint() {
    const layout = gs.prefs().layout;
    clear(layoutBtn).append(icon(layout === 'grid' ? 'list' : 'grid')); layoutBtn.title = layout === 'grid' ? 'Switch to list view' : 'Switch to grid view';
    layoutBtn.setAttribute('aria-label', layoutBtn.title);
    paintChips(); clear(results);
    { const shown = games.length; const favN = gs.favorites().filter((id) => games.some((g) => g.id === id)).length; countPill.textContent = `${shown} game${shown === 1 ? '' : 's'}`;
      const onFav = category === 'Favorites'; favSwitch.setAttribute('aria-pressed', String(onFav)); clear(favSwitch).append(icon('star', 14), onFav ? ' Showing favorites · show all' : ` Favorites (${favN})`); }
    if (error) { results.append(h('div', { class: 'notice err', role: 'alert', text: error })); return; }
    if (!games.length) { results.append(h('p', { class: 'empty', text: 'No games are available yet.' })); return; }
    const byId = new Map(games.map((g) => [g.id, g]));
    const plays = gs.plays();
    if (!query && category === 'All' && !facets.size) {
      const recent = gs.recent().map((id) => byId.get(id)).filter(Boolean).slice(0, 6);
      const favs = gs.favorites().map((id) => byId.get(id)).filter(Boolean);
      const recs = recommend(games, { favorites: gs.favorites(), recent: gs.recent(), plays }, 6);
      const fresh = recentlyAdded(games, 6);
      const cols = ctx.collections.list().filter((c) => c.games.some((id) => byId.has(id)));
      const local = games.filter((g) => g.url.startsWith('/'));
      const online = games.filter((g) => !g.url.startsWith('/'));
      const onlineNote = online.length ? h('p', { class: 'muted small', text: 'Online games are hosted by their publishers. If one stays blank, open it in a new tab or hide it.' }) : null;
      const cloudCard = h('section', { class: 'card row between', 'aria-label': 'Cloud gaming' }, h('div', null, h('h2', { style: { margin: 0 }, text: 'Cloud gaming' }), h('p', { class: 'muted small', style: { margin: 0 }, text: 'Stream full PC and mobile games right here in Kuso.' })), h('a', { class: 'btn primary', href: '#/cloud' }, icon('cloud', 16), ' Open cloud gaming'));
      const pick = (id) => byId.get(id);
      [section('Recently played', recent, ctx, layout, paint, h('button', { class: 'btn sm', type: 'button', onClick: () => { gs.clearRecent(); paint(); } }, 'Clear')), section('Recommended for you', recs, ctx, layout, paint), section('Favorites', favs, ctx, layout, paint),
        section('Recently added', fresh, ctx, layout, paint), ...cols.map((c) => section(c.name, c.games.map(pick).filter(Boolean).slice(0, 6), ctx, layout, paint, h('button', { class: 'btn sm', type: 'button', onClick: () => { collectionId = c.id; category = 'Collection'; paint(); } }, 'See all'))),
        cloudCard, section('Play right here', local, ctx, layout, paint), onlineNote, section('Online games', online, ctx, layout, paint), moreSites(ctx)].forEach((n) => n && results.append(n));
      return;
    }
    const onlyIds = category === 'Favorites' ? gs.favorites() : collectionId ? (ctx.collections.get(collectionId)?.games || []) : undefined;
    const list = filterGames(games, { query, category, facets: [...facets], onlyIds, sort, plays });
    const tools = collectionTools(); if (tools) results.append(tools);
    if (!list.length) {
      const msg = category === 'Favorites' && !query && !facets.size ? 'You have no favorites yet. Use the star on any game.' : collectionId && !query && !facets.size ? 'This collection is empty. Use the bookmark button on a game to add it.' : query ? `No games match "${query}".` : 'No games match these filters.';
      results.append(h('div', { class: 'empty' }, h('p', { text: msg }), h('button', { class: 'btn', type: 'button', onClick: () => { query = ''; search.value = ''; category = 'All'; collectionId = ''; facets.clear(); gs.setPrefs({ facets: [] }); paint(); } }, 'Clear filters')));
      return;
    }
    results.append(h('p', { class: 'muted small', 'aria-live': 'polite', text: `${list.length} game${list.length === 1 ? '' : 's'}` }), pagedGrid(list, layout, (g) => gameCard(ctx, g, paint)));
  }
  search.addEventListener('input', debounce(() => { query = search.value.trim(); paint(); }, 120));
  const restore = hidden.size ? h('button', { class: 'btn sm', type: 'button', onClick: () => { ctx.store.set('games.hidden', []); clear(root); library(root, ctx); } }, `Restore ${hidden.size} hidden game${hidden.size === 1 ? '' : 's'}`) : null;
  const randomBtn = h('button', { class: 'btn sm', type: 'button', id: 'random-game', onClick: () => { const pool = games.filter((g) => g.status !== 'unavailable'); if (pool.length) location.hash = '#/games/' + encodeURIComponent(pool[Math.floor(Math.random() * pool.length)].id); } }, icon('shuffle', 14), ' Random game');
  root.append(h('div', { class: 'toolbar' }, h('div', { class: 'grow' }, search), sortSel, favSwitch, randomBtn, layoutBtn, countPill, padPill), chips, h('details', { class: 'more-filters', open: facets.size > 0 || undefined }, h('summary', { text: 'Play style filters' }), facetRow), colRow, restore, results,
    h('p', { class: 'muted small shortcuts-hint' }, h('kbd', { text: '/' }), ' search \u00b7 ', h('kbd', { text: 'G' }), ' grid or list \u00b7 ', h('kbd', { text: 'F' }), ' favorites \u00b7 ', h('kbd', { text: 'R' }), ' random game \u00b7 Controller: D-pad moves, A opens, B goes back.'));
  paint();

  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(input|textarea|select)$/i.test(e.target?.tagName || '')) return;
    const k = e.key.toLowerCase();
    if (k === '/') { e.preventDefault(); search.focus(); }
    else if (k === 'g') { gs.setPrefs({ layout: gs.prefs().layout === 'grid' ? 'list' : 'grid' }); paint(); }
    else if (k === 'f') { category = category === 'Favorites' ? 'All' : 'Favorites'; collectionId = ''; paint(); }
    else if (k === 'r') { const pool = games.filter((g) => g.status !== 'unavailable'); if (pool.length) location.hash = '#/games/' + encodeURIComponent(pool[Math.floor(Math.random() * pool.length)].id); }
  };
  document.addEventListener('keydown', onKey);
  const paintPad = (pads) => { padPill.hidden = !pads.length; clear(padPill).append(icon('controller', 14), ' ', pads.length ? `Controller: ${pads[0].id.replace(/\s*\(.*$/, '').slice(0, 28)}` : ''); };
  paintPad(ctx.gamepad.connected());
  const unPad = ctx.gamepad.subscribe(paintPad);
  const stopNav = ctx.gamepad.navigate(root.closest('#view') || root, { onBack: () => { if (location.hash !== '#/games') location.hash = '#/games'; } });
  return () => { document.removeEventListener('keydown', onKey); unPad(); stopNav(); };
}

async function detail(root, ctx, id) {
  const g = ctx.catalog.games.find((x) => x.id === id);
  if (!g) { root.append(h('div', { class: 'empty' }, h('h2', { text: 'Game not found' }), h('a', { class: 'btn', href: '#/games' }, 'Back to games'))); return; }
  const fav = () => ctx.gameState.isFavorite(g.id);
  const favBtn = h('button', { class: 'btn', type: 'button', onClick: () => { ctx.gameState.toggleFavorite(g.id); paintFav(); } });
  const paintFav = () => { clear(favBtn).append(icon('star', 18), fav() ? 'Favorited' : 'Add to favorites'); favBtn.setAttribute('aria-pressed', String(fav())); };
  paintFav();
  const stage = h('div', { class: 'player-wrap' });
  // play time: counts seconds while a game is open and this tab is visible, saved every 10 seconds and when you leave
  let ticks = 0; let timer = null;
  const flush = () => { if (ticks > 0) { ctx.gameState.addTime(g.id, ticks); ticks = 0; } };
  const startClock = () => { if (timer) return; timer = setInterval(() => { if (document.visibilityState === 'visible' && stage.querySelector('iframe')) { ticks++; if (ticks >= 10) flush(); } }, 1000); };
  const stopClock = () => { flush(); clearInterval(timer); timer = null; };
  const toggleFs = () => {
    if (document.fullscreenElement) { document.exitFullscreen?.(); return; }
    if (!stage.querySelector('iframe')) { toast('Press Play first.'); return; }
    const p = (stage.requestFullscreen || stage.webkitRequestFullscreen)?.call(stage);
    if (p?.catch) p.catch(() => toast('Fullscreen is not available here.', 'err'));
    else if (!p && !stage.requestFullscreen && !stage.webkitRequestFullscreen) toast('Fullscreen is not available here.', 'err');
  };
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(input|textarea|select)$/i.test(e.target?.tagName || '')) return;
    if (e.key.toLowerCase() === 'f') { e.preventDefault(); toggleFs(); }
    else if (e.key.toLowerCase() === 'p' && !stage.querySelector('iframe') && g.status !== 'unavailable') { e.preventDefault(); launch(); }
  };
  document.addEventListener('keydown', onKey);
  const colBtn = h('button', { class: 'btn', type: 'button', 'aria-haspopup': 'menu', onClick: (e) => collectionMenu(ctx, g, e.currentTarget, paintCol) });
  const paintCol = () => { clear(colBtn).append(icon('bookmark', 18), ctx.collections.containing(g.id).length ? 'In a collection' : 'Add to collection'); };
  paintCol();
  const padPill = h('span', { class: 'pill pad', role: 'status', hidden: true });
  const paintPad = (pads) => { padPill.hidden = !pads.length; clear(padPill).append(icon('controller', 14), ' ', pads.length ? 'Controller connected: press a button inside the game if it does not react' : ''); };
  paintPad(ctx.gamepad.connected()); const unPad = ctx.gamepad.subscribe(paintPad);
  const playBtn = h('button', { class: 'btn primary', type: 'button', disabled: g.status === 'unavailable' }, icon('play', 18), 'Play');
  const note = h('div', { role: 'status', 'aria-live': 'polite' });

  async function launch() {
    note.className = ''; clear(note);
    playBtn.disabled = true;
    // Check that the game actually exists before showing a blank frame.
    let ok = true;
    let why = '';
    const playSrc = g.relay ? '/api/play?u=' + encodeURIComponent(g.url) : '';
    if (g.url.startsWith('/')) { try { const r = await fetch(g.url, { method: 'HEAD' }); ok = r.ok; } catch { ok = false; } }
    // Relay games are fetched by Kuso's server (their host serves the page as plain text); ask first so a dead one gives a clear reason.
    else if (playSrc) { try { const r = await fetch(playSrc); ok = r.ok; if (!ok) why = (await r.json().catch(() => null))?.message || ''; } catch { ok = false; } }
    playBtn.disabled = false;
    if (!ok) { note.className = 'notice err'; note.textContent = why || 'This game could not be loaded right now. Please try again later.'; return; }
    ctx.gameState.recordPlay(g.id);
    clear(stage);
    // Games hosted by their own publishers keep their own origin (allow-same-origin there is the publisher's origin, never Kuso's)
    // so they can save progress and load their assets. Games shipped with Kuso stay in an opaque, storage-less sandbox.
    const external = !g.url.startsWith('/');
    const viaSj = external && !g.relay && /^https?:/i.test(g.url) && await scramjetActive(ctx);
    const frame = h('iframe', external
      ? { class: 'player-frame', title: g.title, src: g.relay ? playSrc : viaSj ? await scramjetEmbedUrl(g.url) : g.url, sandbox: g.relay ? 'allow-scripts allow-forms allow-pointer-lock allow-popups allow-downloads' : viaSj ? SCRAMJET_SANDBOX : 'allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-popups allow-popups-to-escape-sandbox', allow: 'fullscreen; autoplay; gamepad', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' }
      : { class: 'player-frame', title: g.title, src: g.url, sandbox: 'allow-scripts allow-pointer-lock', allow: 'fullscreen; gamepad', allowfullscreen: true, referrerpolicy: 'no-referrer' });
    const toolbar = h('div', { class: 'row', style: { margin: '.6rem 0' } },
      h('button', { class: 'btn sm', type: 'button', onClick: () => toggleFs() }, icon('fullscreen', 16), 'Fullscreen (F)'),
      h('button', { class: 'btn sm', type: 'button', onClick: () => { clear(stage); } }, icon('close', 16), 'Close game'),
      external ? h('button', { class: 'btn sm', type: 'button', onClick: () => { ctx.store.set('games.hidden', [...new Set([...ctx.store.get('games.hidden', []), g.id])]); toast(`${g.title} hidden. You can restore it from the games page.`); location.hash = '#/games'; } }, icon('close', 16), "Doesn't work? Hide it") : null,
      external ? h('a', { class: 'btn sm', href: g.url, target: '_blank', rel: 'noopener noreferrer' }, icon('external', 16), 'Open in a new tab', h('span', { class: 'sr-only', text: `(opens ${g.title} on its own site)` })) : null,
      h('span', { class: 'muted small', text: g.controls ? 'Controls: ' + g.controls : '' }));
    if (external && !viaSj && ctx.blockedGames?.has(g.id)) stage.append(h('p', { class: 'notice warn', text: 'This game’s site refuses to be shown inside other pages. Use “Open in a new tab”' + (ctx.cloudAccount?.proxy ? '' : '.') }));
    if (external) stage.append(h('p', { class: 'muted small', text: 'This game is hosted by its publisher. If the frame stays blank, the site may not allow being shown here. Use "Open in a new tab".' }));
    stage.append(frame, toolbar);
    frame.addEventListener('load', () => frame.focus());
    startClock();
  }
  playBtn.addEventListener('click', launch);

  root.append(
    h('a', { class: 'btn sm', href: '#/games', style: { marginBottom: '1rem' } }, icon('back', 16), 'All games'),
    h('div', { class: 'row', style: { alignItems: 'flex-start' } },
      h('div', { style: { flex: '1 1 300px', maxWidth: '420px' } }, thumb(g)),
      h('div', { class: 'stack', style: { flex: '2 1 300px' } },
        h('h1', { text: g.title }),
        h('div', { class: 'row' }, g.categories.map((c) => h('span', { class: 'badge', text: c })), g.tags.map((t) => h('span', { class: 'chip', style: { cursor: 'default', minHeight: '28px' }, text: t }))),
        h('p', { text: g.description }),
        g.source ? h('p', { class: 'muted small' }, h('b', { text: 'Source attribution: ' }), g.source) : null,
        g.controls ? h('p', { class: 'muted' }, h('b', { text: 'Controls: ' }), g.controls) : null,
        g.status === 'unavailable' ? h('div', { class: 'notice warn', text: 'This game is currently unavailable.' }) : null,
        h('div', { class: 'row' }, playBtn, favBtn, colBtn), padPill)),
    note, stage);
  const sim = similarGames(ctx.catalog.games, g, 6, new Set(ctx.store.get('games.hidden', [])));
  if (sim.length) root.append(h('section', { class: 'card stack', id: 'similar-games', 'aria-label': 'Similar games', style: { marginTop: '1rem' } }, h('h2', { text: 'Similar games' }), h('div', { class: 'mini-games' }, sim.map((x) => h('a', { class: 'mini-game', href: '#/games/' + encodeURIComponent(x.id), title: x.title }, h('img', { src: x.thumb || '', alt: '', loading: 'lazy', width: 160, height: 100, onError: (e) => { e.target.style.visibility = 'hidden'; } }), h('span', { text: x.title }))))));
  return () => { stopClock(); document.removeEventListener('keydown', onKey); unPad(); if (document.fullscreenElement) document.exitFullscreen?.(); clear(stage); };
}

export async function render(root, ctx, parts) {
  const sub = parts[0];
  if (sub) return detail(root, ctx, sub);
  root.append(h('div', { class: 'row between' }, h('h1', { text: 'Games' }),
    h('div', { class: 'row' }, h('a', { class: 'btn sm', id: 'games-history', href: '#/history' }, icon('clock', 16), 'History'), h('a', { class: 'btn sm', id: 'games-aero', href: '/aero/index.html', target: '_blank', rel: 'noopener' }, icon('external', 16), 'Aero Games (original page)'), h('a', { class: 'btn sm', href: 'https://duckmath.org/g4m3s.html', target: '_blank', rel: 'noopener noreferrer' }, icon('external', 16), 'More games on DuckMath', h('span', { class: 'sr-only', text: '(opens duckmath.org in a new tab)' })))));
  return library(root, ctx);
}

const SITES = [['CrazyGames', 'https://www.crazygames.com/'], ['Poki', 'https://poki.com/'], ['Y8', 'https://www.y8.com/']];
function moreSites(ctx) {
  return h('section', { class: 'card stack', 'aria-label': 'More game sites' },
    h('h2', { text: 'More game sites' }),
    h('p', { class: 'muted small', text: 'These big game portals do not allow their pages to be embedded in other sites. With the web proxy on, they open inside Kuso through the proxy; otherwise they open in a new tab.' }),
    h('div', { class: 'row' }, ...SITES.map(([name, href]) => h('a', { class: 'btn sm', href, target: '_blank', rel: 'noopener noreferrer', onClick: (e) => { if (!ctx.cloudAccount?.proxy || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); ctx.openUrl(href, { newTab: true }); } }, name, h('span', { class: 'sr-only', text: ' (opens in a new tab)' })))));
}
