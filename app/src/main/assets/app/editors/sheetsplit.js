// Splits one table into a sheet per item of a column, with the header and, if wanted, a total row.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr, copy = o => JSON.parse(JSON.stringify(o)), MAX = 60;
 const SUM = /^(합계|총계|소계|총합계?|계|전체 합계|.+ (합계|소계)|(?:grand |sub)?total|総?合計|総計|小計)$/i;
 const safe = n => String(n).replace(/[\\/?*[\]:]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 28) || WT('(이름 없음)');
 function groups(ed, t, c) {
  const map = new Map();
  for (const r of t.rows) { const k = String(ed.book.display(t.si, A(r, c)) || '').trim() || WT('(빈칸)'); if (!map.has(k)) map.set(k, []); map.get(k).push(r); }
  return [...map].map(([name, rows]) => ({ name, rows, sum: SUM.test(name) }));
 }
 // a column that is mostly numbers can be totalled; phone numbers and codes are text and stay out
 const numeric = (t, c) => { const v = t.rows.map(r => t.val(r, c)).filter(x => x !== ''); return v.length && v.filter(x => typeof x === 'number').length / v.length > .6; };
 const dated = (ed, t, c) => { const x = ed.sheets[t.si].cells[A(t.rows[0], c)], f = x && x.s && x.s.fmt || ''; return /[yd]|년|월|h:/i.test(f); };
 function build(ed, t, g, total) {
  const src = ed.sheets[t.si], c0 = t.cols[0].c, c1 = t.cols[t.cols.length - 1].c, cells = {}, rows = {};
  const put = (sr, r) => { for (let c = c0; c <= c1; c++) { const o = src.cells[A(sr, c)]; if (!o) continue; const v = t.val(sr, c), x = {}; if (v !== '') x.v = v; if (o.s) x.s = copy(o.s); if (x.v != null || x.s) cells[A(r, c)] = x; } if (src.rows && src.rows[sr + 1] > 0) rows[r + 1] = src.rows[sr + 1]; };
  put(t.first - 1, 0); g.rows.forEach((r, i) => put(r, i + 1));
  if (total) {
   const e = g.rows.length + 1, style = { b: 1, bg: 'F1F3F4' }; let named = false;
   for (const k of t.cols) {
    if (numeric(t, k.c) && !dated(ed, t, k.c)) { const o = src.cells[A(g.rows[0], k.c)], n = FM.colName(k.c); cells[A(e, k.c)] = { v: '=SUM(' + n + '2:' + n + e + ')', s: Object.assign({}, o && o.s && o.s.fmt ? { fmt: o.s.fmt } : { fmt: '#,##0.##' }, style) }; }
    else cells[A(e, k.c)] = named ? { s: Object.assign({}, style) } : (named = true, { v: WT('합계'), s: Object.assign({}, style) });
   }
  }
  return { name: ed.uniqueName(safe(g.name)), cells, cols: copy(src.cols || {}), rows, merges: [], freeze: src.freeze && src.freeze.r ? { r: 1, c: src.freeze.c || 0 } : undefined };
 }
 async function open(ed) {
  const t = root.WSheetMerge.table(ed, ed.active);
  if (!t) { snackbar(WT('머리글과 자료가 있는 표가 있어야 합니다.')); return; }
  const at = t.cols.find(k => k.c === ed.sel.c) || t.cols.find(k => { const n = groups(ed, t, k.c).length; return n > 1 && n < t.rows.length && !numeric(t, k.c); }) || t.cols[0];
  const col = h('select', null, t.cols.map(k => h('option', { value: String(k.c), text: k.name, selected: k === at || null }))), total = h('input', { type: 'checkbox', checked: true });
  const list = h('div.sh-checks'), note = h('p.t-body-s.muted', { style: { margin: 0 } }); let gs = [], ticks = [];
  const count = () => { const n = ticks.filter(x => x.checked).length; note.textContent = n > MAX ? WT('한 번에 시트를 {0}개까지 만들 수 있습니다. 지금은 {1}개를 골랐습니다.', MAX, n) : WT('시트 {0}개를 만듭니다. 값을 복사하므로 원래 시트를 고쳐도 새 시트는 바뀌지 않습니다.', n); };
  const draw = () => { gs = groups(ed, t, +col.value); ticks = gs.slice(0, 300).map(g => h('input', { type: 'checkbox', checked: !g.sum, onchange: count })); list.replaceChildren(...ticks.map((x, i) => h('label', null, x, h('span', { text: WT('{0} ({1}행)', gs[i].name, gs[i].rows.length) })))); count(); };
  col.addEventListener('change', draw); draw();
  const ok = await dialog({ title: WT('시트 나누기'), size: 'narrow', body: h('div.stack', null, h('div.field', null, h('label', { text: WT('나눌 기준 열') }), col), h('div', null, h('div.t-label-l', { text: WT('만들 시트'), style: { marginBottom: '6px' } }), list), h('div.sh-checks', null, h('label', null, total, h('span', { text: WT('맨 아래에 숫자 열 합계 넣기') }))), note),
   actions: [{ label: WT('취소'), value: false }, { label: WT('나누기'), value: true, default: true }] });
  if (!ok) return;
  const use = gs.filter((_, i) => ticks[i] && ticks[i].checked);
  if (!use.length) { snackbar(WT('만들 시트를 하나 이상 골라 주세요.')); return; }
  if (use.length > MAX) { snackbar(WT('한 번에 시트를 {0}개까지 만들 수 있습니다.', MAX)); return; }
  ed.record('book'); const first = ed.sheets.length;
  for (const g of use) ed.sheets.push(build(ed, t, g, total.checked));
  ed.after(true); ed.renderTabs(); ed.switchSheet(first);
  snackbar(WT('시트 {0}개로 나누었습니다.', use.length));
 }
 root.WSheetSplit = { open, groups, safe };
})(window);
