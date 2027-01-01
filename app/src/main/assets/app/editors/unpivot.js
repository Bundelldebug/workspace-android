// Turns a wide table (one column per month, shop …) into a long list with one value per row, ready for filters and pivots.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr, HEAD = { b: 1, bg: 'E8F0FE', align: 'center' }, MAX = 100000;
 const blank = v => v == null || v === '', say = v => typeof v === 'string' && /^[='+-]/.test(v) ? "'" + v : v;
 // keep: columns repeated on every row. melt: columns that become rows. fill: an empty kept cell takes the value above (joined cells)
 function melt(ed, si, t, keep, turn, o) {
  const sh = ed.sheets[si], get = (r, c) => { const v = ed.book.value(si, A(r, c)); return v && typeof v === 'object' ? ed.book.display(si, A(r, c)) : v; }, fmt = (r, c) => { const x = sh.cells[A(r, c)]; return x && x.s && x.s.fmt; }, rows = [], last = {};
  for (let r = t.first; r <= t.last; r++) {
   if (o.shown && (ed.book.rowHidden && ed.book.rowHidden(si, r) || sh.rows && sh.rows[r + 1] === 0)) continue;
   const k = keep.map(c => { let v = get(r, c), f = fmt(r, c); if (blank(v) && o.fill && last[c]) [v, f] = last[c]; else if (!blank(v)) last[c] = [v, f]; return { v, f }; }); if (turn.every(c => blank(get(r, c))) && (o.skip || k.every(x => blank(x.v)))) continue;
   for (const c of turn) { const v = get(r, c); if (blank(v) && o.skip) continue; rows.push([...k, { v: get(t.first - 1, c), f: fmt(t.first - 1, c) }, { v, f: fmt(r, c) }]); if (rows.length > MAX) return null; }
  }
  return rows;
 }
 // text columns on the left stay; the first run of number columns is turned
 function guess(ed, si, t) { const numeric = c => { let n = 0, all = 0; for (let r = t.first; r <= Math.min(t.last, t.first + 200); r++) { const v = ed.book.value(si, A(r, c)); if (blank(v)) continue; all++; if (typeof v === 'number') n++; } return all > 0 && n / all > .6; }, on = t.cols.map(q => numeric(q.c)); if (/^(번호|순번|no\.?|id|코드)$/i.test(t.cols[0].name)) on[0] = false; if (!on.includes(true)) return t.cols.map((_, i) => i > 0); if (on.every(Boolean)) on[0] = false; return on.map((x, i) => x && !/^(합계|총계|계|평균|total|average|合計|総計|平均)$/i.test(t.cols[i].name)); }
 async function open(ed) {
  if (ed.editing) ed.commit(); const si = ed.active, t = root.WSheetMerge.table(ed, si); if (!t || t.cols.length < 2) { snackbar(WT('머리글이 있는 표가 필요합니다. 열이 두 개 이상 있어야 합니다.')); return; }
  t.cols = t.cols.map(q => ({ c: q.c, name: String(ed.book.display(si, A(t.first - 1, q.c)) || q.name).trim() })); const first = guess(ed, si, t), sums = t.cols.map(q => /^(합계|총계|계|평균|total|average|合計|総計|平均)$/i.test(q.name)), pick = t.cols.map((q, i) => { const s = h('select', { 'aria-label': q.name }, [['keep', WT('그대로 두기')], ['turn', WT('목록으로 내리기')], ['drop', WT('빼기')]].map(([v, l]) => h('option', { value: v, text: l }))); s.value = first[i] ? 'turn' : sums[i] ? 'drop' : 'keep'; return s; });
  const tick = (l, on) => { const x = h('input', { type: 'checkbox', checked: on }); return [x, h('label', null, x, h('span', { text: l }))]; }, name = h('input', { value: WT('항목') }), val = h('input', { value: WT('값') }), [skip, skipL] = tick(WT('빈칸은 건너뛰기'), true), [fill, fillL] = tick(WT('비어 있는 이름은 위 칸 값으로 채우기'), false), [shown, shownL] = tick(WT('보이는 행만'), true);
  const info = h('div.sr-info', { role: 'status' }), view = h('div.up-view'), of = k => t.cols.filter((_, i) => pick[i].value === k); let rows = null;
  const calc = () => { const keep = of('keep'), turn = of('turn'); view.replaceChildren(); if (!turn.length) { rows = null; info.textContent = WT('목록으로 내릴 열을 하나 이상 골라 주세요.'); return; } rows = melt(ed, si, t, keep.map(q => q.c), turn.map(q => q.c), { skip: skip.checked, fill: fill.checked, shown: shown.checked }); if (!rows || !rows.length) { info.textContent = rows ? WT('옮길 값이 없습니다.') : WT('결과가 10만 행을 넘습니다. 열을 줄여 주세요.'); rows = null; return; }
   info.textContent = WT('{0}행짜리 표가 {1}행 목록이 됩니다.', (t.last - t.first + 1).toLocaleString(), rows.length.toLocaleString()); const tr = (l, tag) => h('tr', null, l.map(v => h(tag, { text: v }))); view.append(h('table', null, h('tbody', null, tr([...keep.map(q => q.name), name.value || WT('항목'), val.value || WT('값')], 'th'), rows.slice(0, 6).map(r => tr(r.map(x => blank(x.v) ? '' : FM.formatValue(x.v, x.f)), 'td'))))); };
  [...pick, skip, fill, shown].forEach(x => x.addEventListener('change', calc)); [name, val].forEach(x => x.addEventListener('input', calc)); calc(); const F = (l, x) => h('div.field', null, h('label', { text: l }), x);
  const ok = await dialog({ title: WT('가로 표를 목록으로 바꾸기'), body: h('div.stack', null, h('div.up-cols', null, t.cols.map((q, i) => h('label', null, h('span', { text: q.name }), pick[i]))), h('div.al-opts', null, F(WT('머리글이 들어갈 열 이름'), name), F(WT('값이 들어갈 열 이름'), val)), h('div.sh-checks', null, skipL, fillL, shownL), info, view), actions: [{ label: WT('취소'), value: false }, { label: WT('새 시트에 쓰기'), value: true, default: true }] });
  if (!ok) return; if (!rows) { snackbar(info.textContent); return; }
  const cells = {}, cols = {}, keep = of('keep'); [...keep.map(q => q.name), name.value.trim() || WT('항목'), val.value.trim() || WT('값')].forEach((v, c) => { cells[A(0, c)] = { v: say(v), s: Object.assign({}, HEAD) }; }); keep.forEach((q, i) => { const w = ed.sh.cols && ed.sh.cols[FM.colName(q.c)]; if (w > 0) cols[FM.colName(i)] = w; });
  rows.forEach((r, i) => r.forEach((x, c) => { if (!blank(x.v)) cells[A(i + 1, c)] = Object.assign({ v: say(x.v) }, x.f ? { s: { fmt: x.f } } : null); }));
  ed.record('book'); const at = ed.sheets.length; ed.sheets.push({ name: ed.uniqueName(WT('목록')), cells, cols, rows: {}, merges: [], freeze: { r: 1, c: 0 } }); ed.after(true); ed.renderTabs(); ed.switchSheet(at); snackbar(WT('{0}행을 새 시트에 적었습니다.', rows.length.toLocaleString()));
 }
 root.WUnpivot = { open, melt, guess };
})(window);
