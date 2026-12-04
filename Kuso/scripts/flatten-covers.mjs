// Rewrites the bundled placeholder game covers (img/games/*.svg) from gradient-and-circles to a flat tone with a small title.
// Games that have real cover art are not affected. Safe to run again.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'; import { join, dirname } from 'node:path'; import { fileURLToPath } from 'node:url';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'img', 'games');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
let n = 0;
for (const f of readdirSync(dir).filter((x) => x.endsWith('.svg'))) {
  const p = join(dir, f); const s = readFileSync(p, 'utf8');
  const label = /aria-label="([^"]*)"/.exec(s)?.[1]; const hue = /hsl\((\d+),/.exec(s)?.[1] ?? /data-hue="(\d+)"/.exec(s)?.[1];
  if (label === undefined || hue === undefined) continue;
  const title = label.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&quot;/g, '"'); const shown = title.length > 26 ? title.slice(0, 25).trimEnd() + '…' : title;
  writeFileSync(p, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" role="img" aria-label="${esc(title)}" data-hue="${hue}"><rect width="320" height="200" fill="hsl(${hue},18%,20%)"/><text x="16" y="180" font-family="system-ui,sans-serif" font-weight="600" font-size="18" fill="#e9e9ea" fill-opacity=".9">${esc(shown)}</text></svg>\n`); n++;
}
console.log('flattened', n, 'covers');
