// Device-local accounts: a username + password kept in this browser only (password stored as a salted
// PBKDF2 hash, never in clear text). There is no server, so an account cannot be used on another device.
export const NAME_MIN = 3;
export const NAME_MAX = 20;
export const PASS_MIN = 8;
export const PASS_MAX = 128;

// Words that are not allowed anywhere inside a username (checked after look-alike characters and
// separators are normalised, so "f.u_c-k" and "n1gg3r"-style spellings are caught too).
const BLOCKED = [
  'fuck', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'asshole', 'bastard', 'whore', 'slut', 'twat', 'wank', 'cum', 'jizz', 'penis', 'vagina', 'boob', 'tits', 'anal', 'porn', 'sex', 'nude', 'naked', 'horny', 'rape', 'rapist', 'molest', 'pedo', 'paedo', 'incest', 'hentai', 'fetish', 'milf', 'blowjob', 'handjob', 'dildo', 'orgasm', 'erotic', 'nigg', 'nigr', 'fagg', 'fag', 'dyke', 'tranny', 'retard', 'spic', 'chink', 'gook', 'kike', 'coon', 'wetback', 'beaner', 'raghead', 'towelhead', 'cracker', 'negro', 'nazi', 'hitler', 'heil', 'kkk', 'isis', 'jihad', 'terrorist', 'genocide', 'suicide', 'killyourself', 'kys', 'murder', 'school shooter', 'schoolshooter', 'bomber', 'admin', 'moderator', 'kuso',
];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '+': 't', '|': 'i', '€': 'e' };

export function normalizeName(name) {
  return String(name).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().split('').map((c) => LEET[c] || c).join('').replace(/[^a-z]/g, '');
}

export function validateUsername(raw) {
  const name = String(raw ?? '').trim();
  if (name.length < NAME_MIN) return { ok: false, error: `Usernames need at least ${NAME_MIN} characters.` };
  if (name.length > NAME_MAX) return { ok: false, error: `Usernames can be at most ${NAME_MAX} characters.` };
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(name)) return { ok: false, error: 'Use letters, numbers, dots, dashes and underscores, starting with a letter or number.' };
  const flat = normalizeName(name);
  const squashed = flat.replace(/(.)\1+/g, '$1');
  for (const w of BLOCKED) {
    const word = w.replace(/\s/g, '');
    const sw = word.replace(/(.)\1+/g, '$1');
    if (flat.includes(word) || (sw.length >= 3 && squashed.includes(sw))) return { ok: false, error: 'That username is not allowed. Please choose a different one.' };
  }
  return { ok: true, name };
}

export function validatePassword(pw) {
  const p = String(pw ?? '');
  if (p.length < PASS_MIN) return { ok: false, error: `Passwords need at least ${PASS_MIN} characters.` };
  if (p.length > PASS_MAX) return { ok: false, error: `Passwords can be at most ${PASS_MAX} characters.` };
  return { ok: true };
}

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const ITER = 150000;

async function hash(password, salt, iter = ITER) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256));
}

export function createAccounts(store) {
  const all = () => { const a = store.get('accounts', {}); return a && typeof a === 'object' && !Array.isArray(a) ? a : {}; };
  return {
    get current() { const s = store.get('account.session', null); return s && all()[String(s).toLowerCase()] ? all()[String(s).toLowerCase()].name : null; },
    async signUp(username, password, confirm) {
      const u = validateUsername(username); if (!u.ok) return u;
      const p = validatePassword(password); if (!p.ok) return p;
      if (confirm !== undefined && confirm !== password) return { ok: false, error: 'The passwords do not match.' };
      const accounts = all(); const key = u.name.toLowerCase();
      if (accounts[key]) return { ok: false, error: 'That username is already taken on this device.' };
      const salt = crypto.getRandomValues(new Uint8Array(16));
      accounts[key] = { name: u.name, salt: b64(salt), iter: ITER, hash: await hash(password, salt), created: new Date().toISOString() };
      store.set('accounts', accounts); store.set('account.session', key);
      return { ok: true, name: u.name };
    },
    async logIn(username, password) {
      const key = String(username ?? '').trim().toLowerCase(); const acc = all()[key];
      const bad = { ok: false, error: 'Wrong username or password.' };
      if (!acc) return bad;
      if (await hash(String(password ?? ''), unb64(acc.salt), acc.iter) !== acc.hash) return bad;
      store.set('account.session', key);
      return { ok: true, name: acc.name };
    },
    logOut() { store.set('account.session', null); },
  };
}
