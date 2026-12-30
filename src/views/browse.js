// The browser: unlimited tabs, pinned tabs, tab groups, drag-and-drop ordering, private tabs, recently closed tabs,
// desktop/mobile view, fullscreen, per-site permissions, bookmarks/history library. Pages are shown in sandboxed frames; sites that refuse framing open in a normal tab.
import { scramjetActive, scramjetEmbedUrl, SCRAMJET_SANDBOX } from '../lib/scramjet.js';
import { h, clear, toast, askForm, confirmDialog } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { siteIcon } from '../lib/site-icons.js';
import { hostOf, canLikelyEmbed, classifyInput, toEmbedUrl } from '../shared/url.js';
import { openMenu, contextMenu } from '../lib/menu.js';
import { GROUP_COLORS, PERMISSIONS } from '../lib/browser.js';
import { createOmnibar } from './omnibar.js';
import { createLibrary } from './library.js';
import { createDisguise } from '../lib/disguise.js';
import { appTile } from './home.js';
import { readableDocs, langName } from '../lib/translate.js';
import { openTranslate } from '../lib/translate-ui.js';

const LOAD_TIMEOUT_MS = 10000;
const AWAKE_FRAMES = (() => {
  // Adapt the warm-tab budget to the device instead of using one fixed value.
  const memory = Number(globalThis.navigator?.deviceMemory) || 4;
  const cores = Number(globalThis.navigator?.hardwareConcurrency) || 4;
  return Math.max(2, Math.min(10, Math.min(Math.floor(memory * 1.5), Math.ceil(cores / 2) + 2)));
})(); // older background tabs sleep and reload when revisited

export async function render(root, ctx) {
  const b = ctx.browser;
  const viaScramjet = await scramjetActive(ctx);
  let reloadKey = 0;
  let splitTabId = null;
  let libraryOpen = ctx.store.get('browser.libraryOpen', false);
  const translations = new Map(); // tab id -> handle of a translated page
  const frames = new Map(); // tab id -> { wrap, frame, url, key, state, attrs, cleanup }
  let lru = [];
  const cleanups = [];

  const strip = h('div', { class: 'tabstrip', role: 'tablist', 'aria-label': 'Open tabs' });
  strip.dataset.density = ctx.store.get('settings.tabDensity', 'comfortable');
  strip.dataset.shape = ctx.store.get('settings.tabShape', 'rounded');
  strip.dataset.accent = ctx.store.get('settings.tabAccent', 'theme');
  strip.dataset.initial = String(ctx.store.get('settings.tabInitial', true));
  const stage = h('div', { class: 'stage' });
  const viewport = h('div', { class: 'viewport', 'aria-live': 'polite' });
  const status = h('div', { class: 'bstatus', role: 'status' });
  const loadbar = h('div', { class: 'loadbar', hidden: true, 'aria-hidden': 'true' }, h('i'));
  const exitFs = h('button', { class: 'btn sm exit-fs', type: 'button', hidden: true, onClick: () => document.exitFullscreen?.() }, icon('fullscreen', 16), ' Exit fullscreen');
  // Tab layout (from Interstellar's browser): tabs across the top or down the side, and a way to hide the tab bar.
  const applyLayout = () => {
    const vertical = ctx.store.get('browser.tabsLayout', 'horizontal') === 'vertical';
    root.classList.toggle('tabs-vertical', vertical);
    root.classList.toggle('tabs-collapsed', ctx.store.get('browser.tabsHidden', false) === true);
    strip.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
  };
  const bar = createOmnibar(ctx, { onSubmit: (text) => navigate(text), placeholder: 'Search or enter a web address', label: 'Address bar' });

  const ibtn = (name, label, onClick, extra = {}) => h('button', { class: 'icon-btn' + (extra.cls ? ' ' + extra.cls : ''), type: 'button', 'aria-label': label, title: label, onClick, ...extra.attrs }, icon(name));
  const backBtn = ibtn('back', 'Back', () => b.back());
  const fwdBtn = ibtn('forward', 'Forward', () => b.forward());
  const reloadBtn = ibtn('reload', 'Reload', () => { reloadKey++; const f = frames.get(b.activeId); if (f) { destroyFrame(b.activeId); } paintViewport(); });
  const homeBtn = h('a', { class: 'icon-btn hide-sm', href: '#/home', 'aria-label': 'Kuso home', title: 'Kuso home' }, icon('home'));
  const starBtn = ibtn('star', 'Bookmark this page', () => {
    const t = b.active; const url = b.urlOf(t);
    const r = b.toggleBookmark(url, t.title);
    if (!r.ok) return toast(r.error, 'err');
    toast(r.added ? 'Bookmarked' : 'Bookmark removed'); paintChrome(); library.refresh();
  }, { attrs: { 'aria-pressed': 'false' } });
  const viewBtn = ibtn('monitor', 'Switch to mobile view', () => { const t = b.active; b.setView(t.id, t.view === 'mobile' ? 'desktop' : 'mobile'); });
  const translateBtn = ibtn('translate', 'Translate this page', () => openTranslateFor(), { attrs: { 'data-act': 'translate' } });
  const permBtn = ibtn('shield', 'Site permissions', () => openPermissions(permBtn), { cls: 'hide-sm' });
  const fsBtn = ibtn('fullscreen', 'Fullscreen browsing', () => toggleFullscreen(), { cls: 'hide-sm' });
  const extBtn = h('a', { class: 'icon-btn hide-sm', target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Open in a new browser tab', title: 'Open in a new browser tab' }, icon('external'));
  const libBtn = ibtn('bookmark', 'Bookmarks, history and site settings', () => { libraryOpen = !libraryOpen; ctx.store.set('browser.libraryOpen', libraryOpen); paintLibraryToggle(); }, { attrs: { 'aria-pressed': 'false' } });
  const splitBtn = ibtn('columns', 'Split view: choose a second tab', () => openSplitMenu(splitBtn), { cls: 'hide-sm' });
  const moreBtn = ibtn('dots', 'More browser actions', () => openMore(moreBtn));
  const disguise = createDisguise();
  const navbar = h('div', { class: 'navbar', role: 'toolbar', 'aria-label': 'Browser controls' }, backBtn, fwdBtn, reloadBtn, homeBtn, h('div', { class: 'addr' }, bar.el), starBtn, viewBtn, translateBtn, permBtn, fsBtn, splitBtn, extBtn, libBtn, moreBtn);

  const library = createLibrary(ctx, { onOpen: (url) => navigate(url), onChange: () => { paintTabs(); paintChrome(); } });
  const libHost = h('div', { class: 'lib-host' }, library.el);
  stage.append(status, loadbar, viewport, exitFs);
  root.append(h('h1', { class: 'sr-only', text: 'Browse' }), strip, navbar, stage, libHost);
  applyLayout(); cleanups.push(() => root.classList.remove('tabs-vertical', 'tabs-collapsed'));

  // ---- navigation helpers ----
  function navigate(text) {
    const r = classifyInput(text, ctx.searchTemplate(), ctx.engines.shortcuts());
    if (r.type === 'empty') return;
    const res = b.navigate(b.activeId, r.url);
    if (!res.ok) toast(res.error, 'err');
  }
  const newTab = (opts = {}) => { const r = b.openTab('', { afterActive: true, ...opts }); if (!r.ok) toast(r.error, 'err'); else setTimeout(() => bar.input.focus(), 30); };
  const label = (t) => t.title || (b.urlOf(t) ? hostOf(b.urlOf(t)) : 'New tab');

  // ---- tab strip ----
  let dragId = null;
  function tabMenu(t) {
    const groups = b.groups;
    return [
      { label: 'New tab to the right', icon: 'plus', onClick: () => newTab() },
      { label: 'Reload', icon: 'reload', disabled: !b.urlOf(t), onClick: () => { b.activate(t.id); destroyFrame(t.id); paintViewport(); } },
      { label: 'Rename tab…', icon: 'edit', onClick: () => renameTab(t) },
      { label: 'Duplicate', icon: 'tabs', onClick: () => b.duplicate(t.id) },
      { label: t.pinned ? 'Unpin tab' : 'Pin tab', icon: 'pin', onClick: () => (t.pinned ? b.unpin(t.id) : b.pin(t.id)) },
      { label: t.view === 'mobile' ? 'Use desktop view' : 'Use mobile view', icon: t.view === 'mobile' ? 'monitor' : 'phone', onClick: () => b.setView(t.id, t.view === 'mobile' ? 'desktop' : 'mobile') },
      { separator: true },
      { header: 'Tab group' },
      ...(t.pinned ? [{ label: 'Pinned tabs cannot be grouped', disabled: true }] : [
        { label: 'New group…', icon: 'folder', onClick: async () => { const v = await askForm({ title: 'New tab group', fields: [{ name: 'name', label: 'Group name', maxlength: 30, placeholder: 'e.g. Homework' }] }); if (v) b.createGroup(v.name, [t.id]); } },
        ...(() => { const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } }; const hh = host(b.urlOf(t)); const same = hh ? b.tabs.filter((x) => !x.pinned && host(b.urlOf(x)) === hh) : []; return same.length > 1 ? [{ label: `Group all ${same.length} tabs from ${hh}`, icon: 'layers', onClick: () => b.createGroup(hh, same.map((x) => x.id)) }] : []; })(),
        ...groups.map((g) => ({ label: g.name || 'Unnamed group', swatch: g.color, checked: t.group === g.id, onClick: () => b.addToGroup(t.id, g.id) })),
        ...(t.group ? [{ label: 'Remove from group', icon: 'close', onClick: () => b.removeFromGroup(t.id) }] : [])]),
      { separator: true },
      { label: 'Move left', icon: 'back', disabled: b.tabs.indexOf(t) === 0, onClick: () => b.moveBy(t.id, -1) },
      { label: 'Move right', icon: 'forward', disabled: b.tabs.indexOf(t) === b.tabs.length - 1, onClick: () => b.moveBy(t.id, 1) },
      { separator: true },
      { label: 'Close tab', icon: 'close', onClick: () => b.closeTab(t.id) },
      { label: 'Close other tabs', onClick: () => b.closeOthers(t.id), disabled: b.tabs.length < 2 },
    ];
  }
  function groupMenu(g) {
    return [
      { label: 'Rename group…', icon: 'edit', onClick: async () => { const v = await askForm({ title: 'Rename group', fields: [{ name: 'name', label: 'Group name', value: g.name, maxlength: 30 }] }); if (v) b.renameGroup(g.id, v.name); } },
      { header: 'Colour' }, ...GROUP_COLORS.map((c) => ({ label: c === g.color ? 'Current colour' : 'Use this colour', swatch: c, checked: c === g.color, onClick: () => b.setGroupColor(g.id, c) })),
      { separator: true },
      { label: g.collapsed ? 'Expand group' : 'Collapse group', onClick: () => b.toggleGroup(g.id) },
      { label: 'Ungroup tabs', onClick: () => b.ungroup(g.id) },
      { label: 'Close group', icon: 'close', danger: true, onClick: () => b.closeGroup(g.id) },
    ];
  }
  function dropIndexFor(targetId, after) {
    const from = b.tabs.findIndex((t) => t.id === dragId); let to = b.tabs.findIndex((t) => t.id === targetId) + (after ? 1 : 0);
    if (from < to) to -= 1; return Math.max(0, Math.min(b.tabs.length - 1, to));
  }
  function paintTabs() {
    clear(strip);
    let lastGroup = null;
    b.tabs.forEach((t, _i) => {
      const g = t.group ? b.groups.find((x) => x.id === t.group) : null;
      if (g && g.id !== lastGroup) {
        const members = b.tabs.filter((x) => x.group === g.id).length;
        const chip = h('button', { class: 'tabgroup' + (g.collapsed ? ' collapsed' : ''), type: 'button', style: { '--gc': g.color }, 'aria-expanded': String(!g.collapsed), title: `${g.name || 'Group'}: click to ${g.collapsed ? 'expand' : 'collapse'}, right-click for options`, onClick: () => b.toggleGroup(g.id) },
          h('i', { class: 'dot', 'aria-hidden': 'true' }), h('span', { text: g.name || 'Group' }), h('span', { class: 'count', text: String(members) }));
        contextMenu(chip, () => groupMenu(g));
        chip.addEventListener('dragover', (e) => { if (dragId) { e.preventDefault(); chip.classList.add('drop'); } });
        chip.addEventListener('dragleave', () => chip.classList.remove('drop'));
        chip.addEventListener('drop', (e) => { e.preventDefault(); chip.classList.remove('drop'); if (dragId) b.addToGroup(dragId, g.id); dragId = null; });
        strip.append(chip);
      }
      lastGroup = g ? g.id : null;
      if (g?.collapsed) return;
      const selected = t.id === b.activeId;
      const item = h('div', { class: 'tabitem' + (t.pinned ? ' pinned' : '') + (t.private ? ' private' : ''), role: 'tab', 'aria-selected': String(selected), tabindex: selected ? 0 : -1, draggable: 'true', title: `${label(t)}${b.urlOf(t) ? '\n' + b.urlOf(t) : ''}${t.private ? '\nPrivate tab' : ''}`, style: g ? { '--gc': g.color } : undefined, onClick: () => b.activate(t.id), onKeydown: (e) => {
        const vis = b.tabs.filter((x) => !(x.group && b.groups.find((y) => y.id === x.group)?.collapsed)); const vi = vis.indexOf(t);
        if (e.altKey && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); b.moveBy(t.id, e.key === 'ArrowLeft' ? -1 : 1); setTimeout(() => strip.querySelector('[aria-selected="true"]')?.focus(), 0); return; }
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.activate(t.id); }
        if (e.key === 'ArrowRight') { b.activate(vis[(vi + 1) % vis.length].id); setTimeout(() => strip.querySelector('[aria-selected="true"]')?.focus(), 0); }
        if (e.key === 'ArrowLeft') { b.activate(vis[(vi - 1 + vis.length) % vis.length].id); setTimeout(() => strip.querySelector('[aria-selected="true"]')?.focus(), 0); }
        if (e.key === 'Delete' && !t.pinned) b.closeTab(t.id);
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); openMenu(tabMenu(t), { anchor: item }); }
      } },
      t.private ? icon('lock', 13) : null,
      strip.dataset.initial !== 'false' ? siteIcon(b.urlOf(t), { label: label(t), size: 16, cls: 'fav site-ico' }) : null,
      t.pinned ? null : h('span', { class: 't', text: label(t) }),
      t.pinned ? null : h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Close tab ${label(t)}`, tabindex: -1, onClick: (e) => { e.stopPropagation(); b.closeTab(t.id); } }, icon('close', 14)));
      contextMenu(item, () => tabMenu(t));
      item.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) renameTab(t); });
      item.addEventListener('dragstart', (e) => { dragId = t.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id); item.classList.add('dragging'); });
      item.addEventListener('dragend', () => { dragId = null; item.classList.remove('dragging'); strip.querySelectorAll('.drop-before,.drop-after,.drop').forEach((el) => el.classList.remove('drop-before', 'drop-after', 'drop')); });
      item.addEventListener('dragover', (e) => { if (!dragId || dragId === t.id) return; e.preventDefault(); const r = item.getBoundingClientRect(); const after = e.clientX > r.left + r.width / 2; item.classList.toggle('drop-after', after); item.classList.toggle('drop-before', !after); });
      item.addEventListener('dragleave', () => item.classList.remove('drop-before', 'drop-after'));
      item.addEventListener('drop', (e) => { e.preventDefault(); if (!dragId || dragId === t.id) return; const r = item.getBoundingClientRect(); const after = e.clientX > r.left + r.width / 2; b.moveTab(dragId, dropIndexFor(t.id, after)); dragId = null; });
      strip.append(item);
    });
    strip.append(
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'New tab', title: 'New tab (Alt+T)', onClick: () => newTab() }, icon('plus')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Search tabs', title: 'Search tabs (Ctrl+Shift+A)', 'data-act': 'tab-search', onClick: () => ctx.tabSearch.open() }, icon('search')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': `All tabs (${b.tabs.length})`, title: `All tabs (${b.tabs.length})`, onClick: (e) => openMenu(b.tabs.map((t) => ({ label: `${t.pinned ? '📌 ' : ''}${t.private ? '🔒 ' : ''}${label(t)}`, checked: t.id === b.activeId, swatch: t.group ? b.groups.find((g) => g.id === t.group)?.color : undefined, onClick: () => b.activate(t.id) })), { anchor: e.currentTarget, label: 'All tabs' }) }, icon('list')));
    strip.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }


  // ---- split view ----
  function openSplitMenu(anchor) {
    const choices = b.tabs.filter((t) => t.id !== b.activeId && b.urlOf(t)).map((t) => ({
      label: `${t.title || hostOf(b.urlOf(t))}${t.id === splitTabId ? ' (currently split)' : ''}`,
      checked: t.id === splitTabId,
      onClick: () => { splitTabId = splitTabId === t.id ? null : t.id; paintViewport(); }
    }));
    choices.unshift({ label: 'Turn split view off', disabled: !splitTabId, onClick: () => { splitTabId = null; paintViewport(); } });
    if (!choices.length || (choices.length === 1 && choices[0].disabled)) choices.push({ label: 'Open another tab with a page first', disabled: true });
    openMenu(choices, { anchor, label: 'Split view' });
  }

  // ---- translation ----
  function openTranslateFor() {
    const t = b.active; const url = b.urlOf(t); if (!url) return toast('Open a page first.');
    const f = frames.get(t.id);
    const docs = () => { const fr = f?.wrap?.querySelector('iframe'); return fr ? readableDocs(fr) : []; };
    openTranslate(ctx, {
      getDocs: docs, current: translations.get(t.id), pageHost: hostOf(url),
      onDone: (handle) => { translations.set(t.id, handle); paintStatus(); },
      onRestore: () => { translations.get(t.id)?.restore(); translations.delete(t.id); paintStatus(); },
    });
  }

  // ---- rename tab / saved sessions ----
  async function renameTab(t) {
    const v = await askForm({ title: 'Rename tab', fields: [{ name: 'name', label: 'Tab name', value: t.custom ? t.title : '', maxlength: 40, placeholder: label(t) }], note: 'Leave it empty to use the page\'s own name again.' });
    if (v) b.rename(t.id, v.name);
  }
  function openSessions() {
    const body = h('div', { class: 'stack' });
    const dlg = h('dialog', { 'aria-label': 'Saved sessions', 'data-ui': 'sessions' }, h('div', { class: 'stack' }, h('h2', null, icon('layers', 20), ' Saved sessions'), h('p', { class: 'muted small', text: 'A session is a named set of your open tabs and groups. Private tabs are never saved. Sessions sync with your account when you are signed in.' }), body));
    dlg.addEventListener('close', () => dlg.remove());
    const name = h('input', { type: 'text', maxlength: 40, placeholder: 'Name this session, e.g. Homework', 'aria-label': 'Session name', autocomplete: 'off' });
    const err = h('p', { class: 'small', role: 'alert', style: { color: 'var(--danger)', minHeight: '1.2em' } });
    function paint() {
      clear(body);
      const list = b.sessions();
      const saveForm = h('form', { class: 'row', onSubmit: (e) => { e.preventDefault(); const r = b.saveSession(name.value); if (!r.ok) { err.textContent = r.error; return; } err.textContent = ''; name.value = ''; toast('Session saved'); paint(); } }, name, h('button', { class: 'btn primary', type: 'submit', 'data-act': 'save-session' }, icon('save', 14), ' Save current tabs'));
      body.append(saveForm, err);
      if (!list.length) body.append(h('p', { class: 'muted', text: 'No saved sessions yet.' }));
      else body.append(h('ul', { class: 'list', 'aria-label': 'Saved sessions' }, list.map((s) => h('li', { 'data-session': s.name },
        h('span', { class: 'grow' }, h('strong', { text: s.name }), h('span', { class: 'muted small', text: `  ${s.tabs.length} tab${s.tabs.length === 1 ? '' : 's'} · ${new Date(s.savedAt).toLocaleDateString()}` })),
        h('button', { class: 'btn sm', type: 'button', 'data-act': 'restore-add', title: 'Open these tabs alongside your current ones', onClick: () => { const r = b.restoreSession(s.id, { mode: 'add' }); if (r.ok) { toast(`Restored ${r.count} tab${r.count === 1 ? '' : 's'}`); dlg.close(); } else toast(r.error, 'err'); } }, 'Add'),
        h('button', { class: 'btn sm', type: 'button', 'data-act': 'restore-replace', title: 'Replace your open tabs (they go to Recently closed)', onClick: async () => { if (!(await confirmDialog(`Replace your open tabs with "${s.name}"? Your current tabs will be available under Recently closed.`, 'Replace tabs'))) return; const r = b.restoreSession(s.id, { mode: 'replace' }); if (r.ok) { toast(`Restored ${r.count} tab${r.count === 1 ? '' : 's'}`); dlg.close(); } else toast(r.error, 'err'); } }, 'Replace'),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Rename ${s.name}`, onClick: async () => { const v = await askForm({ title: 'Rename session', fields: [{ name: 'name', label: 'Name', value: s.name, maxlength: 40 }] }); if (v) { const r = b.renameSession(s.id, v.name); if (!r.ok) toast(r.error, 'err'); paint(); } } }, icon('edit', 16)),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Delete ${s.name}`, onClick: async () => { if (await confirmDialog(`Delete the saved session "${s.name}"?`, 'Delete')) { b.deleteSession(s.id); paint(); } } }, icon('trash', 16))))));
      body.append(h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn', type: 'button', onClick: () => dlg.close() }, 'Close')));
    }
    paint(); document.body.append(dlg); dlg.showModal(); name.focus();
  }

  // ---- toolbar menus ----
  function openMore(anchor) {
    const closed = b.closedTabs();
    openMenu([
      { label: 'New tab', icon: 'plus', onClick: () => newTab() },
      { label: 'New private tab', icon: 'lock', onClick: () => newTab({ private: true }) },
      { label: 'Search tabs', icon: 'search', onClick: () => ctx.tabSearch.open() },
      { label: 'Saved sessions…', icon: 'layers', onClick: () => openSessions() },
      { label: 'Translate this page…', icon: 'translate', disabled: !b.urlOf(b.active), onClick: () => openTranslateFor() },
      { label: 'Reopen closed tab', icon: 'reload', disabled: !closed.length, onClick: () => { const r = b.reopenClosed(); if (!r.ok) toast(r.error, 'err'); } },
      ...(closed.length ? [{ header: 'Recently closed' }, ...closed.slice(0, 6).map((c, i) => ({ label: c.title || hostOf(c.stack[c.index]), onClick: () => b.reopenClosed(i) }))] : []),
      { separator: true },
      { label: 'Close other tabs', disabled: b.tabs.length < 2, onClick: () => b.closeOthers(b.activeId) },
      { label: 'Pin / unpin this tab', icon: 'pin', onClick: () => (b.active.pinned ? b.unpin(b.activeId) : b.pin(b.activeId)) },
      { separator: true },
      { label: 'Pop out this tab in a blank window', icon: 'external', disabled: !frames.get(b.activeId)?.frame, onClick: () => popOut() },
      { label: 'Inspect this page', icon: 'command', disabled: !frames.get(b.activeId)?.frame, onClick: () => inspectPage() },
      { label: ctx.store.get('browser.tabsLayout', 'horizontal') === 'vertical' ? 'Use tabs across the top' : 'Use tabs down the side', icon: 'sidebar', onClick: () => { ctx.store.set('browser.tabsLayout', ctx.store.get('browser.tabsLayout', 'horizontal') === 'vertical' ? 'horizontal' : 'vertical'); applyLayout(); } },
      { label: ctx.store.get('browser.tabsHidden', false) ? 'Show the tab bar' : 'Hide the tab bar', icon: 'tabs', onClick: () => { ctx.store.set('browser.tabsHidden', !ctx.store.get('browser.tabsHidden', false)); applyLayout(); } },
      { separator: true },
      ctx.cloudAccount.proxy ? { label: 'Proxy and connection', icon: 'wifi', onClick: () => ctx.go('proxy') } : null,
      { label: 'Search engines…', icon: 'search', onClick: () => ctx.go('settings') },
    ], { anchor, label: 'More browser actions' });
  }
  function openPermissions(anchor) {
    const url = b.urlOf(b.active); const host = hostOf(url);
    if (!url) return toast('Open a page first to set its permissions.');
    const perms = b.permissions(host);
    openMenu([{ header: `Permissions for ${host}` },
      ...PERMISSIONS.map((p) => ({ label: p.label, checked: !!perms[p.id], onClick: () => { b.setPermission(host, p.id, !perms[p.id]); destroyFrame(b.activeId); paintViewport(); toast(`${p.label} ${!perms[p.id] ? 'allowed' : 'blocked'} for ${host}`); library.refresh(); paintChrome(); } })),
      { separator: true }, { label: 'Reset to defaults', onClick: () => { b.resetPermissions(host); destroyFrame(b.activeId); paintViewport(); library.refresh(); paintChrome(); } },
    ], { anchor, label: 'Site permissions' });
  }

  // ---- pop out and inspect ----
  function popOut() {
    const f = frames.get(b.activeId); const src = f?.frame?.src;
    if (!src || src === 'about:blank') return toast('Open a page first.');
    const w = window.open('about:blank', '_blank');
    if (!w) return toast('Your browser blocked the pop-up. Allow pop-ups for this site and try again.', 'err');
    const doc = w.document; doc.title = document.title;
    const ico = document.querySelector('link[rel~="icon"]'); if (ico?.href) { const l = doc.createElement('link'); l.rel = 'icon'; l.href = ico.href; doc.head.appendChild(l); }
    doc.body.style.cssText = 'margin:0;background:#000';
    const fr = doc.createElement('iframe'); fr.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
    fr.setAttribute('allow', 'fullscreen; autoplay; clipboard-write; gamepad'); fr.src = src; doc.body.appendChild(fr);
  }
  function inspectPage() { // loads the Eruda console into the page. Only works when the page is on Kuso's own proxy address.
    const fr = frames.get(b.activeId)?.frame; let win; let doc;
    try { win = fr.contentWindow; doc = fr.contentDocument; } catch { /* cross-origin */ }
    if (!win || !doc || !doc.head) return toast('This page cannot be inspected here. Pages opened through the Scramjet proxy can.', 'err');
    if (win.eruda) { try { win.eruda._isInit ? win.eruda.destroy() : (win.eruda.init(), win.eruda.show()); } catch { /* ignore */ } return; }
    const sc = doc.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/eruda';
    sc.onload = () => { try { win.eruda.init(); win.eruda.show(); } catch { toast('The inspector could not start on this page.', 'err'); } };
    sc.onerror = () => toast('The inspector could not be loaded (the page or your network blocked it).', 'err');
    doc.head.appendChild(sc);
  }

  // ---- fullscreen ----
  function toggleFullscreen() {
    if (document.fullscreenElement) { document.exitFullscreen?.(); return; }
    if (!b.urlOf(b.active)) return toast('Open a page first.');
    if (!stage.requestFullscreen) return toast('Your browser does not support fullscreen here.', 'err');
    stage.requestFullscreen().then(() => { try { navigator.keyboard?.lock?.(['Escape']); } catch { /* not supported */ } }).catch(() => toast('Fullscreen was blocked by your browser.', 'err'));
  }
  const onFs = () => { const on = document.fullscreenElement === stage; if (!on) { try { navigator.keyboard?.unlock?.(); } catch { /* ignore */ } } exitFs.hidden = !on; stage.classList.toggle('is-fs', on); fsBtn.setAttribute('aria-pressed', String(on)); };
  document.addEventListener('fullscreenchange', onFs); cleanups.push(() => document.removeEventListener('fullscreenchange', onFs));

  // ---- toolbar state ----
  function paintChrome() {
    const t = b.active; const url = b.urlOf(t);
    bar.setValue(url);
    root.classList.toggle('is-private', !!t.private);
    backBtn.disabled = !b.canBack(); fwdBtn.disabled = !b.canForward(); reloadBtn.disabled = !url; fsBtn.disabled = !url; permBtn.disabled = !url; viewBtn.disabled = !url; translateBtn.disabled = !url;
    const marked = !!url && b.isBookmarked(url);
    starBtn.setAttribute('aria-pressed', String(marked)); starBtn.classList.toggle('on', marked); starBtn.disabled = !url;
    const mobile = t.view === 'mobile';
    viewBtn.replaceChildren(icon(mobile ? 'phone' : 'monitor')); viewBtn.setAttribute('aria-label', mobile ? 'Switch to desktop view' : 'Switch to mobile view'); viewBtn.title = viewBtn.getAttribute('aria-label'); viewBtn.classList.toggle('on', mobile);
    const custom = url && JSON.stringify(b.permissions(hostOf(url))) !== JSON.stringify(b.permissions('::defaults::')); permBtn.classList.toggle('on', !!custom);
    if (url) { extBtn.href = url; extBtn.style.visibility = 'visible'; } else { extBtn.removeAttribute('href'); extBtn.style.visibility = 'hidden'; }
    paintStatus();
  }
  function paintLibraryToggle() { libHost.hidden = !libraryOpen; libBtn.setAttribute('aria-pressed', String(libraryOpen)); libBtn.classList.toggle('on', libraryOpen); if (libraryOpen) library.refresh(); }
  function paintStatus() {
    const t = b.active; clear(status);
    if (t.private) status.append(h('span', { class: 'pill private' }, icon('lock', 12), ' Private tab: no history, not restored'));
    if (t.view === 'mobile') status.append(h('span', { class: 'pill' }, icon('phone', 12), ' Mobile view (390 px wide)'));
    const tr = translations.get(t.id);
    if (tr) status.append(h('span', { class: 'pill', 'data-ui': 'translated' }, icon('translate', 12), ` Translated to ${langName(tr.language)} `, h('button', { class: 'linklike', type: 'button', onClick: () => { tr.restore(); translations.delete(t.id); paintStatus(); } }, 'Show original')));
    status.hidden = !status.childNodes.length;
  }

  // ---- page frames ----
  function destroyFrame(id) { translations.delete(id); const f = frames.get(id); if (!f) return; f.cleanup?.(); f.wrap.remove(); frames.delete(id); lru = lru.filter((x) => x !== id); }
  function centered(...kids) { return h('div', { class: 'centered' }, ...kids); }
  const openExternal = (url, primary = true) => h('a', { class: 'btn' + (primary ? ' primary' : ''), href: url, target: '_blank', rel: 'noopener noreferrer' }, icon('external'), 'Open in a new tab');

  function setLoading(on) { loadbar.hidden = !on; }

  function buildFrame(t, url) {
    const wrap = h('div', { class: 'pageframe' + (t.view === 'mobile' ? ' mobile' : ''), 'data-tab': t.id });
    const rec = { wrap, url, key: reloadKey, view: t.view, state: 'loading', cleanup: null };
    const sjPending = viaScramjet && /^https?:/i.test(url);
    const embed = sjPending ? 'about:blank' : toEmbedUrl(url, location.hostname);
    if (!embed && !canLikelyEmbed(url)) {
      rec.state = 'blocked';
      wrap.append(centered(h('h2', { text: `${hostOf(url)} can't be shown inside Kuso` }), h('p', { class: 'muted', text: 'This site tells browsers not to display it inside other pages, or needs you to sign in on its own page. That is a security feature of the site, so Kuso opens it normally instead.' }), h('div', { class: 'row', style: { justifyContent: 'center' } }, openExternal(url))));
      return rec;
    }
    const notice = h('div', { class: 'notice', role: 'status' }, h('span', { class: 'spinner', style: { width: '16px', height: '16px', marginRight: '8px', verticalAlign: 'middle' } }), `Loading ${hostOf(url)}…`);
    const attrs = b.frameAttrs(url);
    const frame = h('iframe', { title: `Page: ${hostOf(url)}`, src: embed || url, referrerpolicy: 'no-referrer', loading: 'eager', allow: attrs.allow, sandbox: viaScramjet ? SCRAMJET_SANDBOX : attrs.sandbox, allowfullscreen: '' });
    const slow = setTimeout(() => { rec.state = 'slow'; clear(notice).append(h('strong', { text: 'This is taking a while. ' }), 'The site may be slow or may refuse to be shown here. ', h('button', { class: 'btn', type: 'button', 'data-act': 'retry', onClick: () => { reloadKey++; destroyFrame(t.id); paintViewport(); } }, 'Retry'), ' ', openExternal(url, false)); notice.classList.add('warn'); if (b.activeId === t.id) setLoading(false); }, LOAD_TIMEOUT_MS);
    frame.addEventListener('load', () => { clearTimeout(slow); rec.state = 'loaded'; notice.classList.remove('warn'); clear(notice).append('Loaded. If the page looks blank, the site refuses to be shown inside another page (most big sites do). ', openExternal(url, false));
      ctx.health().then((hl) => { if (!hl?.features?.scramjet && rec.state === 'loaded') notice.append(h('span', { class: 'muted small', text: ' The Scramjet proxy is not running on this server, so blocked sites cannot be opened here. It starts with the server: run "npm install" in the project folder and restart; the first lines the server prints say why if it cannot start.' })); }).catch(() => {}); if (b.activeId === t.id) setLoading(false); });
    if (sjPending) scramjetEmbedUrl(url).then((u) => { if (frame.isConnected || frame.src === 'about:blank') frame.src = u; });
    rec.frame = frame; rec.cleanup = () => { clearTimeout(slow); frame.src = 'about:blank'; };
    wrap.append(notice, frame); disguise.cover(wrap);
    return rec;
  }

  function paintViewport() {
    const t = b.active; const url = b.urlOf(t);
    for (const [id, f] of frames) { if (!b.tabs.some((x) => x.id === id)) destroyFrame(id); else f.wrap.hidden = id !== t.id && id !== splitTabId; }
    if (splitTabId && (!b.tabs.some((x) => x.id === splitTabId) || splitTabId === t.id || !b.urlOf(b.tab(splitTabId)))) splitTabId = null;
    viewport.classList.toggle('split-view', !!splitTabId);
    viewport.querySelector('.newtab')?.remove();
    setLoading(false);
    if (!url) { viewport.append(newTabPage()); return; }
    ctx.browser.record(url, hostOf(url), { private: t.private });
    let f = frames.get(t.id);
    if (f && (f.url !== url || f.view !== t.view)) { destroyFrame(t.id); f = null; }
    if (!f) { f = buildFrame(t, url); frames.set(t.id, f); viewport.append(f.wrap); }
    f.wrap.hidden = false;
    if (splitTabId) {
      const other = b.tab(splitTabId); const otherUrl = b.urlOf(other);
      let second = frames.get(splitTabId);
      if (second && (second.url !== otherUrl || second.view !== other.view)) { destroyFrame(splitTabId); second = null; }
      if (!second) { second = buildFrame(other, otherUrl); frames.set(splitTabId, second); viewport.append(second.wrap); }
      second.wrap.hidden = false;
      lru = [t.id, splitTabId, ...lru.filter((x) => x !== t.id && x !== splitTabId)];
    } else lru = [t.id, ...lru.filter((x) => x !== t.id)];
    setLoading(f.state === 'loading' || (splitTabId && frames.get(splitTabId)?.state === 'loading'));
    for (const id of lru.slice(AWAKE_FRAMES)) destroyFrame(id); // let the oldest background tabs sleep
  }

  function newTabPage() {
    const apps = ctx.apps.list(); const marks = b.bookmarks().slice(0, 6); const recent = b.recent(5);
    return h('div', { class: 'stack newtab', style: { padding: '1.25rem' } },
      h('h2', { text: b.active.private ? 'Private tab' : 'New tab' }),
      !ctx.store.get('tutorial.browserSeen', false) ? h('div', { class: 'notice', role: 'note' }, h('b', { text: 'Quick browser tips' }), h('p', { class: 'small', text: 'Open tabs with +, use the tab menu to pin or group them, and choose Split view to compare two open pages side by side.' }), h('button', { class: 'btn sm', type: 'button', onClick: () => { ctx.store.set('tutorial.browserSeen', true); const n = document.querySelector('.newtab .notice'); n?.remove(); } }, 'Got it')) : null,
      h('p', { class: 'muted', text: b.active.private ? 'Pages you open in a private tab are not saved to history and this tab is not restored when you return. Websites can still see your IP address.' : 'Type a search or web address above. Sites that cannot be shown inside Kuso open in a normal browser tab.' }),
      h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onClick: () => newTab({ private: true }) }, icon('lock', 14), ' New private tab'), h('button', { class: 'btn sm', type: 'button', disabled: !b.closedTabs().length || undefined, onClick: () => b.reopenClosed() }, icon('reload', 14), ' Reopen closed tab')),
      h('div', null, h('h3', { text: 'Search engines' }), h('div', { class: 'row', role: 'group', 'aria-label': 'Search engines' }, [['Google', 'https://www.google.com/'], ['Brave', 'https://search.brave.com/'], ['DuckDuckGo', 'https://html.duckduckgo.com/html/'], ['Bing', 'https://www.bing.com/'], ['Startpage', 'https://www.startpage.com/'], ['Yahoo', 'https://search.yahoo.com/']].map(([n, u]) => h('button', { class: 'btn sm engine-tile', type: 'button', 'data-engine': n.toLowerCase(), onClick: () => navigate(u) }, icon('search', 14), ' ' + n)))),
      apps.length ? h('div', { class: 'apps-grid', style: { maxWidth: '560px' } }, apps.map((a) => appTile(ctx, a))) : null,
      marks.length ? h('div', null, h('h3', { text: 'Bookmarks' }), h('ul', { class: 'list' }, marks.map((m) => h('li', null, icon('star', 16), h('a', { class: 'grow', href: m.url, onClick: (e) => { e.preventDefault(); navigate(m.url); }, text: m.title }))))) : null,
      !b.active.private && recent.length ? h('div', null, h('h3', { text: 'Recent' }), h('ul', { class: 'list' }, recent.map((m) => h('li', null, icon('clock', 16), h('a', { class: 'grow', href: m.url, onClick: (e) => { e.preventDefault(); navigate(m.url); }, text: m.title }))))) : null);
  }

  let lastKey = '';
  const paintAll = () => {
    const t = b.active; const key = [t.id, b.urlOf(t), t.index, t.view, reloadKey].join('|');
    paintTabs(); paintChrome();
    if (key !== lastKey) { lastKey = key; paintViewport(); }
    if (libraryOpen) library.refresh();
  };
  const unsub = b.subscribe(paintAll);
  paintLibraryToggle(); paintAll();

  const onKey = (e) => {
    const typing = /^(input|textarea|select)$/i.test(e.target?.tagName || '');
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey) {
      if (e.key.toLowerCase() === 't') { e.preventDefault(); const r = b.reopenClosed(); if (!r.ok) toast(r.error, 'err'); }
      else if (e.key.toLowerCase() === 'n') { e.preventDefault(); newTab({ private: true }); }
      return;
    }
    if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 't') { e.preventDefault(); const r = b.reopenClosed(); if (!r.ok) toast(r.error, 'err'); return; }
    if (!e.altKey || e.ctrlKey || e.metaKey || typing && e.key.length > 1) return;
    if (e.key === 't') { e.preventDefault(); newTab(); }
    else if (e.key === 'w') { e.preventDefault(); b.closeTab(b.activeId); }
    else if (e.key === 'l') { e.preventDefault(); bar.input.focus(); bar.input.select(); }
    else if (e.key === 'p') { e.preventDefault(); const t = b.active; if (t.pinned) b.unpin(t.id); else b.pin(t.id); }
    else if (e.key === 'Enter') { e.preventDefault(); toggleFullscreen(); }
    else if (/^[1-9]$/.test(e.key)) { const tab = b.tabs[Number(e.key) - 1]; if (tab) { e.preventDefault(); b.activate(tab.id); } }
  };
  document.addEventListener('keydown', onKey);
  return () => { unsub(); disguise.destroy(); document.removeEventListener('keydown', onKey); cleanups.forEach((fn) => fn()); for (const id of [...frames.keys()]) destroyFrame(id); if (document.fullscreenElement === stage) document.exitFullscreen?.(); };
}
