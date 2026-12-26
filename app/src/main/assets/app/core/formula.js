// Spreadsheet formula engine: tokenizer, parser, evaluator, number formats, reference shifting.
(function (root) {
 'use strict';
 const ERR = { DIV: '#DIV/0!', VAL: '#VALUE!', REF: '#REF!', NAME: '#NAME?', NA: '#N/A', NUM: '#NUM!', CIRC: '#CIRC!' };
 const isErr = v => typeof v === 'string' && /^#(DIV\/0!|VALUE!|REF!|NAME\?|N\/A|NUM!|CIRC!|NULL!|CALC!|SPILL!)$/.test(v);
 class FErr extends Error { constructor(code) { super(code); this.code = code; } }

 function colIndex(s) { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }
 function colName(n) { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
 function parseAddr(a) { const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(a); return m ? { c: colIndex(m[1]), r: +m[2] - 1 } : null; }
 const addr = (r, c) => colName(c) + (r + 1);

 // ---------- tokenizer ----------
 const REF_RE = /^(?:(?:'((?:[^']|'')+)'|([A-Za-z_ㄱ-힝][\w.ㄱ-힝]*))!)?(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?/;
 const COLRANGE_RE = /^(?:(?:'((?:[^']|'')+)'|([A-Za-z_ㄱ-힝][\w.ㄱ-힝]*))!)?(\$?[A-Za-z]{1,3}):(\$?[A-Za-z]{1,3})(?![\d(])/;
 const ROWRANGE_RE = /^(?:(?:'((?:[^']|'')+)'|([A-Za-z_ㄱ-힝][\w.ㄱ-힝]*))!)?(\$?\d+):(\$?\d+)(?![\w(.])/;
 function tokenize(src) {
  const t = []; let i = 0;
  while (i < src.length) {
   const c = src[i];
   if (/\s/.test(c)) { i++; continue; }
   if (c === '"') { let j = i + 1, s = ''; while (j < src.length) { if (src[j] === '"') { if (src[j + 1] === '"') { s += '"'; j += 2; continue; } break; } s += src[j++]; } t.push({ k: 'str', v: s }); i = j + 1; continue; }
   if (c === '#') { const m = /^#(DIV\/0!|VALUE!|REF!|NAME\?|N\/A|NUM!|NULL!|CALC!|SPILL!)/.exec(src.slice(i)); if (m) { t.push({ k: 'err', v: m[0] }); i += m[0].length; continue; } }
   let m = ROWRANGE_RE.exec(src.slice(i));
   if (m) { t.push({ k: 'ref', sheet: m[1] ? m[1].replace(/''/g, "'") : m[2], a: 'A' + m[3].replace('$', ''), b: 'XFD' + m[4].replace('$', ''), raw: m[0] }); i += m[0].length; continue; }
   m = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(src.slice(i));
   if (m && !/^[A-Za-z]/.test(src.slice(i + m[0].length, i + m[0].length + 1))) { t.push({ k: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue; }
   m = COLRANGE_RE.exec(src.slice(i));
   if (m) { t.push({ k: 'ref', sheet: m[1] ? m[1].replace(/''/g, "'") : m[2], a: m[3] + '1', b: m[4] + '1048576', raw: m[0] }); i += m[0].length; continue; }
   m = REF_RE.exec(src.slice(i));
   if (m && !/^[\w(]/.test(src.slice(i + m[0].length, i + m[0].length + 1))) { t.push({ k: 'ref', sheet: m[1] ? m[1].replace(/''/g, "'") : m[2], a: m[3], b: m[4], raw: m[0] }); i += m[0].length; continue; }
   m = /^[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*/.exec(src.slice(i));
   if (m) {
    const name = m[0].toUpperCase();
    i += m[0].length;
    if (src[i] === '(') { t.push({ k: 'fn', v: name.replace(/^_XLFN\./, '') }); i++; continue; }
    if (name === 'TRUE' || name === 'FALSE') { t.push({ k: 'bool', v: name === 'TRUE' }); continue; }
    t.push({ k: 'name', v: m[0] }); continue;
   }
   const two = src.substr(i, 2);
   if (two === '<=' || two === '>=' || two === '<>') { t.push({ k: 'op', v: two }); i += 2; continue; }
   if ('+-*/^&=<>%'.includes(c)) { t.push({ k: 'op', v: c }); i++; continue; }
   if (c === '(' || c === ')') { t.push({ k: c }); i++; continue; }
   if (c === ',' || c === ';') { t.push({ k: ',', row: c === ';' }); i++; continue; }
   if (c === '{' || c === '}') { t.push({ k: c }); i++; continue; }
   throw new FErr(ERR.NAME);
  }
  return t;
 }

 // ---------- parser (precedence climbing) ----------
 const PREC = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };
 function parse(src) {
  const t = tokenize(src); let p = 0;
  const peek = () => t[p], next = () => t[p++];
  function primary() {
   const tok = next();
   if (!tok) throw new FErr(ERR.VAL);
   if (tok.k === 'num' || tok.k === 'str' || tok.k === 'bool' || tok.k === 'err') return { t: 'lit', v: tok.v };
   if (tok.k === 'op' && (tok.v === '-' || tok.v === '+')) { const e = unary(); return tok.v === '-' ? { t: 'neg', e } : e; }
   if (tok.k === 'ref') return { t: 'ref', sheet: tok.sheet, a: tok.a, b: tok.b };
   if (tok.k === 'name') return { t: 'name', v: tok.v };
   if (tok.k === '(') { const e = expr(0); if (!peek() || peek().k !== ')') throw new FErr(ERR.VAL); next(); return e; }
   if (tok.k === '{') { const items = []; let row = []; while (peek() && peek().k !== '}') { if (peek().k === ',') { if (next().row) { items.push(row); row = []; } continue; } row.push(expr(0)); } next(); items.push(row); return { t: 'arr', items }; }
   if (tok.k === 'fn') {
    const args = [];
    if (peek() && peek().k === ')') { next(); return { t: 'fn', name: tok.v, args }; }
    while (true) {
     if (peek() && (peek().k === ',' || peek().k === ')')) args.push({ t: 'lit', v: null }); else args.push(expr(0));
     const s = next();
     if (!s) throw new FErr(ERR.VAL);
     if (s.k === ')') break;
     if (s.k !== ',') throw new FErr(ERR.VAL);
    }
    return { t: 'fn', name: tok.v, args };
   }
   throw new FErr(ERR.VAL);
  }
  function unary() {
   let e = primary();
   while (peek() && peek().k === '(' && (e.t === 'fn' || e.t === 'call')) { next(); const args = []; if (peek() && peek().k === ')') next(); else for (;;) { args.push(expr(0)); const s = next(); if (!s || s.k !== ')' && s.k !== ',') throw new FErr(ERR.VAL); if (s.k === ')') break; } e = { t: 'call', f: e, args }; }
   while (peek() && peek().k === 'op' && peek().v === '%') { next(); e = { t: 'pct', e }; }
   return e;
  }
  function expr(min) {
   let left = unary();
   while (peek() && peek().k === 'op' && PREC[peek().v] != null && PREC[peek().v] >= min) {
    const op = next().v; const prec = PREC[op];
    const right = expr(prec + 1);
    left = { t: 'bin', op, l: left, r: right };
   }
   return left;
  }
  const e = expr(1);
  if (p < t.length) throw new FErr(ERR.VAL);
  return e;
 }

 // ---------- values ----------
 const num = v => {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (isErr(v)) throw new FErr(v);
  const s = String(v).trim().replace(/,/g, '');
  if (/%$/.test(s) && !isNaN(parseFloat(s))) return parseFloat(s) / 100;
  const n = Number(s);
  if (s !== '' && !isNaN(n)) return n;
  const d = parseDate(s); if (d != null) return d;
  throw new FErr(ERR.VAL);
 };
 const str = v => v == null ? '' : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : typeof v === 'number' ? fmtGeneral(v) : (isErr(v) ? (() => { throw new FErr(v); })() : String(v));
 const bool = v => typeof v === 'boolean' ? v : typeof v === 'number' ? v !== 0 : typeof v === 'string' ? (/^true$/i.test(v) ? true : /^false$/i.test(v) ? false : (() => { if (isErr(v)) throw new FErr(v); throw new FErr(ERR.VAL); })()) : false;
 function fmtGeneral(n) {
  if (!isFinite(n)) return ERR.NUM;
  if (Number.isInteger(n)) return String(n);
  const s = String(Math.round(n * 1e10) / 1e10);
  return s;
 }
 const EPOCH = Date.UTC(1899, 11, 30);
 const toSerial = d => (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) - EPOCH) / 86400000;
 const fromSerial = s => { const d = new Date(EPOCH + Math.round(s * 86400000)); return d; };
 function parseDate(s) {
  const m = /^(\d{4})(?:[-./]\s*|년\s*)(\d{1,2})(?:[-./]\s*|월\s*)(\d{1,2})(?:일|\.)?(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(s).trim());
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate()) return null;
  return (Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) - EPOCH) / 86400000;
 }
 function flat(args) {
  const out = [];
  for (const a of args) {
   if (a && a.range) { for (const row of a.range) for (const v of row) out.push({ v, fromRange: true }); }
   else if (Array.isArray(a)) for (const row of a) for (const v of row) out.push({ v, fromRange: true }); else out.push({ v: a });
  }
  return out;
 }
 const nums = args => flat(args).filter(x => x.fromRange ? typeof x.v === 'number' || isErr(x.v) : x.v != null && x.v !== '').map(x => { if (isErr(x.v)) throw new FErr(x.v); return x.fromRange ? x.v : num(x.v); });
 function criteria(c) {
  const s = String(c == null ? '' : c);
  const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(s);
  const op = m[1] || '=', rhs = m[2];
  const rn = rhs !== '' && !isNaN(Number(rhs)) ? Number(rhs) : null;
  const re = /[*?~]/.test(rhs) ? wild(rhs) : null;
  return v => {
   if (rn != null && typeof v === 'number') { switch (op) { case '=': return v === rn; case '<>': return v !== rn; case '<': return v < rn; case '>': return v > rn; case '<=': return v <= rn; case '>=': return v >= rn; } }
   const sv = v == null ? '' : String(v);
   if (op === '=') return re ? re.test(sv) : sv.toLowerCase() === rhs.toLowerCase();
   if (op === '<>') return re ? !re.test(sv) : sv.toLowerCase() !== rhs.toLowerCase();
   if (rn != null) return false;
   const cmp = sv.localeCompare(rhs); return op === '<' ? cmp < 0 : op === '>' ? cmp > 0 : op === '<=' ? cmp <= 0 : cmp >= 0;
  };
 }
 // what the lookup functions share: * ? stand for any text, ~ takes that meaning away
 const wild = s => new RegExp('^' + String(s).replace(/~([*?~])|([*?])|[.+^${}()|[\]\\]/g, (m, plain, star) => plain ? (plain === '~' ? '~' : '\\' + plain) : star ? (star === '*' ? '.*' : '.') : '\\' + m) + '$', 'is');
 const order = (x, y) => typeof x === 'string' ? x.localeCompare(y, 'ko', { sensitivity: 'accent' }) : x - y;
 // mode 0 the same, -1 the same or the next smaller, 1 the same or the next larger, 2 with * and ?
 function seek(l, key, mode, back) {
  const n = l.length, re = mode === 2 && typeof key === 'string' && /[*?~]/.test(key) ? wild(key) : null, hit = re ? v => typeof v === 'string' && re.test(v) : v => eq(v, key);
  for (let k = 0; k < n; k++) { const i = back ? n - 1 - k : k; if (hit(l[i])) return i; } if (mode !== 1 && mode !== -1) return -1;
  let best = -1; for (let k = 0; k < n; k++) { const i = back ? n - 1 - k : k, v = l[i]; if (typeof v !== typeof key || v === '' || v == null || isErr(v)) continue; const d = order(v, key); if ((mode < 0 ? d < 0 : d > 0) && (best < 0 || (mode < 0 ? order(v, l[best]) > 0 : order(v, l[best]) < 0))) best = i; }
  return best;
 }
 // VLOOKUP, HLOOKUP and MATCH: loose takes the last one that is not larger in a sorted list
 function near(l, key, loose) {
  let i = seek(l, key, loose ? 0 : 2); if (i < 0 && loose) for (let k = 0; k < l.length; k++) if (typeof l[k] === typeof key && l[k] !== '' && l[k] != null && !isErr(l[k]) && order(l[k], key) <= 0) i = k;
  if (i < 0) throw new FErr(ERR.NA); return i;
 }
 const rng = a => a && a.range ? a.range : Array.isArray(a) && Array.isArray(a[0]) ? a : [[a]];
 function roundTo(n, d) { const f = Math.pow(10, d); return Math.round((n + Math.sign(n) * 1e-12) * f) / f; }

 const LASTDAY = 2958465; // 9999-12-31
 const gcd = (x, y) => { while (y) [x, y] = [y, x % y]; return x; };
 const MANY = /[{]|\b(FILTER|SORT|SORTBY|UNIQUE|SEQUENCE|RANDARRAY|TEXTSPLIT|TRANSPOSE|VSTACK|HSTACK|TOCOL|TOROW|TAKE|DROP|CHOOSECOLS|CHOOSEROWS|EXPAND|WRAPCOLS|WRAPROWS|MAP|BYROW|BYCOL|MAKEARRAY|SCAN|REDUCE|LET|LAMBDA|XLOOKUP|INDEX|OFFSET|INDIRECT|FREQUENCY|MMULT|MINVERSE|LINEST|LOGEST|TREND|GROWTH|MODE\.MULT|MUNIT)\s*\(/i, SPAN = "\\$?[A-Z]{1,3}\\$?\\d+:\\$?[A-Z]{1,3}\\$?\\d+", LINE = new RegExp('^=\\s*[+-]?(?:[^!(]+!)?' + SPAN + '|' + SPAN + '\\s*[-+*/^&<>=]|[-+*/^&<>=]\\s*(?:[\\w가-힣]+!|\'[^\']+\'!)?' + SPAN, 'i');
 const OVER = new Set(['MAP', 'REDUCE', 'SCAN', 'BYROW', 'BYCOL', 'MAKEARRAY']), WHOLE = new Set(['ISFORMULA', 'FORMULATEXT']), LOOK = { COUNTIF: [1], SUMIF: [1], AVERAGEIF: [1], VLOOKUP: [0], HLOOKUP: [0], MATCH: [0], XMATCH: [0], XLOOKUP: [0], LARGE: [1], SMALL: [1], RANK: [0], 'RANK.EQ': [0], 'RANK.AVG': [0], PERCENTILE: [1], 'PERCENTILE.INC': [1] };
 const FN = {
  ISFORMULA: () => false, FORMULATEXT: () => { throw new FErr(ERR.NA); },
  NUMBERSTRING: a => { const t = a[1] == null ? 1 : num(a[1]), s = root.WHanum && root.WHanum.write(Math.trunc(num(a[0])), t === 2 ? 'hanja' : t === 3 ? 'each' : 'full'); if (!s || t < 1 || t > 3) throw new FErr(ERR.NUM); return s; },
  SUM: a => nums(a).reduce((s, v) => s + v, 0),
  AVERAGE: a => { const n = nums(a); if (!n.length) throw new FErr(ERR.DIV); return n.reduce((s, v) => s + v, 0) / n.length; },
  MIN: a => { const n = nums(a); return n.length ? Math.min(...n) : 0; },
  MAX: a => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
  COUNT: a => flat(a).filter(x => typeof x.v === 'number' || (!x.fromRange && x.v !== '' && x.v != null && !isNaN(Number(x.v)))).length,
  COUNTA: a => flat(a).filter(x => x.v != null && x.v !== '').length,
  COUNTBLANK: a => flat(a).filter(x => x.v == null || x.v === '').length,
  PRODUCT: a => nums(a).reduce((s, v) => s * v, 1),
  MEDIAN: a => { const n = nums(a).sort((x, y) => x - y); if (!n.length) throw new FErr(ERR.NUM); const m = n.length >> 1; return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2; },
  STDEV: a => { const n = nums(a); if (n.length < 2) throw new FErr(ERR.DIV); const m = n.reduce((s, v) => s + v, 0) / n.length; return Math.sqrt(n.reduce((s, v) => s + (v - m) ** 2, 0) / (n.length - 1)); },
  VAR: a => { const n = nums(a); if (n.length < 2) throw new FErr(ERR.DIV); const m = n.reduce((s, v) => s + v, 0) / n.length; return n.reduce((s, v) => s + (v - m) ** 2, 0) / (n.length - 1); },
  LARGE: a => { const n = nums([a[0]]).sort((x, y) => y - x); const k = Math.ceil(num(a[1])); if (k < 1 || k > n.length) throw new FErr(ERR.NUM); return n[k - 1]; },
  SMALL: a => { const n = nums([a[0]]).sort((x, y) => x - y); const k = Math.ceil(num(a[1])); if (k < 1 || k > n.length) throw new FErr(ERR.NUM); return n[k - 1]; },
  RANK: a => { const v = num(a[0]); const n = nums([a[1]]); const asc = a[2] && num(a[2]); return 1 + n.filter(x => asc ? x < v : x > v).length; },
  ROUND: a => roundTo(num(a[0]), num(a[1] == null ? 0 : a[1])),
  ROUNDUP: a => { const f = 10 ** num(a[1] || 0); const v = num(a[0]); return Math.sign(v) * Math.ceil(Math.abs(v) * f - 1e-9) / f; },
  ROUNDDOWN: a => { const f = 10 ** num(a[1] || 0); const v = num(a[0]); return Math.sign(v) * Math.floor(Math.abs(v) * f + 1e-9) / f; },
  INT: a => Math.floor(num(a[0])),
  TRUNC: a => Math.trunc(num(a[0])),
  ABS: a => Math.abs(num(a[0])),
  SIGN: a => Math.sign(num(a[0])),
  MOD: a => { const d = num(a[1]); if (!d) throw new FErr(ERR.DIV); const n = num(a[0]); return n - d * Math.floor(n / d); },
  POWER: a => num(a[0]) ** num(a[1]),
  SQRT: a => { const v = num(a[0]); if (v < 0) throw new FErr(ERR.NUM); return Math.sqrt(v); },
  EXP: a => Math.exp(num(a[0])), LN: a => Math.log(num(a[0])), LOG10: a => Math.log10(num(a[0])),
  LOG: a => Math.log(num(a[0])) / Math.log(a[1] == null ? 10 : num(a[1])),
  PI: () => Math.PI,
  CEILING: a => { const s = a[1] == null ? 1 : num(a[1]); return s ? Math.ceil(num(a[0]) / s) * s : 0; },
  FLOOR: a => { const s = a[1] == null ? 1 : num(a[1]); return s ? Math.floor(num(a[0]) / s) * s : 0; },
  RAND: () => Math.random(),
  RANDBETWEEN: a => { const lo = Math.ceil(num(a[0])), hi = Math.floor(num(a[1])); return lo + Math.floor(Math.random() * (hi - lo + 1)); },
  AND: a => flat(a).filter(x => x.v !== '' && x.v != null).every(x => bool(x.v)),
  OR: a => flat(a).filter(x => x.v !== '' && x.v != null).some(x => bool(x.v)),
  XOR: a => flat(a).filter(x => x.v !== '' && x.v != null && bool(x.v)).length % 2 === 1,
  NOT: a => !bool(a[0]),
  TRUE: () => true, FALSE: () => false,
  ISBLANK: a => a[0] == null || a[0] === '',
  ISNUMBER: a => typeof a[0] === 'number',
  ISTEXT: a => typeof a[0] === 'string' && !isErr(a[0]),
  ISERROR: a => isErr(a[0]),
  NA: () => { throw new FErr(ERR.NA); },
  SUMIF: a => { const r = rng(a[0]), f = criteria(a[1]), s = a[2] ? rng(a[2]) : r; let t = 0; r.forEach((row, i) => row.forEach((v, j) => { if (f(v)) { const x = s[i] && s[i][j]; if (typeof x === 'number') t += x; } })); return t; },
  COUNTIF: a => { const r = rng(a[0]), f = criteria(a[1]); let t = 0; r.forEach(row => row.forEach(v => { if (f(v)) t++; })); return t; },
  AVERAGEIF: a => { const r = rng(a[0]), f = criteria(a[1]), s = a[2] ? rng(a[2]) : r; let t = 0, n = 0; r.forEach((row, i) => row.forEach((v, j) => { if (f(v)) { const x = s[i] && s[i][j]; if (typeof x === 'number') { t += x; n++; } } })); if (!n) throw new FErr(ERR.DIV); return t / n; },
  SUMIFS: a => { const s = rng(a[0]); const conds = []; for (let k = 1; k + 1 < a.length; k += 2) conds.push([rng(a[k]), criteria(a[k + 1])]); let t = 0; s.forEach((row, i) => row.forEach((v, j) => { if (conds.every(([r, f]) => f(r[i] && r[i][j])) && typeof v === 'number') t += v; })); return t; },
  COUNTIFS: a => { const conds = []; for (let k = 0; k + 1 < a.length; k += 2) conds.push([rng(a[k]), criteria(a[k + 1])]); let t = 0; conds[0][0].forEach((row, i) => row.forEach((_, j) => { if (conds.every(([r, f]) => f(r[i] && r[i][j]))) t++; })); return t; },
  IF: a => bool(a[0]) ? (a[1] === undefined ? true : a[1]) : (a[2] === undefined ? false : a[2]),
  IFS: a => { for (let k = 0; k + 1 < a.length; k += 2) if (bool(a[k])) return a[k + 1]; throw new FErr(ERR.NA); },
  IFERROR: a => a[0], // handled lazily
  IFNA: a => a[0],
  SWITCH: a => { const v = a[0]; for (let k = 1; k + 1 < a.length; k += 2) if (a[k] === v) return a[k + 1]; if (a.length % 2 === 0) return a[a.length - 1]; throw new FErr(ERR.NA); },
  CHOOSE: a => { const i = num(a[0]); if (i < 1 || i >= a.length) throw new FErr(ERR.VAL); return a[i]; },
  VLOOKUP: a => { const t = rng(a[1]), col = Math.trunc(num(a[2])); if (col < 1) throw new FErr(ERR.VAL); if (t[0] && col > t[0].length) throw new FErr(ERR.REF); const i = near(t.map(r => r[0]), a[0], a[3] == null || bool(a[3])); return t[i][col - 1]; },
  HLOOKUP: a => { const t = rng(a[1]), row = Math.trunc(num(a[2])); if (row < 1) throw new FErr(ERR.VAL); if (row > t.length) throw new FErr(ERR.REF); const i = near(t[0] || [], a[0], a[3] == null || bool(a[3])); return t[row - 1][i]; },
  XLOOKUP: a => {
   const L = rng(a[1]), R = rng(a[2]), down = L.length > 1 || (L[0] || []).length === 1 && R.length === 1, l = L.length > 1 ? L.map(r => r[0]) : L[0] || [];
   if (L.length > 1 && (L[0] || []).length > 1 || (down ? R.length : (R[0] || []).length) !== l.length) throw new FErr(ERR.VAL);
   const i = seek(l, a[0], a[4] == null ? 0 : num(a[4]), a[5] != null && num(a[5]) < 0); if (i < 0) { if (a[3] !== undefined && a[3] !== null) return a[3]; throw new FErr(ERR.NA); }
   const out = down ? [R[i]] : R.map(r => [r[i]]); return out.length > 1 || out[0].length > 1 ? { spill: out } : out[0][0];
  },
  MATCH: a => {
   const key = a[0], l = flat([a[1]]).map(x => x.v), type = a[2] == null ? 1 : num(a[2]); if (type >= 0) return near(l, key, type > 0) + 1;
   let hit = -1; for (let i = 0; i < l.length; i++) if (typeof l[i] === typeof key && l[i] !== '' && order(l[i], key) >= 0) hit = i; if (hit < 0) throw new FErr(ERR.NA); return hit + 1;
  },
  INDEX: a => { const t = rng(a[0]); let r = a[1] == null ? 1 : num(a[1]), c = a[2] == null ? 1 : num(a[2]); if (t.length === 1 && a[2] == null) { c = r; r = 1; } const row = t[r - 1]; if (!row || c < 1 || c > row.length) throw new FErr(ERR.REF); return row[c - 1]; },
  ROWS: a => rng(a[0]).length, COLUMNS: a => (rng(a[0])[0] || []).length,
  CONCAT: a => flat(a).map(x => str(x.v)).join(''),
  CONCATENATE: a => a.map(str).join(''),
  TEXTJOIN: a => { const d = str(a[0]), skip = bool(a[1]); return flat(a.slice(2)).map(x => str(x.v)).filter(s => !skip || s !== '').join(d); },
  LEN: a => str(a[0]).length,
  LEFT: a => str(a[0]).slice(0, a[1] == null ? 1 : num(a[1])),
  RIGHT: a => { const s = str(a[0]), n = a[1] == null ? 1 : num(a[1]); return n ? s.slice(-n) : ''; },
  MID: a => str(a[0]).substr(num(a[1]) - 1, num(a[2])),
  UPPER: a => str(a[0]).toUpperCase(), LOWER: a => str(a[0]).toLowerCase(),
  PROPER: a => str(a[0]).toLowerCase().replace(/(^|[^a-z])([a-z])/g, (m, p, c) => p + c.toUpperCase()),
  TRIM: a => str(a[0]).trim().replace(/ {2,}/g, ' '),
  SUBSTITUTE: a => { const s = str(a[0]), f = str(a[1]), r = str(a[2]); if (!f) return s; if (a[3] == null) return s.split(f).join(r); let n = num(a[3]), i = -1; while (n-- > 0) { i = s.indexOf(f, i + 1); if (i < 0) return s; } return s.slice(0, i) + r + s.slice(i + f.length); },
  REPLACE: a => { const s = str(a[0]); const st = num(a[1]) - 1; return s.slice(0, st) + str(a[3]) + s.slice(st + num(a[2])); },
  FIND: a => { const i = str(a[1]).indexOf(str(a[0]), (a[2] ? num(a[2]) : 1) - 1); if (i < 0) throw new FErr(ERR.VAL); return i + 1; },
  SEARCH: a => { const i = str(a[1]).toLowerCase().indexOf(str(a[0]).toLowerCase(), (a[2] ? num(a[2]) : 1) - 1); if (i < 0) throw new FErr(ERR.VAL); return i + 1; },
  REPT: a => { const s = str(a[0]), n = Math.trunc(num(a[1])); if (n < 0 || s.length * n > 32767) throw new FErr(ERR.VAL); return s.repeat(n); },
  VALUE: a => num(a[0]),
  TEXT: a => formatValue(a[0], str(a[1])),
  EXACT: a => str(a[0]) === str(a[1]),
  TODAY: () => Math.floor(toSerial(new Date())),
  NOW: () => toSerial(new Date()),
  DATE: a => (Date.UTC(num(a[0]), num(a[1]) - 1, num(a[2])) - EPOCH) / 86400000,
  YEAR: a => fromSerial(num(a[0])).getUTCFullYear(),
  MONTH: a => fromSerial(num(a[0])).getUTCMonth() + 1,
  DAY: a => fromSerial(num(a[0])).getUTCDate(),
  HOUR: a => fromSerial(num(a[0])).getUTCHours(),
  MINUTE: a => fromSerial(num(a[0])).getUTCMinutes(),
  WEEKDAY: a => { const d = fromSerial(num(a[0])).getUTCDay(); const t = a[1] == null ? 1 : num(a[1]); return t === 2 ? (d + 6) % 7 + 1 : t === 3 ? (d + 6) % 7 : d + 1; },
  EDATE: a => { const d = fromSerial(num(a[0])), y = d.getUTCFullYear(), m = d.getUTCMonth() + Math.trunc(num(a[1])); return (Date.UTC(y, m, Math.min(d.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate())) - EPOCH) / 86400000; },
  TIME: a => { const t = (Math.trunc(num(a[0])) * 3600 + Math.trunc(num(a[1])) * 60 + Math.trunc(num(a[2]))) / 86400; if (t < 0) throw new FErr(ERR.NUM); return t % 1; },
  MODE: a => { const n = nums(a), c = new Map(); let best = null; n.forEach(v => c.set(v, (c.get(v) || 0) + 1)); c.forEach((k, v) => { if (k > 1 && (best == null || k > c.get(best))) best = v; }); if (best == null) throw new FErr(ERR.NA); return best; },
  'MODE.SNGL': a => FN.MODE(a),
  GCD: a => nums(a).map(v => { if (v < 0) throw new FErr(ERR.NUM); return Math.trunc(v); }).reduce(gcd, 0),
  LCM: a => nums(a).map(v => { if (v < 0) throw new FErr(ERR.NUM); return Math.trunc(v); }).reduce((x, y) => x && y ? x / gcd(x, y) * y : 0, 1),
  EVEN: a => { const v = num(a[0]); return Math.sign(v) * Math.ceil(Math.abs(v) / 2) * 2; },
  ODD: a => { const v = num(a[0]); return (v < 0 ? -1 : 1) * (Math.max(0, Math.ceil((Math.abs(v) - 1) / 2)) * 2 + 1); },
  ISEVEN: a => Math.trunc(num(a[0])) % 2 === 0,
  ISODD: a => Math.trunc(num(a[0])) % 2 !== 0,
  CHAR: a => { const v = Math.trunc(num(a[0])); if (v < 1 || v > 255) throw new FErr(ERR.VAL); return String.fromCharCode(v); },
  CODE: a => { const s = str(a[0]); if (!s) throw new FErr(ERR.VAL); return s.codePointAt(0); },
  // the four below read the reference itself, see ev()
  ROW: () => 1, COLUMN: () => 1, INDIRECT: () => null, OFFSET: () => null,
  DAYS: a => num(a[0]) - num(a[1]),
  DATEDIF: a => { const s = fromSerial(num(a[0])), e = fromSerial(num(a[1])); const u = str(a[2]).toUpperCase(); if (u === 'D') return Math.floor(num(a[1]) - num(a[0])); const months = (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + e.getUTCMonth() - s.getUTCMonth() - (e.getUTCDate() < s.getUTCDate() ? 1 : 0); return u === 'M' ? months : Math.floor(months / 12); },
  // B1A7: Aggregation / Math
  SUMPRODUCT: a => {
   const arrs = a.map(rng);
   const h = arrs[0].length, w = (arrs[0][0] || []).length;
   let total = 0;
   for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    let prod = 1;
    for (const ar of arrs) { const v = ar[r] && ar[r][c]; prod *= (typeof v === 'number' ? v : 0); }
    total += prod;
   }
   return total;
  },
  SUBTOTAL: a => {
   const fn = num(a[0]) % 100;
   const rest = a.slice(1);
   const map = { 1: FN.AVERAGE, 2: FN.COUNT, 3: FN.COUNTA, 4: FN.MAX, 5: FN.MIN, 6: FN.PRODUCT, 7: FN.STDEV, 9: FN.SUM, 10: FN.VAR };
   if (!map[fn]) throw new FErr(ERR.VAL);
   return map[fn](rest);
  },
  AVERAGEIFS: a => {
   const s = rng(a[0]); const conds = [];
   for (let k = 1; k + 1 < a.length; k += 2) conds.push([rng(a[k]), criteria(a[k + 1])]);
   let t = 0, n = 0;
   s.forEach((row, i) => row.forEach((v, j) => { if (conds.every(([r, f]) => f(r[i] && r[i][j])) && typeof v === 'number') { t += v; n++; } }));
   if (!n) throw new FErr(ERR.DIV);
   return t / n;
  },
  MAXIFS: a => {
   const s = rng(a[0]); const conds = [];
   for (let k = 1; k + 1 < a.length; k += 2) conds.push([rng(a[k]), criteria(a[k + 1])]);
   let best = -Infinity, found = false;
   s.forEach((row, i) => row.forEach((v, j) => { if (conds.every(([r, f]) => f(r[i] && r[i][j])) && typeof v === 'number') { if (v > best) best = v; found = true; } }));
   return found ? best : 0;
  },
  MINIFS: a => {
   const s = rng(a[0]); const conds = [];
   for (let k = 1; k + 1 < a.length; k += 2) conds.push([rng(a[k]), criteria(a[k + 1])]);
   let best = Infinity, found = false;
   s.forEach((row, i) => row.forEach((v, j) => { if (conds.every(([r, f]) => f(r[i] && r[i][j])) && typeof v === 'number') { if (v < best) best = v; found = true; } }));
   return found ? best : 0;
  },
  MROUND: a => { const m = num(a[1]); if (!m) return 0; return Math.round(num(a[0]) / m) * m; },
  QUOTIENT: a => { const d = num(a[1]); if (!d) throw new FErr(ERR.DIV); return Math.trunc(num(a[0]) / d); },
  FACT: a => { const n = Math.floor(num(a[0])); if (n < 0) throw new FErr(ERR.NUM); if (n > 170) throw new FErr(ERR.NUM); let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; },
  COMBIN: a => { const n = Math.floor(num(a[0])), k = Math.floor(num(a[1])); if (k < 0 || k > n) throw new FErr(ERR.NUM); let r = 1; for (let i = 0, m = Math.min(k, n - k); i < m; i++) { r = r * (n - i) / (i + 1); if (r > 1e300) throw new FErr(ERR.NUM); } return Math.round(r); },
  RADIANS: a => num(a[0]) * Math.PI / 180,
  DEGREES: a => num(a[0]) * 180 / Math.PI,
  SIN: a => Math.sin(num(a[0])), COS: a => Math.cos(num(a[0])), TAN: a => Math.tan(num(a[0])),
  ATAN2: a => Math.atan2(num(a[1]), num(a[0])),
  // B1A7: Financial
  PMT: a => {
   const r = num(a[0]), n = num(a[1]), pv = num(a[2]), fv = a[3] != null ? num(a[3]) : 0, type = a[4] ? 1 : 0;
   if (r === 0) return -(pv + fv) / n;
   const p = Math.pow(1 + r, n);
   return -r * (pv * p + fv) / ((1 + r * type) * (p - 1));
  },
  FV: a => {
   const r = num(a[0]), n = num(a[1]), pmt = num(a[2]), pv = a[3] != null ? num(a[3]) : 0, type = a[4] ? 1 : 0;
   if (r === 0) return -(pv + pmt * n);
   const p = Math.pow(1 + r, n);
   return -(pv * p + pmt * (1 + r * type) * (p - 1) / r);
  },
  PV: a => {
   const r = num(a[0]), n = num(a[1]), pmt = num(a[2]), fv = a[3] != null ? num(a[3]) : 0, type = a[4] ? 1 : 0;
   if (r === 0) return -(fv + pmt * n);
   const p = Math.pow(1 + r, n);
   return -(fv + pmt * (1 + r * type) * (p - 1) / r) / p;
  },
  NPV: a => { const r = num(a[0]); const vals = nums(a.slice(1)); return vals.reduce((s, v, i) => s + v / Math.pow(1 + r, i + 1), 0); },
  IRR: a => {
   const vals = nums([a[0]]); let g = a[1] != null ? num(a[1]) : 0.1;
   for (let it = 0; it < 100; it++) {
    let f = 0, df = 0;
    for (let i = 0; i < vals.length; i++) { const d = Math.pow(1 + g, i); f += vals[i] / d; df -= i * vals[i] / (d * (1 + g)); }
    if (Math.abs(f) < 1e-7) return g;
    if (df === 0) break;
    g -= f / df;
   }
   throw new FErr(ERR.NUM);
  },
  RATE: a => {
   const n = num(a[0]), pmt = num(a[1]), pv = num(a[2]), fv = a[3] != null ? num(a[3]) : 0;
   let r = a[5] != null ? num(a[5]) : 0.1;
   for (let it = 0; it < 100; it++) {
    const p = Math.pow(1 + r, n);
    const f = pv * p + pmt * (p - 1) / r + fv;
    const df = n * pv * Math.pow(1 + r, n - 1) + pmt * (n * Math.pow(1 + r, n - 1) * r - (p - 1)) / (r * r);
    if (Math.abs(f) < 1e-7) return r;
    if (!isFinite(df) || df === 0) break;
    r -= f / df;
   }
   throw new FErr(ERR.NUM);
  },
  // B1A7: Date / Workdays
  EOMONTH: a => { const d = fromSerial(num(a[0])); const m = Math.floor(num(a[1])); return (Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m + 1, 0) - EPOCH) / 86400000; },
  NETWORKDAYS: a => {
   let s = Math.floor(num(a[0])), e = Math.floor(num(a[1]));
   const neg = s > e ? -1 : 1; if (s > e) [s, e] = [e, s];
   if (s < 0 || e > LASTDAY) throw new FErr(ERR.NUM);
   const hol = new Set(a[2] ? flat([a[2]]).map(x => Math.floor(num(x.v))) : []);
   let n = 0;
   for (let d = s; d <= e; d++) { const dow = fromSerial(d).getUTCDay(); if (dow !== 0 && dow !== 6 && !hol.has(d)) n++; }
   return n * neg;
  },
  WORKDAY: a => {
   let d = Math.floor(num(a[0])), left = Math.trunc(num(a[1]));
   const step = left < 0 ? -1 : 1; left = Math.abs(left);
   if (d < 0 || d > LASTDAY || left > LASTDAY) throw new FErr(ERR.NUM);
   const hol = new Set(a[2] ? flat([a[2]]).map(x => Math.floor(num(x.v))) : []);
   while (left > 0) { d += step; if (d < 0 || d > LASTDAY) throw new FErr(ERR.NUM); const dow = fromSerial(d).getUTCDay(); if (dow !== 0 && dow !== 6 && !hol.has(d)) left--; }
   return d;
  },
  DATEVALUE: a => { const d = parseDate(str(a[0])); if (d == null) throw new FErr(ERR.VAL); return Math.floor(d); },
  TIMEVALUE: a => { const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(str(a[0]).trim()); if (!m) throw new FErr(ERR.VAL); return (+m[1] * 3600 + +m[2] * 60 + +(m[3] || 0)) / 86400; },
  SECOND: a => fromSerial(num(a[0])).getUTCSeconds(),
  WEEKNUM: a => { const d = fromSerial(num(a[0])); const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); const days = Math.floor((d - jan1) / 86400000); return Math.ceil((days + jan1.getUTCDay() + 1) / 7); },
  ISOWEEKNUM: a => { const d = fromSerial(num(a[0])); const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const day = tmp.getUTCDay() || 7; tmp.setUTCDate(tmp.getUTCDate() + 4 - day); const ys = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1)); return Math.ceil((((tmp - ys) / 86400000) + 1) / 7); },
  // B1A7: Dynamic Arrays / Info
  TRANSPOSE: a => { const t = rng(a[0]); const h = t.length, w = (t[0] || []).length; const out = []; for (let c = 0; c < w; c++) { const row = []; for (let r = 0; r < h; r++) row.push(t[r][c]); out.push(row); } return { spill: out }; },
  UNIQUE: a => {
   const t = rng(a[0]); const seen = new Set(); const out = [];
   for (const r of t) { const k = JSON.stringify(r); if (!seen.has(k)) { seen.add(k); out.push(r); } }
   return { spill: out.length ? out : [['']] };
  },
  SORT: a => {
   const t = rng(a[0]).map(r => r.slice());
   const col = (a[1] != null ? Math.max(1, num(a[1])) : 1) - 1;
   const ord = a[2] != null ? num(a[2]) : 1;
   t.sort((x, y) => {
    const xv = x[col], yv = y[col];
    const c = (typeof xv === 'number' && typeof yv === 'number') ? xv - yv : String(xv == null ? '' : xv).localeCompare(String(yv == null ? '' : yv), 'ko');
    return ord < 0 ? -c : c;
   });
   return { spill: t };
  },
  FILTER: a => {
   const t = rng(a[0]), inc = rng(a[1]);
   const out = [];
   for (let r = 0; r < t.length; r++) {
    const flag = inc[r] ? inc[r][0] : (inc[0] && inc[0][r]);
    if (flag === true || (typeof flag === 'number' && flag !== 0)) out.push(t[r]);
   }
   if (!out.length) { if (a[2] !== undefined) return a[2]; throw new FErr(ERR.NA); }
   return { spill: out };
  },
  TEXTSPLIT: a => { const s = str(a[0]), cd = a[1] != null ? str(a[1]) : ','; return { spill: [s.split(cd)] }; },
  ADDRESS: a => { const r = Math.floor(num(a[0])), c = Math.floor(num(a[1])), abs = a[2] != null ? num(a[2]) : 1; return (abs === 1 || abs === 3 ? '$' : '') + colName(c - 1) + (abs === 1 || abs === 2 ? '$' : '') + r; },
  ISNA: a => a[0] === ERR.NA,
  ISERR: a => isErr(a[0]) && a[0] !== ERR.NA,
  ISLOGICAL: a => typeof a[0] === 'boolean',
  N: a => typeof a[0] === 'number' ? a[0] : typeof a[0] === 'boolean' ? (a[0] ? 1 : 0) : 0,
  TYPE: a => a[0] == null || typeof a[0] === 'number' ? 1 : isErr(a[0]) ? 16 : typeof a[0] === 'boolean' ? 4 : Array.isArray(a[0]) ? 64 : 2,
  // B1A8: Dynamic arrays, text extraction, statistics & regression
  SEQUENCE: a => {
   const rows = Math.max(1, Math.min(1000, Math.floor(num(a[0]))));
   const cols = Math.max(1, Math.min(100, a[1] != null ? Math.floor(num(a[1])) : 1));
   const start = a[2] != null ? num(a[2]) : 1;
   const step = a[3] != null ? num(a[3]) : 1;
   const out = []; let cur = start;
   for (let r = 0; r < rows; r++) { const row = []; for (let c = 0; c < cols; c++) { row.push(cur); cur += step; } out.push(row); }
   return { spill: out };
  },
  RANDARRAY: a => {
   const rows = Math.max(1, Math.min(1000, a[0] != null ? Math.floor(num(a[0])) : 1));
   const cols = Math.max(1, Math.min(100, a[1] != null ? Math.floor(num(a[1])) : 1));
   const mn = a[2] != null ? num(a[2]) : 0;
   const mx = a[3] != null ? num(a[3]) : 1;
   const isInt = a[4] ? bool(a[4]) : false;
   if (mx < mn) throw new FErr(ERR.VAL);
   const out = [];
   for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
     row.push(isInt ? Math.floor(mn) + Math.floor(Math.random() * (Math.floor(mx) - Math.floor(mn) + 1)) : mn + Math.random() * (mx - mn));
    }
    out.push(row);
   }
   return { spill: out };
  },
  TEXTBEFORE: a => {
   const s = str(a[0]), d = str(a[1]), inst = a[2] != null ? Math.trunc(num(a[2])) : 1;
   if (!d) return '';
   if (inst === 0) throw new FErr(ERR.VAL);
   if (inst > 0) {
    let idx = -1;
    for (let k = 0; k < inst; k++) { idx = s.indexOf(d, idx + 1); if (idx < 0) throw new FErr(ERR.NA); }
    return s.slice(0, idx);
   }
   let idx = s.length;
   for (let k = 0; k < -inst; k++) { idx = s.lastIndexOf(d, idx - 1); if (idx < 0) throw new FErr(ERR.NA); }
   return s.slice(0, idx);
  },
  TEXTAFTER: a => {
   const s = str(a[0]), d = str(a[1]), inst = a[2] != null ? Math.trunc(num(a[2])) : 1;
   if (!d) return s;
   if (inst === 0) throw new FErr(ERR.VAL);
   if (inst > 0) {
    let idx = -1;
    for (let k = 0; k < inst; k++) { idx = s.indexOf(d, idx + 1); if (idx < 0) throw new FErr(ERR.NA); }
    return s.slice(idx + d.length);
   }
   let idx = s.length;
   for (let k = 0; k < -inst; k++) { idx = s.lastIndexOf(d, idx - 1); if (idx < 0) throw new FErr(ERR.NA); }
   return s.slice(idx + d.length);
  },
  'RANK.EQ': a => FN.RANK(a),
  PERCENTILE: a => {
   const n = nums([a[0]]).sort((x, y) => x - y);
   const k = num(a[1]);
   if (!n.length || k < 0 || k > 1) throw new FErr(ERR.NUM);
   if (n.length === 1) return n[0];
   const idx = k * (n.length - 1), lo = Math.floor(idx), hi = Math.ceil(idx);
   return n[lo] + (n[hi] - n[lo]) * (idx - lo);
  },
  'PERCENTILE.INC': a => FN.PERCENTILE(a),
  'STDEV.S': a => FN.STDEV(a),
  'STDEV.P': a => { const n = nums(a); if (!n.length) throw new FErr(ERR.DIV); const m = n.reduce((s, v) => s + v, 0) / n.length; return Math.sqrt(n.reduce((s, v) => s + (v - m) ** 2, 0) / n.length); },
  'VAR.S': a => FN.VAR(a),
  'VAR.P': a => { const n = nums(a); if (!n.length) throw new FErr(ERR.DIV); const m = n.reduce((s, v) => s + v, 0) / n.length; return n.reduce((s, v) => s + (v - m) ** 2, 0) / n.length; },
  CORREL: a => {
   const xs = flat([a[0]]).map(o => o.v), ys = flat([a[1]]).map(o => o.v);
   if (xs.length !== ys.length) throw new FErr(ERR.NA);
   const px = [], py = [];
   for (let i = 0; i < xs.length; i++) if (typeof xs[i] === 'number' && typeof ys[i] === 'number') { px.push(xs[i]); py.push(ys[i]); }
   if (px.length < 2) throw new FErr(ERR.DIV);
   const mx = px.reduce((s, v) => s + v, 0) / px.length, my = py.reduce((s, v) => s + v, 0) / py.length;
   let sxy = 0, sxx = 0, syy = 0;
   for (let i = 0; i < px.length; i++) { const dx = px[i] - mx, dy = py[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
   if (!sxx || !syy) throw new FErr(ERR.DIV);
   return sxy / Math.sqrt(sxx * syy);
  },
  SLOPE: a => {
   const ys = flat([a[0]]).map(o => o.v), xs = flat([a[1]]).map(o => o.v);
   if (xs.length !== ys.length) throw new FErr(ERR.NA);
   const px = [], py = [];
   for (let i = 0; i < xs.length; i++) if (typeof xs[i] === 'number' && typeof ys[i] === 'number') { px.push(xs[i]); py.push(ys[i]); }
   if (px.length < 2) throw new FErr(ERR.DIV);
   const mx = px.reduce((s, v) => s + v, 0) / px.length, my = py.reduce((s, v) => s + v, 0) / py.length;
   let sxy = 0, sxx = 0;
   for (let i = 0; i < px.length; i++) { const dx = px[i] - mx; sxy += dx * (py[i] - my); sxx += dx * dx; }
   if (!sxx) throw new FErr(ERR.DIV);
   return sxy / sxx;
  },
  INTERCEPT: a => {
   const ys = flat([a[0]]).map(o => o.v), xs = flat([a[1]]).map(o => o.v);
   if (xs.length !== ys.length) throw new FErr(ERR.NA);
   const px = [], py = [];
   for (let i = 0; i < xs.length; i++) if (typeof xs[i] === 'number' && typeof ys[i] === 'number') { px.push(xs[i]); py.push(ys[i]); }
   if (px.length < 2) throw new FErr(ERR.DIV);
   const mx = px.reduce((s, v) => s + v, 0) / px.length, my = py.reduce((s, v) => s + v, 0) / py.length;
   const sl = FN.SLOPE([a[0], a[1]]);
   return my - sl * mx;
  },
  FORECAST: a => { const x = num(a[0]); return FN.INTERCEPT([a[1], a[2]]) + FN.SLOPE([a[1], a[2]]) * x; },
  LET: a => a[a.length - 1], LAMBDA: () => 0, MAP: () => 0, REDUCE: () => 0, SCAN: () => 0, BYROW: () => 0, BYCOL: () => 0, MAKEARRAY: () => 0,
 };
 const eq = (a, b) => typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b || (a != null && b != null && String(a) === String(b) && typeof a === typeof b);

 // ---------- book ----------
 class Book {
  constructor(sheets, names) { this.sheets = sheets; this.names = names || {}; this.locals = null; this.cache = new Map(); this.stack = new Set(); this.ast = new Map(); this.spills = new Map(); this.spans = new Map(); this.wide = new Set(); this.calls = 0; this.ready = new Set(); this.may = new Map(); this.filling = null; }
  // arrays fill the empty cells next to them, so formulas that can give one are worked out before an empty cell is read
  spread(si) {
   if (this.ready.has(si)) return; this.ready.add(si); const sh = this.sheets[si]; if (!sh) return; const list = []; for (const a in sh.cells) { const v = sh.cells[a].v; if (typeof v === 'string' && v[0] === '=' && v.length > 1 && this.many(v)) list.push(a); } if (!list.length) return;
   const was = this.filling, stack = this.stack, own = this.locals; this.filling = new Set(); this.stack = new Set(); this.locals = null; for (let turn = 0; turn < 4; turn++) { this.filling.clear(); for (const a of list) this.value(si, a); if (!Array.from(this.filling).some(k => this.spills.has(k))) break; this.cache.clear(); } this.filling = was; this.stack = stack; this.locals = own;
  }
  many(v) { let m = this.may.get(v); if (m === undefined) { const f = v.replace(/"(?:[^"]|"")*"/g, '""'); m = MANY.test(f) || LINE.test(f) || Object.keys(this.names).some(k => /LAMBDA|[{:]/i.test(String(this.names[k])) && f.toUpperCase().includes(k.toUpperCase())); this.may.set(v, m); } return m; }
  spilled(si, a) { this.spread(si); return this.spills.has(si + '!' + a); }
  invalidate() { this.ready.clear(); this.may.clear(); this.cache.clear(); this.spills.clear(); this.spans.clear(); this.wide.clear(); this.cf = null; }
  sheetIndex(name) {
   if (name == null) return -1;
   const i = this.sheets.findIndex(s => s.name === name || s.name.toLowerCase() === String(name).toLowerCase());
   return i;
  }
  raw(si, a) { const sh = this.sheets[si]; const c = sh && sh.cells[a]; return c ? c.v : null; }
  value(si, a) {
   const key = si + '!' + a;
   if (this.cache.has(key)) return this.cache.get(key);
   const raw = this.raw(si, a);
   let v;
   if (raw == null || raw === '') { this.spread(si); if (this.spills.has(key)) return this.spills.get(key); if (this.filling) { this.filling.add(key); return raw; } }
   if (typeof raw === 'string' && raw[0] === '=' && raw.length > 1) {
    if (this.stack.has(key)) return ERR.CIRC;
    if (!this.stack.size) this.calls = 0; this.stack.add(key);
    try { v = this.evalFormula(si, raw.slice(1)); }
    catch (e) { v = e instanceof FErr ? e.code : ERR.VAL; }
    this.stack.delete(key);
    if (Array.isArray(v) && this.grid(v)) v = { spill: v };
    if (v && v.lambda) v = '#CALC!';
    if (v && v.spill) {
     const p = parseAddr(a);
     if (p) {
      const wide = Math.max(1, ...v.spill.map(q => q.length)); let stop = null; if (v.spill.length > 1 || wide > 1) { for (let dr = 0; dr < v.spill.length && !stop; dr++) for (let dc = 0; dc < wide; dc++) if (dr || dc) { const t = addr(p.r + dr, p.c + dc), x = this.raw(si, t); if (x != null && x !== '') { stop = t; break; } } this.spans.set(key, { h: v.spill.length, w: wide, stop }); }
      if (stop) v = { spill: [['#SPILL!']] };
      for (let dr = 0; dr < v.spill.length; dr++) for (let dc = 0; dc < (v.spill[dr] || []).length; dc++) {
       if (dr === 0 && dc === 0) continue;
       let q = v.spill[dr][dc]; if (q && q.range) q = q.range[0] ? q.range[0][0] : null; if (Array.isArray(q)) q = Array.isArray(q[0]) ? q[0][0] : q[0];
       this.spills.set(si + '!' + addr(p.r + dr, p.c + dc), q === undefined ? null : typeof q === 'number' && !isFinite(q) ? ERR.NUM : q);
      }
     }
     v = v.spill[0] ? v.spill[0][0] : '';
    }
    if (v && v.range) v = v.range[0] ? v.range[0][0] : null;
    if (Array.isArray(v)) v = v[0] && v[0][0];
    if (v == null) v = 0;
    if (typeof v === 'number' && !isFinite(v)) v = ERR.NUM;
    if (v === ERR.NAME) { const cell = this.sheets[si].cells[a]; if (cell && cell.c != null) v = cell.c; } // function we do not know: keep the value the file was saved with
   } else if (typeof raw === 'string' && raw[0] === "'") v = raw.slice(1);
   else if (raw == null && this.spills.has(key)) v = this.spills.get(key);
   else v = raw == null ? null : raw;
   this.cache.set(key, v);
   return v;
  }
  evalFormula(si, src) {
   let ast = this.ast.get(src);
   if (!ast) { ast = parse(src); this.ast.set(src, ast); }
   return this.ev(ast, si);
  }
  range(si, sheetName, a, b, skip) {
   const s = sheetName != null ? this.sheetIndex(sheetName) : si;
   if (s < 0) throw new FErr(ERR.REF);
   const p = parseAddr(a), q = parseAddr(b || a);
   if (!p || !q) throw new FErr(ERR.REF);
   let r1 = Math.min(p.r, q.r), r2 = Math.max(p.r, q.r), c1 = Math.min(p.c, q.c), c2 = Math.max(p.c, q.c);
   // clamp whole-column ranges to used area
   if (c2 - c1 > 5000) { let maxC = 0; for (const k in this.sheets[s].cells) { const m = parseAddr(k); if (m && m.c > maxC) maxC = m.c; } c2 = Math.min(c2, Math.max(c1, maxC)); }
   if (r2 - r1 > 5000) { let maxR = 0; for (const k in this.sheets[s].cells) { const m = parseAddr(k); if (m && m.r > maxR) maxR = m.r; } r2 = Math.min(r2, maxR); }
   const out = [];
   for (let r = r1; r <= r2; r++) { const row = []; for (let c = c1; c <= c2; c++) { if (skip && skip(s, r, c)) { row.push(null); continue; } const v = this.value(s, addr(r, c)); if (isErr(v) && v === ERR.CIRC) throw new FErr(ERR.CIRC); row.push(v); } out.push(row); }
   return out;
  }
  ev(n, si) {
   switch (n.t) {
    case 'lit': return n.v;
    case 'neg': return this.each(this.ev(n.e, si), null, v => -num(v));
    case 'pct': return this.each(this.ev(n.e, si), null, v => num(v) / 100);
    case 'ref':
     if (n.b) return { range: this.range(si, n.sheet, n.a, n.b) };
     { const s = n.sheet != null ? this.sheetIndex(n.sheet) : si; if (s < 0) throw new FErr(ERR.REF); const v = this.value(s, n.a.replace(/\$/g, '').toUpperCase()); if (isErr(v)) throw new FErr(v); return v; }
    case 'name': {
     if (this.locals) {
      const lk = Object.keys(this.locals).find(k => k.toLowerCase() === n.v.toLowerCase());
      if (lk !== undefined) return this.locals[lk];
     }
     const ref = this.names[n.v] || this.names[Object.keys(this.names).find(k => k.toLowerCase() === n.v.toLowerCase())];
     if (ref) return this.evalFormula(si, String(ref).replace(/^=/, ''));
     throw new FErr(ERR.NAME);
    }
    case 'val': return n.v;
    case 'call': { const l = this.ev(n.f, si); if (!l || !l.lambda) throw new FErr(ERR.VAL); return this.apply(l, n.args.map(a => this.ev(a, si))); }
    case 'arr': return n.items.map(r => r.map(e => this.ev(e, si)));
    case 'bin': {
     return this.each(this.ev(n.l, si), this.ev(n.r, si), (l, r) => { switch (n.op) {
      case '+': return num(l) + num(r);
      case '-': return num(l) - num(r);
      case '*': return num(l) * num(r);
      case '/': { const d = num(r); if (d === 0) throw new FErr(ERR.DIV); return num(l) / d; }
      case '^': return num(l) ** num(r);
      case '&': return str(l) + str(r);
      default: return compare(n.op, l, r);
     } });
    }
    case 'fn': {
     if (n.name === 'LAMBDA') { if (!n.args.length || n.args.slice(0, -1).some(a => a.t !== 'name')) throw new FErr(ERR.VAL); return { lambda: { p: n.args.slice(0, -1).map(a => a.v.toUpperCase()), body: n.args[n.args.length - 1], env: this.locals, si } }; }
     const own = this.local(n.name); if (own && own.lambda) return this.apply(own, n.args.map(a => this.ev(a, si)));
     if (OVER.has(n.name)) return this.over(n, si);
     const f = FN[n.name];
     if (!f) { const k = Object.keys(this.names).find(q => q.toUpperCase() === n.name), l = k && this.evalFormula(si, String(this.names[k]).replace(/^=/, '')); if (l && l.lambda) return this.apply(l, n.args.map(a => this.ev(a, si))); throw new FErr(ERR.NAME); }
     if (n.name === 'ISFORMULA' || n.name === 'FORMULATEXT') {
      const q = n.args[0]; if (!q || q.t !== 'ref') throw new FErr(ERR.VAL); const s = q.sheet != null ? this.sheetIndex(q.sheet) : si; if (s < 0) throw new FErr(ERR.REF);
      const v = this.raw(s, q.a.replace(/\$/g, '').toUpperCase()), is = typeof v === 'string' && v[0] === '=' && v.length > 1; if (n.name === 'ISFORMULA') return is; if (!is) throw new FErr(ERR.NA); return v;
     }
     // a condition or a value that is a whole range is worked out cell by cell
     if ((n.name === 'IFERROR' || n.name === 'IFNA') && n.args.length) {
      let g = null; try { g = this.grid(this.ev(n.args[0], si)); } catch (e) { if (!(e instanceof FErr)) throw e; }
      if (g) { const alt = this.ev(n.args[1], si); return this.every([{ range: g }, alt], (v, o) => isErr(v) && (n.name === 'IFERROR' || v === ERR.NA) ? o : v, true); }
     }
     if (n.name === 'IF' && n.args.length) { const c = this.ev(n.args[0], si); if (this.grid(c)) return this.every([c, n.args[1] ? this.ev(n.args[1], si) : true, n.args[2] ? this.ev(n.args[2], si) : false], (q, x, y) => { if (isErr(q)) return q; const v = bool(q) ? x : y; return v == null ? 0 : v; }, true); }
     if (/^IS(ERROR|ERR|NA)$/.test(n.name) && n.args.length) { let g = null; try { g = this.grid(this.ev(n.args[0], si)); } catch (e) { if (!(e instanceof FErr)) throw e; } if (g) return { spill: g.map(r => r.map(v => f([v]))) }; }
     if (n.name === 'IFERROR' || n.name === 'IFNA') {
      try { const v = this.scalarMaybe(this.ev(n.args[0], si)); if (isErr(v) && (n.name === 'IFERROR' || v === ERR.NA)) return this.ev(n.args[1], si); return v; }
      catch (e) { if (e instanceof FErr && (n.name === 'IFERROR' || e.code === ERR.NA)) return this.ev(n.args[1], si); throw e; }
     }
     if (n.name === 'ISERROR' || n.name === 'ISERR' || n.name === 'ISNA') {
      let v; try { v = this.scalar(this.ev(n.args[0], si)); } catch (e) { if (!(e instanceof FErr)) throw e; v = e.code; }
      return f([v]);
     }
     if (n.name === 'INDIRECT') {
      const refStr = str(this.scalar(this.ev(n.args[0], si)));
      return this.evalFormula(si, refStr.replace(/^=/, ''));
     }
     if (n.name === 'OFFSET' && n.args[0] && n.args[0].t === 'ref') {
      const base = parseAddr(n.args[0].a);
      if (!base) throw new FErr(ERR.REF);
      const dr = num(this.scalar(this.ev(n.args[1], si))), dc = num(this.scalar(this.ev(n.args[2], si)));
      const h = n.args[3] ? num(this.scalar(this.ev(n.args[3], si))) : 1;
      const w = n.args[4] ? num(this.scalar(this.ev(n.args[4], si))) : 1;
      const r0 = base.r + dr, c0 = base.c + dc;
      if (r0 < 0 || c0 < 0) throw new FErr(ERR.REF);
      return { range: this.range(si, n.args[0].sheet, addr(r0, c0), addr(r0 + h - 1, c0 + w - 1)) };
     }
     if (n.name === 'ROW') { const a = n.args[0] && n.args[0].t === 'ref' ? parseAddr(n.args[0].a) : n.args.length ? null : this.here(); return a ? a.r + 1 : 1; }
     if (n.name === 'COLUMN') { const a = n.args[0] && n.args[0].t === 'ref' ? parseAddr(n.args[0].a) : n.args.length ? null : this.here(); return a ? a.c + 1 : 1; }
     if (n.name === 'SUBTOTAL' && n.args.length > 1) {
      // other subtotals and filtered rows never count; 101-111 also leave out rows hidden by hand
      const code = num(this.scalar(this.ev(n.args[0], si)));
      return f([code].concat(n.args.slice(1).map(x => x.t === 'ref' ? { range: this.range(si, x.sheet, x.a, x.b, (s, r, c) => {
       if (this.rowHidden && this.rowHidden(s, r)) return true;
       const sh = this.sheets[s];
       if (code > 100 && sh.rows && sh.rows[r + 1] === 0) return true;
       const raw = this.raw(s, addr(r, c)); return typeof raw === 'string' && /^=\s*SUBTOTAL\(/i.test(raw);
      }) } : this.ev(x, si))));
     }
     if (n.name === 'IF') {
      const c = bool(this.scalar(this.ev(n.args[0], si)));
      const pick = c ? n.args[1] : n.args[2];
      if (!pick) return c;
      return this.ev(pick, si);
     }
     if (n.name === 'FILTER') {
      const grid = v => v && v.spill ? { range: v.spill } : v;
      const rng1 = grid(this.ev(n.args[0], si));
      const inc = grid(this.ev(n.args[1], si));
      const fb = n.args[2] ? this.ev(n.args[2], si) : undefined;
      return f([rng1, inc, fb]);
     }
     if (n.name === 'LET') {
      if (n.args.length < 3 || n.args.length % 2 === 0) throw new FErr(ERR.VAL);
      const prev = this.locals;
      this.locals = Object.assign({}, prev);
      try {
       for (let i = 0; i < n.args.length - 1; i += 2) {
        if (!n.args[i] || n.args[i].t !== 'name') throw new FErr(ERR.NAME);
        this.locals[n.args[i].v.toUpperCase()] = this.ev(n.args[i + 1], si);
       }
       return this.ev(n.args[n.args.length - 1], si);
      } finally { this.locals = prev; }
     }
     const args = n.args.map(a => { const v = this.ev(a, si); return v && v.spill ? { range: v.spill } : v; });
     const RANGE_FN = /^(SUM|MODE|MODE\.SNGL|GCD|LCM|AVERAGE|MIN|MAX|COUNT|COUNTA|COUNTBLANK|PRODUCT|MEDIAN|STDEV|STDEV\.S|STDEV\.P|VAR|VAR\.S|VAR\.P|LARGE|SMALL|RANK|RANK\.EQ|PERCENTILE|PERCENTILE\.INC|CORREL|SLOPE|INTERCEPT|FORECAST|AND|OR|XOR|SUMIF|COUNTIF|AVERAGEIF|SUMIFS|COUNTIFS|AVERAGEIFS|MAXIFS|MINIFS|SUMPRODUCT|SUBTOTAL|NPV|IRR|VLOOKUP|HLOOKUP|XLOOKUP|MATCH|INDEX|ROWS|COLUMNS|CONCAT|TEXTJOIN|TRANSPOSE|UNIQUE|SORT|FILTER)$/;
     const whole = WHOLE.has(n.name) || RANGE_FN.test(n.name), at = LOOK[n.name] || (/^COUNTIFS$/.test(n.name) ? args.map((_, i) => i).filter(i => i % 2) : /^(SUM|AVERAGE|MAX|MIN)IFS$/.test(n.name) ? args.map((_, i) => i).filter(i => i && i % 2 === 0) : []);
     if (!whole) return args.some(a => this.grid(a)) ? this.every(args, (...v) => f(v)) : f(args.map(a => this.scalar(a)));
     if (at.some(i => this.grid(args[i]))) return this.every(at.map(i => args[i]), (...v) => { const q = args.slice(); at.forEach((i, k) => { q[i] = v[k]; }); return f(q); });
     return f(args);
    }
   }
   throw new FErr(ERR.VAL);
  }
  local(name) { const u = name.toUpperCase(); return this.locals && Object.prototype.hasOwnProperty.call(this.locals, u) ? this.locals[u] : undefined; }
  // a LAMBDA with its values filled in
  apply(l, vals) {
   l = l.lambda; if (l.native) return this.ev({ t: 'fn', name: l.native, args: vals.map(v => ({ t: 'val', v })) }, l.si); if (vals.length > l.p.length) throw new FErr(ERR.VAL); if (this.calls++ > 3e5) throw new FErr(ERR.NUM);
   const prev = this.locals; this.locals = Object.assign({}, l.env); l.p.forEach((k, i) => { const v = vals[i]; this.locals[k] = v && v.spill ? { range: v.spill } : v === undefined ? null : v; }); try { return this.ev(l.body, l.si); } finally { this.locals = prev; }
  }
  // MAP, REDUCE, SCAN, BYROW, BYCOL, MAKEARRAY: a LAMBDA (or the name of a function) over many cells
  over(n, si) {
   const last = n.args[n.args.length - 1]; if (!last || n.args.length < 2) throw new FErr(ERR.VAL); const own = last.t === 'name' && this.local(last.v), fn = last.t === 'name' && !own && FN[last.v.toUpperCase()] ? { lambda: { native: last.v.toUpperCase(), si } } : this.ev(last, si); if (!fn || !fn.lambda) throw new FErr(ERR.VAL);
   const list = v => v && (v.spill || v.range) || (Array.isArray(v) ? v : [[v]]), a = n.args.slice(0, -1).map(x => this.ev(x, si)), one = v => { if (v && v.lambda) throw new FErr(ERR.VAL); if (this.grid(v)) throw new FErr('#CALC!'); v = this.scalar(v); return v == null ? 0 : v; }, run = (...v) => { try { return one(this.apply(fn, v)); } catch (e) { if (!(e instanceof FErr)) throw e; return e.code; } };
   if (n.name === 'MAKEARRAY') { const r = Math.floor(num(this.scalar(a[0]))), c = Math.floor(num(this.scalar(a[1]))); if (!(r > 0 && c > 0 && r * c <= 2e5)) throw new FErr(ERR.VAL); return { spill: Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => run(i + 1, j + 1))) }; }
   if (n.name === 'MAP') { const G = a.map(list), h = Math.max(...G.map(g => g.length)), w = Math.max(...G.map(g => (g[0] || []).length)); return { spill: Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => { const v = G.map(g => g[r] && c < g[r].length ? g[r][c] : ERR.NA); return run(...v); })) }; }
   if (n.name === 'BYROW') return { spill: list(a[0]).map(r => [run({ range: [r] })]) }; if (n.name === 'BYCOL') { const g = list(a[0]); return { spill: [(g[0] || []).map((_, c) => run({ range: g.map(r => [r[c]]) }))] }; }
   if (a.length < 2) throw new FErr(ERR.VAL); let acc = a[0]; const g = list(a[1]); if (n.name === 'REDUCE') { for (const r of g) for (const v of r) acc = this.apply(fn, [acc, v]); return acc; } return { spill: g.map(r => r.map(v => acc = run(acc, v))) };
  }
  here() { const k = Array.from(this.stack).pop(); return k ? parseAddr(k.slice(k.indexOf('!') + 1)) : null; }
  // the cell being worked out goes over a range cell by cell: files have to say so
  note() { const k = Array.from(this.stack).pop(); if (k) this.wide.add(k); }
  // the cells of a value that holds more than one, otherwise null
  grid(v) { const g = v && v.spill ? v.spill : v && v.range ? v.range : Array.isArray(v) ? v : null; return g && (g.length > 1 || (g[0] || []).length > 1) ? g : null; }
  // fn over every cell of several values side by side; single ones are used for all. keep: errors are handed to fn
  every(vals, fn, keep) {
   const G = vals.map(v => this.grid(v)), one = vals.map((v, i) => G[i] ? null : v && (v.spill || v.range || Array.isArray(v)) ? ((v.spill || v.range || v)[0] || [])[0] : v), h = Math.max(1, ...G.map(g => g ? g.length : 1)), w = Math.max(1, ...G.map(g => g ? (g[0] || []).length : 1)), out = [];
   this.note(); for (let r = 0; r < h; r++) { const row = []; for (let c = 0; c < w; c++) { const q = G.map((g, i) => { if (!g) return one[i]; const x = g[g.length === 1 ? 0 : r], v = x && x[x.length === 1 ? 0 : c]; return v === undefined ? ERR.NA : v; }), e = keep ? undefined : q.find(isErr); let v; if (e !== undefined) v = e; else try { v = fn(...q); if (v && (v.spill || v.range)) v = (v.spill || v.range)[0][0]; } catch (x) { if (!(x instanceof FErr)) throw x; v = x.code; } row.push(v); } out.push(row); }
   return { spill: out };
  }
  // one operation over single values, or over every cell when a side is a range or an array
  each(a, b, fn) {
   const grid = v => v && v.spill ? v.spill : v && v.range ? v.range : Array.isArray(v) ? v : null;
   const A = grid(a), B = grid(b);
   if (!A && !B) return fn(a, b);
   const h = Math.max(A ? A.length : 1, B ? B.length : 1), w = Math.max(A ? (A[0] || []).length : 1, B ? (B[0] || []).length : 1);
   const at = (g, v, r, c) => { if (!g) return v; const row = g[g.length === 1 ? 0 : r]; const x = row && row[row.length === 1 ? 0 : c]; return x === undefined ? ERR.NA : x; };
   if (h * w === 1) { const l = at(A, a, 0, 0), r = at(B, b, 0, 0); if (isErr(l)) throw new FErr(l); if (isErr(r)) throw new FErr(r); return fn(l, r); }
   const out = []; this.note();
   for (let r = 0; r < h; r++) { const row = []; for (let c = 0; c < w; c++) { const l = at(A, a, r, c), q = at(B, b, r, c); let v; if (isErr(l)) v = l; else if (isErr(q)) v = q; else try { v = fn(l, q); } catch (e) { if (!(e instanceof FErr)) throw e; v = e.code; } row.push(v); } out.push(row); }
   return { spill: out };
  }
  scalar(v) { if (v && v.spill) v = { range: v.spill }; if (v && v.range) { const x = v.range[0] && v.range[0][0]; if (isErr(x)) throw new FErr(x); return x; } if (Array.isArray(v)) return v[0] && v[0][0]; return v; }
  scalarMaybe(v) { return this.scalar(v); }
  display(si, a) {
   const v = this.value(si, a);
   const cell = this.sheets[si].cells[a];
   return formatValue(v, cell && cell.s && cell.s.fmt);
  }
 }
 function compare(op, l, r) {
  let c;
  if (typeof l === 'number' && typeof r === 'number') { c = l - r; if (Math.abs(c) < Math.abs(l) * 1e-15) c = 0; } // 0.1+0.2 equals 0.3, as in other spreadsheets
  else if (l == null || l === '' ) c = (r == null || r === '') ? 0 : typeof r === 'number' ? 0 - r : -1;
  else c = String(l).toLowerCase().localeCompare(String(r == null ? '' : r).toLowerCase());
  switch (op) { case '=': return c === 0; case '<>': return c !== 0; case '<': return c < 0; case '>': return c > 0; case '<=': return c <= 0; case '>=': return c >= 0; }
 }

 // ---------- number formats ----------
 function formatValue(v, fmt) {
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v !== 'number') return String(v);
  if (!fmt || fmt === 'General' || fmt === 'general') return fmtGeneral(v);
  if (fmt === '@') return fmtGeneral(v);
  const parts = sections(fmt), sec = sectionOf(v, parts), own = parts.some(p => COND.test(p));
  if (sec === 1 && !own) v = -v;
  let f = parts[sec].replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '');
  if (/[ymdhs]|aaa/i.test(f.replace(/"[^"]*"/g, '')) && !/[#0]/.test(f)) return formatDate(v, f);
  if (parts.length > 1 && !/[#0?]/.test(f.replace(/"[^"]*"/g, ''))) return /^general$/i.test(f) ? fmtGeneral(v) : f.replace(/"([^"]*)"/g, '$1').replace(/\\(.)/g, '$1').replace(/_./g, ' ');
  const bare = f.replace(/"[^"]*"|\\./g, ''), lit = s => s.replace(/"([^"]*)"|\\(.)/g, (_, a, b) => a != null ? a : b).replace(/[_*]./g, '');
  const sci = /[0#]*\.?[0#]*[eE][+-]0+/.exec(f), frac = !sci && /(#*0*) *([?#0]+)\/([?#0]+|\d+)/.exec(f);
  if (sci) { const d = (/\.([0#]+)/.exec(sci[0]) || [, ''])[1].length, w = (/0+$/.exec(sci[0]) || ['00'])[0].length, [m, x] = v.toExponential(d).split('e'); return lit(f.slice(0, sci.index)) + m + 'E' + (x[0] === '-' ? '-' : /[eE]\+/.test(sci[0]) ? '+' : '') + x.slice(1).padStart(w, '0') + lit(f.slice(sci.index + sci[0].length)); }
  if (frac) return lit(f.slice(0, frac.index)) + fraction(v, frac) + lit(f.slice(frac.index + frac[0].length));
  const pct = /%/.test(f), cut = /[#0](,+)(?=[^#0,.]*$)/.exec(bare); if (cut) { v /= 1000 ** cut[1].length; f = f.replace(/([#0]),+(?=[^#0,.]*$)/, '$1'); }
  let n = pct ? v * 100 : v;
  const neg = n < 0; if (neg) n = -n;
  const m = /([#0,]*)(?:\.([0#]+))?/.exec(f.replace(/"[^"]*"|\\./g, '').replace(/[^#0,.]/g, ' ').trim()) || [];
  const dec = m[2] ? m[2].length : 0;
  const grouping = /,(?=[#0])/.test(m[1] || '');
  let s = n.toFixed(dec);
  const must = m[2] ? m[2].replace(/#+$/, '').length : 0, whole = (m[1] || '').replace(/[^0]/g, '').length;
  if (dec > must) { const [i, d] = s.split('.'); let k = d.length; while (k > must && d[k - 1] === '0') k--; s = k ? i + '.' + d.slice(0, k) : i; }
  if (whole > 1) { const [i, d] = s.split('.'); s = i.padStart(whole, '0') + (d ? '.' + d : ''); }
  if (grouping) { const [i, d] = s.split('.'); s = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : ''); }
  const prefix = (/^([^#0]*?)[#0]/.exec(f.replace(/"([^"]*)"/g, '$1')) || [])[1] || '';
  const suffix = (/[#0%]([^#0%]*)$/.exec(f.replace(/"([^"]*)"/g, '$1')) || [])[1] || '';
  return (neg ? '-' : '') + prefix.replace(/[\\_*]/g, '') + s + (pct ? '%' : '') + suffix.replace(/[\\_*]/g, '').replace(/%/, '');
 }
 // the parts of a format between semicolons, and which one a number uses: "[>=100]…;[Red]…" conditions first, then plus;minus;zero
 const sections = fmt => String(fmt).split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/), COND = /\[(<=|>=|<>|<|>|=)(-?[\d.]+)\]/;
 function sectionOf(v, parts) {
  if (!parts.some(p => COND.test(p))) return v < 0 && parts.length > 1 ? 1 : v === 0 && parts.length > 2 ? 2 : 0;
  const i = parts.findIndex(p => { const m = COND.exec(p), n = m && +m[2]; return !m || { '<=': v <= n, '>=': v >= n, '<>': v !== n, '<': v < n, '>': v > n, '=': v === n }[m[1]]; }); return i < 0 ? parts.length - 1 : i;
 }
 const COLORS = { black: '000000', 검정: '000000', blue: '1A56DB', 파랑: '1A56DB', cyan: '00838F', 녹청: '00838F', green: '137333', 녹색: '137333', magenta: 'A8198F', 자홍: 'A8198F', red: 'D93025', 빨강: 'D93025', yellow: 'B06000', 노랑: 'B06000', white: 'FFFFFF', 흰색: 'FFFFFF' };
 function formatColor(v, fmt) { const p = sections(fmt), m = /\[([A-Za-z가-힣]+)\]/.exec((p[sectionOf(v, p)] || '').replace(/"[^"]*"/g, '')); return m && COLORS[m[1].toLowerCase()] || ''; }
 function fraction(v, m) {
  const neg = v < 0, x = Math.abs(v), mixed = m[1] !== '', fixed = /^\d*[1-9]\d*$/.test(m[3]) ? +m[3] : 0, max = 10 ** Math.min(3, m[3].length) - 1; let w = mixed ? Math.floor(x) : 0, r = x - w, n = 0, d = fixed || 1;
  if (fixed) n = Math.round(r * d); else { let best = Infinity; for (let q = 1; q <= max; q++) { const p = Math.round(r * q), e = Math.abs(r - p / q); if (e < best - 1e-12) { best = e; n = p; d = q; if (e < 1e-12) break; } } }
  if (mixed && n === d) { w++; n = 0; } const s = n || !mixed ? (w ? w + ' ' : '') + n + '/' + d : String(w); return (neg && (w || n) ? '-' : '') + s;
 }
 function formatDate(v, f) {
  const d = fromSerial(v);
  const Y = d.getUTCFullYear(), M = d.getUTCMonth() + 1, D = d.getUTCDate(), h = d.getUTCHours(), mi = d.getUTCMinutes(), s = d.getUTCSeconds();
  const p = n => String(n).padStart(2, '0');
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const half = /AM\/PM/i.test(f), H = half ? h % 12 || 12 : h, words = [];
  const minutes = (all, off, t) => /h[^ymd]*$/i.test(all.slice(0, off)) || /^[^ymdh]*s/i.test(all.slice(off + t.length));
  return f.replace(/"([^"]*)"|\\(.)/g, (_, a, b) => { words.push(a == null ? b : a); return '\u0001' + '\u0002'.repeat(words.length) + '\u0001'; }).replace(/\[h+\]|\[m+\]|\[s+\]|yyyy|yy|mmmm|mm|m|dddd|ddd|dd|d|aaaa|aaa|hh|h|ss|s|AM\/PM/gi, (t, off, all) => {
   const l = t.toLowerCase();
   if (l[0] === '[') return Math.floor(v * (l[1] === 'h' ? 24 : l[1] === 'm' ? 1440 : 86400) + 1e-6);
   if (l === 'aaaa') return days[d.getUTCDay()] + '요일'; if (l === 'aaa') return days[d.getUTCDay()];
   if (l === 'yyyy') return Y; if (l === 'yy') return p(Y % 100);
   if (l === 'mm') return minutes(all, off, t) ? p(mi) : p(M);
   if (l === 'm') return minutes(all, off, t) ? mi : M;
   if (l === 'mmmm') return M + '월';
   if (l === 'dd') return p(D); if (l === 'd') return D;
   if (l === 'dddd') return days[d.getUTCDay()] + '요일'; if (l === 'ddd') return days[d.getUTCDay()];
   if (l === 'hh') return p(H); if (l === 'h') return H;
   if (l === 'ss') return p(s); if (l === 's') return s;
   if (l === 'am/pm') return h < 12 ? '오전' : '오후';
   return t;
  }).replace(/\u0001(\u0002+)\u0001/g, (_, k) => words[k.length - 1]);
 }

 // ---------- reference rewriting ----------
 // shift relative references by (dr, dc) — used by copy/paste and fill
 function rewriteRefs(formula, fn) {
  if (typeof formula !== 'string' || formula[0] !== '=') return formula;
  let out = '', i = 1, inStr = false;
  const src = formula;
  out = '=';
  while (i < src.length) {
   const c = src[i];
   if (c === '"') { inStr = !inStr; out += c; i++; continue; }
   if (inStr) { out += c; i++; continue; }
   const rest = src.slice(i);
   const prev = src[i - 1] || '';
   if (!/[\w$.ㄱ-힝]/.test(prev)) {
    const m = /^((?:'(?:[^']|'')+'|[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*)!)?(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?::(\$?)([A-Za-z]{1,3})(\$?)(\d+))?(?![\w(])/.exec(rest);
    if (m) {
     const sheetRef = m[1] ? m[1].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : null;
     const obj = (cd, c0, rd, r0) => ({ colAbs: !!cd, col: colIndex(c0), rowAbs: !!rd, row: +r0 - 1 });
     const p1 = obj(m[2], m[3], m[4], m[5]), p2 = m[7] ? obj(m[6], m[7], m[8], m[9]) : null;
     const a = fn(p1, sheetRef, p2);
     if (p2 && !a) { out += (m[1] || '') + '#REF!'; i += m[0].length; continue; }
     let s = (m[1] || '') + (a ? fmtRef(a) : '#REF!');
     if (m[7]) { const b = fn(p2, sheetRef, p1); s += ':' + (b ? fmtRef(b) : '#REF!'); }
     out += s; i += m[0].length; continue;
    }
    // whole columns (B:C) and whole rows (2:3)
    const w = /^((?:'(?:[^']|'')+'|[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*)!)?(?:(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})|(\$?)(\d+):(\$?)(\d+))(?![\w(!.])/.exec(rest);
    if (w) {
     const sheetRef = w[1] ? w[1].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : null, col = !!w[3];
     const obj = (d, x) => col ? { colAbs: !!d, col: colIndex(x), rowAbs: true, row: 0, whole: 'col' } : { colAbs: true, col: 0, rowAbs: !!d, row: +x - 1, whole: 'row' };
     const p1 = col ? obj(w[2], w[3]) : obj(w[6], w[7]), p2 = col ? obj(w[4], w[5]) : obj(w[8], w[9]), a = fn(p1, sheetRef, p2), b = a && fn(p2, sheetRef, p1);
     const txt = r => col ? (r.colAbs ? '$' : '') + colName(r.col) : (r.rowAbs ? '$' : '') + (r.row + 1);
     out += (w[1] || '') + (a && b ? txt(a) + ':' + txt(b) : '#REF!'); i += w[0].length; continue;
    }
   }
   out += c; i++;
  }
  return out;
 }
 const fmtRef = r => (r.colAbs ? '$' : '') + colName(r.col) + (r.rowAbs ? '$' : '') + (r.row + 1);
 function shift(formula, dr, dc) {
  return rewriteRefs(formula, r => {
   const n = Object.assign({}, r);
   if (!n.rowAbs) n.row += dr; if (!n.colAbs) n.col += dc;
   return n.row < 0 || n.col < 0 ? null : n;
  });
 }
 // insert (count>0) or delete (count<0) rows/cols at index
 // onlySheet: adjust only refs pointing at that sheet (own = formula lives on it, so unqualified refs count too)
 function adjust(formula, axis, at, count, onlySheet, own) {
  return rewriteRefs(formula, (r, sheet, other) => {
   if (onlySheet != null && (sheet == null ? !own : sheet.toLowerCase() !== String(onlySheet).toLowerCase())) return r;
   const n = Object.assign({}, r);
   const key = axis === 'row' ? 'row' : 'col';
   if (r.whole && r.whole !== axis) return r;
   const gone = x => count < 0 && x[key] >= at && x[key] < at - count;
   if (gone(n)) { if (!other || gone(other) || other[key] === n[key]) return null; n[key] = other[key] > n[key] ? at : at - 1; return n; } // a range that loses one end shrinks
   if (n[key] >= at) n[key] += count;
   return n;
  });
 }

 // Extract all cell/range references from a formula string (for multi-color highlights while editing).
 function extractRefs(src) {
  const out = [];
  if (typeof src !== 'string' || src[0] !== '=') return out;
  let i = 1, inStr = false;
  while (i < src.length) {
   const c = src[i];
   if (c === '"') { inStr = !inStr; i++; continue; }
   if (inStr) { i++; continue; }
   const prev = src[i - 1] || '';
   if (!/[\w$.ㄱ-힝]/.test(prev)) {
    const m = /^((?:'(?:[^']|'')+'|[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*)!)?(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?::(\$?)([A-Za-z]{1,3})(\$?)(\d+))?(?![\w(])/.exec(src.slice(i));
    if (m) {
     const sheet = m[1] ? m[1].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : null;
     const a = parseAddr(m[3] + m[5]), b = m[7] ? parseAddr(m[7] + m[9]) : a;
     if (a && b) out.push({ raw: m[0], sheet, r0: Math.min(a.r, b.r), c0: Math.min(a.c, b.c), r1: Math.max(a.r, b.r), c1: Math.max(a.c, b.c), start: i, end: i + m[0].length });
     i += m[0].length; continue;
    }
   }
   i++;
  }
  return out;
 }

 // functions kept in other files: F takes single values, R takes whole ranges
 function extend(F, R) { for (const k in F) FN[k] = F[k]; for (const k in R) { FN[k] = R[k]; WHOLE.add(k); } root.WFormula.FUNCTIONS = Object.keys(FN).sort(); }
 root.WFormula = { extend, util: { num, str, bool, flat, nums, rng, criteria, seek, FErr }, Book, parse, tokenize, formatValue, formatColor, shift, adjust, rewriteRefs, extractRefs, colIndex, colName, parseAddr, addr, isErr, toSerial, fromSerial, parseDate, FUNCTIONS: Object.keys(FN).sort() };
})(typeof window !== 'undefined' ? window : globalThis);
