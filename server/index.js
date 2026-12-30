import { hardenWisp } from './wisp.js';
import { createLegacyScramjet } from './scramjet-legacy.js';
import { createProxyExtras, withExtras } from './uv.js';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { restoreBackup, startBackup } from './services/backup.js';

const cfg = loadConfig();
let scramjet = null, wisp = null;
if (cfg.scramjet.enabled) {
  const want = cfg.scramjet.engine; const why = [];
  try { ({ server: wisp } = await import('@mercuryworkshop/wisp-js/server')); hardenWisp(wisp, cfg); } catch (e) { why.push('wisp hardening skipped: ' + (e.code === 'ERR_MODULE_NOT_FOUND' ? 'wisp-js not installed' : e.message)); }
  if (want !== 'legacy') {
    try { const { bootstrap } = await import('@mercuryworkshop/proxy-bootstrap'); scramjet = { engine: 'bootstrap', ...(await bootstrap({ transport: cfg.scramjet.transport })) }; }
    catch (e) { why.push('proxy-bootstrap: ' + (e.code === 'ERR_MODULE_NOT_FOUND' ? 'not installed' : e.message)); }
  }
  if (!scramjet && want !== 'bootstrap') {
    try {
      const [{ scramjetPath }, { libcurlPath }, { baremuxPath }] = await Promise.all([import('@mercuryworkshop/scramjet/path'), import('@mercuryworkshop/libcurl-transport'), import('@mercuryworkshop/bare-mux/node')]);
      if (!wisp) throw new Error('needs @mercuryworkshop/wisp-js');
      scramjet = createLegacyScramjet({ scramjetPath, libcurlPath, baremuxPath, wisp });
    } catch (e) { why.push('legacy engine: ' + (e.code === 'ERR_MODULE_NOT_FOUND' ? 'packages not installed' : e.message)); }
  }
  if (scramjet) { // Ultraviolet and the Epoxy transport (from Interstellar) are optional extras on top of whichever engine started
    const dir = async (name, key) => { try { const m = await import(name); return (m.default || m)[key] || m[key] || null; } catch { return null; } };
    const uvPath = await dir('@titaniumnetwork-dev/ultraviolet', 'uvPath');
    const epoxyPath = await dir('@mercuryworkshop/epoxy-transport', 'epoxyPath');
    const baremuxPath = await dir('@mercuryworkshop/bare-mux/node', 'baremuxPath');
    const extras = createProxyExtras({ uvPath, epoxyPath, baremuxPath });
    scramjet = withExtras(scramjet, extras);
    if (extras.uv || extras.epoxy) console.log(`Extra proxy options available: ${[extras.uv && 'Ultraviolet', extras.epoxy && 'Epoxy transport'].filter(Boolean).join(', ')}.`);
    if (!epoxyPath) console.warn('Epoxy transport assets were not detected. The installed package does not expose the path Kuso expects; Epoxy is reported unavailable rather than being treated as enabled.');
  }
  if (scramjet) console.log(`Scramjet web proxy enabled (${scramjet.engine} engine, ${cfg.scramjet.requireLogin ? 'login required' : 'OPEN TO EVERYONE'}${cfg.scramjet.origin ? ', separate origin ' + cfg.scramjet.origin : ''}).`);
  else { console.error('The web proxy is always on, but no Scramjet engine could start. Run `npm install` and check the messages below.'); why.forEach((w) => console.error('  - ' + w)); console.error('Kuso is running WITHOUT the web proxy until this is fixed (usually: run `npm install`, then restart).'); }
}
const restored = await restoreBackup(cfg); // brings accounts and chat back after the host wipes its disk
let backup = { status: () => ({ enabled: false }), stop: async () => {} };
const app = createApp(cfg, { scramjet, backupStatus: () => backup.status() });
backup = startBackup(cfg, app.db, restored);
app.server.listen(cfg.port, cfg.host, () => {
  console.log(`Kuso is running at http://localhost:${cfg.port}`);
  if (backup.status().enabled) console.log(`Database backup: on (private GitHub repo ${cfg.backup.repo}, every ${cfg.backup.intervalSec}s when something changed)`);
  console.log(`Database: ${cfg.dbPath}${app.applied.length ? ` (applied ${app.applied.join(', ')})` : ''}`);
  if (scramjet && !cfg.scramjet.requireLogin && !cfg.scramjet.origin && cfg.host !== '127.0.0.1' && cfg.host !== 'localhost') console.warn('[scramjet] Heads up: the web proxy is open to anyone who can reach this server and runs on the same origin as Kuso. For a public server set SCRAMJET_REQUIRE_LOGIN=true and ideally SCRAMJET_ORIGIN (see README).');
  });
const stop = () => { backup.stop().finally(() => app.close()).then(() => process.exit(0)); setTimeout(() => process.exit(0), 12000).unref(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
