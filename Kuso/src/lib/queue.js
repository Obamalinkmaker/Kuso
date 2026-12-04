// Playback queue and playlists (pure logic, independent of the audio element).

export function createQueue(rng = Math.random) {
  let items = [];
  let index = -1;
  let repeat = 'off'; // 'off' | 'all' | 'one'
  let shuffle = false;
  let played = new Set(); // tracks already heard in this shuffle round
  let history = []; // tracks heard before the current one (for Previous while shuffling)
  const q = {
    get items() { return items; },
    get index() { return index; },
    get repeat() { return repeat; },
    get current() { return items[index] ?? null; },
    get shuffle() { return shuffle; },
    setShuffle(on) { shuffle = !!on; played = new Set(items[index] ? [items[index]] : []); history = []; },
    setRepeat(mode) { if (['off', 'all', 'one'].includes(mode)) repeat = mode; },
    cycleRepeat() { repeat = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off'; return repeat; },
    set(list, start = 0) { items = [...list]; index = items.length ? Math.min(Math.max(0, start), items.length - 1) : -1; played = new Set(items[index] ? [items[index]] : []); history = []; return q.current; },
    add(track, playNext = false) {
      if (playNext && index >= 0) items.splice(index + 1, 0, track); else items.push(track);
      if (index < 0) index = 0;
    },
    remove(i) {
      if (i < 0 || i >= items.length) return false;
      items.splice(i, 1);
      if (!items.length) index = -1;
      else if (i < index) index--;
      else if (i === index) index = Math.min(index, items.length - 1);
      return true;
    },
    move(from, to) {
      if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return false;
      const cur = items[index];
      const [it] = items.splice(from, 1);
      items.splice(to, 0, it);
      index = items.indexOf(cur);
      return true;
    },
    jump(i) { if (i >= 0 && i < items.length) { if (items[index]) history.push(items[index]); index = i; played.add(items[index]); return q.current; } return null; },
    /** Advance. `auto` is true when a track ended by itself. Returns the new track or null when the queue is finished. */
    next(auto = false) {
      if (!items.length) return null;
      if (auto && repeat === 'one') return q.current;
      if (shuffle) {
        let pool = items.filter((t) => !played.has(t));
        if (!pool.length) { if (repeat !== 'all') return null; played = new Set(items[index] ? [items[index]] : []); pool = items.filter((t) => !played.has(t)); if (!pool.length) pool = [items[index]]; }
        if (items[index]) history.push(items[index]);
        const pick = pool[Math.floor(rng() * pool.length)]; played.add(pick); index = items.indexOf(pick); return q.current;
      }
      if (index + 1 < items.length) { index++; return q.current; }
      if (repeat === 'all') { index = 0; return q.current; }
      return null;
    },
    prev() {
      if (!items.length) return null;
      if (shuffle && history.length) { const t = history.pop(); const i = items.indexOf(t); if (i >= 0) { index = i; return q.current; } }
      if (index > 0) { index--; return q.current; }
      if (repeat === 'all') { index = items.length - 1; return q.current; }
      return q.current;
    },
  };
  return q;
}
