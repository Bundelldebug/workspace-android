// Draws winners from a list, or deals a list into teams, and writes the result to a new sheet.
(function (root) {
 'use strict';
 const { h, dialog, snackbar, button } = root.WUI, FM = root.WFormula, A = FM.addr, HEAD = { b: 1, bg: 'E8F0FE', align: 'center' };
 // an even draw: numbers past the last full round are thrown away, so no place is favoured
 function below(n) { const top = Math.floor(4294967296 / n) * n, b = new Uint32Array(1); do crypto.getRandomValues(b); while (b[0] >= top); return b[0] % n; }
 const mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = below(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
 const draw = (list, n) => mix(list).slice(0, n);
 // by: what should be spread evenly over the teams (department, gender …); the dealing goes on where the last kind stopped
 function deal(list, n, by) {
  const teams = Array.from({ length: n }, () => []), kinds = new Map(); for (const x of mix(list)) { const k = by ? by(x) : ''; if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(x); }
  let at = 0; for (const k of mix([...kinds.values()])) for (const x of k) teams[at++ % n].push(x); return teams;
 }
 function area(ed) {
  const s = ed.sel, sh = ed.sh; let r0 = 1e9, r1 = -1, c0 = 1e9, c1 = -1; const many = s.r1 > s.r0 || s.c1 > s.c0, t = !many && root.WSheetMerge.table(ed, ed.active);
  if (t) return { r0: t.first - 1, r1: t.last, c0: t.cols[0].c, c1: t.cols[t.cols.length - 1].c, head: true };
  for (const a in sh.cells) { const v = ed.book.display(ed.active, a); if (v == null || v === '') continue; const p = FM.parseAddr(a); if (many && (p.r < s.r0 || p.r > s.r1 || p.c < s.c0 || p.c > s.c1)) continue; r0 = Math.min(r0, p.r); r1 = Math.max(r1, p.r); c0 = Math.min(c0, p.c); c1 = Math.max(c1, p.c); }
  if (r1 < 0) return null; const st = (sh.cells[A(r0, c0)] || {}).s || {}, below1 = (sh.cells[A(r0 + 1, c0)] || {}).s || {};
  return { r0, r1, c0, c1, head: /^(이름|성명|번호|이메일|학번|사번|부서|name|no\.?)$/i.test(String(ed.book.display(ed.active, A(r0, c0))).trim()) || !!(st.b || st.bg) && !(below1.b || below1.bg) };
 }
 async function open(ed) {
  if (ed.editing) ed.commit(); const g = area(ed); if (!g || g.r1 === g.r0) { snackbar(WT('이름이 두 줄 이상 있는 목록이 필요합니다.')); return; }
  const si = ed.active, sh = ed.sh, show = (r, c) => String(ed.book.display(si, A(r, c)) || '').trim(), cols = []; for (let c = g.c0; c <= g.c1; c++) cols.push(c);
  const pick = (a, v) => { const e = h('select', null, a.map(([k, l]) => h('option', { value: String(k), text: l }))); if (v != null) e.value = String(v); return e; }, F = (l, x) => h('div.field', null, h('label', { text: l }), x), tick = (l, on) => { const x = h('input', { type: 'checkbox', checked: on }); return [x, h('label', null, x, h('span', { text: l }))]; };
  const name = c => g.head && show(g.r0, c) || WT('{0}열', FM.colName(c)), best = cols.find(c => /이름|성명|name/i.test(show(g.r0, c))) ?? (cols.includes(ed.sel.c) ? ed.sel.c : g.c0);
  const kind = pick([['draw', WT('몇 명 뽑기')], ['team', WT('조 나누기 · 조 개수로')], ['size', WT('조 나누기 · 한 조 인원으로')]]), who = h('select'), by = h('select'), num = h('input', { type: 'number', min: '1', step: '1', value: '1', 'data-k': 'num' }), [head, headL] = tick(WT('첫 줄은 머리글'), g.head), [once, onceL] = tick(WT('같은 이름은 한 번만'), true);
  const fill = () => { const a = who.value || String(best), b = by.value; g.head = head.checked; who.replaceChildren(...cols.map(c => h('option', { value: String(c), text: name(c) }))); who.value = a; by.replaceChildren(h('option', { value: '', text: WT('없음') }), ...cols.map(c => h('option', { value: String(c), text: name(c) }))); by.value = b || ''; };
  const info = h('div.sr-info', { role: 'status' }), view = h('div.lt-view'), numL = h('label', { text: WT('뽑을 인원') }), numF = h('div.field', null, numL, num), byF = F(WT('골고루 나눌 기준'), by); let list = [], got = null;
  const gather = () => { const seen = new Set(), out = []; for (let r = g.r0 + (head.checked ? 1 : 0); r <= g.r1; r++) { if (ed.book.rowHidden && ed.book.rowHidden(si, r) || sh.rows && sh.rows[r + 1] === 0) continue; const n = show(r, +who.value); if (!n || once.checked && seen.has(n)) continue; seen.add(n); out.push(r); } return out; };
  const calc = () => {
   list = gather(); const n = Math.floor(+num.value), k = kind.value, c = +who.value; got = null; view.replaceChildren(); byF.style.display = k === 'draw' ? 'none' : ''; numL.textContent = k === 'draw' ? WT('뽑을 인원') : k === 'team' ? WT('조 개수') : WT('한 조 인원');
   if (!list.length) { info.textContent = WT('고른 열에 이름이 없습니다.'); return; } if (!(n >= 1)) { info.textContent = WT('1 이상의 수를 적어 주세요.'); return; }
   if (k === 'draw') { if (n > list.length) { info.textContent = WT('명단이 {0}명이라 {1}명을 뽑을 수 없습니다.', list.length, n); return; } got = { rows: draw(list, n) }; info.textContent = WT('{0}명 중 {1}명을 뽑았습니다.', list.length.toLocaleString(), n.toLocaleString()); view.append(...got.rows.slice(0, 60).map((r, i) => h('div.lt-one', null, h('b', { text: i + 1 }), h('span', { text: show(r, c) })))); return; }
   const teams = k === 'team' ? n : Math.max(1, Math.ceil(list.length / n)); if (teams > list.length || teams > 200) { info.textContent = teams > 200 ? WT('조는 200개까지 만들 수 있습니다.') : WT('명단이 {0}명이라 {1}조로 나눌 수 없습니다.', list.length, teams); return; }
   got = { teams: deal(list, teams, by.value === '' ? null : r => show(r, +by.value)) }; const lo = Math.min(...got.teams.map(t => t.length)), hi = Math.max(...got.teams.map(t => t.length));
   info.textContent = WT('{0}명을 {1}조로 나누었습니다. 한 조에 {2}명입니다.', list.length.toLocaleString(), teams, lo === hi ? lo : lo + '~' + hi); view.append(...got.teams.slice(0, 40).map((t, i) => h('div.lt-team', null, h('b', { text: WT('{0}조', i + 1) }), h('span', { text: t.map(r => show(r, c)).join(', ') }))));
  };
  fill(); calc(); head.addEventListener('change', () => { fill(); calc(); }); [who, by, once].forEach(x => x.addEventListener('change', calc)); num.addEventListener('input', calc); kind.addEventListener('change', () => { num.value = kind.value === 'draw' ? '1' : '4'; calc(); });
  const ok = await dialog({ title: WT('무작위로 뽑기 · 조 나누기'), body: h('div.stack', null, h('div.al-opts', null, F(WT('할 일'), kind), numF, F(WT('이름이 있는 열'), who), byF), h('div.sh-checks', null, headL, onceL), h('div.lt-bar', null, info, button(WT('다시 섞기'), { kind: 'tonal', icon: 'rotate', onclick: calc })), view), actions: [{ label: WT('취소'), value: false }, { label: WT('새 시트에 쓰기'), value: true, default: true }] });
  if (!ok) return; if (!got) { snackbar(info.textContent); return; }
  const cells = {}, wide = {}, c = +who.value, put = (r, k, v, s) => { cells[A(r, k)] = Object.assign({ v }, s ? { s: Object.assign({}, s) } : null); }, say = v => typeof v === 'string' && /^[='+-]/.test(v) ? "'" + v : v, take = (r, k) => { const v = ed.book.value(si, A(r, k)); return v == null || typeof v === 'object' ? show(r, k) : say(v); };
  if (got.rows) { put(0, 0, WT('순서'), HEAD); wide.A = 60; cols.forEach((k, i) => { put(0, i + 1, name(k), HEAD); const w = sh.cols && sh.cols[FM.colName(k)]; if (w > 0) wide[FM.colName(i + 1)] = w; }); got.rows.forEach((r, i) => { put(i + 1, 0, i + 1, { align: 'center' }); cols.forEach((k, j) => { const v = take(r, k), o = sh.cells[A(r, k)]; if (v !== '') put(i + 1, j + 1, v, o && o.s && o.s.fmt ? { fmt: o.s.fmt } : null); }); }); }
  else got.teams.forEach((t, i) => { put(0, i, WT('{0}조', i + 1), HEAD); t.forEach((r, j) => put(j + 1, i, take(r, c))); });
  ed.record('book'); const at = ed.sheets.length; ed.sheets.push({ name: ed.uniqueName(got.rows ? WT('뽑은 결과') : WT('조 편성')), cells, cols: wide, rows: {}, merges: [], freeze: { r: 1, c: 0 } }); ed.after(true); ed.renderTabs(); ed.switchSheet(at);
  snackbar(got.rows ? WT('{0}명을 새 시트에 적었습니다.', got.rows.length.toLocaleString()) : WT('{0}조를 새 시트에 적었습니다.', got.teams.length));
 }
 root.WLots = { open, draw, deal };
})(window);
