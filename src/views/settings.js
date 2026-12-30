import { PARTICLE_KINDS } from '../lib/themes.js';
import { CLOAK_PRESETS, DEFAULT_PANIC, safeUrl } from '../lib/cloak.js';
import { HOME_STYLES, homeStyleOf } from './home-styles.js';
import { h, clear, toast, confirmDialog, download } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { THEMES, FAMILIES, sanitizeMyTheme } from '../lib/themes.js';
import { INCLUDED, ACKNOWLEDGED, POTATOLAND_SOURCES } from '../lib/credits.js';
import { MODES, FONTS, CURSORS, ANIMS, MAX_CSS, sanitizeCss, saveCustomFont, removeCustomFont, hasCustomFont, DEFAULT_APPEARANCE, normalizeAppearance, processWallpaperFile, VIDEO_WALLPAPERS, saveCustomWallpaper, removeCustomWallpaper, hasCustomWallpaper, customWallpaperUrl, wallpaperDataUrl, importWallpaperDataUrl } from '../lib/appearance.js';
import { ICON_CHOICES, STYLES as SB_STYLES, LAYOUTS as SB_LAYOUTS, MAX_SHORTCUTS } from '../lib/sidebar.js';
import { openMenu } from '../lib/menu.js';
import { debounce, askForm } from '../lib/dom.js';
import { SCHEMA_VERSION } from '../lib/store.js';

export async function render(root, ctx) {
  const saved = () => normalizeAppearance(ctx.store.get('appearance', null));
  let draft = saved();
  const health = await ctx.health();
  let family = 'all';

  const previewBar = h('div', { class: 'preview-bar', role: 'status', hidden: true },
    h('b', { text: 'Previewing changes' }), h('span', { class: 'muted small grow', style: { flex: 1 }, text: 'Nothing is saved until you apply.' }),
    h('button', { class: 'btn primary sm', type: 'button', onClick: () => { ctx.setAppearance(draft); draft = saved(); sync(); toast('Appearance saved'); } }, 'Apply'),
    h('button', { class: 'btn sm', type: 'button', onClick: () => { draft = saved(); ctx.setAppearance(draft, { save: false }); sync(); } }, 'Cancel'));

  const dirty = () => JSON.stringify(draft) !== JSON.stringify(saved());
  const set = (patch) => { draft = normalizeAppearance({ ...draft, ...patch }); ctx.setAppearance(draft, { save: false }); sync(); };

  // ---- my theme (colour creator) ----
  function themeCreator() {
    const base = draft.myTheme || { bg: '#0b0f1a', surface: '#141a2b', accent: '#8b5cf6', accent2: '#22d3ee', text: '#e8eaf6', particles: 'network' };
    const cur = { ...base };
    const col = (key, label) => h('label', { class: 'field' }, label, h('input', { type: 'color', name: 'mytheme-' + key, value: cur[key], 'aria-label': label, onInput: (e) => { cur[key] = e.target.value; preview(); } }));
    const parts = h('select', { name: 'mytheme-particles', 'aria-label': 'Particles', onChange: (e) => { cur.particles = e.target.value; preview(); } },
      h('option', { value: 'none', text: 'No particles', selected: cur.particles === 'none' || undefined }), PARTICLE_KINDS.map((k) => h('option', { value: k.id, text: k.label, selected: k.id === cur.particles || undefined })));
    const note = h('p', { class: 'muted small', role: 'status' });
    function preview() { const ok = sanitizeMyTheme(cur); if (!ok) return; note.textContent = 'Text colour is chosen automatically so it stays readable.'; set({ myTheme: { ...cur }, theme: 'custom' }); }
    return h('div', { class: 'card stack', id: 'my-theme', 'aria-label': 'Make your own theme' },
      h('h3', { text: 'Make your own theme' }),
      h('div', { class: 'settings-grid' }, col('bg', 'Background'), col('surface', 'Panels'), col('accent', 'Accent'), col('accent2', 'Second accent'), h('label', { class: 'field' }, 'Particles', parts)),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', id: 'my-theme-use', onClick: preview }, 'Use my theme'), note),
      h('p', { class: 'muted small', text: 'It shows as a preview. Press Apply to keep it. Your theme is saved with your account.' }));
  }

  // ---- themes ----
  const themeGrid = h('div', { class: 'theme-grid', role: 'group', 'aria-label': 'Themes' });
  const themeBtns = new Map();
  const famChips = h('div', { class: 'row', role: 'group', 'aria-label': 'Theme colour families' });
  const buildThemes = () => {
    clear(themeGrid); themeBtns.clear();
    THEMES.filter((t) => family === 'all' || t.family === family).forEach((t) => {
      const b = h('button', { class: 'theme-swatch', type: 'button', 'aria-pressed': 'false', 'aria-label': `${t.name}, ${t.mode} theme`, onClick: () => set({ theme: t.id }) },
        h('div', { class: 'sw', 'aria-hidden': 'true' }, ...[t.bg, t.surface, t.accent, t.accent2].map((c) => h('i', { style: { background: c } }))),
        h('span', { text: t.name }), h('span', { class: 'muted small', text: `${t.family} · ${t.mode}${t.scene?.particles ? ' · ' + t.scene.particles : ''}` }));
      themeBtns.set(t.id, b); themeGrid.append(b);
    });
    clear(famChips);
    ['all', ...FAMILIES].forEach((f) => famChips.append(h('button', { class: 'chip', type: 'button', 'aria-pressed': String(f === family), onClick: () => { family = f; buildThemes(); sync(); } }, f === 'all' ? `All (${THEMES.length})` : f[0].toUpperCase() + f.slice(1))));
  };

  // ---- wallpapers ----
  const wallGrid = h('div', { class: 'wall-grid', role: 'group', 'aria-label': 'Wallpapers' });
  const wallBtns = [];
  const wallInput = h('input', { type: 'file', accept: 'image/*', class: 'sr-only', id: 'wall-file', onChange: async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    toast('Processing image…');
    const r = await processWallpaperFile(f);
    if (!r.ok) return toast(r.error, 'err');
    const res = await saveCustomWallpaper(r.blob);
    if (!res.persistent) toast('Storage is unavailable, so this wallpaper lasts only until you close the tab.');
    set({ wallpaper: { type: 'custom', id: 'custom' } }); await buildWalls(); sync();
  } });
  async function buildWalls() {
    clear(wallGrid); wallBtns.length = 0;
    let list = [];
    try { list = (await (await fetch('/wallpapers/index.json')).json()).wallpapers; } catch { toast('Could not load the wallpaper list.', 'err'); }
    const opt = (key, label, bg, wp) => { const b = h('button', { class: 'wall-opt', type: 'button', 'aria-pressed': 'false', 'aria-label': label, style: bg ? { backgroundImage: `url("${bg}")` } : { background: 'var(--surface)' }, onClick: () => set(wp.type === 'builtin' && VIDEO_WALLPAPERS[wp.id] ? { wallpaper: wp, dim: Math.min(draft.dim, 0.1), blur: 0 } : { wallpaper: wp }) }, h('span', { text: label })); wallBtns.push({ b, key }); wallGrid.append(b); };
    list.forEach((w) => opt('builtin:' + w.id, w.name, w.file, { type: 'builtin', id: w.id }));
    if (hasCustomWallpaper()) opt('custom', 'Your image', customWallpaperUrl(), { type: 'custom', id: 'custom' });
    opt('none', 'None', '', { type: 'none', id: 'none' });
  }

  const dim = h('input', { type: 'range', min: 0, max: 0.9, step: 0.05, 'aria-label': 'Wallpaper dimming', onInput: (e) => set({ dim: Number(e.target.value) }) });
  const blur = h('input', { type: 'range', min: 0, max: 24, step: 1, 'aria-label': 'Wallpaper blur', onInput: (e) => set({ blur: Number(e.target.value) }) });
  const protect = h('input', { type: 'checkbox', id: 'protect', onChange: (e) => set({ protect: e.target.checked }) });
  const accent = h('input', { type: 'color', 'aria-label': 'Custom accent colour', onInput: (e) => set({ accent: e.target.value }) });
  const motion = h('select', { 'aria-label': 'Motion', onChange: (e) => set({ motion: e.target.value }) }, h('option', { value: 'system', text: 'Follow my device setting' }), h('option', { value: 'reduce', text: 'Always reduce motion' }));
  const scale = h('select', { 'aria-label': 'Text size', onChange: (e) => set({ textScale: Number(e.target.value) }) }, [[90, 'Small'], [100, 'Default'], [115, 'Large'], [130, 'Extra large']].map(([v, t]) => h('option', { value: v, text: t })));


  // ---- look and feel ----
  const optSel = (label, list, onCh) => h('select', { 'aria-label': label, onChange: (e) => onCh(e.target.value) }, list.map((o) => h('option', { value: o.id, text: o.label })));
  const modeSel = optSel('Light or dark mode', MODES, (v) => set({ mode: v }));
  const transp = h('input', { type: 'range', min: 0.1, max: 1, step: 0.05, 'aria-label': 'Panel transparency', onInput: (e) => set({ transparency: Number(e.target.value) }) });
  const transpAuto = h('input', { type: 'checkbox', 'aria-label': 'Use the theme default transparency', onChange: (e) => set({ transparency: e.target.checked ? null : 0.55 }) });
  const radius = h('input', { type: 'range', min: 0, max: 28, step: 1, 'aria-label': 'Corner roundness', onInput: (e) => set({ radius: Number(e.target.value) }) });
  const fontSel = optSel('Font', FONTS, (v) => { if (v === 'upload' && !hasCustomFont()) { toast('Choose a font file with "Upload font" first.'); sync(); return; } if (v === 'local' && !draft.fontLocal) { fontLocal.focus(); set({ font: 'system' }); toast('Type the name of an installed font first.'); return; } set({ font: v }); });
  const fontLocal = h('input', { type: 'text', placeholder: 'e.g. Comic Sans MS', maxlength: 40, 'aria-label': 'Installed font name', onChange: (e) => { const v = e.target.value.trim(); if (v && !/^[\w \-]{1,40}$/.test(v)) { toast('Use letters, numbers, spaces and hyphens only.', 'err'); return; } set({ fontLocal: v, font: v ? 'local' : 'system' }); } });
  const fontFile = h('input', { type: 'file', accept: '.ttf,.otf,.woff,.woff2,font/*', class: 'sr-only', id: 'font-file', onChange: async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const r = await saveCustomFont(f); if (!r.ok) return toast(r.error, 'err'); set({ font: 'upload' }); toast('Font loaded'); } });
  const cursorSel = optSel('Cursor', CURSORS, (v) => set({ cursor: v }));
  const animSel = optSel('Animation style', ANIMS, (v) => set({ anim: v }));
  const cssBox = h('textarea', { rows: 6, maxlength: MAX_CSS, spellcheck: 'false', 'aria-label': 'Custom CSS', placeholder: '/* Example */\n.card { border-radius: 4px; }', style: { fontFamily: 'ui-monospace, Menlo, monospace', width: '100%' }, onInput: debounce((e) => { set({ customCss: e.target.value }); cssNote.textContent = sanitizeCss(e.target.value).trim() === e.target.value.trim() ? '' : 'Some rules were removed: remote files, @import and @font-face are not allowed.'; }, 300) });
  const cssNote = h('p', { class: 'small', role: 'status', style: { margin: 0, color: 'var(--muted)', minHeight: '1.2em' } });

  function sync() {
    themeBtns.forEach((b, id) => b.setAttribute('aria-pressed', String(id === draft.theme)));
    famChips.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(['all', ...FAMILIES][i] === family)));
    const key = draft.wallpaper.type === 'builtin' ? 'builtin:' + draft.wallpaper.id : draft.wallpaper.type;
    wallBtns.forEach(({ b, key: k }) => b.setAttribute('aria-pressed', String(k === key)));
    dim.value = draft.dim; blur.value = draft.blur; protect.checked = draft.protect; motion.value = draft.motion; scale.value = String(draft.textScale);
    accent.value = draft.accent || (THEMES.find((t) => t.id === draft.theme)?.accent ?? '#8b5cf6');
    modeSel.value = draft.mode; transp.value = draft.transparency ?? 0.55; transp.disabled = draft.transparency === null; transpAuto.checked = draft.transparency === null; radius.value = draft.radius;
    fontSel.value = draft.font; fontLocal.value = draft.fontLocal; cursorSel.value = draft.cursor; animSel.value = draft.anim; if (document.activeElement !== cssBox) cssBox.value = draft.customCss;
    previewBar.hidden = !dirty();
  }

  // ---- search engines ----
  const engHost = h('div', { class: 'stack' });
  let paintEngines = function paintEnginesInner() {
    clear(engHost);
    const def = ctx.engines.defaultId();
    ctx.engines.list().forEach((e) => engHost.append(h('div', { class: 'backend' + (def === e.id ? ' selected' : '') },
      h('label', { class: 'backend-main' }, h('input', { type: 'radio', name: 'engine', checked: def === e.id || undefined, onChange: () => { ctx.engines.setDefault(e.id); toast(`${e.name} is now your search engine`); paintEngines(); } }),
        h('div', null, h('b', { text: e.name }), h('span', { class: 'muted small', text: e.template.replace('%s', '…').replace(/^https?:\/\//, '') }))),
      e.builtin ? h('span', { class: 'muted small', text: 'Built in' }) : h('div', { class: 'backend-side' },
        h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Edit ${e.name}`, onClick: async () => { const v = await askForm({ title: `Edit ${e.name}`, fields: [{ name: 'name', label: 'Name', value: e.name, maxlength: 24, required: true }, { name: 'template', label: 'Search address (use %s for the search words)', value: e.template, type: 'url', required: true, maxlength: 400 }], validate: (x) => { const r = ctx.engines.edit(e.id, x.name, x.template); return r.ok ? '' : r.error; } }); if (v) { paintEngines(); toast('Saved'); } } }, icon('edit', 16)),
        h('button', { class: 'icon-btn sm danger', type: 'button', 'aria-label': `Remove ${e.name}`, onClick: async () => { if (await confirmDialog(`Remove the search engine "${e.name}"?`, 'Remove')) { ctx.engines.remove(e.id); paintEngines(); } } }, icon('trash', 16))))));
  };
  const engName = h('input', { type: 'text', maxlength: 24, placeholder: 'Name, e.g. Wikipedia', 'aria-label': 'Search engine name', autocomplete: 'off' });
  const engUrl = h('input', { type: 'url', placeholder: 'https://example.com/search?q=%s', 'aria-label': 'Search address', autocomplete: 'off', inputmode: 'url' });
  const searchErr = h('p', { class: 'small', role: 'alert', style: { color: 'var(--danger)', margin: 0, minHeight: '1.2em' } });
  const engForm = h('form', { class: 'row dl-row', onSubmit: (e) => { e.preventDefault(); searchErr.textContent = ''; const r = ctx.engines.add(engName.value, engUrl.value); if (!r.ok) { searchErr.textContent = r.error; return; } engName.value = ''; engUrl.value = ''; toast('Search engine added'); paintEngines(); } }, engName, engUrl, h('button', { class: 'btn', type: 'submit' }, icon('plus', 16), ' Add'));
  const homeEng = h('select', { 'aria-label': 'Home page search engine', 'data-act': 'home-engine', onChange: (e) => { ctx.engines.setHome(e.target.value); toast(e.target.value ? 'Home page search engine saved' : 'Home page uses your default engine'); } });
  function paintHomeEngine() { clear(homeEng).append(h('option', { value: '', text: 'Same as my default engine' }), ...ctx.engines.list().map((e) => h('option', { value: e.id, text: e.name }))); homeEng.value = ctx.engines.homeId(); }
  const paintEnginesBase = paintEngines;
  paintEngines = () => { paintEnginesBase(); paintHomeEngine(); };
  paintEngines();
  const hour = h('select', { 'aria-label': 'Clock format', onChange: (e) => { ctx.store.set('settings.hour12', e.target.value === 'auto' ? undefined : e.target.value === '12'); toast('Saved'); } }, h('option', { value: 'auto', text: 'Automatic' }), h('option', { value: '12', text: '12-hour' }), h('option', { value: '24', text: '24-hour' }));
  const h12 = ctx.store.get('settings.hour12', undefined); hour.value = h12 === undefined ? 'auto' : h12 ? '12' : '24';
  const recordHistory = h('input', { type: 'checkbox', id: 'rec', checked: ctx.store.get('settings.recordHistory', true) !== false, onChange: (e) => { ctx.store.set('settings.recordHistory', e.target.checked); toast(e.target.checked ? 'History will be recorded' : 'History recording is off'); } });

  // Full local-data backup: separate from the appearance-only export above.
  const fullBackupInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', 'aria-label': 'Choose a Kuso backup file', onChange: async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    try {
      if (f.size > 8 * 1024 * 1024) throw new Error('That backup is too large (8 MB maximum).');
      const payload = JSON.parse(await f.text());
      if (!payload || !['kuso', 'zyro'].includes(payload.app) || !payload.data || typeof payload.data !== 'object' || Array.isArray(payload.data) || typeof payload.version !== 'number' || payload.version > SCHEMA_VERSION) throw new Error('This is not a compatible Kuso backup.');
      const count = Object.keys(payload.data).length;
      if (!(await confirmDialog(`Import ${count} saved data entries? Matching settings, bookmarks, apps and other saved items will be replaced by the backup. This cannot be undone.`, 'Import Kuso backup'))) return;
      const imported = ctx.store.importAll(payload);
      toast(`Imported ${imported} saved entries. Reloading…`);
      setTimeout(() => location.reload(), 700);
    } catch (err) { toast(err.name === 'SyntaxError' ? 'That backup is not valid JSON.' : err.message, 'err'); }
  } });
  const exportFullBackup = () => {
    try { download('kuso-full-backup.json', JSON.stringify(ctx.store.exportAll(), null, 2)); toast('Kuso backup exported'); }
    catch (err) { toast('Could not export backup: ' + err.message, 'err'); }
  };

  // ---- export / import ----
  const importInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', id: 'imp', onChange: async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      if (f.size > 8 * 1024 * 1024) throw new Error('That file is too large to be a Kuso export.');
      const data = JSON.parse(await f.text());
      if (data.kind === 'appearance') {
        draft = normalizeAppearance(data.appearance);
        if (data.wallpaperDataUrl) await importWallpaperDataUrl(data.wallpaperDataUrl);
        await buildWalls(); ctx.setAppearance(draft, { save: false }); sync(); toast('Appearance loaded. Review it, then press Apply.');
      } else {
        throw new Error('This is not an appearance file.');
      }
    } catch (err) { toast(err.message.startsWith('Unexpected') || err.name === 'SyntaxError' ? 'That file is not valid JSON.' : err.message, 'err'); }
  } });


  // ---- sidebar ----
  const sbHost = h('div', { class: 'stack' });
  function paintSidebar() {
    const P = ctx.sidebarPrefs; const st = P.state;
    const NAV_LABEL = { home: 'Home', browse: 'Browser', games: 'Games', cloud: 'Cloud', music: 'Music', chat: 'Chat', proxy: 'Proxy', account: 'Account', settings: 'Settings', apps: 'Apps', discord: 'Discord' };
    const chipRow = (label, list, cur, on) => h('div', { class: 'row', role: 'radiogroup', 'aria-label': label }, h('span', { class: 'muted small', text: label + ':' }), list.map((o) => h('button', { class: 'chip', type: 'button', role: 'radio', 'aria-checked': String(cur === o.id), 'aria-pressed': String(cur === o.id), onClick: () => on(o.id) }, o.label)));
    clear(sbHost).append(
      chipRow('Layout (desktop)', SB_LAYOUTS, st.layout, (v) => P.set({ layout: v })),
      chipRow('Style', SB_STYLES, st.style, (v) => P.set({ style: v })),
      h('label', { class: 'switch-row' }, h('input', { type: 'checkbox', checked: st.collapsed || undefined, onChange: (e) => P.set({ collapsed: e.target.checked }) }), h('span', { text: 'Collapse the sidebar to icons' })),
      h('label', { class: 'switch-row' }, h('input', { type: 'checkbox', checked: st.showBookmarks || undefined, onChange: (e) => P.set({ showBookmarks: e.target.checked }) }), h('span', { text: 'Show quick-access bookmarks' })),
      h('label', { class: 'switch-row' }, h('input', { type: 'checkbox', checked: st.showRecent || undefined, onChange: (e) => P.set({ showRecent: e.target.checked }) }), h('span', { text: 'Show recently opened tabs' })),
      h('h3', { text: 'Pages' }),
      h('ul', { class: 'list' }, st.order.filter((x) => ctx.navAllowed(x)).map((id, i, arr) => { const locked = id === 'home' || id === 'settings'; return h('li', null,
        h('span', { class: 'grow', text: NAV_LABEL[id] || id }),
        h('button', { class: 'btn sm', type: 'button', 'aria-label': `Change the icon for ${NAV_LABEL[id]}`, onClick: (e) => openMenu(ICON_CHOICES.map((n) => ({ label: n, icon: n, checked: P.iconFor(id, '') === n, onClick: () => P.setIcon(id, n) })).concat([{ separator: true }, { label: 'Original icon', onClick: () => P.clearIcon(id) }]), { anchor: e.currentTarget, label: 'Icons' }) }, icon(P.iconFor(id, 'palette'), 14), ' Icon'),
        h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Move ${NAV_LABEL[id]} up`, disabled: i === 0 || undefined, onClick: () => P.move(id, -1) }, icon('up', 16)),
        h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Move ${NAV_LABEL[id]} down`, disabled: i === arr.length - 1 || undefined, onClick: () => P.move(id, 1) }, icon('down', 16)),
        h('label', { class: 'switch-row', style: { minHeight: 0 } }, h('input', { type: 'checkbox', checked: !st.hidden.includes(id) || undefined, disabled: locked || undefined, 'aria-label': `Show ${NAV_LABEL[id]}`, onChange: (e) => P.setHidden(id, !e.target.checked) }), h('span', { class: 'small', text: locked ? 'Always shown' : 'Show' }))); })),
      h('h3', { text: `Pinned items (${st.shortcuts.length}/${MAX_SHORTCUTS})` }), h('p', { class: 'muted small', text: 'Pin apps, games, bookmarks and links with the + in the sidebar\'s Pinned list, and drag them to reorder.' }),
      st.shortcuts.length ? h('ul', { class: 'list' }, st.shortcuts.map((x) => h('li', null, icon(x.icon, 16), h('span', { class: 'grow', text: `${x.label}  ${x.kind === 'game' ? 'Game' : x.url}` }), h('button', { class: 'icon-btn sm danger', type: 'button', 'aria-label': `Remove shortcut ${x.label}`, onClick: () => P.removeShortcut(x.id) }, icon('trash', 16))))) : h('p', { class: 'muted small', text: 'No shortcuts yet. They appear in the sidebar (or the Quick access button on the top bar).' }),
      h('button', { class: 'btn sm', type: 'button', onClick: async () => { const v = await askForm({ title: 'Add a sidebar shortcut', fields: [{ name: 'label', label: 'Name', maxlength: 24, required: true }, { name: 'url', label: 'Web address', placeholder: 'example.com', required: true }], submitLabel: 'Add', validate: (x) => { const r = P.addShortcut(x.label, x.url); return r.ok ? '' : r.error; } }); if (v) toast('Shortcut added'); } }, icon('plus', 14), ' Add shortcut'),
      h('button', { class: 'btn sm', type: 'button', onClick: () => { P.reset(); toast('Sidebar reset'); } }, 'Reset sidebar'));
  }
  paintSidebar(); const unSb = ctx.sidebarPrefs.subscribe(() => paintSidebar());

  buildThemes(); buildWalls().then(sync);

  function effectsCard() {
    const cur = () => draft;
    const sel = h('select', { 'aria-label': 'Particles', onChange: (e) => set({ fx: e.target.value }) },
      h('option', { value: 'auto', text: 'None', selected: cur().fx === 'auto' || undefined }), h('option', { value: 'off', text: 'Off', selected: cur().fx === 'off' || undefined }),
      ...PARTICLE_KINDS.map((k) => h('option', { value: k.id, text: k.label, selected: cur().fx === k.id || undefined })));
    return h('div', { class: 'stack' },
      h('h3', { text: 'Effects' }),
      h('p', { class: 'muted small', text: 'Themes are plain by default. You can add moving particles to any theme. They keep moving unless you pick “Always reduce motion” under Animations.' }),
      h('div', { class: 'settings-grid' }, h('label', { class: 'field' }, 'Particles', sel)));
  }
  function shortcutsCard() {
    const host = h('div', { class: 'stack' }); const err = h('p', { class: 'small', style: { color: 'var(--danger)', minHeight: '1.2em' }, role: 'alert' });
    const key = h('input', { type: 'text', maxlength: 12, placeholder: 'keyword, e.g. yt', 'aria-label': 'Shortcut keyword' });
    const tpl = h('input', { type: 'url', placeholder: 'https://example.com/search?q=%s', 'aria-label': 'Shortcut address' });
    const paintSc = () => { clear(host);
      host.append(h('p', { class: 'muted small' }, 'Type a keyword, a space and your words in any address bar: ', h('code', { text: 'yt lofi beats' }), ' searches YouTube. Built in: ', Object.keys(ctx.engines.shortcuts()).map((k, i) => (i ? ', ' : '') + k).join(''), '.'));
      for (const x of ctx.engines.customShortcuts()) host.append(h('div', { class: 'row' }, h('code', { text: x.key }), h('span', { class: 'grow muted small', text: x.template }), h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': `Remove shortcut ${x.key}`, onClick: () => { ctx.engines.removeShortcut(x.key); paintSc(); } }, icon('trash', 14))));
    };
    paintSc();
    const add = h('button', { class: 'btn sm', type: 'submit' }, 'Add keyword');
    const form = h('form', { class: 'row', onSubmit: (e) => { e.preventDefault(); const r = ctx.engines.addShortcut(key.value, tpl.value); err.textContent = r.ok ? '' : r.error; if (r.ok) { key.value = tpl.value = ''; paintSc(); toast('Shortcut saved'); } } }, key, tpl, add);
    return h('div', { class: 'stack' }, h('h3', { text: 'Quick-search keywords' }), host, form, err);
  }

  function proxyCard() {
    const host = h('div', { class: 'stack' });
    Promise.resolve(health).then((hl) => {
      if (!hl.features?.scramjet) { host.append(h('p', { class: 'muted small', text: 'The web proxy is not running on this server (its packages are probably missing: run npm install and restart).' })); return; }
      host.append(h('p', { class: 'small', text: 'The web proxy is on for your account. Browser tabs and online games open through Scramjet.' }),
        h('a', { class: 'btn sm', href: '/scramjet/' }, 'Open the web proxy page'), h('a', { class: 'btn sm', href: '#/proxy' }, 'Proxy connection panel'));
    }).catch(() => {});
    return host;
  }

  function shortcutsList() {
    const mod = /Mac|iPhone|iPad/.test(navigator.platform || '') ? 'Cmd' : 'Ctrl';
    const panic = ctx.store.get('cloak.panicOn', false) === true ? `${ctx.store.get('cloak.panicKey', DEFAULT_PANIC.key)} (panic key, any page)` : null;
    const GROUPS = [
      ['Everywhere', [[`${mod}+K`, 'Focus the search / address bar'], [`${mod}+Shift+A`, 'Search your open tabs'], ['Esc', 'Close menus, the palette and the mobile menu'], ['Tab / Shift+Tab', 'Move between controls'], ['Enter / Space', 'Activate the focused control'], ...(panic ? [[panic, 'Jump to your panic page']] : [])]],
      ['Browser tabs', [['Alt+T', 'New tab'], ['Alt+W', 'Close tab'], ['Alt+L', 'Focus the address bar'], ['Alt+1 to 9', 'Switch to that tab'], ['Alt+P', 'Pin or unpin the tab'], ['Alt+Enter', 'Full screen'], ['Alt+Shift+N', 'New private tab'], ['Alt+Shift+T or Ctrl+Shift+T', 'Reopen the last closed tab'], ['Alt+Shift+Left / Right', 'Move the tab'], ['Left / Right (on the tab strip)', 'Switch to the neighbouring tab'], ['Delete (on a tab)', 'Close it, unless pinned'], ['Menu key or Shift+F10 (on a tab)', 'Open the tab menu']]],
      ['Music', [['Space', 'Play or pause'], ['Left / Right', 'Seek 5 seconds back or forward'], ['Shift+Left / Right', 'Previous or next track'], ['Up / Down', 'Volume up or down'], ['M', 'Mute'], ['S', 'Shuffle'], ['R', 'Repeat'], ['L', 'Like the current track'], ['/', 'Search music']]],
      ['Games list', [['/', 'Search games'], ['G', 'Switch grid or list'], ['F', 'Show Favorites or All'], ['R', 'Open a random game']]],
      ['Playing a game', [['P', 'Start the game'], ['F', 'Full screen'], ['Controller: D-pad and A / B', 'Navigate the games list']]],
      ['Search bar', [['Up / Down', 'Move through suggestions'], ['Enter', 'Open the highlighted suggestion or search'], ['Esc', 'Close the suggestions'], ['yt lofi, gh repo, w cats…', 'Quick-search keywords (see Search engines)']]],
    ];
    return h('div', { class: 'kb-grid' }, GROUPS.map(([title, rows]) => h('div', { class: 'kb-group' }, h('h3', { text: title }),
      h('dl', null, rows.map(([k, d]) => h('div', { class: 'kb-row' }, h('dt', null, k.split(' or ').flatMap((x, i) => [i ? h('span', { class: 'muted small', text: ' or ' }) : null, h('kbd', { text: x })])), h('dd', { text: d })))))));
  }

  function decoyBlock() {
    const st = ctx.store; const pages = (ctx.customCloaks || []).filter((c) => c.url);
    const pick = h('select', { 'aria-label': 'Decoy page', onChange: (e) => st.set('decoy.url', e.target.value) }, h('option', { value: '', text: 'Off' }), ...pages.map((c) => h('option', { value: c.url, selected: st.get('decoy.url', '') === c.url || undefined, text: c.title })));
    const secs = h('input', { type: 'number', min: 1, max: 60, value: st.get('decoy.secs', 5), 'aria-label': 'Seconds to show the decoy page', onChange: (e) => st.set('decoy.secs', Math.min(60, Math.max(1, Math.round(Number(e.target.value)) || 5))) });
    return h('div', { class: 'stack' }, h('h3', { text: 'Decoy page' }),
      h('p', { class: 'muted small', text: pages.length ? 'When Kuso opens, show one of your own pages first, then switch to Kuso after a few seconds. It shows once per browser session. Add pages as .html files in custom/cloak/.' : 'Add an .html file to the custom/cloak/ folder (see custom/README.txt), reload, and pick it here. Kuso then opens with that page first and switches to itself after a few seconds.' }),
      h('div', { class: 'settings-grid' }, h('label', { class: 'field' }, 'Page', pick), h('label', { class: 'field' }, 'Seconds', secs)));
  }

  function cloakCard() {
    const st = ctx.store;
    const preset = h('select', { 'aria-label': 'Tab label', onChange: (e) => { st.set('cloak.preset', e.target.value); paintCustom(); } }, CLOAK_PRESETS.map((p) => h('option', { value: p.id, selected: st.get('cloak.preset', 'off') === p.id || undefined, text: p.label })));
    const title = h('input', { type: 'text', maxlength: 60, placeholder: 'Tab title', value: st.get('cloak.title', ''), 'aria-label': 'Custom tab title', onInput: (e) => st.set('cloak.title', e.target.value) });
    const glyph = h('input', { type: 'text', maxlength: 4, placeholder: 'Emoji icon', value: st.get('cloak.glyph', ''), 'aria-label': 'Custom tab emoji icon', onInput: (e) => st.set('cloak.glyph', e.target.value) });
    const custom = h('div', { class: 'settings-grid' }, h('label', { class: 'field' }, 'Custom title', title), h('label', { class: 'field' }, 'Custom emoji icon', glyph));
    const paintCustom = () => { custom.hidden = st.get('cloak.preset', 'off') !== 'custom'; }; paintCustom();
    const panicOn = h('input', { type: 'checkbox', checked: st.get('cloak.panicOn', false) === true || undefined, onChange: (e) => st.set('cloak.panicOn', e.target.checked) });
    const panicKey = h('input', { type: 'text', maxlength: 1, value: st.get('cloak.panicKey', DEFAULT_PANIC.key), 'aria-label': 'Panic key', onInput: (e) => { if (e.target.value) st.set('cloak.panicKey', e.target.value); } });
    const panicUrl = h('input', { type: 'url', value: st.get('cloak.panicUrl', DEFAULT_PANIC.url), 'aria-label': 'Panic page address', onChange: (e) => { const u = safeUrl(e.target.value); if (u) st.set('cloak.panicUrl', u); else { toast('Enter a full http(s) address.', 'err'); e.target.value = st.get('cloak.panicUrl', DEFAULT_PANIC.url); } } });
    return h('div', { class: 'stack' },
      h('h3', { text: 'Tab label' }),
      h('p', { class: 'muted small', text: 'Change the title and icon shown on this browser tab. This only changes how the tab is labelled; it does not hide your activity from your network, school or device administrator.' }),
      h('label', { class: 'field' }, 'Label', preset), custom,
      decoyBlock(),
      h('h3', { text: 'about:blank launcher' }),
      h('p', { class: 'muted small', text: 'Opens Kuso inside a blank tab. Allow pop-ups for this site if nothing happens.' }),
      h('button', { class: 'btn sm', type: 'button', onClick: () => { if (!ctx.cloak.openBlank()) toast('Pop-up blocked. Allow pop-ups for this site and try again.', 'err'); } }, 'Open in about:blank'),
      h('h3', { text: 'Panic key' }),
      h('label', { class: 'switch-row' }, panicOn, h('span', { text: 'Press a key to jump straight to another page' })),
      h('div', { class: 'settings-grid' }, h('label', { class: 'field' }, 'Key', panicKey), h('label', { class: 'field' }, 'Go to', panicUrl)),
      h('p', { class: 'muted small', text: 'The key works anywhere except while you are typing in a box. It leaves Kuso; nothing is erased.' }));
  }

  const sectionIds = [];
  const section = (title, ...kids) => {
    const id = 'settings-' + title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    sectionIds.push({ id, title });
    return h('section', { class: 'card stack settings-section', id }, h('h2', { text: title }), ...kids);
  };
  const settingsSearch = h('input', { type: 'search', class: 'settings-search', placeholder: 'Search settings…', 'aria-label': 'Search settings', onInput: (e) => filterSettings(e.target.value) });
  const noMatch = h('p', { class: 'muted', hidden: true, text: 'No settings match that search.' });
  function filterSettings(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean); let shown = 0;
    root.querySelectorAll('.settings-section').forEach((sec) => {
      const hit = !words.length || words.every((w) => sec.textContent.toLowerCase().includes(w) || [...sec.querySelectorAll('input,select,button')].some((el) => (el.getAttribute('aria-label') || '').toLowerCase().includes(w)));
      sec.hidden = !hit; if (hit) shown++;
    });
    noMatch.hidden = shown > 0;
  }
  const settingsNav = h('nav', { class: 'settings-nav row chips', 'aria-label': 'Settings categories' },
    ...['Browser & tabs', ctx.cloudAccount.proxy ? 'Proxy & cloaking' : 'Tab cloaking', 'Themes', 'Wallpaper', 'Colour and accessibility', 'Look and feel', 'Sidebar', 'Home page', 'Search engines', 'Module manager', 'Browser diagnostics', 'Privacy and data', 'Keyboard shortcuts'].map((name) => {
      const id = 'settings-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      return h('button', { class: 'chip', type: 'button', onClick: () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, name);
    }));
  const tabDensity = h('select', { 'aria-label': 'Tab density', onChange: (e) => { ctx.store.set('settings.tabDensity', e.target.value); toast('Tab density saved'); } }, h('option', { value: 'comfortable', text: 'Comfortable', selected: ctx.store.get('settings.tabDensity', 'comfortable') === 'comfortable' }), h('option', { value: 'compact', text: 'Compact', selected: ctx.store.get('settings.tabDensity', 'comfortable') === 'compact' }));
  const tabShape = h('select', { 'aria-label': 'Tab corner style', onChange: (e) => { ctx.store.set('settings.tabShape', e.target.value); toast('Tab shape saved'); } }, h('option', { value: 'rounded', text: 'Rounded', selected: ctx.store.get('settings.tabShape', 'rounded') === 'rounded' }), h('option', { value: 'square', text: 'Square', selected: ctx.store.get('settings.tabShape', 'rounded') === 'square' }));
  const tabAccentValue = ctx.store.get('settings.tabAccent', 'theme');
  const tabAccent = h('select', { 'aria-label': 'Tab accent', onChange: (e) => { ctx.store.set('settings.tabAccent', e.target.value); toast('Tab accent saved'); } }, ...[['theme','Use current theme'],['blue','Blue'],['purple','Purple'],['green','Green'],['amber','Amber']].map(([value,text]) => h('option', { value, text, selected: tabAccentValue === value }))); 
  const showTabInitial = h('input', { type: 'checkbox', checked: ctx.store.get('settings.tabInitial', true), onChange: (e) => { ctx.store.set('settings.tabInitial', e.target.checked); toast('Tab icon preference saved'); } });
  root.append(
    h('h1', { text: 'Settings' }), previewBar, settingsSearch, settingsNav, noMatch,
    h('div', { class: 'stack' },
      section('Browser & tabs',
        h('p', { class: 'muted small', text: 'Personalize how your Kuso browser tabs look. These options change appearance only; they do not disguise pages or conceal browsing activity.' }),
        h('div', { class: 'settings-grid' }, h('label', { class: 'field' }, 'Tab spacing', tabDensity), h('label', { class: 'field' }, 'Tab corners', tabShape), h('label', { class: 'field' }, 'Tab accent colour', tabAccent)),
        h('label', { class: 'switch-row' }, showTabInitial, h('span', { text: 'Show the page initial in each tab' })),
        h('p', { class: 'muted small', text: `Tab label, about:blank and panic key are in “${ctx.cloudAccount.proxy ? 'Proxy & cloaking' : 'Tab cloaking'}” below.` })),
      section(ctx.cloudAccount.proxy ? 'Proxy & cloaking' : 'Tab cloaking', ctx.cloudAccount.proxy ? proxyCard() : null, cloakCard()),
      section('Themes', h('p', { class: 'muted small', text: 'Thirty-nine themes plus your own, in plain colours with no glow. Choosing one shows a preview; press Apply to keep it.' }), famChips, themeGrid, themeCreator(), effectsCard()),
      section('Wallpaper', h('p', { class: 'muted small', text: 'Pick a still picture or upload your own. Uploaded pictures are resized on your device and stored only in this browser.' }), wallGrid,
        h('div', { class: 'row' }, h('label', { class: 'btn', for: 'wall-file', tabindex: 0, role: 'button', onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); wallInput.click(); } } }, icon('upload', 18), 'Upload image'), wallInput,
          h('button', { class: 'btn', type: 'button', onClick: async () => { await removeCustomWallpaper(); if (draft.wallpaper.type === 'custom') set({ wallpaper: DEFAULT_APPEARANCE.wallpaper }); await buildWalls(); sync(); toast('Uploaded image removed'); } }, 'Remove uploaded image')),
        h('label', { class: 'field' }, 'Dimming', dim), h('label', { class: 'field' }, 'Blur', blur),
        h('label', { class: 'row' }, protect, h('span', null, h('b', { text: 'Protect text contrast' }), h('span', { class: 'muted small', text: ' Automatically darkens busy or bright pictures so text stays readable.' })))),
      section('Colour and accessibility',
        h('div', { class: 'row' }, h('label', { class: 'field' }, 'Accent colour', accent), h('button', { class: 'btn sm', type: 'button', onClick: () => set({ accent: '' }) }, 'Use theme accent')),
        h('label', { class: 'field' }, 'Text size', scale), h('label', { class: 'field' }, 'Animations', motion), h('label', { class: 'field' }, 'Clock format', hour),
        h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onClick: () => { set({ ...DEFAULT_APPEARANCE }); toast('Defaults loaded. Press Apply to keep them.'); } }, 'Reset appearance'),
          h('button', { class: 'btn', type: 'button', onClick: async () => { const wp = await wallpaperDataUrl(); download('kuso-appearance.json', JSON.stringify({ app: 'kuso', kind: 'appearance', version: SCHEMA_VERSION, appearance: saved(), wallpaperDataUrl: draft.wallpaper.type === 'custom' ? wp : null }, null, 2)); } }, icon('download', 16), 'Export appearance'),
          h('label', { class: 'btn', for: 'imp', tabindex: 0, role: 'button', onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); importInput.click(); } } }, icon('upload', 16), 'Import settings'), importInput)),
      section('Look and feel', h('p', { class: 'muted small', text: 'Everything here previews instantly. Press Apply to keep it.' }),
        h('div', { class: 'settings-grid' }, h('label', { class: 'field' }, 'Light or dark', modeSel), h('label', { class: 'field' }, 'Animations', animSel), h('label', { class: 'field' }, 'Cursor', cursorSel),
          h('label', { class: 'field' }, 'Corner roundness', radius), h('label', { class: 'field' }, 'Panel transparency', transp, h('span', { class: 'row small' }, transpAuto, ' Use theme default')),
          h('label', { class: 'field' }, 'Font', fontSel), h('label', { class: 'field' }, 'Installed font name', fontLocal)),
        h('div', { class: 'row' }, h('label', { class: 'btn', for: 'font-file', tabindex: 0, role: 'button', onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fontFile.click(); } } }, icon('upload', 16), 'Upload font'), fontFile,
          h('button', { class: 'btn', type: 'button', onClick: async () => { await removeCustomFont(); if (draft.font === 'upload') set({ font: 'system' }); toast('Uploaded font removed'); } }, 'Remove uploaded font')),
        h('label', { class: 'field' }, 'Custom CSS (advanced)', cssBox), cssNote,
        h('p', { class: 'muted small', text: 'Custom CSS runs only on this device. Remote files, @import and @font-face are removed for your safety.' })),
      section('Sidebar', sbHost),
      section('Home style', h('p', { class: 'muted small', text: 'Pick how the home page looks. Classic keeps your widgets; the others are full-screen designs.' }),
        h('div', { class: 'row', role: 'radiogroup', 'aria-label': 'Home style' }, HOME_STYLES.map((hs) => h('button', { class: 'chip', type: 'button', role: 'radio', 'data-home-style': hs.id, title: hs.note, 'aria-checked': String(homeStyleOf(ctx.store) === hs.id), onClick: (e) => { ctx.store.set('settings.homeStyle', hs.id); e.currentTarget.parentNode.querySelectorAll('[role=radio]').forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget))); toast(hs.label + ' home style'); } }, hs.label))),
        h('a', { class: 'btn', href: '#/home' }, icon('home', 16), ' See it on the home page')),
      section('Home page', h('p', { class: 'muted small', text: 'Rearrange, hide and add widgets, choose a layout and keep your own shortcuts.' }), h('a', { class: 'btn', href: '#/home', onClick: () => ctx.store.set('home.editOnOpen', true) }, icon('sliders', 16), ' Customize the home page')),
      section('Search engines', h('p', { class: 'muted small', text: 'Used by the address bars and the home search. Add any site that has a search address with %s where the words go.' }), h('label', { class: 'field' }, 'Home page search engine', homeEng), h('p', { class: 'muted small', text: 'Used for searches typed on the Home page (the search bar at the top while you are on Home, and the Home search box). Everywhere else uses the default engine below.' }), h('h3', { text: 'Default engine for the address bars' }), engHost, h('h3', { text: 'Add a search engine' }), engForm, searchErr, shortcutsCard()),
      section('Browser diagnostics',
        h('p', { class: 'muted small', text: 'Run local checks to see which browser features Kuso can use. These checks do not send your browsing history or page contents.' }),
        (() => {
          const output = h('div', { class: 'diagnostic-results stack', 'aria-live': 'polite' });
          const run = () => {
            clear(output);
            const checks = [
              ['Browser storage', (() => { try { const k = '__kuso_diag__'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return [true, 'Local storage can be read and written.']; } catch { return [false, 'Local storage is unavailable or blocked.']; } })()],
              ['IndexedDB', [!!window.indexedDB, window.indexedDB ? 'IndexedDB API is available.' : 'IndexedDB is unavailable.']],
              ['Audio playback', [!!(window.Audio && document.createElement('audio').canPlayType), window.Audio ? 'HTML audio is supported.' : 'HTML audio is unavailable.']],
              ['Media Session', [!!navigator.mediaSession, navigator.mediaSession ? 'System media controls are supported.' : 'System media controls are not supported in this browser.']],
              ['Gamepad API', [!!navigator.getGamepads, navigator.getGamepads ? 'Gamepad API is available.' : 'Gamepad API is unavailable.']],
              ['Secure context', [window.isSecureContext, window.isSecureContext ? 'This page is running in a secure context.' : 'Some browser APIs may be limited because this page is not secure.']],
              ['Backend', [!!health.available, health.available ? 'Kuso backend responded successfully.' : 'Backend did not respond; local features may still work.']],
              ['Search engines', [ctx.engines.list().length > 0, `${ctx.engines.list().length} search engine(s) are configured.`]],
              ['Theme library', [THEMES.length > 0, `${THEMES.length} built-in themes are available.`]],
              ['Viewport', [window.innerWidth > 0, `${window.innerWidth} × ${window.innerHeight} pixels${window.matchMedia('(max-width: 600px)').matches ? ' · narrow/mobile layout' : ''}.`]],
            ];
            checks.forEach(([name, result]) => output.append(h('div', { class: 'diagnostic-row row' }, h('span', { class: 'diagnostic-dot', 'aria-hidden': 'true', text: result[0] ? '✓' : '!' , style: { color: result[0] ? 'var(--success, #35a56b)' : 'var(--danger)' } }), h('div', { class: 'grow' }, h('b', { text: name }), h('p', { class: 'muted small', text: result[1] })), h('span', { class: 'small muted', text: result[0] ? 'Available' : 'Limited' }))));
            output.append(h('p', { class: 'muted small', text: `Checked at ${new Date().toLocaleTimeString()}. A limited result is not necessarily an error; support varies by browser and device.` }));
          };
          run();
          return h('div', { class: 'stack' }, output, h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onClick: run }, 'Run checks again')));
        })()),
      section('Module manager',
        h('p', { class: 'muted small', text: 'Kuso keeps core browser components built in. This panel identifies the main modules and where to configure them; it does not install third-party code.' }),
        h('div', { class: 'module-grid' },
          ...[
            ['Themes & appearance', 'Theme library, custom colors, wallpaper and accessibility controls.', 'Themes', 'settings-themes'],
            ['Games & apps', 'Game catalogue, app shortcuts and recently played history.', 'Games & Apps', null],
            ['Music player', 'Audius catalogue, playlists, queue and local audio playback.', 'Music', null],
            ['Browser & tabs', 'Tabbed browsing, bookmarks, history and search engines.', 'Browser & tabs', 'settings-browser-tabs'],
            ['Widgets & home', 'Home page widgets, shortcuts and layout controls.', 'Home page', 'settings-home-page'],
            ['Notifications', 'In-app toast messages and playback/error feedback.', 'Privacy and data', 'settings-privacy-and-data'],
          ].map(([name, desc, label, target]) => h('article', { class: 'card module-card stack' }, h('div', { class: 'row' }, h('b', { text: name }), h('span', { class: 'badge small', text: 'Built in' })), h('p', { class: 'muted small', text: desc }), target ? h('button', { class: 'btn sm', type: 'button', onClick: () => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, `Configure ${label}`) : h('span', { class: 'small muted', text: `${label} section in the sidebar` }))))),
      section('Privacy and data',
        h('p', { class: 'muted', text: 'Without an account, your settings, bookmarks, history, favorites, playlists and apps are stored in this browser only (localStorage and IndexedDB). When you are signed in, they are also saved to your Kuso account on the server so they follow you to other devices. Kuso cannot read your real browser\'s history.' }),
        h('p', { class: 'muted', text: 'Data leaves your device only when you use an optional feature: signing in syncs your saved data to this site\'s server; music search and streaming go through this site\'s server to Audius; chat messages go to this site\'s server; and any site you open in a tab or new window sees your visit as usual.' }),
        h('div', { class: 'notice' }, h('b', { text: 'Backend status: ' }), health.available ? `online. Accounts ${health.features.accounts ? 'on' : 'off'}, music ${health.features.music ? 'on' : 'off'}, chat ${health.features.chat ? 'on' : 'off'}.` : 'not available on this host. Core features work without it.'),
        h('p', { class: 'small muted', text: ctx.store.persistent ? 'Browser storage is available.' : 'Browser storage is blocked, so settings last only until you close this tab.' }),
        h('div', { class: 'stack' }, h('h3', { text: 'Full Kuso backup' }), h('p', { class: 'small muted', text: 'Export or import your saved Kuso settings, bookmarks, history, app shortcuts, home layout, and other local preferences as a JSON file. This backup does not include uploaded wallpaper/font files or server-side account data.' }), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onClick: exportFullBackup }, icon('download', 16), 'Export full backup'), h('button', { class: 'btn', type: 'button', onClick: () => fullBackupInput.click() }, icon('upload', 16), 'Import full backup'), fullBackupInput)),
        h('label', { class: 'row' }, recordHistory, h('span', { text: 'Remember pages I visit in Kuso tabs' })),
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'button', onClick: () => { ctx.browser.clearHistory(); toast('Browsing history cleared'); } }, 'Clear history'),
          h('button', { class: 'btn', type: 'button', onClick: () => { ctx.gameState.clearRecent(); toast('Recently played cleared'); } }, 'Clear recently played'),
          h('button', { class: 'btn', type: 'button', onClick: async () => { await ctx.music.clearRecent(); toast('Music history cleared'); } }, 'Clear music history')),
        h('div', { class: 'row' },
          
          h('button', { class: 'btn danger', type: 'button', onClick: async () => { if (await confirmDialog('Reset Kuso? This deletes your settings, bookmarks, history, favorites, playlists and apps from this browser.', 'Reset everything')) { ctx.store.resetAll(); await removeCustomWallpaper(); toast('Reset. Reloading…'); setTimeout(() => location.reload(), 700); } } }, icon('trash', 16), 'Reset everything'))),
      section('Credits',
        h('div', { class: 'notice' },
          h('b', { text: 'Game library credits' }),
          h('p', { class: 'small', text: 'Credits to PotatoLand for providing the game catalogue used in Kuso, and to the sites and projects listed below that PotatoLand identifies as game sources.' }),
          h('h4', { text: 'Sources named in the PotatoLand catalogue' }),
          h('ul', { class: 'small', style: { margin: 0, paddingLeft: '1.2rem', columns: '2', columnGap: '1.5rem' } }, POTATOLAND_SOURCES.map((name) => h('li', { text: name })))),
        h('p', { class: 'muted small', text: 'Included in Kuso:' }),
        h('ul', { class: 'small', style: { margin: 0, paddingLeft: '1.2rem' } }, INCLUDED.map((c) => h('li', null, c.url ? h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, c.name) : h('b', { text: c.name }), `  - ${c.what} (${c.license}).`))),
        h('p', { class: 'muted small', text: 'Thanks to these community projects and their authors. They were reviewed while Kuso was built. No code or games from them are included or hosted in this build:' }),
        h('ul', { class: 'small', style: { margin: 0, paddingLeft: '1.2rem' } }, ACKNOWLEDGED.map((c) => h('li', null, h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, c.name), ` by ${c.by}`, c.site ? [' · website: ', h('a', { href: c.site, target: '_blank', rel: 'noopener noreferrer' }, c.site.replace(/^https:\/\//, '').replace(/\/$/, ''))] : null))),
        h('p', { class: 'muted small', text: 'Full licence details are in THIRD_PARTY_NOTICES.md.' })),
      section('Keyboard shortcuts', shortcutsList())));

  return () => { unSb(); if (dirty()) ctx.setAppearance(saved(), { save: false }); };
}
