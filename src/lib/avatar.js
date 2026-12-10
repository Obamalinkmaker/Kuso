// Profile pictures: pick a photo, a file, an SVG or a short video, tidy it up in the browser, then upload it (the server re-checks everything).
import { h } from './dom.js';

export const AVATAR_ACCEPT = 'image/*,video/mp4,video/webm,.svg,.heic,.heif,.avif';
const SIZE = 512, IMAGE_MAX = 3 * 1024 * 1024, VIDEO_MAX = 8 * 1024 * 1024;

const sniffKind = async (file) => {
  const b = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const s = String.fromCharCode(...b);
  if (s.startsWith('GIF8')) return 'gif';
  if (s.slice(4, 8) === 'ftyp') { const brand = s.slice(8, 12); return /^(heic|heix|hevc|mif1|msf1)/.test(brand) ? 'heic' : brand.startsWith('avi') ? 'image' : 'video'; }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video';
  const text = await file.slice(0, 600).text();
  if (/<svg[\s>]/i.test(text)) return 'svg';
  if (/^(\x89PNG|\xff\xd8\xff|RIFF)/.test(s)) return 'image';
  return /^image\//.test(file.type) ? 'image' : '';
};

/** Turns whatever the person picked into something the server accepts: a square 512px photo, or the original GIF / SVG / video. Throws an Error with a readable message. */
export async function prepareAvatar(file) {
  if (!file) throw new Error('Pick a file first.');
  const kind = await sniffKind(file);
  if (!kind) throw new Error('That file is not a picture or a video. Use a photo, an SVG, a GIF, or an MP4 or WebM video.');
  if (kind === 'video') { if (file.size > VIDEO_MAX) throw new Error('That video is over 8 MB. Pick a shorter one.'); return { blob: file, kind }; }
  if (kind === 'svg' || kind === 'gif') { if (file.size > IMAGE_MAX) throw new Error('That picture is over 3 MB. Pick a smaller one.'); return { blob: file, kind }; }
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { throw new Error(kind === 'heic' ? 'This browser cannot open HEIC photos. Share the photo as JPEG, or use Safari.' : 'That picture could not be read. Try a different file.'); }
  const side = Math.min(bmp.width, bmp.height), c = document.createElement('canvas'); c.width = c.height = Math.min(SIZE, side);
  c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, c.width, c.height); bmp.close?.();
  const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.9)) || await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  if (!blob) throw new Error('That picture could not be converted.');
  return { blob, kind: 'image' };
}

/** A round/square picture element for an account: the uploaded picture or video, else the first letter of the name. */
export function avatarNode(name, avatar, cls = 'account-avatar') {
  if (avatar?.mime) {
    const src = `/api/avatar/${encodeURIComponent(name)}?v=${avatar.v}`;
    const media = avatar.mime.startsWith('video/')
      ? h('video', { src, muted: '', loop: '', autoplay: '', playsinline: '', 'aria-hidden': 'true' })
      : h('img', { src, alt: '', 'aria-hidden': 'true' });
    if (media.tagName === 'VIDEO') { media.muted = true; media.play?.().catch(() => {}); }
    return h('div', { class: cls + ' has-photo' }, media);
  }
  return h('div', { class: cls, 'aria-hidden': 'true', text: String(name || '?').slice(0, 1).toUpperCase() });
}
