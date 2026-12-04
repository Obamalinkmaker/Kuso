// Password-guessing protection (the only part of the "guard" that remains):
//  - 5 wrong passwords for one account from one IP, or 25 from anywhere, lock that account's sign-in for 15 minutes (tunable).
// There are NO global per-IP request budgets, concurrency caps or temporary IP bans.
import { httpError } from './http.js';

export function createGuard(cfg, { now = () => Date.now(), onEvent = () => {} } = {}) {
  const g = cfg.guard;
  const fails = new Map(); // key -> {n, reset}
  const MAX_KEYS = 50_000;
  const timer = setInterval(() => { const t = now(); for (const [k, v] of fails) if (v.reset <= t) fails.delete(k); }, 60_000); timer.unref?.();
  const retry = (ms) => Math.max(1, Math.ceil(ms / 1000));

  function loginCheck(account, ip) {
    if (!g.enabled) return;
    const t = now();
    for (const [k, limit] of [[`a:${account}|${ip}`, g.loginFailsPerIp], [`a:${account}`, g.loginFailsPerAccount]]) {
      const f = fails.get(k); if (f && f.reset > t && f.n >= limit) throw httpError(429, 'account_locked', `Too many wrong passwords. Try again in ${Math.ceil(retry(f.reset - t) / 60)} minute(s).`, { 'Retry-After': String(retry(f.reset - t)) });
    }
  }
  function loginFailed(account, ip) {
    if (!g.enabled) return; const t = now();
    for (const k of [`a:${account}|${ip}`, `a:${account}`]) { let f = fails.get(k); if (!f || f.reset <= t) { f = { n: 0, reset: t + g.loginLockSec * 1000 }; fails.set(k, f); while (fails.size > MAX_KEYS) fails.delete(fails.keys().next().value); } f.n++; }
    onEvent('login_failed', { ip, owner: account });
    const f = fails.get(`a:${account}|${ip}`); if (f && f.n === g.loginFailsPerIp) onEvent('account_locked', { ip, owner: account, detail: 'too many wrong passwords' });
  }
  function loginOk(account, ip) { fails.delete(`a:${account}|${ip}`); }
  return { loginCheck, loginFailed, loginOk, stop: () => clearInterval(timer) };
}
