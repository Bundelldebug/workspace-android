// Schedule chart: a new sheet that draws each task as a bar over a calendar. Names and dates stay linked to the original table.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr;
 const COLORS = ['A8C7FA', 'A8DAB5', 'FDD663', 'F6AEA9', 'D7AEFB', 'A1E4F2', 'FCC79B', 'C4C7C5'], DARK = '0B57D0';
 const serial = v => { if (typeof v === 'number') return v > 20000 && v < 80000 ? Math.floor(v) : null; if (typeof v !== 'string' || !v.trim()) return null; const p = FM.parseDate(v.trim()), n = p && typeof p === 'object' ? p.v : p; return typeof n === 'number' && n > 20000 && n < 80000 ? Math.floor(n) : null; };
 const dateCol = (t, c) => { const v = t.rows.map(r => t.val(r, c)).filter(x => x !== ''); return v.length > 0 && v.filter(x => serial(x) != null).length / v.length > .6; };
 const numCol = (t, c) => { const v = t.rows.map(r => t.val(r, c)).filter(x => x !== ''); return v.length > 0 && v.every(x => typeof x === 'number'); };
 const day = n => { const d = new Date(Math.round((n - 25569) * 864e5)); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), w: d.getUTCDay() }; }, first = (y, m) => Date.UTC(y, m, 1) / 864e5 + 25569;
 function guess(t) {
  const by = (re, ok) => t.cols.find(k => re.test(k.name) && (!ok || ok(k))), dates = t.cols.filter(k => dateCol(t, k.c));
  const start = by(/시작|착수|부터|start|begin/i, k => dates.includes(k)) || dates[0], end = by(/끝|종료|마감|완료일|까지|end|finish|due/i, k => k !== start && dates.includes(k)) || by(/기간|일수|소요|days/i, k => k !== start && numCol(t, k.c)) || dates.find(k => k !== start);
  const text = t.cols.filter(k => !numCol(t, k.c) && !dates.includes(k)); return { name: by(/작업|업무|할 ?일|일정|내용|항목|제목|task/i, k => text.includes(k)) || text[0], start, end, who: by(/담당|책임|팀|부서|owner|who/i, k => text.includes(k)), done: by(/진행|진척|완료율|달성|progress|%/i, k => numCol(t, k.c)) };
 }
 function build(ed, t, o) {
  const src = "'" + t.name.replace(/'/g, "''") + "'!", tasks = [];
  for (const r of t.rows) { const s = serial(t.val(r, o.start)); if (s == null) continue; const x = t.val(r, o.end), e = o.days ? (typeof x === 'number' ? s + Math.max(1, Math.round(x)) - 1 : s) : serial(x); tasks.push({ r, s, e: e == null ? s : e, live: typeof t.val(r, o.start) === 'number' && (o.days ? typeof x === 'number' : e == null || typeof x === 'number'), noEnd: e == null, bad: e != null && e < s }); }
  if (!tasks.length) return { error: WT('시작일이 있는 행이 없습니다.') };
  let lo = Math.min(...tasks.map(x => x.s)), hi = Math.max(...tasks.map(x => Math.max(x.s, x.e))), unit = o.unit || (hi - lo < 92 ? 'day' : hi - lo < 730 ? 'week' : 'month'); const ticks = [];
  if (unit === 'day') { for (let d = lo; d <= hi && ticks.length < 400; d++) ticks.push(d); } else if (unit === 'week') { for (let d = lo - (day(lo).w + 6) % 7; d <= hi && ticks.length < 400; d += 7) ticks.push(d); } else { const a = day(lo); for (let k = 0; ticks.length < 400; k++) { const d = first(a.y, a.m + k); if (d > hi) break; ticks.push(d); } }
  if (ticks.length >= 400) return { error: WT('기간이 너무 깁니다. 더 큰 단위를 골라 주세요.') };
  const cells = {}, cols = {}, head = { b: 1, bg: 'E8F0FE', align: 'center', valign: 'middle' }, L = [{ k: 'name', t: WT('작업'), w: 170 }]; if (o.who != null) L.push({ k: 'who', t: t.cols.find(k => k.c === o.who).name, w: 84 }); L.push({ k: 's', t: WT('시작'), w: 86 }, { k: 'e', t: WT('끝'), w: 86 }, { k: 'n', t: WT('일수'), w: 48 }); if (o.done != null) L.push({ k: 'done', t: WT('진행률'), w: 60 });
  const at = k => L.findIndex(x => x.k === k), n0 = L.length, col = k => '$' + FM.colName(at(k)); L.forEach((x, i) => { cols[FM.colName(i)] = x.w; cells[A(1, i)] = { v: x.t, s: Object.assign({}, head) }; cells[A(2, i)] = { s: Object.assign({}, head) }; });
  cells.A1 = { v: WT('{0} 일정표', t.name), s: { b: 1, size: 14, valign: 'middle' } }; const W = { day: 24, week: 40, month: 52 }[unit], merges = L.map((_, i) => A(1, i) + ':' + A(2, i)); let from = 0;
  const top = d => { const x = day(d); return unit === 'month' ? WT('{0}년', x.y) : WT('{0}년 {1}월', x.y, x.m + 1); };
  ticks.forEach((d, i) => { const c = n0 + i, w = day(d).w; cols[FM.colName(c)] = W; cells[A(2, c)] = { v: d, s: { fmt: unit === 'day' ? 'd' : unit === 'week' ? 'm/d' : WT('m"월"'), align: 'center', bg: 'F1F3F4', size: 9, color: unit === 'day' && w === 0 ? 'C5221F' : unit === 'day' && w === 6 ? '1967D2' : '3C4043' } }; cells[A(1, c)] = { s: { b: 1, bg: 'E8F0FE' } };
   if (!i || top(d) !== top(ticks[i - 1])) { if (i && i - from > 1) merges.push(A(1, n0 + from) + ':' + A(1, c - 1)); from = i; cells[A(1, c)].v = top(d); } }); if (ticks.length - from > 1) merges.push(A(1, n0 + from) + ':' + A(1, n0 + ticks.length - 1));
  tasks.forEach((x, i) => {
   const r = i + 3, ref = c => '=' + src + A(x.r, c), S = A(r, at('s')), put = (k, v, s) => { cells[A(r, at(k))] = Object.assign({ v }, s ? { s } : {}); };
   const text = c => t.val(x.r, c) === '' ? '' : ref(c); if (text(o.name)) put('name', text(o.name)); if (o.who != null && text(o.who)) put('who', text(o.who));
   put('s', x.live ? ref(o.start) : x.s, { fmt: 'yyyy-mm-dd' }); put('e', !x.live ? x.e : x.noEnd ? '=' + S : o.days ? '=' + S + '+MAX(1,ROUND(' + src + A(x.r, o.end) + ',0))-1' : ref(o.end), { fmt: 'yyyy-mm-dd' }); put('n', '=' + A(r, at('e')) + '-' + S + '+1', { align: 'center' }); if (o.done != null && t.val(x.r, o.done) !== '') put('done', o.pct ? '=' + src + A(x.r, o.done) + '/100' : ref(o.done), { fmt: '0%', align: 'center' });
  });
  const last = tasks.length + 2, area = A(3, n0) + ':' + A(last, n0 + ticks.length - 1), T = FM.colName(n0) + '$3', to = unit === 'day' ? T : unit === 'week' ? T + '+6' : 'EOMONTH(' + T + ',0)', s = col('s') + '4', e = col('e') + '4', on = s + '<=' + to + ',' + e + '>=' + T, cf = [];
  if (o.done != null) cf.push({ range: area, type: 'formula', formula: 'AND(' + on + ',' + col('done') + '4>0,' + T + '<' + s + '+(' + e + '-' + s + '+1)*' + col('done') + '4)', bg: DARK });
  const who = o.who != null && o.color ? Array.from(new Set(tasks.map(x => String(t.val(x.r, o.who))).filter(Boolean))) : []; who.slice(0, COLORS.length).forEach((w, i) => { cf.push({ range: area, type: 'formula', formula: 'AND(' + on + ',' + col('who') + '4="' + w.replace(/"/g, '""') + '")', bg: COLORS[i] }); cf.push({ range: A(3, at('who')) + ':' + A(last, at('who')), type: 'formula', formula: col('who') + '4="' + w.replace(/"/g, '""') + '"', bg: COLORS[i] }); });
  cf.push({ range: area, type: 'formula', formula: 'AND(' + on + ')', bg: who.length ? 'DADCE0' : COLORS[0] }); if (unit === 'day' && o.rest) cf.push({ range: area, type: 'formula', formula: 'WEEKDAY(' + T + ',2)>5', bg: 'F1F3F4' });
  cf.push({ range: A(2, n0) + ':' + A(2, n0 + ticks.length - 1), type: 'formula', formula: 'AND(TODAY()>=' + FM.colName(n0) + '$3,TODAY()<=' + to + ')', bg: DARK, color: 'FFFFFF' });
  return { sheet: { name: ed.uniqueName((WT('{0} 일정표', t.name.slice(0, 24)))), cells, cols, rows: { 1: 32 }, merges, cf, freeze: { r: 3, c: 1 }, print: { orient: 'landscape', fitW: 1 } }, tasks, unit, bad: tasks.filter(x => x.bad).length, skipped: t.rows.length - tasks.length };
 }
 async function open(ed) {
  if (ed.editing) ed.commit(); const t = root.WSheetMerge.table(ed, ed.active), g = t && guess(t); if (!t || !g.start) { snackbar(WT('작업 이름과 시작일, 끝나는 날(또는 기간)이 있는 표에서 열어 주세요.')); return; }
  const pick = (sel, none) => h('select', null, none ? h('option', { value: '', text: none }) : null, t.cols.map(k => h('option', { value: String(k.c), text: k.name, selected: k === sel || null })));
  const name = pick(g.name), start = pick(g.start), end = pick(g.end), who = pick(g.who, WT('없음')), done = pick(g.done, WT('없음')), unit = h('select', null, [['', WT('알아서')], ['day', WT('하루씩')], ['week', WT('한 주씩')], ['month', WT('한 달씩')]].map(([v, l]) => h('option', { value: v, text: l }))), color = h('input', { type: 'checkbox', checked: true }), rest = h('input', { type: 'checkbox', checked: true }), note = h('p.t-body-s.muted', { style: { margin: 0 } });
  const read = () => { const c = +end.value, days = !dateCol(t, c) && numCol(t, c), d = done.value === '' ? null : +done.value, v = d == null ? [] : t.rows.map(r => t.val(r, d)).filter(x => typeof x === 'number'); return { name: +name.value, start: +start.value, end: c, days, who: who.value === '' ? null : +who.value, done: d, pct: v.some(x => x > 1.5), unit: unit.value, color: color.checked, rest: rest.checked }; };
  const sync = () => { const o = read(), n = t.rows.filter(r => serial(t.val(r, o.start)) != null).length; note.textContent = WT('작업 {0}개를 그립니다. {1}원래 표에서 이름이나 날짜를 고치면 막대도 바뀝니다. 새로 더한 행과 달력 밖의 날짜는 일정표를 다시 만들어야 보입니다.', n, o.days ? WT('끝 열은 기간(일)으로 읽습니다. ') : ''); }; [name, start, end, who, done, unit].forEach(e => e.addEventListener('change', sync)); sync();
  const F = (l, e) => h('div.field', null, h('label', { text: l }), e), ok = await dialog({ title: WT('일정표 만들기'), body: h('div.stack', null, h('div.al-opts', null, F(WT('작업 이름'), name), F(WT('시작'), start), F(WT('끝 또는 기간'), end), F(WT('담당'), who), F(WT('진행률'), done), F(WT('달력 단위'), unit)), h('div.sh-checks', null, h('label', null, color, h('span', { text: WT('담당마다 다른 색') })), h('label', null, rest, h('span', { text: WT('주말을 회색으로 (하루씩일 때)') }))), note), actions: [{ label: WT('취소'), value: false }, { label: WT('만들기'), value: true, default: true }] });
  if (!ok) return; const o = read(); if (o.start === o.end) { snackbar(WT('시작과 끝에 서로 다른 열을 골라 주세요.')); return; } const made = build(ed, t, o); if (made.error) { snackbar(made.error); return; }
  ed.record('book'); ed.sheets.push(made.sheet); ed.after(true); ed.renderTabs(); ed.switchSheet(ed.sheets.length - 1);
  snackbar(WT('작업 {0}개로 일정표를 만들었습니다.{1}{2}', made.tasks.length, made.skipped ? WT(' 시작일이 없는 {0}행은 뺐습니다.', made.skipped) : '', made.bad ? WT(' 끝이 시작보다 빠른 작업이 {0}개 있습니다.', made.bad) : ''));
 }
 root.WGantt = { open, build, guess };
})(window);
