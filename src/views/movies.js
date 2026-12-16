import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';

// Govie is the live catalogue source. Its own page renders the movie/show listings
// and playback UI; Kuso cannot inspect its cross-origin contents.
const GOVIE_URL = 'https://stashlearning.b-cdn.net/';

export function render(root) {
  let alive = true;

  const frame = h('iframe', {
    class: 'movies-live-frame',
    src: GOVIE_URL,
    title: 'Govie movies and shows',
    allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture',
    allowfullscreen: true,
    referrerpolicy: 'strict-origin-when-cross-origin',
    loading: 'eager',
  });

  const status = h('p', {
    class: 'movies-status',
    role: 'status',
    text: 'Loading the live movie and show catalogue…',
  });

  const openExternal = h('a', {
    class: 'movies-action movies-action-primary',
    href: GOVIE_URL,
    target: '_blank',
    rel: 'noopener noreferrer',
  }, icon('external', 16), ' Open separately');

  const reload = h('button', {
    class: 'movies-action movies-action-glass',
    type: 'button',
    onClick: () => {
      status.textContent = 'Reloading the movie and show catalogue…';
      frame.src = GOVIE_URL;
    },
  }, icon('reload', 16), ' Reload');

  frame.addEventListener('load', () => {
    if (alive) status.textContent = 'Govie has responded. If its content stays blank, use “Open separately”.';
  });

  const shell = h('section', { class: 'movies-live-page' },
    h('div', { class: 'movies-live-bg', 'aria-hidden': 'true' }),
    h('header', { class: 'movies-live-header' },
      h('div', { class: 'movies-live-brand', text: 'kuso' }, h('span', { text: '.' })),
      h('div', { class: 'movies-live-nav', 'aria-label': 'Movies navigation' },
        h('span', { class: 'movies-live-nav-pill' }),
        h('span', { class: 'movies-live-nav-item', text: 'Home' }),
        h('span', { class: 'movies-live-nav-item active', text: 'Movies' }),
        h('span', { class: 'movies-live-nav-item', text: 'Shows' })),
      h('div', { class: 'movies-live-header-actions' }, openExternal)),
    h('div', { class: 'movies-live-intro' },
      h('div', null,
        h('p', { class: 'movies-eyebrow', text: 'KUSO ENTERTAINMENT' }),
        h('h1', { text: 'Movies & Shows' }),
        h('p', { class: 'movies-live-subtitle', text: 'Browse the live catalogue, directly inside Kuso.' })),
      h('div', { class: 'movies-live-tools' }, reload)),
    h('div', { class: 'movies-live-note' },
      icon('info', 17),
      h('p', { text: 'The catalogue is loaded from its source website. If the provider blocks embedded viewing, open it separately to continue.' })),
    h('div', { class: 'movies-live-frame-wrap' }, frame),
    status
  );

  root.append(shell);
  return () => {
    alive = false;
    frame.src = 'about:blank';
  };
}
