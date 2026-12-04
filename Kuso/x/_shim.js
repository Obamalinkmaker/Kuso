// Zyro game shim. Games run in a sandboxed frame without storage access; this gives them a private,
// in-memory localStorage/sessionStorage so they start normally. Scores last for the current play session.
(function () {
  function mem() {
    var d = {};
    var o = Object.create(window.Storage ? Storage.prototype : Object.prototype);
    var api = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; },
      setItem: function (k, v) { d[k] = String(v); },
      removeItem: function (k) { delete d[k]; },
      clear: function () { d = {}; },
      key: function (i) { return Object.keys(d)[i] || null; }
    };
    Object.keys(api).forEach(function (k) { Object.defineProperty(o, k, { value: api[k], configurable: true, writable: true }); });
    Object.defineProperty(o, 'length', { get: function () { return Object.keys(d).length; }, configurable: true });
    return o;
  }
  ['localStorage', 'sessionStorage'].forEach(function (n) {
    var ok = false;
    try { ok = !!window[n] && (window[n].setItem('__z', '1'), window[n].removeItem('__z'), true); } catch (e) { ok = false; }
    if (!ok) { try { Object.defineProperty(window, n, { value: mem(), configurable: true }); } catch (e) { /* ignore */ } }
  });
  // Service workers are unavailable in a sandboxed frame; give games a harmless stand-in.
  try { void navigator.serviceWorker; } catch (e) {
    try { Object.defineProperty(navigator, 'serviceWorker', { value: { register: function () { return Promise.resolve(); }, getRegistrations: function () { return Promise.resolve([]); } }, configurable: true }); } catch (e2) { /* ignore */ }
  }
  // Images from this origin must be CORS-enabled so WebGL games can use them from the sandboxed (opaque) origin.
  try {
    var NativeImage = window.Image;
    window.Image = function (w, h) { var i = new NativeImage(w, h); i.crossOrigin = 'anonymous'; return i; };
    window.Image.prototype = NativeImage.prototype;
    var create = document.createElement;
    document.createElement = function (tag) { var el = create.apply(document, arguments); if (String(tag).toLowerCase() === 'img') el.crossOrigin = 'anonymous'; return el; };
  } catch (e) { /* ignore */ }
  // Block the leftover "open in a new tab / share" behaviours: games stay inside Zyro.
  window.open = function () { return null; };
})();
