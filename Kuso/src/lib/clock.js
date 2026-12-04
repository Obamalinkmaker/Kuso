// Timer and stopwatch based on wall-clock timestamps, so they stay correct when a tab is throttled or suspended.

export function formatDuration(ms, { centis = false } = {}) {
  const neg = ms < 0;
  const total = Math.max(0, Math.floor(Math.abs(ms)));
  const cs = Math.floor((total % 1000) / 10);
  const s = Math.floor(total / 1000) % 60;
  const m = Math.floor(total / 60000) % 60;
  const h = Math.floor(total / 3600000);
  const p = (n) => String(n).padStart(2, '0');
  const base = `${h > 0 ? h + ':' : ''}${h > 0 ? p(m) : m}:${p(s)}`;
  return (neg ? '-' : '') + (centis ? `${base}.${p(cs)}` : base);
}

export function formatClock(date, hour12) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12 }).format(date);
}
export function formatDate(date) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(date);
}

export class Stopwatch {
  constructor(now = () => Date.now(), saved) {
    this.now = now;
    this.acc = saved?.acc || 0;
    this.startedAt = saved?.startedAt ?? null;
    this.laps = saved?.laps || [];
  }
  get running() { return this.startedAt !== null; }
  elapsed() { return this.acc + (this.running ? this.now() - this.startedAt : 0); }
  start() { if (!this.running) this.startedAt = this.now(); }
  pause() { if (this.running) { this.acc += this.now() - this.startedAt; this.startedAt = null; } }
  reset() { this.acc = 0; this.startedAt = null; this.laps = []; }
  lap() {
    if (!this.running) return null;
    const total = this.elapsed();
    const prev = this.laps.length ? this.laps[this.laps.length - 1].total : 0;
    const lap = { n: this.laps.length + 1, split: total - prev, total };
    this.laps.push(lap);
    return lap;
  }
  toJSON() { return { acc: this.acc, startedAt: this.startedAt, laps: this.laps }; }
}

export class Timer {
  constructor(now = () => Date.now(), saved) {
    this.now = now;
    this.duration = saved?.duration || 0;
    this.acc = saved?.acc || 0; // time already consumed
    this.startedAt = saved?.startedAt ?? null;
  }
  get running() { return this.startedAt !== null; }
  setDuration(ms) {
    if (!Number.isFinite(ms) || ms < 0 || ms > 99 * 3600000 + 59 * 60000 + 59000) throw new RangeError('Duration out of range.');
    this.duration = Math.floor(ms);
    this.acc = 0;
    this.startedAt = null;
  }
  remaining() { return Math.max(0, this.duration - this.acc - (this.running ? this.now() - this.startedAt : 0)); }
  get done() { return this.duration > 0 && this.remaining() === 0; }
  start() {
    if (this.duration <= 0 || this.done) return false;
    if (!this.running) this.startedAt = this.now();
    return true;
  }
  pause() { if (this.running) { this.acc += this.now() - this.startedAt; this.startedAt = null; } }
  reset() { this.acc = 0; this.startedAt = null; }
  toJSON() { return { duration: this.duration, acc: this.acc, startedAt: this.startedAt }; }
}
