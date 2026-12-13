// Keeps accounts and chat when the host wipes its disk (Render's free plan does this on every restart or sleep).
// A copy of the database is saved to a PRIVATE GitHub repository you own, and fetched back when Kuso starts with no database.
// Turn it on with BACKUP_GITHUB_REPO=owner/name and BACKUP_GITHUB_TOKEN=<token with Contents read/write on that repo>. The token stays on the server.
import { existsSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

export const backupEnabled = (cfg) => !!(cfg.backup?.repo && cfg.backup?.token);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function api(cfg, path, init = {}, accept = 'application/vnd.github+json') {
  const b = cfg.backup;
  return fetch(`${b.apiBase}/repos/${b.repo}/contents/${b.path}${path}`, { ...init, headers: { Accept: accept, Authorization: `Bearer ${b.token}`, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'kuso-backup', ...(init.headers || {}) }, signal: AbortSignal.timeout(40000) });
}

/** 'found' | 'none' | throws. Returns the remote file's sha and bytes. */
async function readRemote(cfg, withBytes) {
  const meta = await api(cfg, `?ref=${encodeURIComponent(cfg.backup.branch)}`);
  if (meta.status === 404) return { state: 'none' };
  if (!meta.ok) throw new Error(`GitHub answered ${meta.status} when reading the backup`);
  const j = await meta.json(); if (Array.isArray(j) || !j.sha) throw new Error('The backup path is not a file');
  if (!withBytes) return { state: 'found', sha: j.sha };
  const raw = await api(cfg, `?ref=${encodeURIComponent(cfg.backup.branch)}`, {}, 'application/vnd.github.raw+json');
  if (!raw.ok) throw new Error(`GitHub answered ${raw.status} when downloading the backup`);
  return { state: 'found', sha: j.sha, bytes: Buffer.from(await raw.arrayBuffer()) };
}

/** Run before the database is opened. Only restores when there is no local database file, so a host with a real disk is never overwritten. */
export async function restoreBackup(cfg, log = console) {
  if (!backupEnabled(cfg)) return { enabled: false, state: 'off' };
  if (existsSync(cfg.dbPath)) return { enabled: true, state: 'local-kept' };
  let lastErr;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await readRemote(cfg, true);
      if (r.state === 'none') { log.log('[backup] No backup yet in GitHub; starting with an empty database.'); return { enabled: true, state: 'none' }; }
      if (r.bytes.length < 100 || r.bytes.subarray(0, 15).toString('latin1') !== 'SQLite format 3') throw new Error('The saved backup is not a SQLite file');
      mkdirSync(dirname(cfg.dbPath), { recursive: true }); await writeFile(cfg.dbPath, r.bytes);
      log.log(`[backup] Restored the database from GitHub (${r.bytes.length} bytes).`); return { enabled: true, state: 'restored' };
    } catch (e) { lastErr = e; log.warn?.(`[backup] Restore attempt ${i + 1} failed: ${e.message}`); await sleep(i < 3 ? 1500 * (i + 1) : 0); }
  }
  log.error?.('[backup] Could not read the backup. Saving new backups is switched off so the old one is not overwritten. ' + (lastErr?.message || ''));
  return { enabled: true, state: 'failed', error: lastErr?.message };
}

/** Saves a snapshot every few minutes (only when something changed) and once more on shutdown. */
export function startBackup(cfg, db, restore, log = console) {
  const st = { enabled: backupEnabled(cfg), canSave: !!restore && restore.state !== 'failed', lastOk: 0, lastError: '', saves: 0 };
  if (!st.enabled) return { stop: async () => {}, status: () => ({ enabled: false }), saveNow: async () => false };
  let lastHash = '', sha = '', busy = null, timer = null;
  const tmp = join(tmpdir(), `kuso-backup-${process.pid}.sqlite`);
  async function save() {
    if (!st.canSave) return false;
    rmSync(tmp, { force: true });
    try {
      db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
      const bytes = readFileSync(tmp); const h = sha256(bytes); if (h === lastHash) return true;
      if (!sha) { const r = await readRemote(cfg, false); sha = r.sha || ''; }
      const put = (s) => api(cfg, '', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Kuso database backup', content: bytes.toString('base64'), branch: cfg.backup.branch, ...(s ? { sha: s } : {}) }) });
      let r = await put(sha);
      if (r.status === 409 || r.status === 422) { sha = (await readRemote(cfg, false)).sha || ''; r = await put(sha); }
      if (!r.ok) throw new Error(`GitHub answered ${r.status} when saving the backup`);
      sha = (await r.json()).content?.sha || ''; lastHash = h; st.lastOk = Date.now(); st.lastError = ''; st.saves++; return true;
    } catch (e) { st.lastError = e.message; log.warn?.('[backup] Save failed: ' + e.message); return false; }
    finally { rmSync(tmp, { force: true }); }
  }
  const saveNow = () => (busy = (busy || Promise.resolve()).then(save, save));
  const every = Math.max(30, Number(cfg.backup.intervalSec) || 120) * 1000;
  timer = setInterval(saveNow, every); timer.unref?.();
  setTimeout(saveNow, 8000).unref?.(); // first copy soon after start
  return { saveNow, status: () => ({ enabled: true, canSave: st.canSave, lastOk: st.lastOk || null, lastError: st.lastError, saves: st.saves }), stop: async () => { clearInterval(timer); await Promise.race([saveNow(), sleep(9000)]); } };
}
