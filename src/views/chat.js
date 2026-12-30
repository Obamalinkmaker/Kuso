import { h, clear } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { api } from '../lib/api.js';

function notice(kind, title, body) {
  return h('div', { class: 'notice ' + kind, role: 'status' },
    h('b', { text: title }), h('p', { class: 'small', style: { margin: '.3rem 0 0' }, text: body }));
}

async function chatBody(root, ctx) {
  const probe = await api('/api/chat?room=lobby', { timeout: 6000 });
  if (!probe.ok) {
    const n = notice('warn', 'Chat is unavailable', probe.message + ' Check that the Kuso server is running (npm start) and that you opened it at its own address, then try again.');
    n.append(h('button', { class: 'btn', type: 'button', id: 'chat-retry', style: { marginTop: '.5rem' }, onClick: () => { clear(root); chatBody(root, ctx); } }, 'Try again'));
    root.append(n);
    return;
  }
  let lastId = 0; let sending = false;
  const seen = new Set();
  const name = h('input', { type: 'text', maxlength: 24, placeholder: 'Your name', 'aria-label': 'Your display name', value: ctx.cloudAccount?.name || ctx.store.get('chat.name', '') });
  const log = h('div', { class: 'chat-log', role: 'log', 'aria-label': 'Chat messages', 'aria-live': 'polite' });
  const input = h('input', { type: 'text', maxlength: 500, placeholder: 'Write a message or paste a direct GIF link…', 'aria-label': 'Message', autocomplete: 'off' });
  const err = h('p', { class: 'small', role: 'alert', style: { color: 'var(--danger)', minHeight: '1.2em', margin: 0 } });
  const send = h('button', { class: 'btn primary', type: 'submit' }, icon('send', 18), 'Send');
  const empty = h('p', { class: 'empty', text: 'No messages yet. Be the first to say hello.' });
  log.append(empty);
  function add(list) {
    const stick = log.scrollTop + log.clientHeight >= log.scrollHeight - 40;
    for (const m of list) {
      if (seen.has(m.id)) continue; seen.add(m.id); lastId = Math.max(lastId, m.id); empty.remove();
      const body = h('div', { class: 'msg' + (m.name === name.value.trim() ? ' me' : '') }, h('span', { class: 'who', text: `${m.name} · ${new Date(m.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` }));
      const gifUrl = /^https:\/\/[^\s]{1,1800}\.(?:gif)(?:\?[^\s]*)?$/i.exec(m.text.trim());
      if (gifUrl) body.append(h('a', { href: gifUrl[0], target: '_blank', rel: 'noopener noreferrer', text: 'Open shared GIF' }), h('img', { src: gifUrl[0], alt: 'Shared GIF', loading: 'lazy', referrerpolicy: 'no-referrer', style: { display: 'block', maxWidth: 'min(100%, 320px)', maxHeight: '220px', objectFit: 'contain', borderRadius: '10px', marginTop: '.4rem' } }));
      else body.append(m.text);
      log.append(body);
    }
    if (stick) log.scrollTop = log.scrollHeight;
  }
  async function poll() {
    if (document.hidden) return;
    const r = await api(`/api/chat?room=lobby&after=${lastId}`, { timeout: 8000 });
    if (r.ok) { err.textContent = ''; add(r.data.messages); } else err.textContent = r.message;
  }
  add(probe.data.messages);
  async function submit() {
    const text = input.value.trim(); const who = name.value.trim();
    if (sending) return;
    if (!who) { err.textContent = 'Enter a name first.'; name.focus(); return; }
    if (!text) return;
    sending = true; send.disabled = true; err.textContent = ''; ctx.store.set('chat.name', who);
    const r = await api('/api/chat', { method: 'POST', body: { room: 'lobby', name: who, text } });
    sending = false; send.disabled = false;
    if (r.ok) { input.value = ''; await poll(); } else err.textContent = r.message;
    input.focus();
  }
  const timer = setInterval(poll, 4000);
  root.append(h('section', { class: 'card stack' }, h('h2', { text: 'Lobby' }),
    h('p', { class: 'muted small', text: 'Messages are visible to everyone in this room. Be kind and do not share personal information.' }),
    log, h('form', { class: 'stack', onSubmit: (e) => { e.preventDefault(); submit(); } },
      h('label', { class: 'field' }, 'Name', name), h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, input, send), err)));
  return () => clearInterval(timer);
}

export async function render(root, ctx) {
  root.append(h('div', null, h('h1', { text: 'Community Chat' }), h('p', { class: 'muted', text: 'Talk with other people using this Kuso server.' })));
  const host = h('div'); root.append(host);
  host.append(h('p', { class: 'empty' }, h('span', { class: 'spinner', role: 'status', 'aria-label': 'Loading chat' })));
  const body = h('div');
  const cleanup = await chatBody(body, ctx);
  clear(host).append(body);
  return cleanup;
}
