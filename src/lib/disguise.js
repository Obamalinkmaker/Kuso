// Browser cover: any custom/browse/*.html you drop in is shown first, as a page, whenever a site opens in the Kuso browser.
// The real site loads underneath and takes over after a few seconds. It is always on while that folder has a page.
import { h } from './dom.js';
import { customIndex } from './custom.js';

const SECS = 4;

export function createDisguise() {
  let files = [];
  const ready = customIndex().then((idx) => { files = (Array.isArray(idx.browse) ? idx.browse : []).filter((f) => typeof f === 'string' && /\.html?$/i.test(f)); }).catch(() => {});
  const covers = new Set();
  const drop = (c) => { clearTimeout(c.timer); c.el.remove(); covers.delete(c); };
  function cover(wrap) {
    ready.then(() => {
      if (!files.length) return;
      const f = files[Math.floor(Math.random() * files.length)];
      const frame = h('iframe', { class: 'decoy-frame', src: '/custom/browse/' + encodeURIComponent(f), title: f.replace(/\.html?$/i, ''), sandbox: 'allow-scripts allow-forms', referrerpolicy: 'no-referrer' });
      const c = { el: h('div', { class: 'page-cover', role: 'presentation' }, frame), timer: 0 };
      wrap.append(c.el); covers.add(c); c.timer = setTimeout(() => drop(c), SECS * 1000);
    });
  }
  return { cover, destroy() { covers.forEach(drop); } };
}
