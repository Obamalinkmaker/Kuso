// SSRF / open-proxy guard. Pure functions, usable in Workers, browsers and Node.
// Limitation: Workers cannot resolve DNS before connecting, so a public hostname that
// resolves to a private address cannot be detected here. Cloudflare's network will not
// route Worker subrequests to private (RFC1918) ranges, which is the backstop for that case.

const BLOCKED_HOST_SUFFIXES = ['.local', '.localhost', '.internal', '.intranet', '.lan', '.home', '.corp', '.private', '.localdomain'];

/** Parse dotted/decimal/hex/octal IPv4 forms that URL parsers may normalise. Returns 4 octets or null. */
export function parseIPv4(host) {
  if (!/^[0-9a-fx.]+$/i.test(host)) return null;
  const parts = host.split('.');
  if (parts.length < 1 || parts.length > 4 || parts.some((p) => p === '')) return null;
  const nums = parts.map((p) => {
    if (/^0x[0-9a-f]+$/i.test(p)) return parseInt(p, 16);
    if (/^0[0-7]+$/.test(p)) return parseInt(p, 8);
    if (/^[0-9]+$/.test(p)) return parseInt(p, 10);
    return NaN;
  });
  if (nums.some((n) => Number.isNaN(n))) return null;
  let value;
  const last = nums[nums.length - 1];
  if (nums.slice(0, -1).some((n) => n > 255)) return null;
  const maxLast = 256 ** (5 - nums.length) - 1;
  if (last > maxLast) return null;
  value = last;
  nums.slice(0, -1).forEach((n, i) => { value += n * 256 ** (3 - i); });
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
}

export function isPrivateIPv4(o) {
  const [a, b, c] = o;
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

/** Expand an IPv6 literal (without brackets) to 8 hextets, or null if malformed. */
export function expandIPv6(host) {
  let h = host.toLowerCase();
  const zone = h.indexOf('%');
  if (zone !== -1) h = h.slice(0, zone);
  if (!/^[0-9a-f:.]+$/.test(h) || !h.includes(':')) return null;
  const v4 = h.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const o = parseIPv4(v4[1]);
    if (!o) return null;
    h = h.slice(0, -v4[1].length) + ((o[0] << 8) | o[1]).toString(16) + ':' + ((o[2] << 8) | o[3]).toString(16);
  }
  const dbl = h.split('::');
  if (dbl.length > 2) return null;
  const head = dbl[0] ? dbl[0].split(':') : [];
  const tail = dbl.length === 2 && dbl[1] ? dbl[1].split(':') : [];
  let groups;
  if (dbl.length === 2) {
    const fill = 8 - head.length - tail.length;
    if (fill < 1) return null;
    groups = [...head, ...Array(fill).fill('0'), ...tail];
  } else {
    groups = head;
  }
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}

export function isPrivateIPv6(g) {
  const allZeroUntil = (n) => g.slice(0, n).every((x) => x === 0);
  if (allZeroUntil(7) && (g[7] === 0 || g[7] === 1)) return true; // :: and ::1
  if (allZeroUntil(5) && (g[5] === 0xffff || g[5] === 0)) {
    // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible forms
    return isPrivateIPv4([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255]);
  }
  if (g[0] === 0x64 && g[1] === 0xff9b) return isPrivateIPv4([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255]); // NAT64
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local (deprecated)
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  if (g[0] === 0x2002) return isPrivateIPv4([g[1] >> 8, g[1] & 255, g[2] >> 8, g[2] & 255]); // 6to4
  return false;
}

/**
 * Validate an outbound URL. Returns { ok: true, url } or { ok: false, reason }.
 * opts: { allowlist: string[] (hostname suffixes), allowedPorts: number[] }
 */
export function validateTarget(input, opts = {}) {
  const allowedPorts = opts.allowedPorts || [80, 443];
  if (typeof input !== 'string' || input.length === 0) return { ok: false, reason: 'URL is required.' };
  if (input.length > 2048) return { ok: false, reason: 'URL is too long.' };
  if (/[\u0000-\u001f\u007f\s]/.test(input.trim())) return { ok: false, reason: 'URL contains invalid characters.' };
  let url;
  try { url = new URL(input.trim()); } catch { return { ok: false, reason: 'URL is not valid.' }; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, reason: 'Only http and https URLs are allowed.' };
  if (url.username || url.password) return { ok: false, reason: 'URLs with embedded credentials are not allowed.' };
  const port = url.port ? Number(url.port) : url.protocol === 'https:' ? 443 : 80;
  if (!allowedPorts.includes(port)) return { ok: false, reason: `Port ${port} is not allowed.` };

  let host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return { ok: false, reason: 'URL has no hostname.' };
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);

  if (host.includes(':')) {
    const g = expandIPv6(host);
    if (!g) return { ok: false, reason: 'IPv6 address is not valid.' };
    if (isPrivateIPv6(g)) return { ok: false, reason: 'Private or reserved addresses are not allowed.' };
  } else {
    const o = parseIPv4(host);
    if (o) {
      if (isPrivateIPv4(o)) return { ok: false, reason: 'Private or reserved addresses are not allowed.' };
    } else {
      if (host === 'localhost' || !host.includes('.')) return { ok: false, reason: 'Local or single-label hostnames are not allowed.' };
      if (BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) return { ok: false, reason: 'Internal hostnames are not allowed.' };
      if (/^(\d+|0x[0-9a-f]+)$/i.test(host.split('.').pop())) return { ok: false, reason: 'Numeric hostnames are not allowed.' };
    }
  }

  const allowlist = (opts.allowlist || []).map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (allowlist.length && !allowlist.some((a) => host === a || host.endsWith('.' + a))) {
    return { ok: false, reason: 'This host is not on the allowlist.' };
  }
  return { ok: true, url };
}
