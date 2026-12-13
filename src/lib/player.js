// Music player engine: real <audio> playback, queue, volume, seek, persisted preferences.
// Nothing here fakes progress: currentTime/duration are read from the audio element.
import { createQueue } from './queue.js';

export const BUILTIN_ART = (id) => `/img/tracks/${id}.svg`;

export function createPlayer({ store, audioFactory = () => new Audio(), mediaSession = globalThis.navigator?.mediaSession } = {}) {
  const audio = audioFactory();
  const queue = createQueue();
  const listeners = new Set();
  let catalogue = [];
  let localCount = 0;
  let consecutiveFailures = 0;
  const failed = new Set();
  const state = { status: 'idle', error: '', volume: store.get('music.volume', 0.8), muted: store.get('music.muted', false), shuffle: store.get('music.shuffle', false) === true };

  audio.preload = 'metadata';
  audio.volume = Math.min(1, Math.max(0, Number(state.volume) || 0));
  audio.muted = !!state.muted;
  queue.setRepeat(store.get('music.repeat', 'off'));
  queue.setShuffle(state.shuffle);
  const startListeners = new Set(); let lastStarted = null;

  const emit = () => listeners.forEach((fn) => fn(api));
  const fail = (message) => { state.status = 'error'; state.error = message; emit(); };

  let pendingSeek = 0;
  audio.addEventListener('loadedmetadata', () => { if (pendingSeek > 0 && Number.isFinite(audio.duration)) { audio.currentTime = Math.min(pendingSeek, Math.max(0, audio.duration - 1)); } pendingSeek = 0; });

  let engaged = false; const markEngaged = () => { if (!engaged) { engaged = true; store.set('music.engaged', true); } };
  //  // becomes true once you press play (or an earlier queue is restored); the bottom bar stays hidden until then
  function loadCurrent(autoplay, startAt = 0) {
    if (autoplay) markEngaged();
    const t = queue.current;
    if (!t) { audio.removeAttribute('src'); state.status = 'idle'; state.error = ''; emit(); return; }
    state.error = '';
    state.status = 'loading';
    pendingSeek = startAt;
    if (!t.file || t.streamable === false) { audio.removeAttribute('src'); onError(t.unavailableReason); return; } // not playable (e.g. restricted on Audius): skip, never fake playback
    audio.src = t.file;
    store.set('music.last', t.local ? null : t.id);
    updateSession(t);
    emit();
    if (autoplay) {
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch((e) => {
          if (e?.name === 'NotAllowedError') { state.status = 'paused'; state.error = 'Your browser blocked autoplay. Press play to start.'; emit(); }
          else if (e?.name !== 'AbortError') onError();
        });
      }
    }
  }

  function onError(reason) {
    const t = queue.current;
    const why = typeof reason === 'string' && reason ? reason : 'The stream may be unavailable or unsupported by this browser.';
    if (t) failed.add(t.id);
    consecutiveFailures++;
    if (consecutiveFailures < queue.items.length && queue.items.length > 1) {
      const next = queue.next(false);
      if (next && !failed.has(next.id)) { state.error = `"${t?.title ?? 'This track'}" could not be played (${why}) Skipped.`; loadCurrent(true); return; }
    }
    fail(`"${t?.title ?? 'This track'}" could not be played. ${why}`);
  }

  audio.addEventListener('playing', () => { consecutiveFailures = 0; state.status = 'playing'; state.error = ''; const c = queue.current; if (c && c !== lastStarted) { lastStarted = c; startListeners.forEach((f) => f(c)); } emit(); });
  audio.addEventListener('pause', () => { if (state.status === 'playing') state.status = 'paused'; emit(); });
  audio.addEventListener('waiting', () => { if (state.status === 'playing') { state.status = 'loading'; emit(); } });
  audio.addEventListener('canplay', () => { if (state.status === 'loading' && !audio.paused) state.status = 'playing'; else if (state.status === 'loading') state.status = 'paused'; emit(); });
  audio.addEventListener('timeupdate', emit);
  audio.addEventListener('durationchange', emit);
  audio.addEventListener('error', () => onError());
  audio.addEventListener('ended', () => {
    const n = queue.next(true);
    if (!n) { state.status = 'paused'; audio.currentTime = 0; emit(); return; }
    loadCurrent(true);
  });

  function updateSession(t) {
    if (!mediaSession || typeof globalThis.MediaMetadata === 'undefined') return;
    try {
      mediaSession.metadata = new globalThis.MediaMetadata({ title: t.title, artist: t.artist || '', artwork: t.art ? [{ src: new URL(t.art, location.href).href, sizes: '480x480' }] : [] });
      mediaSession.setActionHandler('play', () => api.play());
      mediaSession.setActionHandler('pause', () => api.pause());
      mediaSession.setActionHandler('previoustrack', () => api.prev());
      mediaSession.setActionHandler('nexttrack', () => api.next());
      mediaSession.setActionHandler('seekto', (d) => { if (d.seekTime !== undefined) api.seek(d.seekTime); });
    } catch { /* unsupported actions are ignored */ }
  }

  const api = {
    state, queue, audio,
    get tracks() { return catalogue; },
    get current() { return queue.current; },
    get engaged() { return engaged; },
    get currentTime() { return Number.isFinite(audio.currentTime) ? audio.currentTime : 0; },
    get duration() { return Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (queue.current?.duration || 0); },
    get playing() { return state.status === 'playing'; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    setCatalogue(tracks, { fillQueue = true } = {}) {
      catalogue = tracks.map((t) => ({ ...t, art: t.art || BUILTIN_ART(t.id) }));
      if (fillQueue) api.fillFromCatalogue();
      emit();
    },
    /** Default queue when nothing was saved: the built-in tracks, starting at the last one played. */
    fillFromCatalogue() {
      if (queue.items.length || !catalogue.length) return;
      const last = store.get('music.last', null);
      const idx = Math.max(0, catalogue.findIndex((t) => t.id === last));
      queue.set(catalogue, idx); engaged = store.get('music.engaged', false) === true; // you have played music here before
      loadCurrent(false);
      state.status = 'paused';
      emit();
    },
    /** Apply saved preferences (volume, mute, shuffle, repeat) loaded from the account. */
    applyPrefs(p = {}) {
      if (typeof p.volume === 'number' && p.volume >= 0 && p.volume <= 1) { state.volume = p.volume; audio.volume = p.volume; store.set('music.volume', p.volume); }
      if (typeof p.muted === 'boolean') { state.muted = p.muted; audio.muted = p.muted; store.set('music.muted', p.muted); }
      if (typeof p.shuffle === 'boolean') { state.shuffle = p.shuffle; queue.setShuffle(p.shuffle); store.set('music.shuffle', p.shuffle); }
      if (['off', 'all', 'one'].includes(p.repeat)) { queue.setRepeat(p.repeat); store.set('music.repeat', p.repeat); }
      emit();
    },
    /** Put a saved queue back without starting playback (used at start-up). */
    restore(items, index = 0, position = 0) {
      if (!items?.length || queue.items.length) return false;
      queue.set(items, Math.min(Math.max(0, index), items.length - 1)); engaged = store.get('music.engaged', false) === true; // only a queue you actually played before brings the bar back
      loadCurrent(false, position); state.status = 'paused'; emit(); return true;
    },
    playList(tracks, start = 0) { failed.clear(); consecutiveFailures = 0; queue.set(tracks, start); loadCurrent(true); },
    /** Replace the queue with `tracks` and start from a random one when shuffle is on. */
    playShuffled(tracks) { if (!tracks.length) return; if (!state.shuffle) api.toggleShuffle(); api.playList(tracks, Math.floor(Math.random() * tracks.length)); },
    playIndex(i) { if (queue.jump(i)) { consecutiveFailures = 0; loadCurrent(true); } },
    play() {
      if (!queue.current) return;
      markEngaged();
      if (state.status === 'error' || !audio.src) { loadCurrent(true); return; }
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch((e) => { if (e?.name === 'NotAllowedError') { state.error = 'Your browser blocked playback. Tap play again.'; emit(); } else if (e?.name !== 'AbortError') onError(); });
    },
    pause() { audio.pause(); },
    toggle() { if (state.status === 'playing' || (state.status === 'loading' && !audio.paused)) api.pause(); else api.play(); },
    next() { if (queue.next(false) || queue.repeat === 'all') loadCurrent(true); else { queue.jump(0); loadCurrent(false); state.status = 'paused'; emit(); } },
    prev() { if (api.currentTime > 3) { api.seek(0); return; } queue.prev(); loadCurrent(true); },
    seek(sec) { const d = api.duration; if (!d) return; audio.currentTime = Math.min(Math.max(0, sec), d); emit(); },
    setVolume(v) { const x = Math.min(1, Math.max(0, Number(v))); state.volume = x; audio.volume = x; if (x > 0 && state.muted) { state.muted = false; audio.muted = false; store.set('music.muted', false); } store.set('music.volume', x); emit(); },
    toggleMute() { state.muted = !state.muted; audio.muted = state.muted; store.set('music.muted', state.muted); emit(); },
    toggleShuffle() { state.shuffle = !state.shuffle; queue.setShuffle(state.shuffle); store.set('music.shuffle', state.shuffle); emit(); return state.shuffle; },
    /** Called once each time a track really starts playing. */
    onTrackStart(fn) { startListeners.add(fn); return () => startListeners.delete(fn); },
    cycleRepeat() { const m = queue.cycleRepeat(); store.set('music.repeat', m); emit(); return m; },
    enqueue(track, next = false) { queue.add(track, next); if (queue.items.length === 1) loadCurrent(false); emit(); },
    removeAt(i) { const wasCurrent = i === queue.index; queue.remove(i); if (wasCurrent) { audio.pause(); loadCurrent(false); state.status = queue.current ? 'paused' : 'idle'; } emit(); },
    move(from, to) { queue.move(from, to); emit(); },
    /** Add user-chosen audio files for this session. Returns { added, rejected:[names] }. */
    addLocalFiles(files) {
      const added = []; const rejected = [];
      for (const f of files) {
        const okType = f.type ? f.type.startsWith('audio/') : /\.(mp3|m4a|aac|wav|ogg|opus|flac|webm)$/i.test(f.name);
        const playable = !f.type || audio.canPlayType(f.type) !== '';
        if (!okType || !playable) { rejected.push(f.name); continue; }
        const url = URL.createObjectURL(f);
        const track = { id: `local-${++localCount}-${f.name}`, title: f.name.replace(/\.[^.]+$/, ''), artist: 'Local file', file: url, local: true, art: null };
        added.push(track);
        api.enqueue(track);
      }
      return { added, rejected };
    },
  };
  return api;
}

export function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60); const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
