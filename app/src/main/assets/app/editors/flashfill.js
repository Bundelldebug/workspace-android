// Quick fill (Ctrl+E): learns a text pattern from the examples in a column and fills the remaining rows.
(function (root) {
 'use strict';
 const LIMIT = 300;
 const title = s => s.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (_, a, b) => a + b.toUpperCase());
 const CASES = [['', s => s, 0], ['U', s => s.toUpperCase(), .3], ['L', s => s.toLowerCase(), .3], ['T', title, .3]];
 const words = s => s.split(/[^0-9A-Za-z\u00c0-\u024f가-힣]+/).filter(Boolean);
 const numbers = s => s.match(/\d+/g) || [];

 // every piece a row can offer, as id → text; the same id names the same piece in another row
 function read(id, row) {
  const [c, kind, a, b, cs] = id;
  const src = row[c] == null ? '' : String(row[c]);
  let t = null;
  if (kind === 'w') t = src.trim();
  else if (kind === 't') t = words(src)[a];
  else if (kind === 'e') { const w = words(src); t = w[w.length - 1 - a]; }
  else if (kind === 'n') t = numbers(src)[a];
  else if (kind === 'p') { const w = words(src)[a]; t = w && w.slice(0, b); }
  else if (kind === 'x') t = src.length >= a + b ? src.slice(a, a + b) : null;
  else if (kind === 'z') t = src.length >= a ? src.slice(-a) : null;
  else if (kind === 'r') t = src.length > a ? src.slice(a) : null;
  return t ? CASES[cs][1](t) : null;
 }
 function pieces(row) {
  const out = [];
  row.forEach((v, c) => {
   const src = v == null ? '' : String(v);
   if (!src || src.length > 120) return;
   const w = words(src), n = numbers(src);
   const add = (kind, a, b, cost) => CASES.forEach(([, fn, extra], cs) => { const id = [c, kind, a, b, cs]; const t = read(id, row); if (t && (cs === 0 || t !== read([c, kind, a, b, 0], row))) out.push({ id, t, cost: cost + extra }); });
   add('w', 0, 0, .5);
   w.forEach((x, i) => { add('t', i, 0, 1 + i * .05); add('e', w.length - 1 - i, 0, 1.05 + (w.length - 1 - i) * .05); for (let k = 1; k <= Math.min(4, x.length - 1); k++) add('p', i, k, 1.8); });
   n.forEach((x, i) => add('n', i, 0, 1.1 + i * .05));
   if (src.length <= 40) {
    for (let k = 1; k < src.length; k++) { add('z', k, 0, 2.2); add('r', k, 0, 2.2); }
    for (let a = 0; a < src.length; a++) for (let b = 1; a + b <= src.length; b++) add('x', a, b, 2.6);
   }
  });
  return out;
 }
 function run(prog, row) {
  let s = '';
  for (const p of prog) { if (p.lit != null) { s += p.lit; continue; } const t = read(p.id, row); if (t == null) return null; s += t; }
  return s;
 }
 // cheapest ways to build `out` from the pieces of `row`
 function programs(row, out) {
  const ps = pieces(row), best = Array.from({ length: out.length + 1 }, () => []);
  best[0].push({ cost: 0, prog: [], used: false });
  for (let i = 0; i < out.length; i++) {
   const here = best[i].sort((a, b) => a.cost - b.cost).slice(0, LIMIT);
   best[i] = null;
   if (!here.length) continue;
   const opts = ps.filter(p => out.startsWith(p.t, i));
   for (const h of here) {
    const last = h.prog[h.prog.length - 1], ch = out[i];
    const lit = last && last.lit != null ? h.prog.slice(0, -1).concat({ lit: last.lit + ch }) : h.prog.concat({ lit: ch });
    best[i + 1].push({ cost: h.cost + (/[0-9A-Za-z가-힣]/.test(ch) ? 2 : .8), prog: lit, used: h.used });
    for (const p of opts) best[i + p.t.length].push({ cost: h.cost + p.cost, prog: h.prog.concat({ id: p.id }), used: true });
   }
  }
  return best[out.length].filter(x => x.used).sort((a, b) => a.cost - b.cost).slice(0, LIMIT * 2);
 }
 // examples: [{ row: [text], out: text }], rows: rows still to fill. Returns the filled texts or null.
 function infer(examples, rows) {
  if (!examples.length) return null;
  const list = programs(examples[0].row, examples[0].out).filter(p => examples.every(e => run(p.prog, e.row) === e.out));
  let pick = null;
  for (const p of list) {
   const res = rows.map(r => run(p.prog, r));
   const miss = res.filter(x => x == null).length;
   const total = p.cost + miss / Math.max(1, rows.length) * 6;
   if (!pick || total < pick.total) pick = { total, res };
  }
  return pick && pick.res.some(x => x != null) ? pick.res : null;
 }
 root.WFlashFill = { infer };
})(typeof window !== 'undefined' ? window : globalThis);
