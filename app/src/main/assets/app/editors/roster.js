// Makes a duty roster: who works which shift on which day, spread evenly, on a new sheet that keeps counting when it is edited.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr, LINE = { style: 'thin', color: 'BDC1C6' }, LOOKS = [['FEF7E0', '7A4F01'], ['E8F0FE', '174EA6'], ['E6F4EA', '137333'], ['F3E8FD', '681DA8']], OFF = WT('휴');
 const wd = n => ((Math.floor(n) - 1) % 7 + 7) % 7, names = t => Array.from(new Set(String(t).split(/[\n,\t]+/).map(s => s.trim()).filter(Boolean)));
 // o: { people, days: [{ rest }], shifts: [{ name, week, rest }], off: [Set(day index)], run, night }. Returns the best of many tries.
 function plan(o, ms) {
  const P = o.people.length, D = o.days.length, S = o.shifts.length, R = Math.random, end = performance.now() + (ms || 500); let best = null;
  for (let t = 0; t < 4000 && (t < 20 || performance.now() < end); t++) {
   const got = Array.from({ length: P }, () => Array(D).fill(-1)), all = Array(P).fill(0), rest = Array(P).fill(0), each = Array.from({ length: P }, () => Array(S).fill(0)), run = Array(P).fill(0), short = [], even = t % 3 ? R() : 1, stay = t % 3 ? R() * 60 : 0; // some tries care less about evenness and more about filling every place
   for (let d = 0; d < D; d++) {
    const R0 = o.days[d].rest, order = o.shifts.map((_, k) => k).reverse(), taken = new Set();
    for (const k of order) {
     const need = R0 ? o.shifts[k].rest : o.shifts[k].week; if (!need) continue; const can = [];
     for (let p = 0; p < P; p++) { if (taken.has(p) || o.off[p] && o.off[p].has(d) || run[p] >= o.run || o.night && S > 1 && k !== S - 1 && d && got[p][d - 1] === S - 1) continue; can.push([even * (all[p] * 10 + (R0 ? rest[p] * 14 : 0) + each[p][k] * 4) - (o.night && k === S - 1 && d && got[p][d - 1] === k ? stay : 0) + R() * 6 + (run[p] >= o.run - 1 ? 3 : 0), p]); }
     can.sort((a, b) => a[0] - b[0]); for (const [, p] of can.slice(0, need)) { taken.add(p); got[p][d] = k; all[p]++; each[p][k]++; if (R0) rest[p]++; } if (can.length < need) short.push([d, k, need - can.length]);
    }
    for (let p = 0; p < P; p++) run[p] = taken.has(p) ? run[p] + 1 : 0;
   }
   const gap = l => Math.max(...l) - Math.min(...l), miss = short.reduce((a, x) => a + x[2], 0), score = miss * 1000 + gap(all) * 20 + gap(rest) * 8 + o.shifts.reduce((a, _, k) => a + gap(each.map(e => e[k])) * 3, 0);
   if (!best || score < best.score) best = { got, all, rest, each, short, miss, score }; if (!miss && gap(all) <= 1 && gap(rest) <= 1 && o.shifts.every((_, k) => gap(each.map(e => e[k])) <= 1)) break;
  }
  return best;
 }
 function sheet(o, r) {
  const cells = {}, P = o.people.length, D = o.days.length, S = o.shifts.length, top = 4, last = top + P - 1, col = c => FM.colName(c), a = col(1), z = col(D), B = { l: LINE, r: LINE, t: LINE, b: LINE }, put = (row, c, v, s) => { cells[A(row - 1, c)] = { v, s: Object.assign({ borders: B, align: 'center', valign: 'middle' }, s) }; }, HEAD = { b: 1, bg: 'E8F0FE' }, say = v => /^[='+-]/.test(v) ? "'" + v : v;
  cells.B1 = { v: o.title, s: { b: 1, size: 16, valign: 'middle' } }; put(2, 0, WT('날짜'), HEAD); put(3, 0, WT('요일'), HEAD); const extra = o.shifts.map(s => s.name).concat(WT('합계'), WT('쉬는 날 근무'));
  o.days.forEach((d, i) => { const c = d.rest ? { color: 'C5221F' } : null; put(2, i + 1, d.n, Object.assign({ fmt: 'm/d' }, HEAD, c)); put(3, i + 1, root.WLang.weekday(wd(d.n)) + (d.name ? WT('·공') : ''), Object.assign({}, HEAD, c)); });
  extra.forEach((t, k) => { put(2, D + 1 + k, k < S ? say(t) : t, Object.assign({ wrap: 1 }, HEAD)); put(3, D + 1 + k, '', HEAD); });
  const day = '$' + a + '$3:$' + z + '$3';
  o.people.forEach((p, i) => {
   const row = top + i, own = '$' + a + row + ':$' + z + row; put(row, 0, say(p), { b: 1, align: 'left' }); for (let d = 0; d < D; d++) { const k = r.got[i][d]; put(row, d + 1, k >= 0 ? say(o.shifts[k].name) : o.off[i] && o.off[i].has(d) ? OFF : ''); }
   o.shifts.forEach((_, k) => put(row, D + 1 + k, '=COUNTIF(' + own + ',' + col(D + 1 + k) + '$2)')); put(row, D + 1 + S, '=SUM(' + col(D + 1) + row + ':' + col(D + S) + row + ')', { b: 1 });
   put(row, D + 2 + S, WT('=SUMPRODUCT(((LEFT({0},1)="토")+(LEFT({1},1)="일")+(RIGHT({2},1)="공")>0)*({3}<>"")*({4}<>"{5}"))', day, day, day, own, own, OFF));
  });
  const cf = [], from = last + 2; o.shifts.forEach((s, k) => { const row = from + k * 2; put(row, 0, say(WT('{0} 인원', s.name)), { b: 1, align: 'left' }); put(row + 1, 0, say(WT('{0} 필요', s.name)), { align: 'left', color: '5F6368' }); o.days.forEach((d, i) => { const c = col(i + 1); put(row, i + 1, '=COUNTIF(' + c + '$' + top + ':' + c + '$' + last + ',$' + col(D + 1 + k) + '$2)'); put(row + 1, i + 1, d.rest ? s.rest : s.week, { color: '5F6368' }); }); cf.push({ range: a + row + ':' + z + row, type: 'formula', formula: a + row + '<' + a + (row + 1), bg: 'FCE8E6', color: 'C5221F' }); });
  const area = a + top + ':' + z + last; o.shifts.forEach((s, k) => cf.push({ range: area, type: 'eq', val: s.name, bg: LOOKS[k % 4][0], color: LOOKS[k % 4][1] })); cf.push({ range: area, type: 'eq', val: OFF, bg: 'F1F3F4', color: '5F6368' });
  cells['B' + (from + S * 2 + 1)] = { v: WT('근무 칸을 고치면 횟수와 인원이 다시 계산됩니다. 필요한 인원보다 적은 날은 붉게 표시됩니다. ‘{0}’는 신청한 쉬는 날입니다.', OFF), s: { color: '5F6368', size: 9 } };
  const cols = { A: 96 }; for (let d = 0; d < D; d++) cols[col(d + 1)] = Math.max(44, ...o.shifts.map(s => 16 + s.name.length * 14)); extra.forEach((t, k) => { cols[col(D + 1 + k)] = 60; });
  return { cells, cols, rows: { 1: 32, 2: 36 }, merges: [], cf, dv: [{ range: area, type: 'list', list: o.shifts.map(s => s.name).concat(OFF) }], freeze: { r: 3, c: 1 }, print: { orient: 'landscape', fitW: 1, fitH: 0, area: '', gridlines: false } };
 }
 const iso = n => new Date((n - 25569) * 864e5).toISOString().slice(0, 10), serial = s => /^\d{4}-\d\d-\d\d$/.test(s) ? Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8)) / 864e5 + 25569 : NaN;
 async function open(ed) {
  if (ed.editing) ed.commit(); let first = ''; try { const t = root.WSheetMerge.table(ed, ed.active), c = t && t.cols.find(q => /이름|성명|직원|name/i.test(q.name)); if (c) first = names(t.rows.map(r => t.val(r, c.c)).join('\n')).slice(0, 100).join('\n'); } catch (_) { /* no list on this sheet */ }
  const now = new Date(), F = (l, x) => h('div.field', null, h('label', { text: l }), x), num = (v, lo, hi, k, l) => h('input', { type: 'number', min: String(lo), max: String(hi), value: v, 'data-k': k, 'aria-label': l || null }), tick = (l, on) => { const x = h('input', { type: 'checkbox', checked: on }); return [x, h('label', null, x, h('span', { text: l }))]; };
  const who = h('textarea', { rows: '6', 'data-k': 'who', placeholder: WT('한 줄에 한 사람\n김하늘\n이바다') }), off = h('textarea', { rows: '6', 'data-k': 'off', placeholder: WT('이름: 날짜\n김하늘: 3, 7, 12-14\n이바다: 10/5') }); who.value = first;
  const day = h('input', { type: 'date', 'data-k': 'day' }), long = h('select', { 'data-k': 'long' }, [['month', WT('그달 끝까지')], ['7', WT('1주')], ['14', WT('2주')], ['28', WT('4주')]].map(([v, t]) => h('option', { value: v, text: t }))), run = num('5', 1, 14, 'run'), [night, nightL] = tick(WT('마지막 근무를 한 다음 날에는 다른 근무를 넣지 않기'), true), [hol, holL] = tick(WT('공휴일도 주말 인원으로'), true);
  day.value = iso(Date.UTC(now.getFullYear(), now.getMonth() + 1, 1) / 864e5 + 25569);
  const rows = [[WT('주간'), '2', '1'], [WT('야간'), '1', '1'], ['', '0', '0'], ['', '0', '0']].map((v, i) => { const n = h('input', { type: 'text', maxlength: '8', value: v[0], placeholder: WT('쓰지 않음'), 'aria-label': WT('{0}번째 근무 이름', i + 1), 'data-k': 'n' + i }); n.value = v[0]; return [n, num(v[1], 0, 50, 'w' + i, WT('{0}번째 근무 평일 인원', i + 1)), num(v[2], 0, 50, 'r' + i, WT('{0}번째 근무 주말 인원', i + 1))]; });
  const info = h('div.sr-info', { role: 'status' }); let set = null;
  const read = () => {
   const people = names(who.value), n0 = serial(day.value), bad = t => ({ bad: t }); if (people.length < 2) return bad(WT('일할 사람을 두 명 이상 적어 주세요.')); if (people.length > 100) return bad(WT('100명까지 넣을 수 있습니다.')); if (!(n0 > 0)) return bad(WT('시작하는 날을 골라 주세요.'));
   const d0 = new Date((n0 - 25569) * 864e5), D = long.value === 'month' ? new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 0)).getUTCDate() - d0.getUTCDate() + 1 : +long.value;
   const days = Array.from({ length: D }, (_, i) => { const n = n0 + i, name = hol.checked && root.WCalendar.holidays(new Date((n - 25569) * 864e5).getUTCFullYear()).get(n); return { n, name, rest: wd(n) === 0 || wd(n) === 6 || !!name }; });
   const shifts = rows.map(([a, b, c]) => ({ name: a.value.trim(), week: Math.max(0, Math.floor(+b.value || 0)), rest: Math.max(0, Math.floor(+c.value || 0)) })).filter(s => s.name); if (!shifts.length) return bad(WT('근무 이름을 하나 이상 적어 주세요.')); if (new Set(shifts.map(s => s.name)).size < shifts.length || shifts.some(s => s.name === OFF)) return bad(WT('근무 이름은 서로 다르게 적고, ‘{0}’는 쓰지 마세요.', OFF)); if (!shifts.some(s => s.week || s.rest)) return bad(WT('필요한 인원을 적어 주세요.'));
   const list = people.map(() => new Set()), odd = []; for (const l of off.value.split('\n')) { if (!l.trim()) continue; const m = /^\s*(.+?)\s*[::]\s*(.+)$/.exec(l), p = m ? people.indexOf(m[1]) : -1; if (p < 0) { odd.push(l.trim()); continue; } for (const q of m[2].split(/[,\s]+/).filter(Boolean)) { const x = /^(?:(\d{1,2})[/.])?(\d{1,2})일?(?:[-~](?:(\d{1,2})[/.])?(\d{1,2})일?)?$/.exec(q); let hit = 0; if (x) { const at = (mo, d) => days.findIndex(y => { const t = new Date((y.n - 25569) * 864e5); return t.getUTCDate() === d && (!mo || t.getUTCMonth() + 1 === mo); }), i = at(+x[1], +x[2]), j = x[4] ? at(+x[3] || +x[1], +x[4]) : i; if (i >= 0 && j >= i) for (let k = i; k <= j; k++) { list[p].add(k); hit++; } } if (!hit) odd.push(m[1] + ' ' + q); } }
   const need = days.reduce((a, d) => a + shifts.reduce((b, s) => b + (d.rest ? s.rest : s.week), 0), 0);
   return { people, days, shifts, off: list, odd, need, run: Math.max(1, Math.min(14, Math.floor(+run.value) || 5)), night: night.checked, title: WT('{0}년 {1}월 근무표', d0.getUTCFullYear(), d0.getUTCMonth() + 1) };
  };
  const calc = () => { set = read(); if (set.bad) { info.textContent = set.bad; return; } const each = set.need / set.people.length, lo = Math.floor(each), hi = Math.ceil(each); info.textContent = WT('{0}명이 {1}일 동안 모두 {2}번 근무합니다. 한 사람에 {3}번꼴입니다.{4}', set.people.length, set.days.length, set.need.toLocaleString(), lo === hi ? lo : lo + '~' + hi, set.odd.length ? WT(' 알아보지 못한 쉬는 날: {0}{1}', set.odd.slice(0, 4).join(', '), set.odd.length > 4 ? WT(' 외 {0}', set.odd.length - 4) : '') : ''); };
  [who, off, day, long, run, night, hol].concat(...rows).forEach(x => x.addEventListener('input', calc)); calc();
  const ok = await dialog({ title: WT('근무표 만들기'), body: h('div.stack', null, info, h('div.al-opts', null, F(WT('시작하는 날'), day), F(WT('기간'), long), F(WT('이어서 일하는 날 (최대)'), run)), h('div.ro-grid', null, h('b', { text: WT('근무 이름') }), h('b', { text: WT('평일 인원') }), h('b', { text: WT('주말 인원') }), ...rows.flat()), h('div.al-opts', null, F(WT('일할 사람'), who), F(WT('쉬는 날 신청'), off)), h('div.sh-checks', null, nightL, holL)), actions: [{ label: WT('취소'), value: false }, { label: WT('새 시트에 만들기'), value: true, default: true }] });
  if (!ok) return; if (!set || set.bad) { snackbar(info.textContent); return; }
  const r = plan(set, 700); ed.record('book'); const at = ed.sheets.length; ed.sheets.push(Object.assign({ name: ed.uniqueName(set.title) }, sheet(set, r))); ed.after(true); ed.renderTabs(); ed.switchSheet(at);
  const lo = Math.min(...r.all), hi = Math.max(...r.all); snackbar(r.miss ? WT('조건을 지키다 보니 {0}자리를 채우지 못했습니다. 붉은 칸을 확인해 주세요.', r.miss) : WT('근무표를 만들었습니다. 한 사람에 {0}번입니다.', lo === hi ? lo : lo + '~' + hi));
 }
 root.WRoster = { open, plan, sheet };
})(window);
