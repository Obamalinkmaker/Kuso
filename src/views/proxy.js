// Proxy page: the Scramjet web proxy, a privacy status for this device, and clearing of local session data.
import { h, clear, toast, confirmDialog } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { proxyChoice } from '../lib/scramjet.js';
import { privacyStatus, clearSessionData } from '../lib/privacy.js';

export function render(root, ctx) {
  const privacyCard = h('section', { class: 'card stack', 'aria-label': 'Privacy status' });
  const clearCard = h('section', { class: 'card stack', 'aria-label': 'Clear session data' });
  const sjHost = h('div', { class: 'stack' });

  function paintPrivacy() {
    const p = privacyStatus({ store: ctx.store, browser: ctx.browser });
    const label = { strong: 'Strong', standard: 'Standard', reduced: 'Reduced' }[p.level];
    clear(privacyCard).append(h('div', { class: 'row between' }, h('h2', { style: { margin: 0 }, text: 'Privacy status' }), h('span', { class: 'pill privacy ' + p.level }, icon('shield', 14), ' ', label)),
      h('ul', { class: 'list checklist' }, p.items.map((i) => h('li', { title: i.detail }, h('span', { class: 'cki ' + (i.ok ? 'ok' : 'info'), 'aria-hidden': 'true' }, icon(i.ok ? 'check' : 'dots', 14)), h('span', { class: 'grow', text: i.label })))),
      h('p', { class: 'muted small', text: p.note }),
      h('label', { class: 'switch-row' }, h('input', { type: 'checkbox', checked: ctx.store.get('settings.recordHistory', true) === false || undefined, onChange: (e) => { ctx.store.set('settings.recordHistory', !e.target.checked); paintPrivacy(); } }), h('span', { text: 'Do not record browsing history' })));
  }

  function paintClear() {
    const opts = [['history', 'Browsing history'], ['closed', 'Recently closed tabs'], ['tabs', 'Open tabs (keeps nothing, including pinned)'], ['permissions', 'Site permissions']];
    const boxes = opts.map(([id, label]) => h('label', { class: 'switch-row' }, h('input', { type: 'checkbox', value: id, checked: id !== 'tabs' || undefined }), h('span', { text: label })));
    clear(clearCard).append(h('h2', { text: 'Clear session data' }), h('p', { class: 'muted small', text: 'Removes the chosen data from this device. Cookies and storage that other websites keep are managed by your browser, not by Kuso.' }), h('div', { class: 'settings-grid' }, boxes),
      h('div', { class: 'row' }, h('button', { class: 'btn danger', type: 'button', onClick: async () => {
        const kinds = boxes.map((l) => l.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
        if (!kinds.length) return toast('Choose what to clear first.');
        if (!(await confirmDialog('Clear the selected data from this device?', 'Clear'))) return;
        const done = clearSessionData(ctx.store, ctx.browser, null, kinds); toast('Cleared ' + done.join(', ')); paintAll();
      } }, icon('trash', 16), ' Clear selected data')));
  }

  function paintAll() { paintPrivacy(); paintClear(); }
  const sjCard = h('section', { class: 'card stack', 'aria-label': 'Scramjet web proxy' });
  ctx.health().then((hl) => {
    if (!hl.features?.scramjet) return;
    sjCard.append(h('h2', { text: 'Scramjet web proxy' }), h('p', { class: 'muted small', text: 'Browse full websites through this Kuso server using Scramjet.' }),
      h('p', { class: 'muted small', text: 'Pages loaded this way run on this site’s address, so only use it on a Kuso server you trust and avoid signing in to other sites through it.' }),
      h('a', { class: 'btn primary', href: '/scramjet/', text: 'Open web proxy' }));
    if (hl.features.uv || hl.features.epoxy) { // extra engines from Interstellar's browser, shown only when the server has them installed
      const c = proxyChoice(); const sel = (key, label, opts, cur, note) => h('label', { class: 'field' }, h('span', { text: label }), h('select', { 'data-pref': key, onChange: (e) => { ctx.store.set(key, e.target.value); toast('Saved. New pages use this.'); } }, opts.map(([v, t]) => h('option', { value: v, selected: v === cur || undefined, text: t }))), h('small', { class: 'muted', text: note }));
      sjCard.append(h('h3', { text: 'Engine and connection' }),
        hl.features.uv ? sel('proxy.engine', 'Proxy engine', [['scramjet', 'Scramjet (default)'], ['uv', 'Ultraviolet']], c.engine, 'Try Ultraviolet if a site will not load with Scramjet.') : null,
        hl.features.epoxy ? sel('proxy.transport', 'Connection', [['libcurl', 'libcurl (default)'], ['epoxy', 'Epoxy (end-to-end encrypted)']], c.transport, 'Applies to Ultraviolet and the classic Scramjet engine.') : null);
    }
    sjHost.prepend(sjCard);
  }).catch(() => {});
  paintAll();
  root.append(h('h1', { text: 'Proxy' }), h('p', { class: 'muted', text: 'The Scramjet web proxy and the privacy of this device. Kuso respects each website’s access rules: pages that refuse to be framed or fetched stay refused.' }),
    h('div', { class: 'proxy-grid' }, sjHost, h('div', { class: 'stack' }, privacyCard, clearCard)));
}
