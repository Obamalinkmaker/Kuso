// Languages offered for page translation (BCP-47 base codes). Shared by the UI and the server allowlist.
export const LANGUAGES = [
  ['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Portuguese'], ['nl', 'Dutch'], ['sv', 'Swedish'],
  ['pl', 'Polish'], ['uk', 'Ukrainian'], ['ru', 'Russian'], ['tr', 'Turkish'], ['ar', 'Arabic'], ['hi', 'Hindi'], ['id', 'Indonesian'], ['vi', 'Vietnamese'],
  ['th', 'Thai'], ['zh', 'Chinese (Simplified)'], ['ja', 'Japanese'], ['ko', 'Korean'],
].map(([code, name]) => ({ code, name }));
export const LANG_CODES = new Set(LANGUAGES.map((l) => l.code));
export const langName = (code) => LANGUAGES.find((l) => l.code === code)?.name || code;
