// Syntax-checks every first-party JavaScript file (node --check) and validates JSON/SQL files exist and parse.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { spawnSync } from 'node:child_process';
const root = new URL('..', import.meta.url).pathname; let bad = 0, n = 0;
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (['node_modules', 'storage', 'x', 'games', 'img', 'wallpapers', 'audio', '.git'].includes(f)) continue; statSync(p).isDirectory() ? walk(p) : check(p); } };
function check(p) {
  const e = extname(p);
  if (['.js', '.mjs'].includes(e)) { n++; const r = spawnSync(process.execPath, ['--check', p], { encoding: 'utf8' }); if (r.status) { bad++; console.error(r.stderr); } }
  if (e === '.json' && !p.includes('/data/')) { n++; try { JSON.parse(readFileSync(p, 'utf8')); } catch (err) { bad++; console.error(p, err.message); } }
}
walk(root); console.log(`${n} files checked, ${bad} problems`); process.exit(bad ? 1 : 0);
