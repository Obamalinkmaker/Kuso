// All configuration comes from environment variables (see .env.example). A .env file (and an optional .env.local) in the project root is read if present.
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadDotEnv(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const v = m[2].replace(/^(['"])(.*)\1$/, '$2');
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

function originOf(v) { try { const u = new URL(String(v || '').trim()); return /^https?:$/.test(u.protocol) ? u.origin : ''; } catch { return ''; } }
export function loadConfig(overrides = {}) {
  loadDotEnv(resolve(ROOT, '.env'));
  loadDotEnv(resolve(ROOT, '.env.local')); // optional second file; values already set in .env win
  const e = { ...process.env, ...overrides };
  const bool = (v, d = false) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(String(v)));
  const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
  return {
    root: ROOT,
    port: Number(e.PORT) || 3000,
    host: e.HOST || '0.0.0.0',
    dbPath: resolve(ROOT, e.DB_PATH || (existsSync(resolve(ROOT, 'storage/zyro.sqlite')) && !existsSync(resolve(ROOT, 'storage/kuso.sqlite')) ? './storage/zyro.sqlite' : './storage/kuso.sqlite')), // keeps an existing database from before the rename
    cookieSecure: e.COOKIE_SECURE || 'auto',
    trustProxy: bool(e.TRUST_PROXY, Boolean(e.RENDER || e.RAILWAY_ENVIRONMENT || e.FLY_APP_NAME || e.DYNO || e.K_SERVICE)),
    translate: {
      provider: ['none', 'libretranslate'].includes(e.TRANSLATE_PROVIDER) ? e.TRANSLATE_PROVIDER : 'mymemory', // mymemory = free, no key (daily limit)
      url: String(e.TRANSLATE_URL || ''), key: String(e.TRANSLATE_API_KEY || ''), email: String(e.TRANSLATE_EMAIL || ''),
    },
    guard: {
      enabled: bool(e.GUARD_ENABLED, true),
      loginFailsPerIp: Number(e.GUARD_LOGIN_FAILS_PER_IP) || 5,            // wrong passwords for one account from one IP before it is locked for that IP
      loginLockSec: Number(e.GUARD_LOGIN_LOCK_SECONDS) || 900,
      maxUrlLength: Number(e.GUARD_MAX_URL_LENGTH) || 2048,
    },
    sessionDays: Math.max(1, Number(e.SESSION_DAYS) || 30),
    allowedOrigins: list(e.ALLOWED_ORIGINS),
    audius: {
      base: String(e.AUDIUS_API_BASE || 'https://api.audius.co').replace(/\/+$/, ''),
      appName: e.AUDIUS_APP_NAME || 'Kuso',
      apiKey: e.AUDIUS_API_KEY || '', // free at https://api.audius.co/plans (create an API key); stays on the server
      allowPrivate: bool(e.AUDIUS_ALLOW_PRIVATE), // tests only: lets the client talk to a local stand-in
      timeoutMs: Number(e.AUDIUS_TIMEOUT_MS) || 10000,
    },
    owner: { name: e.OWNER_USERNAME === undefined ? 'L0ovyn' : String(e.OWNER_USERNAME).trim().slice(0, 32), password: e.OWNER_PASSWORD === undefined ? '' : String(e.OWNER_PASSWORD) },
    scramjet: { engine: ['auto', 'bootstrap', 'legacy'].includes(e.SCRAMJET_ENGINE) ? e.SCRAMJET_ENGINE : 'auto', blockHosts: list(e.SCRAMJET_BLOCK_HOSTS), dns: e.SCRAMJET_DNS === undefined ? ['1.1.1.3', '1.0.0.3'] : list(e.SCRAMJET_DNS), origin: originOf(e.SCRAMJET_ORIGIN), mainOrigin: originOf(e.SCRAMJET_MAIN_ORIGIN), enabled: bool(e.SCRAMJET_ENABLED, false), requireLogin: bool(e.SCRAMJET_REQUIRE_LOGIN, true), transport: ['libcurl', 'epoxy'].includes(e.SCRAMJET_TRANSPORT) ? e.SCRAMJET_TRANSPORT : 'libcurl' },
    backup: { repo: String(e.BACKUP_GITHUB_REPO || '').trim(), token: String(e.BACKUP_GITHUB_TOKEN || '').trim(), branch: String(e.BACKUP_GITHUB_BRANCH || 'main').trim(), path: String(e.BACKUP_GITHUB_PATH || 'kuso.sqlite').replace(/^\/+/, ''), apiBase: String(e.BACKUP_API_BASE || 'https://api.github.com').replace(/\/+$/, ''), intervalSec: Number(e.BACKUP_INTERVAL_SECONDS) || 120 }, // private GitHub repo copy of the database
    quiet: bool(e.QUIET),
  };
}
