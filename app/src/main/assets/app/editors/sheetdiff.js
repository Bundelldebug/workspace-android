// Compares two sheets and lists what was added, removed or changed, by position or by an item column.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr, MAX = 5000, GREEN = 'E6F4EA', RED = 'FCE8E6', YELLOW = 'FEF7E0';
 const plain = v => v == null ? '' : typeof v === 'object' ? String(v.error || v.message || v) : v;
 const same = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= Math.abs(a) * 1e-12 : String(a).trim() === String(b).trim();
 // → [{ kind, where, col, old, now, cell }] ; cell = place in the newer sheet
 function byPlace(ed, a, b) {
  const val = (i, k) => plain(ed.book.value(i, k)), keys = new Set(Object.keys(ed.sheets[a].cells).concat(Object.keys(ed.sheets[b].cells))), out = [];
  const at = Array.from(keys).map(k => [k, FM.parseAddr(k)]).filter(x => x[1]).sort((x, y) => x[1].r - y[1].r || x[1].c - y[1].c);
  for (const [k] of at) { const o = val(a, k), n = val(b, k); if (!same(o, n)) out.push({ kind: o === '' ? WT('추가') : n === '' ? WT('삭제') : WT('변경'), where: k, col: '', old: o, now: n, cell: k, fmt: fmtOf(ed, b, k) || fmtOf(ed, a, k) }); }
  return out;
 }
 const fmtOf = (ed, i, k) => { const x = ed.sheets[i].cells[k]; return x && x.s && x.s.fmt; };
 function byKey(ed, a, b, key) {
  const ta = root.WSheetMerge.table(ed, a), tb = root.WSheetMerge.table(ed, b), out = [];
  const index = t => { const kc = t.cols.find(k => k.name === key), seen = {}, m = new Map(); for (const r of t.rows) { const v = String(t.val(r, kc.c)).trim(); if (!v) continue; seen[v] = (seen[v] || 0) + 1; m.set(v + '\u0000' + seen[v], { r, name: v + (seen[v] > 1 ? WT(' ({0}번째)', seen[v]) : '') }); } return m; };
  const ia = index(ta), ib = index(tb), cols = tb.cols.map(k => k.name).concat(ta.cols.map(k => k.name)).filter((n, i, l) => n !== key && l.indexOf(n) === i), of = (t, n) => t.cols.find(k => k.name === n);
  const text = (t, r) => t.cols.filter(k => k.name !== key).map(k => ed.book.display(t.si, A(r, k.c))).filter(v => v !== '').join(' · ');
  for (const [k, y] of ib) {
   const x = ia.get(k); if (!x) { out.push({ kind: WT('추가'), where: y.name, col: '', old: '', now: text(tb, y.r), row: y.r, cols: tb.cols }); continue; }
   for (const n of cols) { const ca = of(ta, n), cb = of(tb, n), o = ca ? ta.val(x.r, ca.c) : '', w = cb ? tb.val(y.r, cb.c) : ''; if (!same(o, w)) out.push({ kind: WT('변경'), where: y.name, col: n, old: o, now: w, cell: cb && A(y.r, cb.c), fmt: cb && fmtOf(ed, b, A(y.r, cb.c)) || ca && fmtOf(ed, a, A(x.r, ca.c)) }); }
  }
  for (const [k, x] of ia) if (!ib.has(k)) out.push({ kind: WT('삭제'), where: x.name, col: '', old: text(ta, x.r), now: '' });
  return out;
 }
 function report(ed, list, a, b, key) {
  const H = { b: 1, bg: 'E8F0FE' }, cells = {}, put = (r, c, v, s) => { if (v !== '' && v != null) cells[A(r, c)] = s ? { v, s } : { v }; };
  const n = k => list.filter(x => x.kind === k).length; put(0, 0, WT('{0} → {1}: 추가 {2}, 삭제 {3}, 변경 {4}', ed.sheets[a].name, ed.sheets[b].name, n(WT('추가')), n(WT('삭제')), n(WT('변경'))), { b: 1 });
  (key ? [WT('구분'), key, WT('열'), WT('이전'), WT('이후'), WT('차이')] : [WT('구분'), WT('셀'), WT('이전'), WT('이후'), WT('차이')]).forEach((t, i) => put(2, i, t, Object.assign({}, H)));
  const lit = v => typeof v === 'string' && /^['=]/.test(v) ? "'" + v : v; // a value that looks like a formula stays text
  list.slice(0, MAX).forEach((x, i) => {
   const r = i + 3, k = key ? 1 : 0, st = x.fmt ? { fmt: x.fmt } : null; put(r, 0, x.kind, { bg: x.kind === WT('추가') ? GREEN : x.kind === WT('삭제') ? RED : YELLOW }); put(r, 1, lit(x.where)); if (key) put(r, 2, lit(x.col));
   put(r, 2 + k, lit(x.old), st && Object.assign({}, st)); put(r, 3 + k, lit(x.now), st && Object.assign({}, st));
   if (typeof x.old === 'number' && typeof x.now === 'number') { const c0 = FM.colName(2 + k), c1 = FM.colName(3 + k); put(r, 4 + k, '=' + c1 + (r + 1) + '-' + c0 + (r + 1), /[ymdhs]/i.test(x.fmt || '') ? null : st && Object.assign({}, st)); }
  });
  return cells;
 }
 function mark(ed, list, b) {
  const sh = ed.sheets[b], paint = (k, bg) => { const x = sh.cells[k] || (sh.cells[k] = { v: null }); x.s = Object.assign({}, x.s, { bg }); };
  for (const x of list) { if (x.cell) paint(x.cell, x.kind === WT('추가') ? GREEN : x.kind === WT('삭제') ? RED : YELLOW); else if (x.row != null) x.cols.forEach(k => paint(A(x.row, k.c), GREEN)); }
 }
 async function open(ed) {
  const shown = ed.sheets.map((s, i) => i).filter(i => !ed.sheets[i].hidden); if (shown.length < 2) { snackbar(WT('비교하려면 시트가 두 개 이상 있어야 합니다.')); return; }
  const cur = ed.active, other = shown[shown.indexOf(cur) - 1] != null ? shown[shown.indexOf(cur) - 1] : shown[1];
  const pick = on => h('select', null, shown.map(i => h('option', { value: String(i), text: ed.sheets[i].name, selected: i === on || null })));
  const from = pick(other), to = pick(cur), how = h('select'), paint = h('input', { type: 'checkbox', checked: true }), note = h('p.t-body-s.muted', { style: { margin: 0 } });
  const sync = () => {
   const old = how.value, ta = root.WSheetMerge.table(ed, +from.value), tb = root.WSheetMerge.table(ed, +to.value), both = ta && tb ? tb.cols.map(k => k.name).filter(n => ta.cols.some(k => k.name === n)) : [];
   how.replaceChildren(...both.map(n => h('option', { value: 'k' + n, text: WT('‘{0}’ 열이 같은 행끼리', n), selected: 'k' + n === old || null })), h('option', { value: 'place', text: WT('같은 자리의 셀끼리'), selected: old === 'place' || null }));
   say();
  };
  const say = () => { note.textContent = from.value === to.value ? WT('서로 다른 시트를 골라 주세요.') : how.value === 'place' ? WT('두 시트에서 주소가 같은 셀을 비교합니다. 행이 끼어들었다면 열을 기준으로 비교하세요.') : WT('행 순서가 달라도 항목 이름으로 찾아서 비교합니다.'); };
  from.addEventListener('change', sync); to.addEventListener('change', sync); how.addEventListener('change', say); sync();
  const ok = await dialog({ title: WT('시트 비교'), size: 'narrow', body: h('div.stack', null, h('div.field', null, h('label', { text: WT('이전 시트') }), from), h('div.field', null, h('label', { text: WT('새 시트') }), to), h('div.field', null, h('label', { text: WT('기준') }), how), h('div.sh-checks', null, h('label', null, paint, h('span', { text: WT('새 시트에서 바뀐 칸에 색 칠하기') }))), note),
   actions: [{ label: WT('취소'), value: false }, { label: WT('비교'), value: true, default: true }] });
  if (!ok) return;
  const a = +from.value, b = +to.value; if (a === b) { snackbar(WT('서로 다른 시트를 골라 주세요.')); return; }
  const key = how.value === 'place' ? '' : how.value.slice(1), list = key ? byKey(ed, a, b, key) : byPlace(ed, a, b);
  if (!list.length) { snackbar(WT('두 시트의 내용이 같습니다.')); return; }
  const cells = report(ed, list, a, b, key), locked = ed.sheets[b].protected;
  ed.record('book'); if (paint.checked && !locked) mark(ed, list, b);
  ed.sheets.push({ name: ed.uniqueName(WT('비교 결과')), cells, cols: key ? { A: 64, B: 140, C: 110, D: 150, E: 150, F: 100 } : { A: 64, B: 80, C: 150, D: 150, E: 100 }, rows: {}, merges: [], freeze: { r: 3, c: 0 } });
  ed.after(true); ed.renderTabs(); ed.switchSheet(ed.sheets.length - 1);
  snackbar(WT('다른 곳을 {0}군데 찾았습니다.{1}{2}', list.length, list.length > MAX ? WT(' 앞의 {0}군데만 적었습니다.', MAX) : '', paint.checked && locked ? WT(' 보호된 시트라 색은 칠하지 않았습니다.') : ''));
 }
 root.WSheetDiff = { open, byPlace, byKey };
})(window);
