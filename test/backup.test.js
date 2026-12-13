// The database copy in a private GitHub repo: accounts and chat come back after the host wipes its disk, and a failed read never overwrites the saved copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';
import { createApp } from '../server/app.js';
import { restoreBackup, startBackup } from '../server/services/backup.js';

const quiet = { log() {}, warn() {}, error() {} };
function fakeGithub() {
  const st = { file: null, sha: 0, puts: 0, failReads: false, auth: [] };
  const server = http.createServer((req, res) => {
    st.auth.push(req.headers.authorization);
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => {
      if (!req.url.startsWith('/repos/me/data/contents/kuso.sqlite')) { res.writeHead(404); return res.end('{}'); }
      if (req.method === 'GET') {
        if (st.failReads) { res.writeHead(500); return res.end('{}'); }
        if (!st.file) { res.writeHead(404); return res.end('{"message":"Not Found"}'); }
        if ((req.headers.accept || '').includes('raw')) { res.writeHead(200); return res.end(st.file); }
        res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ sha: 's' + st.sha, size: st.file.length }));
      }
      if (req.method === 'PUT') {
        const b = JSON.parse(Buffer.concat(chunks).toString());
        if (st.file && b.sha !== 's' + st.sha) { res.writeHead(409); return res.end('{}'); }
        st.file = Buffer.from(b.content, 'base64'); st.sha++; st.puts++; res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ content: { sha: 's' + st.sha } }));
      }
      res.writeHead(405); res.end();
    });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ st, server, base: `http://127.0.0.1:${server.address().port}` })));
}
const cfgFor = (dir, base) => loadConfig({ DB_PATH: join(dir, 'kuso.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1', BACKUP_GITHUB_REPO: 'me/data', BACKUP_GITHUB_TOKEN: 'tok', BACKUP_API_BASE: base });
const signup = async (base, name) => (await fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ action: 'signup', username: name, password: 'correct-horse-9' }) }));
const login = async (base, name) => (await fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ action: 'login', username: name, password: 'correct-horse-9' }) }));
const run = async (cfg, f) => { const r = await restoreBackup(cfg, quiet); const app = createApp(cfg); await new Promise((ok) => app.server.listen(0, '127.0.0.1', ok)); const bk = startBackup(cfg, app.db, r, quiet); try { return await f({ app, bk, r, base: `http://127.0.0.1:${app.server.address().port}` }); } finally { await bk.stop(); await app.close(); } };

test('an account survives the disk being wiped', async () => {
  const gh = await fakeGithub(); const dir = mkdtempSync(join(tmpdir(), 'bk-')); const cfg = cfgFor(dir, gh.base);
  try {
    await run(cfg, async ({ base, bk, r }) => { assert.equal(r.state, 'none'); assert.equal((await signup(base, 'Sam')).status, 200); assert.equal(await bk.saveNow(), true); assert.ok(gh.st.puts >= 1); assert.equal(bk.status().lastError, ''); });
    for (const f of ['kuso.sqlite', 'kuso.sqlite-wal', 'kuso.sqlite-shm']) rmSync(join(dir, f), { force: true }); // the host wipes the disk
    assert.equal(existsSync(join(dir, 'kuso.sqlite')), false);
    await run(cfg, async ({ base, r }) => { assert.equal(r.state, 'restored'); assert.equal((await login(base, 'sam')).status, 200, 'the old password still works'); assert.equal((await signup(base, 'SAM')).status, 409, 'the name is still taken'); });
    assert.ok(gh.st.auth.every((a) => a === 'Bearer tok'));
  } finally { gh.server.close(); }
});
test('nothing is uploaded when nothing changed', async () => {
  const gh = await fakeGithub(); const dir = mkdtempSync(join(tmpdir(), 'bk-')); const cfg = cfgFor(dir, gh.base);
  try { await run(cfg, async ({ bk }) => { await bk.saveNow(); const n = gh.st.puts; await bk.saveNow(); await bk.saveNow(); assert.equal(gh.st.puts, n); }); } finally { gh.server.close(); }
});
test('if the saved copy cannot be read, the new empty database never overwrites it', async () => {
  const gh = await fakeGithub(); const dir = mkdtempSync(join(tmpdir(), 'bk-')); const cfg = cfgFor(dir, gh.base);
  try {
    await run(cfg, async ({ base, bk }) => { await signup(base, 'Keep'); await bk.saveNow(); });
    const good = Buffer.from(gh.st.file); const puts = gh.st.puts;
    for (const f of ['kuso.sqlite', 'kuso.sqlite-wal', 'kuso.sqlite-shm']) rmSync(join(dir, f), { force: true });
    gh.st.failReads = true;
    await run(cfg, async ({ bk, r }) => { assert.equal(r.state, 'failed'); assert.equal(await bk.saveNow(), false); assert.equal(bk.status().canSave, false); });
    assert.equal(gh.st.puts, puts); assert.ok(good.equals(gh.st.file), 'the saved copy is untouched');
  } finally { gh.server.close(); }
});
test('a database that is already on disk is kept, not replaced', async () => {
  const gh = await fakeGithub(); const dir = mkdtempSync(join(tmpdir(), 'bk-')); const cfg = cfgFor(dir, gh.base);
  try {
    await run(cfg, async ({ base, bk }) => { await signup(base, 'Local'); await bk.saveNow(); });
    await run(cfg, async ({ r, base }) => { assert.equal(r.state, 'local-kept'); assert.equal((await login(base, 'local')).status, 200); });
  } finally { gh.server.close(); }
});
test('with no backup settings nothing happens', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bk-')); const cfg = loadConfig({ DB_PATH: join(dir, 'k.sqlite'), SCRAMJET_ENABLED: 'false', QUIET: '1' });
  assert.equal((await restoreBackup(cfg, quiet)).state, 'off');
});
