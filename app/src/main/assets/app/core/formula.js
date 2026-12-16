// Spreadsheet formula engine: tokenizer, parser, evaluator, number formats, reference shifting.
(function (root) {
 'use strict';
 const ERR = { DIV: '#DIV/0!', VAL: '#VALUE!', REF: '#REF!', NAME: '#NAME?', NA: '#N/A', NUM: '#NUM!', CIRC: '#CIRC!' };
 const isErr = v => typeof v === 'string' && /^#(DIV\/0!|VALUE!|REF!|NAME\?|N\/A|NUM!|CIRC!|NULL!)$/.test(v);
 class FErr extends Error { constructor(code) { super(code); this.code = code; } }

 function colIndex(s) { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }
 function colName(n) { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
 function parseAddr(a) { const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(a); return m ? { c: colIndex(m[1]), r: +m[2] - 1 } : null; }
 const addr = (r, c) => colName(c) + (r + 1);

 // ---------- tokenizer ----------
 const REF_RE = /^(?:(?:'((?:[^']|'')+)'|([A-Za-z_ㄱ-힝][\w.ㄱ-힝]*))!)?(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?/;
 const COLRANGE_RE = /^(?:(?:'((?:[^']|'')+)'|([A-Za-z_ㄱ-힝][\w.ㄱ-힝]*))!)?(\$?[A-Za-z]{1,3}):(\$?[A-Za-z]{1,3})(?![\d(])/;
 function tokenize(src) {
  const t = []; let i = 0;
  while (i < src.length) {
   const c = src[i];
   if (/\s/.test(c)) { i++; continue; }
   if (c === '"') { let j = i + 1, s = ''; while (j < src.length) { if (src[j] === '"') { if (src[j + 1] === '"') { s += '"'; j += 2; continue; } break; } s += src[j++]; } t.push({ k: 'str', v: s }); i = j + 1; continue; }
   if (c === '#') { const m = /^#(DIV\/0!|VALUE!|REF!|NAME\?|N\/A|NUM!|NULL!)/.exec(src.slice(i)); if (m) { t.push({ k: 'err', v: m[0] }); i += m[0].length; continue; } }
   let m = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(src.slice(i));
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
   if (c === ',' || c === ';') { t.push({ k: ',' }); i++; continue; }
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
   if (tok.k === '{') { const items = []; let row = []; while (peek() && peek().k !== '}') { if (peek().k === ',') { next(); continue; } row.push(expr(0)); } next(); items.push(row); return { t: 'arr', items }; }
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
   while (peek() && peek().k === 'op' && peek().v === '%') { next(); e = { t: 'pct', e }; }
   return e;
  }
  function expr(min) {
   let left = unary();
   while (peek() && peek().k === 'op' && PREC[peek().v] != null && PREC[peek().v] >= min) {
    const op = next().v; const prec = PREC[op];
    const right = expr(op === '^' ? prec : prec + 1);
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
  const m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(String(s).trim());
  if (!m) return null;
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
 const nums = args => flat(args).filter(x => x.fromRange ? typeof x.v === 'number' : x.v != null && x.v !== '').map(x => { if (isErr(x.v)) throw new FErr(x.v); return x.fromRange ? x.v : num(x.v); });
 function criteria(c) {
  const s = String(c == null ? '' : c);
  const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(s);
  const op = m[1] || '=', rhs = m[2];
  const rn = rhs !== '' && !isNaN(Number(rhs)) ? Number(rhs) : null;
  const re = /[*?]/.test(rhs) ? new RegExp('^' + rhs.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i') : null;
  return v => {
   if (rn != null && typeof v === 'number') { switch (op) { case '=': return v === rn; case '<>': return v !== rn; case '<': return v < rn; case '>': return v > rn; case '<=': return v <= rn; case '>=': return v >= rn; } }
   const sv = v == null ? '' : String(v);
   if (op === '=') return re ? re.test(sv) : sv.toLowerCase() === rhs.toLowerCase();
   if (op === '<>') return re ? !re.test(sv) : sv.toLowerCase() !== rhs.toLowerCase();
   if (rn != null) return false;
   const cmp = sv.localeCompare(rhs); return op === '<' ? cmp < 0 : op === '>' ? cmp > 0 : op === '<=' ? cmp <= 0 : cmp >= 0;
  };
 }
 const rng = a => a && a.range ? a.range : [[a]];
 function roundTo(n, d) { const f = Math.pow(10, d); return Math.round((n + Math.sign(n) * 1e-12) * f) / f; }

 const FN = {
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
  LARGE: a => { const n = nums([a[0]]).sort((x, y) => y - x); const k = num(a[1]); if (k < 1 || k > n.length) throw new FErr(ERR.NUM); return n[k - 1]; },
  SMALL: a => { const n = nums([a[0]]).sort((x, y) => x - y); const k = num(a[1]); if (k < 1 || k > n.length) throw new FErr(ERR.NUM); return n[k - 1]; },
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
  VLOOKUP: a => { const key = a[0], t = rng(a[1]), col = num(a[2]), approx = a[3] == null ? true : bool(a[3]); if (col < 1 || (t[0] && col > t[0].length)) throw new FErr(ERR.REF); let hit = -1; for (let i = 0; i < t.length; i++) { const v = t[i][0]; if (eq(v, key)) { hit = i; break; } if (approx && typeof v === 'number' && typeof key === 'number' && v <= key) hit = i; } if (hit < 0) throw new FErr(ERR.NA); return t[hit][col - 1]; },
  HLOOKUP: a => { const key = a[0], t = rng(a[1]), row = num(a[2]); const first = t[0] || []; for (let j = 0; j < first.length; j++) if (eq(first[j], key)) return (t[row - 1] || [])[j]; throw new FErr(ERR.NA); },
  XLOOKUP: a => { const key = a[0], l = flat([a[1]]).map(x => x.v), r = flat([a[2]]).map(x => x.v); const i = l.findIndex(v => eq(v, key)); if (i < 0) { if (a[3] !== undefined && a[3] !== null) return a[3]; throw new FErr(ERR.NA); } return r[i]; },
  MATCH: a => { const key = a[0], l = flat([a[1]]).map(x => x.v), type = a[2] == null ? 1 : num(a[2]); if (type === 0) { const i = l.findIndex(v => eq(v, key)); if (i < 0) throw new FErr(ERR.NA); return i + 1; } let hit = -1; for (let i = 0; i < l.length; i++) if (typeof l[i] === 'number' && (type > 0 ? l[i] <= key : l[i] >= key)) hit = i; if (hit < 0) throw new FErr(ERR.NA); return hit + 1; },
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
  REPT: a => str(a[0]).repeat(Math.max(0, num(a[1]))),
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
  EDATE: a => { const d = fromSerial(num(a[0])); return (Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + num(a[1]), d.getUTCDate()) - EPOCH) / 86400000; },
  DAYS: a => num(a[0]) - num(a[1]),
  DATEDIF: a => { const s = fromSerial(num(a[0])), e = fromSerial(num(a[1])); const u = str(a[2]).toUpperCase(); if (u === 'D') return Math.floor(num(a[1]) - num(a[0])); const months = (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + e.getUTCMonth() - s.getUTCMonth() - (e.getUTCDate() < s.getUTCDate() ? 1 : 0); return u === 'M' ? months : Math.floor(months / 12); },
 };
 const eq = (a, b) => typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b || (a != null && b != null && String(a) === String(b) && typeof a === typeof b);

 // ---------- book ----------
 class Book {
  constructor(sheets) { this.sheets = sheets; this.cache = new Map(); this.stack = new Set(); this.ast = new Map(); }
  invalidate() { this.cache.clear(); }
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
   if (typeof raw === 'string' && raw[0] === '=' && raw.length > 1) {
    if (this.stack.has(key)) return ERR.CIRC;
    this.stack.add(key);
    try { v = this.evalFormula(si, raw.slice(1)); }
    catch (e) { v = e instanceof FErr ? e.code : ERR.VAL; }
    this.stack.delete(key);
    if (v && v.range) v = v.range[0] ? v.range[0][0] : null;
    if (Array.isArray(v)) v = v[0] && v[0][0];
    if (v == null) v = 0;
    if (typeof v === 'number' && !isFinite(v)) v = ERR.NUM;
    if (v === ERR.NAME) { const cell = this.sheets[si].cells[a]; if (cell && cell.c != null) v = cell.c; } // function we do not know: keep the value the file was saved with
   } else if (typeof raw === 'string' && raw[0] === "'") v = raw.slice(1);
   else v = raw == null ? null : raw;
   this.cache.set(key, v);
   return v;
  }
  evalFormula(si, src) {
   let ast = this.ast.get(src);
   if (!ast) { ast = parse(src); this.ast.set(src, ast); }
   return this.ev(ast, si);
  }
  range(si, sheetName, a, b) {
   const s = sheetName != null ? this.sheetIndex(sheetName) : si;
   if (s < 0) throw new FErr(ERR.REF);
   const p = parseAddr(a), q = parseAddr(b || a);
   if (!p || !q) throw new FErr(ERR.REF);
   let r1 = Math.min(p.r, q.r), r2 = Math.max(p.r, q.r), c1 = Math.min(p.c, q.c), c2 = Math.max(p.c, q.c);
   // clamp whole-column ranges to used area
   if (r2 - r1 > 5000) { let maxR = 0; for (const k in this.sheets[s].cells) { const m = parseAddr(k); if (m && m.r > maxR) maxR = m.r; } r2 = Math.min(r2, maxR); }
   const out = [];
   for (let r = r1; r <= r2; r++) { const row = []; for (let c = c1; c <= c2; c++) { const v = this.value(s, addr(r, c)); if (isErr(v) && v === ERR.CIRC) throw new FErr(ERR.CIRC); row.push(v); } out.push(row); }
   return out;
  }
  ev(n, si) {
   switch (n.t) {
    case 'lit': return n.v;
    case 'neg': return -num(this.scalar(this.ev(n.e, si)));
    case 'pct': return num(this.scalar(this.ev(n.e, si))) / 100;
    case 'ref':
     if (n.b) return { range: this.range(si, n.sheet, n.a, n.b) };
     { const s = n.sheet != null ? this.sheetIndex(n.sheet) : si; if (s < 0) throw new FErr(ERR.REF); const v = this.value(s, n.a.replace(/\$/g, '').toUpperCase()); if (isErr(v)) throw new FErr(v); return v; }
    case 'name': throw new FErr(ERR.NAME);
    case 'arr': return n.items.map(r => r.map(e => this.ev(e, si)));
    case 'bin': {
     const l = this.scalar(this.ev(n.l, si)), r = this.scalar(this.ev(n.r, si));
     switch (n.op) {
      case '+': return num(l) + num(r);
      case '-': return num(l) - num(r);
      case '*': return num(l) * num(r);
      case '/': { const d = num(r); if (d === 0) throw new FErr(ERR.DIV); return num(l) / d; }
      case '^': return num(l) ** num(r);
      case '&': return str(l) + str(r);
      default: return compare(n.op, l, r);
     }
    }
    case 'fn': {
     const f = FN[n.name];
     if (!f) throw new FErr(ERR.NAME);
     if (n.name === 'IFERROR' || n.name === 'IFNA') {
      try { const v = this.scalarMaybe(this.ev(n.args[0], si)); if (isErr(v) && (n.name === 'IFERROR' || v === ERR.NA)) return this.ev(n.args[1], si); return v; }
      catch (e) { if (e instanceof FErr && (n.name === 'IFERROR' || e.code === ERR.NA)) return this.ev(n.args[1], si); throw e; }
     }
     if (n.name === 'IF') {
      const c = bool(this.scalar(this.ev(n.args[0], si)));
      const pick = c ? n.args[1] : n.args[2];
      if (!pick) return c;
      return this.ev(pick, si);
     }
     const args = n.args.map(a => this.ev(a, si));
     const RANGE_FN = /^(SUM|AVERAGE|MIN|MAX|COUNT|COUNTA|COUNTBLANK|PRODUCT|MEDIAN|STDEV|VAR|LARGE|SMALL|RANK|AND|OR|XOR|SUMIF|COUNTIF|AVERAGEIF|SUMIFS|COUNTIFS|VLOOKUP|HLOOKUP|XLOOKUP|MATCH|INDEX|ROWS|COLUMNS|CONCAT|TEXTJOIN)$/;
     const pass = RANGE_FN.test(n.name) ? args : args.map(a => this.scalar(a));
     return f(pass);
    }
   }
   throw new FErr(ERR.VAL);
  }
  scalar(v) { if (v && v.range) { const x = v.range[0] && v.range[0][0]; if (isErr(x)) throw new FErr(x); return x; } if (Array.isArray(v)) return v[0] && v[0][0]; return v; }
  scalarMaybe(v) { return this.scalar(v); }
  display(si, a) {
   const v = this.value(si, a);
   const cell = this.sheets[si].cells[a];
   return formatValue(v, cell && cell.s && cell.s.fmt);
  }
 }
 function compare(op, l, r) {
  let c;
  if (typeof l === 'number' && typeof r === 'number') c = l - r;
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
  const f = String(fmt).split(';')[v < 0 && String(fmt).includes(';') ? 1 : 0];
  if (/[ymdhs]/i.test(f.replace(/"[^"]*"/g, '')) && !/[#0]/.test(f)) return formatDate(v, f);
  const pct = /%/.test(f);
  let n = pct ? v * 100 : v;
  const neg = n < 0 && !(String(fmt).includes(';')); if (neg) n = -n;
  const m = /([#0,]*)(?:\.([0#]+))?/.exec(f.replace(/"[^"]*"|\\./g, '').replace(/[^#0,.]/g, ' ').trim()) || [];
  const dec = m[2] ? m[2].length : 0;
  const grouping = /,/.test(m[1] || '');
  let s = n.toFixed(dec);
  if (grouping) { const [i, d] = s.split('.'); s = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : ''); }
  const prefix = (/^([^#0]*?)[#0]/.exec(f.replace(/"([^"]*)"/g, '$1')) || [])[1] || '';
  const suffix = (/[#0%]([^#0%]*)$/.exec(f.replace(/"([^"]*)"/g, '$1')) || [])[1] || '';
  return (neg ? '-' : '') + prefix.replace(/[\\_*]/g, '') + s + (pct ? '%' : '') + suffix.replace(/[\\_*]/g, '').replace(/%/, '');
 }
 function formatDate(v, f) {
  const d = fromSerial(v);
  const Y = d.getUTCFullYear(), M = d.getUTCMonth() + 1, D = d.getUTCDate(), h = d.getUTCHours(), mi = d.getUTCMinutes(), s = d.getUTCSeconds();
  const p = n => String(n).padStart(2, '0');
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  return f.replace(/"([^"]*)"/g, '\u0001$1\u0001').replace(/yyyy|yy|mmmm|mm|m|dddd|ddd|dd|d|hh|h|ss|s|AM\/PM/gi, (t, off, all) => {
   const l = t.toLowerCase();
   if (l === 'yyyy') return Y; if (l === 'yy') return p(Y % 100);
   if (l === 'mm') { const before = all.slice(0, off); return /h[^ymd]*$/i.test(before) ? p(mi) : p(M); }
   if (l === 'm') { const before = all.slice(0, off); return /h[^ymd]*$/i.test(before) ? mi : M; }
   if (l === 'mmmm') return M + '월';
   if (l === 'dd') return p(D); if (l === 'd') return D;
   if (l === 'dddd') return days[d.getUTCDay()] + '요일'; if (l === 'ddd') return days[d.getUTCDay()];
   if (l === 'hh') return p(h); if (l === 'h') return h;
   if (l === 'ss') return p(s); if (l === 's') return s;
   if (l === 'am/pm') return h < 12 ? '오전' : '오후';
   return t;
  }).replace(/\u0001/g, '');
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
     const one = (cd, c0, rd, r0) => fn({ colAbs: !!cd, col: colIndex(c0), rowAbs: !!rd, row: +r0 - 1 }, sheetRef);
     const a = one(m[2], m[3], m[4], m[5]);
     let s = (m[1] || '') + (a ? fmtRef(a) : '#REF!');
     if (m[7]) { const b = one(m[6], m[7], m[8], m[9]); s += ':' + (b ? fmtRef(b) : '#REF!'); }
     out += s; i += m[0].length; continue;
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
  return rewriteRefs(formula, (r, sheet) => {
   if (onlySheet != null && (sheet == null ? !own : sheet.toLowerCase() !== String(onlySheet).toLowerCase())) return r;
   const n = Object.assign({}, r);
   const key = axis === 'row' ? 'row' : 'col';
   if (count < 0 && n[key] >= at && n[key] < at - count) return null;
   if (n[key] >= at) n[key] += count;
   return n;
  });
 }

 root.WFormula = { Book, parse, tokenize, formatValue, shift, adjust, rewriteRefs, colIndex, colName, parseAddr, addr, isErr, toSerial, fromSerial, parseDate, FUNCTIONS: Object.keys(FN).sort() };
})(typeof window !== 'undefined' ? window : globalThis);
