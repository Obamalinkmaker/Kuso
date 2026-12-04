// Hardening for the Wisp server that Scramjet tunnels through (the part that actually opens connections to other sites).
// Settings follow the wisp-js server options (https://www.npmjs.com/package/@mercuryworkshop/wisp-js). Unknown option names are
// ignored by wisp-js, so each one that matters is listed in README "Scramjet web proxy" as something to verify on your install.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function wispOptions(cfg) {
  const sj = cfg.scramjet;
  const o = {
    allow_udp_streams: false,          // TCP only
    allow_private_ips: false,          // no 10.x / 192.168.x / 169.254.x ...
    allow_loopback_ips: false,         // no localhost / 127.x: keeps the proxy away from Kuso itself and the host machine
    hostname_blacklist: sj.blockHosts.map((h) => new RegExp('(^|\\.)' + esc(h) + '$', 'i')),
  };
  if (sj.dns.length) o.dns_servers = sj.dns;   // empty list = use the system resolver
  return o;
}

/** `wisp` is the `server` export of @mercuryworkshop/wisp-js/server (a shared singleton, also used by the bootstrap package). */
export function hardenWisp(wisp, cfg) { Object.assign(wisp.options, wispOptions(cfg)); return wisp.options; }
