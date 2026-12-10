// #/profile/<username>: someone's picture, name and bio.
import { h } from '../lib/dom.js';
import { api } from '../lib/api.js';
import { avatarNode } from '../lib/avatar.js';
import { renderBio } from '../lib/bio.js';

export async function render(root, ctx, parts) {
  const who = (parts[0] || ctx.cloudAccount?.name || '').trim();
  const box = h('div', { class: 'account-page profile-page' });
  root.append(box);
  if (!who) { box.append(h('div', { class: 'account-card stack' }, h('h1', { text: 'Profiles' }), h('p', { class: 'muted', text: 'Log in to see your own profile, or open someone’s profile from an @mention.' }), h('a', { class: 'btn primary', href: '#/account', text: 'Go to Account' }))); return; }
  const r = await api('/api/profile/' + encodeURIComponent(who), { timeout: 8000 });
  if (!r.ok) {
    box.append(h('div', { class: 'account-card stack', role: 'alert' }, h('h1', { text: r.status === 404 ? 'No one has that name' : 'Profile unavailable' }), h('p', { class: 'muted', text: r.status === 404 ? `There is no account called “${who}”.` : r.message }), h('a', { class: 'btn', href: '#/chat', text: 'Back to chat' })));
    return;
  }
  const p = r.data; const mine = ctx.cloudAccount?.name && ctx.cloudAccount.name.toLowerCase() === p.name.toLowerCase();
  document.title = `${p.name} · Kuso`;
  box.append(h('section', { class: 'account-card profile-card', 'aria-label': 'Profile of ' + p.name },
    h('div', { class: 'row profile-head' }, avatarNode(p.name, p.avatar, 'account-avatar profile-avatar'),
      h('div', { class: 'stack', style: { gap: '.15rem' } }, h('h1', { class: 'profile-name', style: { margin: 0 }, text: p.name }),
        h('p', { class: 'muted small', style: { margin: 0 }, text: 'Joined ' + new Date(p.joined).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' }) }))),
    h('h2', { class: 'profile-about', text: 'About me' }),
    p.bio.trim() ? renderBio(p.bio, 'bio profile-bio') : h('p', { class: 'muted', text: mine ? 'You have not written a bio yet.' : 'This person has not written a bio yet.' }),
    mine ? h('a', { class: 'btn', id: 'profile-edit', href: '#/account', text: 'Edit my profile' }) : null));
}
