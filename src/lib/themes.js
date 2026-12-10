// Thirty-one themes. Every theme defines its own background, surface, accent pair and text colour;
// borders, muted text and shadows are derived so contrast stays consistent. tests/themes.test.js
// enforces uniqueness and WCAG contrast for every theme.

export const FAMILIES = ['purple', 'pink', 'red', 'gray', 'black', 'blue', 'green'];

// [id, name, family, mode, background, surface, accent, accent2, text]
const RAW = [
  ['kuso-red', 'Kuso Red', 'red', 'dark', '#0e0b0c', '#171213', '#e5383b', '#ff6b4a', '#f5eeee'],
  ['kuso-ink', 'Kuso Ink', 'gray', 'dark', '#111315', '#191c1f', '#7fa6c9', '#7fa6c9', '#e6e8ea'],
  ['kuso-night', 'Kuso Night', 'purple', 'dark', '#12131c', '#1b1d2a', '#8b8fd6', '#8b8fd6', '#e6e7f0'],
  ['amethyst', 'Amethyst', 'purple', 'dark', '#17131d', '#221c2b', '#a98bd0', '#a98bd0', '#eee8f5'],
  ['violet-dusk', 'Violet Dusk', 'purple', 'dark', '#15162a', '#1f2038', '#8a86d8', '#7aa2d6', '#e8e8f5'],
  ['lavender-mist', 'Lavender Mist', 'purple', 'light', '#f3f1f8', '#ffffff', '#5b4aa8', '#3f5fa8', '#211e33'],
  ['grape-soda', 'Plum', 'purple', 'dark', '#1a1220', '#271b30', '#b07cc0', '#b07cc0', '#f3e9f6'],
  ['rose-quartz', 'Rose Quartz', 'pink', 'light', '#f8f1f3', '#ffffff', '#a63d5f', '#7a4a9a', '#33141f'],
  ['bubblegum', 'Blush', 'pink', 'dark', '#1e1417', '#2c1e23', '#d98aa3', '#c48fb0', '#f7e8ed'],
  ['sakura', 'Sakura', 'pink', 'light', '#faf3f5', '#ffffff', '#b04a6a', '#a8552e', '#3a1a26'],
  ['neon-pink', 'Raspberry', 'pink', 'dark', '#1a1015', '#27181f', '#d9577f', '#a36bc7', '#f6e6ec'],
  ['crimson', 'Crimson', 'red', 'dark', '#1a1113', '#271a1d', '#d9534f', '#d9863f', '#f6e9e9'],
  ['ember', 'Ember', 'red', 'dark', '#1b1410', '#2a201a', '#d98a4a', '#d9594f', '#f6ece2'],
  ['ruby', 'Ruby', 'red', 'light', '#f8f1f1', '#ffffff', '#a82e2e', '#8a2f5a', '#331414'],
  ['blood-moon', 'Maroon', 'red', 'dark', '#140c0d', '#211416', '#c9485b', '#d98a94', '#f4e6e7'],
  ['slate', 'Slate', 'gray', 'dark', '#12161b', '#1c2229', '#93a4b8', '#6fa3c8', '#e2e7ec'],
  ['graphite', 'Graphite', 'gray', 'dark', '#151515', '#202020', '#a1a1aa', '#c9a15a', '#ececec'],
  ['silver', 'Silver', 'gray', 'light', '#f1f3f6', '#ffffff', '#475569', '#0369a1', '#1b2330'],
  ['fog', 'Fog', 'gray', 'light', '#e9ecef', '#f8f9fa', '#4b5563', '#6d28d9', '#1f2933'],
  ['obsidian', 'Obsidian', 'black', 'dark', '#0a0a0a', '#141414', '#e5e5e5', '#a8a8c8', '#f2f2f2'],
  ['midnight', 'Midnight', 'black', 'dark', '#0d1119', '#161c28', '#7b8fd0', '#6aa5b8', '#e6e9f2'],
  ['void', 'Charcoal', 'black', 'dark', '#0c0c0c', '#161616', '#8fb58f', '#c4b27a', '#eaeaea'],
  ['ocean', 'Ocean', 'blue', 'dark', '#0d1a26', '#162a3b', '#4f9fc4', '#4fa89c', '#e3eef5'],
  ['sapphire', 'Sapphire', 'blue', 'dark', '#0f1730', '#18244a', '#6a8fdc', '#8a7fd0', '#e6ebf8'],
  ['arctic', 'Arctic', 'blue', 'light', '#eef6ff', '#ffffff', '#0369a1', '#0f766e', '#0c2238'],
  ['cobalt', 'Cobalt', 'blue', 'dark', '#0b1428', '#142342', '#4f7fd8', '#d4a24a', '#e5ecfa'],
  ['sky-day', 'Sky Day', 'blue', 'light', '#eaf2f8', '#ffffff', '#2b6a9a', '#6a4aa8', '#14283a'],
  ['forest', 'Forest', 'green', 'dark', '#0f1a13', '#182a1f', '#5fae7a', '#9bb85a', '#e6f1ea'],
  ['emerald', 'Emerald', 'green', 'dark', '#0c1a16', '#14281f', '#4aa88a', '#4a9ab0', '#e0f2ea'],
  ['mint', 'Mint', 'green', 'light', '#effcf6', '#ffffff', '#047857', '#0369a1', '#0b2e22'],
  ['matrix', 'Terminal', 'green', 'dark', '#0a0f0b', '#121a14', '#6fbf7f', '#a8c26a', '#dcebdc'],
  ['moss', 'Moss', 'green', 'dark', '#12150c', '#1d2312', '#a3b18a', '#dda15e', '#eef2e0'],
  ['synthwave', 'Dusk', 'purple', 'dark', '#17121f', '#231b2e', '#c77aa8', '#6aa8c8', '#f1e8f2'],
  ['cyberpunk', 'Brass', 'pink', 'dark', '#14140f', '#201f17', '#c9b04a', '#c9667a', '#f1efdc'],
  ['aurora-borealis', 'Northern', 'green', 'dark', '#0d1a1f', '#15282f', '#5cb89a', '#8f8fcc', '#e3f2ee'],
  ['deep-sea', 'Deep Sea', 'blue', 'dark', '#0a1520', '#122233', '#4aa9c4', '#5a86c8', '#e0eef5'],
  ['volcano', 'Volcano', 'red', 'dark', '#17100d', '#241915', '#d9663a', '#d9a03a', '#f5e8de'],
  ['galaxy', 'Galaxy', 'purple', 'dark', '#110e1c', '#1a1630', '#9b8ad0', '#c88aa8', '#ece8f6'],
  ['mint-fresh', 'Mint Fresh', 'green', 'light', '#effcf7', '#ffffff', '#0f766e', '#7c3aed', '#0b2e29'],
  ['cotton-candy', 'Cotton Candy', 'pink', 'light', '#f8f0f6', '#ffffff', '#9a3a8e', '#2f7aa8', '#331a38'],
];

export const DEFAULT_THEME = 'kuso-red';

// ---- colour maths -------------------------------------------------------------------------
export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}
export function mix(a, b, t) {
  const A = hexToRgb(a); const B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}
export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
export function readableOn(hex) {
  return contrast(hex, '#000000') >= contrast(hex, '#ffffff') ? '#000000' : '#ffffff';
}

// What makes a theme more than a palette. particles: snow | embers | petals | stars. decor: an illustration drawn behind the page.
// backdrop: the full-page background (replaces the wallpaper while the theme is active, unless the user turns that off).
export const SCENES = {}; // no theme carries a scene any more; particles are an optional extra chosen in Settings
export const PARTICLE_KINDS = [{ id: 'network', label: 'Connected dots' }, { id: 'snow', label: 'Snow' }, { id: 'embers', label: 'Embers' }, { id: 'petals', label: 'Petals' }, { id: 'stars', label: 'Stars' }, { id: 'leaves', label: 'Leaves' }, { id: 'bubbles', label: 'Bubbles' }, { id: 'rain', label: 'Neon rain' }, { id: 'matrix', label: 'Code rain' }, { id: 'fireflies', label: 'Fireflies' }];

export const THEMES = RAW.map(([id, name, family, mode, bg, surface, accent, accent2, text]) => ({ id, name, family, mode, bg, surface, accent, accent2, text, scene: SCENES[id] || null }));

// "My theme": colours picked in Settings. It is not part of THEMES (the built-in list); getTheme('custom') builds it from what was last set.
let MINE = null;
export const hexOk = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
/** Clean up a saved custom theme: valid hex colours only, readable text, a known particle type. Returns null when unusable. */
export function sanitizeMyTheme(m) {
  if (!m || typeof m !== 'object' || !hexOk(m.bg) || !hexOk(m.surface) || !hexOk(m.accent)) return null;
  const mode = luminance(m.bg) > 0.35 ? 'light' : 'dark';
  let text = hexOk(m.text) ? m.text : readableOn(m.bg);
  if (contrast(text, m.bg) < 4.5 || contrast(text, m.surface) < 4.5) text = readableOn(contrast(readableOn(m.bg), m.surface) >= 4.5 ? m.bg : m.surface);
  const kinds = PARTICLE_KINDS.map((k) => k.id);
  return { bg: m.bg.toLowerCase(), surface: m.surface.toLowerCase(), accent: m.accent.toLowerCase(), accent2: hexOk(m.accent2) ? m.accent2.toLowerCase() : m.accent.toLowerCase(), text, mode, particles: kinds.includes(m.particles) ? m.particles : 'none' };
}
export function setMyTheme(m) { MINE = sanitizeMyTheme(m); return MINE; }
export function getTheme(id) {
  if (id === 'custom' && MINE) return { id: 'custom', name: 'My theme', family: 'custom', ...MINE, scene: MINE.particles === 'none' ? null : { label: 'My theme', particles: MINE.particles, decor: null, buttons: null, backdrop: null } };
  return THEMES.find((t) => t.id === id) || THEMES.find((t) => t.id === DEFAULT_THEME);
}

/** Derive the CSS custom properties for a theme (optionally with a custom accent colour). */
export function themeVars(theme, customAccent) {
  const accent = customAccent && hexToRgb(customAccent) ? customAccent : theme.accent;
  const dark = theme.mode === 'dark';
  return {
    '--bg': theme.bg,
    '--surface': theme.surface,
    '--surface-2': mix(theme.surface, theme.text, dark ? 0.07 : 0.04),
    '--border': mix(theme.surface, theme.text, dark ? 0.16 : 0.18),
    '--text': theme.text,
    '--muted': mix(theme.text, theme.surface, dark ? 0.32 : 0.28),
    '--accent': accent,
    '--accent-2': theme.accent2,
    '--on-accent': readableOn(accent),
    '--danger': dark ? '#ff6b6b' : '#b91c1c',
    '--ok': dark ? '#4ade80' : '#15803d',
    '--shadow': dark ? 'rgba(0,0,0,.45)' : 'rgba(30,27,58,.16)',
    '--glass': dark ? 'rgba(10,13,28,.55)' : 'rgba(255,255,255,.62)',
    'color-scheme': theme.mode,
  };
}

export function applyTheme(el, theme, customAccent) {
  const vars = themeVars(theme, customAccent);
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  el.dataset.theme = theme.id;
  el.dataset.mode = theme.mode;
}
