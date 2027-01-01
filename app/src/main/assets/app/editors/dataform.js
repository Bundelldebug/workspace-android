// Data form: shows one row of a table as a form, so wide tables can be filled in without scrolling sideways.
(function (root) {
 'use strict';
 const { h, button, iconButton, dialog, snackbar } = root.WUI;
 const FM = root.WFormula, isF = v => typeof v === 'string' && v[0] === '=';
 async function open(ed) {
  if (ed.readOnlyCell()) return;
  const g = ed.dataRange(), A = FM.addr, cols = [];
  for (let c = g.c0; c <= g.c1; c++) cols.push(c);
  const cell = (r, c) => ed.sh.cells[A(r, c)], filled = (r, c) => { const x = cell(r, c); return !!x && x.v != null && x.v !== ''; };
  if (!cols.some(c => filled(g.r0, c))) { snackbar(WT('첫 줄에 항목 이름이 있는 표 안의 셀을 고른 뒤 다시 눌러 주세요.')); return; }
  const shown = (r, c) => { const x = ed.book.display(ed.active, A(r, c)); return x == null ? '' : String(x); };
  let last = g.r1, cur = Math.min(Math.max(ed.sel.r, g.r0 + 1), last + 1), inputs = [], query = '';
  const where = h('span.t-label-l'), fields = h('div.df-fields');
  const isNew = () => cur > last;
  const editable = (r, c) => ed.rawText(cell(r, c));
  const draw = () => {
   fields.innerHTML = ''; where.textContent = isNew() ? WT('새 줄') : cur - g.r0 + ' / ' + (last - g.r0);
   inputs = cols.map(c => {
    const src = isNew() ? last : cur, x = src > g.r0 ? cell(src, c) : null, formula = !!x && isF(x.v), dv = ed.findDv(cur, c) || (isNew() && last > g.r0 ? ed.findDv(last, c) : null);
    const old = isNew() ? '' : editable(cur, c), name = filled(g.r0, c) ? shown(g.r0, c) : WT('열 {0}', FM.colName(c));
    let el;
    const box = dv && dv.type === 'check';
    if (formula) el = h('input', { value: isNew() ? WT('자동으로 계산됩니다') : shown(cur, c), readonly: true, tabindex: '-1' });
    else if (box) el = h('select', null, ['', 'TRUE', 'FALSE'].map(v => h('option', { value: v, text: { TRUE: WT('체크함'), FALSE: WT('체크 안 함') }[v] || WT('비움'), selected: v === (isNew() ? 'FALSE' : old.toUpperCase()) || null })));
    else if (dv && dv.type === 'list' && dv.list && dv.list.length) el = h('select', null, [''].concat(dv.list, old && !dv.list.includes(old) ? [old] : []).map(v => h('option', { value: v, text: v || WT('선택 안 함'), selected: v === old || null })));
    else el = h('input', { value: old, inputmode: x && typeof x.v === 'number' ? 'decimal' : null });
    el.setAttribute('aria-label', name); el.c = c; el.old = old; el.formula = formula;
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); const live = inputs.filter(i => !i.formula), k = live.indexOf(el); if (k < live.length - 1) live[k + 1].focus(); else if (commit()) { cur++; draw(); focus(); } } });
    fields.append(h('div.field' + (formula ? '.calc' : ''), null, h('label', { text: name }), el));
    return el;
   });
   prev.disabled = cur <= g.r0 + 1; next.disabled = isNew(); del.disabled = isNew();
  };
  const focus = () => { const f = inputs.find(i => !i.formula); if (f) { f.focus(); if (f.select) f.select(); } };
  // false when a value breaks the column's input rule
  const commit = () => {
   const live = inputs.filter(i => !i.formula), todo = live.filter(i => i.value !== i.old);
   if (!todo.length) return true;
   for (const i of todo) if (!ed.checkDv(ed.findDv(cur, i.c) ? cur : last, i.c, i.value)) { i.focus(); return false; }
   const fresh = isNew();
   if (fresh && cols.some(c => filled(cur, c))) { snackbar(WT('표 바로 아래에 다른 내용이 있어 줄을 더할 수 없습니다.')); return false; }
   ed.record('sheet');
   if (fresh) for (const c of cols) { const x = last > g.r0 ? cell(last, c) : null; if (!x) continue; const s = x.s ? { s: JSON.parse(JSON.stringify(x.s)) } : {}; if (isF(x.v)) ed.sh.cells[A(cur, c)] = Object.assign({ v: FM.shift(x.v, 1, 0) }, s); else if (x.s) ed.sh.cells[A(cur, c)] = s; }
   for (const i of todo) { ed.writeInput(cur, i.c, i.value); i.old = i.value; }
   if (fresh) { for (const c of cols) if (last > g.r0 && ed.isCheck(last, c) && !ed.isCheck(cur, c)) ed.sh.dv.push({ range: A(cur, c) + ':' + A(cur, c), type: 'check' }); last = cur; }
   ed.after(); ed.select(cur, g.c0);
   return true;
  };
  const move = r => { if (!commit()) return; cur = Math.max(g.r0 + 1, Math.min(last + 1, r)); if (!isNew()) ed.select(cur, g.c0); draw(); focus(); };
  const prev = iconButton('chevron_left', WT('이전 줄'), () => move(cur - 1)), next = iconButton('chevron_right', WT('다음 줄'), () => move(cur + 1));
  const del = iconButton('delete', WT('이 줄 삭제'), () => { ed.insert('row', cur, -1); last--; cur = Math.min(cur, Math.max(last, g.r0 + 1)); draw(); snackbar(WT('줄을 삭제했습니다. 양식을 닫고 Ctrl+Z로 되돌릴 수 있습니다.')); });
  const find = h('input', { placeholder: WT('줄 찾기'), 'aria-label': WT('줄 찾기'), type: 'search' });
  find.addEventListener('keydown', e => {
   if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); e.stopPropagation(); query = find.value.trim().toLowerCase(); if (!query || !commit()) return;
   const n = last - g.r0; for (let k = 1; k <= n; k++) { const r = g.r0 + 1 + (cur - g.r0 - 1 + k) % n; if (cols.some(c => shown(r, c).toLowerCase().includes(query))) { cur = r; ed.select(cur, g.c0); draw(); return; } }
   snackbar(WT('찾는 내용이 있는 줄이 없습니다.'));
  });
  draw();
  const wait = dialog({ title: WT('양식으로 입력'), body: h('div.df', null, h('div.df-top', null, prev, where, next, h('span.sp'), find, del, button(WT('새 줄'), { kind: 'tonal', icon: 'add', onclick: () => move(last + 1) })), fields), actions: [{ label: WT('닫기'), value: true, validate: () => commit(), default: true }] });
  setTimeout(focus, 60);
  await wait; ed.focus && ed.focus();
 }
 root.WDataForm = { open };
})(window);
