// Appearance engine: theme, accent, wallpaper (built-in still, or uploaded image), dimming, blur, contrast protection.
import { applyScene } from './scene.js';
import { PARTICLE_KINDS } from './themes.js';
import { getTheme, applyTheme, DEFAULT_THEME, luminance, hexToRgb, THEMES, setMyTheme, sanitizeMyTheme } from './themes.js';
import { putBlob, getBlob, deleteBlob } from './idb.js';

export const DEFAULT_APPEARANCE = { look: 2, myTheme: null, theme: DEFAULT_THEME, accent: '', wallpaper: { type: 'none' }, dim: 0.35, blur: 0, protect: true, motion: 'system', textScale: 100, mode: 'theme', transparency: null, radius: 10, font: 'system', fontLocal: '', cursor: 'default', anim: 'smooth', customCss: '', fx: 'auto', scene: true, decor: true };
export const MODES = [{ id: 'theme', label: 'Follow the theme' }, { id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }, { id: 'system', label: 'Match my device' }];
export const FONTS = [{ id: 'system', label: 'Default (Inter / system)', css: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' }, { id: 'serif', label: 'Serif', css: 'Georgia, "Times New Roman", serif' }, { id: 'mono', label: 'Monospace', css: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace' }, { id: 'rounded', label: 'Rounded', css: 'ui-rounded, "Nunito", "Varela Round", system-ui, sans-serif' }, { id: 'local', label: 'A font installed on my device', css: '' }, { id: 'upload', label: 'A font file I upload', css: '' }];
export const CURSORS = [{ id: 'default', label: 'Default' }, { id: 'dot', label: 'Accent dot' }, { id: 'ring', label: 'Accent ring' }, { id: 'cross', label: 'Crosshair' }, { id: 'arrow', label: 'Accent arrow' }];
export const ANIMS = [{ id: 'smooth', label: 'Smooth', dur: 1, ease: 'cubic-bezier(.22,.61,.36,1)' }, { id: 'snappy', label: 'Snappy', dur: 0.5, ease: 'cubic-bezier(.4,0,.2,1)' }, { id: 'bouncy', label: 'Bouncy', dur: 1.3, ease: 'cubic-bezier(.34,1.56,.64,1)' }, { id: 'none', label: 'None', dur: 0, ease: 'linear' }];
export const MAX_CSS = 8000;

/** Remove anything from user CSS that could load remote content or break out of the style element. Returns the cleaned text. */
export function sanitizeCss(input) {
  let css = String(input ?? '').slice(0, MAX_CSS * 2);
  css = css.replace(/<\/?style[^>]*>/gi, '').replace(/<!--|-->/g, '');
  css = css.replace(/@import[^;]*;?/gi, '').replace(/@charset[^;]*;?/gi, '').replace(/@font-face\s*\{[^}]*\}/gi, '');
  css = css.replace(/expression\s*\(/gi, '(').replace(/javascript:/gi, '').replace(/behavior\s*:[^;}]*/gi, '').replace(/-moz-binding\s*:[^;}]*/gi, '');
  // only inline data: images and same-site paths may be used in url(); remote addresses are dropped
  css = css.replace(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi, (m, _q, u) => (/^(data:image\/(png|jpeg|webp|gif|svg\+xml)[;,]|\/[^/]|#)/i.test(u.trim()) ? m : 'none'));
  return css.slice(0, MAX_CSS);
}
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'];

export function normalizeAppearance(a) {
  const d = DEFAULT_APPEARANCE;
  const n = { ...d, ...(a && typeof a === 'object' ? a : {}) };
  if (typeof n.theme === 'string') n.theme = n.theme.replace(/^zyro-/, 'kuso-'); // themes were renamed with the app
  // The 2026-12 redesign: anyone still on the old untouched blue default moves to Kuso Red with the tighter corners, once.
  if (!a || a.look !== 2) { if (n.theme === 'kuso-ink' && !n.myTheme && !n.accent) n.theme = d.theme; if (Number(n.radius) === 16 || n.radius === undefined) n.radius = 10; }
  n.look = 2;
  // Someone still on the untouched look of earlier versions (purple theme, mountain wallpaper, no custom accent) moves to the calmer default.
  if (n.theme === 'kuso-night' && !n.myTheme && !n.accent && n.wallpaper?.type === 'builtin' && n.wallpaper.id === 'purple-mountains') { n.theme = d.theme; n.wallpaper = d.wallpaper; }
  n.myTheme = sanitizeMyTheme(n.myTheme); setMyTheme(n.myTheme);
  n.theme = getTheme(n.theme).id;
  n.accent = typeof n.accent === 'string' && hexToRgb(n.accent) ? n.accent : '';
  n.wallpaper = n.wallpaper && (n.wallpaper.type === 'custom' || n.wallpaper.type === 'builtin' || n.wallpaper.type === 'none') ? n.wallpaper : d.wallpaper;
  n.dim = Math.min(0.9, Math.max(0, Number(n.dim) || 0));
  n.blur = Math.min(24, Math.max(0, Math.round(Number(n.blur) || 0)));
  n.protect = n.protect !== false;
  n.motion = n.motion === 'reduce' ? 'reduce' : 'system';
  n.textScale = [90, 100, 115, 130].includes(Number(n.textScale)) ? Number(n.textScale) : 100;
  n.mode = MODES.some((m) => m.id === n.mode) ? n.mode : 'theme';
  n.transparency = n.transparency === null || n.transparency === undefined || n.transparency === '' || !Number.isFinite(Number(n.transparency)) ? null : Math.min(1, Math.max(0.1, Number(n.transparency)));
  n.radius = Number.isFinite(Number(n.radius)) ? Math.min(28, Math.max(0, Math.round(Number(n.radius)))) : 10;
  n.font = FONTS.some((f) => f.id === n.font) ? n.font : 'system';
  n.fontLocal = /^[\w \-]{1,40}$/.test(String(n.fontLocal ?? '')) ? String(n.fontLocal) : '';
  if (n.font === 'local' && !n.fontLocal) n.font = 'system';
  n.cursor = CURSORS.some((c) => c.id === n.cursor) ? n.cursor : 'default';
  n.anim = ANIMS.some((x) => x.id === n.anim) ? n.anim : 'smooth';
  n.fx = n.fx === 'off' || PARTICLE_KINDS.some((k) => k.id === n.fx) ? n.fx : 'auto';
  n.scene = n.scene !== false;
  n.decor = n.decor !== false;
  n.customCss = sanitizeCss(n.customCss);
  return n;
}

let customUrl = null;
let customLum = null; // average luminance of the uploaded image (0..1)

export async function loadCustomWallpaper() {
  const blob = await getBlob('wallpaper');
  if (customUrl) URL.revokeObjectURL(customUrl);
  customUrl = null; customLum = null;
  if (!blob) return false;
  customUrl = URL.createObjectURL(blob);
  customLum = await averageLuminance(blob);
  return true;
}

async function averageLuminance(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(bmp, 0, 0, 16, 16);
    const d = x.getImageData(0, 0, 16, 16).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) {
      const lin = [d[i], d[i + 1], d[i + 2]].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      sum += 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    }
    bmp.close?.();
    return sum / (d.length / 4);
  } catch { return null; }
}

// Video wallpapers: a looping clip with a still picture shown first, and kept when motion is reduced.
export const VIDEO_WALLPAPERS = { 'blossom-night': { video: '/wallpapers/blossom-night.mp4', poster: '/wallpapers/blossom-night.jpg' } };
const BUILTIN_LUM = { 'blossom-night': 0.08, 'purple-mountains': 0.03, aurora: 0.02, 'dusk-dunes': 0.18, 'deep-ocean': 0.03, 'pine-ridge': 0.05, 'neon-grid': 0.05 };

/** Overlay opacity: user's dim, raised automatically when the picture would fight with the theme's text colour. */
export function overlayAlpha(a, theme) {
  if (!a.protect || a.wallpaper.type === 'none') return a.dim;
  const wl = a.wallpaper.type === 'custom' ? customLum : BUILTIN_LUM[a.wallpaper.id];
  if (wl === null || wl === undefined) return Math.max(a.dim, 0.5);
  const diff = Math.abs(wl - luminance(theme.bg));
  // large luminance gap between picture and theme background => text may be unreadable; cover more
  return Math.min(0.9, Math.max(a.dim, diff > 0.4 ? 0.82 : diff > 0.2 ? 0.6 : 0));
}


/** The theme actually shown: the chosen theme, or its light/dark counterpart when a light or dark mode is forced. */
export function resolveTheme(a, prefersDark = globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true, now = new Date()) {
  const t = getTheme(a.theme);
  if (a.mode === 'theme' || t.id === 'custom') return t; // scenes are complete looks: light/dark mode does not swap them
  const want = a.mode === 'system' ? (prefersDark ? 'dark' : 'light') : a.mode;
  if (t.mode === want) return t;
  return THEMES.find((x) => x.family === t.family && x.mode === want) || THEMES.find((x) => x.mode === want && x.id === (want === 'dark' ? DEFAULT_THEME : x.id)) || t;
}

function cursorCss(kind, accent) {
  const c = encodeURIComponent(accent || '#8b5cf6');
  const svg = (body) => `url("data:image/svg+xml;utf8,${body}")`;
  if (kind === 'dot') return { base: `${svg(`%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Ccircle cx='10' cy='10' r='5' fill='${c}' stroke='white' stroke-width='1.5'/%3E%3C/svg%3E`)} 10 10, auto`, pointer: `${svg(`%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28'%3E%3Ccircle cx='14' cy='14' r='9' fill='${c}' fill-opacity='.35' stroke='${c}' stroke-width='2'/%3E%3C/svg%3E`)} 14 14, pointer` };
  if (kind === 'ring') return { base: `${svg(`%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28'%3E%3Ccircle cx='14' cy='14' r='8' fill='none' stroke='${c}' stroke-width='2.5'/%3E%3C/svg%3E`)} 14 14, auto`, pointer: `${svg(`%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28'%3E%3Ccircle cx='14' cy='14' r='8' fill='${c}' stroke='white' stroke-width='2'/%3E%3C/svg%3E`)} 14 14, pointer` };
  if (kind === 'arrow') return { base: `${svg(`%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M3 2l16 8-7 2-2 7z' fill='${c}' stroke='white' stroke-width='1.5' stroke-linejoin='round'/%3E%3C/svg%3E`)} 3 2, auto`, pointer: `${svg(`%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Cpath d='M3 2l16 8-7 2-2 7z' fill='white' stroke='${c}' stroke-width='2' stroke-linejoin='round'/%3E%3C/svg%3E`)} 3 2, pointer` };
  if (kind === 'cross') return { base: 'crosshair', pointer: 'pointer' };
  return { base: '', pointer: '' };
}

let customFontFace = null;
/** Load an uploaded font file (stored in IndexedDB) as the family "Kuso Custom". */
export async function loadCustomFont() {
  const blob = await getBlob('font');
  if (customFontFace) { try { document.fonts.delete(customFontFace); } catch { /* ignore */ } customFontFace = null; }
  if (!blob) return false;
  try { const face = new FontFace('Kuso Custom', await blob.arrayBuffer()); await face.load(); document.fonts.add(face); customFontFace = face; return true; } catch { return false; }
}
export async function saveCustomFont(file) {
  if (!file) return { ok: false, error: 'No file selected.' };
  if (file.size > 3 * 1024 * 1024) return { ok: false, error: 'That font file is larger than 3 MB.' };
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) return { ok: false, error: 'Use a .ttf, .otf, .woff or .woff2 file.' };
  try { const face = new FontFace('Kuso Probe', await file.arrayBuffer()); await face.load(); } catch { return { ok: false, error: 'That file could not be read as a font.' }; }
  await putBlob('font', file); await loadCustomFont(); return { ok: true };
}
export async function removeCustomFont() { await deleteBlob('font'); await loadCustomFont(); }
export function hasCustomFont() { return !!customFontFace; }

export function applyAppearance(a) {
  const root = document.documentElement;
  const theme = resolveTheme(a);
  applyTheme(root, theme, a.accent);
  const accentNow = a.accent || theme.accent;
  if (a.transparency !== null) { const rgb = hexToRgb(theme.bg); if (rgb) root.style.setProperty('--glass', `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a.transparency})`); }
  root.style.setProperty('--radius', a.radius + 'px'); root.style.setProperty('--radius-sm', Math.round(a.radius * 0.625) + 'px');
  const fam = a.font === 'local' ? `"${a.fontLocal}", system-ui, sans-serif` : a.font === 'upload' ? (customFontFace ? '"Kuso Custom", system-ui, sans-serif' : FONTS[0].css) : FONTS.find((f) => f.id === a.font).css;
  root.style.setProperty('--font', fam);
  const cur = cursorCss(a.cursor, accentNow); root.style.setProperty('--cursor', cur.base || 'auto'); root.style.setProperty('--cursor-pointer', cur.pointer || 'pointer'); root.dataset.cursor = a.cursor;
  const an = ANIMS.find((x) => x.id === a.anim); root.style.setProperty('--dur', String(an.dur)); root.style.setProperty('--ease', an.ease); root.dataset.anim = a.anim;
  let st = document.getElementById('kuso-custom-css'); if (!st) { st = document.createElement('style'); st.id = 'kuso-custom-css'; document.head.append(st); } st.textContent = a.customCss;
  root.style.setProperty('--scale', String(a.textScale / 100));
  root.dataset.motion = a.motion;
  const wall = document.getElementById('wall');
  const overlay = document.getElementById('wall-overlay');
  let url = '';
  const vid = a.wallpaper.type === 'builtin' ? VIDEO_WALLPAPERS[a.wallpaper.id] : null;
  if (vid) url = vid.poster;
  else if (a.wallpaper.type === 'builtin') url = `/wallpapers/${encodeURIComponent(a.wallpaper.id)}.svg`;
  else if (a.wallpaper.type === 'custom' && customUrl) url = customUrl;
    wall.style.backgroundImage = url ? `url("${url}")` : 'none';
  wall.style.filter = a.blur ? `blur(${a.blur}px)` : '';
  wall.style.transform = a.blur ? 'scale(1.06)' : '';
  const sc = applyScene(theme, a);
  // looping video wallpaper (muted, no controls); a still picture when motion is reduced
  let vEl = wall.querySelector('video');
  if (vid && a.motion !== 'reduce') {
    if (!vEl) { vEl = document.createElement('video'); Object.assign(vEl, { muted: true, loop: true, autoplay: true, playsInline: true, disablePictureInPicture: true }); vEl.setAttribute('muted', ''); vEl.setAttribute('aria-hidden', 'true'); vEl.tabIndex = -1; wall.append(vEl); }
    if (vEl.dataset.src !== vid.video) { vEl.dataset.src = vid.video; vEl.src = vid.video; vEl.poster = vid.poster; }
    vEl.play?.().catch(() => {});
  } else if (vEl) vEl.remove();
  const shown = (a.wallpaper.type !== 'none' && !!url) && !sc.backdrop;
  root.toggleAttribute('data-wall', shown);
  // with a wallpaper behind them, panels are see-through (the picture shows) unless the person set their own transparency
  root.style.setProperty('--panel-pct', String(a.transparency !== null ? Math.round(a.transparency * 100) : 46));
  wall.style.visibility = sc.backdrop ? 'hidden' : '';
  overlay.style.opacity = sc.backdrop ? '0' : String(overlayAlpha(a, theme));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.bg);
}

/** Validate, decode and downscale an uploaded image. Resolves { ok, blob } or { ok:false, error }. */
export async function processWallpaperFile(file, maxEdge = 1920) {
  if (!file) return { ok: false, error: 'No file selected.' };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: 'That image is larger than 25 MB. Choose a smaller one.' };
  if (file.type && !ACCEPTED.includes(file.type)) return { ok: false, error: `Unsupported format (${file.type || 'unknown'}). Use JPEG, PNG, WebP or GIF (a still frame is used).` };
  let bmp;
  try { bmp = await createImageBitmap(file); } catch {
    return { ok: false, error: 'This image could not be read. It may be corrupt or in a format your browser cannot decode (for example HEIC outside Safari).' };
  }
  const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale)); const hgt = Math.max(1, Math.round(bmp.height * scale));
  const c = document.createElement('canvas'); c.width = w; c.height = hgt;
  c.getContext('2d').drawImage(bmp, 0, 0, w, hgt);
  bmp.close?.();
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.86));
  if (!blob) return { ok: false, error: 'The image could not be converted. Try a smaller image.' };
  return { ok: true, blob, width: w, height: hgt };
}

export async function saveCustomWallpaper(blob) { const r = await putBlob('wallpaper', blob); await loadCustomWallpaper(); return r; }
export async function removeCustomWallpaper() { await deleteBlob('wallpaper'); await loadCustomWallpaper(); }
export function hasCustomWallpaper() { return !!customUrl; }
export function customWallpaperUrl() { return customUrl || ''; }
export async function wallpaperDataUrl() {
  const blob = await getBlob('wallpaper');
  if (!blob || blob.size > 4 * 1024 * 1024) return null;
  return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(blob); });
}
export async function importWallpaperDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(dataUrl) || dataUrl.length > 6 * 1024 * 1024) return false;
  const blob = await (await fetch(dataUrl)).blob();
  await saveCustomWallpaper(blob);
  return true;
}
