import { h, clear, toast, confirmDialog } from '../lib/dom.js';
import { prepareAvatar, avatarNode, AVATAR_ACCEPT } from '../lib/avatar.js';
import { createBioEditor } from '../lib/bio-editor.js';
import { api } from '../lib/api.js';
import { NAME_MAX, NAME_MIN, PASS_MIN, PASS_MAX, validateUsername } from '../lib/accounts.js';

export async function render(root, ctx) {
  const health = await ctx.health();
  const server = Boolean(health.features?.accounts);
  const acc = server ? ctx.cloudAccount : ctx.accounts;
  if (server) await ctx.cloudAccount.init().catch(() => false);
  const who = () => (server ? acc.name : acc.current);
  const box = h('div', { class: 'account-page' });
  root.append(box);
  let mode = 'login';

  const field = (label, attrs, help = '') => {
    const input = h('input', { required: '', ...attrs });
    const wrap = h('label', { class: 'field account-field' },
      h('span', { class: 'account-field-label', text: label }),
      input,
      help ? h('span', { class: 'account-field-help', text: help }) : null);
    return { wrap, input };
  };

  const passwordField = (label, attrs) => {
    const input = h('input', { required: '', type: 'password', ...attrs });
    const reveal = h('button', { class: 'account-reveal', type: 'button', 'aria-label': `Show ${label.toLowerCase()}`, 'aria-pressed': 'false', text: 'Show' });
    reveal.addEventListener('click', () => {
      const visible = input.type === 'password';
      input.type = visible ? 'text' : 'password';
      reveal.textContent = visible ? 'Hide' : 'Show';
      reveal.setAttribute('aria-label', `${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`);
      reveal.setAttribute('aria-pressed', String(visible));
    });
    const wrap = h('label', { class: 'field account-field' },
      h('span', { class: 'account-field-label', text: label }),
      h('span', { class: 'account-password-wrap' }, input, reveal));
    return { wrap, input };
  };

  const call = async (body) => { try { const r = await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const d = await r.json().catch(() => ({})); return r.ok && d.ok ? d : { ok: false, error: d.message || 'Something went wrong. Please try again.' }; } catch { return { ok: false, error: 'Could not reach the server.' }; } };

  function securityCard() {
    const card = h('section', { class: 'account-card stack', 'aria-label': 'Security' });
    // --- change password
    const msg = h('p', { role: 'alert', 'aria-live': 'polite', class: 'account-message' });
    const cur = passwordField('Current password', { name: 'current', autocomplete: 'current-password', maxlength: PASS_MAX });
    const nxt = passwordField('New password', { name: 'next', autocomplete: 'new-password', minlength: PASS_MIN, maxlength: PASS_MAX });
    const again = passwordField('Confirm new password', { name: 'again', autocomplete: 'new-password', minlength: PASS_MIN, maxlength: PASS_MAX });
    const btn = h('button', { class: 'btn primary account-submit', type: 'submit' }, 'Change password');
    const pf = h('form', { class: 'account-form', novalidate: '' }, cur.wrap, nxt.wrap, again.wrap, msg, btn);
    pf.addEventListener('submit', async (e) => {
      e.preventDefault(); msg.textContent = ''; msg.classList.remove('is-error');
      if (nxt.input.value !== again.input.value) { msg.textContent = 'The new passwords do not match.'; msg.classList.add('is-error'); return; }
      btn.disabled = true; const r = await call({ action: 'password', current: cur.input.value, next: nxt.input.value }); btn.disabled = false;
      if (!r.ok) { msg.textContent = r.error; msg.classList.add('is-error'); return; }
      cur.input.value = nxt.input.value = again.input.value = '';
      toast(r.signedOutOthers ? `Password changed. ${r.signedOutOthers} other device${r.signedOutOthers === 1 ? ' was' : 's were'} signed out.` : 'Password changed.'); loadDevices();
    });
    // --- devices
    const list = h('ul', { class: 'list', 'aria-label': 'Devices signed in to your account' });
    const fmt = (t) => (t ? new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'earlier');
    async function loadDevices() {
      const r = await call({ action: 'sessions' }); clear(list);
      if (!r.ok) { list.append(h('li', { class: 'muted', text: r.error })); return; }
      for (const s of r.sessions) list.append(h('li', { class: 'row' },
        h('span', { class: 'grow' }, h('b', { text: s.device }), s.current ? h('span', { class: 'pill', text: ' This device' }) : null, h('br'), h('span', { class: 'muted small', text: `Signed in ${fmt(s.createdAt)}` })),
        s.current ? null : h('button', { class: 'btn sm', type: 'button', onClick: async () => { const x = await call({ action: 'revoke', id: s.id }); toast(x.ok ? 'Device signed out' : x.error, x.ok ? '' : 'err'); loadDevices(); } }, 'Sign out')));
    }
    const others = h('button', { class: 'btn sm danger', type: 'button', onClick: async () => { if (!(await confirmDialog('Sign out every other device?', 'Sign out others'))) return; const x = await call({ action: 'revoke', all: true }); toast(x.ok ? `Signed out ${x.removed} other device${x.removed === 1 ? '' : 's'}` : x.error, x.ok ? '' : 'err'); loadDevices(); } }, 'Sign out all other devices');
    card.append(h('h2', { text: 'Change password' }), h('p', { class: 'muted small', text: 'Changing it signs out every other device.' }), pf, h('h2', { text: 'Your devices' }), h('p', { class: 'muted small', text: 'Browsers currently signed in to your account.' }), list, others);
    // --- recent security activity (your own account's events only)
    const act = h('ul', { class: 'list', 'aria-label': 'Recent security activity', 'data-ui': 'activity' });
    const LABEL = { signup: 'Account created', login: 'Signed in', login_failed: 'Failed sign-in attempt', password_changed: 'Password changed', account_locked: 'Sign-in locked after too many wrong passwords' };
    (async () => { const r = await call({ action: 'activity' }); clear(act); if (!r.ok) { act.append(h('li', { class: 'muted', text: r.error })); return; }
      if (!r.events.length) act.append(h('li', { class: 'muted', text: 'Nothing yet.' }));
      for (const e of r.events.slice(0, 15)) act.append(h('li', { class: 'row' }, h('span', { class: 'grow', text: LABEL[e.kind] || e.kind.replace(/_/g, ' ') }), h('span', { class: 'muted small', text: fmt(e.at) }))); })();
    card.append(h('h2', { text: 'Recent security activity' }), h('p', { class: 'muted small', text: 'Sign-ins, password changes and blocked access attempts on your account.' }), act);
    loadDevices();
    return card;
  }

  let bioEditor = null;
  function bioCard() {
    if (bioEditor) { bioEditor.flush(); bioEditor.destroy(); }
    const card = h('section', { class: 'account-card stack', 'aria-label': 'Bio' });
    bioEditor = createBioEditor({
      load: async () => { const r = await api('/api/profile/' + encodeURIComponent(acc.name)); if (!r.ok) throw new Error(r.message); return r.data.bio; }, // a failed load must never look like an empty bio, or the next save would wipe the real one
      save: async (text) => { // keepalive lets the save finish even while the page is closing
        try { const res = await fetch('/api/profile', { method: 'PUT', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bio: text }) }); const d = await res.json().catch(() => ({})); return res.ok && d.ok ? { ok: true } : { ok: false, error: d.message || 'Could not save.' }; } catch { return { ok: false, error: 'Could not reach the server.' }; } },
    });
    card.append(h('div', { class: 'row between' }, h('h2', { style: { margin: 0 }, text: 'Bio' }), h('a', { class: 'btn sm', id: 'view-profile', href: '#/profile/' + encodeURIComponent(acc.name), text: 'View my profile' })),
      h('p', { class: 'muted small', text: 'Write a few lines about yourself. It saves as you type and shows on your profile.' }), bioEditor.node);
    return card;
  }

  function profileCard() {
    const card = h('section', { class: 'account-card stack', 'aria-label': 'Profile picture' });
    const msg = h('p', { class: 'muted small', role: 'status', 'aria-live': 'polite' });
    const input = h('input', { type: 'file', id: 'avatar-file', accept: AVATAR_ACCEPT, hidden: '', 'aria-label': 'Choose a profile picture' });
    input.addEventListener('change', async () => {
      const f = input.files?.[0]; input.value = ''; if (!f) return;
      msg.textContent = 'Preparing your picture…'; msg.classList.remove('is-error');
      try { const { blob } = await prepareAvatar(f); const r = await acc.setAvatar(blob); if (!r.ok) throw new Error(r.error); toast('Profile picture updated'); paint(); }
      catch (e) { msg.textContent = e.message || 'Could not use that file.'; msg.classList.add('is-error'); }
    });
    card.append(h('h2', { text: 'Profile picture' }),
      h('p', { class: 'muted small', text: 'Choose a photo from your library or a file on this device. Photos are cropped square and sized for you; GIFs, SVGs and short videos (up to 8 MB) keep playing as they are.' }),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', type: 'button', id: 'avatar-choose', onClick: () => input.click() }, 'Choose a picture or video'),
        acc.avatar ? h('button', { class: 'btn', type: 'button', id: 'avatar-remove', onClick: async () => { const r = await acc.removeAvatar(); if (r.ok) { toast('Profile picture removed'); paint(); } else { msg.textContent = r.error; msg.classList.add('is-error'); } } }, 'Remove') : null),
      input, msg);
    return card;
  }

  function paint() {
    clear(box);
    if (who()) {
      box.append(h('div', { class: 'account-heading' },
        h('h1', { text: 'Your account' }),
        h('p', { class: 'muted', text: 'Manage your sign-in and saved experience.' })));
      box.append(h('section', { class: 'account-card account-signed-in', 'aria-label': 'Signed in' },
        server ? avatarNode(who(), acc.avatar) : h('div', { class: 'account-avatar', 'aria-hidden': 'true', text: String(who()).slice(0, 1).toUpperCase() }),
        h('div', { class: 'account-signed-copy' },
          h('h2', { text: who() }),
          h('p', { class: 'muted small', text: server ? 'Your saved favorites, apps, bookmarks, themes and settings are synced with your account.' : 'This account is stored on this browser and device. It will not sync to other devices.' })),
        h('button', { class: 'btn account-submit account-logout', type: 'button', onClick: async () => { const r = await acc.logOut(); mode = 'login'; toast('Logged out'); if (r?.reload) location.reload(); else paint(); } }, 'Log out')));
      if (server) { box.append(profileCard()); box.append(bioCard()); }
      if (server) box.append(securityCard());
      return;
    }

    const signup = mode === 'signup';
    const msg = h('p', { role: 'alert', 'aria-live': 'polite', class: 'account-message' });
    const username = field('Username', {
      name: 'username', type: 'text', autocomplete: 'username', maxlength: NAME_MAX,
      minlength: NAME_MIN, autocapitalize: 'none', spellcheck: 'false', placeholder: ''
    }, signup ? `${NAME_MIN}–${NAME_MAX} characters` : undefined);
    const password = passwordField('Password', {
      name: 'password', autocomplete: signup ? 'new-password' : 'current-password',
      minlength: signup ? PASS_MIN : 1, maxlength: PASS_MAX, placeholder: ''
    });
    const confirm = signup ? passwordField('Confirm password', {
      name: 'confirm', autocomplete: 'new-password', minlength: PASS_MIN,
      maxlength: PASS_MAX, placeholder: ''
    }) : null;

    if (!signup) { try { const last = localStorage.getItem('kuso:lastUser'); if (last) username.input.value = last; } catch { /* storage unavailable */ } } // remembers the name only, never the password
    username.input.addEventListener('input', () => {
      if (signup && username.input.value.trim().length >= NAME_MIN) {
        const result = validateUsername(username.input.value);
        msg.textContent = result.ok ? '' : result.error;
        msg.classList.toggle('is-error', !result.ok);
      } else {
        msg.textContent = '';
        msg.classList.remove('is-error');
      }
    });

    const submit = h('button', { class: 'btn primary account-submit', type: 'submit' },
      signup ? 'Create account' : 'Log in');
    const form = h('form', { class: 'account-form', novalidate: '', method: 'post', action: '#/account', id: signup ? 'signup-form' : 'login-form' },
      username.wrap, password.wrap, confirm?.wrap,
      signup ? h('p', { class: 'account-form-note', text: `Use at least ${PASS_MIN} characters for your password. Choose a username with letters, numbers, dots, dashes or underscores.` }) : null,
      msg,
      submit);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      msg.textContent = '';
      msg.classList.remove('is-error');
      if (!username.input.value.trim() || !password.input.value) {
        msg.textContent = 'Enter your username and password to continue.';
        msg.classList.add('is-error');
        return;
      }
      if (signup && confirm.input.value !== password.input.value) {
        msg.textContent = 'The passwords do not match.';
        msg.classList.add('is-error');
        confirm.input.focus();
        return;
      }
      submit.disabled = true;
      submit.textContent = signup ? 'Creating account…' : 'Logging in…';
      const result = signup
        ? await acc.signUp(username.input.value, password.input.value, confirm.input.value)
        : await acc.logIn(username.input.value, password.input.value);
      submit.disabled = false;
      submit.textContent = signup ? 'Create account' : 'Log in';
      if (!result.ok) {
        msg.textContent = result.error || 'Something went wrong. Please try again.';
        msg.classList.add('is-error');
        return;
      }
      toast(signup ? `Welcome, ${result.name}!` : `Welcome back, ${result.name}!`);
      try { localStorage.setItem('kuso:lastUser', result.name); } catch { /* ignore */ }
      try { if (window.PasswordCredential && navigator.credentials?.store) await navigator.credentials.store(new PasswordCredential({ id: result.name, name: result.name, password: password.input.value })); } catch { /* the browser decides whether to offer saving */ }
      if (result.reload) location.reload(); else paint();
    });

    const tab = (id, label) => h('button', {
      class: 'account-tab' + (mode === id ? ' active' : ''), type: 'button', role: 'tab',
      'aria-selected': String(mode === id), onClick: () => { mode = id; paint(); }
    }, label);

    box.append(
      h('div', { class: 'account-heading' },
        h('h1', { text: signup ? 'Create your account' : 'Welcome back' }),
        h('p', { class: 'muted', text: signup ? 'One account for your Kuso experience.' : 'Log in to pick up right where you left off.' })),
      h('section', { class: 'account-card', 'aria-label': signup ? 'Create account' : 'Log in' },
        h('div', { class: 'account-tabs', role: 'tablist', 'aria-label': 'Account options' },
          tab('login', 'Log in'), tab('signup', 'Create account')),
        form,
        h('p', { class: 'account-footnote', text: server ? 'Your account keeps your Kuso data synced across devices.' : 'Your account is saved locally on this device.' }))
    );
  }
  paint();
  return () => { bioEditor?.flush(); bioEditor?.destroy(); };
}
