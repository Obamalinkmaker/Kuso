// Kuso Music: Audius-powered discovery + streaming, with favorites, history, playlists and a persistent queue.
// Layout: the player card (left) is always visible; the right column shows Discover / Search / Library / Originals / Queue
// and the artist, track and playlist pages (hash routes under #/music/...).
import { h, clear, toast, askForm, confirmDialog } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { api } from '../lib/api.js';
import { fmtTime } from '../lib/player.js';

const GENRES = ['', 'Electronic', 'Hip-Hop/Rap', 'Pop', 'Rock', 'Alternative', 'R&B/Soul', 'Dance', 'House', 'Lo-Fi', 'Ambient', 'Acoustic', 'Jazz', 'Classical', 'Metal', 'Country', 'Latin', 'Reggae'];
const TIMES = [['week', 'This week'], ['month', 'This month'], ['year', 'This year'], ['allTime', 'All time']];
const raw = (id) => String(id).replace(/^au:/, '');
const link = (href, ...kids) => h('a', { href }, ...kids);
const fmtCount = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n || 0));

export function render(root, ctx, parts = []) {
  const p = ctx.player; const M = ctx.music;
  const section = parts[0] || 'discover';
  let redraw = null; // re-paints the current right-hand page from cached data (favorites, playlists changed...)
  let alive = true; const cleanups = [];

  // ================= player card (always visible) =================
  const art = h('img', { class: 'now-art', alt: '', width: 340, height: 340, referrerpolicy: 'no-referrer', onError: () => { art.style.visibility = 'hidden'; } });
  const title = h('h1', { style: { marginBottom: '.1rem' } });
  const artist = h('p', { class: 'muted', style: { margin: 0 } });
  const status = h('p', { class: 'small', role: 'status', 'aria-live': 'polite', style: { minHeight: '1.4em' } });
  const seek = h('input', { type: 'range', min: 0, max: 100, step: 0.1, value: 0, 'aria-label': 'Seek' });
  const cur = h('span', { text: '0:00' }); const dur = h('span', { text: '0:00' });
  let dragging = false;
  seek.addEventListener('input', () => { dragging = true; cur.textContent = fmtTime(Number(seek.value)); });
  seek.addEventListener('change', () => { p.seek(Number(seek.value)); dragging = false; });
  const prevBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous track', onClick: () => p.prev() }, icon('prev', 22));
  const playBtn = h('button', { class: 'icon-btn play-btn', type: 'button', onClick: () => p.toggle() });
  const nextBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next track', onClick: () => p.next() }, icon('next', 22));
  const repeatBtn = h('button', { class: 'icon-btn', type: 'button', onClick: () => { const m = p.cycleRepeat(); toast('Repeat: ' + ({ off: 'off', all: 'all tracks', one: 'this track' })[m]); } });
  const shuffleBtn = h('button', { class: 'icon-btn', type: 'button', onClick: () => { const on = p.toggleShuffle(); toast('Shuffle ' + (on ? 'on' : 'off')); } }, icon('shuffle', 20));
  const likeBtn = h('button', { class: 'icon-btn fav-btn', type: 'button', onClick: () => { const t = p.current; if (t) toggleLike(t); } }, icon('heart', 20));
  const muteBtn = h('button', { class: 'icon-btn', type: 'button', onClick: () => p.toggleMute() });
  const vol = h('input', { type: 'range', min: 0, max: 1, step: 0.01, 'aria-label': 'Volume', onInput: (e) => p.setVolume(Number(e.target.value)) });
  const fileInput = h('input', { type: 'file', accept: 'audio/*', multiple: true, class: 'sr-only', id: 'music-files', onChange: (e) => {
    const r = p.addLocalFiles([...e.target.files]); e.target.value = '';
    if (r.added.length) toast(`Added ${r.added.length} file${r.added.length > 1 ? 's' : ''} to the queue (kept for this session only)`);
    if (r.rejected.length) toast(`Could not use: ${r.rejected.join(', ')}. Only audio your browser can play is supported.`, 'err');
  } });

  async function toggleLike(t) {
    const r = await M.toggleFavorite(t);
    if (!r.ok) toast(r.error, 'err'); else toast(r.on ? 'Added to favorites' : 'Removed from favorites');
  }
  function paintMeta() {
    const t = p.current;
    if (!t) { title.textContent = 'Nothing playing'; artist.textContent = 'Search for a song or pick something from Discover.'; art.style.visibility = 'hidden'; playBtn.disabled = true; clear(playBtn).append(icon('play', 26)); playBtn.setAttribute('aria-label', 'Play'); }
    else {
      title.textContent = t.title; clear(artist);
      if (t.artistId) artist.append(link('#/music/artist/' + encodeURIComponent(t.artistId), t.artist)); else artist.append(t.artist || '');
      if (t.source === 'builtin' && /^https:\/\//.test(t.sourceUrl || t.permalink || '')) artist.append(' · ', h('a', { href: t.sourceUrl || t.permalink, target: '_blank', rel: 'noopener noreferrer', title: t.license || '' }, 'Source'));
      if (t.source === 'audius' && t.permalink) artist.append(' · ', h('a', { href: t.permalink, target: '_blank', rel: 'noopener noreferrer' }, 'Audius'));
      art.style.visibility = t.art ? 'visible' : 'hidden'; if (t.art && art.getAttribute('src') !== t.art) art.src = t.art;
      playBtn.disabled = false;
      const playing = p.state.status === 'playing';
      clear(playBtn).append(icon(playing ? 'pause' : 'play', 26)); playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    }
    const label = { idle: 'Ready', loading: 'Loading…', playing: 'Playing', paused: 'Paused', error: 'Error' }[p.state.status];
    status.textContent = p.state.error || label; status.style.color = p.state.status === 'error' ? 'var(--danger)' : 'var(--muted)';
    prevBtn.disabled = nextBtn.disabled = !p.queue.items.length;
    const r = p.queue.repeat; clear(repeatBtn).append(icon('repeat', 20)); repeatBtn.setAttribute('aria-label', `Repeat: ${r}`); repeatBtn.setAttribute('aria-pressed', String(r !== 'off')); repeatBtn.classList.toggle('on', r !== 'off'); repeatBtn.title = `Repeat: ${r}`;
    if (r === 'one') repeatBtn.append(h('span', { class: 'small', style: { fontWeight: 800 }, text: '1' }));
    clear(muteBtn).append(icon(p.state.muted || p.state.volume === 0 ? 'mute' : 'volume', 20)); muteBtn.setAttribute('aria-label', p.state.muted ? 'Unmute' : 'Mute'); muteBtn.setAttribute('aria-pressed', String(p.state.muted));
    vol.value = p.state.muted ? 0 : p.state.volume;
    shuffleBtn.classList.toggle('on', p.state.shuffle); shuffleBtn.setAttribute('aria-pressed', String(p.state.shuffle)); shuffleBtn.setAttribute('aria-label', 'Shuffle ' + (p.state.shuffle ? 'on' : 'off')); shuffleBtn.title = shuffleBtn.getAttribute('aria-label');
    const fav = !!t && M.isFavorite(t.id); likeBtn.classList.toggle('on', fav); likeBtn.setAttribute('aria-pressed', String(fav)); likeBtn.setAttribute('aria-label', fav ? 'Remove from favorites' : 'Add to favorites'); likeBtn.disabled = !t || !!t.local;
  }
  function paintProgress() {
    const d = p.duration; seek.max = d || 1; seek.disabled = !d;
    if (!dragging) { seek.value = p.currentTime; cur.textContent = fmtTime(p.currentTime); }
    dur.textContent = fmtTime(d);
    seek.setAttribute('aria-valuetext', `${fmtTime(p.currentTime)} of ${fmtTime(d)}`);
  }
  const paintPlayer = () => { paintMeta(); paintProgress(); };

  // ================= shared building blocks =================
  const spinner = (label = 'Loading') => h('p', { class: 'empty' }, h('span', { class: 'spinner', role: 'status', 'aria-label': label }));
  const errorBox = (msg, retry) => h('div', { class: 'notice err', role: 'alert' }, h('b', { text: 'Something went wrong. ' }), msg, ' ', retry ? h('button', { class: 'btn sm', type: 'button', onClick: retry }, 'Try again') : null);
  const playable = (list) => list.filter((t) => t.file && t.streamable !== false);
  const guestNote = () => (M.signedIn ? null : h('div', { class: 'notice', role: 'note' }, 'You are not logged in, so your favorites and playlists are saved on this device only. ', h('a', { href: '#/account', text: 'Log in or create an account' }), ' to keep them across devices.'));

  function playFrom(list, track) {
    if (!track.file || track.streamable === false) { toast(track.unavailableReason || 'This track is not available for streaming.', 'err'); return; }
    const q = playable(list); p.playList(q, Math.max(0, q.findIndex((t) => t.id === track.id)));
  }
  function playAll(list, shuffle = false) {
    const q = playable(list); if (!q.length) { toast('None of these tracks can be streamed.', 'err'); return; }
    if (shuffle) p.playShuffled(q); else p.playList(q, 0);
  }
  async function addToPlaylistFlow(track, value) {
    if (value === '__new') {
      const v = await askForm({ title: 'New playlist', fields: [{ name: 'name', label: 'Name', maxlength: 60, required: true }], submitLabel: 'Create and add', validate: (x) => (x.name.trim() ? '' : 'Enter a name.') });
      if (!v) return;
      const c = await M.createPlaylist(v.name); if (!c.ok) return toast(c.error, 'err');
      const a = await M.addToPlaylist(c.playlist.id, track); toast(a.ok ? `Added to ${c.playlist.name}` : a.error, a.ok ? undefined : 'err'); return;
    }
    const pl = M.playlist(value); const a = await M.addToPlaylist(value, track);
    toast(a.ok ? (a.added ? `Added to ${pl?.name}` : 'Already in that playlist') : a.error, a.ok ? undefined : 'err');
  }

  function trackRow(t, list, { extra = [], showArt = true } = {}) {
    const ok = !!t.file && t.streamable !== false; const isCur = p.current?.id === t.id;
    const fav = M.isFavorite(t.id);
    const sel = h('select', { 'aria-label': `Add ${t.title} to a playlist`, style: { width: 'auto', minHeight: '36px', maxWidth: '8.5rem' }, onChange: (e) => { const v = e.target.value; e.target.value = ''; if (v) addToPlaylistFlow(t, v); } },
      h('option', { value: '', text: '+ Playlist' }), M.playlists().map((l) => h('option', { value: l.id, text: l.name })), h('option', { value: '__new', text: 'New playlist…' }));
    return h('li', { class: 'track-row' + (isCur ? ' current' : '') + (ok ? '' : ' unavailable'), style: ok ? {} : { opacity: .65 } },
      showArt ? (t.art ? h('img', { src: t.art, alt: '', width: 44, height: 44, loading: 'lazy', referrerpolicy: 'no-referrer', onError: (e) => { e.target.style.visibility = 'hidden'; } }) : h('span', { class: 'icon-btn', 'aria-hidden': 'true' }, icon('music', 18))) : null,
      h('span', { class: 'grow', style: { minWidth: 0 } },
        h('a', { href: '#/music/track/' + encodeURIComponent(t.id), style: { fontWeight: 700 }, text: t.title }), ' ',
        h('span', { class: 'muted small' }, t.artistId ? link('#/music/artist/' + encodeURIComponent(t.artistId), t.artist) : (t.artist || ''), t.duration ? ` · ${fmtTime(t.duration)}` : ''),
        ok ? null : h('span', { class: 'small', style: { display: 'block', color: 'var(--danger)' }, text: t.unavailableReason || 'Not available for streaming' })),
      h('button', { class: 'icon-btn', type: 'button', disabled: !ok || undefined, 'aria-label': `Play ${t.title}`, onClick: () => playFrom(list, t) }, icon('play', 16)),
      h('button', { class: 'icon-btn fav-btn' + (fav ? ' on' : ''), type: 'button', 'aria-pressed': String(fav), 'aria-label': `${fav ? 'Remove' : 'Add'} ${t.title} ${fav ? 'from' : 'to'} favorites`, onClick: () => toggleLike(t) }, icon('heart', 16)),
      h('button', { class: 'icon-btn', type: 'button', disabled: !ok || undefined, 'aria-label': `Add ${t.title} to the queue`, onClick: () => { p.enqueue(t); toast('Added to queue'); } }, icon('plus', 16)),
      sel, ...extra);
  }
  function trackList(tracks, { empty = 'Nothing here yet.', showActions = true } = {}) {
    if (!tracks.length) return h('p', { class: 'muted', text: empty });
    return h('div', { class: 'stack' },
      showActions ? h('div', { class: 'row' }, h('button', { class: 'btn sm', type: 'button', onClick: () => playAll(tracks) }, icon('play', 14), 'Play all'), h('button', { class: 'btn sm', type: 'button', onClick: () => playAll(tracks, true) }, icon('shuffle', 14), 'Shuffle')) : null,
      h('ul', { class: 'list' }, tracks.map((t) => trackRow(t, tracks))));
  }
  const artistCard = (a) => h('a', { class: 'card stack', href: '#/music/artist/' + encodeURIComponent(a.id), style: { textAlign: 'center', alignItems: 'center', padding: '.8rem', textDecoration: 'none', color: 'inherit' } },
    a.art ? h('img', { src: a.art, alt: '', width: 84, height: 84, loading: 'lazy', referrerpolicy: 'no-referrer', style: { borderRadius: '50%', objectFit: 'cover' } }) : h('span', { class: 'icon-btn' }, icon('user', 28)),
    h('b', { text: a.name }), h('span', { class: 'muted small', text: `${fmtCount(a.followers)} followers` }));
  const playlistCard = (pl) => h('a', { class: 'card stack', href: '#/music/playlist/' + encodeURIComponent(pl.id), style: { padding: '.8rem', textDecoration: 'none', color: 'inherit' } },
    pl.art ? h('img', { src: pl.art, alt: '', width: 140, height: 140, loading: 'lazy', referrerpolicy: 'no-referrer', style: { width: '100%', height: 'auto', aspectRatio: '1', objectFit: 'cover', borderRadius: '10px' } }) : h('span', { class: 'icon-btn' }, icon('music', 28)),
    h('b', { text: pl.name }), h('span', { class: 'muted small', text: `${pl.isAlbum ? 'Album' : 'Playlist'}${pl.owner ? ' · ' + pl.owner.name : ''}${pl.trackCount ? ' · ' + pl.trackCount + ' tracks' : ''}` }));
  const grid = (kids) => h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '.8rem' } }, kids);

  /** Fetch + draw helper: shows a spinner, an error with Retry, or the drawn content; `redraw` re-uses the fetched data. */
  function loader(host, fetcher, draw, { primary = true } = {}) {
    let data = null;
    const run = async () => {
      clear(host).append(spinner());
      const r = await fetcher(); if (!alive) return;
      if (!r.ok) { clear(host).append(errorBox(r.message, run)); if (primary) redraw = null; return; }
      data = r.data; const paint = () => { clear(host).append(draw(data)); }; if (primary) redraw = paint; paint();
    };
    run(); return run;
  }
  const get = (path) => api(path, { timeout: 20000 });

  // ================= pages =================
  const pages = {
    discover(host) {
      let genre = ctx.store.get('music.trendingGenre', ''); let time = ctx.store.get('music.trendingTime', 'week');
      const body = h('div', { class: 'stack' }); const plHost = h('div', { class: 'stack' });
      const genreSel = h('select', { 'aria-label': 'Genre', onChange: (e) => { genre = e.target.value; ctx.store.set('music.trendingGenre', genre); M.savePrefs({ trendingGenre: genre }); load(); } }, GENRES.map((g) => h('option', { value: g, text: g || 'All genres', selected: g === genre || undefined })));
      const timeSel = h('select', { 'aria-label': 'Time range', onChange: (e) => { time = e.target.value; ctx.store.set('music.trendingTime', time); M.savePrefs({ trendingTime: time }); load(); } }, TIMES.map(([v, l]) => h('option', { value: v, text: l, selected: v === time || undefined })));
      host.append(h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', { style: { margin: 0 }, text: 'Trending on Audius' }), h('div', { class: 'row' }, genreSel, timeSel)), body),
        h('section', { class: 'card stack' }, h('h2', { style: { margin: 0 }, text: 'Trending playlists' }), plHost));
      const load = () => { loader(body, () => get(`/api/music/trending?time=${encodeURIComponent(time)}&limit=30${genre ? '&genre=' + encodeURIComponent(genre) : ''}`), (d) => trackList(d.tracks, { empty: 'No trending tracks found for that filter.' })); };
      load();
      loader(plHost, () => get(`/api/music/trending/playlists?time=${encodeURIComponent(time === 'allTime' ? 'week' : time)}`), (d) => (d.playlists.length ? grid(d.playlists.map(playlistCard)) : h('p', { class: 'muted', text: 'No playlists to show right now.' })), { primary: false });
    },

    search(host) {
      const q = parts.slice(1).join('/'); let tab = 'tracks';
      if (!q) { host.append(h('p', { class: 'muted', text: 'Type a song, artist or playlist name above.' })); return; }
      const tabs = h('div', { class: 'tabs', role: 'tablist' }); const body = h('div');
      const cache = {};
      const paintTabs = () => { clear(tabs).append(...[['tracks', 'Songs'], ['artists', 'Artists'], ['playlists', 'Playlists']].map(([id, l]) => h('button', { class: 'tab-btn', type: 'button', role: 'tab', 'aria-selected': String(tab === id), onClick: () => { tab = id; paintTabs(); show(); } }, l))); };
      let tracksAll = []; let offset = 0; let more = true;
      async function show() {
        if (tab === 'tracks') {
          const wrap = h('div', { class: 'stack' }); const list = h('div'); const moreBtn = h('button', { class: 'btn', type: 'button', hidden: true, onClick: () => loadTracks() }, 'Load more');
          clear(body).append(wrap); wrap.append(list, moreBtn);
          const draw = () => { clear(list).append(trackList(tracksAll, { empty: `No songs found for "${q}".` })); moreBtn.hidden = !more || !tracksAll.length; };
          async function loadTracks() {
            moreBtn.disabled = true; if (!tracksAll.length) clear(list).append(spinner('Searching'));
            const r = await get(`/api/music/search?q=${encodeURIComponent(q)}&type=tracks&limit=30&offset=${offset}`); if (!alive) return;
            moreBtn.disabled = false;
            if (!r.ok) { clear(list).append(errorBox(r.message, () => loadTracks())); return; }
            tracksAll = [...tracksAll, ...r.data.tracks.filter((t) => !tracksAll.some((x) => x.id === t.id))]; offset += 30; more = r.data.tracks.length >= 30; draw();
          }
          redraw = draw;
          if (tracksAll.length) draw(); else loadTracks();
        } else {
          const kind = tab; const wrap = h('div'); clear(body).append(wrap); redraw = null;
          loader(wrap, async () => (cache[kind] ? { ok: true, data: cache[kind] } : get(`/api/music/search?q=${encodeURIComponent(q)}&type=${kind}&limit=24`).then((r) => { if (r.ok) cache[kind] = r.data; return r; })),
            (d) => { const items = d[kind]; if (!items.length) return h('p', { class: 'muted', text: `No ${kind} found for "${q}".` }); return grid(items.map(kind === 'artists' ? artistCard : playlistCard)); });
        }
      }
      host.append(h('h2', { text: `Results for "${q}"` }), tabs, body); paintTabs(); show();
    },

    artist(host) {
      const id = parts[1];
      const head = h('div'); const body = h('div');
      host.append(head, h('section', { class: 'card stack' }, h('h2', { style: { margin: 0 }, text: 'Tracks' }), body));
      loader(head, () => get(`/api/music/artists/${encodeURIComponent(id)}`), (d) => { const a = d.artist; return h('section', { class: 'card row', style: { alignItems: 'center', gap: '1rem' } },
        a.art ? h('img', { src: a.art, alt: '', width: 96, height: 96, referrerpolicy: 'no-referrer', style: { borderRadius: '50%', objectFit: 'cover' } }) : h('span', { class: 'icon-btn' }, icon('user', 32)),
        h('div', { class: 'grow' }, h('h1', { style: { margin: 0 }, text: a.name + (a.verified ? ' ✓' : '') }), h('p', { class: 'muted small', text: `@${a.handle} · ${fmtCount(a.followers)} followers · ${a.trackCount} tracks` }), a.bio ? h('p', { class: 'small', text: a.bio }) : null,
          a.permalink ? h('a', { class: 'small', href: a.permalink, target: '_blank', rel: 'noopener noreferrer' }, 'Open on Audius') : null)); }, { primary: false });
      loader(body, () => get(`/api/music/artists/${encodeURIComponent(id)}/tracks?limit=50`), (d) => trackList(d.tracks, { empty: 'This artist has no streamable tracks.' }));
    },

    track(host) {
      const id = parts[1].includes(':') ? parts[1] : 'au:' + parts[1];
      const box = h('div', { class: 'stack' }); host.append(box);
      loader(box, () => get(`/api/music/tracks/${encodeURIComponent(id)}`), (d) => {
        const t = d.track; const fav = M.isFavorite(t.id);
        const more = h('div'); if (t.artistId) get(`/api/music/artists/${encodeURIComponent(t.artistId)}/tracks?limit=12`).then((r) => { if (alive && r.ok) clear(more).append(h('h3', { text: `More from ${t.artist}` }), trackList(r.data.tracks.filter((x) => x.id !== t.id), { empty: 'No other tracks.', showActions: false })); });
        return h('div', { class: 'stack' }, h('section', { class: 'card row', style: { gap: '1rem', alignItems: 'flex-start' } },
          t.art ? h('img', { src: t.art, alt: '', width: 200, height: 200, referrerpolicy: 'no-referrer', style: { width: 'min(200px, 40%)', height: 'auto', aspectRatio: '1', objectFit: 'cover', borderRadius: '12px' } }) : h('span', { class: 'icon-btn' }, icon('music', 40)),
          h('div', { class: 'grow stack' }, h('h1', { style: { margin: 0 }, text: t.title }),
            h('p', { class: 'muted', style: { margin: 0 } }, t.artistId ? link('#/music/artist/' + encodeURIComponent(t.artistId), t.artist) : t.artist),
            h('p', { class: 'muted small', text: [t.genre, t.duration ? fmtTime(t.duration) : '', t.plays ? `${fmtCount(t.plays)} plays` : ''].filter(Boolean).join(' · ') }),
            t.streamable ? null : h('p', { class: 'small', style: { color: 'var(--danger)' }, text: t.unavailableReason }),
            h('div', { class: 'row' },
              h('button', { class: 'btn primary', type: 'button', disabled: !t.streamable || undefined, onClick: () => playFrom([t], t) }, icon('play', 16), 'Play'),
              h('button', { class: 'btn' + (fav ? ' on' : ''), type: 'button', 'aria-pressed': String(fav), onClick: () => toggleLike(t) }, icon('heart', 16), fav ? 'Favorited' : 'Favorite'),
              h('button', { class: 'btn', type: 'button', disabled: !t.streamable || undefined, onClick: () => { p.enqueue(t); toast('Added to queue'); } }, icon('plus', 16), 'Queue'),
              h('select', { 'aria-label': 'Add to a playlist', style: { width: 'auto' }, onChange: (e) => { const v = e.target.value; e.target.value = ''; if (v) addToPlaylistFlow(t, v); } }, h('option', { value: '', text: '+ Playlist' }), M.playlists().map((l) => h('option', { value: l.id, text: l.name })), h('option', { value: '__new', text: 'New playlist…' }))),
            t.permalink ? h('a', { class: 'small', href: t.permalink, target: '_blank', rel: 'noopener noreferrer' }, 'Open on Audius') : null)),
          h('section', { class: 'card stack' }, more));
      });
    },

    playlist(host) {
      const id = parts[1]; const box = h('div', { class: 'stack' }); host.append(box);
      loader(box, async () => { const [a, b] = await Promise.all([get(`/api/music/playlists/${encodeURIComponent(id)}`), get(`/api/music/playlists/${encodeURIComponent(id)}/tracks`)]); return a.ok && b.ok ? { ok: true, data: { playlist: a.data.playlist, tracks: b.data.tracks } } : (a.ok ? b : a); }, (d) => {
        const pl = d.playlist;
        return h('div', { class: 'stack' }, h('section', { class: 'card row', style: { gap: '1rem', alignItems: 'center' } },
          pl.art ? h('img', { src: pl.art, alt: '', width: 140, height: 140, referrerpolicy: 'no-referrer', style: { borderRadius: '12px', objectFit: 'cover' } }) : null,
          h('div', { class: 'grow stack' }, h('h1', { style: { margin: 0 }, text: pl.name }), h('p', { class: 'muted small', text: `${pl.isAlbum ? 'Album' : 'Playlist'}${pl.owner ? ' by ' + pl.owner.name : ''} · ${d.tracks.length} tracks` }), pl.description ? h('p', { class: 'small', text: pl.description }) : null,
            h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onClick: () => playAll(d.tracks) }, icon('play', 16), 'Play'),
              h('button', { class: 'btn', type: 'button', onClick: async () => {
                const c = await M.createPlaylist(pl.name.slice(0, 60)); const target = c.ok ? c.playlist : M.playlists().find((x) => x.name.toLowerCase() === pl.name.slice(0, 60).toLowerCase());
                if (!target) return toast(c.error, 'err');
                const a = await M.addToPlaylist(target.id, playable(d.tracks)); toast(a.ok ? `Saved ${a.added} tracks to "${target.name}"` : a.error, a.ok ? undefined : 'err');
              } }, icon('plus', 16), 'Save to my playlists')))),
          h('section', { class: 'card stack' }, trackList(d.tracks, { empty: 'This playlist has no streamable tracks.' })));
      });
    },

    library(host) {
      const favH = h('div'); const recH = h('div'); const plH = h('div', { class: 'stack' });
      const paint = () => {
        clear(favH).append(trackList(M.favorites(), { empty: 'Tap the heart on any track to keep it here.' }));
        clear(recH).append(trackList(M.recent(), { empty: 'Tracks you play will show up here.' }));
        clear(plH);
        if (!M.playlists().length) plH.append(h('p', { class: 'muted', text: 'No playlists yet. Create one, or use "+ Playlist" next to any track.' }));
        M.playlists().forEach((l) => plH.append(h('div', { class: 'card stack', style: { padding: '.8rem' } },
          h('div', { class: 'row between' }, h('h3', { style: { margin: 0 }, text: `${l.name} (${l.tracks.length})` }),
            h('div', { class: 'row' },
              h('button', { class: 'btn sm', type: 'button', disabled: !playable(l.tracks).length || undefined, onClick: () => playAll(l.tracks) }, icon('play', 14), 'Play'),
              h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Rename playlist ${l.name}`, onClick: async () => { const v = await askForm({ title: 'Rename playlist', fields: [{ name: 'name', label: 'Name', value: l.name, maxlength: 60, required: true }], submitLabel: 'Save' }); if (v) { const r = await M.renamePlaylist(l.id, v.name); if (!r.ok) toast(r.error, 'err'); } } }, icon('edit', 16)),
              h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Delete playlist ${l.name}`, onClick: async () => { if (await confirmDialog(`Delete the playlist "${l.name}"?`, 'Delete')) { const r = await M.deletePlaylist(l.id); if (!r.ok) toast(r.error, 'err'); } } }, icon('trash', 16)))),
          l.tracks.length ? h('ul', { class: 'list' }, l.tracks.map((t, i) => trackRow(t, l.tracks, { extra: [
            h('button', { class: 'icon-btn', type: 'button', disabled: i === 0 || undefined, 'aria-label': `Move ${t.title} up`, onClick: async () => { const r = await M.moveInPlaylist(l.id, i, i - 1); if (!r.ok) toast(r.error, 'err'); } }, icon('up', 16)),
            h('button', { class: 'icon-btn', type: 'button', disabled: i === l.tracks.length - 1 || undefined, 'aria-label': `Move ${t.title} down`, onClick: async () => { const r = await M.moveInPlaylist(l.id, i, i + 1); if (!r.ok) toast(r.error, 'err'); } }, icon('down', 16)),
            h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Remove ${t.title} from ${l.name}`, onClick: async () => { const r = await M.removeFromPlaylist(l.id, t.id); if (!r.ok) toast(r.error, 'err'); } }, icon('close', 16))] }))) : h('p', { class: 'muted small', text: 'Empty. Use "+ Playlist" next to a track.' }))));
      };
      host.append(guestNote(),
        h('section', { class: 'card stack' }, h('h2', { style: { margin: 0 }, text: 'Favorites' }), favH),
        h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', { style: { margin: 0 }, text: 'Recently played' }), h('button', { class: 'btn sm', type: 'button', onClick: () => M.clearRecent() }, 'Clear')), recH),
        h('section', { class: 'card stack' }, h('div', { class: 'row between' }, h('h2', { style: { margin: 0 }, text: 'My playlists' }),
          h('button', { class: 'btn sm', type: 'button', onClick: async () => {
            const v = await askForm({ title: 'New playlist', fields: [{ name: 'name', label: 'Name', maxlength: 60, required: true }], submitLabel: 'Create', validate: (x) => { const t = x.name.trim(); if (!t) return 'Enter a name.'; if (M.playlists().some((l) => l.name.toLowerCase() === t.toLowerCase())) return 'A playlist with that name already exists.'; return ''; } });
            if (v) { const r = await M.createPlaylist(v.name); if (!r.ok) toast(r.error, 'err'); }
          } }, icon('plus', 14), 'New')), plH));
      paint(); redraw = paint;
    },

    originals(host) {
      let query = '';
      const list = h('div'); const paint = () => { const q = query.toLowerCase(); const shown = ctx.tracks.filter((t) => !q || t.title.toLowerCase().includes(q) || (t.artist || '').toLowerCase().includes(q)); clear(list).append(trackList(shown, { empty: ctx.tracks.length ? `No tracks match "${query}".` : 'No built-in tracks available.' })); };
      host.append(h('section', { class: 'card stack' }, h('h2', { style: { margin: 0 }, text: 'Kuso Originals' }), h('p', { class: 'muted small', text: 'Free instrumental tracks bundled with Kuso. They play without Audius and even work offline-first.' }),
        h('input', { type: 'search', placeholder: 'Filter these tracks', 'aria-label': 'Filter Kuso Originals', maxlength: 80, onInput: (e) => { query = e.target.value.trim(); paint(); } }), list));
      paint(); redraw = paint;
    },

    queue(host) {
      const box = h('ul', { class: 'list', 'aria-label': 'Queue' }); let sig = '';
      const paint = () => {
        const s = p.queue.items.map((t) => t.id).join('|') + '#' + p.queue.index; if (s === sig) return; sig = s; clear(box);
        if (!p.queue.items.length) box.append(h('li', { class: 'muted', text: 'The queue is empty. Play a track or add one with the + button.' }));
        p.queue.items.forEach((t, i) => box.append(h('li', { class: 'track-row' + (i === p.queue.index ? ' current' : '') },
          t.art ? h('img', { src: t.art, alt: '', width: 40, height: 40, referrerpolicy: 'no-referrer' }) : h('span', { class: 'icon-btn', 'aria-hidden': 'true' }, icon('music', 18)),
          h('button', { class: 'grow', type: 'button', style: { all: 'unset', cursor: 'pointer', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, 'aria-label': `Play ${t.title}`, onClick: () => p.playIndex(i) }, h('b', { text: t.title }), ' ', h('span', { class: 'muted small', text: t.artist || '' })),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Move ${t.title} up`, disabled: i === 0 || undefined, onClick: () => p.move(i, i - 1) }, icon('up', 16)),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Move ${t.title} down`, disabled: i === p.queue.items.length - 1 || undefined, onClick: () => p.move(i, i + 1) }, icon('down', 16)),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Remove ${t.title} from queue`, onClick: () => p.removeAt(i) }, icon('close', 16)))));
      };
      host.append(h('section', { class: 'card stack' }, h('h2', { style: { margin: 0 }, text: 'Queue' }), h('p', { class: 'muted small', text: 'Your queue is saved, so it is still here after a refresh.' }), box));
      paint(); const un = p.subscribe(paint); cleanups.push(un);
    },
  };

  // ================= layout =================
  const content = h('div', { class: 'stack' });
  const isSearch = section === 'search';
  const search = h('input', { type: 'search', class: 'music-search', placeholder: 'Search songs, artists, playlists  ( / )', 'aria-label': 'Search music', autocomplete: 'off', maxlength: 100, value: isSearch ? parts.slice(1).join('/') : '' });
  const searchForm = h('form', { class: 'row', role: 'search', style: { flexWrap: 'nowrap' }, onSubmit: (e) => { e.preventDefault(); const q = search.value.trim(); if (q) location.hash = '#/music/search/' + encodeURIComponent(q); } }, search, h('button', { class: 'btn primary', type: 'submit' }, icon('search', 16), 'Search'));
  const navItem = (id, label, href = '#/music/' + id) => h('a', { class: 'tab-btn', role: 'tab', href, 'aria-selected': String(section === id || (id === 'discover' && !parts[0])) }, label);
  const tabsNav = h('nav', { class: 'tabs', role: 'tablist', 'aria-label': 'Music sections' }, navItem('discover', 'Discover', '#/music'), navItem('library', 'Library'), navItem('originals', 'Kuso Originals'), navItem('queue', 'Queue'));
  const page = pages[section] || pages.discover;
  const poweredBy = h('p', { class: 'muted small' }, 'Music and artwork from ', h('a', { href: 'https://audius.co/', target: '_blank', rel: 'noopener noreferrer' }, 'Audius'), '. Tracks stream through the Kuso server; availability and playback permissions are decided by Audius and the artists.');

  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target?.tagName || ''; if (/^(input|textarea|select)$/i.test(tag)) return;
    const k = e.key;
    if (k === ' ' && !/^(button|a)$/i.test(tag)) { e.preventDefault(); p.toggle(); }
    else if (k === 'ArrowRight') { e.preventDefault(); if (e.shiftKey) p.next(); else p.seek(p.currentTime + 5); }
    else if (k === 'ArrowLeft') { e.preventDefault(); if (e.shiftKey) p.prev(); else p.seek(p.currentTime - 5); }
    else if (k === 'ArrowUp') { e.preventDefault(); p.setVolume(p.state.volume + 0.05); }
    else if (k === 'ArrowDown') { e.preventDefault(); p.setVolume(p.state.volume - 0.05); }
    else if (k.toLowerCase() === 'm') p.toggleMute();
    else if (k.toLowerCase() === 's') p.toggleShuffle();
    else if (k.toLowerCase() === 'r') p.cycleRepeat();
    else if (k.toLowerCase() === 'l') likeBtn.click();
    else if (k === '/') { e.preventDefault(); search.focus(); }
  };
  document.addEventListener('keydown', onKey);

  root.append(h('div', { class: 'music-layout' },
    h('section', { class: 'card stack', 'aria-label': 'Now playing' },
      art, h('div', null, title, artist), status,
      h('div', { class: 'seek-row' }, cur, seek, dur),
      h('div', { class: 'controls' }, shuffleBtn, repeatBtn, prevBtn, playBtn, nextBtn, muteBtn),
      h('div', { class: 'row', style: { justifyContent: 'center' } }, likeBtn),
      h('div', { class: 'row', style: { flexWrap: 'nowrap' } }, h('span', { class: 'muted small', text: 'Volume' }), vol),
      h('label', { class: 'btn', for: 'music-files', tabindex: 0, role: 'button', onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } } }, icon('upload', 18), 'Add audio files'), fileInput,
      h('p', { class: 'muted small', text: 'Your own files play from your device and are not uploaded. They are available until you close this tab.' }),
      h('details', { class: 'small player-diagnostics' }, h('summary', { text: 'Playback diagnostics' }), h('div', { class: 'stack', style: { paddingTop: '.5rem' } }, h('p', { class: 'muted small', text: 'Live browser playback information. This helps distinguish a stream issue from a browser format limitation.' }), h('p', { text: `Audio element: ${p.audio ? 'available' : 'unavailable'}` }), h('p', { text: `Playback state: ${p.state.status}` }), h('p', { text: `Ready state: ${p.audio?.readyState ?? '—'} / 4` }), h('p', { text: `Network state: ${p.audio?.networkState ?? '—'} / 3` }), h('p', { text: `Current format: ${p.audio?.currentSrc ? (p.audio.currentSrc.split('?')[0].split('.').pop() || 'stream') : 'no active source'}` }), h('p', { class: 'muted small', text: 'If playback fails, try another track or reload the page. Quality and subtitle controls are provided by the external video player when available; Kuso cannot control them from its embedded catalogue.' }))),
      h('p', { class: 'muted small kbd-hint' }, h('kbd', { text: 'Space' }), ' play/pause · ', h('kbd', { text: '← →' }), ' seek · ', h('kbd', { text: 'Shift+← →' }), ' previous/next · ', h('kbd', { text: '↑ ↓' }), ' volume · ', h('kbd', { text: 'M' }), ' mute · ', h('kbd', { text: 'S' }), ' shuffle · ', h('kbd', { text: 'R' }), ' repeat · ', h('kbd', { text: 'L' }), ' like · ', h('kbd', { text: '/' }), ' search. Music keeps playing in the background, and your device’s media keys and lock screen controls work.')),
    h('div', { class: 'stack', style: { minWidth: 0 } }, searchForm, tabsNav, content, poweredBy)));

  // keep the right-hand page in step with library changes (favorites, playlists, recent) without refetching
  const unMusic = M.subscribe(() => { paintMeta(); if (redraw) redraw(); });
  const unPlayer = p.subscribe(paintPlayer);
  paintPlayer();
  let lastCur = p.current?.id; const unCur = p.subscribe(() => { if (p.current?.id !== lastCur) { lastCur = p.current?.id; if (section === 'library' || section === 'originals' || section === 'discover' || section === 'search') redraw?.(); } });
  if (!M.ready) { content.append(spinner('Loading your music')); M.init().then(() => { if (alive) { clear(content); page(content); } }); } else page(content);

  return () => { alive = false; redraw = null; unMusic(); unPlayer(); unCur(); cleanups.forEach((f) => f()); document.removeEventListener('keydown', onKey); };
}
