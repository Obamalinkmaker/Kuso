// Bio markup (Discord-style) -> DOM. Nothing here ever uses innerHTML: text goes in as text nodes and every element is built by hand,
// so a bio can never run script or load anything from another site.
//   **bold**  *italic* or _italic_  __underline__  ~~strikethrough~~  [color=red]text[/color] (or [color=#ff7700])
//   links (https://…)  @username  :emoji:  and line breaks.
import { h } from './dom.js';
import { CUSTOM_EMOJIS, STANDARD_EMOJIS } from './emoji.js';

export const BIO_MAX = 500;
export const BIO_COLORS = { red: '#ff5d6c', orange: '#ff9f43', yellow: '#f5d142', green: '#4cd07d', teal: '#2ec4b6', blue: '#5aa9ff', purple: '#a98bff', pink: '#ff7ac6', gray: '#9aa3b2', white: '#ffffff' };
const COLOR_RE = /^\[color=(#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}|[a-z]{3,6})\]/;
const URL_RE = /^https?:\/\/[^\s<>"'`]+/i;
const MENTION_RE = /^@([A-Za-z0-9_.-]{1,24})/;
const EMOJI_RE = /^:([a-z0-9_]{2,30}):/;
const word = (c) => !!c && /[\p{L}\p{N}]/u.test(c);
const MAX_DEPTH = 6;

/** Number of characters as a person counts them (an emoji is one). */
export const bioLength = (s) => [...String(s)].length;
export const clampBio = (s) => [...String(s).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')].slice(0, BIO_MAX).join('');

function safeColor(v) { v = v.toLowerCase(); if (v.startsWith('#')) return v; return BIO_COLORS[v] || ''; }

function parse(s, depth) {
  const out = []; let buf = '';
  const flush = () => { if (buf) { out.push(document.createTextNode(buf)); buf = ''; } };
  const wrap = (tag, inner, attrs) => { flush(); out.push(h(tag, attrs || {}, ...parse(inner, depth + 1))); };
  let i = 0;
  while (i < s.length) {
    const c = s[i]; const rest = s.slice(i); let m;
    if (c === '\n') { flush(); out.push(h('br')); i++; continue; }
    if (depth < MAX_DEPTH) {
      if (rest.startsWith('**') && (m = s.indexOf('**', i + 2)) > i + 2) { wrap('strong', s.slice(i + 2, m)); i = m + 2; continue; }
      if (rest.startsWith('__') && (m = s.indexOf('__', i + 2)) > i + 2) { wrap('u', s.slice(i + 2, m)); i = m + 2; continue; }
      if (rest.startsWith('~~') && (m = s.indexOf('~~', i + 2)) > i + 2) { wrap('s', s.slice(i + 2, m)); i = m + 2; continue; }
      if (c === '*' && s[i + 1] !== '*' && s[i + 1] !== ' ' && (m = s.indexOf('*', i + 1)) > i + 1 && s[m + 1] !== '*') { wrap('em', s.slice(i + 1, m)); i = m + 1; continue; }
      if (c === '_' && s[i + 1] !== '_' && s[i + 1] !== ' ' && !word(s[i - 1]) && (m = s.indexOf('_', i + 1)) > i + 1 && !word(s[m + 1])) { wrap('em', s.slice(i + 1, m)); i = m + 1; continue; }
      if (c === '[' && (m = COLOR_RE.exec(rest))) {
        const close = s.indexOf('[/color]', i + m[0].length); const col = safeColor(m[1]);
        if (close > -1 && col) { wrap('span', s.slice(i + m[0].length, close), { class: 'bio-color', style: { color: col } }); i = close + 8; continue; }
      }
    }
    if (c === 'h' && (m = URL_RE.exec(rest)) && !word(s[i - 1])) {
      let url = m[0]; while (/[.,!?;:)\]}'"]$/.test(url)) url = url.slice(0, -1);
      let ok = ''; try { const u = new URL(url); if (/^https?:$/.test(u.protocol)) ok = u.href; } catch { /* not a link */ }
      if (ok) { flush(); out.push(h('a', { href: ok, class: 'bio-link', target: '_blank', rel: 'noopener noreferrer nofollow ugc', text: url.length > 60 ? url.slice(0, 57) + '…' : url })); i += url.length; continue; }
    }
    if (c === '@' && !word(s[i - 1]) && (m = MENTION_RE.exec(rest))) { const nm = m[1].replace(/[.-]+$/, ''); if (nm) { flush(); out.push(h('a', { href: '#/profile/' + encodeURIComponent(nm), class: 'bio-mention', text: '@' + nm })); i += nm.length + 1; continue; } }
    if (c === ':' && (m = EMOJI_RE.exec(rest))) {
      const n = m[1];
      if (CUSTOM_EMOJIS[n]) { flush(); out.push(h('img', { class: 'bio-emoji', src: CUSTOM_EMOJIS[n], alt: ':' + n + ':', title: ':' + n + ':', draggable: 'false' })); i += m[0].length; continue; }
      if (STANDARD_EMOJIS[n]) { buf += STANDARD_EMOJIS[n]; i += m[0].length; continue; }
    }
    buf += c; i++;
  }
  flush(); return out;
}

/** Builds the formatted bio as a <div>. */
export function renderBio(text, cls = 'bio') {
  const div = h('div', { class: cls });
  const t = clampBio(text);
  if (t) div.append(...parse(t, 0));
  return div;
}
