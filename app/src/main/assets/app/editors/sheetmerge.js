// Puts several sheets together: rows one under another, or totals per item with live formulas.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr;
 const quote = n => /^[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'";
 const plain = v => v == null ? '' : typeof v === 'object' ? String(v.error || v.message || v) : v;
 function table(ed, si) {
  const cells = ed.sheets[si].cells, val = (r, c) => plain(ed.book.value(si, A(r, c)));
  let r0 = 1e9, r1 = -1, c0 = 1e9, c1 = -1;
  for (const a in cells) { const x = cells[a]; if (x.v == null || x.v === '') continue; const p = FM.parseAddr(a); r0 = Math.min(r0, p.r); r1 = Math.max(r1, p.r); c0 = Math.min(c0, p.c); c1 = Math.max(c1, p.c); }
  if (r1 <= r0) return null;
  // a title line above the table has fewer filled cells than the header
  const filled = r => { let n = 0; for (let c = c0; c <= c1; c++) if (val(r, c) !== '') n++; return n; };
  let hr = r0; for (let r = r0; r < Math.min(r0 + 5, r1); r++) if (filled(r) > filled(hr)) hr = r;
  const cols = []; for (let c = c0; c <= c1; c++) { const name = String(val(hr, c)).trim(); if (name) cols.push({ c, name }); }
  const rows = []; for (let r = hr + 1; r <= r1; r++) if (cols.some(k => val(r, k.c) !== '')) rows.push(r);
  return cols.length && rows.length ? { si, name: ed.sheets[si].name, cols, rows, first: hr + 1, last: r1, val } : null;
 }
 const HEAD = { b: 1, bg: 'E8F0FE' };
 function append(ed, tabs, withName) {
  const names = []; tabs.forEach(t => t.cols.forEach(k => names.includes(k.name) || names.push(k.name)));
  const cells = {}, off = withName ? 1 : 0; let r = 1;
  if (withName) cells.A1 = { v: WT('시트'), s: Object.assign({}, HEAD) };
  names.forEach((n, i) => { cells[A(0, i + off)] = { v: n, s: Object.assign({}, HEAD) }; });
  for (const t of tabs) for (const sr of t.rows) {
   if (withName) cells[A(r, 0)] = { v: t.name };
   for (const k of t.cols) { const v = t.val(sr, k.c), src = ed.sheets[t.si].cells[A(sr, k.c)]; if (v === '') continue; const x = { v }; if (src && src.s) x.s = Object.assign({}, src.s); cells[A(r, names.indexOf(k.name) + off)] = x; }
   r++;
  }
  return { cells, rows: r - 1 };
 }
 function total(ed, tabs, key) {
  const items = [], seen = new Set(), names = [];
  for (const t of tabs) {
   const kc = t.cols.find(k => k.name === key); if (!kc) continue;
   for (const r of t.rows) { const v = String(t.val(r, kc.c)).trim(); if (v && !seen.has(v)) { seen.add(v); items.push(v); } }
   for (const k of t.cols) if (k !== kc && !names.includes(k.name)) { const vs = t.rows.map(r => t.val(r, k.c)).filter(v => v !== ''); if (vs.length && vs.filter(v => typeof v === 'number').length / vs.length > .6) names.push(k.name); }
  }
  if (!items.length || !names.length) return null;
  const cells = { A1: { v: key, s: Object.assign({}, HEAD) } }, fmt = { fmt: '#,##0.##' };
  names.forEach((n, i) => { cells[A(0, i + 1)] = { v: n, s: Object.assign({}, HEAD) }; });
  const ref = (t, c) => quote(t.name) + '!$' + FM.colName(c) + '$' + (t.first + 1) + ':$' + FM.colName(c) + '$' + (t.last + 1);
  items.forEach((it, i) => {
   cells[A(i + 1, 0)] = { v: it };
   names.forEach((n, j) => {
    const parts = tabs.map(t => { const kc = t.cols.find(k => k.name === key), vc = t.cols.find(k => k.name === n); return kc && vc ? 'SUMIFS(' + ref(t, vc.c) + ',' + ref(t, kc.c) + ',$A' + (i + 2) + ')' : null; }).filter(Boolean);
    cells[A(i + 1, j + 1)] = { v: '=' + parts.join('+'), s: Object.assign({}, fmt) };
   });
  });
  const e = items.length + 1; cells[A(e, 0)] = { v: WT('합계'), s: { b: 1, bg: 'F1F3F4' } };
  names.forEach((n, j) => { const c = FM.colName(j + 1); cells[A(e, j + 1)] = { v: '=SUM(' + c + '2:' + c + e + ')', s: { b: 1, bg: 'F1F3F4', fmt: '#,##0.##' } }; });
  return { cells, rows: items.length };
 }
 async function open(ed) {
  const all = ed.sheets.map((s, i) => s.hidden ? null : table(ed, i)).filter(Boolean);
  if (all.length < 2) { snackbar(WT('머리글과 자료가 있는 시트가 두 개 이상 있어야 합니다.')); return; }
  const checks = all.map(() => h('input', { type: 'checkbox', checked: true }));
  const mode = h('select', null, h('option', { value: 'append', text: WT('아래로 이어 붙이기') }), h('option', { value: 'total', text: WT('같은 항목끼리 더하기') }));
  const withName = h('input', { type: 'checkbox', checked: true }), key = h('select'), note = h('p.t-body-s.muted', { style: { margin: 0 } });
  const picked = () => all.filter((_, i) => checks[i].checked);
  const nameRow = h('label', null, withName, h('span', { text: WT('원래 시트 이름을 첫 열에 넣기') })), keyRow = h('div.field', null, h('label', { text: WT('항목 열') }), key);
  const sync = () => {
   const t = picked(), sum = mode.value === 'total', old = key.value;
   const common = t.length ? t[0].cols.map(k => k.name).filter(n => t.every(x => x.cols.some(k => k.name === n))) : [];
   key.replaceChildren(...common.map(n => h('option', { value: n, text: n, selected: n === old || null })));
   nameRow.parentElement && (nameRow.parentElement.hidden = sum); keyRow.hidden = !sum;
   note.textContent = sum ? WT('머리글 이름이 같은 숫자 열을 더합니다. 원래 시트를 고치면 합계도 바뀝니다.') : WT('머리글 이름이 같은 열끼리 맞춥니다. 값만 복사하므로 원래 시트를 고쳐도 바뀌지 않습니다.');
  };
  const body = h('div.stack', null, h('div', null, h('div.t-label-l', { text: WT('합칠 시트'), style: { marginBottom: '6px' } }), h('div.sh-checks', null, all.map((t, i) => h('label', null, checks[i], h('span', { text: WT('{0} ({1}행)', t.name, t.rows.length) }))))),
   h('div.field', null, h('label', { text: WT('방법') }), mode), h('div.sh-checks', null, nameRow), keyRow, note);
  [mode, ...checks].forEach(x => x.addEventListener('change', sync)); sync();
  const ok = await dialog({ title: WT('시트 합치기'), size: 'narrow', body, actions: [{ label: WT('취소'), value: false }, { label: WT('합치기'), value: true, default: true }] });
  if (!ok) return;
  const t = picked(); if (t.length < 2) { snackbar(WT('시트를 두 개 이상 골라 주세요.')); return; }
  if (mode.value === 'total' && !key.value) { snackbar(WT('고른 시트에 이름이 같은 열이 없습니다.')); return; }
  const res = mode.value === 'total' ? total(ed, t, key.value) : append(ed, t, withName.checked);
  if (!res) { snackbar(WT('더할 숫자 열을 찾지 못했습니다.')); return; }
  ed.record('book');
  ed.sheets.push({ name: ed.uniqueName(WT('합친 시트')), cells: res.cells, cols: { A: 140 }, rows: {}, merges: [] });
  ed.after(true); ed.renderTabs(); ed.switchSheet(ed.sheets.length - 1);
  snackbar(WT('{0}개 시트에서 {1}{2}', t.length, res.rows, mode.value === 'total' ? WT('개 항목을 더했습니다.') : WT('행을 합쳤습니다.')));
 }
 root.WSheetMerge = { open, table, append, total };
})(window);
