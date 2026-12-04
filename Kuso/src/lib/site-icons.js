// Real site icons without a third-party lookup: bundled brand marks for the built-in apps, otherwise the site's own
// /favicon.ico (the request goes only to the site the person is already saving or visiting). Falls back to the first letter.
import { h } from './dom.js';

const BUNDLED = {
  'youtube.com': 'youtube', 'youtu.be': 'youtube', 'soundcloud.com': 'soundcloud', 'tiktok.com': 'tiktok', 'instagram.com': 'instagram',
  'duckduckgo.com': 'duckduckgo-explore', 'reddit.com': 'reddit', 'x.com': 'x', 'twitter.com': 'x', 'twitch.tv': 'twitch', 'discord.com': 'discord', 'discord.gg': 'discord',
};
const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };

/** Image address for a page's icon, or '' for non-web addresses. */
export function siteIconUrl(url) {
  const host = hostOf(url); if (!host) return '';
  const key = Object.keys(BUNDLED).find((d) => host === d || host.endsWith('.' + d));
  if (key) return `/img/apps/${BUNDLED[key]}.svg`;
  try { const u = new URL(url); return /^https:$/.test(u.protocol) ? u.origin + '/favicon.ico' : ''; } catch { return ''; }
}

/** A small icon element: the site's icon, or its first letter if there is none or it fails to load. */
export function siteIcon(url, { label = '', size = 18, cls = 'site-ico' } = {}) {
  const letter = ((label || hostOf(url) || '?')[0] || '?').toUpperCase();
  const box = h('span', { class: cls, 'aria-hidden': 'true', style: { width: size + 'px', height: size + 'px' }, text: letter });
  const src = siteIconUrl(url);
  if (src) {
    const img = new Image(size, size); img.alt = ''; img.referrerPolicy = 'no-referrer';
    img.addEventListener('load', () => { if (img.naturalWidth > 1) { box.textContent = ''; box.append(img); box.classList.add('has-img'); } });
    img.src = src;
  }
  return box;
}
