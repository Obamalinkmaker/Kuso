// Quick Apps: exactly nine defaults; user can edit, remove and add (never more than nine in total).
import { isHttpUrl } from '../shared/url.js';

export const MAX_APPS = 12;

export const DEFAULT_APPS = [
  { id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com/', color: '#ff0033', icon: '/img/apps/youtube.svg' },
  { id: 'tiktok', name: 'TikTok', url: 'https://www.tiktok.com/', color: '#25f4ee', icon: '/img/apps/tiktok.svg' },
  { id: 'instagram', name: 'Instagram', url: 'https://www.instagram.com/', color: '#e1306c', icon: '/img/apps/instagram.svg' },
  { id: 'duckduckgo-explore', name: 'DuckDuckGo Explore', url: 'https://duckduckgo.com/', color: '#de5833', icon: '/img/apps/duckduckgo-explore.svg' },
  { id: 'reddit', name: 'Reddit', url: 'https://www.reddit.com/', color: '#ff4500', icon: '/img/apps/reddit.svg' },
  { id: 'x', name: 'X', url: 'https://x.com/', color: '#9ca3af', icon: '/img/apps/x.svg' },
  { id: 'twitch', name: 'Twitch', url: 'https://www.twitch.tv/', color: '#9146ff', icon: '/img/apps/twitch.svg' },
  { id: 'discord', name: 'Discord', url: 'https://discord.com/', color: '#5865f2', icon: '/img/apps/discord.svg' },
  { id: 'geforcenow', name: 'GeForce NOW', url: 'https://play.geforcenow.com/', color: '#76b900' },
];

export const DISCORD_INVITE = 'https://discord.gg/asNh54azaQ';

const norm = (url) => {
  try {
    const u = new URL(url);
    return (u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + u.search).toLowerCase();
  } catch { return url.toLowerCase(); }
};

/** Validate a candidate app. Returns { ok, error?, value? }. `ignoreId` lets an edit keep its own entry. */
export function validateApp(input, existing, ignoreId) {
  const name = String(input?.name ?? '').trim();
  let url = String(input?.url ?? '').trim();
  const icon = String(input?.icon ?? '').trim();
  if (!name) return { ok: false, error: 'Enter a name.' };
  if (name.length > 24) return { ok: false, error: 'Names can be up to 24 characters.' };
  if (url && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
  if (!isHttpUrl(url)) return { ok: false, error: 'Enter a valid http or https address.' };
  if (icon && !isHttpUrl(icon)) return { ok: false, error: 'The icon must be an http or https image address, or left empty.' };
  const href = new URL(url).href;
  for (const a of existing) {
    if (a.id === ignoreId) continue;
    if (a.name.toLowerCase() === name.toLowerCase()) return { ok: false, error: `You already have an app named "${a.name}".` };
    if (norm(a.url) === norm(href)) return { ok: false, error: `${a.name} already uses that address.` };
  }
  return { ok: true, value: { name, url: href, icon: icon || undefined } };
}

export function createAppsModel(store) {
  const KEY = 'apps';
  const load = () => {
    const saved = store.get(KEY, null);
    if (!Array.isArray(saved)) return DEFAULT_APPS.map((a) => ({ ...a }));
    const clean = saved.filter((a) => a && typeof a.id === 'string' && typeof a.name === 'string' && isHttpUrl(a.url)).slice(0, MAX_APPS);
    return clean;
  };
  return {
    list: load,
    get canAdd() { return load().length < MAX_APPS; },
    add(input) {
      const apps = load();
      if (apps.length >= MAX_APPS) return { ok: false, error: `You can have at most ${MAX_APPS} apps. Remove one first.` };
      const v = validateApp(input, apps);
      if (!v.ok) return v;
      const app = { id: 'custom-' + Math.random().toString(36).slice(2, 9), color: '#6366f1', ...v.value };
      store.set(KEY, [...apps, app]);
      return { ok: true, app };
    },
    edit(id, input) {
      const apps = load();
      const i = apps.findIndex((a) => a.id === id);
      if (i < 0) return { ok: false, error: 'That app no longer exists.' };
      const v = validateApp(input, apps, id);
      if (!v.ok) return v;
      apps[i] = { ...apps[i], ...v.value, icon: v.value.icon };
      store.set(KEY, apps);
      return { ok: true, app: apps[i] };
    },
    remove(id) {
      const apps = load();
      const next = apps.filter((a) => a.id !== id);
      if (next.length === apps.length) return { ok: false, error: 'That app no longer exists.' };
      store.set(KEY, next);
      return { ok: true };
    },
    reset() { store.remove(KEY); return load(); },
  };
}
