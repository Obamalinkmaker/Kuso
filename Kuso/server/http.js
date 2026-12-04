// Small helpers shared by every route: JSON responses, body reading, rate limiting, cookies, origin checks.
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS, ...headers } });
}
export function fail(status, code, message, headers = {}) { return json({ ok: false, code, message }, status, headers); }

export class HttpError extends Error {
  constructor(status, code, message, headers) { super(message); this.status = status; this.code = code; this.headers = headers; }
}
export const httpError = (status, code, message, headers) => new HttpError(status, code, message, headers);

/** Read a JSON body with a hard size limit. Throws HttpError on bad input. */
export async function readJson(req, maxBytes = 65536) {
  const type = req.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw httpError(415, 'bad_request', 'Send JSON (Content-Type: application/json).');
  const reader = req.body?.getReader();
  if (!reader) throw httpError(400, 'bad_request', 'Missing request body.');
  const chunks = []; let size = 0;
  const slow = setTimeout(() => { reader.cancel().catch(() => {}); }, 15_000); // slow-drip bodies are cut off
  try { for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) { try { await reader.cancel(); } catch { /* ignore */ } throw httpError(413, 'too_large', 'Request body is too large.'); }
    chunks.push(value);
  } } finally { clearTimeout(slow); }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v;
  } catch { throw httpError(400, 'bad_request', 'The request body is not valid JSON.'); }
}

// ---- in-memory fixed-window rate limiter (per process; fine for a single free-tier instance) ----
const buckets = new Map();
export function rateLimit(key, limit, windowMs, now = Date.now()) {
  let b = buckets.get(key);
  if (!b || b.reset <= now) { b = { count: 0, reset: now + windowMs }; buckets.set(key, b); }
  b.count++;
  if (buckets.size > 5000 && (buckets.size % 500 === 0)) {
    for (const [k, v] of buckets) if (v.reset <= now) buckets.delete(k);
    while (buckets.size > 50000) buckets.delete(buckets.keys().next().value); // hard cap: drop the oldest keys
  }
  return b.count <= limit ? { ok: true } : { ok: false, retryAfter: Math.max(1, Math.ceil((b.reset - now) / 1000)) };
}
export function limitOrThrow(key, limit, windowMs, message = 'Too many requests. Try again shortly.') {
  const r = rateLimit(key, limit, windowMs);
  if (!r.ok) throw httpError(429, 'rate_limited', message, { 'Retry-After': String(r.retryAfter) });
}
export const resetRateLimits = () => buckets.clear();

// ---- cookies ----
export const COOKIE = 'kuso_session';
export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    const raw = part.slice(i + 1).trim(); let val = raw; try { val = decodeURIComponent(raw); } catch { /* keep the raw value: a bad cookie must never crash a request */ }
    out[part.slice(0, i).trim()] = val;
  }
  return out;
}
export function isHttps(req, cfg) {
  if (new URL(req.url).protocol === 'https:') return true;
  return cfg.trustProxy && (req.headers.get('x-forwarded-proto') || '').split(',')[0].trim() === 'https';
}
export function sessionCookie(value, maxAgeSec, req, cfg) {
  const secure = cfg.cookieSecure === 'true' || (cfg.cookieSecure === 'auto' && isHttps(req, cfg));
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`;
}

/** CSRF defence for state-changing requests: cookies are SameSite=Lax, JSON is required, and Origin (when sent) must match. */
export function checkOrigin(req, cfg) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  if (cfg.allowedOrigins.includes(origin)) return true;
  try {
    const o = new URL(origin);
    const host = (cfg.trustProxy && req.headers.get('x-forwarded-host')) || req.headers.get('host');
    return o.host === host;
  } catch { return false; }
}

export function corsHeaders(req, cfg) {
  const origin = req.headers.get('origin');
  if (!origin || !cfg.allowedOrigins.includes(origin)) return {};
  return { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
}
