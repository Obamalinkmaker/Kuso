// The address/search bar. Suggestions come only from the user's own bookmarks and history (no network provider).
import { h, clear } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { classifyInput } from '../shared/url.js';

export function createOmnibar(ctx, { template, onSubmit, value = '', placeholder = 'Search or enter a web address', label = 'Search or enter a web address', autofocus = false }) {
  const input = h('input', { type: 'text', inputmode: 'url', enterkeyhint: 'go', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', placeholder, 'aria-label': label, 'aria-autocomplete': 'list', 'aria-expanded': 'false', role: 'combobox', value, maxlength: 2048 });
  const list = h('div', { class: 'suggest', role: 'listbox', hidden: true });
  const form = h('form', { role: 'search', autocomplete: 'off' }, icon('search'), input, h('button', { class: 'btn primary sm', type: 'submit' }, 'Go'));
  const wrap = h('div', { class: 'omnibar' }, form, list);
  let items = []; let sel = -1;

  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); sel = -1; };
  const paintSel = () => [...list.children].forEach((c, i) => c.setAttribute('aria-selected', String(i === sel)));
  function open() {
    const q = input.value.trim();
    items = ctx.browser.suggest(q);
    clear(list);
    if (!items.length) return close();
    items.forEach((s) => list.append(h('button', { type: 'button', role: 'option', 'aria-selected': 'false', onMousedown: (e) => e.preventDefault(), onClick: () => { input.value = s.url; close(); onSubmit(s.url); } },
      icon(s.kind === 'bookmark' ? 'star' : 'clock', 16), h('span', { class: 'grow' }, h('b', { text: s.title }), ' ', h('span', { class: 'muted small', text: s.url })))));
    list.hidden = false; input.setAttribute('aria-expanded', 'true'); sel = -1;
  }
  input.addEventListener('input', open);
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', (e) => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % items.length; paintSel(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % items.length; paintSel(); }
    else if (e.key === 'Escape') { close(); }
    else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); const s = items[sel]; input.value = s.url; close(); onSubmit(s.url); }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    close();
    const r = classifyInput(input.value, (template || ctx.searchTemplate)());
    if (r.type === 'empty') { input.focus(); return; }
    onSubmit(input.value);
  });
  if (autofocus) queueMicrotask(() => input.focus({ preventScroll: true }));
  return { el: wrap, input, setValue(v) { input.value = v; } };
}
