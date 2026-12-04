// Tiny DOM helpers. All text goes through textContent / text nodes, never innerHTML, so user data cannot inject markup.

// Element.append() would print the text "null"/"false" for empty slots such as `cond ? node : null`; skip them (and flatten arrays).
if (typeof Element !== 'undefined' && !Element.prototype.append.__kuso) {
  const nativeAppend = Element.prototype.append;
  const patched = function append(...nodes) { return nativeAppend.apply(this, nodes.flat(Infinity).filter((n) => n !== null && n !== undefined && n !== false)); };
  patched.__kuso = true;
  Element.prototype.append = patched;
}

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

export function toast(message, kind = '') {
  const box = document.getElementById('toasts');
  if (!box) return;
  const t = h('div', { class: 'toast ' + kind, role: kind === 'err' ? 'alert' : undefined, text: message });
  box.append(t);
  setTimeout(() => t.remove(), kind === 'err' ? 6000 : 3200);
}

/**
 * Modal form. fields: [{ name, label, value, type, placeholder, required }].
 * validate(values) may return an error string. Resolves with values, or null if cancelled.
 */
export function askForm({ title, fields, submitLabel = 'Save', validate, note }) {
  return new Promise((resolve) => {
    const err = h('p', { class: 'small', style: { color: 'var(--danger)', minHeight: '1.2em' }, role: 'alert' });
    const inputs = fields.map((f) => h('input', { type: f.type || 'text', name: f.name, value: f.value ?? '', placeholder: f.placeholder, autocomplete: 'off', maxlength: f.maxlength || 300, required: f.required }));
    const form = h('form', { method: 'dialog', class: 'stack' },
      h('h2', { text: title }),
      note ? h('p', { class: 'muted small', text: note }) : null,
      ...fields.map((f, i) => h('label', { class: 'field' }, f.label, inputs[i])),
      err,
      h('div', { class: 'row', style: { justifyContent: 'flex-end' } },
        h('button', { class: 'btn', type: 'button', onClick: () => dlg.close('cancel'), text: 'Cancel' }),
        h('button', { class: 'btn primary', type: 'submit', text: submitLabel })));
    const dlg = h('dialog', { 'aria-label': title }, form);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const values = Object.fromEntries(fields.map((f, i) => [f.name, inputs[i].value]));
      const problem = validate ? validate(values) : '';
      if (problem) { err.textContent = problem; return; }
      dlg.close('ok');
      dlg._values = values;
    });
    dlg.addEventListener('close', () => { const v = dlg.returnValue === 'ok' ? dlg._values : null; dlg.remove(); resolve(v || null); });
    document.body.append(dlg);
    dlg.showModal();
    inputs[0]?.focus();
  });
}

export function confirmDialog(message, confirmLabel = 'Confirm') {
  return new Promise((resolve) => {
    const dlg = h('dialog', { 'aria-label': 'Confirm' },
      h('form', { method: 'dialog', class: 'stack' },
        h('p', { text: message }),
        h('div', { class: 'row', style: { justifyContent: 'flex-end' } },
          h('button', { class: 'btn', value: 'cancel', text: 'Cancel' }),
          h('button', { class: 'btn danger', value: 'ok', text: confirmLabel }))));
    dlg.addEventListener('close', () => { const ok = dlg.returnValue === 'ok'; dlg.remove(); resolve(ok); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export function download(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
