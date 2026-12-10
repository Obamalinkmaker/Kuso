// Bookmarks manager, history, recently closed tabs and website permissions: the browser's "library" panel.
import { h, clear, toast, askForm, confirmDialog, download, debounce } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { siteIcon } from '../lib/site-icons.js';
import { hostOf } from '../shared/url.js';
import { PERMISSIONS } from '../lib/browser.js';

const dayLabel = (ts) => {
  const d = new Date(ts); const t = new Date(); const y = new Date(Date.now() - 86400000);
  return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
};
const favicon = (url) => siteIcon(url, { size: 20, cls: 'fav site-ico' });

export function createLibrary(ctx, { onOpen, onChange = () => {} }) {
  const b = ctx.browser;
  let tab = ctx.store.get('browser.libraryTab', 'bookmarks');
  let q = ''; let folderFilter = 'all';
  const body = h('div', { class: 'lib-body stack' });
  const search = h('input', { type: 'search', class: 'lib-search', placeholder: 'Search', 'aria-label': 'Search this list', autocomplete: 'off' });
  search.addEventListener('input', debounce(() => { q = search.value; paint(); }, 120));
  const TABS = [['bookmarks', 'Bookmarks', 'bookmark'], ['history', 'History', 'history'], ['closed', 'Recently closed', 'tabs'], ['sites', 'Site permissions', 'shield']];
  const tabbar = h('div', { class: 'lib-tabs', role: 'tablist', 'aria-label': 'Library sections' });
  const root = h('section', { class: 'card lib', 'aria-label': 'Bookmarks, history and site settings' }, tabbar, search, body);

  const open = (url) => onOpen(url);
  const entry = (e, { sub, actions = [] } = {}) => h('li', { class: 'lib-row' }, favicon(e.url),
    h('a', { class: 'grow', href: e.url, title: e.url, onClick: (ev) => { ev.preventDefault(); open(e.url); } }, h('span', { class: 'ttl', text: e.title || hostOf(e.url) }), h('span', { class: 'sub muted small', text: sub || hostOf(e.url) })), ...actions);
  const act = (name, label, fn) => h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': label, title: label, onClick: fn }, icon(name, 16));

  async function paintBookmarks() {
    const folders = b.folders(); let list = b.searchBookmarks(q);
    if (folderFilter !== 'all') list = list.filter((x) => (folderFilter === 'none' ? !x.folder : x.folder === folderFilter));
    const chips = h('div', { class: 'row chips', role: 'group', 'aria-label': 'Folders' },
      ...[['all', 'All'], ['none', 'Unfiled'], ...folders.map((f) => [f, f])].map(([id, label]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(folderFilter === id), onClick: () => { folderFilter = id; paint(); }, text: label })),
      h('button', { class: 'chip', type: 'button', onClick: async () => { const v = await askForm({ title: 'New folder', fields: [{ name: 'name', label: 'Folder name', maxlength: 30, required: true }] }); if (!v) return; const r = b.addFolder(v.name); if (!r.ok) toast(r.error, 'err'); else paint(); } }, icon('plus', 14), ' Folder'));
    const folderTools = folderFilter !== 'all' && folderFilter !== 'none' ? h('div', { class: 'row' },
      h('button', { class: 'btn sm', type: 'button', onClick: async () => { const v = await askForm({ title: 'Rename folder', fields: [{ name: 'name', label: 'Folder name', value: folderFilter, maxlength: 30, required: true }] }); if (!v) return; const r = b.renameFolder(folderFilter, v.name); if (!r.ok) toast(r.error, 'err'); else { folderFilter = v.name.trim(); paint(); } } }, icon('edit', 14), ' Rename'),
      h('button', { class: 'btn sm danger', type: 'button', onClick: async () => { if (await confirmDialog(`Delete the folder "${folderFilter}"? Its bookmarks move to Unfiled.`, 'Delete')) { b.removeFolder(folderFilter); folderFilter = 'all'; paint(); } } }, icon('trash', 14), ' Delete folder')) : null;
    const io = h('div', { class: 'row' },
      h('button', { class: 'btn sm', type: 'button', onClick: () => { download('kuso-bookmarks.json', JSON.stringify(b.exportBookmarks(), null, 2)); toast('Bookmarks exported'); } }, icon('download', 14), ' Export'),
      h('label', { class: 'btn sm' }, icon('upload', 14), ' Import', h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', 'aria-label': 'Import bookmarks file', onChange: async (e) => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        try { const r = b.importBookmarks(JSON.parse(await f.text())); if (r.ok) { toast(`Imported ${r.added} bookmark(s)`); paint(); } else toast(r.error, 'err'); } catch { toast('That file could not be read.', 'err'); }
      } })));
    const rows = list.map((x) => entry(x, { sub: (x.folder ? x.folder + ' · ' : '') + hostOf(x.url), actions: [
      act('folder', `Move ${x.title} to a folder`, async () => { const names = ['(none)', ...b.folders()]; const v = await askForm({ title: 'Move to folder', note: 'Folders: ' + names.join(', '), fields: [{ name: 'f', label: 'Folder name (leave empty for none)', value: x.folder || '', maxlength: 30 }], validate: (v2) => (v2.f && !b.folders().includes(v2.f.trim()) ? 'That folder does not exist. Create it first with the + Folder button.' : '') }); if (v) { b.editBookmark(x.url, { folder: v.f.trim() }); paint(); } }),
      act('edit', `Edit ${x.title}`, async () => { const v = await askForm({ title: 'Edit bookmark', fields: [{ name: 'title', label: 'Name', value: x.title, maxlength: 80, required: true }, { name: 'url', label: 'Web address', value: x.url, type: 'url', required: true }] }); if (!v) return; const r = b.editBookmark(x.url, { title: v.title, newUrl: v.url.trim() }); if (!r.ok) toast(r.error, 'err'); else { paint(); onChange(); } }),
      act('trash', `Delete bookmark ${x.title}`, () => { b.removeBookmark(x.url); paint(); onChange(); })] }));
    clear(body).append(chips, folderTools, rows.length ? h('ul', { class: 'list' }, rows) : h('p', { class: 'empty', text: q ? 'No bookmarks match your search.' : 'No bookmarks here yet. Use the star in the address bar to save a page.' }), io);
  }

  function paintHistory() {
    const list = b.searchHistory(q).slice(0, 300);
    const rec = ctx.store.get('settings.recordHistory', true) !== false;
    const groups = new Map(); for (const e of list) { const k = dayLabel(e.ts); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
    const range = h('select', { 'aria-label': 'Time range to clear' }, h('option', { value: '3600000', text: 'Last hour' }), h('option', { value: '86400000', text: 'Last 24 hours' }), h('option', { value: '604800000', text: 'Last 7 days' }), h('option', { value: '0', text: 'All time' }));
    clear(body).append(
      h('label', { class: 'switch-row' }, h('input', { type: 'checkbox', checked: rec || undefined, onChange: (e) => { ctx.store.set('settings.recordHistory', e.target.checked); paint(); } }), h('span', { text: 'Record browsing history on this device' })),
      h('div', { class: 'row' }, range, h('button', { class: 'btn sm danger', type: 'button', onClick: async () => { const ms = Number(range.value); if (await confirmDialog(ms ? 'Clear history for the selected time range?' : 'Clear all browsing history?', 'Clear')) { b.clearHistory(ms); paint(); toast('History cleared'); } } }, icon('trash', 14), ' Clear history')),
      list.length ? [...groups].map(([day, es]) => h('div', { class: 'day' }, h('h3', { text: day }), h('ul', { class: 'list' }, es.map((e) => entry(e, { sub: hostOf(e.url) + ' · ' + new Date(e.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), actions: [act('trash', `Remove ${e.title} from history`, () => { b.removeHistory(e.url); paint(); })] }))))) : h('p', { class: 'empty', text: q ? 'No history matches your search.' : rec ? 'No history yet. It is stored only on this device.' : 'History recording is off.' }));
  }

  function paintClosed() {
    const list = b.closedTabs().filter((c) => !q || (c.title + ' ' + c.stack[c.index]).toLowerCase().includes(q.toLowerCase()));
    clear(body).append(
      h('div', { class: 'row' }, h('button', { class: 'btn sm primary', type: 'button', disabled: !b.closedTabs().length || undefined, onClick: () => { const r = b.reopenClosed(); if (!r.ok) toast(r.error, 'err'); else paint(); } }, icon('reload', 14), ' Reopen last closed tab'), h('button', { class: 'btn sm', type: 'button', disabled: !b.closedTabs().length || undefined, onClick: () => { b.clearClosed(); paint(); } }, 'Clear list')),
      list.length ? h('ul', { class: 'list' }, list.map((c) => { const i = b.closedTabs().indexOf(c) >= 0 ? b.closedTabs().findIndex((x) => x.closedAt === c.closedAt && x.stack[0] === c.stack[0]) : 0; const url = c.stack[c.index]; return entry({ url, title: c.title || hostOf(url) }, { sub: hostOf(url) + ' · closed ' + new Date(c.closedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), actions: [act('reload', `Reopen ${c.title || hostOf(url)}`, () => { b.reopenClosed(i); onChange(); paint(); })] }); })) : h('p', { class: 'empty', text: 'Closed tabs appear here so you can bring them back (private tabs are never kept).' }));
  }

  function paintSites() {
    const sites = b.permissionSites().filter((s) => !q || s.includes(q.toLowerCase()));
    clear(body).append(
      h('p', { class: 'muted small', text: 'Choose what each website may use. Camera, microphone, location and clipboard are off for every site until you allow them. Your browser may still ask before a site uses them. Open a page and use the shield button to change permissions for that site.' }),
      sites.length ? sites.map((s) => { const perms = b.permissions(s); return h('div', { class: 'site-perm' }, h('div', { class: 'row between' }, h('b', { text: s }), h('button', { class: 'btn sm', type: 'button', onClick: () => { b.resetPermissions(s); paint(); onChange(); } }, 'Reset')),
        h('div', { class: 'perm-grid' }, PERMISSIONS.map((p) => h('label', { class: 'switch-row' }, h('input', { type: 'checkbox', checked: perms[p.id] || undefined, onChange: (e) => { b.setPermission(s, p.id, e.target.checked); onChange(); } }), h('span', { text: p.label }))))); })
        : h('p', { class: 'empty', text: 'No sites have custom permissions. All sites use the safe defaults.' }));
  }

  function paint() {
    clear(tabbar).append(...TABS.map(([id, label, ico]) => h('button', { class: 'lib-tab', type: 'button', role: 'tab', 'aria-selected': String(tab === id), onClick: () => { tab = id; q = ''; search.value = ''; folderFilter = 'all'; ctx.store.set('browser.libraryTab', id); paint(); } }, icon(ico, 16), h('span', { text: label }))));
    search.hidden = false;
    if (tab === 'history') paintHistory(); else if (tab === 'closed') paintClosed(); else if (tab === 'sites') paintSites(); else paintBookmarks();
  }
  paint();
  return { el: root, refresh: paint };
}
