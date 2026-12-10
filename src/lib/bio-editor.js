// The bio editor: a text box with a formatting toolbar, an emoji picker, a live preview, a 500-character counter and automatic saving.
import { h } from './dom.js';
import { renderBio, clampBio, bioLength, BIO_MAX, BIO_COLORS } from './bio.js';
import { CUSTOM_EMOJIS, STANDARD_EMOJIS, EMOJI_GROUPS } from './emoji.js';

/** Returns { node, flush, destroy }. `load()` gives the saved bio, `save(text)` returns { ok, error? }. */
export function createBioEditor({ load, save, saveDelay = 800 }) {
  const area = h('textarea', { id: 'bio-text', class: 'bio-text', rows: 6, spellcheck: 'true', 'aria-label': 'Your bio', placeholder: 'Tell people about yourself. **bold**, *italic*, __underline__, ~~strike~~, links, @friends and :kuso_heart: emojis all work.' });
  const count = h('span', { class: 'bio-count small muted', id: 'bio-count', 'aria-live': 'off' });
  const status = h('span', { class: 'bio-status small muted', id: 'bio-status', role: 'status', 'aria-live': 'polite', text: 'Loading…' });
  const preview = h('div', { class: 'bio-preview', id: 'bio-preview', 'aria-label': 'Preview of your bio' });
  let saved = ''; let timer = null; let inflight = null; let dirty = false; let loaded = false; let dead = false;

  const paintPreview = () => { preview.replaceChildren(area.value.trim() ? renderBio(area.value) : h('p', { class: 'muted small', text: 'Your bio will look like this.' })); };
  const paintCount = () => { const n = bioLength(area.value); count.textContent = `${n} / ${BIO_MAX}`; count.classList.toggle('bio-over', n >= BIO_MAX - 20); };

  async function flush() {
    clearTimeout(timer); timer = null;
    if (!loaded || !dirty) return { ok: true };
    if (inflight) { await inflight; if (!dirty) return { ok: true }; }
    const text = clampBio(area.value); status.textContent = 'Saving…';
    inflight = save(text).then((r) => {
      if (dead) return r;
      if (r.ok) { saved = text; dirty = clampBio(area.value) !== saved; status.textContent = dirty ? 'Saving…' : 'Saved'; status.classList.remove('is-error'); if (dirty) schedule(); }
      else { status.textContent = (r.error || 'Could not save') + ' We will try again.'; status.classList.add('is-error'); timer = setTimeout(flush, 4000); }
      return r;
    }).finally(() => { inflight = null; });
    return inflight;
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(flush, saveDelay); }
  function changed() {
    const v = clampBio(area.value);
    if (v !== area.value) { const p = area.selectionStart; area.value = v; area.setSelectionRange(Math.min(p, v.length), Math.min(p, v.length)); }
    dirty = v !== saved; paintCount(); paintPreview();
    if (dirty) { status.textContent = 'Not saved yet…'; status.classList.remove('is-error'); schedule(); }
  }
  area.addEventListener('input', changed);
  area.addEventListener('blur', () => { flush(); });

  // ---- inserting text -------------------------------------------------------------------------
  function wrapSel(before, after = before, filler = '') {
    area.focus(); const a = area.selectionStart, b = area.selectionEnd; const sel = area.value.slice(a, b) || filler;
    area.setRangeText(before + sel + after, a, b, 'end');
    if (a === b) { const at = a + before.length; area.setSelectionRange(at, at + sel.length); }
    changed();
  }
  function insert(text) { area.focus(); const a = area.selectionStart, b = area.selectionEnd; area.setRangeText(text, a, b, 'end'); changed(); }
  const tool = (label, title, onClick, extra = {}) => h('button', { class: 'btn sm bio-tool', type: 'button', title, 'aria-label': title, onClick, ...extra }, label);
  const color = h('select', { class: 'bio-color-pick', id: 'bio-color', 'aria-label': 'Text colour', onChange: (e) => { const v = e.target.value; e.target.value = ''; if (v) wrapSel(`[color=${v}]`, '[/color]', 'text'); } },
    h('option', { value: '', text: 'Colour' }), ...Object.keys(BIO_COLORS).map((n) => h('option', { value: n, text: n[0].toUpperCase() + n.slice(1) })));

  // ---- emoji picker ---------------------------------------------------------------------------
  const picker = h('div', { class: 'bio-picker', id: 'bio-picker', hidden: true, role: 'group', 'aria-label': 'Emoji picker' });
  const grid = h('div', { class: 'bio-emoji-grid' });
  let tab = 'faces';
  const tabs = [...EMOJI_GROUPS.map((g) => ({ id: g.id, label: g.label })), { id: 'kuso', label: 'Kuso' }];
  const tabBar = h('div', { class: 'bio-picker-tabs', role: 'tablist' });
  function paintPicker() {
    tabBar.replaceChildren(...tabs.map((t) => h('button', { class: 'btn sm' + (t.id === tab ? ' primary' : ''), type: 'button', role: 'tab', 'aria-selected': String(t.id === tab), 'data-tab': t.id, text: t.label, onClick: () => { tab = t.id; paintPicker(); } })));
    if (tab === 'kuso') grid.replaceChildren(...Object.entries(CUSTOM_EMOJIS).map(([n, src]) => h('button', { class: 'bio-emoji-btn', type: 'button', title: `:${n}:`, 'aria-label': n.replace(/_/g, ' '), 'data-emoji': n, onClick: () => insert(`:${n}:`) }, h('img', { class: 'bio-emoji', src, alt: '' }))));
    else grid.replaceChildren(...EMOJI_GROUPS.find((g) => g.id === tab).items.map((n) => h('button', { class: 'bio-emoji-btn', type: 'button', title: `:${n}:`, 'aria-label': n.replace(/_/g, ' '), 'data-emoji': n, text: STANDARD_EMOJIS[n], onClick: () => insert(STANDARD_EMOJIS[n]) })));
  }
  picker.append(tabBar, grid, h('p', { class: 'muted small', text: 'You can also type :name: (for example :fire: or :kuso_heart:).' }));
  paintPicker();
  const emojiBtn = tool('😊', 'Emoji', () => { picker.hidden = !picker.hidden; emojiBtn.setAttribute('aria-expanded', String(!picker.hidden)); }, { id: 'bio-emoji-toggle', 'aria-expanded': 'false' });

  const toolbar = h('div', { class: 'bio-toolbar', role: 'toolbar', 'aria-label': 'Formatting' },
    tool(h('b', { text: 'B' }), 'Bold', () => wrapSel('**', '**', 'bold'), { id: 'bio-bold' }),
    tool(h('i', { text: 'I' }), 'Italic', () => wrapSel('*', '*', 'italic'), { id: 'bio-italic' }),
    tool(h('u', { text: 'U' }), 'Underline', () => wrapSel('__', '__', 'underline'), { id: 'bio-underline' }),
    tool(h('s', { text: 'S' }), 'Strikethrough', () => wrapSel('~~', '~~', 'strike'), { id: 'bio-strike' }),
    color, emojiBtn,
    tool('🔗', 'Insert a link', () => insert('https://'), { id: 'bio-link' }),
    tool('@', 'Mention someone', () => insert('@'), { id: 'bio-mention' }));

  const node = h('div', { class: 'bio-editor stack' }, toolbar, picker, area,
    h('div', { class: 'row between' }, status, count),
    h('div', { class: 'bio-preview-wrap' }, h('h3', { class: 'bio-preview-title', text: 'Preview' }), preview));

  paintCount(); paintPreview();
  Promise.resolve(load()).then((t) => { if (dead) return; saved = clampBio(t || ''); if (!dirty) area.value = saved; loaded = true; status.textContent = 'Saved automatically'; paintCount(); paintPreview(); changed(); if (!dirty) status.textContent = 'Saved automatically'; })
    .catch(() => { status.textContent = 'Could not load your bio. Reload the page to try again; nothing will be overwritten.'; status.classList.add('is-error'); area.disabled = true; });
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', onHide); window.addEventListener('pagehide', flush);
  return { node, flush, destroy() { dead = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flush); } };
}
