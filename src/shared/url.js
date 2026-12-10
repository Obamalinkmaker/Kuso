// Address-bar input handling: distinguish a URL from a search query.

export const SEARCH_ENGINES = [
  // DuckDuckGo's plain-HTML page is first because it renders reliably through the web proxy (no scripts, no consent wall).
  { id: 'duckduckgo', name: 'DuckDuckGo', template: 'https://html.duckduckgo.com/html/?q=%s' },
  { id: 'duckduckgo-full', name: 'DuckDuckGo (full site)', template: 'https://duckduckgo.com/?q=%s' },
  { id: 'google', name: 'Google', template: 'https://www.google.com/search?q=%s' },
  { id: 'bing', name: 'Bing', template: 'https://www.bing.com/search?q=%s' },
  { id: 'brave', name: 'Brave Search', template: 'https://search.brave.com/search?q=%s' },
  { id: 'startpage', name: 'Startpage', template: 'https://www.startpage.com/do/search?q=%s' },
  { id: 'yahoo', name: 'Yahoo', template: 'https://search.yahoo.com/search?p=%s' },
  { id: 'ecosia', name: 'Ecosia', template: 'https://www.ecosia.org/search?q=%s' },
  { id: 'qwant', name: 'Qwant', template: 'https://www.qwant.com/?q=%s' },
  { id: 'yandex', name: 'Yandex', template: 'https://yandex.com/search/?text=%s' },
  { id: 'searxng', name: 'SearXNG', template: 'https://searx.be/search?q=%s' },
  { id: 'mojeek', name: 'Mojeek', template: 'https://www.mojeek.com/search?q=%s' },
  { id: 'kagi', name: 'Kagi', template: 'https://kagi.com/search?q=%s' },
  { id: 'youtube', name: 'YouTube', template: 'https://www.youtube.com/results?search_query=%s' },
  { id: 'wikipedia', name: 'Wikipedia', template: 'https://en.wikipedia.org/w/index.php?search=%s' },
  { id: 'github', name: 'GitHub', template: 'https://github.com/search?q=%s' },
  { id: 'reddit', name: 'Reddit', template: 'https://www.reddit.com/search/?q=%s' },
  { id: 'amazon', name: 'Amazon', template: 'https://www.amazon.com/s?k=%s' },
  { id: 'duckduckgo-lite', name: 'DuckDuckGo Lite', template: 'https://lite.duckduckgo.com/lite/?q=%s' },
  { id: 'google-images', name: 'Google Images', template: 'https://www.google.com/search?tbm=isch&q=%s' },
  { id: 'bing-images', name: 'Bing Images', template: 'https://www.bing.com/images/search?q=%s' },
  { id: 'google-scholar', name: 'Google Scholar', template: 'https://scholar.google.com/scholar?q=%s' },
  { id: 'swisscows', name: 'Swisscows', template: 'https://swisscows.com/en/web?query=%s' },
  { id: 'metager', name: 'MetaGer', template: 'https://metager.org/meta/meta.ger3?eingabe=%s' },
  { id: 'marginalia', name: 'Marginalia', template: 'https://search.marginalia.nu/search?query=%s' },
  { id: 'wolframalpha', name: 'Wolfram Alpha', template: 'https://www.wolframalpha.com/input?i=%s' },
  { id: 'archive', name: 'Internet Archive', template: 'https://archive.org/search?query=%s' },
  { id: 'stackoverflow', name: 'Stack Overflow', template: 'https://stackoverflow.com/search?q=%s' },
];

const HOSTLIKE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d{1,5})?(?:[/?#].*)?$/i;
const IPLIKE = /^\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?(?:[/?#].*)?$/;

/** True for http(s) URLs that parse and have a hostname. */
export function isHttpUrl(value) {
  try {
    const u = new URL(value);
    return (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname;
  } catch { return false; }
}

/** Build a search URL from a template containing %s. Falls back to DuckDuckGo if the template is unusable. */
export function buildSearchUrl(template, query) {
  const t = typeof template === 'string' && template.includes('%s') && isHttpUrl(template.replace('%s', 'x')) ? template : SEARCH_ENGINES[0].template;
  return t.replace('%s', encodeURIComponent(query));
}

/** Quick-search keywords: type `yt lofi beats` in the address bar to search YouTube directly. */
export const BUILTIN_SHORTCUTS = {
  yt: 'https://www.youtube.com/results?search_query=%s', w: 'https://en.wikipedia.org/w/index.php?search=%s', gh: 'https://github.com/search?q=%s',
  mdn: 'https://developer.mozilla.org/en-US/search?q=%s', maps: 'https://www.openstreetmap.org/search?query=%s', imdb: 'https://www.imdb.com/find/?q=%s',
  r: 'https://www.reddit.com/search/?q=%s', ddg: 'https://html.duckduckgo.com/html/?q=%s', amz: 'https://www.amazon.com/s?k=%s', so: 'https://stackoverflow.com/search?q=%s',
};

/** Classify address-bar text. Returns { type: 'url' | 'search' | 'empty', url }. `shortcuts` maps keyword -> template with %s. */
export function classifyInput(raw, searchTemplate, shortcuts = BUILTIN_SHORTCUTS) {
  const text = (raw ?? '').trim();
  if (!text) return { type: 'empty', url: '' };
  const sc = /^(\S{1,12})\s+(\S[\s\S]*)$/.exec(text);
  if (sc && Object.hasOwn(shortcuts, sc[1].toLowerCase()) && !/^[a-z][a-z0-9+.-]*:/i.test(sc[1])) {
    const tpl = shortcuts[sc[1].toLowerCase()];
    if (typeof tpl === 'string' && tpl.includes('%s') && isHttpUrl(tpl.replace('%s', 'x'))) return { type: 'search', url: buildSearchUrl(tpl, sc[2].trim()), shortcut: sc[1].toLowerCase() };
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    if (isHttpUrl(text)) return { type: 'url', url: new URL(text).href };
    return { type: 'search', url: buildSearchUrl(searchTemplate, text) }; // non-http schemes are never navigated
  }
  if (/\s/.test(text)) return { type: 'search', url: buildSearchUrl(searchTemplate, text) };
  if (/^localhost(?::\d+)?(?:[/?#].*)?$/i.test(text) || HOSTLIKE.test(text) || IPLIKE.test(text)) {
    const candidate = 'https://' + text;
    if (isHttpUrl(candidate)) return { type: 'url', url: new URL(candidate).href };
  }
  return { type: 'search', url: buildSearchUrl(searchTemplate, text) };
}

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

/** Hosts known to forbid framing (X-Frame-Options / CSP frame-ancestors). Used to skip a doomed embed attempt. */
export const NO_EMBED_HOSTS = [
  'youtube.com', 'youtu.be', 'instagram.com', 'tiktok.com', 'x.com', 'twitter.com', 'reddit.com', 'twitch.tv',
  'discord.com', 'discord.gg', 'google.com', 'facebook.com', 'github.com', 'duckduckgo.com', 'bing.com',
  'soundcloud.com', 'linkedin.com', 'netflix.com', 'amazon.com', 'xbox.com', 'geforcenow.com', 'luna.amazon.com',
  'boosteroid.com', 'brave.com', 'startpage.com',
];

export function canLikelyEmbed(url) {
  const h = hostOf(url);
  if (!h) return false;
  return !NO_EMBED_HOSTS.some((d) => h === d || h.endsWith('.' + d));
}

/**
 * Official embeddable players. Sites such as YouTube forbid framing their normal pages, but they publish
 * embed players for individual videos, tracks and streams. Returns the player URL, or null when the link
 * is not one of those (for example a home page), in which case the normal "open it normally" path applies.
 */
export function toEmbedUrl(url, parentHost = 'localhost') {
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  const seg = u.pathname.split('/').filter(Boolean);
  const id = /^[\w-]{6,20}$/;
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const v = u.searchParams.get('v');
    const list = u.searchParams.get('list');
    if (seg[0] === 'watch' && v && id.test(v)) return `https://www.youtube-nocookie.com/embed/${v}?rel=0`;
    if ((seg[0] === 'shorts' || seg[0] === 'embed' || seg[0] === 'live') && id.test(seg[1] || '')) return `https://www.youtube-nocookie.com/embed/${seg[1]}?rel=0`;
    if (seg[0] === 'playlist' && list && /^[\w-]{10,60}$/.test(list)) return `https://www.youtube-nocookie.com/embed/videoseries?list=${list}`;
    return null;
  }
  if (host === 'youtu.be' && id.test(seg[0] || '')) return `https://www.youtube-nocookie.com/embed/${seg[0]}?rel=0`;
  if (host === 'twitch.tv') {
    const parent = encodeURIComponent(parentHost);
    if (seg[0] === 'videos' && /^\d{4,12}$/.test(seg[1] || '')) return `https://player.twitch.tv/?video=v${seg[1]}&parent=${parent}&autoplay=false`;
    if (seg.length === 1 && /^\w{3,25}$/.test(seg[0]) && !['directory', 'downloads', 'jobs', 'settings', 'videos', 'login', 'signup'].includes(seg[0])) return `https://player.twitch.tv/?channel=${seg[0]}&parent=${parent}&autoplay=false`;
  }
  return null;
}
