// Conditional formats: the rules, what they give a cell, and the side panel to make and change them.
(function (root) {
 'use strict';
 const { h, iconButton, button, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr;
 const parse = s => { const [a, b] = String(s || '').trim().split(':'), p = FM.parseAddr(a), q = FM.parseAddr(b || a); return p && q ? { r0: Math.min(p.r, q.r), c0: Math.min(p.c, q.c), r1: Math.max(p.r, q.r), c1: Math.max(p.c, q.c) } : null; };
 const str = g => A(g.r0, g.c0) + (g.r0 === g.r1 && g.c0 === g.c1 ? '' : ':' + A(g.r1, g.c1));
 const TYPES = [['gt', WT('보다 큼')], ['ge', WT('크거나 같음')], ['lt', WT('보다 작음')], ['le', WT('작거나 같음')], ['eq', WT('같음')], ['ne', WT('같지 않음')], ['between', WT('사이')], ['contains', WT('글자 포함')], ['top', WT('상위')], ['bottom', WT('하위')], ['above', WT('평균보다 큼')], ['below', WT('평균보다 작음')], ['dup', WT('중복 값')], ['uniq', WT('한 번만 나온 값')], ['blank', WT('빈칸')], ['row', WT('행 전체 강조')], ['formula', WT('수식이 참')], ['dataBar', WT('데이터 막대')], ['colorScale', WT('색조')], ['icons', WT('아이콘')]];
 const LOOKS = [[WT('연두'), 'E6F4EA', '0D652D'], [WT('빨강'), 'FCE8E6', 'A50E0E'], [WT('노랑'), 'FEF7E0', '7A4F01'], [WT('파랑'), 'E8F0FE', '174EA6'], [WT('보라'), 'F3E8FD', '681DA8'], [WT('회색'), 'E8EAED', '3C4043']];
 const SCALES = [[WT('빨강 → 초록'), ['F8B4AE', 'A8DAB5']], [WT('초록 → 빨강'), ['A8DAB5', 'F8B4AE']], [WT('빨강 → 노랑 → 초록'), ['F8B4AE', 'FDE293', 'A8DAB5']], [WT('하양 → 파랑'), ['FFFFFF', '8AB4F8']]];
 const BARS = [[WT('파랑'), '0B57D0'], [WT('초록'), '188038'], [WT('주황'), 'E8710A'], [WT('보라'), '9334E6']], ICONS = [['arrows', WT('화살표')], ['lights', WT('신호등')], ['marks', WT('맞음 · 주의 · 틀림')]];
 const ONE = ['gt', 'ge', 'lt', 'le', 'eq', 'ne'], PLAIN = t => !['dataBar', 'colorScale', 'icons'].includes(t);
 function info(ed, rule) {
  const book = ed.book, cache = book.cf = book.cf || new Map(), k = ed.active + JSON.stringify(rule); if (cache.has(k)) return cache.get(k);
  const g = parse(rule.range), out = g ? { g, rule, hits: new Map() } : null; cache.set(k, out); if (!out) return out;
  const each = f => { const cells = ed.sheets[ed.active].cells; for (const a in cells) { const p = FM.parseAddr(a); if (!p || p.r < g.r0 || p.r > g.r1 || p.c < g.c0 || p.c > g.c1) continue; const v = book.value(ed.active, a); if (v != null && v !== '') f(v); } };
  if (rule.type === 'dup' || rule.type === 'uniq') { out.counts = new Map(); each(v => { const q = String(v).toLowerCase(); out.counts.set(q, (out.counts.get(q) || 0) + 1); }); }
  if (['dataBar', 'colorScale', 'icons', 'top', 'bottom', 'above', 'below'].includes(rule.type)) {
   const n = []; each(v => { if (typeof v === 'number' && isFinite(v)) n.push(v); }); n.sort((a, b) => a - b);
   out.min = n.length ? n[0] : 0; out.max = n.length ? n[n.length - 1] : 0; out.avg = n.length ? n.reduce((a, b) => a + b, 0) / n.length : NaN;
   const want = Math.max(1, rule.percent ? Math.floor(n.length * (+rule.val || 10) / 100) : Math.floor(+rule.val || 10));
   out.edge = !n.length ? NaN : rule.type === 'bottom' ? n[Math.min(n.length, want) - 1] : n[Math.max(0, n.length - want)];
  }
  for (const q of ['val', 'val2']) if (rule[q] != null) out[q] = limit(ed, rule[q]);
  return out;
 }
 // a limit is a number, words, or a formula such as =$B$1 (files from other apps leave the = out)
 function limit(ed, v) {
  const s = String(v).trim(), n = Number(s.replace(/,/g, '')); if (s !== '' && !isNaN(n)) return n;
  if (/^=/.test(s) || /^\$?[A-Z]{1,3}\$?\d+$/.test(s)) { try { return ed.book.evalFormula(ed.active, s.replace(/^=/, '')); } catch (_) { return s; } }
  const d = FM.parseDate && FM.parseDate(s); return typeof d === 'number' ? d : s.replace(/^"([\s\S]*)"$/, (_, t) => t.replace(/""/g, '"'));
 }
 const same = (a, b) => typeof a === 'number' && typeof b === 'number' ? a === b : String(a == null ? '' : a).toLowerCase() === String(b == null ? '' : b).toLowerCase();
 function truth(ed, x, r, c) {
  const k = r * 16384 + c; if (x.hits.has(k)) return x.hits.get(k); let v = false;
  try { const f = FM.shift('=' + String(x.rule.formula || '').replace(/^=/, ''), r - x.g.r0, c - x.g.c0); v = ed.book.evalFormula(ed.active, f.slice(1)); } catch (_) { v = false; }
  if (Array.isArray(v)) v = Array.isArray(v[0]) ? v[0][0] : v[0];
  v = v === true || typeof v === 'number' && v !== 0; x.hits.set(k, v); return v;
 }
 const meta = ed => { const l = (ed.sh.cf || []).map(r => info(ed, r)).filter(Boolean); return l.length ? l : null; };
 // rules higher in the list win where two of them want the same thing
 function look(ed, r, c, v, list) {
  let out = null; const give = o => { out = Object.assign({}, o, out || {}); };
  for (const x of list || []) {
   const { g, rule, val, val2 } = x; if (r < g.r0 || r > g.r1 || c < g.c0 || c > g.c1) continue;
   const q = v.val, num = typeof q === 'number', empty = q == null || q === '', t = rule.type; let hit = false;
   if (t === 'dataBar') { if (num && x.max > Math.min(0, x.min)) { const lo = Math.min(0, x.min); give({ barPct: Math.max(0, Math.min(1, (q - lo) / (x.max - lo))), barColor: rule.barColor || '0B57D0' }); } continue; }
   if (t === 'colorScale') { if (num && x.max > x.min) { const cs = rule.colors && rule.colors.length > 1 ? rule.colors : SCALES[0][1], p = (q - x.min) / (x.max - x.min) * (cs.length - 1), i = Math.min(cs.length - 2, Math.floor(p)), k = p - i; give({ bg: [0, 2, 4].map(o => { const a = parseInt(cs[i].substr(o, 2), 16), b = parseInt(cs[i + 1].substr(o, 2), 16); return Math.round(a + (b - a) * k).toString(16).padStart(2, '0'); }).join('').toUpperCase() }); } continue; }
   if (t === 'icons') { if (num && x.max > x.min) { const p = (q - x.min) / (x.max - x.min), n = p >= .67 ? 2 : p >= .33 ? 1 : 0; give({ icon: [rule.set || 'arrows', rule.reverse ? 2 - n : n] }); } continue; }
   if (t === 'formula') hit = truth(ed, x, r, c);
   else if (t === 'blank') hit = empty || typeof q === 'string' && !q.trim();
   else if (empty) hit = false;
   else if (t === 'dup' || t === 'uniq') { const n = x.counts.get(String(q).toLowerCase()); hit = t === 'dup' ? n > 1 : n === 1; }
   else if (t === 'contains') hit = String(v.text || q).toLowerCase().includes(String(rule.val || '').toLowerCase()) && !!rule.val;
   else if (t === 'eq') hit = same(q, val); else if (t === 'ne') hit = !same(q, val);
   else if (num) {
    if (t === 'top') hit = q >= x.edge; else if (t === 'bottom') hit = q <= x.edge; else if (t === 'above') hit = q > x.avg; else if (t === 'below') hit = q < x.avg;
    else if (typeof val === 'number') hit = t === 'gt' ? q > val : t === 'ge' ? q >= val : t === 'lt' ? q < val : t === 'le' ? q <= val : t === 'between' ? typeof val2 === 'number' && q >= Math.min(val, val2) && q <= Math.max(val, val2) : false;
   }
   if (hit) { const o = { bg: rule.bg || (rule.color || rule.b ? undefined : 'E6F4EA') }; if (rule.color) o.color = rule.color; if (rule.b) o.b = 1; if (!o.bg) delete o.bg; give(o); }
  }
  return out;
 }
 const TINT = ['#c5221f', '#b06000', root.WPaper.INK.green], LIGHT = ['#e94235', root.WPaper.INK.amber, '#34a853'];
 function paintIcon(ctx, x, y, s, [set, n], dark) {
  const c = x + s / 2, m = y + s / 2, r = s / 2; ctx.save(); ctx.fillStyle = ctx.strokeStyle = set === 'lights' || dark ? LIGHT[n] : TINT[n]; ctx.lineWidth = Math.max(1.6, s * .17); ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath();
  if (set === 'lights') { ctx.arc(c, m, r * .9, 0, 7); ctx.fill(); }
  else if (set === 'marks') { if (n === 2) { ctx.moveTo(x + s * .15, m); ctx.lineTo(x + s * .4, y + s * .78); ctx.lineTo(x + s * .87, y + s * .22); } else if (n === 1) { ctx.moveTo(c, y + s * .12); ctx.lineTo(c, y + s * .58); ctx.moveTo(c, y + s * .88); ctx.lineTo(c, y + s * .89); } else { ctx.moveTo(x + s * .2, y + s * .2); ctx.lineTo(x + s * .8, y + s * .8); ctx.moveTo(x + s * .8, y + s * .2); ctx.lineTo(x + s * .2, y + s * .8); } ctx.stroke(); }
  else { ctx.translate(c, m); ctx.rotate([Math.PI, Math.PI / 2, 0][n]); ctx.moveTo(0, -r * .85); ctx.lineTo(r * .8, 0); ctx.lineTo(r * .3, 0); ctx.lineTo(r * .3, r * .85); ctx.lineTo(-r * .3, r * .85); ctx.lineTo(-r * .3, 0); ctx.lineTo(-r * .8, 0); ctx.closePath(); ctx.fill(); }
  ctx.restore();
 }
 function describe(r) {
  const n = (TYPES.find(t => t[0] === r.type) || ['', r.type])[1], v = r.val == null ? '' : String(r.val);
  if (r.type === 'top' || r.type === 'bottom') return n + ' ' + (v || 10) + (r.percent ? '%' : WT('개'));
  if (r.type === 'between') return WT('{0}부터 {1} 사이', v, r.val2); if (r.type === 'formula') return WT('수식 ={0}', String(r.formula || '').replace(/^=/, ''));
  if (r.type === 'icons') return WT('아이콘: {0}', (ICONS.find(i => i[0] === (r.set || 'arrows')) || ICONS[0])[1]);
  if (ONE.includes(r.type)) return v + ({ gt: WT('보다 큼'), ge: WT('보다 크거나 같음'), lt: WT('보다 작음'), le: WT('보다 작거나 같음'), eq: WT(' 값과 같음'), ne: WT(' 값과 다름') })[r.type];
  return r.type === 'contains' ? WT('‘{0}’ 포함', v) : n;
 }
 function panel(ed) {
  const p = ed.side; p.hidden = false; p.innerHTML = '';
  const cur = ed.sel, one = cur.r0 === cur.r1 && cur.c0 === cur.c1, rng = h('input', { value: str(one ? ed.dataRange() : { r0: cur.r0, c0: cur.c0, r1: Math.min(cur.r1, Math.max(ed.used.r, cur.r0)), c1: Math.min(cur.c1, Math.max(ed.used.c, cur.c0)) }), 'data-k': 'range' });
  const opt = l => l.map(([v, t]) => h('option', { value: v, text: t })), sel = (l, k) => h('select', { 'data-k': k }, opt(l)), F = (label, el) => h('div.field', null, h('label', { text: label }), el);
  const type = sel(TYPES, 'type'), v1 = h('input', { 'data-k': 'val' }), v2 = h('input', { 'data-k': 'val2' }), percent = h('input', { type: 'checkbox' }), formula = h('input', { placeholder: WT('예: =$C2>=100'), 'data-k': 'formula' });
  const col = h('select', { 'data-k': 'col' }), how = sel([['=', WT('같으면')], ['<>', WT('다르면')], ['>', WT('보다 크면')], ['<', WT('보다 작으면')], ['has', WT('포함하면')], ['blank', WT('비어 있으면')]], 'how'), scale = sel(SCALES.map((s, i) => [String(i), s[0]]), 'scale'), bar = sel(BARS.map(b => [b[1], b[0]]), 'bar'), set = sel(ICONS, 'set'), rev = h('input', { type: 'checkbox' });
  let pick = LOOKS[0], editing = -1;
  const chips = h('div.cf-looks', null, LOOKS.map(l => h('button', { type: 'button', text: l[0], style: { background: '#' + l[1], color: '#' + l[2] }, onclick: () => { pick = l; marks(); } }))), marks = () => Array.from(chips.children).forEach((b, i) => b.setAttribute('aria-pressed', String(LOOKS[i] === pick)));
  const f1 = F(WT('값'), v1), f2 = F(WT('까지'), v2), fc = F(WT('기준 열'), col), fh = F(WT('조건'), how), ff = F(WT('수식'), formula), fs = F(WT('색'), scale), fb = F(WT('막대 색'), bar), fi = F(WT('모양'), set), tick = (c, t) => h('div.sh-checks', null, h('label', null, c, h('span', { text: t }))), pc = tick(percent, WT('퍼센트로 세기')), rv = tick(rev, WT('작은 값을 좋은 쪽으로')), lk = h('div', null, h('div.t-label-l', { text: WT('강조 색'), style: { marginBottom: '6px' } }), chips), hint = h('p.t-body-s.muted', { style: { margin: 0 } });
  const save = button(WT('규칙 추가'), { kind: 'filled', onclick: () => store() }), stop = button(WT('새 규칙으로'), { kind: 'text', onclick: () => { editing = -1; sync(); render(); } }), list = h('div', { style: { display: 'grid', gap: '6px' } });
  const cols = () => { const g = parse(rng.value.toUpperCase()), old = col.value; if (!g) return; const o = []; for (let c = g.c0; c <= Math.min(g.c1, g.c0 + 60); c++) { const n = g.r0 ? ed.book.display(ed.active, A(g.r0 - 1, c)) : '', first = ed.book.display(ed.active, A(g.r0, c)); o.push([String(c), WT('{0}열{1}', FM.colName(c), n || first ? ' · ' + String(n || first).slice(0, 14) : '')]); } col.replaceChildren(...opt(o)); if (old) col.value = old; if (col.selectedIndex < 0) col.selectedIndex = 0; };
  const sync = () => {
   const t = type.value, row = t === 'row'; f1.hidden = !(ONE.includes(t) || ['between', 'contains', 'top', 'bottom'].includes(t) || row && how.value !== 'blank'); f2.hidden = t !== 'between'; fc.hidden = fh.hidden = !row; ff.hidden = t !== 'formula'; fs.hidden = t !== 'colorScale'; fb.hidden = t !== 'dataBar'; fi.hidden = rv.hidden = t !== 'icons'; pc.hidden = t !== 'top' && t !== 'bottom'; lk.hidden = !PLAIN(t);
   f1.firstChild.textContent = t === 'top' || t === 'bottom' ? WT('개수') : t === 'contains' ? WT('글자') : t === 'between' ? WT('부터') : WT('값'); v1.placeholder = t === 'top' || t === 'bottom' ? '10' : t === 'contains' ? WT('예: 완료') : WT('예: 100 또는 =$B$1');
   hint.textContent = row ? WT('기준 열의 값이 맞으면 범위 안의 그 행 전체에 색을 넣습니다. 머리글 행은 범위에서 빼 주세요.') : t === 'formula' ? WT('범위의 첫 칸을 기준으로 쓰면 다른 칸에는 맞춰 옮겨 계산합니다. 열이나 행을 고정하려면 $를 붙입니다.') : ''; hint.hidden = !hint.textContent;
   save.querySelector('span').textContent = editing < 0 ? WT('규칙 추가') : WT('규칙 고치기'); stop.hidden = editing < 0; cols(); marks();
  };
  const store = () => {
   const g = parse(rng.value.toUpperCase()), t = type.value; if (!g) { snackbar(WT('적용 범위를 A2:D20처럼 적어 주세요.')); return; }
   const rule = { range: str(g), type: t }, val = v1.value.trim();
   if (!f1.hidden && !val && !['top', 'bottom'].includes(t)) { snackbar(WT('비교할 값을 적어 주세요.')); return; }
   if (ONE.includes(t) || t === 'between' || t === 'contains') rule.val = val; if (t === 'between') { rule.val2 = v2.value.trim(); if (!rule.val2) { snackbar(WT('어디까지인지 적어 주세요.')); return; } }
   if (t === 'top' || t === 'bottom') { rule.val = String(Math.max(1, parseInt(val, 10) || 10)); if (percent.checked) rule.percent = 1; }
   if (t === 'row') { const a = '$' + FM.colName(+col.value) + (g.r0 + 1), n = val.replace(/,/g, ''), q = val !== '' && !isNaN(n) ? n : '"' + val.replace(/"/g, '""') + '"'; rule.type = 'formula'; rule.formula = how.value === 'blank' ? 'LEN(TRIM(' + a + '))=0' : how.value === 'has' ? 'ISNUMBER(SEARCH(' + '"' + val.replace(/"/g, '""') + '",' + a + '))' : a + how.value + q; }
   if (t === 'formula') { rule.formula = formula.value.trim().replace(/^=/, ''); try { FM.parse(rule.formula); } catch (_) { rule.formula = ''; } if (!rule.formula) { snackbar(WT('수식을 확인해 주세요.')); return; } }
   if (t === 'colorScale') rule.colors = SCALES[+scale.value][1].slice(); if (t === 'dataBar') rule.barColor = bar.value; if (t === 'icons') { rule.set = set.value; if (rev.checked) rule.reverse = 1; }
   if (PLAIN(t)) { rule.bg = pick[1]; rule.color = pick[2]; }
   ed.record('sheet'); const l = ed.sh.cf = (ed.sh.cf || []).slice(); if (editing >= 0 && l[editing]) l[editing] = rule; else l.unshift(rule); editing = -1; ed.after(true); sync(); render();
  };
  const edit = i => { const r = ed.sh.cf[i]; editing = i; rng.value = r.range; type.value = r.type; v1.value = r.val == null ? '' : r.val; v2.value = r.val2 == null ? '' : r.val2; percent.checked = !!r.percent; formula.value = r.formula ? '=' + r.formula : ''; if (r.colors) scale.value = String(Math.max(0, SCALES.findIndex(s => s[1].join() === r.colors.join()))); if (r.barColor) bar.value = BARS.some(b => b[1] === r.barColor) ? r.barColor : BARS[0][1]; if (r.set) set.value = r.set; rev.checked = !!r.reverse; pick = LOOKS.find(l => l[1] === r.bg) || LOOKS[0]; sync(); render(); p.querySelector('.scroll').scrollTop = 0; };
  const change = f => { ed.record('sheet'); ed.sh.cf = ed.sh.cf.slice(); f(ed.sh.cf); editing = -1; ed.after(true); sync(); render(); };
  const render = () => {
   const l = ed.sh.cf || []; list.replaceChildren(...l.map((r, i) => h('div.cf-rule' + (i === editing ? '.on' : ''), null, h('button', { type: 'button', onclick: () => edit(i), 'aria-label': WT('{0} 고치기', describe(r)) }, h('b', { text: describe(r) }), h('small', { text: r.range })),
    i ? iconButton('chevron_up', WT('먼저 적용'), () => change(a => a.splice(i - 1, 0, a.splice(i, 1)[0])), 'sm') : null, iconButton('delete', WT('규칙 삭제'), () => change(a => a.splice(i, 1)), 'sm')))); if (!l.length) list.append(h('p.t-body-s.muted', { text: WT('아직 규칙이 없습니다.'), style: { margin: 0 } }));
  };
  [type, how].forEach(x => x.addEventListener('change', sync)); rng.addEventListener('change', cols); sync(); render();
  p.append(h('header', null, h('h3', { text: WT('조건부 서식') }), iconButton('close', WT('닫기'), () => { p.hidden = true; ed.focus(); })), h('div.scroll', null, h('div.stack', null, F(WT('적용 범위'), rng), F(WT('규칙'), type), fc, fh, f1, f2, ff, pc, fs, fb, fi, rv, lk, hint, h('div.row', { style: { justifyContent: 'flex-end', gap: '8px' } }, stop, save), h('div.t-label-l', { text: WT('적용된 규칙') }), list)));
 }
 root.WCondFmt = { meta, look, paintIcon, panel, describe };
})(window);
