// Game history: every game you have played, how often, for how long, and when. Stored in your account data.
import { h, clear, confirmDialog, toast } from '../lib/dom.js';
import { icon } from '../lib/icons.js';

export const fmtTime = (s) => { s = Math.round(s || 0); if (s < 60) return s + 's'; const m = Math.floor(s / 60); if (m < 60) return m + ' min'; const hr = Math.floor(m / 60); return hr + ' h ' + String(m % 60).padStart(2, '0') + ' min'; };
const fmtWhen = (t) => { if (!t) return 'Earlier'; const d = Date.now() - t; if (d < 60e3) return 'Just now'; if (d < 3600e3) return Math.floor(d / 60e3) + ' min ago'; if (d < 86400e3) return Math.floor(d / 3600e3) + ' h ago'; return new Date(t).toLocaleDateString(); };

export async function render(root, ctx) {
  const gs = ctx.gameState; const byId = new Map(ctx.catalog.games.map((g) => [g.id, g]));
  const plays = gs.plays(), time = gs.time(), last = gs.lastPlayed();
  const ids = [...new Set([...Object.keys(plays), ...Object.keys(time)])].filter((id) => byId.has(id));
  let sort = 'recent';
  const body = h('tbody');
  const rows = () => ids.map((id) => ({ g: byId.get(id), n: plays[id] || 0, t: time[id] || 0, at: last[id] || 0 })).sort((a, b) => sort === 'time' ? b.t - a.t : sort === 'plays' ? b.n - a.n : (b.at - a.at) || (b.n - a.n));
  const paint = () => {
    clear(body);
    for (const r of rows()) body.append(h('tr', { 'data-game': r.g.id }, h('td', null, h('a', { href: '#/games/' + encodeURIComponent(r.g.id), text: r.g.title })), h('td', { text: String(r.n) }), h('td', { text: fmtTime(r.t) }), h('td', { class: 'muted', text: fmtWhen(r.at) }),
      h('td', null, h('a', { class: 'btn sm', href: '#/games/' + encodeURIComponent(r.g.id) }, icon('play', 14), 'Play'))));
  };
  const total = ids.reduce((a, id) => a + (time[id] || 0), 0); const count = ids.reduce((a, id) => a + (plays[id] || 0), 0);
  const sel = h('select', { id: 'history-sort', 'aria-label': 'Sort history', onChange: (e) => { sort = e.target.value; paint(); } },
    [['recent', 'Last played'], ['time', 'Most time'], ['plays', 'Most plays']].map(([v, l]) => h('option', { value: v, text: l })));
  root.append(h('div', { class: 'row between' }, h('h1', { text: 'Game history' }), h('a', { class: 'btn sm', href: '#/games' }, icon('back', 16), 'All games')),
    ids.length ? h('div', { class: 'card stack' },
      h('p', { id: 'history-summary', text: `${ids.length} game${ids.length === 1 ? '' : 's'} played, ${count} play${count === 1 ? '' : 's'}, ${fmtTime(total)} in total.` }),
      h('div', { class: 'row' }, h('label', { class: 'field' }, 'Sort by ', sel), h('span', { class: 'grow' }), h('button', { class: 'btn sm danger', type: 'button', id: 'history-clear', onClick: async () => { if (await confirmDialog('Clear your whole game history? Favourites and collections are kept.', 'Clear')) { gs.clearRecent(); toast('History cleared'); location.reload(); } } }, 'Clear history')),
      h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'table', style: { width: '100%' } }, h('thead', null, h('tr', null, ['Game', 'Plays', 'Time', 'Last played', ''].map((x) => h('th', { scope: 'col', text: x })))), body)),
      h('p', { class: 'muted small', text: 'Time counts only while a game is open and this tab is showing. It is kept in your account data and shared across your devices.' }))
      : h('div', { class: 'empty' }, h('h2', { text: 'Nothing here yet' }), h('p', { class: 'muted', text: 'Games you play will be listed here with how long you played.' }), h('a', { class: 'btn primary', href: '#/games' }, 'Find a game')));
  if (ids.length) paint();
}
