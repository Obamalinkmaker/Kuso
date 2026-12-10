// Kuso Cloud bookmarks: bookmarks that follow your account. Everything goes through /api/cloud/bookmarks; the server only shows a signed-in user their own.
import { h, clear, toast, askForm } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { api } from '../lib/api.js';

function signInPrompt(root, what) {
  root.append(h('div', { class: 'card stack', 'data-ui': 'cloud-signin' }, h('h2', { text: 'Sign in to use Kuso Cloud' }),
    h('p', { class: 'muted', text: `${what} are stored in your Kuso account, so you need to be signed in. Guest mode keeps everything on this device only.` }),
    h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/account' }, icon('user', 16), ' Sign in or create an account'))));
}

export async function renderBookmarks(root, ctx) {
  await ctx.cloudAccount.ready;
  const hl = await ctx.health();
  if (!hl.features?.cloud) { root.append(h('div', { class: 'card' }, h('p', { class: 'muted', text: 'Cloud bookmarks need the Kuso server.' }))); return; }
  if (!ctx.cloudAccount.name) return signInPrompt(root, 'Cloud bookmarks');
  const listEl = h('div', { 'aria-live': 'polite' }); let items = [];
  async function load() {
    const r = await api('/api/cloud/bookmarks'); if (!r.ok) { clear(listEl).append(h('p', { role: 'alert', style: { color: 'var(--danger)' }, text: r.message })); return; }
    items = r.data.bookmarks; paint();
  }
  function paint() {
    clear(listEl);
    if (!items.length) { listEl.append(h('p', { class: 'muted', text: 'No cloud bookmarks yet. Add one below, or copy your browser bookmarks up with "Upload this device\'s bookmarks".' })); return; }
    listEl.append(h('ul', { class: 'list', 'data-ui': 'cloud-bookmarks' }, items.map((b) => h('li', { 'data-bookmark': b.url },
      icon('star', 16), h('a', { class: 'grow', href: b.url, onClick: (e) => { e.preventDefault(); ctx.openUrl(b.url, { newTab: true }); }, title: b.url, text: b.title }),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Remove ${b.title}`, onClick: async () => { const r = await api(`/api/cloud/bookmarks/${b.id}`, { method: 'DELETE' }); if (!r.ok) return toast(r.message, 'err'); load(); } }, icon('trash', 16))))));
  }
  const add = async () => {
    const v = await askForm({ title: 'Add a cloud bookmark', fields: [{ name: 'title', label: 'Title (optional)', maxlength: 120 }, { name: 'url', label: 'Web address', placeholder: 'https://example.com', maxlength: 2000, required: true }], submitLabel: 'Add' }); if (!v) return;
    let url = v.url.trim(); if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
    const r = await api('/api/cloud/bookmarks', { method: 'POST', body: { title: v.title, url } }); if (!r.ok) return toast(r.message, 'err'); toast('Saved'); load();
  };
  const upload = async () => {
    const local = ctx.browser.bookmarks(); if (!local.length) return toast('This device has no bookmarks yet.');
    const r = await api('/api/cloud/bookmarks/import', { method: 'POST', body: { items: local.slice(0, 500).map((b) => ({ title: b.title, url: b.url, folder: b.folder || '' })) } });
    if (!r.ok) return toast(r.message, 'err'); toast(r.data.added ? `Uploaded ${r.data.added} new bookmark${r.data.added === 1 ? '' : 's'}` : 'Everything was already in the cloud'); items = r.data.bookmarks; paint();
  };
  const download = () => {
    const r = ctx.browser.importBookmarks({ bookmarks: items.map((b) => ({ url: b.url, title: b.title, folder: '' })) });
    toast(r.ok ? (r.added ? `Added ${r.added} bookmark${r.added === 1 ? '' : 's'} to this device` : 'This device already has them all') : r.error, r.ok ? '' : 'err');
  };
  root.append(h('p', { class: 'muted', text: 'Bookmarks saved here belong to your account and can be copied to any device. Merging never overwrites bookmarks that are already there.' }),
    h('div', { class: 'row', style: { flexWrap: 'wrap' } }, h('button', { class: 'btn primary', type: 'button', 'data-act': 'add-bookmark', onClick: add }, icon('plus', 14), ' Add bookmark'),
      h('button', { class: 'btn', type: 'button', 'data-act': 'upload-bookmarks', onClick: upload }, icon('upload', 14), ' Upload this device\'s bookmarks'),
      h('button', { class: 'btn', type: 'button', 'data-act': 'download-bookmarks', onClick: download }, icon('download', 14), ' Add cloud bookmarks to this device')), listEl);
  await load();
}
