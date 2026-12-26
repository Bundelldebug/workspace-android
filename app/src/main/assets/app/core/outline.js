// Grouped rows and columns of a sheet: sheet.outline = { row: { "3": level }, col: { "B": level }, keep: { row, col }, above, left }.
// A closed group has its lines hidden (size 0); what size each had is kept in a small pile, one entry for every group closed around it.
(function (root) {
 'use strict';
 const MAX = 7, FM = () => root.WFormula, key = (ax, i) => ax === 'row' ? String(i + 1) : FM().colName(i), idx = (ax, k) => ax === 'row' ? +k - 1 : FM().colIndex(k), sizes = (sh, ax) => ax === 'row' ? sh.rows = sh.rows || {} : sh.cols = sh.cols || {};
 const levels = (sh, ax) => (sh.outline && sh.outline[ax]) || {}, first = (sh, ax) => !!(sh.outline && sh.outline[ax === 'row' ? 'above' : 'left']);
 const top = (sh, ax) => Object.values(levels(sh, ax)).reduce((m, v) => Math.max(m, v), 0);
 // every group, outer ones first: { L, a, b, at (the line that carries the button), shut }
 function groups(sh, ax) {
  const lv = levels(sh, ax), list = Object.keys(lv).map(k => [idx(ax, k), lv[k]]).filter(x => x[0] >= 0 && x[1] > 0).sort((x, y) => x[0] - y[0]), out = [], n = top(sh, ax), size = (ax === 'row' ? sh.rows : sh.cols) || {}, f = first(sh, ax);
  for (let L = 1; L <= n; L++) { let g = null; for (const [i, v] of list) { if (v < L) { g = null; continue; } if (g && g.b === i - 1) g.b = i; else out.push(g = { L, a: i, b: i }); } }
  for (const g of out) { g.at = f && g.a > 0 ? g.a - 1 : f ? -1 : g.b + 1; g.shut = true; for (let i = g.a; i <= g.b && g.shut; i++) if (size[key(ax, i)] !== 0) g.shut = false; }
  // inside a closed group a smaller one counts as closed only when it was closed by itself
  const pile = (sh.outline && sh.outline.keep || {})[ax] || {}; for (const g of out) if (g.shut) { const over = out.filter(q => q.L < g.L && q.shut && q.a <= g.a && q.b >= g.b).length; if (over) for (let i = g.a; i <= g.b && g.shut; i++) if ((pile[key(ax, i)] || []).length <= over) g.shut = false; }
  return out;
 }
 const pileOf = (sh, ax) => { const o = sh.outline = sh.outline || {}; o.keep = o.keep || {}; return o.keep[ax] = o.keep[ax] || {}; };
 function shut(sh, ax, g) { const s = sizes(sh, ax), p = pileOf(sh, ax); for (let i = g.a; i <= g.b; i++) { const k = key(ax, i); (p[k] = p[k] || []).push(s[k] == null ? null : s[k]); s[k] = 0; } }
 function open(sh, ax, g) { const s = sizes(sh, ax), p = pileOf(sh, ax); for (let i = g.a; i <= g.b; i++) { const k = key(ax, i), v = p[k] && p[k].length ? p[k].pop() : null; if (p[k] && !p[k].length) delete p[k]; if (v == null) delete s[k]; else s[k] = v; } }
 const toggle = (sh, ax, g) => (g.shut ? open : shut)(sh, ax, g);
 // open everything, then close what lies deeper than the wanted level (1 = only the outermost lines)
 function show(sh, ax, n) {
  const s = sizes(sh, ax), p = pileOf(sh, ax); for (const k in p) { const v = p[k][0]; if (v == null) delete s[k]; else s[k] = v; } sh.outline.keep[ax] = {};
  for (const k in levels(sh, ax)) if (s[k] === 0) delete s[k]; for (const g of groups(sh, ax).sort((x, y) => y.L - x.L)) if (g.L >= n) shut(sh, ax, g);
 }
 const tidy = sh => { const o = sh.outline; if (!o) return; for (const ax of ['row', 'col']) if (o[ax] && !Object.keys(o[ax]).length) { delete o[ax]; if (o.keep) delete o.keep[ax]; } if (!o.row && !o.col) delete sh.outline; };
 // one level more or less for the lines a..b; false when nothing could change
 function change(sh, ax, a, b, d) {
  const was = groups(sh, ax).filter(g => g.shut && g.b >= a - 1 && g.a <= b + 1), o = sh.outline = sh.outline || {}, lv = o[ax] = o[ax] || {}; let n = 0; const next = []; for (let i = a; i <= b; i++) { const k = key(ax, i), v = Math.max(0, Math.min(MAX, (lv[k] || 0) + d)); if (v !== (lv[k] || 0)) n++; next.push([k, v]); }
  if (!n || d > 0 && next.some(([k]) => (lv[k] || 0) >= MAX)) { tidy(sh); return false; } was.sort((x, y) => x.L - y.L).forEach(g => open(sh, ax, g)); for (const [k, v] of next) if (v) lv[k] = v; else delete lv[k]; tidy(sh); return true;
 }
 function clear(sh, ax, a, b) { if (!sh.outline || !sh.outline[ax]) return false; show(sh, ax, MAX + 1); for (const k in sh.outline[ax]) { const i = idx(ax, k); if (i >= (a || 0) && i <= (b == null ? Infinity : b)) delete sh.outline[ax][k]; } tidy(sh); return true; }
 // lines put in or taken out; new ones inside a group belong to it
 function move(sh, ax, at, count) {
  const o = sh.outline; if (!o) return; const go = m => { const r = {}; for (const k in m || {}) { const i = idx(ax, k); if (i < at) r[k] = m[k]; else if (count > 0 || i >= at - count) r[key(ax, i + count)] = m[k]; } return r; }, lv = o[ax]; if (!lv) return;
  const n = count > 0 && at > 0 ? Math.min(lv[key(ax, at - 1)] || 0, lv[key(ax, at)] || 0) : 0; o[ax] = go(lv); if (o.keep && o.keep[ax]) o.keep[ax] = go(o.keep[ax]); if (n) for (let i = 0; i < count; i++) o[ax][key(ax, at + i)] = n; tidy(sh);
 }
 // after reading a file: which groups are closed. marks = lines the file says carry a closed group, high = sizes of hidden lines
 function settle(sh, ax, marks, high) {
  if (!sh.outline || !sh.outline[ax]) { tidy(sh); return; } const s = sizes(sh, ax), hid = new Set(Object.keys(sh.outline[ax]).filter(k => s[k] === 0)), all = groups(sh, ax), full = g => { for (let i = g.a; i <= g.b; i++) if (!hid.has(key(ax, i))) return false; return true; }, out = all.filter(full), pick = out.filter(g => marks.has(g.at) && !out.some(q => q !== g && q.at === g.at && q.L < g.L) || !out.some(q => q.L < g.L && q.a <= g.a && q.b >= g.b));
  for (const g of pick) for (let i = g.a; i <= g.b; i++) { const k = key(ax, i); if (high && high[k]) s[k] = high[k]; else delete s[k]; } for (const g of pick.sort((x, y) => y.L - x.L)) shut(sh, ax, g); tidy(sh);
 }
 // the size a closed line goes back to
 const real = (sh, ax, i) => { const p = ((sh.outline && sh.outline.keep || {})[ax] || {})[key(ax, i)]; return p && p.length ? p[0] || null : null; };
 root.WOutline = { MAX, key, idx, levels, top, groups, toggle, shut, open, show, change, clear, move, settle, real, first };
})(typeof window !== 'undefined' ? window : globalThis);
