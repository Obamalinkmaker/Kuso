import { httpError } from '../http.js';

const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'private, max-age=600',
  // The page runs in an opaque origin whatever the iframe says: it cannot read Kuso's cookies or storage.
  'Content-Security-Policy': "sandbox allow-scripts allow-forms allow-pointer-lock allow-popups allow-popups-to-escape-sandbox allow-downloads; frame-ancestors 'self'",
};

/** GET /api/play?u=<catalogue address>: the page of a relay game, served as HTML. */
export async function handlePlay(req, ctx) {
  if (req.method !== 'GET') throw httpError(405, 'method_not_allowed', 'Use GET.');
  const u = new URL(req.url).searchParams.get('u') || '';
  if (!ctx.play.isAllowed(u)) throw httpError(404, 'not_found', 'That game is not in the catalogue.');
  let r; try { r = await ctx.play.fetchPage(u); } catch { throw httpError(502, 'upstream_error', 'The game\'s host could not be reached.'); }
  if (!r.ok) throw httpError(r.status === 404 ? 404 : r.status === 413 ? 413 : 502, 'upstream_error', r.status === 404 ? 'The game\'s page no longer exists on its host.' : 'The game\'s host returned an error (' + r.status + ').');
  return new Response(r.html, { status: 200, headers: HEADERS });
}
