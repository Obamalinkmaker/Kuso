// Emojis for bios: a standard set (inserted as the emoji itself, or typed as :shortcode:) and Kuso's own custom emojis (original SVG artwork, typed as :kuso_name:).
const svg = (body) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${body}</svg>`);
export const CUSTOM_EMOJIS = {
  kuso_heart: svg('<path d="M16 28C6 20 3 14 3 10a6.5 6.5 0 0 1 13-1.5A6.5 6.5 0 0 1 29 10c0 4-3 10-13 18z" fill="#e63950"/><path d="M8 9a4 4 0 0 1 4-2" stroke="#ff9aa8" stroke-width="2" fill="none" stroke-linecap="round"/>'),
  kuso_star: svg('<path d="M16 3l3.9 8.1 8.9 1.2-6.5 6.2 1.6 8.8L16 23l-7.9 4.3 1.6-8.8L3.2 12.3l8.9-1.2z" fill="#ffc83d" stroke="#e59b00" stroke-width="1.5" stroke-linejoin="round"/>'),
  kuso_fire: svg('<path d="M16 2c1 6 8 8 8 16a8 8 0 0 1-16 0c0-4 2-6 3-8 1 3 2 3 3 3-1-4-1-7 2-11z" fill="#ff6a1a"/><path d="M16 14c1 3 4 4 4 8a4 4 0 0 1-8 0c0-2 1-3 2-4 0 1 1 2 2 2-1-2-1-4 0-6z" fill="#ffd23d"/>'),
  kuso_check: svg('<circle cx="16" cy="16" r="13" fill="#2fb86a"/><path d="M9 16.5l5 5 9-10" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  kuso_ghost: svg('<path d="M6 28V14a10 10 0 0 1 20 0v14l-3.4-3-3.3 3-3.3-3-3.3 3-3.4-3z" fill="#f2f2f7" stroke="#b8b8c8" stroke-width="1.5" stroke-linejoin="round"/><circle cx="12.5" cy="14" r="2" fill="#2b2b3a"/><circle cx="19.5" cy="14" r="2" fill="#2b2b3a"/>'),
  kuso_sparkle: svg('<path d="M14 3l2.2 7.8L24 13l-7.8 2.2L14 23l-2.2-7.8L4 13l7.8-2.2z" fill="#7cc7ff"/><path d="M25 18l1.2 3.8L30 23l-3.8 1.2L25 28l-1.2-3.8L20 23l3.8-1.2z" fill="#b69cff"/>'),
  kuso_crown: svg('<path d="M3 24l2-14 7 7 4-10 4 10 7-7 2 14z" fill="#ffc83d" stroke="#e59b00" stroke-width="1.5" stroke-linejoin="round"/><rect x="3" y="24" width="26" height="4" rx="1.5" fill="#e59b00"/>'),
  kuso_bolt: svg('<path d="M18 2L6 18h8l-2 12 12-17h-8z" fill="#ffe14a" stroke="#d9a400" stroke-width="1.5" stroke-linejoin="round"/>'),
  kuso_moon: svg('<path d="M21 3a13 13 0 1 0 8 20A11 11 0 0 1 21 3z" fill="#f4dc8b" stroke="#d7b64d" stroke-width="1.5" stroke-linejoin="round"/>'),
  kuso_gem: svg('<path d="M9 5h14l6 8-13 15L3 13z" fill="#4cc9f0" stroke="#1f8fb3" stroke-width="1.5" stroke-linejoin="round"/><path d="M3 13h26M12 5l-3 8 7 15 7-15-3-8" stroke="#1f8fb3" stroke-width="1.2" fill="none" stroke-linejoin="round"/>'),
  kuso_cat: svg('<path d="M5 6l6 4h10l6-4v12a11 9 0 0 1-22 0z" fill="#f0a23c"/><circle cx="12" cy="17" r="1.8" fill="#2b2b3a"/><circle cx="20" cy="17" r="1.8" fill="#2b2b3a"/><path d="M14.5 21h3l-1.5 1.8z" fill="#e0607e"/>'),
  kuso_wave: svg('<path d="M3 13c3-4 5 4 8 0s5 4 8 0 5 4 8 0M3 21c3-4 5 4 8 0s5 4 8 0 5 4 8 0" stroke="#3b9cf0" stroke-width="3.5" fill="none" stroke-linecap="round"/>'),
};
export const STANDARD_EMOJIS = {
  smile: '😄', grin: '😁', joy: '😂', wink: '😉', blush: '😊', heart_eyes: '😍', cool: '😎', thinking: '🤔', sob: '😭', sleepy: '😴', angry: '😠', scream: '😱', nerd: '🤓', party: '🥳', hug: '🤗', skull: '💀',
  thumbsup: '👍', thumbsdown: '👎', clap: '👏', wave: '👋', pray: '🙏', muscle: '💪', ok: '👌', fist: '✊', peace: '✌️', eyes: '👀',
  heart: '❤️', blue_heart: '💙', green_heart: '💚', purple_heart: '💜', broken_heart: '💔', sparkles: '✨', fire: '🔥', star: '⭐', zap: '⚡', boom: '💥', hundred: '💯', tada: '🎉', rocket: '🚀', crown: '👑', gem: '💎', trophy: '🏆',
  dog: '🐶', cat: '🐱', fox: '🦊', panda: '🐼', frog: '🐸', unicorn: '🦄', butterfly: '🦋', skull_crossbones: '☠️',
  pizza: '🍕', burger: '🍔', cake: '🎂', coffee: '☕', taco: '🌮', icecream: '🍦',
  game: '🎮', music: '🎵', headphones: '🎧', book: '📚', moon: '🌙', sun: '☀️', rainbow: '🌈', snowflake: '❄️', ghost: '👻', alien: '👽',
};
/** Groups for the picker. */
export const EMOJI_GROUPS = [
  { id: 'faces', label: 'Faces', items: ['smile', 'grin', 'joy', 'wink', 'blush', 'heart_eyes', 'cool', 'thinking', 'sob', 'sleepy', 'angry', 'scream', 'nerd', 'party', 'hug', 'skull', 'ghost', 'alien'] },
  { id: 'hands', label: 'Hands', items: ['thumbsup', 'thumbsdown', 'clap', 'wave', 'pray', 'muscle', 'ok', 'fist', 'peace', 'eyes'] },
  { id: 'things', label: 'Symbols', items: ['heart', 'blue_heart', 'green_heart', 'purple_heart', 'broken_heart', 'sparkles', 'fire', 'star', 'zap', 'boom', 'hundred', 'tada', 'rocket', 'crown', 'gem', 'trophy', 'moon', 'sun', 'rainbow', 'snowflake'] },
  { id: 'fun', label: 'Animals & food', items: ['dog', 'cat', 'fox', 'panda', 'frog', 'unicorn', 'butterfly', 'pizza', 'burger', 'cake', 'coffee', 'taco', 'icecream', 'game', 'music', 'headphones', 'book'] },
];
