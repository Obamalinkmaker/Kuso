// Page translation fallback for browsers without a built-in on-device translator.
// Text is only ever sent to the provider after the browser sends consent: true (it shows the user a disclosure first).
// Nothing is invented: if the provider cannot translate a piece of text, that piece is reported as failed and the page keeps its original.
import { json, httpError, readJson, limitOrThrow } from '../http.js';
import { LANG_CODES } from '../../src/shared/languages.js';

const MAX_TEXTS = 60, MAX_TEXT = 450, MAX_TOTAL = 9000;
const cache = new Map(); // "src|tgt|text" -> translation (small LRU so repeated headings do not use quota twice)
const remember = (k, v) => { cache.set(k, v); while (cache.size > 2000) cache.delete(cache.keys().next().value); };

export function providerInfo(cfg) {
  const t = cfg.translate;
  if (t.provider === 'none') return { provider: 'none', name: null, host: null };
  if (t.provider === 'libretranslate') { let host = ''; try { host = new URL(t.url).host; } catch { /* invalid */ } return { provider: 'libretranslate', name: 'LibreTranslate' + (host ? ` (${host})` : ''), host }; }
  return { provider: 'mymemory', name: 'MyMemory', host: 'api.mymemory.translated.net' };
}

async function viaMyMemory(cfg, fetchImpl, text, src, tgt, signal) {
  const u = new URL('https://api.mymemory.translated.net/get'); u.searchParams.set('q', text); u.searchParams.set('langpair', `${src === 'auto' ? 'Autodetect' : src}|${tgt}`);
  if (cfg.translate.email) u.searchParams.set('de', cfg.translate.email);
  const r = await fetchImpl(u, { signal, headers: { Accept: 'application/json' } });
  if (r.status === 429) throw new Error('quota');
  const d = await r.json().catch(() => null); const out = d?.responseData?.translatedText;
  if (!r.ok || !d || typeof out !== 'string' || (d.responseStatus && Number(d.responseStatus) !== 200) || /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID (SOURCE|TARGET)? ?LANGUAGE|PLEASE SELECT TWO DISTINCT/i.test(out)) throw new Error(/MYMEMORY WARNING/i.test(out || '') ? 'quota' : 'failed');
  return out;
}
async function viaLibre(cfg, fetchImpl, text, src, tgt, signal) {
  const r = await fetchImpl(cfg.translate.url.replace(/\/+$/, '') + '/translate', { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: text, source: src, target: tgt, format: 'text', ...(cfg.translate.key ? { api_key: cfg.translate.key } : {}) }) });
  if (r.status === 429) throw new Error('quota');
  const d = await r.json().catch(() => null); if (!r.ok || typeof d?.translatedText !== 'string') throw new Error('failed'); return d.translatedText;
}

export async function handleTranslate(req, ctx, path) {
  const info = providerInfo(ctx.cfg);
  if (path === '/api/translate/status' && req.method === 'GET') { limitOrThrow('tr:s:' + ctx.ip, 120, 60_000); return json({ ok: true, ...info, available: info.provider !== 'none', limits: { texts: MAX_TEXTS, chars: MAX_TEXT } }); }
  if (path !== '/api/translate' || req.method !== 'POST') throw httpError(404, 'not_found', 'Unknown translate route.');
  if (info.provider === 'none') throw httpError(503, 'unavailable', 'Server-side translation is turned off on this server.');
  limitOrThrow('tr:' + ctx.ip, 40, 60_000, 'Translating too fast. Wait a moment.');
  const b = await readJson(req, 200_000);
  if (b.consent !== true) throw httpError(403, 'consent_required', `Page text is only sent to ${info.name} with your permission.`);
  const src = b.source === 'auto' ? 'auto' : String(b.source || ''); const tgt = String(b.target || '');
  if (!LANG_CODES.has(tgt) || (src !== 'auto' && !LANG_CODES.has(src))) throw httpError(400, 'bad_language', 'That language is not supported.');
  if (src === tgt) throw httpError(400, 'same_language', 'The page is already in that language.');
  const texts = Array.isArray(b.texts) ? b.texts : []; if (!texts.length || texts.length > MAX_TEXTS || texts.some((t) => typeof t !== 'string')) throw httpError(400, 'bad_request', `Send 1 to ${MAX_TEXTS} strings.`);
  if (texts.some((t) => t.length > MAX_TEXT)) throw httpError(400, 'too_long', `Each piece of text can be at most ${MAX_TEXT} characters.`);
  if (texts.reduce((n, t) => n + t.length, 0) > MAX_TOTAL) throw httpError(413, 'too_large', 'That is too much text at once.');
  const fetchImpl = ctx.translateFetch || ctx.fetchImpl || fetch; const run = info.provider === 'libretranslate' ? viaLibre : viaMyMemory;
  const results = new Array(texts.length); let quota = false; let next = 0;
  const worker = async () => { for (;;) {
    const i = next++; if (i >= texts.length) return; const text = texts[i];
    if (!text.trim() || !/\p{L}/u.test(text)) { results[i] = { text }; continue; } // nothing to translate: numbers, punctuation
    const key = `${src}|${tgt}|${text}`; if (cache.has(key)) { results[i] = { text: cache.get(key) }; continue; }
    if (quota) { results[i] = { error: 'quota' }; continue; }
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 8000);
    try { const out = await run(ctx.cfg, fetchImpl, text, src, tgt, ctrl.signal); remember(key, out); results[i] = { text: out }; }
    catch (e) { if (e.message === 'quota') quota = true; results[i] = { error: e.message === 'quota' ? 'quota' : 'failed' }; }
    finally { clearTimeout(timer); }
  } };
  await Promise.all(Array.from({ length: 4 }, worker));
  return json({ ok: true, provider: info.name, results, quotaExceeded: quota });
}
