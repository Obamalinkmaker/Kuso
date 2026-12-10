import test from 'node:test'; import assert from 'node:assert/strict';
import { THEMES, contrast, SCENES, PARTICLE_KINDS, sanitizeMyTheme, hexOk } from '../src/lib/themes.js';
import { calculate } from '../src/lib/calc.js';

test('every theme has unique id and name, valid colours, and readable text and accent', () => {
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length); assert.equal(new Set(THEMES.map((t) => t.name)).size, THEMES.length);
  for (const t of THEMES) {
    for (const k of ['bg', 'surface', 'accent', 'accent2', 'text']) assert.ok(hexOk(t[k]), t.id + ' ' + k);
    assert.ok(contrast(t.text, t.bg) >= 7, t.id + ' text on bg ' + contrast(t.text, t.bg).toFixed(1));
    assert.ok(contrast(t.text, t.surface) >= 7, t.id + ' text on surface');
    assert.ok(contrast(t.accent, t.bg) >= 3, t.id + ' accent on bg ' + contrast(t.accent, t.bg).toFixed(1));
  }
});
test('scenes only use known particle kinds and belong to a theme', () => {
  const kinds = new Set(PARTICLE_KINDS.map((k) => k.id));
  for (const [id, s] of Object.entries(SCENES)) { assert.ok(THEMES.some((t) => t.id === id), 'scene without theme: ' + id); assert.ok(kinds.has(s.particles), id + ' particles ' + s.particles); }
});
test('my theme: bad input is rejected, low-contrast text is replaced, unknown particles become none', () => {
  assert.equal(sanitizeMyTheme(null), null); assert.equal(sanitizeMyTheme({ bg: 'red', surface: '#000000', accent: '#ffffff' }), null);
  const m = sanitizeMyTheme({ bg: '#101010', surface: '#202020', accent: '#ff0000', text: '#151515', particles: 'lasers' });
  assert.ok(contrast(m.text, m.bg) >= 4.5 && contrast(m.text, m.surface) >= 4.5); assert.equal(m.particles, 'none'); assert.equal(m.mode, 'dark');
  assert.equal(sanitizeMyTheme({ bg: '#ffffff', surface: '#f0f0f0', accent: '#0000ff', particles: 'snow' }).mode, 'light');
});
test('calculator: precedence, functions, and refusal of anything that is not maths', () => {
  assert.equal(calculate('1+2*3'), 7); assert.equal(calculate('2^3^2'), 512); assert.equal(calculate('(1+2)*3'), 9); assert.equal(calculate('0.1+0.2'), 0.3);
  assert.equal(calculate('sqrt(16)+abs(-2)'), 6); assert.equal(calculate('-4+10'), 6); assert.equal(calculate('17%5'), 2);
  for (const bad of ['1/0', '2+', 'alert(1)', '((1)', '1 2', 'constructor', '__proto__', 'x'.repeat(300)]) assert.throws(() => calculate(bad), bad);
});
