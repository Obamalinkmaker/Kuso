import { h, clear, toast, confirmDialog } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { Stopwatch, Timer, formatDuration, formatClock, formatDate } from '../lib/clock.js';
import { MAX_APPS } from '../lib/apps.js';
import { appTile, addAppTile } from './home.js';
import { calculate } from '../lib/calc.js';

let audioCtx;
function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach((t) => { const o = audioCtx.createOscillator(); const g = audioCtx.createGain(); o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(audioCtx.destination); o.start(audioCtx.currentTime + t); o.stop(audioCtx.currentTime + t + 0.15); });
  } catch { /* sound is optional */ }
}

function appsCard(ctx) {
  const grid = h('div', { class: 'apps-grid' });
  const paint = () => {
    clear(grid);
    const apps = ctx.apps.list();
    apps.forEach((a) => grid.append(appTile(ctx, a, { manage: true, rerender: paint })));
    if (apps.length < MAX_APPS) grid.append(addAppTile(ctx, paint));
    count.textContent = `${apps.length} of ${MAX_APPS} apps`;
  };
  const count = h('span', { class: 'muted small' });
  const card = h('section', { class: 'card stack', 'aria-label': 'Your apps' },
    h('div', { class: 'row between' }, h('h2', { style: { margin: 0 }, text: 'Your apps' }), count),
    h('p', { class: 'muted small', text: `The Quick Apps on your home page. You can keep up to ${MAX_APPS}: edit or remove any of them to make room for your own.` }), grid,
    h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onClick: async () => { if (await confirmDialog('Restore the nine default apps? Your custom apps will be removed.', 'Restore')) { ctx.apps.reset(); paint(); toast('Defaults restored'); } } }, 'Restore defaults')));
  paint();
  return card;
}

function clockCard() {
  const time = h('div', { class: 'timer-display', 'aria-label': 'Current time' }); const date = h('p', { class: 'muted', style: { textAlign: 'center', margin: 0 } });
  const tick = () => { const d = new Date(); time.textContent = formatClock(d, undefined); date.textContent = formatDate(d); };
  tick();
  const id = setInterval(tick, 1000);
  return { el: h('section', { class: 'card stack', 'aria-label': 'Clock' }, h('h2', { text: 'Clock' }), time, date), stop: () => clearInterval(id) };
}

function timerCard(ctx) {
  const timer = new Timer(undefined, ctx.store.get('tools.timer', null));
  const persist = () => ctx.store.set('tools.timer', timer.toJSON());
  const num = (label, max, v) => h('label', { class: 'field' }, label, h('input', { type: 'number', min: 0, max, step: 1, value: v, inputmode: 'numeric', 'aria-label': label }));
  const dur = timer.duration; const [ih, im, is] = [Math.floor(dur / 3600000), Math.floor(dur / 60000) % 60, Math.floor(dur / 1000) % 60];
  const H = num('Hours', 99, ih), M = num('Minutes', 59, im), S = num('Seconds', 59, is);
  const val = (f) => Math.max(0, Math.min(Number(f.querySelector('input').max), Math.floor(Number(f.querySelector('input').value) || 0)));
  const display = h('div', { class: 'timer-display', role: 'timer', 'aria-label': 'Time remaining' });
  const msg = h('p', { role: 'status', 'aria-live': 'assertive', style: { textAlign: 'center', minHeight: '1.4em', margin: 0, fontWeight: 700 } });
  const sound = h('input', { type: 'checkbox', id: 'tsound', checked: ctx.store.get('tools.timerSound', true) !== false, onChange: (e) => ctx.store.set('tools.timerSound', e.target.checked) });
  const startBtn = h('button', { class: 'btn primary', type: 'button' }); const resetBtn = h('button', { class: 'btn', type: 'button', onClick: () => { timer.reset(); notified = false; persist(); paint(); } }, 'Reset');
  const inputs = h('div', { class: 'row', style: { justifyContent: 'center', flexWrap: 'nowrap' } }, H, M, S);
  let notified = timer.done;
  startBtn.addEventListener('click', () => {
    if (timer.running) { timer.pause(); persist(); paint(); return; }
    if (!timer.duration || (timer.acc === 0 && !timer.startedAt)) {
      const ms = ((val(H) * 60 + val(M)) * 60 + val(S)) * 1000;
      if (ms <= 0) { msg.textContent = 'Set a time first.'; return; }
      try { timer.setDuration(ms); } catch { msg.textContent = 'That duration is too long.'; return; }
    }
    if (timer.done) { timer.reset(); }
    notified = false; msg.textContent = ''; if (ctx.store.get('tools.timerSound', true) !== false) { try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume?.(); } catch { /* optional */ } }
    timer.start(); persist(); paint();
  });
  function paint() {
    const started = timer.running || timer.acc > 0;
    display.textContent = formatDuration(started || timer.done ? timer.remaining() : ((val(H) * 60 + val(M)) * 60 + val(S)) * 1000);
    inputs.hidden = started && !timer.done; resetBtn.disabled = !started && !timer.done;
    clear(startBtn).append(icon(timer.running ? 'pause' : 'play', 18), timer.running ? 'Pause' : timer.acc > 0 && !timer.done ? 'Resume' : 'Start');
    if (timer.done) {
      msg.textContent = "Time's up!"; display.style.color = 'var(--danger)'; startBtn.disabled = false; clear(startBtn).append(icon('play', 18), 'Start again');
      if (!notified) { notified = true; if (ctx.store.get('tools.timerSound', true) !== false) beep(); navigator.vibrate?.([200, 100, 200]); persist(); }
    } else display.style.color = '';
  }
  [H, M, S].forEach((f) => f.querySelector('input').addEventListener('input', () => { if (!timer.running && !timer.acc) paint(); }));
  paint();
  const id = setInterval(() => { if (timer.running || timer.done) paint(); }, 200);
  return { el: h('section', { class: 'card stack', 'aria-label': 'Timer' }, h('h2', { text: 'Timer' }), display, inputs, msg, h('div', { class: 'row', style: { justifyContent: 'center' } }, startBtn, resetBtn), h('label', { class: 'row small' }, sound, 'Play a sound when time is up')), stop: () => clearInterval(id) };
}

function stopwatchCard(ctx) {
  const sw = new Stopwatch(undefined, ctx.store.get('tools.stopwatch', null));
  const persist = () => ctx.store.set('tools.stopwatch', sw.toJSON());
  const display = h('div', { class: 'timer-display', role: 'timer', 'aria-label': 'Elapsed time' });
  const laps = h('ol', { class: 'list', 'aria-label': 'Laps', style: { maxHeight: '180px', overflowY: 'auto' } });
  const startBtn = h('button', { class: 'btn primary', type: 'button', onClick: () => { if (sw.running) sw.pause(); else sw.start(); persist(); paint(); } });
  const lapBtn = h('button', { class: 'btn', type: 'button', onClick: () => { sw.lap(); persist(); paint(); } }, 'Lap');
  const resetBtn = h('button', { class: 'btn', type: 'button', onClick: () => { sw.reset(); persist(); paint(); } }, 'Reset');
  function paint() {
    display.textContent = formatDuration(sw.elapsed(), { centis: true });
    clear(startBtn).append(icon(sw.running ? 'pause' : 'play', 18), sw.running ? 'Pause' : sw.elapsed() > 0 ? 'Resume' : 'Start');
    lapBtn.disabled = !sw.running; resetBtn.disabled = sw.elapsed() === 0 && !sw.running;
    if (laps.childElementCount !== sw.laps.length) { clear(laps); [...sw.laps].reverse().forEach((l) => laps.append(h('li', null, h('b', { text: `Lap ${l.n}` }), h('span', { class: 'grow muted', text: formatDuration(l.split, { centis: true }) }), h('span', { text: formatDuration(l.total, { centis: true }) })))); }
  }
  paint();
  const id = setInterval(() => { if (sw.running) paint(); }, 50);
  return { el: h('section', { class: 'card stack', 'aria-label': 'Stopwatch' }, h('h2', { text: 'Stopwatch' }), display, h('div', { class: 'row', style: { justifyContent: 'center' } }, startBtn, lapBtn, resetBtn), laps), stop: () => clearInterval(id) };
}

function calculatorCard() {
  const out = h('output', { class: 'calc-out', id: 'calc-out', 'aria-live': 'polite', text: '0' });
  const input = h('input', { class: 'input', id: 'calc-in', placeholder: 'Type a sum, like 12*(3+4)', 'aria-label': 'Calculation', autocomplete: 'off', spellcheck: 'false' });
  const history = h('ul', { class: 'calc-history muted small' });
  const run = () => { const q = input.value.trim(); if (!q) return; try { const v = calculate(q); out.textContent = String(v); out.classList.remove('err'); history.prepend(h('li', { text: q + ' = ' + v })); while (history.children.length > 6) history.lastChild.remove(); input.value = String(v); } catch (e) { out.textContent = e.message; out.classList.add('err'); } };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') run(); });
  const keys = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '(', '+', ')', '^', '%', 'C'];
  const pad = h('div', { class: 'calc-pad' }, keys.map((k) => h('button', { class: 'btn sm', type: 'button', 'aria-label': k === 'C' ? 'Clear' : k, onClick: () => { if (k === 'C') { input.value = ''; out.textContent = '0'; } else { input.value += k; } input.focus(); } }, k)), h('button', { class: 'btn primary sm calc-eq', type: 'button', id: 'calc-eq', onClick: run }, '='));
  return h('section', { class: 'card stack', 'aria-label': 'Calculator', id: 'calculator' }, h('h2', { style: { margin: 0 }, text: 'Calculator' }), out, input, pad, history);
}

export async function render(root, ctx) {
  const clock = clockCard(); const timer = timerCard(ctx); const sw = stopwatchCard(ctx);
  root.append(h('h1', { text: 'Apps & Tools' }), appsCard(ctx),
    h('div', { class: 'tools-grid', style: { marginTop: '1rem' } }, clock.el, calculatorCard(), timer.el, sw.el));
  return () => { clock.stop(); timer.stop(); sw.stop(); };
}
