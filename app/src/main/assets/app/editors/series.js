// Fills a run of cells from a rule: numbers by adding or multiplying, dates by day, working day, week, month or year.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr, MAX = 5000;
 const KINDS = [['add', WT('숫자 · 더하기')], ['mul', WT('숫자 · 곱하기')], ['day', WT('날짜 · 하루씩')], ['work', WT('날짜 · 평일만')], ['week', WT('날짜 · 주마다')], ['month', WT('날짜 · 달마다')], ['eom', WT('날짜 · 매월 말일')], ['year', WT('날짜 · 해마다')]];
 const isDay = k => k !== 'add' && k !== 'mul', num = s => { const t = String(s).replace(/[,\s]/g, ''); return t && isFinite(t) ? +t : null; }, tidy = v => +v.toPrecision(15);
 const ymd = v => { const d = FM.fromSerial(v); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); };
 const month = (v, n, last) => { const d = FM.fromSerial(v), m = d.getUTCFullYear() * 12 + d.getUTCMonth() + n, y = Math.floor(m / 12), k = m - y * 12, end = new Date(Date.UTC(y, k + 1, 0)).getUTCDate(); return v + Math.round((Date.UTC(y, k, last ? end : Math.min(d.getUTCDate(), end)) - Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) / 864e5); };
 // o = { kind, start, step, count, end, off:Set of day numbers to leave out }
 function make(o) {
  const out = [], n = o.count || MAX, past = v => o.end != null && (o.step >= 0 && (o.kind !== 'mul' || o.step >= 1 === o.start >= 0) ? v > o.end + 1e-9 : v < o.end - 1e-9); let v = o.start;
  if (o.kind === 'work') { const dir = o.step < 0 ? -1 : 1, free = x => { const w = FM.fromSerial(x).getUTCDay(); return w === 0 || w === 6 || o.off && o.off.has(Math.floor(x)); }, go = x => { let g = 0; while (free(x) && g++ < 4000) x += dir; return x; }; v = go(v); while (out.length < n && !past(v)) { out.push(v); for (let i = 0; i < Math.abs(o.step); i++) v = go(v + dir); } return out; }
  for (let i = 0; out.length < n; i++) { v = o.kind === 'add' ? tidy(o.start + o.step * i) : o.kind === 'mul' ? tidy(o.start * Math.pow(o.step, i)) : o.kind === 'day' ? o.start + o.step * i : o.kind === 'week' ? o.start + 7 * o.step * i : month(o.start, o.kind === 'year' ? 12 * o.step * i : o.step * i, o.kind === 'eom'); if (!isFinite(v) || past(v)) break; out.push(v); }
  return out;
 }
 async function open(ed) {
  if (ed.editing) ed.commit(); if (ed.readOnlyCell && ed.readOnlyCell()) return; const s = Object.assign({}, ed.sel), first = ed.sh.cells[A(s.r0, s.c0)], v0 = first && typeof first.v === 'number' ? first.v : null, dated = v0 != null && first.s && first.s.fmt && /[yd]/i.test(first.s.fmt.replace(/"[^"]*"/g, '')) && !/[#0]/.test(first.s.fmt), across = s.r1 === s.r0 && s.c1 > s.c0, size = across ? s.c1 - s.c0 + 1 : s.r1 - s.r0 + 1;
  const pick = (a, v) => { const e = h('select', null, a.map(([k, l]) => h('option', { value: k, text: l }))); e.value = v; return e; }, kind = pick(KINDS, dated ? 'day' : 'add'), dir = pick([['down', WT('아래로')], ['right', WT('오른쪽으로')]], across ? 'right' : 'down'), start = h('input', { value: dated ? ymd(v0) : v0 != null ? String(v0) : '1' }), step = h('input', { value: '1', inputmode: 'decimal' }), count = h('input', { value: size > 1 ? String(Math.min(size, MAX)) : '10', inputmode: 'numeric' }), end = h('input', { placeholder: WT('비워 두면 개수만큼') }), off = h('input', { placeholder: WT('예: 2026-05-05, 2026-06-03') }), info = h('div.sr-info', { 'aria-live': 'polite' }), F = (l, e) => h('div.field', null, h('label', { text: l }), e), offBox = F(WT('평일이지만 쉬는 날'), off);
  let wasDay = dated, list = [], bad = '';
  const calc = () => {
   const k = kind.value, D = isDay(k); if (D !== wasDay) { wasDay = D; start.value = D ? ymd(ed.todaySerial()) : '1'; end.value = ''; } offBox.style.display = k === 'work' ? '' : 'none'; bad = ''; list = [];
   const parse = t => { t = t.trim(); if (!D) return num(t); const x = FM.parseDate(t.replace(/\s*[.]\s*(?=\d)/g, '-').replace(/[.]\s*$/, '')); return typeof x === 'number' ? x : null; }, a = parse(start.value), st = num(step.value), c = num(count.value), e = end.value.trim() ? parse(end.value) : null, days = new Set();
   if (a == null) bad = D ? WT('시작 날짜를 2026-06-01처럼 적어 주세요.') : WT('시작값에는 숫자를 적어 주세요.'); else if (st == null || k !== 'mul' && !st || D && st % 1) bad = D ? WT('간격은 0이 아닌 정수로 적어 주세요.') : WT('간격에는 0이 아닌 숫자를 적어 주세요.'); else if (end.value.trim() && e == null) bad = WT('끝값을 읽지 못했습니다.'); else if (e == null && !(c >= 1)) bad = WT('개수를 적어 주세요.');
   if (!bad && k === 'work') for (const t of off.value.split(/[,;\n]+/)) if (t.trim()) { const x = parse(t); if (x == null) { bad = WT('쉬는 날 “{0}”을 읽지 못했습니다.', t.trim()); break; } days.add(Math.floor(x)); }
   if (!bad) { list = make({ kind: k, start: a, step: st, end: e, count: e == null ? Math.min(MAX, Math.floor(c)) : 0, off: days }); if (!list.length) bad = WT('이 끝값으로는 채울 칸이 없습니다.'); }
   if (bad) { info.textContent = bad; return; } const show = x => D ? ymd(x) : x.toLocaleString('ko-KR', { maximumFractionDigits: 10 }), right = dir.value === 'right'; let over = 0; list.forEach((_, i) => { if (!i) return; const q = ed.sh.cells[right ? A(s.r0, s.c0 + i) : A(s.r0 + i, s.c0)]; if (q && q.v != null && q.v !== '') over++; });
   info.textContent = WT('{0} · {1}칸{2}{3}', list.slice(0, 4).map(show).join(', ') + (list.length > 5 ? ' … ' : list.length === 5 ? ', ' : '') + (list.length > 4 ? show(list[list.length - 1]) : ''), list.length.toLocaleString(), over ? WT(' · 이미 값이 있는 {0}칸은 덮어씁니다', over) : '', list.length === MAX ? WT(' · 한 번에 {0}칸까지입니다', MAX.toLocaleString()) : '');
  };
  [kind, dir].forEach(x => x.addEventListener('change', calc)); [start, step, count, end, off].forEach(x => x.addEventListener('input', calc)); calc();
  const ok = await dialog({ title: WT('연속 데이터 채우기'), body: h('div.stack', null, h('div.al-opts', null, F(WT('종류'), kind), F(WT('방향'), dir), F(WT('시작'), start), F(WT('간격'), step), F(WT('개수'), count), F(WT('끝값'), end)), offBox, info), actions: [{ label: WT('취소'), value: false }, { label: WT('채우기'), value: true, default: true }] }); if (!ok) return; calc(); if (bad) { snackbar(bad); return; }
  const right = dir.value === 'right', D = isDay(kind.value); if (right && s.c0 + list.length > 16384 || !right && s.r0 + list.length > 1048576) { snackbar(WT('시트 끝을 넘어갑니다. 개수를 줄여 주세요.')); return; } ed.record('sheet'); const base = first && first.s || {};
  list.forEach((v, i) => { const a = right ? A(s.r0, s.c0 + i) : A(s.r0 + i, s.c0), old = ed.sh.cells[a], st = Object.assign({}, old && old.s || base); if (D) { if (!st.fmt || !/[yd]/i.test(st.fmt.replace(/"[^"]*"/g, ''))) st.fmt = dated ? base.fmt : 'yyyy-mm-dd'; } else if (st.fmt && /[yd]/i.test(st.fmt.replace(/"[^"]*"/g, '')) && !/[#0]/.test(st.fmt)) delete st.fmt; ed.sh.cells[a] = Object.keys(st).length ? { v, s: st } : { v }; });
  ed.after(); ed.setRange(s.r0, s.c0, right ? s.r0 : s.r0 + list.length - 1, right ? s.c0 + list.length - 1 : s.c0); ed.syncStat(); ed.draw(); snackbar(WT('{0}칸을 채웠습니다.', list.length.toLocaleString()), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WSeries = { open, make };
})(window);
