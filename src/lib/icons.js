// Inline stroke icons (24x24). Original, simple shapes.
const P = {
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  'eye-off': 'M3 3l18 18M10.600 5.100A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3.200 4M6.600 6.600A17 17 0 002 12s4 7 10 7a10 10 0 004-.9M9.900 9.900a3 3 0 004.200 4.200',
  queue: 'M3 6h12M3 12h12M3 18h8M17 14v6l4-3z',
  mic: 'M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3',
  palette: 'M12 3a9 9 0 100 18c1.500 0 2-1 1.500-2s0-2 1.500-2h2a3 3 0 003-3c0-5-4-11-8-11zM7.500 11h.01M10 7.500h.01M14.500 7.500h.01',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  gamepad: 'M6 8h12a4 4 0 014 4v2a3 3 0 01-5.2 2L15 14H9l-1.8 2A3 3 0 012 14v-2a4 4 0 014-4zM8 11v4M6 13h4M16 12h.01M18 14h.01',
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM20 16a3 3 0 11-6 0 3 3 0 016 0z',
  sparkles: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1.3l2-1.5-2-3.4-2.3.9a7 7 0 00-2.2-1.3L14 3h-4l-.4 2.4a7 7 0 00-2.2 1.3l-2.3-.9-2 3.4 2 1.5A7 7 0 005 12c0 .4 0 .9.1 1.3l-2 1.5 2 3.4 2.3-.9a7 7 0 002.2 1.3L10 21h4l.4-2.4a7 7 0 002.2-1.3l2.3.9 2-3.4-2-1.5c.1-.4.1-.9.1-1.3z',
  apps: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  discord: 'M8 7c1.3-.5 2.6-.8 4-.8s2.7.3 4 .8l1.5 1.3c1.2 2 1.9 4.2 2 6.7-1.2 1-2.600 1.600-4 2l-1-1.700M8 7L6.500 8.300c-1.200 2-1.900 4.200-2 6.700 1.200 1 2.600 1.600 4 2l1-1.700M9 15c1.900.6 4.100.6 6 0M9.500 11.500h.01M14.500 11.500h.01',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.300-4.300',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 18l-6-6 6-6',
  forward: 'M9 6l6 6-6 6',
  reload: 'M20 11a8 8 0 10-2.300 5.700M20 4v7h-7',
  star: 'M12 3l2.700 5.600 6.100.9-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100L3.200 9.500l6.100-.9z',
  external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5',
  play: 'M7 4.500v15l13-7.500z',
  pause: 'M7 4h4v16H7zM13 4h4v16h-4z',
  next: 'M5 5l10 7-10 7zM19 5v14',
  prev: 'M19 5L9 12l10 7zM5 5v14',
  volume: 'M4 9v6h4l5 4V5L8 9zM16 8.500a5 5 0 010 7M18.500 6a8.500 8.500 0 010 12',
  mute: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6',
  repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 01-3 3H3',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9a2.800 2.800 0 00-4-4L4 16zM14 6l4 4',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4',
  download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  fullscreen: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  home2: 'M3 11l9-8 9 8',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  cloud: 'M7 18a5 5 0 01-.5-10A6 6 0 0118 9a4.500 4.500 0 01-1 9z',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  pin: 'M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4',
  shield: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z',
  monitor: 'M3 4h18v12H3zM8 20h8M12 16v4',
  phone: 'M7 2h10v20H7zM11 18h2',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  chevron: 'M6 9l6 6 6-6',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  history: 'M3 12a9 9 0 109-9 9 9 0 00-6.400 2.600L3 8M3 3v5h5M12 7v5l3 2',
  tabs: 'M3 8h6l2-3h10v14H3z',
  check: 'M5 12l5 5 10-10',
  heart: 'M12 20s-8-5-8-11a4.500 4.500 0 018-2.500A4.500 4.500 0 0120 9c0 6-8 11-8 11z',
  shuffle: 'M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
  expand: 'M5 15l7-7 7 7',
  controller: 'M6 8h12a4 4 0 014 4v2a3 3 0 01-5.200 2L15 14H9l-1.800 2A3 3 0 012 14v-2a4 4 0 014-4z',
  wifi: 'M2 9a15 15 0 0120 0M5 13a10 10 0 0114 0M8.500 16.500a5 5 0 017 0M12 20h.01',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  sidebar: 'M3 4h18v16H3zM9 4v16',
  move: 'M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20',
  globe: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c2.500 2.500 3.800 5.500 3.800 9S14.500 18.500 12 21c-2.500-2.500-3.800-5.500-3.800-9S9.500 5.500 12 3z',
  chat: 'M4 5h16a1 1 0 011 1v10a1 1 0 01-1 1h-9l-5 4v-4H4a1 1 0 01-1-1V6a1 1 0 011-1zM8 10h8M8 13h5',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  command: 'M9 6a3 3 0 10-3 3h12a3 3 0 10-3-3v12a3 3 0 103-3H6a3 3 0 103 3z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  wand: 'M5 19L15 9M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM19 12l.7 1.300L21 14l-1.300.7L19 16l-.7-1.300L17 14l1.300-.7z',
  trophy: 'M8 4h8v6a4 4 0 01-8 0zM8 6H4v1a3 3 0 003 3M16 6h4v1a3 3 0 01-3 3M12 14v4M8 21h8M10 18h4',
  flame: 'M12 3c1 3 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z',
  moon: 'M20 14.500A8 8 0 019.500 4 8 8 0 1020 14.500z',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M2 12h2M20 12h2M4.900 4.900l1.400 1.400M17.700 17.700l1.400 1.400M4.900 19.100l1.400-1.400M17.700 6.300l1.400-1.400',
  bell: 'M6 9a6 6 0 0112 0c0 6 2 7 2 7H4s2-1 2-7zM10 20a2 2 0 004 0',
  link: 'M10 14a4 4 0 005.700 0l3-3a4 4 0 00-5.700-5.700l-1 1M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5M12 8h.01',
  logout: 'M9 4H5a1 1 0 00-1 1v14a1 1 0 001 1h4M16 8l4 4-4 4M20 12H9',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  folder: 'M3 6a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z',
  translate: 'M4 5h9M8.500 3v2M6 5c.5 3.500 3 6.500 6.500 8M12 5c-.5 3.500-3.500 7-8 9M14 21l4-9 4 9M15.500 18h5',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  archive: 'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
  grip: 'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9.500h.01',
  save: 'M5 3h12l3 3v15H5zM8 3v5h8V3M8 21v-7h8v7',
};

const DUO = new Set(['translate','archive','home','gamepad','music','settings','apps','star','heart','bookmark','cloud','shield','user','folder','chat','globe','bolt','trophy','flame','moon','bell','layers','info','palette','sparkles','send','lock','monitor','phone','tabs','clock','wifi','controller','discord','mic','sun']);

export function icon(name, size = 20) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', name === 'play' || name === 'pause' || name === 'next' || name === 'prev' ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  if (DUO.has(name)) svg.classList.add('duo');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', P[name] || P.apps);
  path.setAttribute('class', 'ln');
  if (DUO.has(name)) {
    const fill = document.createElementNS(ns, 'path');
    fill.setAttribute('d', P[name]);
    fill.setAttribute('class', 'fl');
    fill.setAttribute('fill', 'currentColor');
    fill.setAttribute('fill-opacity', '.16');
    fill.setAttribute('stroke', 'none');
    svg.append(fill);
  }
  svg.append(path);
  return svg;
}
export const ICON_NAMES = Object.keys(P);
