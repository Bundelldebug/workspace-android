// Survey answers (one row per person, one column per question) → counts, shares, averages and charts on a new sheet, with live formulas.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr, C = FM.colName, quote = n => /^[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'", lit = v => typeof v === 'string' && /^['=]/.test(v) ? "'" + v : v, HEAD = { b: 1, bg: 'E8F0FE' }, RIGHT = { b: 1, bg: 'E8F0FE', align: 'right' }, MAX = 40, PCT = '0.0%';
 const split = v => String(v).split(/[,;]/).map(s => s.trim()).filter(Boolean);
 // agreement and satisfaction scales go from strong to weak, numbers go up, the rest by how often it was chosen
 const rank = s => /전혀|매우\s?(불|나쁘|그렇지|아니|낮)/.test(s) ? 1 : /불만|그렇지|아니|나쁘|낮/.test(s) ? 2 : /보통|중간/.test(s) ? 3 : /매우|아주|정말/.test(s) ? 5 : /그렇|그런|만족|좋|높/.test(s) ? 4 : 0;
 function order(m) { const l = [...m]; if (l.every(x => typeof x[0] === 'number')) return l.sort((a, b) => a[0] - b[0]).map(x => x[0]); if (l.length > 2 && l.every(x => rank(String(x[0])))) return l.sort((a, b) => rank(String(b[0])) - rank(String(a[0]))).map(x => x[0]); if (l.every(x => /^\s*\d/.test(String(x[0])))) return l.sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'ko', { numeric: true })).map(x => x[0]); return l.sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), 'ko')).map(x => x[0]); }
 const count = (vals, f) => { const m = new Map(), low = new Map(); for (const v of vals) for (const x of f ? f(v) : [v]) { const k = typeof x === 'string' ? x.toLowerCase() : x, q = low.has(k) ? low.get(k) : x; low.set(k, q); m.set(q, (m.get(q) || 0) + 1); } return m; };
 function guess(t, k, src) {
  const v = t.rows.map(r => t.val(r, k.c)).filter(x => x !== ''), n = v.length, one = count(v), fmt = ((src[A(t.rows[0], k.c)] || {}).s || {}).fmt || ''; if (!n || /타임스탬프|timestamp|제출|응답\s?시간|이메일|e-?mail|이름|성명|연락처|전화|번호$|^no\.?$/i.test(k.name) || /[ymdh]/i.test(fmt.replace(/"[^"]*"/g, ''))) return 'skip';
  if (v.every(x => typeof x === 'number')) return v.every(x => Number.isInteger(x) && x >= 0 && x <= 10) ? 'score' : one.size <= 12 && one.size <= n / 2 ? 'one' : 'skip';
  const joined = v.filter(x => typeof x === 'string' && /[,;]/.test(x)).length, many = count(v, split); if (joined && many.size <= 25 && many.size < one.size && [...many.values()].reduce((a, b) => a + b, 0) / many.size >= 1.5) return 'many';
  return one.size <= 15 && (one.size <= n * .7 || one.size <= 3 || one.size <= 5 && [...one.keys()].every(x => rank(String(x)))) ? 'one' : 'text';
 }
 // o: { kinds: [per column], by: column to compare or null, charts }
 function make(ed, t, o) {
  const cells = {}, charts = [], cols = { A: 210, B: 70, C: 70 }, put = (r, c, v, s) => { cells[A(r, c)] = s ? { v, s: Object.assign({}, s) } : { v }; }, S = quote(t.name) + '!', ref = c => S + '$' + C(c) + '$' + (t.first + 1) + ':$' + C(c) + '$' + (t.last + 1), by = o.by == null ? null : t.cols.find(k => k.c === o.by), groups = by ? order(count(t.rows.map(r => t.val(r, by.c)).filter(x => x !== ''))).slice(0, 12) : [], wide = 3 + groups.length, x = 210 + 140 + groups.length * 80 + 76, long = [];
  groups.forEach((_, i) => { cols[C(3 + i)] = 80; }); put(0, 0, '설문 집계', { b: 1, size: 14 }); put(1, 0, by ? '비율은 그 문항에 답한 사람 가운데의 몫입니다. 오른쪽은 ‘' + by.name + '’에 따라 나눈 비율입니다.' : '비율은 그 문항에 답한 사람 가운데의 몫입니다.', { color: '5F6368' }); let r = 3, q = 0;
  t.cols.forEach((k, i) => {
   const kind = o.kinds[i]; if (kind === 'skip' || by && k === by) return; const vals = t.rows.map(n => t.val(n, k.c)).filter(v => v !== ''), R = ref(k.c), G = by && ref(by.c), top = r; if (!vals.length) return; q++; put(r, 0, q + '. ' + k.name, { b: 1, size: 11 }); r++;
   if (kind === 'text') { put(r, 0, '답한 사람', HEAD); put(r, 1, '=SUMPRODUCT(--(' + R + '<>""))', HEAD); r++; const rows = t.rows.filter(n => t.val(n, k.c) !== ''); rows.slice(0, 300).forEach(n => { put(r, 0, '=' + S + C(k.c) + (n + 1)); r++; }); if (rows.length > 300) put(r++, 0, '… 앞의 300개만 옮겼습니다.', { color: '5F6368' }); r++; return; }
   const m = kind === 'many' ? count(vals, split) : count(vals); let opts = order(m); const more = opts.length - MAX; if (more > 0) { opts = opts.slice(0, MAX); long.push(k.name); } if (kind === 'score' && opts.every(Number.isInteger)) { const lo = Math.min(...opts), hi = Math.max(...opts, lo === 0 ? 0 : 5); opts = Array.from({ length: hi - Math.min(lo, 1) + 1 }, (_, n) => n + Math.min(lo, 1)); }
   put(r, 0, '보기', HEAD); put(r, 1, '응답', RIGHT); put(r, 2, '비율', RIGHT); groups.forEach((g, n) => put(r, 3 + n, lit(g), RIGHT)); const head = r + 1, foot = r + opts.length + 2; r++;
   const hit = kind === 'many' ? 'ISNUMBER(FIND(","&$A@&",",","&SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(' + R + ',";",",")," ,",","),", ",",")&","))' : '(' + R + '=$A@)';
   for (const p of opts) { const n = r + 1, is = hit.replace('@', n); put(r, 0, lit(p), typeof p === 'number' ? { align: 'left' } : null); put(r, 1, '=SUMPRODUCT(--' + is + ')'); put(r, 2, '=IF(B$' + foot + '=0,0,B' + n + '/B$' + foot + ')', { fmt: PCT }); groups.forEach((_, j) => { const c = C(3 + j); put(r, 3 + j, '=IF(' + c + '$' + foot + '=0,0,SUMPRODUCT(' + is + '*(' + G + '=' + c + '$' + head + '))/' + c + '$' + foot + ')', { fmt: PCT }); }); r++; }
   put(r, 0, '답한 사람', HEAD); put(r, 1, '=SUMPRODUCT(--(' + R + '<>""))', HEAD); put(r, 2, '', HEAD); groups.forEach((_, j) => put(r, 3 + j, '=SUMPRODUCT((' + R + '<>"")*(' + G + '=' + C(3 + j) + '$' + head + '))', HEAD)); r++;
   if (kind === 'score') { put(r, 0, '평균', { b: 1 }); put(r, 1, '=IFERROR(AVERAGE(' + R + '),"")', { b: 1, fmt: '0.00' }); groups.forEach((_, j) => put(r, 3 + j, '=IFERROR(AVERAGEIF(' + G + ',' + C(3 + j) + '$' + head + ',' + R + '),"")', { b: 1, fmt: '0.00' })); r++; }
   if (o.charts) { const hh = Math.max(190, Math.min(420, 90 + opts.length * 26)); charts.push({ id: 'ch' + Date.now().toString(36) + q, type: kind === 'one' && opts.length <= 4 ? 'pie' : kind === 'score' ? 'col' : 'bar', range: 'A' + head + ':B' + (foot - 1), title: k.name.slice(0, 40), legend: kind === 'one' && opts.length <= 4, x, y: top * 21 + 30, w: 420, h: hh }); r = Math.max(r, top + Math.ceil(hh / 21)); } r++;
  });
  return { sheet: { name: ed.uniqueName('설문 집계'), cells, cols, rows: { 1: 28 }, merges: [], charts }, n: q, long, wide };
 }
 async function open(ed) {
  if (ed.editing) ed.commit(); const t = root.WSheetMerge.table(ed, ed.active); if (!t || t.rows.length < 2) { snackbar('첫 줄에 문항, 그 아래 한 줄에 한 사람씩 답이 있는 표가 필요합니다.'); return; }
  const src = ed.sheets[ed.active].cells; t.cols = t.cols.slice(0, 200); t.cols.forEach(k => { k.name = String(ed.book.display(ed.active, A(t.first - 1, k.c)) || k.name).replace(/\s+/g, ' ').trim(); }); const KIND = [['one', '하나 고르기'], ['many', '여러 개 고르기'], ['score', '점수'], ['text', '글로 쓴 답'], ['skip', '빼기']];
  const pick = t.cols.map(k => { const s = h('select', { 'aria-label': k.name }, KIND.map(([v, l]) => h('option', { value: v, text: l }))); s.value = guess(t, k, src); return s; }), by = h('select', null, h('option', { value: '', text: '나누지 않기' }), t.cols.filter(k => { const n = count(t.rows.map(r => t.val(r, k.c)).filter(x => x !== '')).size; return n > 1 && n <= 12; }).map(k => h('option', { value: String(k.c), text: k.name }))), chart = h('input', { type: 'checkbox', checked: true }), info = h('div.sr-info', { role: 'status' });
  const sync = () => { const n = pick.filter((s, i) => s.value !== 'skip' && String(t.cols[i].c) !== by.value).length; info.textContent = t.rows.length.toLocaleString() + '명의 답에서 문항 ' + n + '개를 셉니다.'; }; [...pick, by].forEach(s => s.addEventListener('change', sync)); sync();
  const ok = await dialog({ title: '설문 집계', body: h('div.stack', null, info, h('div.up-cols', null, t.cols.map((k, i) => h('label', null, h('span', { text: k.name, title: k.name }), pick[i]))), h('div.field', null, h('label', { text: '나누어 비교할 문항' }), by), h('div.sh-checks', null, h('label', null, chart, h('span', { text: '문항마다 차트 넣기' })))), actions: [{ label: '취소', value: false }, { label: '새 시트에 만들기', value: true, default: true }] }); if (!ok) return;
  const m = make(ed, t, { kinds: pick.map(s => s.value), by: by.value === '' ? null : +by.value, charts: chart.checked }); if (!m.n) { snackbar('셀 문항을 하나 이상 골라 주세요.'); return; }
  ed.record('book'); ed.sheets.push(m.sheet); ed.after(true); ed.renderTabs(); ed.switchSheet(ed.sheets.length - 1); snackbar('문항 ' + m.n + '개를 집계했습니다. 원래 답을 고치면 함께 바뀝니다.' + (m.long.length ? ' 보기가 많은 문항은 앞의 ' + MAX + '개만 셌습니다.' : '')); return m;
 }
 root.WSurvey = { open, make, guess, order };
})(window);
