// Page translation. Pages in Kuso's frames can only be read when they are same-origin (Scramjet-proxied pages),
// so those are the pages that can be translated; anything else reports "unsupported" instead of pretending.
// Engines, in order: (1) the browser's own on-device Translator (nothing leaves the device), (2) the server provider (/api/translate),
// which sends page text to a third party and therefore only runs after the user agrees.
import { LANGUAGES, LANG_CODES, langName } from '../shared/languages.js';

export { LANGUAGES, langName };
export const MAX_CHARS = 12000; // per translation run: free providers have small daily quotas
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'SVG', 'CANVAS', 'KBD', 'SAMP']);
const BATCH_TEXTS = 25; const BATCH_CHARS = 3500;

/** Same-origin documents inside a frame (the frame's own, plus nested same-origin frames). Returns [] when the page is not readable. */
export function readableDocs(frame, depth = 0) {
  const out = [];
  try {
    const d = frame?.contentDocument;
    if (!d || !d.body) return out;
    out.push(d);
    if (depth < 3) for (const f of d.querySelectorAll('iframe,frame')) out.push(...readableDocs(f, depth + 1));
  } catch { /* cross-origin: not readable */ }
  return out;
}

export function collectNodes(docs, maxChars = MAX_CHARS) {
  const nodes = []; let chars = 0; let truncated = false;
  for (const d of docs) {
    const walker = d.createTreeWalker(d.body, 4 /* SHOW_TEXT */, {
      acceptNode(n) {
        const t = n.nodeValue; if (!t || t.trim().length < 2 || !/\p{L}/u.test(t)) return 2;
        for (let el = n.parentElement; el; el = el.parentElement) {
          if (SKIP.has(el.tagName.toUpperCase())) return 2;
          if (el.getAttribute('translate') === 'no' || el.classList.contains('notranslate') || el.isContentEditable) return 2;
        }
        return 1;
      },
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const len = n.nodeValue.length;
      if (len > 450) { /* split very long text nodes is not safe; leave them */ truncated = true; continue; }
      if (chars + len > maxChars) { truncated = true; return { nodes, chars, truncated }; }
      nodes.push({ node: n, orig: n.nodeValue }); chars += len;
    }
  }
  return { nodes, chars, truncated };
}

export function pageLanguage(docs) {
  for (const d of docs) { const l = (d.documentElement?.getAttribute('lang') || '').toLowerCase().split(/[-_]/)[0]; if (LANG_CODES.has(l)) return l; }
  return '';
}
export function defaultTarget(navLang = globalThis.navigator?.language || 'en') { const l = String(navLang).toLowerCase().split(/[-_]/)[0]; return LANG_CODES.has(l) ? l : 'en'; }

const within = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

export function createTranslator({ api = null } = {}) {
  const win = globalThis;
  async function onDeviceReady(source, target) {
    try {
      if (!win.Translator?.availability || !source) return false;
      const a = await within(win.Translator.availability({ sourceLanguage: source, targetLanguage: target }), 3000);
      return a === 'available'; // a language pack that still has to be downloaded is not used: it is large and needs a click
    } catch { return false; }
  }
  async function detect(docs, sample) {
    const fromAttr = pageLanguage(docs); if (fromAttr) return fromAttr;
    try {
      if (win.LanguageDetector?.create) {
        const det = await within(win.LanguageDetector.create(), 3000);
        const r = await within(det.detect(sample.slice(0, 600)), 3000);
        const top = r?.[0]; if (top && top.confidence > 0.6 && LANG_CODES.has(String(top.detectedLanguage).split('-')[0])) return String(top.detectedLanguage).split('-')[0];
      }
    } catch { /* fall through */ }
    return '';
  }
  async function status() {
    let server = { available: false, name: '' };
    try { const r = await api('/api/translate/status'); if (r.ok) server = { available: !!r.data.available, name: r.data.name || r.data.provider || 'the translation service' }; } catch { /* offline */ }
    return { onDevice: !!win.Translator?.create, server };
  }
  /**
   * Translate the text of `docs` into `target`. Returns a handle { restore(), language, engine, count, truncated, failed }.
   * `consented` must be true before any text is sent to the server provider. Throws Error with .code on a refusal.
   */
  async function translate(docs, target, { consented = false, onProgress = () => {}, signal } = {}) {
    if (!LANG_CODES.has(target)) throw Object.assign(new Error('That language is not supported.'), { code: 'bad_language' });
    const { nodes, chars, truncated } = collectNodes(docs);
    if (!nodes.length) throw Object.assign(new Error('There is no text on this page that can be translated.'), { code: 'no_text' });
    const source = await detect(docs, nodes.slice(0, 20).map((n) => n.orig).join(' '));
    if (source && source === target) throw Object.assign(new Error(`This page already looks to be in ${langName(target)}.`), { code: 'same_language' });
    let engine = 'server'; let translator = null;
    if (await onDeviceReady(source, target)) {
      try { translator = await within(win.Translator.create({ sourceLanguage: source, targetLanguage: target }), 5000); engine = 'device'; } catch { translator = null; }
    }
    if (engine === 'server' && !consented) throw Object.assign(new Error('Permission is needed before page text is sent to the translation service.'), { code: 'consent_required' });
    let done = 0; let failed = 0; let quota = false;
    onProgress({ done: 0, total: nodes.length, engine });
    const apply = (item, text) => { if (item.node.isConnected && typeof text === 'string' && text) { item.node.nodeValue = item.orig.match(/^\s*/)[0] + text.trim() + item.orig.match(/\s*$/)[0]; } };
    if (engine === 'device') {
      for (const item of nodes) {
        if (signal?.aborted) break;
        try { apply(item, await translator.translate(item.orig.trim())); } catch { failed++; }
        onProgress({ done: ++done, total: nodes.length, engine });
      }
    } else {
      const batches = []; let cur = []; let len = 0;
      for (const item of nodes) { if (cur.length >= BATCH_TEXTS || len + item.orig.length > BATCH_CHARS) { batches.push(cur); cur = []; len = 0; } cur.push(item); len += item.orig.length; }
      if (cur.length) batches.push(cur);
      for (const batch of batches) {
        if (signal?.aborted) break;
        const r = await api('/api/translate', { method: 'POST', timeout: 30000, body: { texts: batch.map((i) => i.orig.trim()), source: source || 'auto', target, consent: true } });
        if (!r.ok) { const err = Object.assign(new Error(r.message || 'Translation failed.'), { code: r.code || 'failed' }); if (!done) throw err; failed += batch.length; done += batch.length; onProgress({ done, total: nodes.length, engine }); continue; }
        if (r.data.quotaExceeded) quota = true;
        r.data.results.forEach((res, i) => { if (res && typeof res.text === 'string') apply(batch[i], res.text); else failed++; });
        done += batch.length; onProgress({ done, total: nodes.length, engine });
      }
    }
    const changed = nodes.filter((n) => n.node.nodeValue !== n.orig).length;
    if (!changed) throw Object.assign(new Error(quota ? 'The free translation service has reached its limit for now. Try again later.' : 'The page could not be translated.'), { code: quota ? 'quota' : 'failed' });
    return {
      language: target, engine, count: changed, total: nodes.length, truncated, failed, quota, chars,
      provider: engine === 'device' ? 'your browser' : undefined,
      restore() { for (const n of nodes) if (n.node.isConnected) n.node.nodeValue = n.orig; },
    };
  }
  return { status, translate };
}
