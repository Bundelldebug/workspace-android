// Data analysis: summary, correlations, histogram, regression and moving average on a new sheet, all with live formulas.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr, C = FM.colName, HEAD = () => ({ b: 1, bg: 'E8F0FE' }), MUTE = () => ({ color: '5F6368' }), NUM = '#,##0.####', MAXCOPY = 2000, quote = n => /^[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'";
 // the table on the sheet and the columns that hold numbers
 function source(ed) {
  const t = root.WSheetMerge.table(ed, ed.active); if (!t) return null; const s = ed.sel, wide = s && (s.r1 > s.r || s.r0 < s.r) ? s : null;
  const cols = t.cols.map(k => { const v = t.rows.map(r => t.val(r, k.c)).filter(x => x !== ''), n = v.filter(x => typeof x === 'number'); return { c: k.c, name: k.name, n: n.length, ok: n.length >= 2 && n.length >= v.length * .6, date: /[ymd]/i.test(((ed.sheets[t.si].cells[A(t.rows[0], k.c)] || {}).s || {}).fmt || '') }; });
  const names = cols.filter(k => k.ok && !k.date); return names.length ? { t, cols: names, wide, all: cols } : null;
 }
 const ref = (S, k) => quote(S.t.name) + '!$' + C(k.c) + '$' + (S.t.first + 1) + ':$' + C(k.c) + '$' + (S.t.last + 1), cellOf = (S, k, r) => quote(S.t.name) + '!' + C(k.c) + (r + 1), vals = (S, k) => S.t.rows.map(r => S.t.val(r, k.c)).filter(v => typeof v === 'number');
 // the particle that fits the last letter; both are written when it cannot be told
 const josa = (w, a, b) => { const n = String(w).charCodeAt(String(w).length - 1) - 0xac00; if (n < 0 || n > 11171) return w + a + '(' + b + ')'; const t = n % 28; return w + (t && !(a === '으로' && t === 8) ? a : b); };
 const page = title => { const cells = { A1: { v: title, s: { b: 1, size: 14 } } }, put = (r, c, v, s) => { cells[A(r, c)] = s ? { v, s } : { v }; }; return { cells, put, cols: {}, charts: [] }; };
 const lit = v => typeof v === 'string' && /^['=]/.test(v) ? "'" + v : v;
 function summary(S, ks) {
  const p = page(WT('요약 통계')); p.put(2, 0, WT('항목'), HEAD()); const L = [[WT('개수'), r => 'COUNT(' + r + ')', '#,##0'], [WT('합계'), r => 'SUM(' + r + ')'], [WT('평균'), r => 'AVERAGE(' + r + ')'], [WT('가운데 값'), r => 'MEDIAN(' + r + ')'], [WT('가장 자주 나온 값'), r => WT('IFERROR(MODE.SNGL({0}),"없음")', r)], [WT('표준편차'), r => 'STDEV.S(' + r + ')'], [WT('분산'), r => 'VAR.S(' + r + ')'], [WT('가장 작은 값'), r => 'MIN(' + r + ')'], [WT('아래 25% 자리'), r => 'QUARTILE.INC(' + r + ',1)'], [WT('위 25% 자리'), r => 'QUARTILE.INC(' + r + ',3)'], [WT('가장 큰 값'), r => 'MAX(' + r + ')'], [WT('치우침 (왜도)'), r => 'IFERROR(SKEW(' + r + '),"-")'], [WT('뾰족함 (첨도)'), r => 'IFERROR(KURT(' + r + '),"-")']];
  L.forEach((l, i) => p.put(3 + i, 0, l[0])); p.put(3 + L.length, 0, WT('벗어난 값')); ks.forEach((k, j) => { const R = ref(S, k), c = C(j + 1); p.put(2, j + 1, lit(k.name), HEAD()); L.forEach((l, i) => p.put(3 + i, j + 1, '=' + l[1](R), { fmt: l[2] || NUM })); const q1 = c + 12, q3 = c + 13; p.put(3 + L.length, j + 1, '=COUNTIF(' + R + ',"<"&(' + q1 + '-1.5*(' + q3 + '-' + q1 + ')))+COUNTIF(' + R + ',">"&(' + q3 + '+1.5*(' + q3 + '-' + q1 + ')))', { fmt: '#,##0' }); p.cols[c] = 120; });
  p.put(5 + L.length, 0, WT('벗어난 값은 가운데 절반의 폭보다 1.5배 넘게 떨어진 값의 개수입니다.'), MUTE()); p.cols.A = 140; return p;
 }
 function corr(S, ks) {
  const p = page(WT('상관관계')); p.put(1, 0, WT('1에 가까우면 함께 늘고, -1에 가까우면 반대로 움직이며, 0에 가까우면 관계가 약합니다.'), MUTE()); ks.forEach((a, i) => { p.put(3, i + 1, lit(a.name), HEAD()); p.put(4 + i, 0, lit(a.name), HEAD()); p.cols[C(i + 1)] = 110; ks.forEach((b, j) => p.put(4 + i, j + 1, '=IFERROR(CORREL(' + ref(S, a) + ',' + ref(S, b) + '),"-")', { fmt: '0.00' })); }); p.cols.A = 130;
  const book = new FM.Book([S.sheet, { name: ' ', cells: p.cells }], S.names); let best = null; ks.forEach((a, i) => ks.forEach((b, j) => { if (j <= i) return; const v = book.value(1, A(4 + i, j + 1)); if (typeof v === 'number' && (!best || Math.abs(v) > Math.abs(best.v))) best = { v, a, b }; })); if (best) p.put(5 + ks.length, 0, WT('가장 관계가 큰 짝: {0} {1} ({2})', josa(best.a.name, WT('과'), WT('와')), best.b.name, best.v.toFixed(2)), { b: 1 }); return p;
 }
 // round steps that cover all the values
 function steps(l, n) { const lo = Math.min(...l), hi = Math.max(...l), raw = (hi - lo || Math.abs(lo) || 1) / n, e = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / e, w = +((f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e).toPrecision(12), a = Math.floor(lo / w + 1e-9) * w, out = []; for (let i = 0; i < 60; i++) { out.push(+(a + i * w).toPrecision(12)); if (a + (i + 1) * w > hi + w * 1e-9 || a + (i + 1) * w >= hi && i) break; } out.push(+(a + out.length * w).toPrecision(12)); return out; }
 function histo(S, k, n) {
  const p = page(WT('{0} 분포', k.name)), b = steps(vals(S, k), n || 8), R = ref(S, k), z = b.length - 1, show = v => v.toLocaleString('en-US', { maximumFractionDigits: 6 }); [WT('구간'), WT('개수'), WT('비율'), WT('쌓은 비율'), WT('부터'), WT('까지')].forEach((t, i) => p.put(2, i, t, HEAD())); for (let i = 0; i < z; i++) { const r = i + 4, end = i === z - 1; p.put(r - 1, 0, show(b[i]) + '~' + show(b[i + 1])); p.put(r - 1, 1, '=COUNTIFS(' + R + ',">="&E' + r + ',' + R + ',"' + (end ? '<=' : '<') + '"&F' + r + ')', { fmt: '#,##0' }); p.put(r - 1, 2, '=B' + r + '/COUNT(' + R + ')', { fmt: '0.0%' }); p.put(r - 1, 3, '=SUM(C$4:C' + r + ')', { fmt: '0.0%' }); p.put(r - 1, 4, b[i]); p.put(r - 1, 5, i === z - 1 ? b[i + 1] : '=E' + (r + 1)); }
  p.put(z + 4, 0, WT('‘부터’ 값을 고치면 구간이 바뀝니다. 구간은 ‘까지’ 값 바로 앞까지이고, 마지막만 그 값을 포함합니다.'), MUTE()); p.cols.A = 150; p.charts.push({ type: 'col', range: 'A3:B' + (z + 3), title: WT('{0} 분포', k.name), legend: false, labels: true, x: 700, y: 60, w: 480, h: 290 }); return p;
 }
 function pairs(S, a, b) { return S.t.rows.filter(r => typeof S.t.val(r, a.c) === 'number' && typeof S.t.val(r, b.c) === 'number').slice(0, MAXCOPY); }
 function regress(S, x, y) {
  const p = page(WT('{0} 본 {1}', josa(x.name, WT('으로'), WT('로')), y.name)), rows = pairs(S, x, y), e = rows.length + 3, X = 'E4:E' + e, Y = 'F4:F' + e; p.put(2, 0, WT('항목'), HEAD()); p.put(2, 1, WT('값'), HEAD()); [[WT('자료 수'), 'COUNT(' + X + ')', '#,##0'], [WT('기울기'), 'SLOPE(' + Y + ',' + X + ')'], [WT('절편'), 'INTERCEPT(' + Y + ',' + X + ')'], [WT('상관계수'), 'CORREL(' + X + ',' + Y + ')', '0.000'], [WT('설명하는 정도 (R²)'), 'RSQ(' + Y + ',' + X + ')', '0.0%']].forEach((l, i) => { p.put(3 + i, 0, l[0]); p.put(3 + i, 1, '=' + l[1], { fmt: l[2] || '#,##0.######' }); });
  p.put(9, 0, WT('값을 넣어 짐작하기'), { b: 1 }); p.put(10, 0, lit(x.name)); p.put(10, 1, rows.length ? S.t.val(rows[rows.length - 1], x.c) : 0, { bg: 'FEF7E0' }); p.put(11, 0, WT('짐작한 {0}', y.name)); p.put(11, 1, '=B5*B11+B6', { fmt: NUM, b: 1 }); p.put(13, 0, WT('노란 칸을 고치면 짐작한 값이 바뀝니다.'), MUTE());
  p.put(2, 4, lit(x.name), HEAD()); p.put(2, 5, lit(y.name), HEAD()); rows.forEach((r, i) => { p.put(3 + i, 4, '=' + cellOf(S, x, r)); p.put(3 + i, 5, '=' + cellOf(S, y, r)); }); p.cols.A = 160; p.cols.B = 120; p.charts.push({ type: 'scatter', range: 'E3:F' + e, title: josa(x.name, WT('과'), WT('와')) + ' ' + y.name, legend: false, trend: true, x: 780, y: 60, w: 480, h: 310 }); return p;
 }
 function moving(S, k, n) {
  const p = page(WT('{0} 이동 평균', k.name)), rows = S.t.rows.filter(r => typeof S.t.val(r, k.c) === 'number').slice(0, MAXCOPY), lab = S.all.find(q => q.c < k.c && (!q.ok || q.date)) || null; p.put(2, 0, lab ? lit(lab.name) : WT('차례'), HEAD()); p.put(2, 1, lit(k.name), HEAD()); p.put(2, 2, WT('{0}개 평균', n), HEAD());
  rows.forEach((r, i) => { const f = lab && ((S.sheet.cells[A(r, lab.c)] || {}).s || {}).fmt; p.put(3 + i, 0, lab ? '=' + cellOf(S, lab, r) : i + 1, f ? { fmt: f } : null); p.put(3 + i, 1, '=' + cellOf(S, k, r), { fmt: NUM }); if (i >= n - 1) p.put(3 + i, 2, '=AVERAGE(B' + (i + 5 - n) + ':B' + (i + 4) + ')', { fmt: NUM }); });
  p.cols.A = 120; p.cols.C = 110; p.charts.push({ type: 'line', range: 'A' + (n + 2) + ':C' + (rows.length + 3), title: WT('{0} 이동 평균', k.name), legend: true, x: 420, y: 60, w: 560, h: 310 });
  // the chart starts where the average does; its first row has to be the names
  if (n > 1) p.charts[0].range = 'A3:C' + (rows.length + 3); return p;
 }
 const KINDS = [['summary', WT('요약 통계'), WT('평균, 가운데 값, 흩어진 정도를 열마다 냅니다.')], ['corr', WT('상관관계'), WT('여러 열이 함께 움직이는지 표로 봅니다.')], ['histo', WT('분포 (히스토그램)'), WT('값을 구간으로 나누어 몇 개씩인지 셉니다.')], ['regress', WT('두 열의 관계 (회귀)'), WT('한 열로 다른 열을 짐작하는 식을 구합니다.')], ['moving', WT('이동 평균'), WT('들쭉날쭉한 값을 고르게 만들어 흐름을 봅니다.')]];
 function make(ed, o) {
  const S = source(ed); if (!S) return null; S.sheet = ed.sheets[ed.active]; S.names = ed.names; const by = c => S.cols.find(k => k.c === +c), ks = (o.cols || []).map(by).filter(Boolean), p = o.kind === 'summary' ? summary(S, ks) : o.kind === 'corr' ? corr(S, ks) : o.kind === 'histo' ? histo(S, by(o.a), o.n) : o.kind === 'regress' ? regress(S, by(o.a), by(o.b)) : moving(S, by(o.a), o.n);
  p.charts.forEach((c, i) => { c.id = 'ch' + Date.now().toString(36) + i; }); return { name: ed.uniqueName(p.cells.A1.v.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28)), cells: p.cells, cols: p.cols, rows: { 1: 28 }, merges: [], charts: p.charts };
 }
 async function open(ed) {
  if (ed.editing) ed.commit(); const S = source(ed); if (!S) { snackbar(WT('머리글이 있고 숫자 열이 하나 이상인 표가 있어야 합니다.')); return; }
  const kind = h('select', null, KINDS.map(k => h('option', { value: k[0], text: k[1] }))), about = h('p.t-body-s.muted', { style: { margin: 0 } }), checks = S.cols.map(() => h('input', { type: 'checkbox', checked: true })), pick = i => h('select', null, S.cols.map((k, j) => h('option', { value: String(k.c), text: k.name, selected: j === i || null }))), here = S.cols.findIndex(k => k.c === ed.sel.c), a = pick(Math.max(0, here)), b = pick(S.cols.length > 1 ? Math.max(0, here) === 1 ? 0 : 1 : 0), n = h('input', { type: 'number', min: '2', max: '50', value: '8' });
  const la = h('label'), lb = h('label', { text: WT('짐작할 열') }), ln = h('label'), F = (l, x) => h('div.field', null, l, x), box = h('div.sh-checks', null, S.cols.map((k, i) => h('label', null, checks[i], h('span', { text: WT('{0} ({1}개)', k.name, k.n) })))), fa = F(la, a), fb = F(lb, b), fn = F(ln, n);
  const sync = e => { const k = kind.value, many = k === 'summary' || k === 'corr'; about.textContent = WT('{0} 결과는 새 시트에 수식으로 들어가서, 원래 값을 고치면 함께 바뀝니다.', KINDS.find(q => q[0] === k)[2]); box.style.display = many ? '' : 'none'; fa.style.display = many ? 'none' : ''; fb.style.display = k === 'regress' ? '' : 'none'; fn.style.display = k === 'histo' || k === 'moving' ? '' : 'none'; la.textContent = k === 'regress' ? WT('기준이 되는 열') : WT('열'); ln.textContent = k === 'histo' ? WT('구간 수 (대략)') : WT('몇 개씩 평균'); if (e) n.value = k === 'moving' ? '3' : '8'; }; kind.addEventListener('change', sync); sync();
  const ok = await dialog({ title: WT('자료 분석'), size: 'narrow', body: h('div.stack', null, F(h('label', { text: WT('분석') }), kind), box, fa, fb, fn, about), actions: [{ label: WT('취소'), value: false }, { label: WT('만들기'), value: true, default: true }] }); if (!ok) return;
  const o = { kind: kind.value, cols: S.cols.filter((_, i) => checks[i].checked).map(k => k.c), a: a.value, b: b.value, n: Math.max(2, Math.min(50, Math.round(+n.value) || 8)) }, many = o.kind === 'summary' || o.kind === 'corr';
  if (many && o.cols.length < (o.kind === 'corr' ? 2 : 1)) { snackbar(o.kind === 'corr' ? WT('숫자 열을 두 개 이상 골라 주세요.') : WT('열을 골라 주세요.')); return; } if (o.kind === 'regress' && o.a === o.b) { snackbar(WT('서로 다른 두 열을 골라 주세요.')); return; } if (o.kind === 'moving' && S.cols.find(k => k.c === +o.a).n < o.n) { snackbar(WT('자료가 {0}개보다 적습니다.', o.n)); return; }
  const s = make(ed, o); ed.record('book'); ed.sheets.push(s); ed.after(true); ed.renderTabs(); ed.switchSheet(ed.sheets.length - 1); snackbar(WT('새 시트에 분석 결과를 만들었습니다.'));
 }
 root.WAnalysis = { open, make, source, steps };
})(window);
