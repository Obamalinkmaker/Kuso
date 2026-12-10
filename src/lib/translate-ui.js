// The "Translate this page" dialog: pick a language, see exactly where the text goes, watch progress, go back to the original.
import { h, clear } from './dom.js';
import { icon } from './icons.js';
import { LANGUAGES, langName, defaultTarget, createTranslator } from './translate.js';

export function openTranslate(ctx, { getDocs, current, onDone, onRestore, pageHost = '' }) {
  const translator = ctx.translator || (ctx.translator = createTranslator({ api: ctx.api }));
  const body = h('div', { class: 'stack', 'aria-live': 'polite' });
  const dlg = h('dialog', { 'aria-label': 'Translate this page', 'data-ui': 'translate' }, h('div', { class: 'stack' }, h('h2', null, icon('translate', 20), ' Translate this page'), body));
  let ctrl = null;
  dlg.addEventListener('close', () => { ctrl?.abort(); dlg.remove(); });
  const closeBtn = (label = 'Close') => h('button', { class: 'btn', type: 'button', onClick: () => dlg.close(), text: label });
  const row = (...k) => h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, ...k);
  const target = { v: ctx.store.get('translate.target', null) || defaultTarget() };
  const select = h('select', { name: 'target', 'aria-label': 'Translate into', onChange: (e) => { target.v = e.target.value; ctx.store.set('translate.target', target.v); } },
    LANGUAGES.map((l) => h('option', { value: l.code, text: l.name, selected: l.code === target.v ? '' : undefined })));
  select.value = target.v;

  function unsupported() {
    clear(body).append(
      h('p', { text: pageHost ? `${pageHost} can't be translated from here.` : 'This page can\'t be translated from here.' }),
      h('p', { class: 'muted small', text: 'Browsers do not let one website read the text of another website that is shown inside a frame, so Kuso cannot see this page to translate it. Pages opened through the Scramjet proxy can be translated.' }),
      row(closeBtn()));
  }

  async function start(consented) {
    const docs = getDocs();
    if (!docs.length) return unsupported();
    ctrl = new AbortController();
    const bar = h('progress', { max: '100', value: '0', 'aria-label': 'Translation progress', style: { width: '100%' } });
    const label = h('p', { class: 'muted small', role: 'status', text: 'Starting…' });
    clear(body).append(h('p', { text: `Translating into ${langName(target.v)}…` }), bar, label, row(h('button', { class: 'btn', type: 'button', onClick: () => { ctrl.abort(); dlg.close(); } }, 'Cancel')));
    try {
      const handle = await translator.translate(docs, target.v, {
        consented, signal: ctrl.signal,
        onProgress: ({ done, total, engine }) => { bar.value = total ? Math.round((done / total) * 100) : 0; label.textContent = `${done} of ${total} pieces · ${engine === 'device' ? 'on this device' : 'translation service'}`; },
      });
      if (ctrl.signal.aborted) { handle.restore(); return; }
      onDone(handle);
      clear(body).append(
        h('p', null, icon('check', 16), ` Translated ${handle.count} pieces of text into ${langName(handle.language)} ${handle.engine === 'device' ? 'on this device' : 'with ' + (handle.provider || 'the translation service')}.`),
        handle.truncated ? h('p', { class: 'muted small', text: 'This page is long, so only the first part of its text was translated.' }) : null,
        handle.failed || handle.quota ? h('p', { class: 'muted small', role: 'alert', text: handle.quota ? 'The free translation service reached its limit, so some text is still in the original language.' : `${handle.failed} piece${handle.failed === 1 ? '' : 's'} could not be translated and stay in the original language.` }) : null,
        h('p', { class: 'muted small', text: 'Machine translation can be wrong. Use "Show original" to go back.' }),
        row(h('button', { class: 'btn', type: 'button', onClick: () => { onRestore(); dlg.close(); } }, 'Show original'), closeBtn('Done')));
    } catch (e) {
      if (ctrl.signal.aborted) return;
      if (e.code === 'consent_required') return consent();
      clear(body).append(h('p', { role: 'alert', style: { color: 'var(--danger)' }, text: e.message }),
        e.code === 'unavailable' ? h('p', { class: 'muted small', text: 'Your browser has no built-in translator for this language pair and the server has translation turned off.' }) : null,
        row(h('button', { class: 'btn', type: 'button', onClick: () => choose() }, 'Back'), closeBtn()));
    }
  }

  async function consent() {
    const st = await translator.status();
    if (!st.server.available) {
      clear(body).append(h('p', { text: 'This page cannot be translated on your device, and this server has no translation service turned on.' }),
        h('p', { class: 'muted small', text: 'Your browser has no built-in translator for this language pair (Chrome offers one on recent desktop versions). Nothing was sent anywhere.' }), row(h('button', { class: 'btn', type: 'button', onClick: () => choose() }, 'Back'), closeBtn()));
      return;
    }
    const remember = h('input', { type: 'checkbox', id: 'tr-remember' });
    clear(body).append(
      h('p', null, h('strong', { text: 'Your browser can\'t translate this page on its own. ' }), `To continue, the visible text of this page will be sent to ${st.server.name}, a third-party service run outside Kuso.`),
      h('ul', { class: 'muted small' }, h('li', { text: 'Only text from the page is sent: no cookies, no account name, no address of the page.' }), h('li', { text: 'The service may keep or log what it receives. Do not translate pages with private information.' })),
      h('label', { class: 'row small', style: { gap: '.5rem' } }, remember, 'Remember my choice on this device'),
      row(h('button', { class: 'btn', type: 'button', onClick: () => choose() }, 'Cancel'), h('button', { class: 'btn primary', type: 'button', 'data-act': 'allow', onClick: () => { if (remember.checked) ctx.store.set('translate.consent', st.server.name); start(true); } }, 'Allow and translate')));
  }

  async function choose() {
    const st = await translator.status();
    const remembered = st.server.available && ctx.store.get('translate.consent', '') === st.server.name;
    clear(body).append(
      h('label', { class: 'field' }, 'Translate into', select),
      h('p', { class: 'muted small', text: st.onDevice ? 'Kuso first tries your browser\'s own translator, which works on this device and sends nothing anywhere.' : st.server.available ? `Your browser has no built-in translator, so page text would be sent to ${st.server.name} (you will be asked first).` : 'Your browser has no built-in translator and this server has translation turned off, so pages can\'t be translated here.' }),
      current ? h('p', { class: 'muted small', text: `This page is currently shown in ${langName(current.language)}.` }) : null,
      row(current ? h('button', { class: 'btn', type: 'button', onClick: () => { onRestore(); dlg.close(); } }, 'Show original') : null, closeBtn('Cancel'),
        h('button', { class: 'btn primary', type: 'button', 'data-act': 'go', onClick: () => { if (current) onRestore(); start(remembered); } }, 'Translate')));
  }

  document.body.append(dlg); dlg.showModal();
  if (!getDocs().length) unsupported(); else choose();
}
