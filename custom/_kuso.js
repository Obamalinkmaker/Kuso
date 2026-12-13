// Added to every custom page automatically. Gives your page a `kuso` object that talks to Kuso (music player, navigation).
// kuso.music.state() / play() / pause() / toggle() / next() / prev() / seek(sec) / volume(0-1) / shuffle() / repeat()
// kuso.music.playTracks([{title, artist, file, art}], start) / enqueue(track) / search('text') / catalogue() / playIndex(i)
// kuso.music.on(fn)  -> fn(state) runs now and whenever the player changes
// kuso.fullscreen(true|false) / kuso.go('music')
(function () {
  if (window.kuso) return;
  var pending = {}, n = 0, listeners = [];
  window.addEventListener('message', function (e) {
    var d = e.data; if (!d || d.kuso !== 1 || e.source !== parent) return;
    if (d.event === 'music') { listeners.forEach(function (f) { try { f(d.data); } catch (x) { console.error(x); } }); return; }
    var p = pending[d.id]; if (!p) return; delete pending[d.id];
    d.ok ? p.res(d.data) : p.rej(new Error(d.error || 'Failed'));
  });
  function call(cmd, args) {
    return new Promise(function (res, rej) {
      var id = ++n; pending[id] = { res: res, rej: rej };
      setTimeout(function () { if (pending[id]) { delete pending[id]; rej(new Error('Kuso did not answer (is this page open inside Kuso?)')); } }, 20000);
      parent.postMessage({ kuso: 1, id: id, cmd: cmd, args: args || {} }, '*');
    });
  }
  addEventListener('keydown', function (e) { // lets Kuso's panic key work while this page has focus
    var t = e.target || {}, n = String(t.tagName || '').toUpperCase();
    if (n === 'INPUT' || n === 'TEXTAREA' || n === 'SELECT' || t.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return;
    try { parent.postMessage({ kusoKey: 1, key: e.key }, '*'); } catch (x) {}
  }, true);
  var m = {};
  [['state', 'music.state'], ['play', 'music.play'], ['pause', 'music.pause'], ['toggle', 'music.toggle'], ['next', 'music.next'], ['prev', 'music.prev'], ['shuffle', 'music.shuffle'], ['repeat', 'music.repeat'], ['mute', 'music.mute'], ['catalogue', 'music.catalogue']].forEach(function (x) { m[x[0]] = function () { return call(x[1]); }; });
  m.seek = function (s) { return call('music.seek', { seconds: s }); };
  m.volume = function (v) { return call('music.volume', { volume: v }); };
  m.playIndex = function (i) { return call('music.playIndex', { index: i }); };
  m.playTracks = function (tracks, start) { return call('music.playTracks', { tracks: tracks, start: start || 0 }); };
  m.enqueue = function (track, next) { return call('music.enqueue', { track: track, next: !!next }); };
  m.search = function (q, limit) { return call('music.search', { q: q, limit: limit }); };
  m.on = function (fn) { listeners.push(fn); call('music.subscribe').then(fn).catch(function () {}); };
  window.kuso = { music: m, fullscreen: function (on) { return call('ui.full', { on: on !== false }); }, go: function (to) { return call('nav.go', { to: to }); } };
})();
