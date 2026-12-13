// Reads what you dropped into custom/games and custom/cloak, so Kuso can add it to its own lists.
// A page describes itself with ordinary tags: <title>, <meta name="description">, and these optional ones:
//   <meta name="kuso-category" content="Arcade">   <meta name="kuso-controls" content="Arrow keys">
//   <meta name="kuso-thumb" content="/custom/games/pic.png">   <meta name="kuso-glyph" content="📚">   (cloaks: an emoji, or a kuso-icon address)
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const SAFE_NAME = /^[A-Za-z0-9._ -]{1,80}$/;
const decode = (s) => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
function metaOf(html) {
  const head = html.slice(0, 20000); const out = {};
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head); if (t) out.title = decode(t[1]).replace(/\s+/g, ' ').trim().slice(0, 60);
  for (const m of head.matchAll(/<meta\s+[^>]*>/gi)) {
    const n = /name\s*=\s*["']([^"']+)["']/i.exec(m[0]); const c = /content\s*=\s*"([^"]*)"|content\s*=\s*'([^']*)'/i.exec(m[0]);
    if (n && c) out[n[1].toLowerCase()] = decode(c[1] ?? c[2]).trim();
  }
  return out;
}
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'item';
const localOnly = (v) => (typeof v === 'string' && /^\/[A-Za-z0-9._~\-/]+$/.test(v) && !v.includes('..') ? v : undefined);

async function pages(dir, urlBase, skipped) { // each .html file, and each folder holding an index.html
  const found = [];
  let ents = []; try { ents = await readdir(dir, { withFileTypes: true }); } catch { return found; }
  for (const e of ents.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 200)) {
    if (e.name.startsWith('.') || e.name.startsWith('_') || e.isSymbolicLink()) continue;
    const file = e.isDirectory() ? join(dir, e.name, 'index.html') : /\.html?$/i.test(e.name) ? join(dir, e.name) : null; if (!file) continue;
    if (!SAFE_NAME.test(e.name) || e.name.trim() !== e.name) { skipped.push(urlBase.replace('/custom/', '') + e.name); continue; }
    let html; try { html = await readFile(file, 'utf8'); } catch { continue; }
    found.push({ name: e.name.replace(/\.html?$/i, ''), url: urlBase + encodeURIComponent(e.name) + (e.isDirectory() ? '/' : ''), meta: metaOf(html) });
  }
  return found;
}

const unique = (base, seen) => { let id = base, n = 2; while (seen.has(id)) id = base + '-' + n++; seen.add(id); return id; };

export async function scanCustom(root) {
  const skipped = []; const gameIds = new Set(); const cloakIds = new Set();
  const games = (await pages(join(root, 'custom', 'games'), '/custom/games/', skipped)).map((p) => {
    const title = p.meta.title || p.name.replace(/[-_]+/g, ' ');
    return { id: unique('custom-' + slug(p.name), gameIds), title, url: p.url, thumb: localOnly(p.meta['kuso-thumb']) || '/img/games/custom.svg', categories: [(p.meta['kuso-category'] || 'Arcade').slice(0, 40)], description: (p.meta.description || 'Your own game from custom/games.').slice(0, 400), controls: (p.meta['kuso-controls'] || '').slice(0, 200), tags: ['custom'], source: 'custom' };
  });
  const cloaks = (await pages(join(root, 'custom', 'cloak'), '/custom/cloak/', skipped)).map((p) => {
    const icon = p.meta['kuso-icon']; const okIcon = typeof icon === 'string' && (/^data:image\/(png|svg\+xml|jpeg|webp|gif);/i.test(icon) || localOnly(icon)) ? icon : undefined;
    return { id: unique('c-' + slug(p.name), cloakIds), url: p.url.endsWith('/') ? undefined : p.url, label: (p.meta.title || p.name) + ' (yours)', title: p.meta.title || p.name, glyph: (p.meta['kuso-glyph'] || '').slice(0, 4), icon: okIcon };
  });
  return { games, cloaks, skipped };
}
