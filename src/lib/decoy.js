// Decoy page: when turned on in Settings, Kuso first shows one of your own pages (custom/cloak/*.html) full window,
// and after a few seconds it goes away and the real Kuso is there underneath. Shown once per browser session.
import { h } from './dom.js';

const okUrl = (u) => typeof u === 'string' && /^\/custom\/cloak\/(?:[A-Za-z0-9._-]|%20)+\.html?$/.test(u);

export function showDecoy(store) {
  try {
    const url = store.get('decoy.url', ''); if (!okUrl(url)) return;
    if (sessionStorage.getItem('kuso:decoyShown') === '1') return; sessionStorage.setItem('kuso:decoyShown', '1');
    const secs = Math.min(60, Math.max(1, Math.round(Number(store.get('decoy.secs', 5)) || 5)));
    const frame = h('iframe', { class: 'decoy-frame', src: url, title: 'Page', sandbox: 'allow-scripts allow-forms', referrerpolicy: 'no-referrer' });
    const box = h('div', { class: 'decoy', role: 'presentation' }, frame);
    document.body.append(box); document.documentElement.classList.add('has-decoy');
    setTimeout(() => { box.remove(); document.documentElement.classList.remove('has-decoy'); }, secs * 1000);
  } catch { /* storage unavailable: skip the decoy */ }
}
