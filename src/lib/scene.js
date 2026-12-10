// Optional particles (connected dots, snow, embers, petals, stars, leaves, bubbles) drawn on a canvas behind the page.
// Everything is drawn locally; nothing is loaded from the network. Particles pause when the tab is hidden,
// stop for "reduce motion", and are capped so they stay cheap. They are off unless the person picks one in Settings.
import { PARTICLE_KINDS } from './themes.js';

/** Particles stand still only when the person picks "Always reduce motion" in Settings. The device's reduced-motion flag is not used here
 *  (it made the particles look frozen for people who never knew it was on); it still governs page transitions in CSS. */
export function motionReduced(appearance) {
  return appearance?.motion === 'reduce';
}

/** Which particle kind to show: the user's choice, or the theme's own. */
export function chooseParticles(theme, fx) {
  if (fx === 'off') return null;
  if (PARTICLE_KINDS.some((k) => k.id === fx)) return fx;
  return 'network'; // the drifting-dots network by default; Settings can pick another kind or turn it off
}

// ---- particle engine -----------------------------------------------------------------------------------------------
const rand = (a, b) => a + Math.random() * (b - a);
const MAKERS = {
  snow: (w, h, y) => ({ x: rand(0, w), y: y ?? rand(0, h), r: rand(1, 3.4), vy: rand(22, 60), sway: rand(10, 30), ph: rand(0, 6.28), sp: rand(0.4, 1.2), a: rand(0.5, 0.95) }),
  embers: (w, h, y) => ({ x: rand(0, w), y: y ?? rand(0, h), r: rand(1, 2.8), vy: -rand(18, 55), sway: rand(6, 20), ph: rand(0, 6.28), sp: rand(0.5, 1.5), a: rand(0.4, 0.95) }),
  petals: (w, h, y) => ({ x: rand(0, w), y: y ?? rand(0, h), r: rand(3, 6), vy: rand(18, 40), sway: rand(20, 50), ph: rand(0, 6.28), sp: rand(0.4, 1), a: rand(0.5, 0.9), rot: rand(0, 6.28), vr: rand(-1.2, 1.2) }),
  leaves: (w, h, y) => ({ x: rand(0, w), y: y ?? rand(0, h), r: rand(5, 10), vy: rand(24, 55), sway: rand(30, 60), ph: rand(0, 6.28), sp: rand(0.4, 1), a: rand(0.75, 1), rot: rand(0, 6.28), vr: rand(-1.6, 1.6), c: LEAF_COLORS[Math.floor(rand(0, LEAF_COLORS.length))] }),
  bubbles: (w, h, y) => ({ x: rand(0, w), y: y ?? rand(0, h), r: rand(4, 13), vy: -rand(14, 38), sway: rand(8, 24), ph: rand(0, 6.28), sp: rand(0.5, 1.2), a: rand(0.5, 0.9) }),
  network: (w, h) => ({ x: rand(0, w), y: rand(0, h), vx: rand(-45, 45), vy: rand(-45, 45), r: rand(1.6, 3.2), a: rand(0.6, 1) }),
  rain: (w, h, y) => ({ x: rand(0, w), y: y ?? rand(0, h), r: rand(0.8, 1.6), len: rand(14, 34), vy: rand(380, 720), sway: 0, ph: 0, sp: 0, a: rand(0.35, 0.8), c: RAIN_COLORS[Math.floor(rand(0, RAIN_COLORS.length))] }),
  matrix: (w, h, y) => ({ x: Math.floor(rand(0, w) / 16) * 16, y: y ?? rand(0, h), r: 14, vy: rand(70, 190), sway: 0, ph: 0, sp: 0, a: rand(0.4, 0.95), ch: GLYPHS[Math.floor(rand(0, GLYPHS.length))], tick: 0 }),
  fireflies: (w, h) => ({ x: rand(0, w), y: rand(0, h), r: rand(1.6, 3.4), vx: rand(-16, 16), vy: rand(-12, 12), ph: rand(0, 6.28), sp: rand(0.6, 1.8), a: 0.9 }),
  stars: (w, h) => ({ x: rand(0, w), y: rand(0, h), r: rand(0.5, 1.7), vy: 0, sway: 0, ph: rand(0, 6.28), sp: rand(0.6, 2), a: rand(0.3, 0.9) }),
};
const RAIN_COLORS = ['#ff2e93', '#22d3ee', '#a78bfa'];
const GLYPHS = 'ｱｲｳｴｵｶｷｸｹｺ0123456789KUSO'.split('');
const LEAF_COLORS = ['#e2711d', '#c2401a', '#e8b02a', '#a8461e', '#d9a21b'];
const COUNT = { rain: 90, matrix: 70, fireflies: 46, network: 90,  snow: 110, embers: 60, petals: 36, stars: 90, leaves: 34, bubbles: 40 };

function drawOne(ctx, kind, p, t, accent) {
  if (kind === 'rain') { ctx.globalAlpha = p.a; ctx.strokeStyle = p.c; ctx.lineWidth = p.r; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 2, p.y - p.len); ctx.stroke(); return; }
  if (kind === 'matrix') { ctx.globalAlpha = p.a; ctx.fillStyle = accent || '#00ff66'; ctx.font = '14px monospace'; ctx.fillText(p.ch, p.x, p.y); ctx.globalAlpha = p.a * 0.35; for (let i = 1; i < 6; i++) ctx.fillText(GLYPHS[(i * 7 + Math.floor(p.x)) % GLYPHS.length], p.x, p.y - i * 16); return; }
  if (kind === 'fireflies') { const k = 0.5 + 0.5 * Math.sin(t * p.sp + p.ph); const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 6); g.addColorStop(0, 'rgba(253,240,130,' + (0.95 * k) + ')'); g.addColorStop(0.3, 'rgba(190,240,90,' + (0.45 * k) + ')'); g.addColorStop(1, 'rgba(190,240,90,0)'); ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 6, 0, 6.2832); ctx.fill(); return; }
  if (kind === 'snow') { ctx.globalAlpha = p.a; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); }
  else if (kind === 'embers') { const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4); g.addColorStop(0, 'rgba(255,200,90,' + p.a + ')'); g.addColorStop(0.35, 'rgba(255,122,0,' + p.a * 0.7 + ')'); g.addColorStop(1, 'rgba(255,80,0,0)'); ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 4, 0, 6.2832); ctx.fill(); }
  else if (kind === 'petals') { ctx.globalAlpha = p.a; ctx.fillStyle = '#ffb7d0'; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 6.2832); ctx.fill(); ctx.restore(); }
  else if (kind === 'leaves') { ctx.globalAlpha = p.a; ctx.fillStyle = p.c; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); const r = p.r; ctx.beginPath(); ctx.moveTo(0, -r); ctx.bezierCurveTo(r * 0.95, -r * 0.5, r * 0.95, r * 0.5, 0, r); ctx.bezierCurveTo(-r * 0.95, r * 0.5, -r * 0.95, -r * 0.5, 0, -r); ctx.fill(); ctx.strokeStyle = 'rgba(60,20,0,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(0, r); ctx.stroke(); ctx.restore(); }
  else if (kind === 'bubbles') { ctx.globalAlpha = p.a; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.22, 0, 6.2832); ctx.fill(); }
  else if (kind === 'stars') { ctx.globalAlpha = p.a * (0.55 + 0.45 * Math.sin(t * p.sp + p.ph)); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); }
}

const pointer = { x: -9999, y: -9999 };
globalThis.addEventListener?.('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; }, { passive: true });
globalThis.addEventListener?.('pointerleave', () => { pointer.x = pointer.y = -9999; });
const LINK = 130, GRAB = 170;

/** particles.js-style network: drifting dots joined by lines when close; the pointer pulls lines to nearby dots and nudges them away. */
function drawNetwork(ctx, parts, w, h, dt, accent, animate) {
  if (animate) for (const p of parts) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.x < 0 || p.x > w) p.vx *= -1; if (p.y < 0 || p.y > h) p.vy *= -1;
    const dx = p.x - pointer.x, dy = p.y - pointer.y, d2 = dx * dx + dy * dy;
    if (d2 < 100 * 100 && d2 > 1) { const d = Math.sqrt(d2), f = (100 - d) / 100 * 60 * dt; p.x += dx / d * f; p.y += dy / d * f; }
  }
  ctx.lineWidth = 1; ctx.strokeStyle = accent; ctx.fillStyle = accent;
  for (let i = 0; i < parts.length; i++) {
    const a = parts[i];
    for (let j = i + 1; j < parts.length; j++) { const b = parts[j]; const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy; if (d2 < LINK * LINK) { ctx.globalAlpha = (1 - Math.sqrt(d2) / LINK) * 0.8; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); } }
    const mx = a.x - pointer.x, my = a.y - pointer.y, md = Math.sqrt(mx * mx + my * my);
    if (md < GRAB) { ctx.globalAlpha = (1 - md / GRAB) * 0.8; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(pointer.x, pointer.y); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  for (const p of parts) { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill(); }
  ctx.globalAlpha = 1;
}

export function createParticles(canvas) {
  const ctx = canvas.getContext('2d');
  let kind = null, accent = '#8b5cf6', parts = [], raf = 0, last = 0, w = 0, h = 0, running = false, still = false;
  function size() { w = canvas.width = Math.max(1, innerWidth); h = canvas.height = Math.max(1, innerHeight); }
  function fill() { const n = Math.round(COUNT[kind] * Math.min(1, (w * h) / (1280 * 720)) ) || 20; parts = Array.from({ length: Math.max(18, Math.min(n, COUNT[kind])) }, () => MAKERS[kind](w, h)); }
  function frame(now) {
    raf = 0; if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; const t = now / 1000;
    ctx.clearRect(0, 0, w, h);
    if (kind === 'network') { drawNetwork(ctx, parts, w, h, dt, accent, true); raf = requestAnimationFrame(frame); return; }
    if (kind === 'fireflies') { for (const p of parts) { p.x += (p.vx + Math.sin(t * 0.7 + p.ph) * 14) * dt; p.y += (p.vy + Math.cos(t * 0.5 + p.ph) * 14) * dt; if (p.x < -20) p.x = w + 20; else if (p.x > w + 20) p.x = -20; if (p.y < -20) p.y = h + 20; else if (p.y > h + 20) p.y = -20; drawOne(ctx, kind, p, t, accent); } ctx.globalAlpha = 1; raf = requestAnimationFrame(frame); return; }
    for (const p of parts) {
      if (kind !== 'stars') {
        p.y += p.vy * dt; p.x += Math.sin(t * p.sp + p.ph) * p.sway * dt; if (p.rot !== undefined) p.rot += p.vr * dt;
        if (p.vy > 0 && p.y > h + (p.len || 0) + 8) Object.assign(p, MAKERS[kind](w, h, -8));
        if (p.vy < 0 && p.y < -8) Object.assign(p, MAKERS[kind](w, h, h + 8));
        if (p.x < -10) p.x = w + 10; else if (p.x > w + 10) p.x = -10;
      }
      drawOne(ctx, kind, p, t, accent);
    }
    ctx.globalAlpha = 1; raf = requestAnimationFrame(frame);
  }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  function start() { if (!kind || running || still) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  function paintStill() { ctx.clearRect(0, 0, w, h); if (kind === 'network') { drawNetwork(ctx, parts, w, h, 0, accent, false); return; } for (const p of parts) drawOne(ctx, kind, p, 1, accent); ctx.globalAlpha = 1; }
  addEventListener('resize', () => { if (!kind) return; size(); fill(); if (still) paintStill(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
  return {
    /** kind: snow|embers|petals|stars|null. reduced: draw one still frame instead of animating. */
    set(next, reduced, color) {
      stop(); if (color) accent = color; kind = next && MAKERS[next] ? next : null; still = !!reduced; canvas.hidden = !kind;
      if (!kind) { ctx.clearRect(0, 0, canvas.width, canvas.height); return; }
      size(); fill(); if (still) paintStill(); else start();
    },
    get kind() { return kind; },
  };
}

let engine = null;
export function applyScene(theme, appearance) {
  const root = document.documentElement;
  root.dataset.scene = ''; root.dataset.buttons = '';
  const canvas = document.getElementById('fx');
  if (canvas) {
    engine ||= createParticles(canvas);
    engine.set(chooseParticles(theme, appearance.fx), motionReduced(appearance), appearance.accent || theme.accent);
  }
  return { backdrop: false };
}
