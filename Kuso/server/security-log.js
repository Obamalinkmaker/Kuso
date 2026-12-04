// Security event log: important events are kept in SQLite (the owner can see their own in Account) and printed for the operator.
const LOUD = new Set(['ip_banned', 'account_locked']);
export function createSecurityLog(db, { log = (...a) => console.warn(...a), keep = 5000 } = {}) {
  const ins = db.prepare('INSERT INTO security_events (at, kind, ip, owner, detail) VALUES (?, ?, ?, ?, ?)');
  let n = 0;
  return {
    log(kind, { ip = null, owner = null, detail = '' } = {}) {
      try {
        ins.run(Date.now(), String(kind).slice(0, 40), ip && String(ip).slice(0, 64), owner && String(owner).slice(0, 64), String(detail).slice(0, 300));
        if (++n % 200 === 0) db.prepare('DELETE FROM security_events WHERE id NOT IN (SELECT id FROM security_events ORDER BY id DESC LIMIT ?)').run(keep);
      } catch { /* logging must never break a request */ }
      if (LOUD.has(kind)) log(`[security] ${kind} ip=${ip || '-'} user=${owner || '-'} ${detail}`);
    },
    recent(owner, limit = 30) { return db.prepare('SELECT at, kind, ip, detail FROM security_events WHERE owner = ? ORDER BY id DESC LIMIT ?').all(owner, Math.min(100, limit)); },
  };
}
