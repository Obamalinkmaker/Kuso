// A small, safe calculator parser (no eval). Supports + - * / % ^ ( ), unary minus, decimals, pi, e, and sqrt/sin/cos/tan/log/ln/abs/round/floor/ceil.
const FN = { sqrt: Math.sqrt, sin: (x) => Math.sin(x), cos: (x) => Math.cos(x), tan: (x) => Math.tan(x), log: Math.log10, ln: Math.log, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil };
const CONST = { pi: Math.PI, e: Math.E };

export function calculate(input) {
  const src = String(input).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/π/g, 'pi').replace(/√/g, 'sqrt').toLowerCase();
  if (src.length > 200) throw new Error('Too long');
  const tok = []; const re = /\s*(\d+\.?\d*|\.\d+|[a-z]+|[-+*/%^()])/y; let m; let last = 0;
  while (last < src.trim().length && (re.lastIndex = last, m = re.exec(src))) { tok.push(m[1]); last = re.lastIndex; }
  if (src.slice(last).trim()) throw new Error('Unexpected character');
  let i = 0;
  const peek = () => tok[i]; const next = () => tok[i++];
  function expr() { let v = term(); while (peek() === '+' || peek() === '-') { const o = next(); const r = term(); v = o === '+' ? v + r : v - r; } return v; }
  function term() { let v = power(); while (peek() === '*' || peek() === '/' || peek() === '%') { const o = next(); const r = power(); v = o === '*' ? v * r : o === '/' ? v / r : v % r; } return v; }
  function power() { const b = unary(); if (peek() === '^') { next(); return b ** power(); } return b; }
  function unary() { if (peek() === '-') { next(); return -unary(); } if (peek() === '+') { next(); return unary(); } return atom(); }
  function atom() {
    const t = next();
    if (t === undefined) throw new Error('Unfinished expression');
    if (t === '(') { const v = expr(); if (next() !== ')') throw new Error('Missing )'); return v; }
    if (/^[\d.]/.test(t)) { const n = Number(t); if (Number.isNaN(n)) throw new Error('Bad number'); return n; }
    if (Object.hasOwn(CONST, t)) return CONST[t];
    if (Object.hasOwn(FN, t)) { if (next() !== '(') throw new Error(t + ' needs ( )'); const v = expr(); if (next() !== ')') throw new Error('Missing )'); return FN[t](v); }
    throw new Error('Unknown: ' + t);
  }
  const v = expr();
  if (i < tok.length) throw new Error('Unexpected ' + tok[i]);
  if (!Number.isFinite(v)) throw new Error('Not a number');
  return Math.round(v * 1e12) / 1e12;
}
