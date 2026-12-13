// Persistent mini-player (shown on every page except Home, which has a compact player, and Music, which has the full one).
// It can be expanded into a larger player with seek, volume, shuffle/repeat and the next tracks in the queue.
import { h, clear } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { fmtTime } from '../lib/player.js';

let unsub = null;
export function renderMini(host, ctx, show) {
  if (unsub) { unsub(); unsub = null; }
  const p = ctx.player;
  if (!show || !p.current || !p.engaged) {
    host.hidden = true; host.classList.remove('expanded'); clear(host);
    if (show) unsub = p.subscribe(() => { if (p.current && p.engaged) renderMini(host, ctx, show); }); // appears as soon as you press play
    return;
  }
  host.hidden = false;
  let expanded = ctx.store.get('music.miniExpanded', false) === true;
  const art = h('img', { alt: '', width: 44, height: 44 });
  const title = h('b'); const sub = h('span', { class: 'muted small' });
  const bar = h('i'); const barWrap = h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Playback progress', 'aria-valuemin': 0, 'aria-valuemax': 100 }, bar);
  const prev = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous track', onClick: () => p.prev() }, icon('prev'));
  const play = h('button', { class: 'icon-btn', type: 'button', onClick: () => p.toggle() });
  const next = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next track', onClick: () => p.next() }, icon('next'));
  const open = h('a', { class: 'icon-btn', href: '#/music', 'aria-label': 'Open the music player' }, icon('music'));
  const expandBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-controls': 'miniplayer', onClick: () => { expanded = !expanded; ctx.store.set('music.miniExpanded', expanded); paintExpanded(); } });
  // expanded extras
  const seek = h('input', { type: 'range', min: 0, max: 100, step: 0.1, value: 0, 'aria-label': 'Seek' });
  let dragging = false;
  seek.addEventListener('input', () => { dragging = true; });
  seek.addEventListener('change', () => { p.seek(Number(seek.value)); dragging = false; });
  const vol = h('input', { type: 'range', min: 0, max: 1, step: 0.01, 'aria-label': 'Volume', onInput: (e) => p.setVolume(Number(e.target.value)) });
  const shuffle = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Shuffle', onClick: () => p.toggleShuffle() }, icon('shuffle'));
  const repeat = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Repeat', onClick: () => p.cycleRepeat() }, icon('repeat'));
  const upnext = h('ul', { class: 'list mini-next', 'aria-label': 'Up next' });
  const extras = h('div', { class: 'mini-extras stack' }, seek, h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, shuffle, repeat, icon('volume', 18), vol), upnext);
  clear(host).append(h('div', { class: 'mini-row' }, art, h('div', { class: 'info' }, title, sub, barWrap), prev, play, next, open, expandBtn), extras);

  function paintExpanded() {
    host.classList.toggle('expanded', expanded);
    extras.hidden = !expanded;
    clear(expandBtn).append(icon(expanded ? 'down' : 'up')); const l = expanded ? 'Collapse the player' : 'Expand the player'; expandBtn.setAttribute('aria-label', l); expandBtn.title = l; expandBtn.setAttribute('aria-expanded', String(expanded));
  }
  const paint = () => {
    const t = p.current; if (!t || !p.engaged) { host.hidden = true; return; }
    host.hidden = false;
    art.src = t.art || ''; art.style.visibility = t.art ? 'visible' : 'hidden';
    title.textContent = t.title;
    sub.textContent = p.state.status === 'error' ? p.state.error : p.state.error || `${t.artist || ''} · ${fmtTime(p.currentTime)} / ${fmtTime(p.duration)}`;
    const pct = p.duration ? (p.currentTime / p.duration) * 100 : 0;
    bar.style.width = pct + '%'; barWrap.setAttribute('aria-valuenow', Math.round(pct));
    const playing = p.state.status === 'playing' || p.state.status === 'loading' && !p.audio.paused;
    clear(play).append(icon(playing ? 'pause' : 'play')); play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    if (expanded) {
      const d = p.duration; seek.max = d || 1; seek.disabled = !d; if (!dragging) seek.value = p.currentTime;
      vol.value = p.state.muted ? 0 : p.state.volume;
      shuffle.classList.toggle('on', p.state.shuffle); shuffle.setAttribute('aria-pressed', String(p.state.shuffle)); shuffle.setAttribute('aria-label', 'Shuffle ' + (p.state.shuffle ? 'on' : 'off'));
      const r = p.queue.repeat; repeat.classList.toggle('on', r !== 'off'); repeat.setAttribute('aria-pressed', String(r !== 'off')); repeat.setAttribute('aria-label', 'Repeat: ' + r);
      const items = p.queue.items; const rest = items.slice(p.queue.index + 1, p.queue.index + 4);
      const sig = rest.map((x) => x.id).join('|'); if (upnext.dataset.sig !== sig) { upnext.dataset.sig = sig; clear(upnext).append(...(rest.length ? rest.map((x) => h('li', null, h('span', { class: 'grow', text: x.title }), h('span', { class: 'muted small', text: x.artist || '' }))) : [h('li', { class: 'muted', text: 'Nothing queued after this track.' })])); }
    }
  };
  paintExpanded(); paint();
  unsub = p.subscribe(paint);
}
