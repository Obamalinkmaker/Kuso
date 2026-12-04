// Controller support via the Gamepad API: shows when a controller is connected and lets it move focus around Kuso's pages
// (D-pad or left stick = move, A = activate, B = back). Games in frames read the controller themselves.

/** Pick the neighbouring rectangle in a direction ('left'|'right'|'up'|'down'). rects: [{x,y,w,h}], returns an index or -1. */
export function pickNext(rects, from, dir) {
  const c = rects[from]; if (!c) return rects.length ? 0 : -1;
  const cx = c.x + c.w / 2; const cy = c.y + c.h / 2;
  let best = -1; let bestScore = Infinity;
  rects.forEach((r, i) => {
    if (i === from) return;
    const rx = r.x + r.w / 2; const ry = r.y + r.h / 2; const dx = rx - cx; const dy = ry - cy;
    const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy;
    if (along <= 1) return;
    const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
    const score = along + across * 2.2; // prefer targets that are straight ahead
    if (score < bestScore) { bestScore = score; best = i; }
  });
  return best;
}

export function createGamepad() {
  const listeners = new Set();
  let timer = 0; let nav = null; const held = new Map();
  const list = () => { try { return [...(navigator.getGamepads?.() || [])].filter((g) => g && g.connected); } catch { return []; } };
  const emit = () => listeners.forEach((f) => f(list()));
  const api = {
    supported: typeof navigator !== 'undefined' && !!navigator.getGamepads,
    connected: list,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** Start controller navigation inside `root`. Returns a stop function. */
    navigate(root, { onBack } = {}) {
      nav = { root, onBack };
      const focusables = () => [...root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]')].filter((e) => e.offsetParent !== null && !e.closest('[inert]') && e.getAttribute('tabindex') !== '-1');
      const press = (key, now, gap = 220) => { const t = held.get(key) || 0; if (now - t < gap) return false; held.set(key, now); return true; };
      const move = (dir) => {
        const els = focusables(); if (!els.length) return;
        const cur = els.indexOf(document.activeElement);
        const rects = els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
        const next = cur < 0 ? 0 : pickNext(rects, cur, dir);
        if (next >= 0) { els[next].focus({ preventScroll: false }); els[next].scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
      };
      const loop = () => {
        const pads = list();
        if (pads.length && nav) {
          const now = performance.now();
          for (const g of pads) {
            const b = (i) => !!g.buttons[i]?.pressed; const ax = g.axes[0] || 0; const ay = g.axes[1] || 0;
            if ((b(14) || ax < -0.6) && press('l', now)) move('left');
            else if ((b(15) || ax > 0.6) && press('r', now)) move('right');
            if ((b(12) || ay < -0.6) && press('u', now)) move('up');
            else if ((b(13) || ay > 0.6) && press('d', now)) move('down');
            if (b(0) && press('a', now, 400)) document.activeElement?.click?.();
            if (b(1) && press('b', now, 400)) nav.onBack?.();
          }
        }
        timer = requestAnimationFrame(loop);
      };
      timer = requestAnimationFrame(loop);
      return () => { cancelAnimationFrame(timer); nav = null; held.clear(); };
    },
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('gamepadconnected', emit);
    window.addEventListener('gamepaddisconnected', emit);
  }
  return api;
}
