import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { loadConfig } from '../server/config.js'; import { createApp } from '../server/app.js';
const app = createApp(loadConfig({ DB_PATH: join(mkdtempSync(join(tmpdir(), 'f-')), 't.sqlite'), QUIET: '1' }));
await new Promise((r) => app.server.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${app.server.address().port}`;
const su = await fetch(base + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signup', username: 'fuzzer1', password: 'long-pass-123' }) });
const cookie = su.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const paths = ['/api/avatar/%E0%A4%A', '/api/profile/%E0%A4%A', '/api/avatar/', '/api/profile/', '/api/profile/' + 'a'.repeat(5000), '/api/music/stream/%zz', '/api/music/stream/', '/api/music/search', '/api/music/search?q=' + 'x'.repeat(3000), '/api/chat?room=%zz', '/api/chat?after=abc', '/api/chat?after=-1&room=lobby', '/api/cloud/%zz', '/api/translate/%zz', '/api/play?u=%zz', '/api/play', '/api/music/favorites', '/api/music/builtin/%zz', '/api/account?x=1', '/api/music/prefs'];
const bodies = [null, '', '{', 'null', '[]', '"x"', '{"action":5}', '{"bio":{"a":1}}', '{"bio":null}', '{"name":{},"text":[]}'];
let bad = 0;
for (const p of paths) for (const m of ['GET', 'POST', 'PUT', 'DELETE']) { const r = await fetch(base + p, { method: m, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: m === 'GET' ? undefined : '{}' }).catch((e) => ({ status: 'ERR ' + e.message })); if (r.status === 500 || String(r.status).startsWith('ERR')) { bad++; console.log(m, p.slice(0, 60), r.status); } }
for (const p of ['/api/account', '/api/profile', '/api/chat', '/api/avatar', '/api/cloud/bookmarks', '/api/music/favorites', '/api/music/prefs', '/api/translate']) for (const b of bodies) for (const m of ['POST', 'PUT']) { const r = await fetch(base + p, { method: m, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: b ?? undefined }).catch((e) => ({ status: 'ERR ' + e.message })); if (r.status === 500 || String(r.status).startsWith('ERR')) { bad++; console.log(m, p, JSON.stringify(b), r.status); } }
console.log(bad ? 'FAILED: ' + bad : 'all passed'); await app.close(); process.exit(bad ? 1 : 0);
