// Sheets editor: canvas-drawn grid with freeze panes, merges, formulas, fill handle and sheet tabs.
(function (root) {
 'use strict';
 const { h, icon, iconButton, button, menu, dialog, prompt, confirm, snackbar, colorPicker } = root.WUI;
 const FM = root.WFormula;
 const { w: DEF_W, h: DEF_H, size: DEF_PT, font: DEF_FONT } = root.WPaper.CELL, HEAD_W = 46, HEAD_H = 24;
 const FONTS = ['Arial', '맑은 고딕', '나눔고딕', '돋움', '굴림', '바탕', 'Calibri', 'Georgia', 'Times New Roman', 'Verdana', 'Consolas'];
 const SIZES = [6, 7, 8, 9, 10, 11, 12, 14, 18, 24, 36];
 const FORMATS = [
  { label: WT('자동'), fmt: '' }, { label: WT('일반 텍스트'), fmt: '@' }, '-',
  { label: WT('숫자'), fmt: '#,##0.00', ex: '1,000.12' }, { label: WT('퍼센트'), fmt: '0.00%', ex: '10.12%' }, '-',
  { label: WT('통화 (원)'), fmt: '"₩"#,##0', ex: '₩1,000' }, { label: WT('통화 (달러)'), fmt: '"$"#,##0.00', ex: '$1,000.12' }, '-',
  { label: WT('날짜'), fmt: 'yyyy-mm-dd', ex: '2026-12-16' }, { label: WT('시간'), fmt: 'h:mm:ss', ex: '15:59:00' }, { label: WT('날짜 시간'), fmt: 'yyyy-mm-dd h:mm', ex: '2026-12-16 15:59' }, '-',
  { label: WT('음수 빨간색'), fmt: '#,##0;[Red]-#,##0', ex: '-1,000' }, { label: WT('천 단위로 줄이기'), fmt: '#,##0,', ex: '1,234,567 → 1,235' }, { label: WT('분수'), fmt: '# ?/?', ex: '1 1/2' }, { label: WT('지수'), fmt: '0.00E+00', ex: '1.23E+04' }];
 const COMMON_FN = ['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN', 'IF', 'SUMIF', 'COUNTIF', 'VLOOKUP', 'ROUND', 'CONCATENATE', 'TODAY'];
 const STAT_KINDS = [['sum', WT('합계')], ['avg', WT('평균')], ['min', WT('최소')], ['max', WT('최대')], ['count', WT('개수')], ['countNum', WT('숫자 개수')]];
 const clone = o => (root.structuredClone ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
 const A = (r, c) => FM.colName(c) + (r + 1);
 const isFormula = v => typeof v === 'string' && v[0] === '=' && v.length > 1;
 const bsearch = (arr, x) => { let lo = 0, hi = arr.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (arr[m] <= x) lo = m; else hi = m - 1; } return lo; };
 const parseRange = s => { const [a, b] = String(s).split(':'); const p = FM.parseAddr(a), q = FM.parseAddr(b || a); return p && q ? { r0: Math.min(p.r, q.r), c0: Math.min(p.c, q.c), r1: Math.max(p.r, q.r), c1: Math.max(p.c, q.c) } : null; };
 const rangeStr = g => A(g.r0, g.c0) + (g.r0 === g.r1 && g.c0 === g.c1 ? '' : ':' + A(g.r1, g.c1));

 // what comes next: weekdays, months, dates, 1회 2회 …; at(i) gives the i-th item counted from the first cell
 const LISTS = ['월화수목금토일', '갑을병정무기경신임계', '자축인묘진사오미신유술해'].map(s => Array.from(s)).concat([[WT('월요일'), '화요일', '수요일', '목요일', '금요일', '토요일', WT('일요일')], ['월', '화', '수', '목', '금', '토', '일'].map(d => '(' + d + ')'), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']]), LETTERS = Array.from('가나다라마바사아자차카타파하');
 const isDate = x => x && x.s && x.s.fmt && /[yd]/i.test(x.s.fmt.replace(/"[^"]*"/g, '')) && !/[#0]/.test(x.s.fmt), n0 = cells => !isDate(cells[0]) || !cells.every(isDate);
 function listSeries(cells) {
  if (!cells.length || cells.some(x => !x || x.v == null || x.v === '')) return null; const n = cells.length, v = cells.map(x => x.v);
  if (v.every(q => typeof q === 'number')) { // dates: a day, or whole months when the examples are months apart
   if (n === 1) return i => v[0] + i;
   const d = v.map(q => FM.fromSerial(q)), m = d.map(q => q.getUTCFullYear() * 12 + q.getUTCMonth()), s = m[1] - m[0], day = d[0].getUTCDate(); if (!s || d.some((q, i) => q.getUTCDate() !== day || m[i] - m[0] !== s * i || q.getUTCHours() || q.getUTCMinutes())) return null;
   return i => { const t = m[0] + s * i, y = Math.floor(t / 12), k = t - y * 12; return FM.toSerial(new Date(Date.UTC(y, k, Math.min(day, new Date(Date.UTC(y, k + 1, 0)).getUTCDate())))); };
  }
  if (!v.every(q => typeof q === 'string')) return null;
  for (const l of n > 1 ? LISTS.concat([LETTERS]) : LISTS) { const at = v.map(q => l.indexOf(q)), L = l.length; if (at.some(q => q < 0)) continue; const s = n > 1 ? (at[1] - at[0] + L) % L : 1; if (!s || at.some((q, i) => q !== (at[0] + s * i) % L)) continue; return i => l[((at[0] + s * i) % L + L) % L]; }
  const p = v.map(q => /^(\D*)(\d{1,9})(월|일|분기|주|주차|일차|회|차|회차|번|호|년|학년|반|조|강|장|과|단계|층|개월|기|위|등)$/.exec(q) || /^((?:\d+[^\d\s]+\s)+)(\d{1,9})([^\d\s]{1,3})$/.exec(q)); if (p.some(q => !q || q[1] !== p[0][1] || q[3] !== p[0][3])) return null;
  const a = p.map(q => +q[2]), s = n > 1 ? a[1] - a[0] : 1; if (!s || a.some((q, i) => q !== a[0] + s * i)) return null; const wrap = p[0][3] === '월' ? 12 : p[0][3] === '분기' ? 4 : 0, w = p[0][2][0] === '0' ? p[0][2].length : 0;
  return i => { let q = a[0] + s * i; q = wrap && a.every(z => z >= 1 && z <= wrap) ? ((q - 1) % wrap + wrap) % wrap + 1 : Math.max(0, q); return p[0][1] + String(q).padStart(w, '0') + p[0][3]; };
 }
 class SheetsEditor {
  constructor(ctx, model) {
   this.ctx = ctx;
   this.sheets = (model.sheets && model.sheets.length ? model.sheets : [{ name: WT('시트1'), cells: {} }]).map(s => Object.assign({ cells: {}, cols: {}, rows: {}, merges: [] }, s));
   this.active = Math.min(model.active || 0, this.sheets.length - 1);
   if (this.sheets[this.active].hidden) this.active = Math.max(0, this.sheets.findIndex(s => !s.hidden));
   this.source = model.source;
   this.names = model.names ? clone(model.names) : {};
   this.book = new FM.Book(this.sheets, this.names);
   this.zoom = 1;
   this.sel = { r: 0, c: 0, ar: 0, ac: 0, r0: 0, c0: 0, r1: 0, c1: 0 };
   this.history = []; this.future = [];
   this.editing = null;
   this.statKind = root.WStore.settings.sheetStat || 'sum';
   this.filters = this.loadFilters();
   this.showGrid = {};
   this.showFormulas = false;
   this.traceMarks = null;
   this.book.rowHidden = (s, r) => !!(this.filters[s] && this.filters[s].hidden.has(r));
  }
  get sh() { return this.sheets[this.active]; }

  // ---------- build ----------
  mount({ toolbar, body }) {
   this.buildToolbar(toolbar);
   this.nameBox = h('input.sh-name', { 'aria-label': WT('셀 이름'), spellcheck: 'false' });
   this.fx = h('input.sh-fx', { 'aria-label': WT('수식'), spellcheck: 'false' });
   const bar = h('div.sh-bar', null, this.nameBox, h('span.sh-fxmark', { text: 'fx' }), this.fx);
   this.canvas = h('canvas.sh-canvas');
   this.input = h('textarea.sh-input', { spellcheck: 'false', autocomplete: 'off', 'aria-label': WT('셀 입력'), rows: '1' });
   this.chartsLayer = h('div.sh-charts');
   this.dvBtn = h('button.sh-dvbtn', { type: 'button', hidden: true, 'aria-label': WT('목록에서 선택'), html: icon('chevron_down', 16) });
   this.sticky = h('div.sh-sticky', null, this.canvas, this.input, this.dvBtn, this.chartsLayer);
   this.spacer = h('div.sh-spacer');
   this.scroller = h('div.sh-scroll', { tabindex: '-1' }, this.sticky, this.spacer);
   this.ac = h('div.sh-ac.menu', { hidden: true, role: 'listbox' }); this.hint = h('div.sh-hint', { hidden: true, role: 'note' });
   this.tabs = h('div.sh-tabs');
   this.stat = h('button.sh-stat', { type: 'button' });
   this.side = h('aside.side.sh-side', { hidden: true });
   const grid = h('div.sh-gridwrap', null, this.scroller, this.ac, this.hint);
   const foot = h('footer.sh-foot', null,
    iconButton('add', WT('시트 추가'), () => this.addSheet(), 'sm'),
    iconButton('menu', WT('모든 시트'), b => this.sheetList(b && b.currentTarget || this.tabs), 'sm'),
    this.tabs, this.stat);
   body.append(h('div.sh-main', null, bar, grid, foot), this.side);
   this.bind();
   this.computeDims();
   this.renderTabs();
   requestAnimationFrame(() => { this.resize(); this.select(0, 0); this.input.focus({ preventScroll: true }); });
   if (root.ResizeObserver) { this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.scroller); }
   this.themeObs = new MutationObserver(() => { this.palette = null; this.draw(); });
   this.themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }
  focus() { this.input.focus({ preventScroll: true }); }

  tb(name, label, fn, key) {
   const b = h('button.ib.sl', { type: 'button', 'aria-label': label, 'data-tip': label + (key ? ' (' + key + ')' : ''), html: icon(name) });
   b.addEventListener('mousedown', e => e.preventDefault());
   b.addEventListener('click', e => { fn(e, b); });
   return b;
  }
  sel_(label, width, fn) {
   const b = h('button.tsel', { type: 'button' }, h('span.v', { text: label }), h('span', { html: icon('chevron_down') }));
   b.addEventListener('mousedown', e => e.preventDefault());
   b.addEventListener('click', () => fn(b));
   b.set = v => { b.querySelector('.v').textContent = v; };
   return b;
  }
  buildToolbar(t) {
   const sep = () => h('span.vsep');
   const x = this.tbEls = {};
   x.undo = this.tb('undo', WT('실행 취소'), () => this.undo(), 'Ctrl+Z');
   x.redo = this.tb('redo', WT('다시 실행'), () => this.redo(), 'Ctrl+Y');
   x.print = this.tb('print', WT('인쇄'), () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true })), 'Ctrl+P');
   x.paint = this.tb('paint', WT('서식 복사'), () => this.paintFormat());
   x.zoom = this.sel_('100%', 64, b => menu(b, [50, 75, 90, 100, 125, 150, 200].map(z => ({ label: z + '%', check: Math.round(this.zoom * 100) === z, value: z }))).then(v => { if (v) this.setZoom(v / 100); }));
   x.zoom.classList.add('tb-zoom');
   x.cur = this.tb('currency', WT('통화 형식'), () => this.setFormat('"₩"#,##0'));
   x.pct = this.tb('percent', WT('퍼센트 형식'), () => this.setFormat('0%'));
   x.decL = this.tb('decimal_less', WT('소수점 이하 자릿수 줄이기'), () => this.bumpDecimals(-1));
   x.decM = this.tb('decimal_more', WT('소수점 이하 자릿수 늘리기'), () => this.bumpDecimals(1));
   x.fmt = this.sel_('123', 52, b => menu(b, this.formatItems()));
   x.font = this.sel_(DEF_FONT, 100, b => menu(b, FONTS.map(f => ({ label: f, style: 'font-family:"' + f + '"', check: this.curStyle().font === f || (!this.curStyle().font && f === DEF_FONT), value: f }))).then(f => f && this.applyStyle({ font: f === DEF_FONT ? null : f })));
   x.size = this.sel_('10', 44, b => menu(b, SIZES.map(s => ({ label: String(s), check: (this.curStyle().size || DEF_PT) === s, value: s }))).then(s => s && this.applyStyle({ size: s === DEF_PT ? null : s })));
   x.bold = this.tb('bold', WT('굵게'), () => this.toggleStyle('b'), 'Ctrl+B');
   x.italic = this.tb('italic', WT('기울임꼴'), () => this.toggleStyle('i'), 'Ctrl+I');
   x.strike = this.tb('strike', WT('취소선'), () => this.toggleStyle('s'), 'Alt+Shift+5');
   x.color = this.tb('text_color', WT('텍스트 색상'), (e, b) => colorPicker(b, this.curStyle().color).then(c => { if (c != null) this.applyStyle({ color: c ? c.replace('#', '').toUpperCase() : null }); }));
   x.color.classList.add('swatch-ic');
   x.fill = this.tb('fill', WT('채우기 색상'), (e, b) => colorPicker(b, this.curStyle().bg, { none: WT('없음') }).then(c => { if (c != null) this.applyStyle({ bg: c ? c.replace('#', '').toUpperCase() : null }); }));
   x.fill.classList.add('swatch-ic');
   x.borders = this.tb('borders', WT('테두리'), (e, b) => menu(b, this.borderMenuItems()));
   x.merge = this.tb('merge', WT('셀 병합'), (e, b) => menu(b, this.mergeItems()));
   x.align = this.tb('align_left', WT('가로 맞춤'), (e, b) => menu(b, [['left', WT('왼쪽'), 'align_left'], ['center', WT('가운데'), 'align_center'], ['right', WT('오른쪽'), 'align_right']].map(([v, l, i]) => ({ label: l, icon: i, on: this.curStyle().align === v, value: v }))).then(v => v && this.applyStyle({ align: v })));
   x.valign = this.tb('valign', WT('세로 맞춤'), (e, b) => menu(b, [['top', WT('위')], ['middle', WT('가운데')], ['bottom', WT('아래')]].map(([v, l]) => ({ label: l, check: (this.curStyle().valign || 'bottom') === v, value: v }))).then(v => v && this.applyStyle({ valign: v === 'bottom' ? null : v })));
   x.wrap = this.tb('wrap', WT('텍스트 줄바꿈'), () => this.applyStyle({ wrap: this.curStyle().wrap ? null : true }));
   x.fn = this.tb('functions', WT('함수'), (e, b) => menu(b, COMMON_FN.map(f => ({ label: f, value: f })).concat(['-', { label: WT('모든 함수…'), value: '*' }])).then(f => { if (f === '*') this.allFunctions(); else if (f) this.startFunction(f); }));
   x.chart = this.tb('chart', WT('차트 삽입'), () => this.insertChart());
   x.filter = this.tb('filter', WT('필터 만들기'), () => this.toggleFilter());
   t.append(x.undo, x.redo, x.print, x.paint, sep(), x.zoom, sep(), x.cur, x.pct, x.decL, x.decM, x.fmt, sep(), x.font, sep(), x.size, sep(), x.bold, x.italic, x.strike, x.color, sep(), x.fill, x.borders, x.merge, sep(), x.align, x.valign, x.wrap, sep(), x.fn, x.chart, x.filter);
  }

  // ---------- geometry ----------
  computeDims() {
   const sh = this.sh;
   let mr = 0, mc = 0;
   for (const a in sh.cells) { const p = FM.parseAddr(a); if (p) { if (p.r > mr) mr = p.r; if (p.c > mc) mc = p.c; } }
   for (const m of sh.merges || []) { const g = parseRange(m); if (g) { mr = Math.max(mr, g.r1); mc = Math.max(mc, g.c1); } }
   this.nRows = Math.max(this.nRows && this.dimSheet === this.active ? this.nRows : 0, 1000, mr + 101, this.sel.r1 + 51);
   this.nCols = Math.max(this.nCols && this.dimSheet === this.active ? this.nCols : 0, 26, mc + 11, this.sel.c1 + 6);
   this.dimSheet = this.active;
   this.used = { r: mr, c: mc };
   this.layout();
  }
  // buttons and lines of grouped rows and columns, in a strip beside the headers
  gutter() { const O = root.WOutline, z = Math.max(this.zoom, .8), w = n => n ? Math.round(((n + 1) * 16 + 4) * z) : 0; this.lvR = O.top(this.sh, 'row'); this.lvC = O.top(this.sh, 'col'); this.GW = w(this.lvR); this.GH = w(this.lvC); this.outl = { row: this.lvR ? O.groups(this.sh, 'row') : [], col: this.lvC ? O.groups(this.sh, 'col') : [] }; }
  paintOutline(ctx, P) {
   this.outHits = []; if (!this.GW && !this.GH) return; const z = Math.max(this.zoom, .8), st = 16 * z, bs = 13 * z, HW = this.HW, HH = this.HH;
   ctx.fillStyle = P.head; if (this.GW) ctx.fillRect(0, 0, this.GW, this.H); if (this.GH) ctx.fillRect(0, 0, this.W, this.GH);
   const btn = (x, y, t, hit) => { ctx.fillStyle = P.headSel; ctx.beginPath(); ctx.roundRect(x - bs / 2, y - bs / 2, bs, bs, 4 * z); ctx.fill(); ctx.strokeStyle = ctx.fillStyle = P.headSelText; ctx.lineWidth = 1.5; if (/\d/.test(t)) { ctx.font = '600 ' + Math.round(9.5 * z) + 'px ' + P.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y + .5); } else { ctx.beginPath(); ctx.moveTo(x - 3 * z, y); ctx.lineTo(x + 3 * z, y); if (t === '+') { ctx.moveTo(x, y - 3 * z); ctx.lineTo(x, y + 3 * z); } ctx.stroke(); } this.outHits.push(Object.assign({ x, y }, hit)); };
   for (const ax of ['row', 'col']) {
    const row = ax === 'row', n = row ? this.lvR : this.lvC; if (!n) continue; const at = i => (row ? this.yOf(i) : this.xOf(i)), pos = row ? this.rowY : this.colX, H0 = row ? HH : HW, fr = row ? this.fr : this.fc, F = row ? this.FH : this.FW, end = row ? this.H : this.W;
    // the frozen part and the part that scrolls are drawn apart, each inside its own window
    for (const [lo, hi, from, to] of [[H0, H0 + F, 0, fr], [H0 + F, end, fr, Infinity]]) {
     if (hi <= lo) continue; ctx.save(); ctx.beginPath(); if (row) ctx.rect(0, lo, this.GW, hi - lo); else ctx.rect(lo, 0, hi - lo, this.GH); ctx.clip();
     for (const g of this.outl[ax]) {
      const u = (g.L - .5) * st + 3 * z, a = Math.max(g.a, from), b = Math.min(g.b, to - 1);
      if (!g.shut && a <= b && b < pos.length - 1 && pos[b + 1] > pos[a]) { const p = at(a) + 2, q = at(b) + pos[b + 1] - pos[b]; if (q > lo && p < hi) { ctx.strokeStyle = P.headText; ctx.lineWidth = 1.5; ctx.beginPath(); const P0 = Math.max(p, lo - 9), P1 = Math.min(q, hi + 9); if (row) { if (a === g.a) { ctx.moveTo(u + 5 * z, p); ctx.lineTo(u, p); } ctx.moveTo(u, P0); ctx.lineTo(u, P1); } else { if (a === g.a) { ctx.moveTo(p, u + 5 * z); ctx.lineTo(p, u); } ctx.moveTo(P0, u); ctx.lineTo(P1, u); } ctx.stroke(); } }
      const i = g.at < 0 ? g.b + 1 : g.at; if (i >= from && i < to && i < pos.length - 1 && pos[i + 1] > pos[i]) { const c = at(i) + (pos[i + 1] - pos[i]) / 2; if (c > lo && c < hi) btn(row ? u : c, row ? c : u, g.shut ? '+' : '-', { ax, g }); }
     }
     ctx.restore();
    }
    for (let L = 1; L <= n + 1; L++) { const u = (L - .5) * st + 3 * z; btn(row ? u : this.GW + (HW - this.GW) / 2, row ? this.GH + (HH - this.GH) / 2 : u, String(L), { ax, show: L }); }
   }
   ctx.fillStyle = P.grid; if (this.GW) ctx.fillRect(this.GW - 1, HH, 1, this.H); if (this.GH) ctx.fillRect(HW, this.GH - 1, this.W, 1); ctx.fillRect(HW - 1, 0, 1, this.H); ctx.fillRect(0, HH - 1, this.W, 1);
  }
  outlineAt(x, y) { let best = null, d = 11 * Math.max(this.zoom, .8); for (const b of this.outHits || []) { const q = Math.max(Math.abs(b.x - x), Math.abs(b.y - y)); if (q < d) { d = q; best = b; } } return best; }
  outlineDo(b) { this.record('sheet'); if (b.show) root.WOutline.show(this.sh, b.ax, b.show); else root.WOutline.toggle(this.sh, b.ax, b.g); this.after(); }
  // Excel's Alt+Shift+Right / Left: whole columns are grouped as columns, anything else as rows
  groupLines(axis, d) {
   if (this.readOnlyCell()) return; const s = this.sel, wideCols = s.r0 === 0 && s.r1 >= this.nRows - 1, wideRows = s.c0 === 0 && s.c1 >= this.nCols - 1, ax = axis || (wideCols && !wideRows ? 'col' : 'row'), a = ax === 'row' ? s.r0 : s.c0, b = ax === 'row' ? s.r1 : s.c1; if (ax === 'row' ? wideCols : wideRows) { snackbar(ax === 'row' ? WT('묶을 행만 골라 주세요.') : WT('묶을 열만 골라 주세요.')); return; }
   this.record('sheet'); if (!root.WOutline.change(this.sh, ax, a, b, d)) { this.history.pop(); snackbar(d > 0 ? WT('묶음은 {0}단계까지 만들 수 있습니다.', root.WOutline.MAX) : WT('고른 곳에 묶음이 없습니다.')); return; }
   this.after(); this.resize(); snackbar((ax === 'row' ? WT('{0}~{1}행', a + 1, b + 1) : WT('{0}~{1}열', FM.colName(a), FM.colName(b))) + (d > 0 ? WT('을 묶었습니다. 머리글 옆 − 단추로 접습니다.') : WT('의 묶음을 풀었습니다.')));
  }
  ungroupAll() { if (this.readOnlyCell()) return; if (!this.sh.outline) { snackbar(WT('이 시트에는 묶음이 없습니다.')); return; } this.record('sheet'); root.WOutline.clear(this.sh, 'row'); root.WOutline.clear(this.sh, 'col'); this.after(); snackbar(WT('묶음을 모두 지웠습니다.'), { action: WT('실행 취소'), onAction: () => this.undo() }); }
  layout() {
   const z = this.zoom, sh = this.sh;
   const filt = this.filters[this.active];
   this.colX = new Float64Array(this.nCols + 1);
   for (let c = 0; c < this.nCols; c++) { const w = sh.cols && sh.cols[FM.colName(c)]; this.colX[c + 1] = this.colX[c] + Math.round((w == null ? sh.defW || DEF_W : w) * z); }
   this.rowY = new Float64Array(this.nRows + 1);
   for (let r = 0; r < this.nRows; r++) { const hh = filt && filt.hidden.has(r) ? 0 : sh.rows && sh.rows[r + 1]; this.rowY[r + 1] = this.rowY[r] + Math.round((hh == null ? sh.defH || DEF_H : hh) * z); }
   this.gutter(); this.HW = this.GW + Math.round(HEAD_W * Math.max(z, .8)); this.HH = this.GH + Math.round(HEAD_H * Math.max(z, .8));
   const f = sh.freeze || {};
   this.fr = Math.min(f.r || 0, this.nRows - 1); this.fc = Math.min(f.c || 0, this.nCols - 1);
   this.FW = this.colX[this.fc]; this.FH = this.rowY[this.fr];
   this.spacer.style.width = (this.HW + this.colX[this.nCols]) + 'px';
   this.spacer.style.height = (this.HH + this.rowY[this.nRows] + 24) + 'px';
   this.mergeList = (sh.merges || []).map(parseRange).filter(Boolean);
   this.mergeMap = new Map();
   for (const g of this.mergeList) for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) this.mergeMap.set(r * 16384 + c, g);
  }
  resize() {
   const W = this.scroller.clientWidth, H = this.scroller.clientHeight;
   if (!W || !H) return;
   const dpr = root.devicePixelRatio || 1;
   this.W = W; this.H = H; this.dpr = dpr;
   this.sticky.style.width = W + 'px'; this.sticky.style.height = H + 'px';
   this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr);
   this.canvas.style.width = W + 'px'; this.canvas.style.height = H + 'px';
   this.draw();
  }
  xOf(c) { return c < this.fc ? this.HW + this.colX[c] : this.HW + this.FW + this.colX[c] - this.colX[this.fc] - this.scroller.scrollLeft; }
  yOf(r) { return r < this.fr ? this.HH + this.rowY[r] : this.HH + this.FH + this.rowY[r] - this.rowY[this.fr] - this.scroller.scrollTop; }
  colAt(x) {
   if (x < this.HW) return -1;
   const px = x - this.HW < this.FW ? x - this.HW : x - this.HW - this.FW + this.scroller.scrollLeft + this.colX[this.fc];
   return Math.min(this.nCols - 1, bsearch(this.colX, px));
  }
  rowAt(y) {
   if (y < this.HH) return -1;
   const py = y - this.HH < this.FH ? y - this.HH : y - this.HH - this.FH + this.scroller.scrollTop + this.rowY[this.fr];
   return Math.min(this.nRows - 1, bsearch(this.rowY, py));
  }
  cellRect(r, c) {
   const g = this.mergeMap.get(r * 16384 + c);
   if (g) return { x: this.xOf(g.c0), y: this.yOf(g.r0), w: this.colX[g.c1 + 1] - this.colX[g.c0], h: this.rowY[g.r1 + 1] - this.rowY[g.r0] };
   return { x: this.xOf(c), y: this.yOf(r), w: this.colX[c + 1] - this.colX[c], h: this.rowY[r + 1] - this.rowY[r] };
  }

  // ---------- drawing ----------
  colors() {
   if (this.palette) return this.palette;
   const cs = getComputedStyle(this.scroller);
   const v = n => cs.getPropertyValue(n).trim();
   const dark = document.documentElement.classList.contains('dark');
   this.palette = {
    dark, bg: dark ? v('--surface-container-lowest') : root.WPaper.INK.white, grid: dark ? '#3a3f45' : '#e1e3e1', text: dark ? '#e3e3e3' : root.WPaper.INK.text,
    head: v('--surface-container'), headSel: v('--secondary-container'), headText: v('--on-surface-variant'), headSelText: v('--on-secondary-container'),
    primary: v('--primary'), selFill: dark ? 'rgba(168,199,250,.14)' : 'rgba(11,87,208,.09)', freeze: dark ? root.WPaper.INK.sub : root.WPaper.INK.line, err: root.WPaper.INK.red, font: v('--font')
   };
   return this.palette;
  }
  draw() {
   if (!this.W || this.drawPending) return;
   this.drawPending = true;
   requestAnimationFrame(() => { this.drawPending = false; this.paint(); });
  }
  paint() {
   const ctx = this.canvas.getContext('2d'), P = this.colors(), z = this.zoom;
   ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
   ctx.fillStyle = P.bg; ctx.fillRect(0, 0, this.W, this.H);
   const HW = this.HW, HH = this.HH;
   const vis = this.visible();
   // four quadrants: frozen corner, frozen rows, frozen cols, body
   const quads = [];
   const bodyX = HW + this.FW, bodyY = HH + this.FH;
   if (this.fr && this.fc) quads.push([0, this.fr - 1, 0, this.fc - 1, HW, HH, this.FW, this.FH]);
   if (this.fr) quads.push([0, this.fr - 1, vis.c0, vis.c1, bodyX, HH, this.W - bodyX, this.FH]);
   if (this.fc) quads.push([vis.r0, vis.r1, 0, this.fc - 1, HW, bodyY, this.FW, this.H - bodyY]);
   quads.push([vis.r0, vis.r1, vis.c0, vis.c1, bodyX, bodyY, this.W - bodyX, this.H - bodyY]);
   for (const q of quads) this.paintRegion(ctx, P, ...q);
   this.paintHeaders(ctx, P, vis);
   if (this.fr) { ctx.fillStyle = P.freeze; ctx.fillRect(0, bodyY - 2, this.W, 3); }
   if (this.fc) { ctx.fillStyle = P.freeze; ctx.fillRect(bodyX - 2, 0, 3, this.H); }
   this.placeInput();
   this.placeDvBtn();
   this.renderCharts();
  }
  visible() {
   const c0 = this.fc + 0 <= this.colAt(this.HW + this.FW + 1) ? this.colAt(this.HW + this.FW + 1) : this.fc;
   const r0 = this.rowAt(this.HH + this.FH + 1);
   return { r0: Math.max(this.fr, r0), r1: this.rowAt(this.H - 1), c0: Math.max(this.fc, c0), c1: this.colAt(this.W - 1) };
  }
  styleFont(s, z) {
   const px = ((s && s.size) || DEF_PT) * 96 / 72 * z;
   return (s && s.i ? 'italic ' : '') + (s && s.b ? '700 ' : '400 ') + px.toFixed(1) + 'px "' + ((s && s.font) || DEF_FONT) + '", "맑은 고딕", "Malgun Gothic", ' + this.colors().font;
  }
  cellView(r, c) {
   const a = A(r, c), cell = this.sh.cells[a], from = (!cell || cell.v == null || cell.v === '') && !this.showFormulas && this.book.spilled(this.active, a); // a value an array put here
   if (!cell && !from) return null;
   let text = '', val = null;
   if (from) { val = this.book.value(this.active, a); return { cell: cell || {}, s: cell && cell.s || {}, text: val == null ? '' : String(FM.formatValue(val, cell && cell.s && cell.s.fmt)), val }; }
   if (cell.v != null && cell.v !== '') {
    if (this.showFormulas && isFormula(cell.v)) {
     val = cell.v; text = cell.v;
    } else {
     try { val = this.book.value(this.active, a); text = FM.formatValue(val, cell.s && cell.s.fmt); }
     catch (_) { val = '#ERROR!'; text = '#ERROR!'; }
    }
   }
   return { cell, s: cell.s || {}, text: text == null ? '' : String(text), val };
  }
  paintRegion(ctx, P, r0, r1, c0, c1, cx, cy, cw, ch) {
   if (cw <= 0 || ch <= 0 || r1 < r0 || c1 < c0) return;
   const z = this.zoom;
   ctx.save();
   ctx.beginPath(); ctx.rect(cx, cy, cw, ch); ctx.clip();
   const views = [];
   // backgrounds + conditional formatting
   const cfMeta = this.computeCfMeta(r0, r1, c0, c1);
   for (let r = r0; r <= r1; r++) {
    const rh = this.rowY[r + 1] - this.rowY[r]; if (!rh) continue;
    const y = this.yOf(r);
    for (let c = c0; c <= c1; c++) {
     const cw2 = this.colX[c + 1] - this.colX[c]; if (!cw2) continue;
     let v = this.mergeMap.has(r * 16384 + c) ? null : this.cellView(r, c);
     if (!v && cfMeta && !this.mergeMap.has(r * 16384 + c)) { v = { cell: null, s: {}, text: '', val: null }; if (!this.evalCf(r, c, v, cfMeta)) v = null; } // an empty cell in a coloured row
     if (v) {
      const cf = this.evalCf(r, c, v, cfMeta);
      if (cf) {
       if (cf.bg) { v.cfBg = cf.bg; ctx.fillStyle = '#' + cf.bg; ctx.fillRect(this.xOf(c), y, cw2, rh); }
       else if (v.s.bg) { ctx.fillStyle = '#' + v.s.bg; ctx.fillRect(this.xOf(c), y, cw2, rh); }
       if (cf.barPct != null) {
        ctx.fillStyle = '#' + (cf.barColor || '0B57D0');
        ctx.globalAlpha = 0.25;
        ctx.fillRect(this.xOf(c) + 2, y + 3, Math.max(2, (cw2 - 4) * cf.barPct), Math.max(2, rh - 6));
        ctx.globalAlpha = 1;
       }
       if (cf.color) v.cfColor = cf.color;
       if (cf.b) v.cfBold = true;
       if (cf.icon) { const q = Math.min(rh - 4, 15 * z); if (q > 5 && cw2 > q * 2) root.WCondFmt.paintIcon(ctx, this.xOf(c) + 4 * z, y + (rh - q) / 2, q, cf.icon, P.dark); }
      } else if (v.s.bg) { ctx.fillStyle = '#' + v.s.bg; ctx.fillRect(this.xOf(c), y, cw2, rh); }
      views.push([r, c, v]);
     }
    }
   }
   // grid
   if (this.showGrid[this.active] !== false && !this.sh.noGrid) {
    ctx.strokeStyle = P.grid; ctx.lineWidth = 1; ctx.beginPath();
    for (let c = c0; c <= c1 + 1; c++) { const x = Math.round(this.xOf(c)) - .5; ctx.moveTo(x, cy); ctx.lineTo(x, cy + ch); }
    for (let r = r0; r <= r1 + 1; r++) { const y = Math.round(this.yOf(r)) - .5; ctx.moveTo(cx, y); ctx.lineTo(cx + cw, y); }
    ctx.stroke();
   }
   // merged blocks
   const merges = this.mergeList.filter(g => g.r1 >= r0 && g.r0 <= r1 && g.c1 >= c0 && g.c0 <= c1);
   for (const g of merges) {
    const rc = this.cellRect(g.r0, g.c0);
    const v = this.cellView(g.r0, g.c0);
    ctx.fillStyle = v && v.s.bg ? '#' + v.s.bg : P.bg;
    ctx.fillRect(rc.x, rc.y, rc.w - 1, rc.h - 1);
    if (v) { const cf = cfMeta && this.evalCf(g.r0, g.c0, v, cfMeta); if (cf) { if (cf.bg) { v.cfBg = cf.bg; ctx.fillStyle = '#' + cf.bg; ctx.fillRect(rc.x, rc.y, rc.w - 1, rc.h - 1); } if (cf.color) v.cfColor = cf.color; if (cf.b) v.cfBold = true; } views.push([g.r0, g.c0, v, rc]); }
   }
   // borders (thin + per-side double/dashed/dotted/medium/thick/color)
   for (const [r, c, v, rc0] of views) {
    const rc = rc0 || this.cellRect(r, c);
    if (v.s.borders) {
     const sides = v.s.borders;
     const drawSide = (side, x1, y1, x2, y2, horiz) => {
      if (!side || side.style === 'none') return;
      ctx.save();
      ctx.strokeStyle = '#' + (side.color || (P.dark ? 'bdc1c6' : '1f1f1f'));
      if (side.style === 'double') {
       ctx.lineWidth = 1;
       const off = 1.5;
       ctx.beginPath(); ctx.moveTo(x1 - (horiz ? 0 : off), y1 - (horiz ? off : 0)); ctx.lineTo(x2 - (horiz ? 0 : off), y2 - (horiz ? off : 0)); ctx.stroke();
       ctx.beginPath(); ctx.moveTo(x1 + (horiz ? 0 : off), y1 + (horiz ? off : 0)); ctx.lineTo(x2 + (horiz ? 0 : off), y2 + (horiz ? off : 0)); ctx.stroke();
      } else {
       ctx.lineWidth = side.style === 'thick' ? 3 : side.style === 'medium' ? 2 : 1;
       if (side.style === 'dashed') ctx.setLineDash([5, 3]);
       else if (side.style === 'dotted') ctx.setLineDash([1.5, 2]);
       ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
      ctx.restore();
     };
     const x0 = Math.round(rc.x) - .5, y0 = Math.round(rc.y) - .5, x1 = Math.round(rc.x + rc.w) - .5, y1 = Math.round(rc.y + rc.h) - .5;
     drawSide(sides.t, x0, y0, x1, y0, true);
     drawSide(sides.b, x0, y1, x1, y1, true);
     drawSide(sides.l, x0, y0, x0, y1, false);
     drawSide(sides.r, x1, y0, x1, y1, false);
    } else if (v.s.border) {
     ctx.strokeStyle = P.dark ? '#bdc1c6' : root.WPaper.INK.text; ctx.lineWidth = 1;
     ctx.strokeRect(Math.round(rc.x) - .5, Math.round(rc.y) - .5, Math.round(rc.w), Math.round(rc.h));
    }
    // Cell note indicator (orange triangle top-right)
    if (v.cell && v.cell.note) {
     ctx.fillStyle = '#e37400';
     ctx.beginPath(); ctx.moveTo(rc.x + rc.w - 7 * z, rc.y + 1); ctx.lineTo(rc.x + rc.w - 1, rc.y + 1); ctx.lineTo(rc.x + rc.w - 1, rc.y + 7 * z); ctx.fill();
    }
   }
   // text & sparklines
   ctx.textBaseline = 'alphabetic';
   const checks = (this.sh.dv || []).filter(d => d.type === 'check').map(d => parseRange(d.range)).filter(Boolean);
   for (const [r, c, v, rc0] of views) {
    const rc = rc0 || this.cellRect(r, c);
    if (v.cell && v.cell.spark) this.paintSpark(ctx, v.cell.spark, rc, P);
    else if (typeof v.val === 'boolean' && checks.some(g => r >= g.r0 && r <= g.r1 && c >= g.c0 && c <= g.c1)) this.paintCheck(ctx, P, v, rc);
    else if (v.text !== '') this.paintText(ctx, P, r, c, v, rc, c1);
   }
   // filter buttons
   const f = this.filters[this.active];
   if (f && f.r0 >= r0 && f.r0 <= r1) for (let c = Math.max(c0, f.c0); c <= Math.min(c1, f.c1); c++) {
    const x = this.xOf(c + 1) - 18 * z, y = this.yOf(f.r0) + (this.rowY[f.r0 + 1] - this.rowY[f.r0] - 14 * z) / 2;
    ctx.fillStyle = f.hiddenBy[c] && f.hiddenBy[c].size ? P.primary : P.dark ? root.WPaper.INK.sub : '#dadce0';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, 14 * z, 14 * z, 3) : ctx.rect(x, y, 14 * z, 14 * z); ctx.fill();
    ctx.fillStyle = f.hiddenBy[c] && f.hiddenBy[c].size ? '#fff' : P.text;
    ctx.beginPath(); ctx.moveTo(x + 3.5 * z, y + 5 * z); ctx.lineTo(x + 10.5 * z, y + 5 * z); ctx.lineTo(x + 7 * z, y + 9.5 * z); ctx.fill();
   }
   this.paintSelection(ctx, P);
   ctx.restore();
  }
  paintText(ctx, P, r, c, v, rc, cMax) {
   const s = v.s, z = this.zoom, pad = 3 * z;
   ctx.font = this.styleFont(v.cfBold ? Object.assign({}, s, { b: 1 }) : s, z);
   const fc = typeof v.val === 'number' && s.fmt && s.fmt.includes('[') ? FM.formatColor(v.val, s.fmt) : '';
   let color = v.cfColor ? '#' + v.cfColor : fc ? '#' + fc : s.color ? '#' + s.color : P.text;
   if (P.dark && s.color && !s.bg && lum(s.color) < .25) color = P.text;
   if (P.dark && !s.color && s.bg && lum(s.bg) > .6) color = root.WPaper.INK.text;
   if (typeof v.val === 'string' && FM.isErr(v.val)) color = P.err;
   ctx.fillStyle = color;
   const isNum = typeof v.val === 'number', isBool = typeof v.val === 'boolean';
   const align = s.align || (isNum ? 'right' : isBool || (typeof v.val === 'string' && FM.isErr(v.val)) ? 'center' : 'left');
   const size = ((s.size || DEF_PT) * 96 / 72) * z;
   const lineH = Math.round(size * 1.25);
   let clipW = rc.w;
   if (!s.wrap && align === 'left' && !this.mergeMap.has(r * 16384 + c)) {
    const tw = ctx.measureText(v.text).width + pad * 2;
    let cc = c + 1;
    while (tw > clipW && cc <= cMax + 1 && cc < this.nCols) { const n = this.sh.cells[A(r, cc)]; if ((n && n.v != null && n.v !== '') || this.mergeMap.has(r * 16384 + cc)) break; clipW += this.colX[cc + 1] - this.colX[cc]; cc++; }
   }
   let lines = [v.text];
   if (s.wrap) lines = wrapText(ctx, v.text, rc.w - pad * 2);
   else if (v.text.includes('\n')) lines = v.text.split('\n');
   if (isNum && !s.wrap && ctx.measureText(v.text).width > rc.w - pad * 2 && !s.align) lines = ['#'.repeat(Math.max(1, Math.floor((rc.w - pad * 2) / ctx.measureText('#').width)))];
   const total = lines.length * lineH;
   const va = s.valign || 'bottom';
   let y = va === 'top' ? rc.y + pad + size : va === 'middle' ? rc.y + (rc.h - total) / 2 + size * .95 : rc.y + rc.h - total - pad + size + (lineH - size) * .2;
   ctx.save();
   ctx.beginPath(); ctx.rect(rc.x + 1, rc.y + 1, clipW - 2, rc.h - 2); ctx.clip();
   for (const line of lines) {
    const w = ctx.measureText(line).width;
    const x = align === 'right' ? rc.x + rc.w - pad - w : align === 'center' ? rc.x + (rc.w - w) / 2 : rc.x + pad;
    ctx.fillText(line, x, y);
    if (s.u || s.s) { ctx.fillRect(x, s.u ? y + 2 * z : y - size * .32, w, Math.max(1, z)); if (s.u && s.s) ctx.fillRect(x, y - size * .32, w, Math.max(1, z)); }
    y += lineH;
   }
   ctx.restore();
   if (typeof v.val === 'string' && FM.isErr(v.val)) { ctx.fillStyle = P.err; ctx.beginPath(); ctx.moveTo(rc.x + rc.w - 7 * z, rc.y + 1); ctx.lineTo(rc.x + rc.w - 1, rc.y + 1); ctx.lineTo(rc.x + rc.w - 1, rc.y + 7 * z); ctx.fill(); }
  }
  paintSelection(ctx, P) {
   const s = this.sel;
   if (this.copyMark && this.copyMark.sheet === this.active) {
    const g = this.copyMark;
    const x = this.xOf(g.c0), y = this.yOf(g.r0), w = this.xOf(g.c1 + 1) - x, hh = this.yOf(g.r1 + 1) - y;
    ctx.save(); ctx.setLineDash([5, 3]); ctx.strokeStyle = P.primary; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, hh); ctx.restore();
   }
   if (this.traceMarks && this.traceMarks.length) {
    this.traceMarks.forEach((g, idx) => {
     const col = root.WPaper.MARKS[idx % root.WPaper.MARKS.length];
     const x = this.xOf(g.c0), y = this.yOf(g.r0), w = this.xOf(g.c1 + 1) - x, hh = this.yOf(g.r1 + 1) - y;
     ctx.save(); ctx.setLineDash([6, 3]); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.fillStyle = col + '14'; ctx.fillRect(x, y, w, hh); ctx.strokeRect(x, y, w, hh); ctx.restore();
    });
   }
   if (this.refMarks && this.refMarks.length) {
    this.refMarks.forEach((g, idx) => {
     const col = root.WPaper.MARKS[idx % root.WPaper.MARKS.length];
     const x = this.xOf(g.c0), y = this.yOf(g.r0), w = this.xOf(g.c1 + 1) - x, hh = this.yOf(g.r1 + 1) - y;
     ctx.save(); ctx.setLineDash([4, 2]); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.fillStyle = col + '18'; ctx.fillRect(x, y, w, hh); ctx.strokeRect(x, y, w, hh); ctx.restore();
    });
   } else if (this.refMark) {
    const g = this.refMark;
    const x = this.xOf(g.c0), y = this.yOf(g.r0), w = this.xOf(g.c1 + 1) - x, hh = this.yOf(g.r1 + 1) - y;
    ctx.save(); ctx.setLineDash([4, 2]); ctx.strokeStyle = root.WPaper.INK.orange; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(232,113,10,.08)'; ctx.fillRect(x, y, w, hh); ctx.strokeRect(x, y, w, hh); ctx.restore();
   }
   const x = this.xOf(s.c0), y = this.yOf(s.r0), x2 = this.xOf(s.c1 + 1), y2 = this.yOf(s.r1 + 1);
   const multi = s.r0 !== s.r1 || s.c0 !== s.c1;
   const act = this.cellRect(s.r, s.c);
   if (multi) {
    ctx.fillStyle = P.selFill; ctx.fillRect(x, y, x2 - x, y2 - y);
    ctx.fillStyle = P.bg === root.WPaper.INK.white ? root.WPaper.INK.white : P.bg; ctx.globalAlpha = 0;
    ctx.globalAlpha = 1;
    ctx.strokeStyle = P.primary; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, x2 - x - 1, y2 - y - 1);
   }
   ctx.strokeStyle = P.primary; ctx.lineWidth = 2; ctx.strokeRect(act.x + 1, act.y + 1, act.w - 2, act.h - 2);
   const arr = !this.editing && this.arrayAt(s.r, s.c); if (arr) { const ax = this.xOf(arr.c), ay = this.yOf(arr.r); ctx.save(); if (arr.stop) ctx.setLineDash([5, 3]); ctx.strokeStyle = arr.stop ? P.err : P.primary; ctx.lineWidth = 1.25; ctx.strokeRect(ax + .5, ay + .5, this.xOf(Math.min(this.nCols, arr.c + arr.w)) - ax - 1, this.yOf(Math.min(this.nRows, arr.r + arr.h)) - ay - 1); ctx.restore(); }
   if (this.fillPreview) {
    const g = this.fillPreview;
    const fx = this.xOf(g.c0), fy = this.yOf(g.r0);
    ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = P.primary; ctx.lineWidth = 1.5; ctx.strokeRect(fx + .5, fy + .5, this.xOf(g.c1 + 1) - fx - 1, this.yOf(g.r1 + 1) - fy - 1); ctx.restore();
   }
   if (!this.editing) { ctx.fillStyle = P.primary; ctx.fillRect(x2 - 4, y2 - 4, 7, 7); ctx.strokeStyle = P.bg; ctx.lineWidth = 1; ctx.strokeRect(x2 - 4.5, y2 - 4.5, 8, 8); }
  }
  paintHeaders(ctx, P, vis) {
   const HW = this.HW, HH = this.HH, GW = this.GW, GH = this.GH, s = this.sel, z = this.zoom;
   const allCols = s.r0 === 0 && s.r1 >= this.nRows - 1, allRows = s.c0 === 0 && s.c1 >= this.nCols - 1;
   ctx.font = '500 ' + Math.round(11 * Math.max(z, .8)) + 'px ' + P.font;
   ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
   // column header
   ctx.save(); ctx.beginPath(); ctx.rect(HW, 0, this.W - HW, HH); ctx.clip();
   ctx.fillStyle = P.head; ctx.fillRect(HW, 0, this.W - HW, HH);
   const colsToDraw = [];
   for (let c = 0; c < this.fc; c++) colsToDraw.push(c);
   for (let c = vis.c0; c <= vis.c1; c++) colsToDraw.push(c);
   for (const c of colsToDraw) {
    const w = this.colX[c + 1] - this.colX[c]; if (!w) continue;
    const x = this.xOf(c);
    if (c < this.fc || x + w > HW + this.FW) {
     const on = c >= s.c0 && c <= s.c1;
     if (on) { ctx.fillStyle = allCols ? P.primary : P.headSel; ctx.fillRect(x, 0, w, HH); }
     ctx.fillStyle = on ? (allCols ? '#fff' : P.headSelText) : P.headText;
     ctx.fillText(FM.colName(c), x + w / 2, GH + (HH - GH) / 2 + 1);
     ctx.fillStyle = P.grid; ctx.fillRect(Math.round(x + w) - 1, 0, 1, HH);
    }
   }
   ctx.restore();
   // row header
   ctx.save(); ctx.beginPath(); ctx.rect(0, HH, HW, this.H - HH); ctx.clip();
   ctx.fillStyle = P.head; ctx.fillRect(0, HH, HW, this.H - HH);
   const rows = [];
   for (let r = 0; r < this.fr; r++) rows.push(r);
   for (let r = vis.r0; r <= vis.r1; r++) rows.push(r);
   for (const r of rows) {
    const hh = this.rowY[r + 1] - this.rowY[r]; if (!hh) continue;
    const y = this.yOf(r);
    if (r < this.fr || y + hh > HH + this.FH) {
     const on = r >= s.r0 && r <= s.r1;
     if (on) { ctx.fillStyle = allRows ? P.primary : P.headSel; ctx.fillRect(0, y, HW, hh); }
     ctx.fillStyle = on ? (allRows ? '#fff' : P.headSelText) : P.headText;
     if (hh > 9) ctx.fillText(String(r + 1), GW + (HW - GW) / 2, y + hh / 2 + 1);
     ctx.fillStyle = P.grid; ctx.fillRect(0, Math.round(y + hh) - 1, HW, 1);
    }
   }
   ctx.restore();
   ctx.fillStyle = P.head; ctx.fillRect(0, 0, HW, HH);
   ctx.fillStyle = P.grid; ctx.fillRect(HW - 1, 0, 1, this.H); ctx.fillRect(0, HH - 1, this.W, 1);
   this.paintOutline(ctx, P); ctx.textAlign = 'start';
  }

  // ---------- selection ----------
  select(r, c, extend, keepScroll) {
   r = Math.max(0, Math.min(r, this.nRows - 1)); c = Math.max(0, Math.min(c, this.nCols - 1));
   const s = this.sel;
   if (extend) { s.r1x = r; s.c1x = c; this.setRange(s.ar, s.ac, r, c); }
   else {
    const g = this.mergeMap.get(r * 16384 + c);
    if (g) { r = g.r0; c = g.c0; }
    Object.assign(s, { r, c, ar: r, ac: c });
    this.setRange(r, c, r, c);
   }
   if (r + 40 > this.nRows || c + 5 > this.nCols) { this.nRows = Math.max(this.nRows, r + 200); this.nCols = Math.max(this.nCols, c + 10); this.layout(); }
   if (!keepScroll) this.scrollIntoView(extend ? r : s.r, extend ? c : s.c);
   this.syncBar(); this.syncToolbar(); this.syncStat();
   this.draw();
  }
  setRange(r0, c0, r1, c1) {
   const s = this.sel;
   let g = { r0: Math.min(r0, r1), c0: Math.min(c0, c1), r1: Math.max(r0, r1), c1: Math.max(c0, c1) };
   // grow to cover merges that are cut by the range
   for (let pass = 0; pass < 4; pass++) {
    let grew = false;
    for (const m of this.mergeList) if (m.r1 >= g.r0 && m.r0 <= g.r1 && m.c1 >= g.c0 && m.c0 <= g.c1) {
     if (m.r0 < g.r0) { g.r0 = m.r0; grew = true; } if (m.c0 < g.c0) { g.c0 = m.c0; grew = true; } if (m.r1 > g.r1) { g.r1 = m.r1; grew = true; } if (m.c1 > g.c1) { g.c1 = m.c1; grew = true; }
    }
    if (!grew) break;
   }
   Object.assign(s, g);
  }
  scrollIntoView(r, c) {
   const sc = this.scroller;
   if (r >= this.fr) {
    const top = this.rowY[r] - this.rowY[this.fr], bot = this.rowY[r + 1] - this.rowY[this.fr];
    const viewH = this.H - this.HH - this.FH - 16;
    if (top < sc.scrollTop) sc.scrollTop = top; else if (bot > sc.scrollTop + viewH) sc.scrollTop = bot - viewH;
   }
   if (c >= this.fc) {
    const left = this.colX[c] - this.colX[this.fc], right = this.colX[c + 1] - this.colX[this.fc];
    const viewW = this.W - this.HW - this.FW - 16;
    if (left < sc.scrollLeft) sc.scrollLeft = left; else if (right > sc.scrollLeft + viewW) sc.scrollLeft = right - viewW;
   }
  }
  move(dr, dc, extend, jump) {
   const s = this.sel;
   let r = extend ? (s.r1x != null ? s.r1x : s.r) : s.r, c = extend ? (s.c1x != null ? s.c1x : s.c) : s.c;
   if (!extend) { const g = this.mergeMap.get(r * 16384 + c); if (g) { if (dr > 0) r = g.r1; if (dc > 0) c = g.c1; } }
   if (jump) [r, c] = this.edge(r, c, dr, dc);
   else { r += dr; c += dc; while (dr && r > 0 && r < this.nRows - 1 && this.rowY[r + 1] === this.rowY[r]) r += dr; }
   if (!extend) { s.r1x = null; s.c1x = null; }
   this.select(r, c, extend);
  }
  edge(r, c, dr, dc) {
   const has = (rr, cc) => { const x = this.sh.cells[A(rr, cc)]; return x && x.v != null && x.v !== ''; };
   const maxR = Math.max(this.used.r, r), maxC = Math.max(this.used.c, c);
   const inb = (rr, cc) => rr >= 0 && cc >= 0 && rr <= (dr > 0 ? maxR : this.nRows - 1) && cc <= (dc > 0 ? maxC : this.nCols - 1);
   let rr = r + dr, cc = c + dc;
   if (!inb(rr, cc)) return [Math.max(0, Math.min(rr, this.nRows - 1)), Math.max(0, Math.min(cc, this.nCols - 1))];
   if (has(r, c) && has(rr, cc)) { while (inb(rr + dr, cc + dc) && has(rr + dr, cc + dc)) { rr += dr; cc += dc; } return [rr, cc]; }
   while (inb(rr, cc) && !has(rr, cc)) { rr += dr; cc += dc; }
   if (!inb(rr, cc)) return [dr > 0 ? maxR : dr < 0 ? 0 : r, dc > 0 ? maxC : dc < 0 ? 0 : c];
   return [rr, cc];
  }
  rangeCells(g, fn) {
   g = g || this.sel;
   const r1 = Math.min(g.r1, Math.max(g.r0, this.used.r + 1)), c1 = Math.min(g.c1, Math.max(g.c0, this.used.c + 1));
   for (let r = g.r0; r <= r1; r++) for (let c = g.c0; c <= c1; c++) fn(r, c, A(r, c));
  }

  // ---------- bar / toolbar ----------
  rawText(cell) {
   if (!cell || cell.v == null) return '';
   if (typeof cell.v === 'number' && cell.s && cell.s.fmt && /[ymdhs]/i.test(cell.s.fmt.replace(/"[^"]*"/g, '')) && !/[#0]/.test(cell.s.fmt)) return FM.formatValue(cell.v, cell.s.fmt.includes('h') ? 'yyyy-mm-dd h:mm:ss' : 'yyyy-mm-dd');
   if (typeof cell.v === 'number' && cell.s && /%/.test(cell.s.fmt || '')) return +(cell.v * 100).toPrecision(12) + '%';
   if (typeof cell.v === 'boolean') return cell.v ? 'TRUE' : 'FALSE';
   return String(cell.v);
  }
  // the array a cell belongs to: { a, r, c, h, w, stop } or null
  arrayAt(r, c) { const b = this.book, k = A(r, c), me = this.sh.cells[k]; if (!me || me.v == null || me.v === '') { if (!b.spilled(this.active, k)) return null; } else if (!isFormula(me.v)) return null; else b.value(this.active, k); const pre = this.active + '!'; for (const [q, s] of b.spans) { if (!q.startsWith(pre)) continue; const a = q.slice(pre.length), p = FM.parseAddr(a); if (s.stop ? p.r === r && p.c === c : r >= p.r && r < p.r + s.h && c >= p.c && c < p.c + s.w) return Object.assign({ a, r: p.r, c: p.c }, s); } return null; }
  syncBar() {
   const s = this.sel;
   if (document.activeElement !== this.nameBox) this.nameBox.value = s.r0 === s.r1 && s.c0 === s.c1 || (this.mergeMap.get(s.r * 16384 + s.c) && rangeStr(this.mergeMap.get(s.r * 16384 + s.c)) === rangeStr(s)) ? A(s.r, s.c) : rangeStr(s);
   const sp = this.arrayAt(s.r, s.c), src = sp && (sp.r !== s.r || sp.c !== s.c) && !sp.stop ? this.rawText(this.sh.cells[sp.a]) : ''; this.fx.placeholder = src; this.fx.title = src ? WT('{0} 셀의 배열 수식이 채운 값입니다.', sp.a) : sp && sp.stop && sp.r === s.r && sp.c === s.c ? WT('{0} 셀에 값이 있어 배열을 펼치지 못했습니다.', sp.stop) : '';
   if (!this.editing) this.fx.value = this.rawText(this.sh.cells[A(s.r, s.c)]);
  }
  curStyle() { const c = this.sh.cells[A(this.sel.r, this.sel.c)]; return (c && c.s) || {}; }
  syncToolbar() {
   const s = this.curStyle(), x = this.tbEls;
   x.bold.setAttribute('aria-pressed', String(!!s.b)); x.italic.setAttribute('aria-pressed', String(!!s.i)); x.strike.setAttribute('aria-pressed', String(!!s.s));
   x.wrap.setAttribute('aria-pressed', String(!!s.wrap));
   x.font.set(s.font || DEF_FONT); x.size.set(String(s.size || DEF_PT));
   x.color.style.setProperty('--swatch', s.color ? '#' + s.color : 'var(--on-surface)');
   x.fill.style.setProperty('--swatch', s.bg ? '#' + s.bg : 'transparent');
   x.align.innerHTML = icon(s.align === 'center' ? 'align_center' : s.align === 'right' ? 'align_right' : 'align_left');
   x.merge.setAttribute('aria-pressed', String(this.mergeMap.has(this.sel.r * 16384 + this.sel.c)));
   x.filter.setAttribute('aria-pressed', String(!!this.filters[this.active]));
   x.undo.disabled = !this.history.length; x.redo.disabled = !this.future.length;
  }
  syncStat() {
   root.WColStats.follow(this); root.WSlicer.follow(this);
   const vals = [];
   let count = 0;
   const g = this.sel;
   if ((g.r1 - g.r0 + 1) * (g.c1 - g.c0 + 1) > 1) this.rangeCells(g, (r, c, a) => { const cell = this.sh.cells[a]; if ((!cell || cell.v == null || cell.v === '') && !this.book.spilled(this.active, a) || this.rowY[r + 1] === this.rowY[r]) return; count++; const v = this.book.value(this.active, a); if (typeof v === 'number') vals.push(v); });
   if (count < 2) { this.stat.hidden = true; return; }

   this.stat.hidden = false;
   const sum = vals.reduce((p, v) => p + v, 0);
   const res = { sum, avg: vals.length ? sum / vals.length : 0, min: vals.length ? Math.min(...vals) : 0, max: vals.length ? Math.max(...vals) : 0, count, countNum: vals.length };
   const fmt = n => typeof n === 'number' ? (Number.isInteger(n) ? n.toLocaleString() : (+n.toPrecision(10)).toLocaleString(undefined, { maximumFractionDigits: 6 })) : n;
   const label = (STAT_KINDS.find(k => k[0] === this.statKind) || STAT_KINDS[0])[1];
   this.stat.innerHTML = '<span></span>' + icon('chevron_down', 16);
   const boxes = this.selChecked() ? range(g.r0, Math.min(g.r1, this.used.r)).flatMap(r => range(g.c0, Math.min(g.c1, this.used.c)).map(c => this.isCheck(r, c) ? this.book.value(this.active, A(r, c)) : null)).filter(v => typeof v === 'boolean') : [];
   this.stat.firstChild.textContent = boxes.length ? WT('체크: {0} / {1}', boxes.filter(Boolean).length, boxes.length) : label + ': ' + fmt(res[this.statKind]);
   this.stat.onclick = () => menu(this.stat, STAT_KINDS.map(([k, l]) => ({ label: l + ': ' + fmt(res[k]), check: k === this.statKind, value: k })), { side: 'top', alignRight: true }).then(k => { if (k) { this.statKind = k; root.WStore.setSetting('sheetStat', k); this.syncStat(); } });
  }

  // ---------- events ----------
  bind() {
   this.scroller.addEventListener('scroll', () => { this.draw(); this.hideAc(); }, { passive: true });
   this.canvas.addEventListener('pointerdown', e => this.pointerDown(e));
   this.canvas.addEventListener('pointermove', e => this.hover(e));
   this.canvas.addEventListener('dblclick', e => this.dblclick(e));
   this.canvas.addEventListener('contextmenu', e => this.context(e));
   this.scroller.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); this.setZoom(Math.max(.5, Math.min(2, this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)))); } }, { passive: false });
   const inp = this.input;
   inp.addEventListener('keydown', e => this.keydown(e));
   inp.addEventListener('compositionstart', () => { if (!this.editing) this.beginEdit('', 'type', true); });
   inp.addEventListener('input', () => { if (!this.editing) this.beginEdit(inp.value, 'type', true); else { this.fx.value = inp.value; this.fitInput(); this.updateAc(); this.markRef(); } });
   for (const x of [inp, this.fx]) { x.addEventListener('click', () => this.updateHint()); x.addEventListener('keyup', e => { if (/^(Arrow|Home|End)/.test(e.key)) this.updateHint(); }); }
   inp.addEventListener('copy', e => this.copy(e, false));
   inp.addEventListener('cut', e => this.copy(e, true));
   inp.addEventListener('paste', e => this.paste(e));
   inp.addEventListener('blur', () => setTimeout(() => { if (this.editing && document.activeElement !== this.input && document.activeElement !== this.fx && !this.pointing) this.commit(); }, 0));
   // formula bar
   this.fx.addEventListener('focus', () => { if (!this.editing) this.beginEdit(this.fx.value, 'bar', false); });
   this.fx.addEventListener('input', () => { if (!this.editing) this.beginEdit(this.fx.value, 'bar', false); this.input.value = this.fx.value; this.fitInput(); this.updateAc(); this.markRef(); });
   this.fx.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.altKey) { e.preventDefault(); this.commit(); this.move(1, 0); this.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); this.cancel(); this.focus(); }
    else if (e.key === 'Tab') { e.preventDefault(); this.commit(); this.move(0, e.shiftKey ? -1 : 1); this.focus(); }
   });
   this.nameBox.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); const g = parseRange(this.nameBox.value.trim().toUpperCase()); if (g) { this.select(g.r0, g.c0); if (g.r1 !== g.r0 || g.c1 !== g.c0) this.select(g.r1, g.c1, true); } else snackbar(WT('셀 주소를 A1이나 B2:D5처럼 입력하세요.')); this.focus(); }
    if (e.key === 'Escape') { this.syncBar(); this.focus(); }
   });
   this.nameBox.addEventListener('focus', () => this.nameBox.select());
  }
  hit(e) {
   const r = this.canvas.getBoundingClientRect();
   const x = e.clientX - r.left, y = e.clientY - r.top;
   if (x < this.GW || y < this.GH || x < this.HW && y < this.HH && this.outlineAt(x, y)) return { kind: 'outline', b: this.outlineAt(x, y), x, y };
   const row = this.rowAt(y), col = this.colAt(x);
   const s = this.sel;
   const hx = this.xOf(s.c1 + 1), hy = this.yOf(s.r1 + 1);
   if (!this.editing && Math.abs(x - hx) <= 6 && Math.abs(y - hy) <= 6 && x > this.HW && y > this.HH) return { kind: 'fill', x, y };
   if (y < this.HH && x > this.HW) {
    const c = col, right = this.xOf(c + 1), left = this.xOf(c);
    if (Math.abs(x - right) <= 4) return { kind: 'colsize', c, x };
    if (Math.abs(x - left) <= 4 && c > 0) return { kind: 'colsize', c: c - 1, x };
    return { kind: 'col', c, x, y };
   }
   if (x < this.HW && y > this.HH) {
    const rr = row, bot = this.yOf(rr + 1), top = this.yOf(rr);
    if (Math.abs(y - bot) <= 3) return { kind: 'rowsize', r: rr, y };
    if (Math.abs(y - top) <= 3 && rr > 0) return { kind: 'rowsize', r: rr - 1, y };
    return { kind: 'row', r: rr, x, y };
   }
   if (x < this.HW && y < this.HH) return { kind: 'corner' };
   const f = this.filters[this.active];
   if (f && row === f.r0 && col >= f.c0 && col <= f.c1 && x > this.xOf(col + 1) - 20 * this.zoom) return { kind: 'filter', c: col, x, y };
   return { kind: 'cell', r: row, c: col, x, y };
  }
  hover(e) {
   if (e.buttons) return;
   const t = this.hit(e);
   this.canvas.style.cursor = t.kind === 'fill' ? 'crosshair' : t.kind === 'colsize' ? 'col-resize' : t.kind === 'rowsize' ? 'row-resize' : t.kind === 'filter' ? 'pointer' : 'cell';
   if (t.kind === 'cell' && t.r >= 0 && t.c >= 0) {
    const cell = this.sh.cells[A(t.r, t.c)];
    const note = cell && cell.note ? cell.note : '';
    if (this.canvas.title !== note) this.canvas.title = note;
   } else if (this.canvas.title) this.canvas.title = '';
  }
  pointerDown(e) {
   if (e.button === 2) { const t = this.hit(e); if (t.kind === 'cell' && !(t.r >= this.sel.r0 && t.r <= this.sel.r1 && t.c >= this.sel.c0 && t.c <= this.sel.c1)) this.select(t.r, t.c, false, true); return; }
   if (e.button !== 0) return;
   const t = this.hit(e);
   // formula point mode
   if (this.editing && t.kind === 'cell' && this.canPoint()) { e.preventDefault(); this.pointRef(t, e); return; }
   if (this.editing) this.commit();
   e.preventDefault();
   this.focus();
   const cap = (move, up) => {
    this.canvas.setPointerCapture(e.pointerId);
    let raf = 0, last = e;
    const autoscroll = () => { const r = this.canvas.getBoundingClientRect(); const dx = last.clientX > r.right - 20 ? 20 : last.clientX < r.left + this.HW ? -20 : 0, dy = last.clientY > r.bottom - 20 ? 20 : last.clientY < r.top + this.HH ? -20 : 0; if (dx || dy) { this.scroller.scrollLeft += dx; this.scroller.scrollTop += dy; move(last); } raf = requestAnimationFrame(autoscroll); };
    raf = requestAnimationFrame(autoscroll);
    const mv = ev => { last = ev; move(ev); };
    const end = ev => { cancelAnimationFrame(raf); this.canvas.removeEventListener('pointermove', mv); this.canvas.removeEventListener('pointerup', end); this.canvas.removeEventListener('pointercancel', end); up && up(ev); };
    this.canvas.addEventListener('pointermove', mv); this.canvas.addEventListener('pointerup', end); this.canvas.addEventListener('pointercancel', end);
   };
   if (t.kind === 'cell') {
    this.select(t.r, t.c, e.shiftKey, true);
    if (!e.shiftKey && this.isCheck(t.r, t.c)) {
     const b = this.checkBox(this.cellRect(t.r, t.c), (this.sh.cells[A(t.r, t.c)] || {}).s), cr = this.canvas.getBoundingClientRect(), px = e.clientX - cr.left, py = e.clientY - cr.top, m = 4;
     if (px >= b.x - m && px <= b.x + b.w + m && py >= b.y - m && py <= b.y + b.w + m) { this.toggleChecks(); return; }
    }
    cap(ev => { const q = this.hit(ev); if (q.r >= 0 && q.c >= 0) this.select(Math.max(0, q.r), Math.max(0, q.c), true, true); });
   } else if (t.kind === 'col' || t.kind === 'row') {
    const isCol = t.kind === 'col';
    const start = isCol ? (e.shiftKey ? this.sel.ac : t.c) : (e.shiftKey ? this.sel.ar : t.r);
    const apply = end => { if (isCol) { Object.assign(this.sel, { r: 0, c: start, ar: 0, ac: start }); this.setRange(0, start, this.nRows - 1, end); } else { Object.assign(this.sel, { r: start, c: 0, ar: start, ac: 0 }); this.setRange(start, 0, end, this.nCols - 1); } this.syncBar(); this.syncToolbar(); this.syncStat(); this.draw(); };
    apply(isCol ? t.c : t.r);
    cap(ev => { const q = this.hit(ev); const v = isCol ? this.colAt(q.x) : this.rowAt(q.y); if (v >= 0) apply(v); });
   } else if (t.kind === 'corner') { this.selectAll(); } else if (t.kind === 'outline') { if (t.b) this.outlineDo(t.b); }
   else if (t.kind === 'colsize' || t.kind === 'rowsize') {
    const isCol = t.kind === 'colsize', idx = isCol ? t.c : t.r;
    const startPos = isCol ? e.clientX : e.clientY;
    const startSize = isCol ? (this.colX[idx + 1] - this.colX[idx]) / this.zoom : (this.rowY[idx + 1] - this.rowY[idx]) / this.zoom;
    let size = startSize;
    const targets = isCol && this.sel.r0 === 0 && this.sel.r1 >= this.nRows - 1 && idx >= this.sel.c0 && idx <= this.sel.c1 ? range(this.sel.c0, this.sel.c1) : !isCol && this.sel.c0 === 0 && this.sel.c1 >= this.nCols - 1 && idx >= this.sel.r0 && idx <= this.sel.r1 ? range(this.sel.r0, this.sel.r1) : [idx];
    this.record('sheet');
    cap(ev => { size = Math.max(isCol ? 12 : 8, Math.round(startSize + ((isCol ? ev.clientX : ev.clientY) - startPos) / this.zoom)); for (const i of targets) this.setSize(isCol, i, size); this.layout(); this.draw(); }, () => { if (size === startSize) this.history.pop(); else this.after(true); });
   } else if (t.kind === 'fill') {
    const s = clone(this.sel);
    cap(ev => {
     const q = this.hit(ev); if (q.r < 0 || q.c < 0) return;
     const dr = q.r > s.r1 ? q.r - s.r1 : q.r < s.r0 ? q.r - s.r0 : 0, dc = q.c > s.c1 ? q.c - s.c1 : q.c < s.c0 ? q.c - s.c0 : 0;
     if (Math.abs(dr) >= Math.abs(dc)) this.fillPreview = dr ? { r0: Math.min(s.r0, q.r), r1: Math.max(s.r1, q.r), c0: s.c0, c1: s.c1 } : null;
     else this.fillPreview = { r0: s.r0, r1: s.r1, c0: Math.min(s.c0, q.c), c1: Math.max(s.c1, q.c) };
     this.draw();
    }, () => { const p = this.fillPreview; this.fillPreview = null; if (p) this.fill(s, p); else this.draw(); });
   } else if (t.kind === 'filter') this.filterMenu(t.c, e);
  }
  dblclick(e) {
   const t = this.hit(e);
   if (t.kind === 'colsize') this.autofit(true, t.c);
   else if (t.kind === 'rowsize') this.autofit(false, t.r);
   else if (t.kind === 'fill') this.fillDown();
   else if (t.kind === 'cell') this.beginEdit(this.rawText(this.sh.cells[A(this.sel.r, this.sel.c)]), 'edit', false);
  }
  selectAll() { Object.assign(this.sel, { r: 0, c: 0, ar: 0, ac: 0 }); this.setRange(0, 0, this.nRows - 1, this.nCols - 1); this.syncBar(); this.syncToolbar(); this.syncStat(); this.draw(); }

  keydown(e) {
   const mod = e.ctrlKey || e.metaKey, k = e.key;
   if (this.editing) {
    if (!this.ac.hidden && (k === 'ArrowDown' || k === 'ArrowUp')) { e.preventDefault(); this.acMove(k === 'ArrowDown' ? 1 : -1); return; }
    if (!this.ac.hidden && (k === 'Tab' || (k === 'Enter' && this.acIndex >= 0))) { e.preventDefault(); this.acAccept(); return; }
    if (k === 'Enter' && e.altKey) { e.preventDefault(); this.insertAtCaret('\n'); return; }
    if (k === 'Enter') { e.preventDefault(); this.commit(); this.move(e.shiftKey ? -1 : 1, 0); return; }
    if (k === 'Tab') { e.preventDefault(); this.commit(); this.move(0, e.shiftKey ? -1 : 1); return; }
    if (k === 'Escape') { e.preventDefault(); if (!this.ac.hidden) { this.hideAc(); return; } this.cancel(); return; }
    if (this.editing.mode === 'type' && /^Arrow/.test(k) && !e.shiftKey && !this.canPoint()) { e.preventDefault(); this.commit(); this.move(k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0, k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0); return; }
    if (k === 'F4') { e.preventDefault(); this.toggleAbs(); return; }
    if (mod && (k === 'z' || k === 'y')) return;
    return;
   }
   if (e.isComposing) return;
   const lk = k.toLowerCase();
   if (e.altKey && e.shiftKey && !mod && /^Arrow(Left|Right)$/.test(k)) { e.preventDefault(); this.groupLines(null, k === 'ArrowRight' ? 1 : -1); return; }
   if (/^Arrow/.test(k)) { e.preventDefault(); this.move(k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0, k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0, e.shiftKey, mod); return; }
   if (k === 'Enter') { e.preventDefault(); if (e.shiftKey) this.move(-1, 0); else this.move(1, 0); return; }
   if (k === 'Tab') { e.preventDefault(); this.move(0, e.shiftKey ? -1 : 1); return; }
   if (k === 'Home') { e.preventDefault(); mod ? this.select(0, 0, e.shiftKey) : this.select(this.sel.r, 0, e.shiftKey); return; }
   if (k === 'End') { e.preventDefault(); mod ? this.select(this.used.r, this.used.c, e.shiftKey) : this.select(this.sel.r, this.used.c, e.shiftKey); return; }
   if (k === 'PageDown' || k === 'PageUp') { e.preventDefault(); const n = Math.max(1, Math.floor((this.H - this.HH) / (DEF_H * this.zoom)) - 1); this.move(k === 'PageDown' ? n : -n, 0, e.shiftKey); return; }
   if (k === 'F2') { e.preventDefault(); this.beginEdit(this.rawText(this.sh.cells[A(this.sel.r, this.sel.c)]), 'edit', false); return; }
   if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); this.clearValues(); return; }
   if (k === ' ' && !mod && !e.shiftKey && this.isCheck(this.sel.r, this.sel.c)) { e.preventDefault(); this.toggleChecks(); return; }
   if (k === 'Escape') { if (this.copyMark || this.traceMarks) { this.copyMark = null; this.traceMarks = null; this.draw(); } return; }
   if (mod) {
    if (k === '`') { e.preventDefault(); this.toggleShowFormulas(); return; }
    if (lk === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); }
    else if (lk === 'y' || (lk === 'z' && e.shiftKey)) { e.preventDefault(); this.redo(); }
    else if (lk === 'b') { e.preventDefault(); this.toggleStyle('b'); }
    else if (lk === 'i') { e.preventDefault(); this.toggleStyle('i'); }
    else if (lk === 'u') { e.preventDefault(); this.toggleStyle('u'); }
    else if (lk === 'a') { e.preventDefault(); this.selectAll(); }
    else if (lk === 'f') { e.preventDefault(); this.openFind(false); }
    else if (lk === 'h') { e.preventDefault(); this.openFind(true); }
    else if (lk === 'e') { e.preventDefault(); this.flashFill(); }
    else if (lk === 'd') { e.preventDefault(); this.fillDir('down'); }
    else if (lk === 'r') { e.preventDefault(); this.fillDir('right'); }
    else if (lk === ';') { e.preventDefault(); this.setValue(this.sel.r, this.sel.c, this.todaySerial(), 'yyyy-mm-dd'); }
    else if (e.shiftKey && (lk === '%' || lk === '5')) { e.preventDefault(); this.setFormat('0%'); }
    else if (e.shiftKey && (lk === '$' || lk === '4')) { e.preventDefault(); this.setFormat('"₩"#,##0'); }
    else if (k === '\\') { e.preventDefault(); this.applyStyle(null); }
    else if (k === ' ' ) { e.preventDefault(); Object.assign(this.sel, { r: 0, ar: 0 }); this.setRange(0, this.sel.c0, this.nRows - 1, this.sel.c1); this.draw(); this.syncStat(); }
    return;
   }
   if (e.shiftKey && k === ' ') { e.preventDefault(); Object.assign(this.sel, { c: 0, ac: 0 }); this.setRange(this.sel.r0, 0, this.sel.r1, this.nCols - 1); this.draw(); this.syncStat(); return; }
   if (e.altKey && e.shiftKey && k === '5') { e.preventDefault(); this.toggleStyle('s'); }
  }

  // ---------- editing ----------
  beginEdit(text, mode, fromInput) {
   if (this.readOnlyCell()) return;
   const s = this.sel;
   this.editing = { r: s.r, c: s.c, mode, orig: this.rawText(this.sh.cells[A(s.r, s.c)]) };
   this.input.classList.add('on');
   if (!fromInput) { this.input.value = text; this.input.setSelectionRange(text.length, text.length); }
   this.fx.value = this.input.value;
   this.placeInput(); this.fitInput();
   if (mode !== 'bar') this.input.focus({ preventScroll: true });
   this.copyMark = null;
   this.draw();
   this.updateAc(); this.markRef();
  }
  readOnlyCell() {
   if (this.sh.protected) { snackbar(WT('보호된 시트입니다. 시트 탭에서 보호를 해제하세요.')); return true; }
   return false;
  }
  placeInput() {
   const inp = this.input;
   if (!this.editing) { const rc = this.cellRect(this.sel.r, this.sel.c); inp.style.left = Math.max(this.HW, rc.x) + 'px'; inp.style.top = Math.max(this.HH, rc.y) + 'px'; inp.style.width = '2px'; inp.style.height = '2px'; return; }
   const rc = this.cellRect(this.editing.r, this.editing.c);
   const st = this.sh.cells[A(this.editing.r, this.editing.c)];
   const s = (st && st.s) || {};
   inp.style.font = this.styleFont(s, this.zoom);
   inp.style.color = s.color && !this.colors().dark ? '#' + s.color : '';
   inp.style.background = s.bg ? '#' + s.bg : '';
   inp.style.left = rc.x + 'px'; inp.style.top = rc.y + 'px';
   inp.style.minWidth = rc.w + 'px'; inp.style.minHeight = rc.h + 'px';
   inp.style.textAlign = s.align || 'left';
  }
  fitInput() {
   const inp = this.input;
   if (!this.editing) return;
   inp.style.width = 'auto'; inp.style.height = 'auto';
   const rc = this.cellRect(this.editing.r, this.editing.c);
   const ctx = this.canvas.getContext('2d'); ctx.font = inp.style.font;
   const lines = inp.value.split('\n');
   const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 14;
   inp.style.width = Math.min(this.W - rc.x - 8, Math.max(rc.w, w)) + 'px';
   inp.style.height = Math.max(rc.h, inp.scrollHeight) + 'px';
  }
  insertAtCaret(t) { const inp = this.input; const a = inp.selectionStart, b = inp.selectionEnd; inp.setRangeText(t, a, b, 'end'); this.fx.value = inp.value; this.fitInput(); }
  commit() {
   const ed = this.editing; if (!ed) return;
   const text = (document.activeElement === this.fx ? this.fx.value : this.input.value);
   this.endEdit();
   if (text === ed.orig) return;
   if (!this.checkDv(ed.r, ed.c, text)) return;
   this.record('sheet');
   this.writeInput(ed.r, ed.c, text);
   this.after();
  }
  cancel() { this.endEdit(); this.syncBar(); }
  endEdit() {
   this.editing = null; this.refMark = null; this.refMarks = null; this.pointing = false;
   this.input.classList.remove('on'); this.input.value = '';
   this.input.style.minWidth = ''; this.input.style.minHeight = '';
   this.hideAc();
   this.placeInput(); this.draw();
  }
  writeInput(r, c, text) {
   const a = A(r, c), cell = this.sh.cells[a] || {};
   const st = cell.s || {};
   if (text === '') { if (st && Object.keys(st).length) this.sh.cells[a] = { s: st }; else delete this.sh.cells[a]; return; }
   const p = parseInput(text, st.fmt);
   const ns = Object.assign({}, st);
   if (p.fmt && (!st.fmt || st.fmt === 'General')) ns.fmt = p.fmt;
   this.sh.cells[a] = Object.keys(ns).length ? { v: p.v, s: ns } : { v: p.v };
  }
  setValue(r, c, v, fmt) { this.record('sheet'); const a = A(r, c); const cell = this.sh.cells[a] || {}; this.sh.cells[a] = { v, s: Object.assign({}, cell.s, fmt ? { fmt } : {}) }; this.after(); }
  todaySerial() { const d = new Date(); return FM.parseDate(d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()); }

  // formula helpers
  editText() { return document.activeElement === this.fx ? this.fx : this.input; }
  canPoint() {
   if (!this.editing) return false;
   const el = this.editText(), v = el.value;
   if (v[0] !== '=') return false;
   const before = v.slice(0, el.selectionStart).replace(/\$?[A-Za-z]{1,3}\$?\d+(:\$?[A-Za-z]{1,3}\$?\d+)?$/, '');
   return this.pointing || /[=(,+\-*/&^<>:;]\s*$/.test(before);
  }
  pointRef(t, e) {
   const el = this.editText();
   let v = el.value, end = el.selectionStart;
   const tail = /\$?[A-Za-z]{1,3}\$?\d+(:\$?[A-Za-z]{1,3}\$?\d+)?$/.exec(v.slice(0, end));
   let start = tail && this.pointing ? end - tail[0].length : end;
   const r0 = t.r, c0 = t.c;
   const put = (r1, c1) => {
    const g = { r0: Math.min(r0, r1), c0: Math.min(c0, c1), r1: Math.max(r0, r1), c1: Math.max(c0, c1) };
    const ref = rangeStr(g);
    el.value = v.slice(0, start) + ref + v.slice(end);
    const caret = start + ref.length;
    el.setSelectionRange(caret, caret);
    if (el === this.input) this.fx.value = el.value; else this.input.value = el.value;
    this.refMark = g; this.fitInput(); this.draw();
    return ref;
   };
   let ref = put(r0, c0);
   this.pointing = true;
   const tmpEnd = start + ref.length;
   this.canvas.setPointerCapture(e.pointerId);
   const mv = ev => { const q = this.hit(ev); if (q.r >= 0 && q.c >= 0) { v = el.value.slice(0, start) + el.value.slice(start + ref.length); end = start; ref = put(q.r, q.c); } };
   const up = () => { this.canvas.removeEventListener('pointermove', mv); this.canvas.removeEventListener('pointerup', up); el.focus(); };
   this.canvas.addEventListener('pointermove', mv); this.canvas.addEventListener('pointerup', up);
   void tmpEnd;
  }
  markRef() {
   if (!this.editing) return;
   const el = this.editText();
   const val = el.value;
   this.pointing = false;
   if (val[0] === '=' && FM.extractRefs) {
    const curSheet = this.sh.name.toLowerCase();
    const refs = FM.extractRefs(val).filter(rf => !rf.sheet || rf.sheet.toLowerCase() === curSheet);
    this.refMarks = refs.length ? refs : null;
    this.refMark = null;
   } else {
    const before = val.slice(0, el.selectionStart);
    const m = /(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?)$/.exec(before);
    this.refMarks = null;
    this.refMark = val[0] === '=' && m ? parseRange(m[1].replace(/\$/g, '').toUpperCase()) : null;
   }
   this.draw();
  }
  toggleAbs() {
   const el = this.editText(), v = el.value, pos = el.selectionStart;
   const re = /(\$?)([A-Za-z]{1,3})(\$?)(\d+)/g;
   let m;
   while ((m = re.exec(v))) {
    if (pos >= m.index && pos <= m.index + m[0].length) {
     const st = (m[1] ? 2 : 0) + (m[3] ? 1 : 0);
     const next = [[1, 1], [0, 1], [1, 0], [0, 0]][st === 0 ? 0 : st === 3 ? 1 : st === 1 ? 2 : 3];
     const rep = (next[0] ? '$' : '') + m[2] + (next[1] ? '$' : '') + m[4];
     el.value = v.slice(0, m.index) + rep + v.slice(m.index + m[0].length);
     el.setSelectionRange(m.index + rep.length, m.index + rep.length);
     if (el === this.input) this.fx.value = el.value; else this.input.value = el.value;
     return;
    }
   }
  }
  // the arguments of the function the caret is in
  updateHint() {
   const el = this.editing && this.editText(), at = el && el.value[0] === '=' && this.ac.hidden ? root.WFnHelp.inside(el.value, el.selectionStart) : null, f = at && root.WFnHelp.get(at.name); if (!f) { this.hint.hidden = true; return; }
   const args = f.args ? f.args.split(', ') : [], more = args[args.length - 1] === '…', n = Math.min(at.arg, args.length - 1); this.hint.replaceChildren(f.name + '(', ...args.flatMap((a, i) => { const t = a.replace(/\?$/, ''), s = /\?$/.test(a) ? '[' + t + ']' : t; return [i ? ', ' : '', i === n || more && at.arg >= args.length - 1 && i === args.length - 1 ? h('b', { text: s }) : s]; }), ')', h('small', { text: f.text }));
   const rc = this.cellRect(this.editing.r, this.editing.c), w = this.hint.parentElement.getBoundingClientRect(), cr = this.canvas.getBoundingClientRect(); this.hint.hidden = false; this.hint.style.left = Math.max(4, Math.min(cr.left - w.left + rc.x, w.width - this.hint.offsetWidth - 8)) + 'px'; this.hint.style.top = (cr.top - w.top + rc.y + Math.max(rc.h, this.input.offsetHeight || 0) + 4) + 'px';
  }
  updateAc() { this.findAc(); this.updateHint(); }
  findAc() {
   if (!this.editing) return this.hideAc();
   const el = this.editText(), v = el.value;
   if (v[0] !== '=') return this.hideAc();
   const m = /([A-Za-z][A-Za-z0-9.]*)$/.exec(v.slice(0, el.selectionStart));
   if (!m || /\d$/.test(m[1]) && /^[A-Za-z]{1,3}\d+$/.test(m[1])) return this.hideAc();
   const q = m[1].toUpperCase();
   const list = FM.FUNCTIONS.filter(f => f.startsWith(q)).slice(0, 8);
   if (!list.length || (list.length === 1 && list[0] === q)) return this.hideAc();
   this.acList = list; this.acToken = m[1]; this.acIndex = 0;
   this.ac.innerHTML = '';
   list.forEach((f, i) => { const b = h('button.mi.sl.fn', { type: 'button', role: 'option', 'aria-selected': String(i === 0) }, h('span', null, h('b', { text: f.slice(0, q.length) }), f.slice(q.length)), h('small', { text: (root.WFnHelp.get(f) || {}).text || '' })); b.addEventListener('mousedown', ev => { ev.preventDefault(); this.acIndex = i; this.acAccept(); }); this.ac.append(b); });
   const rc = this.cellRect(this.editing.r, this.editing.c);
   const wrapR = this.scroller.getBoundingClientRect(), cr = this.canvas.getBoundingClientRect();
   this.ac.style.left = (cr.left - wrapR.left + rc.x) + 'px';
   this.ac.style.top = (cr.top - wrapR.top + rc.y + rc.h + 2) + 'px';
   this.ac.hidden = false;
  }
  acMove(d) { this.acIndex = (this.acIndex + d + this.acList.length) % this.acList.length; Array.from(this.ac.children).forEach((b, i) => b.setAttribute('aria-selected', String(i === this.acIndex))); }
  acAccept() {
   const f = this.acList[this.acIndex]; if (!f) return;
   const el = this.editText(), pos = el.selectionStart;
   el.setRangeText(f + '(', pos - this.acToken.length, pos, 'end');
   if (el === this.input) this.fx.value = el.value; else this.input.value = el.value;
   this.hideAc(); this.fitInput(); this.updateHint();
  }
  hideAc() { if (this.ac) { this.ac.hidden = true; this.hint.hidden = true; this.acList = []; this.acIndex = -1; } }
  startFunction(f) {
   const s = this.sel;
   const multi = s.r0 !== s.r1 || s.c0 !== s.c1;
   if (multi) {
    // like Google Sheets: put the result under a single column range, or right of a single row range
    const target = s.c0 === s.c1 ? [s.r1 + 1, s.c0] : s.r0 === s.r1 ? [s.r0, s.c1 + 1] : [s.r1 + 1, s.c0];
    const ref = rangeStr(s);
    this.select(target[0], target[1]);
    this.beginEdit('=' + f + '(' + ref + ')', 'edit', false);
   } else this.beginEdit('=' + f + '(', 'edit', false);
  }
  allFunctions() {
   const q = h('input', { placeholder: WT('이름이나 하는 일로 찾기 (예: 평균, 이자)'), 'aria-label': WT('함수 검색') });
   const list = h('div.fn-list'), help = root.WFnHelp;
   const render = () => { const t = q.value.trim().toLowerCase(); let g = ''; list.innerHTML = ''; Array.from(help.map.values()).filter(f => !t || (f.name + ' ' + f.text + ' ' + f.args + ' ' + f.group).toLowerCase().includes(t)).sort((a, b) => t ? b.name.toLowerCase().startsWith(t) - a.name.toLowerCase().startsWith(t) : 0).forEach(x => { const f = x.name; if (!t && x.group !== g) list.append(h('h4', { text: g = x.group })); const b = h('button', { type: 'button' }, h('span', null, h('b', { text: f }), '(' + x.args.replace(/([^,\s]+)\?/g, '[$1]') + ')'), h('small', { text: x.text })); b.onclick = () => { root.WUI.closeDialog && root.WUI.closeDialog(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); setTimeout(() => this.startFunction(f), 50); }; list.append(b); }); };
   q.addEventListener('input', render); render();
   dialog({ title: WT('함수 {0}개', FM.FUNCTIONS.length), body: h('div.stack', null, h('div.field.compact', null, q), list), onOpen: () => q.focus(), actions: [{ label: WT('닫기'), value: true }] });
  }

  // ---------- mutations ----------
  record(scope) {
   const snap = scope === 'book' ? { kind: 'book', sheets: clone(this.sheets), names: clone(this.names || {}), active: this.active } : { kind: 'sheet', idx: this.active, data: clone(this.sh) };
   snap.sel = clone(this.sel);
   this.history.push(snap);
   if (this.history.length > 60) this.history.shift();
   this.future = [];
  }
  current(like) { return like.kind === 'book' ? { kind: 'book', sheets: clone(this.sheets), names: clone(this.names || {}), active: this.active, sel: clone(this.sel) } : { kind: 'sheet', idx: like.idx, data: clone(this.sheets[like.idx]), sel: clone(this.sel) }; }
  apply(s) {
   if (s.kind === 'book') { if (s.names) this.names = this.book.names = s.names; this.sheets.length = 0; s.sheets.forEach(x => this.sheets.push(x)); this.active = Math.min(s.active, this.sheets.length - 1); }
   else { this.sheets[s.idx] = s.data; this.active = s.idx; }
   this.book.sheets = this.sheets;
   this.computeDims(); this.renderTabs();
   Object.assign(this.sel, s.sel);
   this.after(true);
   this.select(this.sel.r, this.sel.c, false);
   if (s.sel.r1 !== s.sel.r0 || s.sel.c1 !== s.sel.c0) { Object.assign(this.sel, s.sel); this.draw(); }
  }
  undo() { if (this.editing) this.cancel(); const s = this.history.pop(); if (!s) return; this.future.push(this.current(s)); this.apply(s); }
  redo() { const s = this.future.pop(); if (!s) return; this.history.push(this.current(s)); this.apply(s); }
  after(noDims) {
   this.book.sheets = this.sheets; this.followFilters();
   this.book.invalidate();
   if (!noDims) this.computeDims(); else this.layout();
   this.ctx.changed();
   this.syncBar(); this.syncToolbar(); this.syncStat();
   this.draw();
  }
  setSize(isCol, i, px) {
   const sh = this.sh;
   if (isCol) { sh.cols = sh.cols || {}; if (px === (sh.defW || DEF_W)) delete sh.cols[FM.colName(i)]; else sh.cols[FM.colName(i)] = px; }
   else { sh.rows = sh.rows || {}; if (px === (sh.defH || DEF_H)) delete sh.rows[i + 1]; else sh.rows[i + 1] = px; }
  }
  autofit(isCol, idx, more) {
   const ctx = this.canvas.getContext('2d');
   if (!more) this.record('sheet');
   if (isCol) {
    let w = 30;
    for (const a in this.sh.cells) { const p = FM.parseAddr(a); if (!p || p.c !== idx || this.mergeMap.has(p.r * 16384 + p.c)) continue; const v = this.cellView(p.r, p.c); if (!v || !v.text) continue; ctx.font = this.styleFont(v.s, 1); w = Math.max(w, Math.ceil(ctx.measureText(v.text).width) + 10); }
    this.setSize(true, idx, Math.min(600, w));
   } else this.setSize(false, idx, this.sh.defH || DEF_H);
   this.after(true);
  }
  applyStyle(patch) {
   this.record('sheet');
   const sh = this.sh;
   this.rangeCells(null, (r, c, a) => {
    const cell = sh.cells[a];
    if (patch === null) { if (cell) { if (cell.v == null || cell.v === '') delete sh.cells[a]; else delete cell.s; } return; }
    const s = Object.assign({}, cell && cell.s, patch);
    for (const k in s) if (s[k] == null || s[k] === false) delete s[k];
    if (cell) { if (Object.keys(s).length) cell.s = s; else delete cell.s; }
    else if (Object.keys(s).length) sh.cells[a] = { s };
   });
   this.after(true);
  }
  toggleStyle(key) { this.applyStyle({ [key]: this.curStyle()[key] ? null : true }); }
  setFormat(fmt) { this.applyStyle({ fmt: fmt || null }); }
  bumpDecimals(d) {
   const cur = this.curStyle().fmt || '';
   const cell = this.sh.cells[A(this.sel.r, this.sel.c)];
   let fmt = cur;
   if (!cur || cur === 'General') { const v = cell ? this.book.value(this.active, A(this.sel.r, this.sel.c)) : 0; const dec = typeof v === 'number' ? Math.min(10, ((String(v).split('.')[1]) || '').length) : 0; fmt = dec ? '0.' + '0'.repeat(dec) : '0'; }
   const m = /0(\.0+)?/.exec(fmt);
   if (!m) return;
   const dec = m[1] ? m[1].length - 1 : 0;
   const nd = Math.max(0, Math.min(10, dec + d));
   fmt = fmt.replace(/0(\.0+)?/, '0' + (nd ? '.' + '0'.repeat(nd) : ''));
   this.setFormat(fmt);
  }
  formatItems() {
   const cur = this.curStyle().fmt || '';
   return FORMATS.map(f => f === '-' ? '-' : { label: f.label, check: cur === f.fmt, key: f.ex || '', run: () => this.setFormat(f.fmt) }).concat(['-', { label: WT('맞춤 숫자 형식…'), run: async () => { const v = await prompt(WT('맞춤 숫자 형식'), cur, { label: WT('형식 (예: #,##0.0 "개")') }); if (v != null) this.setFormat(v.trim()); } }]);
  }
  clearValues() {
   this.record('sheet');
   this.rangeCells(null, (r, c, a) => { const cell = this.sh.cells[a]; if (!cell) return; if (cell.s && Object.keys(cell.s).length) this.sh.cells[a] = { s: cell.s }; else delete this.sh.cells[a]; });
   this.after();
  }

  // merges
  mergeItems() {
   const s = this.sel, multi = s.r0 !== s.r1 || s.c0 !== s.c1;
   return [
    { label: WT('모두 병합'), disabled: !multi, run: () => this.merge('all') },
    { label: WT('가로로 병합'), disabled: s.c0 === s.c1, run: () => this.merge('h') },
    { label: WT('세로로 병합'), disabled: s.r0 === s.r1, run: () => this.merge('v') },
    { label: WT('병합 해제'), disabled: !this.mergeList.some(g => g.r1 >= s.r0 && g.r0 <= s.r1 && g.c1 >= s.c0 && g.c0 <= s.c1), run: () => this.merge('none') }];
  }
  async merge(kind) {
   const s = clone(this.sel), sh = this.sh;
   const blocks = [];
   if (kind === 'all') blocks.push({ r0: s.r0, c0: s.c0, r1: s.r1, c1: s.c1 });
   else if (kind === 'h') for (let r = s.r0; r <= s.r1; r++) blocks.push({ r0: r, r1: r, c0: s.c0, c1: s.c1 });
   else if (kind === 'v') for (let c = s.c0; c <= s.c1; c++) blocks.push({ r0: s.r0, r1: s.r1, c0: c, c1: c });
   if (kind !== 'none') {
    let lost = 0;
    for (const g of blocks) for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) if ((r !== g.r0 || c !== g.c0)) { const x = sh.cells[A(r, c)]; if (x && x.v != null && x.v !== '') lost++; }
    if (lost && !(await confirm(WT('셀을 병합할까요?'), WT('병합하면 왼쪽 위 셀의 값만 남고 나머지 {0}개 셀의 값은 지워집니다.', lost), WT('병합')))) return;
   }
   this.record('sheet');
   sh.merges = (sh.merges || []).filter(m => { const g = parseRange(m); return !(g.r1 >= s.r0 && g.r0 <= s.r1 && g.c1 >= s.c0 && g.c0 <= s.c1); });
   if (kind !== 'none') for (const g of blocks) {
    if (g.r0 === g.r1 && g.c0 === g.c1) continue;
    for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) if (r !== g.r0 || c !== g.c0) { const x = sh.cells[A(r, c)]; if (x) { if (x.s) sh.cells[A(r, c)] = { s: x.s }; else delete sh.cells[A(r, c)]; } }
    sh.merges.push(rangeStr(g));
   }
   this.after(true);
   this.setRange(s.r0, s.c0, s.r1, s.c1); this.draw();
  }

  // fill handle
  fill(src, dst) {
   this.record('sheet');
   const sh = this.sh;
   const vertical = dst.c0 === src.c0 && dst.c1 === src.c1;
   const lines = vertical ? range(src.c0, src.c1) : range(src.r0, src.r1);
   for (const line of lines) {
    const seq = vertical ? range(src.r0, src.r1).map(r => [r, line]) : range(src.c0, src.c1).map(c => [line, c]);
    const cells = seq.map(([r, c]) => sh.cells[A(r, c)]);
    const nums = cells.map(x => x && typeof x.v === 'number' ? x.v : null);
    const allNum = nums.every(n => n != null);
    const step = allNum && nums.length > 1 ? (nums[nums.length - 1] - nums[0]) / (nums.length - 1) : allNum ? 1 : 0;
    const series = isFormula(cells[0] && cells[0].v) || allNum && n0(cells) ? null : listSeries(cells);
    const textNum = cells.map(x => x && typeof x.v === 'string' && !isFormula(x.v) ? /^(.*?)(\d+)$/.exec(x.v) : null);
    const targets = vertical ? (dst.r0 < src.r0 ? range(dst.r0, src.r0 - 1).reverse() : range(src.r1 + 1, dst.r1)) : (dst.c0 < src.c0 ? range(dst.c0, src.c0 - 1).reverse() : range(src.c1 + 1, dst.c1));
    const back = vertical ? dst.r0 < src.r0 : dst.c0 < src.c0;
    targets.forEach((pos, k) => {
     const n = seq.length;
     const idx = back ? (n - 1 - (k % n)) : k % n;
     const from = cells[idx], [fr, fc] = seq[idx];
     const [tr, tc] = vertical ? [pos, line] : [line, pos];
     const a = A(tr, tc);
     if (!from) { delete sh.cells[a]; return; }
     let v = from.v;
     if (isFormula(v)) v = FM.shift(v, tr - fr, tc - fc);
     else if (series) v = series(back ? -(k + 1) : n + k);
     else if (allNum && n > 1) v = +(nums[back ? 0 : n - 1] + step * (back ? -(k + 1) : k + 1)).toPrecision(15);
     else if (allNum && n === 1) v = from.v;
     else if (textNum[idx] && cells.length === 1) { const m = textNum[idx]; const num = +m[2] + (back ? -(k + 1) : k + 1); v = m[1] + String(Math.max(0, num)).padStart(m[2].length, '0'); }
     sh.cells[a] = from.s ? { v, s: clone(from.s) } : { v };
    });
   }
   const rule = this.findDv(src.r0, src.c0);
   if (rule && rule.type === 'check' && this.isCheck(src.r1, src.c1) && !(this.isCheck(dst.r0, dst.c0) && this.isCheck(dst.r1, dst.c1))) sh.dv = sh.dv.concat({ range: rangeStr(dst), type: 'check' });
   this.after();
   this.setRange(dst.r0, dst.c0, dst.r1, dst.c1); this.syncStat(); this.draw();
  }
  fillDown() {
   const s = clone(this.sel);
   const col = s.c0 > 0 ? s.c0 - 1 : s.c1 + 1;
   let r = s.r1;
   const has = rr => { const x = this.sh.cells[A(rr, col)]; return x && x.v != null && x.v !== ''; };
   while (r + 1 <= this.used.r && has(r + 1)) r++;
   if (r > s.r1) this.fill(s, { r0: s.r0, r1: r, c0: s.c0, c1: s.c1 });
  }
  // Ctrl+E: the filled cells of this column are examples, the neighbouring columns are the source
  flashFill() {
   const keep = this.sel, col = keep.c;
   this.sel = Object.assign({}, keep, { r0: keep.r, r1: keep.r, c0: col, c1: col });
   const g = this.dataRange();
   this.sel = keep;
   const cellAt = (r, c) => this.sh.cells[A(r, c)];
   const shown = (r, c) => { const x = cellAt(r, c); return x && x.v != null && x.v !== '' ? String(FM.formatValue(this.book.value(this.active, A(r, c)), x.s && x.s.fmt)) : ''; };
   const cols = range(g.c0, g.c1).filter(c => c !== col);
   const rowOf = r => cols.map(c => shown(r, c));
   const rows = range(g.r0, g.r1);
   const empty = rows.filter(r => !shown(r, col) && rowOf(r).some(Boolean));
   let done = rows.filter(r => shown(r, col));
   if (!cols.length || !done.length) { snackbar(WT('옆 열을 보고 원하는 결과를 한두 칸 먼저 입력한 뒤 다시 눌러 주세요.')); return; }
   if (!empty.length) { snackbar(WT('채울 빈 칸이 없습니다.')); return; }
   const learn = list => root.WFlashFill.infer(list.map(r => ({ row: rowOf(r), out: shown(r, col) })), empty.map(rowOf));
   // a first filled cell in the top row is usually the column title
   const title = done.length > 1 && done[0] === g.r0;
   const res = (title && learn(done.slice(1))) || learn(done);
   if (!res) { snackbar(WT('규칙을 찾지 못했습니다. 예시를 한 칸 더 입력해 보세요.')); return; }
   if (title) done = done.slice(1);
   const asText = typeof cellAt(done[0], col).v === 'string';
   this.record('sheet');
   let n = 0;
   empty.forEach((r, i) => { if (res[i] == null) return; n++; if (asText) { const x = cellAt(r, col); this.sh.cells[A(r, col)] = x && x.s ? { v: res[i], s: x.s } : { v: res[i] }; } else this.writeInput(r, col, res[i]); });
   this.after();
   snackbar(WT('{0}칸을 채웠습니다.{1}', n, n < empty.length ? WT(' {0}칸은 규칙에 맞지 않아 비워 두었습니다.', empty.length - n) : ''), { action: WT('실행 취소'), onAction: () => this.undo() });
  }
  fillDir(dir) {
   const s = clone(this.sel);
   if (dir === 'down' && s.r1 > s.r0) this.fill({ r0: s.r0, r1: s.r0, c0: s.c0, c1: s.c1 }, s);
   else if (dir === 'right' && s.c1 > s.c0) this.fill({ r0: s.r0, r1: s.r1, c0: s.c0, c1: s.c0 }, s);
  }

  // rows / columns
  insert(axis, at, count, quiet) {
   if (!quiet) this.record('book');
   const sh = this.sh, name = sh.name;
   const isRow = axis === 'row';
   const cells = {};
   for (const a in sh.cells) {
    const p = FM.parseAddr(a); if (!p) continue;
    let { r, c } = p;
    if (isRow && r >= at) { if (count < 0 && r < at - count) continue; r += count; }
    if (!isRow && c >= at) { if (count < 0 && c < at - count) continue; c += count; }
    cells[A(r, c)] = sh.cells[a];
   }
   sh.cells = cells;
   this.sheets.forEach(other => { for (const a in other.cells) { const x = other.cells[a]; if (isFormula(x.v)) x.v = FM.adjust(x.v, axis, at, count, name, other === sh); } });
   sh.merges = (sh.merges || []).map(m => { const g = parseRange(m); const k0 = isRow ? 'r0' : 'c0', k1 = isRow ? 'r1' : 'c1'; if (count < 0 && g[k0] >= at && g[k1] < at - count) return null; for (const k of [k0, k1]) if (g[k] >= at) g[k] = Math.max(at, g[k] + count); if (count < 0 && g[k0] < at && g[k1] >= at) g[k1] = Math.max(g[k0], g[k1] + count); return g.r0 === g.r1 && g.c0 === g.c1 ? null : rangeStr(g); }).filter(Boolean);
   const shiftMap = (obj, key) => { if (!obj) return obj; const out = {}; for (const k in obj) { const i = key(k); if (i >= at) { if (count < 0 && i < at - count) continue; out[keyBack(i + count)] = obj[k]; } else out[k] = obj[k]; } return out; };
   let keyBack;
   if (isRow) { keyBack = i => String(i + 1); sh.rows = shiftMap(sh.rows, k => +k - 1); }
   else { keyBack = i => FM.colName(i); sh.cols = shiftMap(sh.cols, k => FM.colIndex(k)); }
   if (sh.freeze) { if (isRow && sh.freeze.r > at) sh.freeze.r = Math.max(at, sh.freeze.r + count); if (!isRow && sh.freeze.c > at) sh.freeze.c = Math.max(at, sh.freeze.c + count); }
   // input rules, conditional formats, charts and sparklines follow their cells
   const move = m => { const g = parseRange(m); if (!g) return m; const k0 = isRow ? 'r0' : 'c0', k1 = isRow ? 'r1' : 'c1'; if (count < 0) { if (g[k0] >= at && g[k1] < at - count) return null; const cut = i => i < at ? i : Math.max(at, i + count); g[k0] = cut(g[k0]); g[k1] = g[k1] < at ? g[k1] : g[k1] < at - count ? at - 1 : g[k1] + count; } else { if (g[k0] >= at) g[k0] += count; if (g[k1] >= at) g[k1] += count; } return rangeStr(g); };
   // a rule's own formula is written for the first cell of its range, so when that cell goes the formula moves on to the next one
   this.sheets.forEach(o => { if (o.cf) o.cf = o.cf.map(d => { const n = Object.assign({}, d), g = parseRange(d.range), k = g && (isRow ? g.r0 : g.c0), off = o === sh && count < 0 && g && k >= at && k < at - count ? at - count - k : 0; if (n.formula) n.formula = FM.adjust(FM.shift('=' + n.formula, isRow ? off : 0, isRow ? 0 : off), axis, at, count, name, o === sh).slice(1); for (const v of ['val', 'val2']) if (isFormula(n[v])) n[v] = FM.adjust(n[v], axis, at, count, name, o === sh); return n; }); });
   this.sheets.forEach(o => { if (o.dv) o.dv = o.dv.map(d => d.src ? Object.assign({}, d, { src: FM.adjust('=' + String(d.src).replace(/^=/, ''), axis, at, count, name, o === sh).slice(1) }) : d); });
   if (sh.scen) sh.scen = sh.scen.map(s => Object.assign({}, s, { cells: Object.fromEntries(Object.keys(s.cells).map(a => [move(a), s.cells[a]]).filter(x => x[0])) })).filter(s => Object.keys(s.cells).length);
   for (const key of ['dv', 'cf']) if (sh[key]) sh[key] = sh[key].map(d => { if (!d.range) return d; const q = move(d.range); return q ? Object.assign({}, d, { range: q }) : null; }).filter(Boolean);
   for (const k in this.names || {}) this.names[k] = FM.adjust('=' + String(this.names[k]).replace(/^=/, ''), axis, at, count, name, false).slice(1);
   if (sh.charts) sh.charts.forEach(ch => { if (ch.range && !/!/.test(ch.range)) ch.range = move(ch.range) || ch.range; });
   for (const a in sh.cells) { const sp = sh.cells[a].spark; if (sp && sp.range && !/!/.test(sp.range)) sh.cells[a].spark = Object.assign({}, sp, { range: move(sp.range) || sp.range }); }
   root.WOutline.move(sh, axis, at, count); delete this.filters[this.active];
   if (!quiet) this.after();
  }
  rowColItems() {
   const s = this.sel;
   const nr = s.r1 - s.r0 + 1, nc = s.c1 - s.c0 + 1;
   const wholeRows = s.c0 === 0 && s.c1 >= this.nCols - 1, wholeCols = s.r0 === 0 && s.r1 >= this.nRows - 1;
   return [
    { label: WT('위에 행 {0}개 삽입', nr), icon: 'move_up', run: () => this.insert('row', s.r0, nr) },
    { label: WT('아래에 행 {0}개 삽입', nr), icon: 'move_down', run: () => this.insert('row', s.r1 + 1, nr) },
    { label: WT('왼쪽에 열 {0}개 삽입', nc), icon: 'chevron_left', run: () => this.insert('col', s.c0, nc) },
    { label: WT('오른쪽에 열 {0}개 삽입', nc), icon: 'chevron_right', run: () => this.insert('col', s.c1 + 1, nc) },
    '-',
    { label: wholeCols ? WT('열 {0}개 삭제', nc) : WT('행 {0}개 삭제', wholeRows || !wholeCols ? nr : nr), icon: 'delete', run: () => wholeCols ? this.insert('col', s.c0, -nc) : this.insert('row', s.r0, -nr) },
    !wholeCols ? { label: WT('열 {0}개 삭제', nc), icon: 'delete', run: () => this.insert('col', s.c0, -nc) } : null
   ].filter(Boolean);
  }

  // freeze
  setFreeze(r, c) {
   this.record('sheet');
   const f = Object.assign({ r: 0, c: 0 }, this.sh.freeze);
   if (r != null) f.r = r; if (c != null) f.c = c;
   if (!f.r && !f.c) delete this.sh.freeze; else this.sh.freeze = f;
   this.scroller.scrollTop = 0; this.scroller.scrollLeft = 0;
   this.after(true);
  }
  freezeItems() {
   const f = this.sh.freeze || {};
   return [
    { label: WT('행 고정 안 함'), check: !f.r, run: () => this.setFreeze(0, null) },
    { label: WT('1행'), check: f.r === 1, run: () => this.setFreeze(1, null) },
    { label: WT('2행'), check: f.r === 2, run: () => this.setFreeze(2, null) },
    { label: WT('현재 행({0})까지', this.sel.r + 1), check: f.r === this.sel.r + 1 && f.r > 2, run: () => this.setFreeze(this.sel.r + 1, null) },
    '-',
    { label: WT('열 고정 안 함'), check: !f.c, run: () => this.setFreeze(null, 0) },
    { label: WT('1열'), check: f.c === 1, run: () => this.setFreeze(null, 1) },
    { label: WT('2열'), check: f.c === 2, run: () => this.setFreeze(null, 2) },
    { label: WT('현재 열({0})까지', FM.colName(this.sel.c)), check: f.c === this.sel.c + 1 && f.c > 2, run: () => this.setFreeze(null, this.sel.c + 1) }];
  }

  // ---------- data ----------
  dataRange() {
   const s = this.sel;
   if (s.r0 !== s.r1 || s.c0 !== s.c1) return { r0: s.r0, c0: s.c0, r1: Math.min(s.r1, this.used.r), c1: Math.min(s.c1, this.used.c) };
   // contiguous block around the active cell
   const has = (r, c) => { const x = this.sh.cells[A(r, c)]; return x && x.v != null && x.v !== ''; };
   let g = { r0: s.r, r1: s.r, c0: s.c, c1: s.c }, grew = true;
   while (grew) {
    grew = false;
    if (g.r0 > 0 && range(g.c0, g.c1).some(c => has(g.r0 - 1, c))) { g.r0--; grew = true; }
    if (g.r1 < this.used.r && range(g.c0, g.c1).some(c => has(g.r1 + 1, c))) { g.r1++; grew = true; }
    if (g.c0 > 0 && range(g.r0, g.r1).some(r => has(r, g.c0 - 1))) { g.c0--; grew = true; }
    if (g.c1 < this.used.c && range(g.r0, g.r1).some(r => has(r, g.c1 + 1))) { g.c1++; grew = true; }
   }
   return g;
  }
  hasHeader(g) {
   const first = range(g.c0, g.c1).map(c => this.sh.cells[A(g.r0, c)]);
   const second = range(g.c0, g.c1).map(c => this.sh.cells[A(g.r0 + 1, c)]);
   return first.every(x => !x || typeof x.v === 'string' && !isFormula(x.v)) && second.some(x => x && typeof x.v === 'number') || first.some(x => x && x.s && x.s.b);
  }
  sortRange(g, col, desc, header, col2, desc2) {
   if ((this.sh.merges || []).some(m => { const q = parseRange(m); return q && q.r1 >= g.r0 + (header ? 1 : 0) && q.r0 <= g.r1 && q.c1 >= g.c0 && q.c0 <= g.c1; })) { snackbar(WT('병합된 셀이 있는 범위는 정렬할 수 없습니다. 먼저 병합을 해제해 주세요.')); return; }
   this.record('sheet');
   const sh = this.sh;
   const start = header ? g.r0 + 1 : g.r0;
   const valAt = (r, c) => { if (c == null || c < 0) return null; const a = A(r, c), x = sh.cells[a]; return x && x.v != null && x.v !== '' ? this.book.value(this.active, a) : null; };
   const cmpVal = (x, y, dsc) => {
    if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
    const tx = typeof x === 'number' ? 0 : 1, ty = typeof y === 'number' ? 0 : 1;
    if (tx !== ty) return tx - ty;
    const d = tx === 0 ? x - y : String(x).localeCompare(String(y), 'ko', { numeric: true });
    return dsc ? -d : d;
   };
   const rows = range(start, g.r1).map(r => ({ r, cells: range(g.c0, g.c1).map(c => sh.cells[A(r, c)]), key: valAt(r, col), key2: col2 != null && col2 >= 0 ? valAt(r, col2) : null }));
   rows.sort((a, b) => cmpVal(a.key, b.key, desc) || (col2 != null && col2 >= 0 ? cmpVal(a.key2, b.key2, desc2) : 0));
   rows.forEach((row, i) => {
    const r = start + i;
    row.cells.forEach((cell, j) => {
     const a = A(r, g.c0 + j);
     if (!cell) { delete sh.cells[a]; return; }
     const n = clone(cell);
     if (isFormula(n.v)) n.v = FM.shift(n.v, r - row.r, 0);
     sh.cells[a] = n;
    });
   });
   this.after();
  }
  async sortDialog() {
   const g = this.dataRange();
   if (g.r1 <= g.r0) { snackbar(WT('정렬할 데이터가 두 행 이상 필요합니다.')); return; }
   let header = this.hasHeader(g);
   const sw = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(header) });
   const colSel = h('select');
   const colSel2 = h('select');
   const fill = () => {
    colSel.innerHTML = ''; colSel2.innerHTML = '';
    colSel2.append(h('option', { value: '-1', text: WT('없음') }));
    range(g.c0, g.c1).forEach(c => {
     const x = this.sh.cells[A(g.r0, c)];
     const lbl = header && x && x.v != null ? String(x.v) : WT('열 {0}', FM.colName(c));
     colSel.append(h('option', { value: c, text: lbl, selected: c === this.sel.c || null }));
     colSel2.append(h('option', { value: c, text: lbl }));
    });
   };
   sw.onclick = () => { header = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', String(header)); fill(); };
   fill();
   const order = h('select', null, h('option', { value: 'a', text: WT('오름차순 (A→Z, 1→9)') }), h('option', { value: 'd', text: WT('내림차순 (Z→A, 9→1)') }));
   const order2 = h('select', null, h('option', { value: 'a', text: WT('오름차순 (A→Z, 1→9)') }), h('option', { value: 'd', text: WT('내림차순 (Z→A, 9→1)') }));
   const body = h('div.stack', null,
    h('div.t-body-m', { text: WT('범위 {0}', rangeStr(g)) }),
    h('div.row', null, h('span', { text: WT('첫 행은 머리글') }), sw),
    h('div.field', null, h('label', { text: WT('1차 정렬 기준') }), colSel),
    h('div.field', null, h('label', { text: WT('1차 순서') }), order),
    h('div.field', null, h('label', { text: WT('2차 정렬 기준 (선택)') }), colSel2),
    h('div.field', null, h('label', { text: WT('2차 순서') }), order2));
   const ok = await dialog({ title: WT('범위 정렬'), body, actions: [{ label: WT('취소'), value: false }, { label: WT('정렬'), value: true, default: true }] });
   if (ok) this.sortRange(g, +colSel.value, order.value === 'd', header, +colSel2.value >= 0 ? +colSel2.value : null, order2.value === 'd');
  }
  quickSort(desc) { const g = this.dataRange(); this.sortRange(g, this.sel.c, desc, g.r1 > g.r0 && this.hasHeader(g)); }
  // which rows repeat an earlier one: [[row, first row]]; cols = the columns that must be equal
  repeats(g, header, cols) { const seen = new Map(), out = []; for (let r = g.r0 + (header ? 1 : 0); r <= g.r1; r++) { const v = cols.map(c => { const a = A(r, c), x = this.sh.cells[a]; return x && x.v != null || this.book.spilled(this.active, a) ? String(this.book.value(this.active, a) ?? '').trim() : ''; }); if (v.every(x => !x)) continue; const k = v.join('\u0001'); if (seen.has(k)) out.push([r, seen.get(k)]); else seen.set(k, r); } return out; }
  async dupDialog() {
   if (this.readOnlyCell()) return; if (this.editing) this.commit(); const g = this.dataRange(); if (g.r1 === g.r0) { snackbar(WT('표 안의 셀을 고른 뒤 다시 눌러 주세요.')); return; }
   const head = h('input', { type: 'checkbox', checked: this.hasHeader(g) || null }), cols = range(g.c0, g.c1).slice(0, 60), how = h('select', { 'aria-label': WT('찾은 뒤 할 일') }, [['del', WT('첫 줄만 남기고 지우기')], ['mark', WT('색으로 표시만 하기')], ['list', WT('새 시트에 겹친 줄 모으기')]].map(([v, t]) => h('option', { value: v, text: t }))), info = h('p.t-body-m', { role: 'status' }), box = h('div.sh-checks');
   const boxes = cols.map(c => { const i = h('input', { type: 'checkbox', checked: true }); i.c = c; i.t = h('span'); return i; }); box.append(...boxes.map(i => h('label', null, i, i.t))); let found = []; const picked = () => boxes.filter(i => i.checked).map(i => i.c);
   const sync = () => { boxes.forEach(i => { i.t.textContent = head.checked && this.book.display(this.active, A(g.r0, i.c)) || WT('{0}열', FM.colName(i.c)); }); found = picked().length ? this.repeats(g, head.checked, picked()) : []; info.textContent = !picked().length ? WT('비교할 열을 하나 이상 고르세요.') : found.length ? WT('겹친 줄 {0}개를 찾았습니다. 처음 나온 줄은 세지 않았습니다.', found.length.toLocaleString()) : WT('겹친 줄이 없습니다.'); };
   [head, ...boxes].forEach(i => i.addEventListener('change', sync)); sync();
   const ok = await dialog({ title: WT('중복 항목 정리'), size: 'narrow', body: h('div.stack', null, info, h('div.sh-checks', null, h('label', null, head, h('span', { text: WT('첫 줄은 머리글') }))), h('div', null, h('div.t-label-l', { text: WT('같은지 볼 열'), style: { marginBottom: '6px' } }), box), h('div.field', null, h('label', { text: WT('찾은 뒤 할 일') }), how)), actions: [{ label: WT('취소'), value: false }, { label: WT('정리'), value: true, default: true }] });
   if (!ok) return; if (!found.length) { snackbar(WT('겹친 줄이 없습니다.')); return; } const undo = { action: WT('실행 취소'), onAction: () => this.undo() }, rows = found.map(x => x[0]); rows.like = new Map(found);
   if (how.value === 'del') { this.removeDuplicates(g, head.checked, rows); return rows.length; }
   if (how.value === 'mark') { this.record('sheet'); for (const r of rows) for (const c of range(g.c0, g.c1)) { const x = this.sh.cells[A(r, c)] = this.sh.cells[A(r, c)] || {}; x.s = Object.assign({}, x.s, { bg: 'FFE0B2' }); } this.after(); snackbar(WT('겹친 줄 {0}개에 색을 칠했습니다.', rows.length), undo); return rows.length; }
   const cells = {}, put = (r, c, v, s) => { if (v != null && v !== '') cells[A(r, c)] = s ? { v, s } : { v }; }, val = (r, c) => { const v = this.book.value(this.active, A(r, c)); return typeof v === 'string' && /^[=']/.test(v) ? "'" + v : v; }, all = range(g.c0, g.c1), bold = { b: true, bg: 'E8F0FE' }; [WT('줄'), WT('처음 나온 줄')].forEach((t, i) => put(0, i, t, bold)); all.forEach((c, i) => put(0, i + 2, head.checked ? val(g.r0, c) : WT('{0}열', FM.colName(c)), bold)); found.forEach(([r, f], i) => { put(i + 1, 0, r + 1); put(i + 1, 1, f + 1); all.forEach((c, j) => { const x = this.sh.cells[A(r, c)], q = x && x.s && x.s.fmt; put(i + 1, j + 2, val(r, c), q ? { fmt: q } : null); }); });
   this.record('book'); this.sheets.push({ name: this.uniqueName(WT('겹친 줄')), cells, cols: { A: 60, B: 100 }, rows: {}, merges: [], freeze: { r: 1, c: 0 } }); this.renderTabs(); this.switchSheet(this.sheets.length - 1); this.after(true); snackbar(WT('겹친 줄 {0}개를 새 시트에 모았습니다.', rows.length)); return rows.length;
  }
  removeDuplicates(area, first, drop) {
   const g = area || this.dataRange(), sh = this.sh;
   const header = area ? first : this.hasHeader(g), gone = drop && new Set(drop);
   this.record('sheet');
   const seen = new Map(), keep = [], from = [], to = new Map(); // to: old row → new row; a dropped row leads to the one it repeats
   for (let r = header ? g.r0 + 1 : g.r0; r <= g.r1; r++) {
    const key = range(g.c0, g.c1).map(c => { const x = sh.cells[A(r, c)]; return x && x.v != null ? String(this.book.value(this.active, A(r, c))) : ''; }).join('\u0001');
    if (gone ? gone.has(r) : seen.has(key)) { to.set(r, gone ? to.get(drop.like.get(r)) : seen.get(key)); continue; }
    to.set(r, (header ? g.r0 + 1 : g.r0) + from.length); seen.set(key, to.get(r)); from.push(r); keep.push(range(g.c0, g.c1).map(c => sh.cells[A(r, c)]));
   }
   const start = header ? g.r0 + 1 : g.r0, removed = g.r1 - start + 1 - keep.length;
   const moved = (q, sheet, other) => { if (q.whole || sheet != null && sheet.toLowerCase() !== sh.name.toLowerCase() || q.col < g.c0 || q.col > g.c1 || q.row < start || q.row > g.r1) return q; let row = to.get(q.row); if (other && other.row > q.row) row = start + from.filter(x => x < q.row).length; else if (other && other.row < q.row) row = start + from.filter(x => x <= q.row).length - 1; return Object.assign({}, q, { row }); };
   if (!removed) { this.history.pop(); snackbar(WT('중복된 행이 없습니다.')); return; }
   for (let r = start; r <= g.r1; r++) range(g.c0, g.c1).forEach((c, j) => { const src = keep[r - start]; const cell = src && src[j] && clone(src[j]); if (cell && isFormula(cell.v)) cell.v = FM.rewriteRefs(cell.v, moved); if (cell) sh.cells[A(r, c)] = cell; else delete sh.cells[A(r, c)]; });
   this.after();
   snackbar(WT('중복된 행 {0}개를 삭제했습니다.', removed));
  }
  trimSpaces() {
   this.record('sheet'); let n = 0;
   this.rangeCells(null, (r, c, a) => { const x = this.sh.cells[a]; if (x && typeof x.v === 'string' && !isFormula(x.v)) { const t = x.v.replace(/\s+/g, ' ').trim(); if (t !== x.v) { x.v = t; n++; } } });
   if (!n) { this.history.pop(); snackbar(WT('정리할 공백이 없습니다.')); return; }
   this.after(); snackbar(WT('{0}개 셀의 공백을 정리했습니다.', n));
  }
  async splitText() {
   const sepSel = h('select', null, [['auto', WT('자동 감지')], [',', WT('쉼표')], [';', WT('세미콜론')], ['.', WT('마침표')], [' ', WT('공백')], ['\t', WT('탭')]].map(([v, l]) => h('option', { value: v, text: l })));
   const ok = await dialog({ title: WT('텍스트를 열로 분할'), size: 'narrow', body: h('div.field', null, h('label', { text: WT('구분자') }), sepSel), actions: [{ label: WT('취소'), value: false }, { label: WT('분할'), value: true, default: true }] });
   if (!ok) return;
   this.record('sheet');
   const s = this.sel, sh = this.sh;
   for (let r = s.r0; r <= Math.min(s.r1, this.used.r); r++) {
    const x = sh.cells[A(r, s.c0)]; if (!x || typeof x.v !== 'string' || isFormula(x.v)) continue;
    let sep = sepSel.value; if (sep === 'auto') sep = [',', '\t', ';', ' '].find(d => x.v.includes(d)) || ',';
    x.v.split(sep).forEach((part, j) => { const p = parseInput(part.trim()); sh.cells[A(r, s.c0 + j)] = Object.assign({ v: p.v }, j === 0 && x.s ? { s: x.s } : {}); });
   }
   this.after();
  }

  // filters travel in the file as sheet.filter = { range, keep: { column: [shown texts] }, hidden: [rows] }
  loadFilters() {
   const out = {}; this.sheets.forEach((s, si) => {
    const q = s.filter; delete s.filter; const g = q && parseRange(q.range); if (!g || g.r1 <= g.r0) return; const f = out[si] = { r0: g.r0, r1: g.r1, c0: g.c0, c1: g.c1, hiddenBy: {}, hidden: new Set(), sheet: s.name, n: this.sheets.length };
    for (const c in q.keep || {}) { const keep = new Set(q.keep[c]), by = new Set(); for (let r = g.r0 + 1; r <= g.r1; r++) { const t = this.book.display(si, A(r, +c)); if (!keep.has(t)) { by.add(t); f.hidden.add(r); } } if (by.size) f.hiddenBy[c] = by; }
   }); return out;
  }
  saveFilter(si) {
   const f = this.filters[si]; if (!f) return null; const keep = {}; for (const c in f.hiddenBy) if (f.hiddenBy[c].size) { const k = new Set(); for (let r = f.r0 + 1; r <= f.r1; r++) { const t = this.book.display(si, A(r, +c)); if (!f.hiddenBy[c].has(t)) k.add(t); } keep[c] = [...k]; }
   return { range: A(f.r0, f.c0) + ':' + A(f.r1, f.c1), keep, hidden: [...f.hidden] };
  }
  // sheets can be moved, renamed, added or deleted: each filter stays with its own sheet
  followFilters() {
   const now = {}; for (const k in this.filters) { const f = this.filters[k], n = this.sheets.length; let i = this.sheets.findIndex(s => s.name === f.sheet); if (i < 0 && f.n === n && this.sheets[k]) i = +k; f.n = n; if (i >= 0) { f.sheet = this.sheets[i].name; now[i] = f; } } this.filters = now;
  }
  toggleFilter() {
   if (this.filters[this.active]) { delete this.filters[this.active]; this.ctx.changed(); this.book.invalidate(); this.layout(); this.draw(); this.syncToolbar(); this.syncStat(); return; }
   const g = this.dataRange();
   if (g.r1 <= g.r0) { snackbar(WT('필터를 만들 데이터를 선택하세요.')); return; }
   this.filters[this.active] = { r0: g.r0, r1: g.r1, c0: g.c0, c1: g.c1, hiddenBy: {}, hidden: new Set(), sheet: this.sh.name, n: this.sheets.length };
   this.layout(); this.draw(); this.syncToolbar(); this.ctx.changed();
  }
  filterMenu(c, e) {
   const f = this.filters[this.active];
   const vals = new Map();
   for (let r = f.r0 + 1; r <= f.r1; r++) { const a = A(r, c), x = this.sh.cells[a]; const t = x && x.v != null ? FM.formatValue(this.book.value(this.active, a), x.s && x.s.fmt) : ''; vals.set(t, (vals.get(t) || 0) + 1); }
   const hidden = f.hiddenBy[c] || new Set();
   const keys = Array.from(vals.keys()).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })).slice(0, 300);
   const box = h('div.sh-filter');
   const checks = keys.map(k => { const cb = h('input', { type: 'checkbox', checked: !hidden.has(k) || null }); box.append(h('label.mi', null, cb, h('span.lbl', { text: k === '' ? WT('(빈 셀)') : k }), h('span.key', { text: String(vals.get(k)) }))); return [k, cb]; });
   const all = h('button.btn.text.xs', { type: 'button', text: WT('모두 선택') }); all.onclick = () => checks.forEach(([, cb]) => cb.checked = true);
   const none = h('button.btn.text.xs', { type: 'button', text: WT('모두 해제') }); none.onclick = () => checks.forEach(([, cb]) => cb.checked = false);
   const apply = h('button.btn.filled.xs', { type: 'button', text: WT('확인') });
   apply.onclick = () => { root.WUI.closeMenus(0); f.hiddenBy[c] = new Set(checks.filter(([, cb]) => !cb.checked).map(([k]) => k)); this.refilter(); };
   menu({ x: e.clientX, y: e.clientY }, [
    { label: WT('오름차순 정렬'), icon: 'sort', run: () => { this.sortRange(f, c, false, true); this.refilter(); } },
    { label: WT('내림차순 정렬'), icon: 'sort', run: () => { this.sortRange(f, c, true, true); this.refilter(); } }, '-',
    { node: h('div', { style: { display: 'flex', gap: '4px', padding: '0 8px' } }, all, none) }, { node: box },
    { node: h('div', { style: { display: 'flex', justifyContent: 'flex-end', padding: '8px 12px 4px' } }, apply) }], { focus: false });
  }
  refilter() {
   const f = this.filters[this.active]; if (!f) return;
   f.hidden = new Set();
   for (let r = f.r0 + 1; r <= f.r1; r++) for (const c in f.hiddenBy) { const a = A(r, +c), x = this.sh.cells[a]; const t = x && x.v != null ? FM.formatValue(this.book.value(this.active, a), x.s && x.s.fmt) : ''; if (f.hiddenBy[c].has(t)) { f.hidden.add(r); break; } }
   this.book.invalidate(); this.layout(); this.syncStat(); this.draw(); this.ctx.changed();
  }

  // ---------- clipboard ----------
  copy(e, cut) {
   if (this.editing) return;
   e.preventDefault();
   const s = clone(this.sel);
   const g = { r0: s.r0, c0: s.c0, r1: Math.min(s.r1, Math.max(s.r0, this.used.r)), c1: Math.min(s.c1, Math.max(s.c0, this.used.c)) };
   const rows = [], html = [], cells = [];
   for (let r = g.r0; r <= g.r1; r++) {
    const tr = [], hr = [], cr = [];
    for (let c = g.c0; c <= g.c1; c++) {
     const a = A(r, c), x = this.sh.cells[a];
     const t = x && x.v != null && x.v !== '' ? FM.formatValue(this.book.value(this.active, a), x.s && x.s.fmt) : '';
     tr.push(/[\t\n"]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t);
     const st = x && x.s ? [x.s.b ? 'font-weight:bold' : '', x.s.i ? 'font-style:italic' : '', x.s.color ? 'color:#' + x.s.color : '', x.s.bg ? 'background:#' + x.s.bg : ''].filter(Boolean).join(';') : '';
     hr.push('<td' + (st ? ' style="' + st + '"' : '') + '>' + root.WXml.escHtml(t) + '</td>');
     cr.push(x ? clone(x) : null);
    }
    rows.push(tr.join('\t')); html.push('<tr>' + hr.join('') + '</tr>'); cells.push(cr);
   }
   const text = rows.join('\n');
   e.clipboardData.setData('text/plain', text);
   e.clipboardData.setData('text/html', '<table>' + html.join('') + '</table>');
   const within = m => { const q = parseRange(m); return q && q.r0 >= g.r0 && q.r1 <= g.r1 && q.c0 >= g.c0 && q.c1 <= g.c1 ? q : null; };
   this.clip = { text, cells, g, sheet: this.active, cut, merges: (this.sh.merges || []).map(within).filter(Boolean) };
   this.copyMark = Object.assign({ sheet: this.active }, g);
   this.draw();
  }
  paste(e, valuesOnly) {
   if (this.editing) return;
   e && e.preventDefault();
   const text = e ? (e.clipboardData.getData('text/plain') || '') : (this._pasteText || '');
   const s = this.sel, sh = this.sh, own = this.clip && this.sheets[this.clip.sheet] && text.replace(/\r/g, '') === this.clip.text.replace(/\r/g, '');
   this.record(own && this.clip.cut ? 'book' : 'sheet'); // a cut can reach other sheets
   let block;
   if (own) {
    const src = this.clip;
    block = src.cells;
    const rows = block.length, cols = block[0].length;
    // a selection that is a multiple of the copied block repeats it
    const tr = (s.r1 - s.r0 + 1) % rows === 0 && s.r1 > s.r0 ? s.r1 - s.r0 + 1 : rows, tc = (s.c1 - s.c0 + 1) % cols === 0 && s.c1 > s.c0 ? s.c1 - s.c0 + 1 : cols;
    if (src.cut && src.sheet === this.active) for (let r = src.g.r0; r <= src.g.r1; r++) for (let c = src.g.c0; c <= src.g.c1; c++) delete sh.cells[A(r, c)];
    else if (src.cut) for (let r = src.g.r0; r <= src.g.r1; r++) for (let c = src.g.c0; c <= src.g.c1; c++) delete this.sheets[src.sheet].cells[A(r, c)];
    for (let i = 0; i < tr; i++) for (let j = 0; j < tc; j++) {
     const x = block[i % rows][j % cols], a = A(s.r0 + i, s.c0 + j);
     if (!x) { delete sh.cells[a]; continue; }
     const n = clone(x);
     if (valuesOnly) { const v = this.sheets[src.sheet] && isFormula(x.v) ? this.book.value(src.sheet, A(src.g.r0 + i % rows, src.g.c0 + j % cols)) : x.v; const keep = sh.cells[a] && sh.cells[a].s; sh.cells[a] = keep ? { v, s: keep } : { v }; continue; }
     if (isFormula(n.v) && !src.cut) n.v = FM.shift(n.v, s.r0 + i - (src.g.r0 + i % rows), s.c0 + j - (src.g.c0 + j % cols));
     sh.cells[a] = n;
    }
    if (!valuesOnly && (src.merges || []).length + (tr * tc > 1 ? 1 : 0)) { // joined cells come along
     const hit = m => { const q = parseRange(m); return q && q.r1 >= s.r0 && q.r0 < s.r0 + tr && q.c1 >= s.c0 && q.c0 < s.c0 + tc; };
     if (src.cut) this.sheets[src.sheet].merges = (this.sheets[src.sheet].merges || []).filter(m => !src.merges.some(q => rangeStr(q) === m));
     sh.merges = (sh.merges || []).filter(m => !hit(m));
     for (let i = 0; i < tr; i += rows) for (let j = 0; j < tc; j += cols) for (const q of src.merges || []) sh.merges.push(rangeStr({ r0: q.r0 - src.g.r0 + s.r0 + i, r1: q.r1 - src.g.r0 + s.r0 + i, c0: q.c0 - src.g.c0 + s.c0 + j, c1: q.c1 - src.g.c0 + s.c0 + j }));
    }
    if (src.cut) { if (!valuesOnly) this.followCut(src, s.r0, s.c0); this.clip = null; this.copyMark = null; }
    this.after();
    this.setRange(s.r0, s.c0, s.r0 + tr - 1, s.c0 + tc - 1);
   } else {
    const grid = parseTsv(text);
    if (!grid.length) { this.history.pop(); return; }
    grid.forEach((row, i) => row.forEach((t, j) => { if (t === '' ) { const a = A(s.r0 + i, s.c0 + j); const keep = sh.cells[a] && sh.cells[a].s; if (keep) sh.cells[a] = { s: keep }; else delete sh.cells[a]; } else this.writeInput(s.r0 + i, s.c0 + j, t); }));
    this.after();
    this.setRange(s.r0, s.c0, s.r0 + grid.length - 1, s.c0 + Math.max(...grid.map(r => r.length)) - 1);
   }
   this.syncStat(); this.draw();
  }
  // formulas that pointed at cells which were cut now point at where they went
  followCut(src, r, c) {
   const from = this.sheets[src.sheet], to = this.sh, g = src.g, dr = r - g.r0, dc = c - g.c0, eq = (a, b) => a.toLowerCase() === b.toLowerCase(), q = n => /^[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'";
   const moved = (o, p) => o === to && p.r >= r && p.r <= r + g.r1 - g.r0 && p.c >= c && p.c <= c + g.c1 - g.c0;
   for (const o of this.sheets) for (const a in o.cells) {
    const x = o.cells[a]; if (!isFormula(x.v)) continue; const was = moved(o, FM.parseAddr(a)) ? from : o; let f = x.v;
    for (const e of FM.extractRefs(x.v).reverse()) {
     const on = e.sheet == null ? was : this.sheets.find(k => eq(k.name, e.sheet)); if (!on) continue;
     const hit = on === from && e.r0 >= g.r0 && e.r1 <= g.r1 && e.c0 >= g.c0 && e.c1 <= g.c1, now = hit ? to : on; if (!hit && (e.sheet != null || was === o)) continue;
     const body = e.raw.replace(/^.*!/, ''), txt = hit ? body.replace(/(\$?)([A-Za-z]{1,3})(\$?)(\d+)/g, (_, p, l, k, n) => p + FM.colName(FM.colIndex(l) + dc) + k + (+n + dr)) : body;
     f = f.slice(0, e.start) + (now === o && e.sheet == null ? '' : now === o && hit ? '' : q(now.name) + '!') + txt + f.slice(e.end);
    }
    if (f !== x.v) o.cells[a] = Object.assign({}, x, { v: f });
   }
  }
  async pasteValuesOnly() {
   try { this._pasteText = await navigator.clipboard.readText(); this.paste(null, true); }
   catch (_) { snackbar(WT('클립보드를 읽지 못했습니다. Ctrl+Shift+V를 눌러 보세요.')); }
  }
  clipAction(kind) {
   this.focus();
   if (kind === 'paste' || kind === 'values') {
    if (kind === 'values') return this.pasteValuesOnly();
    navigator.clipboard.readText().then(t => { this._pasteText = t; this.paste(null); }, () => snackbar(WT('Ctrl+V를 눌러 붙여넣으세요.')));
    return;
   }
   if (!document.execCommand(kind)) snackbar(WT('{0}를 눌러 주세요.', kind === 'copy' ? 'Ctrl+C' : 'Ctrl+X'));
  }
  paintFormat() {
   const st = clone(this.curStyle());
   this.tbEls.paint.classList.add('on');
   const once = () => { this.canvas.removeEventListener('pointerup', once); setTimeout(() => { this.tbEls.paint.classList.remove('on'); this.record('sheet'); this.rangeCells(null, (r, c, a) => { const x = this.sh.cells[a]; if (x) { if (Object.keys(st).length) x.s = clone(st); else delete x.s; } else if (Object.keys(st).length) this.sh.cells[a] = { s: clone(st) }; }); this.after(true); }, 0); };
   this.canvas.addEventListener('pointerup', once);
  }

  // ---------- context menu ----------
  context(e) {
   e.preventDefault();
   const t = this.hit(e);
   const items = [
    { label: WT('잘라내기'), icon: 'cut', key: 'Ctrl+X', run: () => this.clipAction('cut') },
    { label: WT('복사'), icon: 'copy', key: 'Ctrl+C', run: () => this.clipAction('copy') },
    { label: WT('붙여넣기'), icon: 'paste', key: 'Ctrl+V', run: () => this.clipAction('paste') },
    { label: WT('값만 붙여넣기'), icon: 'paste', key: 'Ctrl+Shift+V', run: () => this.clipAction('values') },
    { label: WT('선택하여 붙여넣기…'), icon: 'paste', run: () => this.pasteSpecialDialog() },
    '-'].concat(this.rowColItems(), ['-',
    t.kind === 'col' ? { label: WT('열 숨기기'), icon: 'eye', run: () => this.hideRowsCols('col') } : null,
    t.kind === 'row' ? { label: WT('행 숨기기'), icon: 'eye', run: () => this.hideRowsCols('row') } : null,
    t.kind === 'col' || t.kind === 'row' ? { label: WT('숨긴 행/열 모두 표시'), icon: 'eye', run: () => this.unhideAll() } : null,
    t.kind === 'col' ? { label: WT('열 너비 맞춤'), icon: 'drag', run: () => range(this.sel.c0, this.sel.c1).forEach((c, i) => this.autofit(true, c, i)) } : null,
    t.kind === 'col' || t.kind === 'cell' ? { label: WT('오름차순 정렬'), icon: 'sort', run: () => this.quickSort(false) } : null,
    t.kind === 'col' || t.kind === 'cell' ? { label: WT('내림차순 정렬'), icon: 'sort', run: () => this.quickSort(true) } : null,
    '-',
    { label: WT('수식 참조 셀 추적'), icon: 'target', run: () => this.tracePrecedents() },
    { label: WT('스파크라인 삽입…'), icon: 'sparkline', run: () => this.insertSparkline() },
    { label: WT('값 지우기'), icon: 'clear', key: 'Delete', run: () => this.clearValues() },
    { label: WT('서식 지우기'), icon: 'format_clear', key: 'Ctrl+\\', run: () => this.applyStyle(null) },
    '-',
    { label: this.sh.cells[A(this.sel.r, this.sel.c)] && this.sh.cells[A(this.sel.r, this.sel.c)].note ? WT('메모 편집…') : WT('메모 삽입…'), icon: 'comment', run: () => this.editNote() },
    { label: WT('데이터 유효성 검사…'), icon: 'dropdown', run: () => this.dvDialog() },
    { label: WT('조건부 서식…'), icon: 'cond_fmt', run: () => this.cfPanel() }]).filter(Boolean);
   menu({ x: e.clientX, y: e.clientY }, items);
  }

  // ---------- sheets ----------
  renderTabs() {
   const t = this.tabs;
   t.innerHTML = '';
   this.sheets.forEach((sh, i) => {
    if (sh.hidden) return;
    const cls = 'button.sh-tab.sl' + (sh.tabColor ? '.has-color' : '');
    const attrs = { type: 'button', 'aria-selected': String(i === this.active), role: 'tab' };
    if (sh.tabColor) attrs.style = { '--tab-color': '#' + String(sh.tabColor).replace('#', '') };
    const b = h(cls, attrs,
     sh.protected ? h('span.lk', { html: icon('lock_sheet', 14), title: WT('보호된 시트') }) : null,
     h('span', { text: sh.name }),
     i === this.active ? h('span.dd', { html: icon('chevron_down', 16) }) : null);
    b.addEventListener('click', ev => { if (i === this.active && ev.target.closest('.dd')) this.tabMenu(b, i); else this.switchSheet(i); });
    b.addEventListener('dblclick', () => this.renameSheet(i));
    b.addEventListener('contextmenu', ev => { ev.preventDefault(); this.switchSheet(i); this.tabMenu({ x: ev.clientX, y: ev.clientY }, i); });
    t.append(b);
   });
   const act = t.querySelector('[aria-selected="true"]'); if (act) act.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  switchSheet(i) {
   if (i === this.active) return;
   if (this.editing) this.commit();
   this.active = i;
   this.copyMark = this.copyMark && this.copyMark.sheet === i ? this.copyMark : this.copyMark;
   this.scroller.scrollTop = 0; this.scroller.scrollLeft = 0;
   this.nRows = 0; this.nCols = 0;
   this.sel = { r: 0, c: 0, ar: 0, ac: 0, r0: 0, c0: 0, r1: 0, c1: 0 };
   this.computeDims(); this.renderTabs();
   this.select(0, 0);
   this.ctx.app.refreshMenus && this.ctx.app.refreshMenus();
  }
  uniqueName(base) { let n = this.sheets.length + 1; base = base && String(base).slice(0, 31); let name = base || WT('시트{0}', n); const low = () => this.sheets.some(s => s.name.toLowerCase() === name.toLowerCase()); while (low()) { n++; name = base ? base.slice(0, 30 - String(n).length) + ' ' + n : WT('시트{0}', n); } return name; }
  addSheet() { this.record('book'); this.sheets.push({ name: this.uniqueName(), cells: {}, cols: {}, rows: {}, merges: [] }); this.after(true); this.renderTabs(); this.switchSheet(this.sheets.length - 1); }
  async renameSheet(i) {
   const v = await prompt(WT('시트 이름 바꾸기'), this.sheets[i].name, { label: WT('이름'), validate: v => !v.trim() ? WT('이름을 입력하세요.') : /[\\/?*[\]:]/.test(v) ? WT('\\ / ? * [ ] : 는 쓸 수 없습니다.') : this.sheets.some((s, j) => j !== i && s.name.toLowerCase() === v.trim().toLowerCase()) ? WT('같은 이름의 시트가 있습니다.') : v.trim().length > 31 ? WT('31자까지 쓸 수 있습니다.') : /^'|'$/.test(v.trim()) ? WT('작은따옴표로 시작하거나 끝날 수 없습니다.') : null });
   if (v == null || v.trim() === this.sheets[i].name) return;
   this.record('book');
   const old = this.sheets[i].name, nu = v.trim();
   const q = n => /^[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'";
   const rx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), re = new RegExp("(^|[^\\w.ㄱ-힝'])('" + rx(old.replace(/'/g, "''")) + "'|" + (q(old)[0] === "'" ? "'\\u0000'" : rx(old)) + ")!", 'gi'), to = s => String(s).split(/("(?:[^"]|"")*")/).map((t, k) => k % 2 ? t : t.replace(re, (_, p) => p + q(nu) + '!')).join('');
   this.sheets.forEach(sh => {
    for (const a in sh.cells) { const x = sh.cells[a]; if (isFormula(x.v)) x.v = to(x.v); if (x.spark && x.spark.range) x.spark = Object.assign({}, x.spark, { range: to(x.spark.range) }); }
    (sh.charts || []).forEach(ch => { if (ch.range) ch.range = to(ch.range); }); if (sh.cf) sh.cf = sh.cf.map(r => { const n = Object.assign({}, r); for (const k of ['formula', 'val', 'val2']) if (n[k] != null && (k === 'formula' || isFormula(n[k]))) n[k] = to(n[k]); return n; });
   });
   this.sheets.forEach(sh => { if (sh.dv) sh.dv = sh.dv.map(d => d.src ? Object.assign({}, d, { src: to(d.src) }) : d); });
   for (const k in this.names || {}) this.names[k] = to(this.names[k]);
   this.sheets[i].name = nu;
   this.after(true); this.renderTabs();
  }
  tabMenu(anchor, i) {
   const visible = this.sheets.filter(s => !s.hidden).length;
   menu(anchor, [
    { label: WT('이름 바꾸기'), icon: 'edit', run: () => this.renameSheet(i) },
    { label: WT('복제'), icon: 'duplicate', run: () => { this.record('book'); const c = clone(this.sheets[i]); c.name = this.uniqueName(WT('{0} 사본', this.sheets[i].name)); this.sheets.splice(i + 1, 0, c); this.after(true); this.switchSheet(i + 1); this.renderTabs(); } },
    { label: WT('왼쪽으로 이동'), icon: 'chevron_left', disabled: i === 0, run: () => this.moveSheet(i, -1) },
    { label: WT('오른쪽으로 이동'), icon: 'chevron_right', disabled: i === this.sheets.length - 1, run: () => this.moveSheet(i, 1) },
    { label: WT('시트 숨기기'), icon: 'eye', disabled: visible < 2, run: () => { this.record('book'); this.sheets[i].hidden = true; const n = this.sheets.findIndex(s => !s.hidden); this.after(true); this.active = -1; this.switchSheet(n); } },
    { label: WT('탭 색상…'), icon: 'fill', run: () => this.setTabColor(anchor, i) },
    { label: this.sheets[i].protected ? WT('시트 보호 해제') : WT('시트 보호'), icon: 'lock_sheet', run: () => this.toggleProtectSheet(i) },
    '-',
    { label: WT('삭제'), icon: 'delete', danger: true, disabled: this.sheets.length < 2 || visible < 2, run: async () => { if (!(await confirm(WT('‘{0}’ 시트를 삭제할까요?', this.sheets[i].name), WT('실행 취소로 되돌릴 수 있습니다.'), WT('삭제'), { danger: true }))) return; this.record('book'); this.sheets.splice(i, 1); this.active = -1; this.after(true); this.switchSheet(Math.max(0, Math.min(i, this.sheets.length - 1))); } }
   ]);
  }
  moveSheet(i, d) { this.record('book'); const [x] = this.sheets.splice(i, 1); this.sheets.splice(i + d, 0, x); this.active = i + d; this.after(true); this.renderTabs(); }
  sheetList(anchor) {
   menu(anchor, this.sheets.map((s, i) => ({ label: s.name + (s.hidden ? WT(' (숨김)') : ''), check: i === this.active, run: () => { if (s.hidden) { this.record('book'); s.hidden = false; this.after(true); } this.active = this.active === i ? -1 : this.active; this.switchSheet(i); this.renderTabs(); } })), { side: 'top' });
  }

  // ---------- find / replace ----------
  openFind(replace) {
   const panel = this.side;
   panel.hidden = false; panel.innerHTML = '';
   const q = h('input', { placeholder: WT('찾을 내용'), 'aria-label': WT('찾을 내용') });
   const rep = h('input', { placeholder: WT('바꿀 내용'), 'aria-label': WT('바꿀 내용') });
   const count = h('span.t-body-s.muted');
   const opt = (label, on) => { const s = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(!!on), 'aria-label': label }); s.onclick = () => { s.setAttribute('aria-checked', String(s.getAttribute('aria-checked') !== 'true')); hits = null; }; return [s, h('div.row', null, h('span', { text: label }), s)]; };
   const [caseS, caseRow] = opt(WT('대소문자 구분')), [wholeS, wholeRow] = opt(WT('셀 전체 일치')), [allS, allRow] = opt(WT('모든 시트')), [fxS, fxRow] = opt(WT('수식에서도 찾기'));
   let hits = null, cur = -1;
   const on = s => s.getAttribute('aria-checked') === 'true';
   const search = () => {
    hits = [];
    const needle = on(caseS) ? q.value : q.value.toLowerCase();
    if (!needle) return;
    const sheets = on(allS) ? this.sheets.map((s, i) => i) : [this.active];
    for (const si of sheets) {
     const keys = Object.keys(this.sheets[si].cells).map(a => [FM.parseAddr(a), a]).filter(x => x[0]).sort((x, y) => x[0].r - y[0].r || x[0].c - y[0].c);
     for (const [p, a] of keys) {
      const x = this.sheets[si].cells[a]; if (!x || x.v == null) continue;
      let t = isFormula(x.v) && on(fxS) ? x.v : FM.formatValue(this.book.value(si, a), x.s && x.s.fmt);
      t = String(t); const tt = on(caseS) ? t : t.toLowerCase();
      if (on(wholeS) ? tt === needle : tt.includes(needle)) hits.push({ si, r: p.r, c: p.c, a });
     }
    }
   };
   const go = d => {
    if (!hits) search();
    if (!hits.length) { count.textContent = q.value ? WT('결과 없음') : ''; return; }
    cur = (cur + d + hits.length) % hits.length;
    const x = hits[cur];
    if (x.si !== this.active) this.switchSheet(x.si);
    this.select(x.r, x.c);
    count.textContent = (cur + 1) + ' / ' + hits.length;
   };
   q.addEventListener('input', () => { hits = null; cur = -1; count.textContent = ''; });
   q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') close(); });
   const replaceIn = x => {
    const cell = this.sheets[x.si].cells[x.a]; if (!cell) return false;
    const src = String(isFormula(cell.v) ? (on(fxS) ? cell.v : null) : cell.v);
    if (src === 'null') return false;
    const re = new RegExp(q.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), on(caseS) ? 'g' : 'gi');
    const out = on(wholeS) ? rep.value : src.replace(re, rep.value);
    if (out === src) return false;
    const p = isFormula(out) ? { v: out } : parseInput(out);
    cell.v = p.v; return true;
   };
   const replaceOne = () => { if (!hits) search(); if (cur < 0) { go(1); return; } const x = hits[cur]; if (!x) return; this.record('book'); if (replaceIn(x)) this.after(); hits = null; search(); if (hits.length) { cur = Math.min(cur, hits.length - 1) - 1; go(1); } else count.textContent = WT('결과 없음'); };
   const replaceAll = () => { search(); if (!hits.length) { count.textContent = WT('결과 없음'); return; } this.record('book'); let n = 0; hits.forEach(x => { if (replaceIn(x)) n++; }); this.after(); hits = null; snackbar(WT('{0}개를 바꿨습니다.', n)); };
   const close = () => { panel.hidden = true; this.focus(); };
   panel.append(h('header', null, h('h3', { text: WT('찾기 및 바꾸기') }), iconButton('close', WT('닫기'), close)),
    h('div.scroll', null, h('div', { style: { display: 'grid', gap: '10px' } },
     h('div.field.compact', null, q), h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, count, h('span', { style: { flex: 1 } }), iconButton('chevron_up', WT('이전'), () => go(-1), 'sm'), iconButton('chevron_down', WT('다음'), () => go(1), 'sm')),
     caseRow, wholeRow, allRow, fxRow,
     replace ? h('div.field.compact', null, rep) : null,
     replace ? h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } }, button(WT('바꾸기'), { kind: 'tonal xs', onclick: replaceOne }), button(WT('모두 바꾸기'), { kind: 'filled xs', onclick: replaceAll })) : null)));
   root.WMotion.animate(panel, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
   setTimeout(() => q.focus(), 30);
  }

  // ---------- B1A7: borders, charts, conditional fmt, data validation, pivot, names, notes, print ----------
  borderMenuItems() {
   const setOuter = (st, col) => {
    this.record('sheet');
    const g = this.sel, sh = this.sh;
    for (let r = g.r0; r <= Math.min(g.r1, this.nRows - 1); r++) for (let c = g.c0; c <= Math.min(g.c1, this.nCols - 1); c++) {
     const sides = {};
     if (r === g.r0) sides.t = { style: st, color: col };
     if (r === g.r1) sides.b = { style: st, color: col };
     if (c === g.c0) sides.l = { style: st, color: col };
     if (c === g.c1) sides.r = { style: st, color: col };
     if (!Object.keys(sides).length) continue;
     const a = A(r, c), cell = sh.cells[a] || (sh.cells[a] = {});
     cell.s = Object.assign({}, cell.s, { borders: Object.assign({}, cell.s && cell.s.borders, sides) });
     delete cell.s.border;
    }
    this.after(true);
   };
   const setEdge = (edge, st, col) => {
    this.record('sheet');
    const g = this.sel, sh = this.sh;
    const rows = edge === 't' ? [g.r0] : edge === 'b' ? [g.r1] : range(g.r0, Math.min(g.r1, this.used.r + 1));
    const cols = edge === 'l' ? [g.c0] : edge === 'r' ? [g.c1] : range(g.c0, Math.min(g.c1, this.used.c + 1));
    for (const r of rows) for (const c of cols) {
     const a = A(r, c), cell = sh.cells[a] || (sh.cells[a] = {});
     cell.s = Object.assign({}, cell.s, { borders: Object.assign({}, cell.s && cell.s.borders, { [edge]: { style: st, color: col } }) });
     delete cell.s.border;
    }
    this.after(true);
   };
   return [
    { label: WT('모든 테두리'), run: () => this.applyStyle({ border: 1, borders: null }) },
    { label: WT('바깥쪽 테두리'), run: () => setOuter('thin', '000000') },
    { label: WT('굵은 바깥쪽 테두리'), run: () => setOuter('thick', '000000') },
    { label: WT('아래 이중 테두리'), run: () => setEdge('b', 'double', '000000') },
    '-',
    { label: WT('위쪽 테두리'), run: () => setEdge('t', 'thin', '000000') },
    { label: WT('아래쪽 테두리'), run: () => setEdge('b', 'thin', '000000') },
    { label: WT('왼쪽 테두리'), run: () => setEdge('l', 'thin', '000000') },
    { label: WT('오른쪽 테두리'), run: () => setEdge('r', 'thin', '000000') },
    '-',
    { label: WT('테두리 없음'), run: () => this.applyStyle({ border: null, borders: null }) },
    { label: WT('사용자 지정 테두리…'), run: () => this.customBorderDialog() }
   ];
  }
  async customBorderDialog() {
   const target = h('select', null, h('option', { value: 'all', text: WT('모든 면') }), h('option', { value: 'outer', text: WT('바깥쪽') }), h('option', { value: 't', text: WT('위') }), h('option', { value: 'b', text: WT('아래') }), h('option', { value: 'l', text: WT('왼쪽') }), h('option', { value: 'r', text: WT('오른쪽') }));
   const st = h('select', null, [['thin', WT('실선 (얇게)')], ['medium', WT('실선 (중간)')], ['thick', WT('실선 (굵게)')], ['dashed', WT('파선')], ['dotted', WT('점선')], ['double', WT('이중선')], ['none', WT('없음')]].map(([v, l]) => h('option', { value: v, text: l })));
   const col = h('input', { type: 'color', value: root.WPaper.INK.text, style: { width: '56px', height: '32px', border: '0', padding: '0' } });
   const ok = await dialog({ title: WT('테두리 설정'), size: 'narrow', body: h('div.stack', null, h('div.field', null, h('label', { text: WT('적용 위치') }), target), h('div.field', null, h('label', { text: WT('선 종류') }), st), h('div.row', null, h('span', { text: WT('색상') }), col)), actions: [{ label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }] });
   if (!ok) return;
   const hex = col.value.replace('#', '').toUpperCase();
   const side = st.value === 'none' ? null : { style: st.value, color: hex };
   this.record('sheet');
   const g = this.sel, sh = this.sh;
   for (let r = g.r0; r <= Math.min(g.r1, this.nRows - 1); r++) for (let c = g.c0; c <= Math.min(g.c1, this.nCols - 1); c++) {
    const a = A(r, c), cell = sh.cells[a] || (sh.cells[a] = {});
    const b = Object.assign({}, cell.s && cell.s.borders);
    if (target.value === 'all') { b.t = b.b = b.l = b.r = side; }
    else if (target.value === 'outer') { if (r === g.r0) b.t = side; if (r === g.r1) b.b = side; if (c === g.c0) b.l = side; if (c === g.c1) b.r = side; }
    else b[target.value] = side;
    for (const k in b) if (!b[k]) delete b[k];
    const ns = Object.assign({}, cell.s); delete ns.border;
    if (Object.keys(b).length) ns.borders = b; else delete ns.borders;
    if (Object.keys(ns).length) cell.s = ns; else delete cell.s;
   }
   this.after(true);
  }

  // charts
  async insertChart() {
   if (!root.WCharts) return snackbar(WT('차트 모듈을 불러오지 못했습니다.'));
   const g = this.dataRange();
   const typeSel = h('select', null, root.WCharts.TYPES.map(([v, l]) => h('option', { value: v, text: l })));
   const rngIn = h('input', { value: rangeStr(g), placeholder: 'A1:C6' });
   const titleIn = h('input', { placeholder: WT('차트 제목 (선택)') });
   const legCb = h('input', { type: 'checkbox', checked: true });
   const swCb = h('input', { type: 'checkbox' }), more = root.WCharts.options({}, typeSel);
   const ok = await dialog({
    title: WT('차트 삽입'), size: 'narrow',
    body: h('div.stack', null,
     h('div.field', null, h('label', { text: WT('차트 종류') }), typeSel),
     h('div.field', null, h('label', { text: WT('데이터 범위') }), rngIn),
     h('div.field', null, h('label', { text: WT('제목') }), titleIn), more.field,
     h('div.sh-checks', null, h('label', null, legCb, h('span', { text: WT('범례 표시') })), h('label', null, swCb, h('span', { text: WT('행/열 전환') })), more.checks)),
    actions: [{ label: WT('취소'), value: false }, { label: WT('삽입'), value: true, default: true }]
   });
   if (!ok) return;
   const rng = rngIn.value.trim().toUpperCase();
   if (!parseRange(rng)) return snackbar(WT('유효한 범위를 입력하세요. (예: A1:C6)'));
   this.record('sheet');
   this.sh.charts = this.sh.charts || [];
   const n = this.sh.charts.length;
   const ch = { id: 'ch' + Date.now().toString(36), type: typeSel.value, range: rng, title: titleIn.value.trim(), legend: legCb.checked, switchRC: swCb.checked, x: this.HW - this.GW + 40 + n * 24, y: this.HH - this.GH + 40 + n * 24, w: 420, h: 260 };
   more.write(ch); this.sh.charts.push(ch);
   this.after(true);
  }
  renderCharts() {
   if (!this.chartsLayer || !root.WCharts) return;
   if (this._draggingChart) return;
   const charts = this.sh.charts || [];
   const dark = this.colors().dark;
   this.chartsLayer.innerHTML = '';
   charts.forEach(ch => {
    const el = h('div.sh-chart', { 'data-cid': ch.id, style: { left: (ch.x + this.GW - this.scroller.scrollLeft) + 'px', top: (ch.y + this.GH - this.scroller.scrollTop) + 'px', width: ch.w + 'px', height: ch.h + 'px' } });
    el.innerHTML = root.WCharts.renderSvg(ch, this.book, this.active, dark);
    const tools = h('div.ch-tools', null,
     iconButton('edit', WT('차트 편집'), () => this.editChartPanel(ch), 'sm'),
     iconButton('delete', WT('차트 삭제'), () => { this.record('sheet'); this.sh.charts = this.sh.charts.filter(x => x.id !== ch.id); this.after(true); }, 'sm'));
    const rs = h('div.ch-rs', { title: WT('크기 조절') });
    el.append(tools, rs);
    el.addEventListener('pointerdown', e => {
     if (e.target.closest('.ch-tools') || e.target.closest('.ch-rs')) return;
     e.stopPropagation();
     this._draggingChart = true;
     const sx = e.clientX, sy = e.clientY, ox = ch.x, oy = ch.y;
     el.setPointerCapture(e.pointerId);
     const mv = ev => { ch.x = Math.max(this.HW - this.GW, Math.round(ox + ev.clientX - sx)); ch.y = Math.max(this.HH - this.GH, Math.round(oy + ev.clientY - sy)); el.style.left = (ch.x + this.GW - this.scroller.scrollLeft) + 'px'; el.style.top = (ch.y - this.scroller.scrollTop) + 'px'; };
     const up = () => { this._draggingChart = false; el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); this.ctx.changed(); };
     el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
    });
    rs.addEventListener('pointerdown', e => {
     e.stopPropagation();
     this._draggingChart = true;
     const sx = e.clientX, sy = e.clientY, ow = ch.w, oh = ch.h;
     rs.setPointerCapture(e.pointerId);
     const mv = ev => { ch.w = Math.max(220, Math.round(ow + ev.clientX - sx)); ch.h = Math.max(160, Math.round(oh + ev.clientY - sy)); el.style.width = ch.w + 'px'; el.style.height = ch.h + 'px'; };
     const up = () => { this._draggingChart = false; rs.removeEventListener('pointermove', mv); rs.removeEventListener('pointerup', up); this.ctx.changed(); this.renderCharts(); };
     rs.addEventListener('pointermove', mv); rs.addEventListener('pointerup', up);
    });
    this.chartsLayer.append(el);
   });
  }
  editChartPanel(ch) {
   const panel = this.side;
   panel.hidden = false; panel.innerHTML = '';
   const typeSel = h('select', null, root.WCharts.TYPES.map(([v, l]) => h('option', { value: v, text: l, selected: ch.type === v || null })));
   const rngIn = h('input', { value: ch.range || '' });
   const titleIn = h('input', { value: ch.title || '' });
   const legCb = h('input', { type: 'checkbox', checked: ch.legend !== false || null });
   const swCb = h('input', { type: 'checkbox', checked: !!ch.switchRC || null });
   const more = root.WCharts.options(ch, typeSel), apply = () => { this.record('sheet'); more.write(ch); ch.type = typeSel.value; ch.range = rngIn.value.trim().toUpperCase() || ch.range; ch.title = titleIn.value; ch.legend = legCb.checked; ch.switchRC = swCb.checked; this.after(true); };
   panel.append(
    h('header', null, h('h3', { text: WT('차트 편집') }), iconButton('close', WT('닫기'), () => { panel.hidden = true; this.focus(); })),
    h('div.scroll', null, h('div.stack', null,
     h('div.field', null, h('label', { text: WT('종류') }), typeSel),
     h('div.field', null, h('label', { text: WT('데이터 범위') }), rngIn),
     h('div.field', null, h('label', { text: WT('제목') }), titleIn), more.field,
     h('div.sh-checks', null, h('label', null, legCb, h('span', { text: WT('범례 표시') })), h('label', null, swCb, h('span', { text: WT('행/열 전환') })), more.checks),
     h('div.row', { style: { justifyContent: 'flex-end', gap: '8px' } },
      button(WT('삭제'), { kind: 'text xs', onclick: () => { this.record('sheet'); this.sh.charts = this.sh.charts.filter(x => x.id !== ch.id); panel.hidden = true; this.after(true); } }),
      button(WT('적용'), { kind: 'filled xs', onclick: apply })))));
  }

  // conditional formatting
  computeCfMeta() { return root.WCondFmt.meta(this); }
  evalCf(r, c, v, meta) { return root.WCondFmt.look(this, r, c, v, meta); }
  cfPanel() { root.WCondFmt.panel(this); }

  // data validation
  findDv(r, c) {
   const dvs = this.sh.dv; if (!dvs || !dvs.length) return null;
   for (const dv of dvs) { const g = parseRange(dv.range); if (g && r >= g.r0 && r <= g.r1 && c >= g.c0 && c <= g.c1) return dv.src ? Object.assign({}, dv, { list: root.WXlCompat.choices(this.book, this.active, dv) }) : dv; }
   return null;
  }
  // checkbox cells: TRUE / FALSE values drawn as a box, saved as a TRUE,FALSE list so other apps keep them
  isCheck(r, c) { const d = this.findDv(r, c); return !!d && d.type === 'check'; }
  checkBox(rc, s) { const w = Math.max(8, Math.min(16 * this.zoom, rc.h - 4, rc.w - 4)), al = s && s.align; return { x: al === 'left' ? rc.x + 5 : al === 'right' ? rc.x + rc.w - w - 5 : rc.x + (rc.w - w) / 2, y: rc.y + (rc.h - w) / 2, w }; }
  paintCheck(ctx, P, v, rc) {
   const b = this.checkBox(rc, v.s), w = b.w;
   ctx.save(); ctx.beginPath(); ctx.roundRect(b.x + 1, b.y + 1, w - 2, w - 2, w * .16);
   if (v.val) {
    ctx.fillStyle = P.primary; ctx.fill(); ctx.strokeStyle = P.dark ? '#062e6f' : '#fff'; ctx.lineWidth = Math.max(1.5, w * .13); ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(b.x + w * .27, b.y + w * .52); ctx.lineTo(b.x + w * .43, b.y + w * .68); ctx.lineTo(b.x + w * .74, b.y + w * .34); ctx.stroke();
   } else { ctx.strokeStyle = P.dark ? root.WPaper.INK.axis : root.WPaper.INK.sub; ctx.lineWidth = Math.max(1.2, w * .1); ctx.stroke(); }
   ctx.restore();
  }
  toggleChecks() {
   if (this.readOnlyCell()) return;
   const list = []; const s = this.sel;
   for (let r = s.r0; r <= Math.min(s.r1, Math.max(this.used.r, s.r)); r++) for (let c = s.c0; c <= Math.min(s.c1, Math.max(this.used.c, s.c)); c++) if (this.isCheck(r, c)) { const x = this.sh.cells[A(r, c)]; if (!x || !isFormula(x.v)) list.push([r, c]); }
   if (!list.length) return;
   const cur = this.sh.cells[A(s.r, s.c)], to = !(cur && cur.v === true);
   this.record('sheet');
   for (const [r, c] of list) this.sh.cells[A(r, c)] = Object.assign({}, this.sh.cells[A(r, c)], { v: to });
   this.after(true);
  }
  selChecked() { const s = this.sel; return this.isCheck(s.r0, s.c0) && this.isCheck(s.r1, s.c1); }
  setChecks(on) {
   if (this.readOnlyCell()) return;
   const s = this.sel, g = { r0: s.r0, c0: s.c0, r1: s.r1 >= this.nRows - 1 ? Math.max(this.used.r, s.r0) : s.r1, c1: s.c1 >= this.nCols - 1 ? Math.max(this.used.c, s.c0) : s.c1 };
   this.record('sheet');
   // cut the selection out of the rules that are already there
   const left = [];
   for (const d of this.sh.dv || []) {
    const q = parseRange(d.range);
    if (!q || q.r1 < g.r0 || q.r0 > g.r1 || q.c1 < g.c0 || q.c0 > g.c1 || (!on && d.type !== 'check')) { left.push(d); continue; }
    const r0 = Math.max(q.r0, g.r0), r1 = Math.min(q.r1, g.r1);
    for (const p of [{ r0: q.r0, r1: g.r0 - 1, c0: q.c0, c1: q.c1 }, { r0: g.r1 + 1, r1: q.r1, c0: q.c0, c1: q.c1 }, { r0, r1, c0: q.c0, c1: g.c0 - 1 }, { r0, r1, c0: g.c1 + 1, c1: q.c1 }]) if (p.r0 <= p.r1 && p.c0 <= p.c1) left.push(Object.assign({}, d, { range: rangeStr(p) }));
   }
   if (on) left.push({ range: rangeStr(g), type: 'check' });
   if (left.length) this.sh.dv = left; else delete this.sh.dv;
   for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) {
    const a = A(r, c), x = this.sh.cells[a], empty = !x || x.v == null || x.v === '';
    if (on && empty) this.sh.cells[a] = Object.assign({}, x, { v: false });
    else if (!on && x && typeof x.v === 'boolean') { if (x.s) this.sh.cells[a] = { s: x.s }; else delete this.sh.cells[a]; }
   }
   this.after();
  }
  placeDvBtn() {
   if (!this.dvBtn) return;
   const dv = !this.editing ? this.findDv(this.sel.r, this.sel.c) : null;
   if (!dv || dv.type !== 'list' || !dv.list || !dv.list.length) { this.dvBtn.hidden = true; return; }
   const rc = this.cellRect(this.sel.r, this.sel.c);
   if (rc.x < this.HW || rc.y < this.HH || rc.x > this.W || rc.y > this.H) { this.dvBtn.hidden = true; return; }
   this.dvBtn.hidden = false;
   this.dvBtn.style.left = Math.min(this.W - 22, rc.x + rc.w - 22) + 'px';
   this.dvBtn.style.top = (rc.y + Math.max(0, (rc.h - 20) / 2)) + 'px';
   this.dvBtn.onclick = () => {
    const cur = this.sh.cells[A(this.sel.r, this.sel.c)];
    menu(this.dvBtn, dv.list.map(v => ({ label: v, check: cur && String(cur.v) === v, value: v }))).then(v => {
     if (v != null) { this.record('sheet'); this.writeInput(this.sel.r, this.sel.c, v); this.after(); }
    });
   };
  }
  checkDv(r, c, text) {
   const dv = this.findDv(r, c);
   if (!dv || text === '' || isFormula(text)) return true;
   if (dv.type === 'check') { if (/^(true|false)$/i.test(text)) return true; snackbar(WT('체크박스 칸입니다. 빈칸 키나 클릭으로 바꾸세요.')); return false; }
   if (dv.type === 'list' && dv.list && dv.list.length && !dv.list.includes(text)) {
    snackbar(WT('목록에 있는 값만 입력할 수 있습니다: {0}', dv.list.join(', ')));
    return false;
   }
   if (dv.type === 'whole' || dv.type === 'decimal') {
    const n = Number(String(text).replace(/,/g, ''));
    if (isNaN(n) || (dv.type === 'whole' && !Number.isInteger(n))) { snackbar(dv.type === 'whole' ? WT('정수를 입력하세요.') : WT('숫자를 입력하세요.')); return false; }
    if (dv.min !== '' && dv.min != null && n < +dv.min) { snackbar(WT('최솟값은 {0} 입니다.', dv.min)); return false; }
    if (dv.max !== '' && dv.max != null && n > +dv.max) { snackbar(WT('최댓값은 {0} 입니다.', dv.max)); return false; }
   }
   return true;
  }
  async dvDialog() {
   const cur = this.findDv(this.sel.r, this.sel.c);
   const rngIn = h('input', { value: (cur && cur.range) || rangeStr(this.sel) });
   const typeSel = h('select', null, [['list', WT('드롭다운 목록')], ['whole', WT('정수 범위')], ['decimal', WT('실수 범위')], ['none', WT('규칙 삭제')]].map(([v, l]) => h('option', { value: v, text: l, selected: (cur && cur.type === v) || null })));
   const listIn = h('input', { value: cur && cur.src ? '=' + String(cur.src).replace(/^=/, '') : cur && cur.list ? cur.list.join(', ') : '', placeholder: WT('예: 대기, 진행중, 완료 또는 =A2:A20') });
   const minIn = h('input', { value: (cur && cur.min) || '', placeholder: WT('최솟값') });
   const maxIn = h('input', { value: (cur && cur.max) || '', placeholder: WT('최댓값') });
   const ok = await dialog({
    title: WT('데이터 유효성 검사'), size: 'narrow',
    body: h('div.stack', null,
     h('div.field', null, h('label', { text: WT('범위') }), rngIn),
     h('div.field', null, h('label', { text: WT('기준') }), typeSel),
     h('div.field', null, h('label', { text: WT('목록 항목 (쉼표로 구분하거나 =범위)') }), listIn),
     h('div.field', null, h('label', { text: WT('최솟값') }), minIn),
     h('div.field', null, h('label', { text: WT('최댓값') }), maxIn)),
    actions: [{ label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }]
   });
   if (!ok) return;
   const rng = rngIn.value.trim().toUpperCase();
   if (!parseRange(rng)) return snackbar(WT('유효한 범위를 입력하세요.'));
   let src = typeSel.value === 'list' && /^\s*=/.test(listIn.value) ? listIn.value.trim().slice(1).trim() : '';
   if (src && this.names[src] == null) { const m = /^((?:'(?:[^']|'')+'|[^'!]+)!)?(\$?[A-Z]{1,3}\$?\d+)(?::(\$?[A-Z]{1,3}\$?\d+))?$/i.exec(src); if (!m || m[1] && this.book.sheetIndex(m[1].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'")) < 0) return snackbar(WT('목록이 있는 범위를 =A2:A20 또는 =시트2!A2:A20처럼 적어 주세요.')); src = (m[1] || '') + [m[2], m[3]].filter(Boolean).map(x => x.toUpperCase().replace(/\$/g, '').replace(/([A-Z]+)(\d+)/, '$$$1$$$2')).join(':'); }
   this.record('sheet');
   this.sh.dv = (this.sh.dv || []).filter(d => d.range !== rng);
   if (src) this.sh.dv.push({ range: rng, type: 'list', list: [], src });
   else if (typeSel.value === 'list') {
    const items = listIn.value.split(',').map(s => s.trim()).filter(Boolean);
    if (items.length) this.sh.dv.push({ range: rng, type: 'list', list: items });
   } else if (typeSel.value === 'whole' || typeSel.value === 'decimal') {
    this.sh.dv.push({ range: rng, type: typeSel.value, min: minIn.value.trim(), max: maxIn.value.trim() });
   }
   this.after(true);
  }

  // pivot summary generator (live SUMIFS/COUNTIFS/AVERAGEIFS/MAXIFS/MINIFS sheet)
  async pivotDialog() {
   const g = this.dataRange();
   if (g.r1 <= g.r0) return snackbar(WT('피벗 요약을 만들 데이터 범위를 선택하세요.'));
   const headers = range(g.c0, g.c1).map(c => { const x = this.sh.cells[A(g.r0, c)]; return [c, x && x.v != null ? String(x.v) : WT('열 {0}', FM.colName(c))]; });
   const rowSel = h('select', null, headers.map(([c, l]) => h('option', { value: c, text: l })));
   const valSel = h('select', null, headers.map(([c, l], i) => h('option', { value: c, text: l, selected: i === headers.length - 1 || null })));
   const fnSel = h('select', null, [['SUMIFS', WT('합계 (SUM)')], ['COUNTIFS', WT('개수 (COUNT)')], ['AVERAGEIFS', WT('평균 (AVERAGE)')], ['MAXIFS', WT('최대 (MAX)')], ['MINIFS', WT('최소 (MIN)')]].map(([v, l]) => h('option', { value: v, text: l })));
   const ok = await dialog({
    title: WT('피벗 요약 시트 생성'), size: 'narrow',
    body: h('div.stack', null,
     h('div.t-body-s.muted', { text: WT('데이터 범위: {0}', rangeStr(g)) }),
     h('div.field', null, h('label', { text: WT('행 기준 열') }), rowSel),
     h('div.field', null, h('label', { text: WT('값 열') }), valSel),
     h('div.field', null, h('label', { text: WT('집계 방식') }), fnSel)),
    actions: [{ label: WT('취소'), value: false }, { label: WT('생성'), value: true, default: true }]
   });
   if (!ok) return;
   const rc = +rowSel.value, vc = +valSel.value, fn = fnSel.value;
   const srcName = /^[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*$/.test(this.sh.name) ? this.sh.name : "'" + this.sh.name.replace(/'/g, "''") + "'";
   const uniq = [];
   const seen = new Set();
   for (let r = g.r0 + 1; r <= g.r1; r++) {
    const x = this.sh.cells[A(r, rc)]; if (!x || x.v == null || x.v === '') continue;
    const key = String(this.book.value(this.active, A(r, rc)));
    if (!seen.has(key)) { seen.add(key); uniq.push(key); }
   }
   const rColRef = srcName + '!$' + FM.colName(rc) + '$' + (g.r0 + 2) + ':$' + FM.colName(rc) + '$' + (g.r1 + 1);
   const vColRef = srcName + '!$' + FM.colName(vc) + '$' + (g.r0 + 2) + ':$' + FM.colName(vc) + '$' + (g.r1 + 1);
   const rowLabel = (headers.find(x => x[0] === rc) || [0, WT('항목')])[1];
   const valLabel = (headers.find(x => x[0] === vc) || [0, WT('값')])[1];
   const cells = {
    A1: { v: rowLabel, s: { b: 1, bg: 'E8F0FE' } },
    B1: { v: valLabel + ' (' + fn.replace('IFS', '') + ')', s: { b: 1, bg: 'E8F0FE' } }
   };
   uniq.forEach((k, i) => {
    const rr = i + 2;
    cells['A' + rr] = { v: k };
    const f = fn === 'COUNTIFS' ? `=COUNTIFS(${rColRef},A${rr})` : `=${fn}(${vColRef},${rColRef},A${rr})`;
    cells['B' + rr] = { v: f, s: { fmt: '#,##0.##' } };
   });
   const endR = uniq.length + 1;
   cells['A' + (endR + 1)] = { v: WT('합계'), s: { b: 1, bg: 'F1F3F4' } };
   cells['B' + (endR + 1)] = { v: `=SUM(B2:B${endR})`, s: { b: 1, bg: 'F1F3F4', fmt: '#,##0.##' } };
   this.record('book');
   this.sheets.push({ name: this.uniqueName(WT('피벗')), cells, cols: { A: 160, B: 140 }, rows: {}, merges: [] });
   this.after(true); this.renderTabs(); this.switchSheet(this.sheets.length - 1);
  }

  // ---------- subtotals ----------
  subtotalRows(g) {
   return range(g.r0 + 1, g.r1).filter(r => range(g.c0, g.c1).some(c => { const x = this.sh.cells[A(r, c)]; return x && typeof x.v === 'string' && /^=SUBTOTAL\(/i.test(x.v); }));
  }
  async subtotalDialog() {
   if (this.readOnlyCell()) return;
   const g = this.dataRange();
   if (g.r1 - g.r0 < 2 || g.c1 === g.c0) { snackbar(WT('머리글이 있는 표 안의 셀을 고른 뒤 다시 눌러 주세요.')); return; }
   const cols = range(g.c0, g.c1), old = this.subtotalRows(g);
   const name = c => { const x = this.sh.cells[A(g.r0, c)]; return x && x.v != null && x.v !== '' ? String(this.book.display(this.active, A(g.r0, c))) : WT('열 {0}', FM.colName(c)); };
   const isNum = c => { let n = 0, all = 0; for (let r = g.r0 + 1; r <= g.r1; r++) { const a = A(r, c), x = this.sh.cells[a]; if (x && x.v != null && x.v !== '') { all++; if (typeof this.book.value(this.active, a) === 'number') n++; } } return all > 0 && n / all > .6; };
   const by = h('select', null, cols.map(c => h('option', { value: c, text: name(c), selected: c === (isNum(this.sel.c) ? cols.find(x => !isNum(x)) : this.sel.c) || null })));
   const fn = h('select', null, [[9, WT('합계')], [1, WT('평균')], [3, WT('개수')], [4, WT('최댓값')], [5, WT('최솟값')]].map(([v, l]) => h('option', { value: v, text: l })));
   const checks = cols.map(c => { const i = h('input', { type: 'checkbox', checked: isNum(c) || null }); i.col = c; return i; });
   const ask = async () => dialog({
    title: WT('부분합'), size: 'narrow',
    body: h('div.stack', null,
     h('div.t-body-s.muted', { text: WT('범위 {0}{1}', rangeStr(g), old.length ? WT(' · 이미 있는 부분합은 새로 바뀝니다') : '') }),
     h('div.field', null, h('label', { text: WT('그룹으로 묶을 열') }), by),
     h('div.field', null, h('label', { text: WT('계산 방식') }), fn),
     h('div', null, h('div.t-label-l', { text: WT('계산할 열'), style: { marginBottom: '6px' } }), h('div.sh-checks', null, checks.map(i => h('label', null, i, h('span', { text: name(i.col) })))))),
    actions: [old.length ? { label: WT('부분합 지우기'), value: 'clear' } : null, { label: WT('취소'), value: false }, { label: WT('만들기'), value: true, default: true }].filter(Boolean)
   });
   const ok = await ask();
   if (!ok) return;
   const vals = checks.filter(i => i.checked && i.col !== +by.value).map(i => i.col);
   if (ok !== 'clear' && !vals.length) { snackbar(WT('계산할 열을 하나 이상 골라 주세요.')); return; }
   this.record('book');
   this.removeSubtotals(g, old);
   if (ok === 'clear') { this.after(); snackbar(WT('부분합을 지웠습니다.'), { action: WT('실행 취소'), onAction: () => this.undo() }); return; }
   const n = this.addSubtotals(g, +by.value, +fn.value, vals);
   snackbar(WT('{0}개 그룹의 부분합을 만들었습니다.', n), { action: WT('실행 취소'), onAction: () => this.undo() });
  }
  removeSubtotals(g, rows) {
   for (const r of rows.slice().reverse()) { this.insert('row', r, -1, true); g.r1--; }
   if (rows.length) for (let r = g.r0; r <= g.r1; r++) if (this.sh.rows && this.sh.rows[r + 1] === 0) delete this.sh.rows[r + 1];
   if (rows.length) root.WOutline.clear(this.sh, 'row', g.r0, g.r1); this.book.sheets = this.sheets; this.book.invalidate();
  }
  addSubtotals(g, by, fn, vals) {
   const sh = this.sh, label = { 1: WT('평균'), 3: WT('개수'), 4: WT('최댓값'), 5: WT('최솟값'), 9: WT('합계') }[fn];
   // groups must be together: sort only when they are not
   const key = r => { const x = sh.cells[A(r, by)]; return x && x.v != null ? this.book.display(this.active, A(r, by)) : ''; };
   const keys = () => range(g.r0 + 1, g.r1).map(key);
   const seen = new Set(); let prev = null, mixed = false;
   for (const k of keys()) { if (k !== prev && seen.has(k)) mixed = true; seen.add(k); prev = k; }
   if (mixed) { this.sortRange(g, by, false, true); this.history.pop(); }
   const list = keys(), groups = [];
   list.forEach((k, i) => { const r = g.r0 + 1 + i, last = groups[groups.length - 1]; if (last && last.k === k) last.r1 = r; else groups.push({ k, r0: r, r1: r }); });
   const row = (at, title, r0, r1, bg) => {
    for (const c of range(g.c0, g.c1)) sh.cells[A(at, c)] = { v: '', s: { b: true, bg } };
    const cell = sh.cells[A(at, by)]; cell.v = title;
    for (const c of vals) { const src = sh.cells[A(r1, c)], f = src && src.s && src.s.fmt; const x = sh.cells[A(at, c)]; x.v = '=SUBTOTAL(' + fn + ',' + A(r0, c) + ':' + A(r1, c) + ')'; if (f && fn !== 3) x.s.fmt = f; else if (fn === 1) x.s.fmt = '#,##0.##'; }
   };
   const end = g.r1 + 1;
   this.insert('row', end, 1, true);
   for (const q of groups.slice().reverse()) { this.insert('row', q.r1 + 1, 1, true); row(q.r1 + 1, (q.k || WT('(빈 값)')) + ' ' + label, q.r0, q.r1, 'EDE7F6'); }
   const total = end + groups.length;
   row(total, WT('전체 {0}', label), g.r0 + 1, total - 1, 'D7CCEE');
   // the lines of each group can be folded away; groups made by hand are left alone
   const own = Object.keys(root.WOutline.levels(sh, 'row')).some(k => k - 1 > g.r0 && k - 1 <= total); if (!own) { const o = sh.outline = sh.outline || {}, subs = new Set(groups.map((q, i) => q.r1 + 1 + i)); o.row = o.row || {}; for (let r = g.r0 + 1; r < total; r++) o.row[r + 1] = subs.has(r) ? 1 : 2; }
   this.after();
   this.select(g.r0, by);
   return groups.length;
  }
  // show only the subtotal rows, or everything again
  collapseSubtotals() {
   const g = this.dataRange(), subs = new Set(this.subtotalRows(g));
   if (!subs.size) { snackbar(WT('부분합이 있는 표 안의 셀을 고른 뒤 다시 눌러 주세요.')); return; }
   const rows = range(g.r0 + 1, g.r1).filter(r => !subs.has(r));
   this.record('sheet');
   const sh = this.sh; sh.rows = sh.rows || {};
   const hide = rows.some(r => sh.rows[r + 1] !== 0);
   if (rows.every(r => root.WOutline.levels(sh, 'row')[r + 1])) { root.WOutline.show(sh, 'row', hide ? 2 : 9); this.after(); if (hide) this.select(g.r0, this.sel.c); return; }
   rows.forEach(r => { if (hide) sh.rows[r + 1] = 0; else delete sh.rows[r + 1]; });
   this.after();
   if (hide) this.select(g.r0, this.sel.c);
  }

  // named ranges manager
  namesDialog() {
   const panel = this.side;
   panel.hidden = false; panel.innerHTML = '';
   const nmIn = h('input', { placeholder: WT('이름 (예: 매출합계)') });
   const rngIn = h('input', { value: this.sh.name + '!' + rangeStr(this.sel) });
   const list = h('div.stack', { style: { gap: '6px' } });
   const render = () => {
    list.innerHTML = '';
    const keys = Object.keys(this.names || {});
    if (!keys.length) list.append(h('div.t-body-s.muted', { text: WT('정의된 이름이 없습니다.') }));
    keys.forEach(k => {
     list.append(h('div.row', { style: { justifyContent: 'space-between', padding: '6px 8px', background: 'var(--surface-container)', borderRadius: '10px' } },
      h('div', null, h('div.t-body-s', { style: { fontWeight: 600 }, text: k }), h('div.t-body-s.muted', { text: this.names[k] })),
      iconButton('delete', WT('이름 삭제'), () => { this.record('book'); delete this.names[k]; this.book.names = this.names; this.after(true); render(); }, 'sm')));
    });
   };
   const add = () => {
    const nm = nmIn.value.trim();
    if (!nm || !/^[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*$/.test(nm)) return snackbar(WT('유효한 이름을 입력하세요.'));
    this.record('book');
    this.names = this.names || {};
    this.names[nm] = rngIn.value.trim();
    this.book.names = this.names;
    nmIn.value = '';
    this.after(true); render();
   };
   render();
   panel.append(
    h('header', null, h('h3', { text: WT('이름 관리자') }), iconButton('close', WT('닫기'), () => { panel.hidden = true; this.focus(); })),
    h('div.scroll', null, h('div.stack', null,
     h('div.field', null, h('label', { text: WT('이름') }), nmIn),
     h('div.field', null, h('label', { text: WT('참조 범위') }), rngIn),
     button(WT('이름 추가'), { kind: 'filled xs', onclick: add }),
     list)));
  }

  // print setup
  async printSetupDialog() {
   const p = Object.assign({ orient: 'portrait', fitW: 0, fitH: 0, area: '', gridlines: false }, this.sh.print);
   const orient = h('select', null, h('option', { value: 'portrait', text: WT('세로'), selected: p.orient === 'portrait' || null }), h('option', { value: 'landscape', text: WT('가로'), selected: p.orient === 'landscape' || null }));
   const fitW = h('input', { type: 'number', min: '0', max: '10', value: String(p.fitW || 0) });
   const fitH = h('input', { type: 'number', min: '0', max: '10', value: String(p.fitH || 0) });
   const area = h('input', { value: p.area || '', placeholder: WT('비우면 전체 시트 (예: A1:F20)') });
   const gl = h('input', { type: 'checkbox', checked: !!p.gridlines || null });
   const ok = await dialog({
    title: WT('인쇄 설정'), size: 'narrow',
    body: h('div.stack', null,
     h('div.field', null, h('label', { text: WT('용지 방향') }), orient),
     h('div.field', null, h('label', { text: WT('인쇄 영역') }), area),
     h('div.field', null, h('label', { text: WT('가로 맞춤 페이지 수 (0=자동)') }), fitW),
     h('div.field', null, h('label', { text: WT('세로 맞춤 페이지 수 (0=자동)') }), fitH),
     h('label.row', null, gl, h('span', { text: WT('인쇄 시 눈금선 표시') }))),
    actions: [{ label: WT('취소'), value: false }, { label: WT('저장'), value: true, default: true }]
   });
   if (!ok) return;
   this.record('sheet');
   this.sh.print = { orient: orient.value, fitW: Math.max(0, +fitW.value || 0), fitH: Math.max(0, +fitH.value || 0), area: area.value.trim().toUpperCase(), gridlines: gl.checked };
   this.after(true);
  }

  // cell note
  async editNote() {
   const a = A(this.sel.r, this.sel.c);
   const cell = this.sh.cells[a];
   const val = await prompt(WT('셀 메모 ({0})', a), (cell && cell.note) || '', { label: WT('메모 내용 (비우면 삭제)') });
   if (val == null) return;
   this.record('sheet');
   if (!val.trim()) { if (cell) { delete cell.note; if (cell.v == null && !cell.s) delete this.sh.cells[a]; } }
   else { this.sh.cells[a] = cell || {}; this.sh.cells[a].note = val.trim(); }
   this.after(true);
  }

  // ---------- B1A8: sparklines, goal seek, formula view, trace, hide/unhide, tab color, protect, paste special, table style ----------
  sparkVals(rngStr) {
   const g = parseRange(rngStr); if (!g) return [];
   const out = [];
   for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) {
    const v = this.book.value(this.active, A(r, c));
    if (typeof v === 'number' && isFinite(v)) out.push(v);
   }
   return out;
  }
  paintSpark(ctx, sp, rc, P) {
   const vals = this.sparkVals(sp.range);
   if (!vals.length) return;
   const pad = 3 * this.zoom, x0 = rc.x + pad, y0 = rc.y + pad, w = Math.max(4, rc.w - pad * 2), hh = Math.max(4, rc.h - pad * 2);
   const col = '#' + String(sp.color || (P.primary || '0B57D0')).replace('#', '');
   ctx.save();
   if (sp.type === 'col' || sp.type === 'winloss') {
    const n = vals.length, gap = Math.max(1, w * 0.08 / n), bw = Math.max(1, (w - gap * (n - 1)) / n);
    const mn = sp.type === 'winloss' ? -1 : Math.min(0, ...vals);
    const mx = sp.type === 'winloss' ? 1 : Math.max(0, ...vals);
    const span = (mx - mn) || 1;
    const zy = y0 + hh - ((0 - mn) / span) * hh;
    vals.forEach((v, i) => {
     const vv = sp.type === 'winloss' ? (v > 0 ? 1 : v < 0 ? -1 : 0) : v;
     const y = y0 + hh - ((vv - mn) / span) * hh;
     ctx.fillStyle = vv < 0 ? root.WPaper.INK.red : col;
     const top = Math.min(y, zy), bh = Math.max(1.5, Math.abs(zy - y));
     ctx.fillRect(x0 + i * (bw + gap), top, bw, bh);
    });
   } else {
    const mn = Math.min(...vals), mx = Math.max(...vals), span = (mx - mn) || 1;
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.4, 1.5 * this.zoom); ctx.beginPath();
    vals.forEach((v, i) => {
     const x = vals.length === 1 ? x0 + w / 2 : x0 + (i / (vals.length - 1)) * w;
     const y = y0 + hh - ((v - mn) / span) * hh;
     if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    const lx = x0 + w, ly = y0 + hh - ((vals[vals.length - 1] - mn) / span) * hh;
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(lx, ly, Math.max(2, 2.2 * this.zoom), 0, Math.PI * 2); ctx.fill();
   }
   ctx.restore();
  }
  sparkSvg(sp) {
   const vals = this.sparkVals(sp.range);
   if (!vals.length) return '';
   const w = 96, hh = 18, pad = 2, iw = w - pad * 2, ih = hh - pad * 2;
   const col = '#' + String(sp.color || '0B57D0').replace('#', '');
   if (sp.type === 'col' || sp.type === 'winloss') {
    const n = vals.length, bw = Math.max(2, (iw - (n - 1)) / n);
    const mn = sp.type === 'winloss' ? -1 : Math.min(0, ...vals);
    const mx = sp.type === 'winloss' ? 1 : Math.max(0, ...vals);
    const span = (mx - mn) || 1, zy = pad + ih - ((0 - mn) / span) * ih;
    return `<svg viewBox="0 0 ${w} ${hh}" width="${w}" height="${hh}">` + vals.map((v, i) => {
     const vv = sp.type === 'winloss' ? (v > 0 ? 1 : v < 0 ? -1 : 0) : v;
     const y = pad + ih - ((vv - mn) / span) * ih;
     return `<rect x="${(pad + i * (bw + 1)).toFixed(1)}" y="${Math.min(y, zy).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(zy - y)).toFixed(1)}" fill="${vv < 0 ? root.WPaper.INK.red : col}"/>`;
    }).join('') + '</svg>';
   }
   const mn = Math.min(...vals), mx = Math.max(...vals), span = (mx - mn) || 1;
   const pts = vals.map((v, i) => `${(vals.length === 1 ? pad + iw / 2 : pad + (i / (vals.length - 1)) * iw).toFixed(1)},${(pad + ih - ((v - mn) / span) * ih).toFixed(1)}`).join(' ');
   return `<svg viewBox="0 0 ${w} ${hh}" width="${w}" height="${hh}"><polyline fill="none" stroke="${col}" stroke-width="1.5" points="${pts}"/></svg>`;
  }
  async insertSparkline() {
   if (this.readOnlyCell()) return;
   const defRange = (this.sel.r0 !== this.sel.r1 || this.sel.c0 !== this.sel.c1) ? rangeStr(this.sel) : 'A1:E1';
   const cur = this.sh.cells[A(this.sel.r, this.sel.c)];
   const sp0 = (cur && cur.spark) || {};
   const rngIn = h('input', { value: sp0.range || defRange, placeholder: WT('예: B2:F2') });
   const typeSel = h('select', null, [['line', WT('선형')], ['col', WT('세로 막대')], ['winloss', WT('승패')]].map(([v, l]) => h('option', { value: v, text: l, selected: (sp0.type || 'line') === v || null })));
   const colIn = h('input', { type: 'color', value: '#' + (sp0.color || '0B57D0'), style: { width: '56px', height: '32px', border: '0', padding: '0' } });
   const targetIn = h('input', { value: A(this.sel.r, this.sel.c), placeholder: WT('예: G2') });
   const ok = await dialog({
    title: WT('스파크라인 삽입'), size: 'narrow',
    body: h('div.stack', null,
     h('div.field', null, h('label', { text: WT('데이터 범위') }), rngIn),
     h('div.field', null, h('label', { text: WT('표시할 셀') }), targetIn),
     h('div.field', null, h('label', { text: WT('종류') }), typeSel),
     h('div.row', null, h('span', { text: WT('색상') }), colIn)),
    actions: sp0.range ? [{ label: WT('삭제'), value: 'del' }, { label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }] : [{ label: WT('취소'), value: false }, { label: WT('삽입'), value: true, default: true }]
   });
   if (!ok) return;
   const tAddr = targetIn.value.trim().toUpperCase();
   if (!FM.parseAddr(tAddr)) return snackbar(WT('유효한 대상 셀을 입력하세요.'));
   this.record('sheet');
   if (ok === 'del') { if (this.sh.cells[tAddr]) { delete this.sh.cells[tAddr].spark; if (this.sh.cells[tAddr].v == null && !this.sh.cells[tAddr].s) delete this.sh.cells[tAddr]; } this.after(true); return; }
   const rng = rngIn.value.trim().toUpperCase();
   if (!parseRange(rng)) return snackbar(WT('유효한 데이터 범위를 입력하세요.'));
   this.sh.cells[tAddr] = this.sh.cells[tAddr] || {};
   this.sh.cells[tAddr].spark = { range: rng, type: typeSel.value, color: colIn.value.replace('#', '').toUpperCase() };
   this.after(true);
  }
  async goalSeekDialog() {
   if (this.readOnlyCell()) return;
   const targetIn = h('input', { value: A(this.sel.r, this.sel.c), placeholder: WT('수식 셀 (예: C5)') });
   const valIn = h('input', { type: 'number', step: 'any', placeholder: WT('목표 값 (예: 1000)') });
   const byIn = h('input', { placeholder: WT('값을 바꿀 셀 (예: B2)') });
   const ok = await dialog({
    title: WT('목표값 찾기'), size: 'narrow',
    body: h('div.stack', null,
     h('div.field', null, h('label', { text: WT('수식 셀') }), targetIn),
     h('div.field', null, h('label', { text: WT('찾는 값') }), valIn),
     h('div.field', null, h('label', { text: WT('값을 바꿀 셀') }), byIn)),
    actions: [{ label: WT('취소'), value: false }, { label: WT('찾기'), value: true, default: true }]
   });
   if (!ok) return;
   const tA = targetIn.value.trim().toUpperCase(), bA = byIn.value.trim().toUpperCase();
   const want = Number(valIn.value);
   if (!FM.parseAddr(tA) || !FM.parseAddr(bA) || !isFinite(want)) return snackbar(WT('올바른 셀 주소와 숫자를 입력하세요.'));
   const tCell = this.sh.cells[tA];
   if (!tCell || !isFormula(tCell.v)) return snackbar(WT('수식 셀에는 수식(=…)이 있어야 합니다.'));
   const origCell = this.sh.cells[bA] ? clone(this.sh.cells[bA]) : null;
   const evalAt = x => {
    this.sh.cells[bA] = Object.assign({}, origCell, { v: x });
    this.book.invalidate();
    const res = this.book.value(this.active, tA);
    return typeof res === 'number' && isFinite(res) ? res - want : NaN;
   };
   let x0 = (origCell && typeof origCell.v === 'number') ? origCell.v : 1;
   let f0 = evalAt(x0);
   let x1 = x0 === 0 ? 1 : x0 * 1.1;
   let f1 = evalAt(x1);
   let solved = false, best = x0, bestErr = Math.abs(f0);
   for (let it = 0; it < 100; it++) {
    if (Math.abs(f0) < 1e-6) { best = x0; bestErr = Math.abs(f0); solved = true; break; }
    if (Math.abs(f1) < 1e-6) { best = x1; bestErr = Math.abs(f1); solved = true; break; }
    if (Math.abs(f1) < bestErr) { best = x1; bestErr = Math.abs(f1); }
    const df = f1 - f0;
    if (!isFinite(df) || Math.abs(df) < 1e-12) break;
    const x2 = x1 - f1 * (x1 - x0) / df;
    if (!isFinite(x2)) break;
    x0 = x1; f0 = f1; x1 = x2; f1 = evalAt(x1);
   }
   // restore original before recording undo snapshot
   if (origCell) this.sh.cells[bA] = origCell; else delete this.sh.cells[bA];
   this.book.invalidate();
   if (isNaN(bestErr) || bestErr > Math.max(1e-2, Math.abs(want) * 1e-3)) {
    snackbar(WT('목표값에 수렴하는 해를 찾지 못했습니다.'));
    this.after(true); return;
   }
   this.record('sheet');
   this.sh.cells[bA] = Object.assign({}, origCell, { v: Math.round(best * 1e8) / 1e8 });
   this.after(true);
   snackbar((solved ? WT('해 찾음: ') : WT('근사값: ')) + bA + ' = ' + this.sh.cells[bA].v);
  }
  toggleShowFormulas() {
   this.showFormulas = !this.showFormulas;
   this.draw();
   snackbar(this.showFormulas ? WT('수식 보기 켜짐 (Ctrl+`)') : WT('수식 보기 꺼짐'));
  }
  tracePrecedents() {
   if (this.traceMarks) { this.traceMarks = null; this.draw(); return; }
   const cell = this.sh.cells[A(this.sel.r, this.sel.c)];
   if (!cell || !isFormula(cell.v)) { snackbar(WT('현재 셀에 수식이 없습니다.')); return; }
   const cur = this.sh.name.toLowerCase();
   const refs = (FM.extractRefs ? FM.extractRefs(cell.v) : []).filter(rf => !rf.sheet || rf.sheet.toLowerCase() === cur);
   if (!refs.length) { snackbar(WT('추적할 같은 시트 참조가 없습니다.')); return; }
   this.traceMarks = refs;
   this.draw();
   snackbar(WT('참조 셀 {0}개를 표시했습니다. (Esc로 해제)', refs.length));
  }
  hideRowsCols(axis) {
   this.record('sheet');
   const sh = this.sh, s = this.sel;
   if (axis === 'row') { sh.rows = sh.rows || {}; for (let r = s.r0; r <= s.r1; r++) sh.rows[r + 1] = 0; }
   else { sh.cols = sh.cols || {}; for (let c = s.c0; c <= s.c1; c++) sh.cols[FM.colName(c)] = 0; }
   this.after(true);
  }
  unhideAll() {
   this.record('sheet');
   const sh = this.sh; let n = 0;
   if (sh.rows) for (const k in sh.rows) if (sh.rows[k] === 0) { delete sh.rows[k]; n++; }
   if (sh.cols) for (const k in sh.cols) if (sh.cols[k] === 0) { delete sh.cols[k]; n++; }
   if (!n) { this.history.pop(); snackbar(WT('숨긴 행/열이 없습니다.')); return; }
   this.after(true); snackbar(WT('숨긴 행/열 {0}개를 다시 표시했습니다.', n));
  }
  async setTabColor(anchor, i) {
   const c = await colorPicker(anchor, this.sheets[i].tabColor, { none: WT('없음') });
   if (c == null) return;
   this.record('book');
   if (c) this.sheets[i].tabColor = c.replace('#', '').toUpperCase(); else delete this.sheets[i].tabColor;
   this.after(true); this.renderTabs();
  }
  toggleProtectSheet(i) {
   this.record('book');
   if (this.sheets[i].protected) { delete this.sheets[i].protected; snackbar(WT('시트 보호를 해제했습니다.')); }
   else { this.sheets[i].protected = true; snackbar(WT('시트를 보호했습니다. 편집이 잠깁니다.')); }
   this.after(true); this.renderTabs();
  }
  async pasteSpecialDialog() {
   if (this.readOnlyCell()) return;
   if (!this.clip) { snackbar(WT('먼저 셀을 복사하세요.')); return; }
   let mode = 'values';
   const opts = [['values', WT('값만 붙여넣기')], ['formats', WT('서식만 붙여넣기')], ['transpose', WT('행/열 바꿔서 붙여넣기')], ['all', WT('모두 붙여넣기')]];
   const wrap = h('div.sh-ps-grid');
   opts.forEach(([v, l]) => {
    const r = h('input', { type: 'radio', name: 'ps-mode', value: v, checked: v === mode || null });
    r.onchange = () => { if (r.checked) mode = v; };
    wrap.append(h('label.sh-ps-opt', null, r, h('span', { text: l })));
   });
   const ok = await dialog({ title: WT('선택하여 붙여넣기'), size: 'narrow', body: wrap, actions: [{ label: WT('취소'), value: false }, { label: WT('붙여넣기'), value: true, default: true }] });
   if (!ok) return;
   this.pasteSpecial(mode);
  }
  pasteSpecial(mode) {
   if (!this.clip) return;
   const src = this.clip, block = src.cells, rows = block.length, cols = block[0].length, s = this.sel, sh = this.sh;
   this.record('sheet');
   if (mode === 'transpose') {
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
     const x = block[i][j], a = A(s.r0 + j, s.c0 + i);
     if (!x) { delete sh.cells[a]; continue; }
     const n = clone(x);
     if (isFormula(n.v)) n.v = FM.shift(n.v, s.r0 + j - (src.g.r0 + i), s.c0 + i - (src.g.c0 + j));
     sh.cells[a] = n;
    }
    this.setRange(s.r0, s.c0, s.r0 + cols - 1, s.c0 + rows - 1);
   } else {
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
     const x = block[i][j], a = A(s.r0 + i, s.c0 + j);
     if (!x) continue;
     if (mode === 'values') {
      const v = this.sheets[src.sheet] && isFormula(x.v) ? this.book.value(src.sheet, A(src.g.r0 + i, src.g.c0 + j)) : x.v;
      const keep = sh.cells[a] && sh.cells[a].s;
      sh.cells[a] = keep ? { v, s: keep } : { v };
     } else if (mode === 'formats') {
      const cur = sh.cells[a] || {};
      if (x.s) cur.s = clone(x.s); else delete cur.s;
      if (cur.v != null || cur.s) sh.cells[a] = cur;
     } else {
      const n = clone(x);
      if (isFormula(n.v)) n.v = FM.shift(n.v, s.r0 + i - (src.g.r0 + i), s.c0 + j - (src.g.c0 + j));
      sh.cells[a] = n;
     }
    }
    this.setRange(s.r0, s.c0, s.r0 + rows - 1, s.c0 + cols - 1);
   }
   this.after(); this.syncStat(); this.draw();
  }
  async applyTableStyleDialog() {
   if (this.readOnlyCell()) return;
   const presets = [
    [WT('블루'), '1A73E8', 'FFFFFF', 'E8F0FE', 'D2E3FC'],
    [WT('라벤더'), '6750A4', 'FFFFFF', 'F3EDF7', 'EADDFF'],
    [WT('틸'), '006A6A', 'FFFFFF', 'E0F2F1', 'B2DFDB'],
    [WT('앰버'), 'B25E00', 'FFFFFF', 'FEF3E2', 'FFE0B2'],
    [WT('그레이'), '3C4043', 'FFFFFF', 'F1F3F4', 'DADCE0']
   ];
   let picked = 0;
   const grid = h('div.sh-tstyle-grid');
   const btns = presets.map(([nm, hd, fg, alt, bd], i) => {
    const b = h('button.sh-tstyle-card', { type: 'button', 'aria-pressed': String(i === 0) },
     h('div.sh-tstyle-sw', null, h('span', { style: { background: '#' + hd } }), h('span', { style: { background: '#' + alt } }), h('span', { style: { background: root.WPaper.INK.white, border: '1px solid #' + bd } })),
     h('span', { text: nm }));
    b.onclick = () => { picked = i; btns.forEach((x, j) => x.setAttribute('aria-pressed', String(j === i))); };
    grid.append(b); return b;
   });
   const g = this.dataRange();
   const ok = await dialog({ title: WT('표 스타일 적용'), size: 'narrow', body: h('div.stack', null, h('div.t-body-s.muted', { text: WT('범위: {0}', rangeStr(g)) }), grid), actions: [{ label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }] });
   if (!ok) return;
   const [, hd, fg, alt, bd] = presets[picked];
   this.record('sheet');
   for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) {
    const a = A(r, c), cell = this.sh.cells[a] || (this.sh.cells[a] = {});
    const isHdr = r === g.r0, isAlt = !isHdr && (r - g.r0) % 2 === 0;
    cell.s = Object.assign({}, cell.s, {
     b: isHdr ? 1 : (cell.s && cell.s.b),
     color: isHdr ? fg : (cell.s && cell.s.color),
     bg: isHdr ? hd : (isAlt ? alt : 'FFFFFF'),
     borders: { t: { style: 'thin', color: bd }, b: { style: 'thin', color: r === g.r1 ? hd : bd }, l: { style: 'thin', color: bd }, r: { style: 'thin', color: bd } }
    });
    delete cell.s.border;
   }
   this.after(true);
  }

  // ---------- menus ----------
  setZoom(z) { this.zoom = z; this.palette = null; this.layout(); this.tbEls.zoom.set(Math.round(z * 100) + '%'); this.draw(); }
  menus() {
   return [
    { label: WT('수정'), items: () => [
     { label: WT('실행 취소'), icon: 'undo', key: 'Ctrl+Z', disabled: !this.history.length, run: () => this.undo() },
     { label: WT('다시 실행'), icon: 'redo', key: 'Ctrl+Y', disabled: !this.future.length, run: () => this.redo() }, '-',
     { label: WT('잘라내기'), icon: 'cut', key: 'Ctrl+X', run: () => this.clipAction('cut') },
     { label: WT('복사'), icon: 'copy', key: 'Ctrl+C', run: () => this.clipAction('copy') },
     { label: WT('붙여넣기'), icon: 'paste', key: 'Ctrl+V', run: () => this.clipAction('paste') },
     { label: WT('값만 붙여넣기'), icon: 'paste', key: 'Ctrl+Shift+V', run: () => this.clipAction('values') },
     { label: WT('선택하여 붙여넣기…'), icon: 'paste', run: () => this.pasteSpecialDialog() },
     { label: WT('선택한 범위를 그림으로…'), icon: 'image', run: () => root.WRangePic.open(this) }, '-',
     { label: WT('연속 데이터 채우기…'), icon: 'list_number', run: () => root.WSeries.open(this) },
     { label: WT('아래로 채우기'), key: 'Ctrl+D', run: () => this.fillDir('down') },
     { label: WT('오른쪽으로 채우기'), key: 'Ctrl+R', run: () => this.fillDir('right') },
     { label: WT('값 지우기'), icon: 'clear', key: 'Delete', run: () => this.clearValues() }, '-',
     { label: WT('찾기'), icon: 'search', key: 'Ctrl+F', run: () => this.openFind(false) },
     { label: WT('찾기 및 바꾸기'), icon: 'find_replace', key: 'Ctrl+H', run: () => this.openFind(true) }] },
    { label: WT('보기'), items: () => [
     { label: WT('고정'), icon: 'freeze', sub: () => this.freezeItems() },
     { label: WT('눈금선'), check: this.showGrid[this.active] !== false && !this.sh.noGrid, run: () => { const on = this.showGrid[this.active] !== false && !this.sh.noGrid; this.record('sheet'); this.sh.noGrid = on || undefined; if (!on) delete this.sh.noGrid; this.showGrid[this.active] = !on; this.after(true); } },
     { label: WT('수식 보기'), icon: 'functions', key: 'Ctrl+`', check: !!this.showFormulas, run: () => this.toggleShowFormulas() },
     { label: WT('인쇄 설정…'), icon: 'print', run: () => this.printSetupDialog() },
     { label: WT('확대/축소'), icon: 'zoom_in', sub: () => [50, 75, 90, 100, 125, 150, 200].map(z => ({ label: z + '%', check: Math.round(this.zoom * 100) === z, run: () => this.setZoom(z / 100) })) }] },
    { label: WT('삽입'), items: () => this.rowColItems().slice(0, 4).concat(['-',
     { label: WT('시트'), icon: 'add', run: () => this.addSheet() },
     { label: WT('차트…'), icon: 'chart', run: () => this.insertChart() },
     { label: WT('스파크라인…'), icon: 'sparkline', run: () => this.insertSparkline() },
     { label: WT('피벗 요약 시트…'), icon: 'pivot', run: () => this.pivotDialog() },
     { label: WT('시트 합치기…'), icon: 'layers_list', run: () => root.WSheetMerge.open(this) },
     { label: WT('시트 나누기…'), icon: 'grid_view', run: () => root.WSheetSplit.open(this) },
     { label: WT('가로 표를 목록으로 바꾸기…'), icon: 'table', run: () => root.WUnpivot.open(this) },
     { label: WT('무작위로 뽑기 · 조 나누기…'), icon: 'compare', run: () => root.WLots.open(this) },
     { label: WT('라벨 · 이름표…'), icon: 'grid_view', run: () => root.WLabels.open(this) },
     { label: WT('달력 만들기…'), icon: 'calendar', run: () => root.WCalendar.open(this) },
     { label: WT('근무표 만들기…'), icon: 'group', run: () => root.WRoster.open(this) },
     { label: WT('대출 상환표…'), icon: 'percent', run: () => root.WLoan.open(this) },
     { label: WT('일정표 (간트)…'), icon: 'calendar', run: () => root.WGantt.open(this) },
     { label: WT('시트 비교…'), icon: 'compare', run: () => root.WSheetDiff.open(this) },
     { label: WT('셀 메모…'), icon: 'comment', run: () => this.editNote() },
     { label: WT('함수'), icon: 'functions', sub: () => COMMON_FN.map(f => ({ label: f, run: () => this.startFunction(f) })).concat(['-', { label: WT('모든 함수…'), run: () => this.allFunctions() }]) },
     { label: WT('오늘 날짜'), icon: 'calendar', key: 'Ctrl+;', run: () => this.setValue(this.sel.r, this.sel.c, this.todaySerial(), 'yyyy-mm-dd') }]) },
    { label: WT('서식'), items: () => [
     { label: WT('숫자'), icon: 'decimal_more', sub: () => this.formatItems() },
     { label: WT('텍스트'), icon: 'bold', sub: () => [{ label: WT('굵게'), key: 'Ctrl+B', check: !!this.curStyle().b, run: () => this.toggleStyle('b') }, { label: WT('기울임꼴'), key: 'Ctrl+I', check: !!this.curStyle().i, run: () => this.toggleStyle('i') }, { label: WT('밑줄'), key: 'Ctrl+U', check: !!this.curStyle().u, run: () => this.toggleStyle('u') }, { label: WT('취소선'), key: 'Alt+Shift+5', check: !!this.curStyle().s, run: () => this.toggleStyle('s') }] },
     { label: WT('맞춤'), icon: 'align_left', sub: () => [['left', WT('왼쪽')], ['center', WT('가운데')], ['right', WT('오른쪽')]].map(([v, l]) => ({ label: l, check: this.curStyle().align === v, run: () => this.applyStyle({ align: v }) })).concat(['-'], [['top', WT('위')], ['middle', WT('가운데')], ['bottom', WT('아래')]].map(([v, l]) => ({ label: WT('세로 {0}', l), check: (this.curStyle().valign || 'bottom') === v, run: () => this.applyStyle({ valign: v === 'bottom' ? null : v }) }))) },
     { label: WT('텍스트 줄바꿈'), icon: 'wrap', check: !!this.curStyle().wrap, run: () => this.applyStyle({ wrap: this.curStyle().wrap ? null : true }) },
     { label: WT('셀 병합'), icon: 'merge', sub: () => this.mergeItems() },
     { label: WT('테두리'), icon: 'borders', sub: () => this.borderMenuItems() },
     { label: WT('조건부 서식…'), icon: 'cond_fmt', run: () => this.cfPanel() },
     { label: WT('표 스타일 적용…'), icon: 'grid_on', run: () => this.applyTableStyleDialog() }, '-',
     { label: WT('선택 행 숨기기'), icon: 'eye', run: () => this.hideRowsCols('row') },
     { label: WT('선택 열 숨기기'), icon: 'eye', run: () => this.hideRowsCols('col') },
     { label: WT('숨긴 행/열 모두 표시'), icon: 'eye', run: () => this.unhideAll() },
     { label: WT('선택 행 묶기'), icon: 'indent_more', key: 'Alt+Shift+→', run: () => this.groupLines('row', 1) },
     { label: WT('선택 열 묶기'), icon: 'indent_more', run: () => this.groupLines('col', 1) },
     { label: WT('묶음 풀기'), icon: 'indent_less', key: 'Alt+Shift+←', run: () => this.groupLines(null, -1) },
     { label: WT('묶음 모두 지우기'), icon: 'indent_less', run: () => this.ungroupAll() }, '-',
     { label: WT('열 너비 맞춤'), icon: 'drag', run: () => range(this.sel.c0, Math.min(this.sel.c1, this.used.c)).forEach((c, i) => this.autofit(true, c, i)) },
     { label: WT('서식 지우기'), icon: 'format_clear', key: 'Ctrl+\\', run: () => this.applyStyle(null) }] },
    { label: WT('데이터'), items: () => [
     { label: WT('오름차순 정렬 (A→Z)'), icon: 'sort', run: () => this.quickSort(false) },
     { label: WT('내림차순 정렬 (Z→A)'), icon: 'sort', run: () => this.quickSort(true) },
     { label: WT('범위 정렬…'), icon: 'sort', run: () => this.sortDialog() }, '-',
     { label: this.filters[this.active] ? WT('필터 삭제') : WT('필터 만들기'), icon: 'filter', run: () => this.toggleFilter() },
     { label: WT('데이터 유효성 검사…'), icon: 'dropdown', run: () => this.dvDialog() },
     { label: WT('이름 관리자…'), icon: 'functions', run: () => this.namesDialog() },
     { label: WT('다른 시트에서 찾아 채우기…'), icon: 'search', run: () => root.WLookup.open(this) },
     { label: WT('가정해 보기'), icon: 'compare', run: () => root.WScenario.open(this) },
     { label: WT('값 바꿔 보기 표…'), icon: 'grid_view', run: () => root.WWhatIf.open(this) },
     { label: WT('수식 풀어 보기…'), icon: 'functions', run: () => root.WFormulaSteps.open(this) },
     { label: WT('목표값 찾기…'), icon: 'target', run: () => this.goalSeekDialog() },
     { label: WT('수식 참조 셀 추적'), icon: 'target', run: () => this.tracePrecedents() }, '-',
     this.selChecked() ? { label: WT('체크박스 지우기'), icon: 'checklist', run: () => this.setChecks(false) } : { label: WT('체크박스 넣기'), icon: 'checklist', run: () => this.setChecks(true) },
     { label: WT('양식으로 입력…'), icon: 'textbox_pdf', run: () => root.WDataForm.open(this) },
     { label: WT('부분합…'), icon: 'functions', run: () => this.subtotalDialog() },
     { label: WT('부분합만 보기 / 모두 보기'), icon: 'layers', run: () => this.collapseSubtotals() }, '-',
     { label: WT('빠른 채우기'), icon: 'fill', key: 'Ctrl+E', run: () => this.flashFill() },
     { label: WT('필터 조각'), icon: 'filter', run: () => root.WSlicer.open(this) },
     { label: WT('낱말로 분류하기…'), icon: 'layers_list', run: () => root.WClassify.open(this) },
     { label: WT('설문 집계…'), icon: 'checklist', run: () => root.WSurvey.open(this) },
     { label: WT('자료 분석…'), icon: 'chart', run: () => root.WAnalysis.open(this) },
     { label: WT('열 통계'), icon: 'chart', run: () => root.WColStats.open(this) },
     { label: WT('시트 점검'), icon: 'checklist', run: () => root.WSheetCheck.open(this) },
     { label: WT('개인정보 가리기…'), icon: 'lock', run: () => root.WPrivacy.open(this, 'sheets') },
     { label: WT('중복 항목 정리…'), icon: 'delete', run: () => this.dupDialog() },
     { label: WT('비슷한 값 모으기…'), icon: 'compare', run: () => root.WSimilar.open(this) },
     { label: WT('값 형식 맞추기…'), icon: 'decimal_more', run: () => root.WValueForm.open(this) },
     { label: WT('공백 정리'), icon: 'clear', run: () => this.trimSpaces() },
     { label: WT('텍스트를 열로 분할…'), icon: 'view_sidebar', run: () => this.splitText() }] }
   ];
  }

  // ---------- output ----------
  getModel() {
   if (this.editing) this.commit();
   const sheets = this.sheets.map((s, i) => { const c = Object.assign({}, s), f = this.saveFilter(i); if (f) c.filter = f; return c; });
   const book = new FM.Book(sheets, this.names);
   sheets.forEach((s, si) => { for (const a in s.cells) { const x = s.cells[a]; if (isFormula(x.v)) { try { const v = book.value(si, a); if (v != null && typeof v !== 'object') x.c = v; } catch (_) { /* keep old cache */ } } } });
   const out = { kind: 'sheets', sheets, active: this.active, source: this.source };
   if (this.names && Object.keys(this.names).length) out.names = clone(this.names);
   return out;
  }
  printHtml() {
   const sh = this.sh, p = sh.print || {};
   const area = p.area ? parseRange(p.area) : null;
   const r0 = area ? area.r0 : 0, c0 = area ? area.c0 : 0;
   const r1 = area ? area.r1 : this.used.r, c1 = area ? area.c1 : this.used.c;
   // what is hidden on screen (rows, columns, filtered rows) stays off the paper too
   const wide = c => (sh.cols && sh.cols[FM.colName(c)]) != null ? sh.cols[FM.colName(c)] : sh.defW || DEF_W, C = range(c0, c1).filter(c => wide(c) > 0), R = range(r0, r1).filter(r => !(r + 1 < this.rowY.length) || this.rowY[r + 1] > this.rowY[r]), cfMeta = this.computeCfMeta(r0, r1, c0, c1);
   const cols = C.map(c => '<col style="width:' + wide(c) + 'px">').join('');
   const covered = new Set(); const span = new Map();
   for (const g of this.mergeList) { const gr = R.filter(r => r >= g.r0 && r <= g.r1), gc = C.filter(c => c >= g.c0 && c <= g.c1); if (!gr.length || !gc.length) continue; for (const r of gr) for (const c of gc) covered.add(r * 16384 + c); covered.delete(gr[0] * 16384 + gc[0]); span.set(gr[0] * 16384 + gc[0], { g, w: gc.length, h: gr.length }); }
   const iconPic = k => { const cv = document.createElement('canvas'); cv.width = cv.height = 42; root.WCondFmt.paintIcon(cv.getContext('2d'), 0, 0, 42, k, false); return '<img src="' + cv.toDataURL() + '" width="13" height="13" alt="" style="float:left;margin:1px 4px 0 0">'; };
   const rows = R.map(r => '<tr' + (sh.rows && sh.rows[r + 1] > 0 ? ' style="height:' + sh.rows[r + 1] + 'px"' : '') + '>' + C.map(c => {
    if (covered.has(r * 16384 + c)) return '';
    const m = span.get(r * 16384 + c), hr = m ? m.g.r0 : r, hc = m ? m.g.c0 : c, v = this.cellView(hr, hc), look = v || cfMeta ? this.evalCf(hr, hc, v || { cell: null, s: {}, text: '', val: null }, cfMeta) || {} : {};
    const s = v ? v.s : {}, ink = look.color || (v && typeof v.val === 'number' && s.fmt && s.fmt.includes('[') ? FM.formatColor(v.val, s.fmt) : '') || s.color, fill = look.bg || s.bg, bar = look.barPct != null ? Math.round(look.barPct * 100) : null;
    const bdCss = s.borders ? ['t', 'r', 'b', 'l'].map(k => { const o = s.borders[k]; const prop = { t: 'border-top', r: 'border-right', b: 'border-bottom', l: 'border-left' }[k]; return o && o.style !== 'none' ? prop + ':' + (o.style === 'thick' ? '3px' : o.style === 'medium' ? '2px' : '1px') + ' ' + (o.style === 'double' ? 'double' : o.style === 'dashed' ? 'dashed' : o.style === 'dotted' ? 'dotted' : 'solid') + ' #' + (o.color || '000') : ''; }).join(';') : (s.border ? 'border:1px solid #000' : (p.gridlines ? 'border:1px solid #d0d0d0' : 'border:0'));
    const css = [s.b || look.b ? 'font-weight:bold' : '', s.i ? 'font-style:italic' : '', s.u || s.s ? 'text-decoration:' + [s.u ? 'underline' : '', s.s ? 'line-through' : ''].join(' ').trim() : '', s.valign ? 'vertical-align:' + s.valign : '', ink ? 'color:#' + ink : '', fill ? 'background-color:#' + fill : '', bar != null ? 'background-image:linear-gradient(90deg,#' + (look.barColor || '0B57D0') + '40 ' + bar + '%,transparent ' + bar + '%)' : '', s.size ? 'font-size:' + s.size + 'pt' : '', s.font ? 'font-family:"' + s.font + '"' : '', 'text-align:' + (s.align || (v && typeof v.val === 'number' ? 'right' : 'left')), bdCss, s.wrap ? 'white-space:pre-wrap' : 'white-space:nowrap'].filter(Boolean).join(';');
    return '<td' + (m ? ' colspan="' + m.w + '" rowspan="' + m.h + '"' : '') + ' style="' + css.replace(/"/g, '&quot;') + '">' + (look.icon ? iconPic(look.icon) : '') + (v && v.cell && v.cell.spark ? this.sparkSvg(v.cell.spark) : v && typeof v.val === 'boolean' && this.isCheck(hr, hc) ? (v.val ? '☑' : '☐') : root.WXml.escHtml(v ? v.text : '')) + '</td>';
   }).join('') + '</tr>').join('');
   const pageCss = p.orient === 'landscape' ? '<style>@page{size:landscape;}</style>' : '';
   const chartsHtml = (sh.charts && sh.charts.length && root.WCharts) ? '<div class="sh-print-charts">' + sh.charts.map(ch => root.WCharts.renderSvg(ch, this.book, this.active, false)).join('') + '</div>' : '';
   const total = C.reduce((n, c) => n + wide(c), 0), room = p.orient === 'landscape' ? 1000 : 670, k = p.fitW && total > room * p.fitW ? Math.max(.2, room * p.fitW / total) : 1;
   return pageCss + '<table class="sh-print"' + (k < 1 ? ' style="zoom:' + k.toFixed(3) + '"' : '') + '><colgroup>' + cols + '</colgroup>' + rows + '</table>' + chartsHtml;
  }
  stats() { let n = 0; this.sheets.forEach(s => n += Object.keys(s.cells).length); return [[WT('시트'), String(this.sheets.length)], [WT('값이 있는 셀'), WT('{0}개', n.toLocaleString())]]; }
  back() { if (!this.side.hidden) { this.side.hidden = true; return true; } if (this.editing) { this.cancel(); return true; } return false; }
  destroy() { if (this.ro) this.ro.disconnect(); if (this.themeObs) this.themeObs.disconnect(); }
 }

 // ---------- helpers ----------
 function range(a, b) { const out = []; for (let i = a; i <= b; i++) out.push(i); return out; }
 function lum(hex) { const n = parseInt(String(hex).slice(0, 6), 16); if (isNaN(n)) return 0; const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; }
 function wrapText(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
   let line = '';
   const tokens = para.match(/[\u3131-\uD7A3\u4E00-\u9FFF\u3040-\u30FF]|[^\s\u3131-\uD7A3\u4E00-\u9FFF\u3040-\u30FF]+|\s+/g) || [''];
   for (const t of tokens) {
    const tryLine = line + t;
    if (ctx.measureText(tryLine).width <= maxW || !line) { if (ctx.measureText(tryLine).width > maxW && !line) { let part = ''; for (const ch of t) { if (ctx.measureText(part + ch).width > maxW && part) { out.push(part); part = ''; } part += ch; } line = part; } else line = tryLine; }
    else { out.push(line.trimEnd()); line = t.trimStart(); }
   }
   out.push(line);
  }
  return out;
 }
 function parseTsv(text) {
  text = String(text).replace(/\r\n?/g, '\n').replace(/\n$/, '');
  if (!text) return [];
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
   const ch = text[i];
   if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; continue; }
   if (ch === '"' && cur === '') q = true;
   else if (ch === '\t') { row.push(cur); cur = ''; }
   else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
   else cur += ch;
  }
  row.push(cur); rows.push(row);
  return rows;
 }
 function parseInput(text, fmt) {
  const t = String(text);
  if (t[0] === "'") return { v: t.slice(1) };
  if (fmt === '@') return { v: t };
  if (isFormula(t)) return { v: t.replace(/^=\s*/, '=') };
  const s = t.trim();
  if (/^(true|false)$/i.test(s)) return { v: /^true$/i.test(s) };
  let m = /^([-+]?)(₩|\$|￦)?\s*([\d,]*\.?\d+)\s*(%|원)?$/.exec(s);
  if (m && (!m[3].includes(',') || /^\d{1,3}(,\d{3})*(\.\d+)?$/.test(m[3]))) {
   let n = parseFloat(m[3].replace(/,/g, '')) * (m[1] === '-' ? -1 : 1);
   if (m[4] === '원') return m[2] ? { v: t } : { v: n, fmt: '#,##0' + (m[3].includes('.') ? '.' + '0'.repeat(m[3].split('.')[1].length) : '') + '"원"' };
   if (m[4]) return { v: +(n / 100).toPrecision(15), fmt: /\./.test(m[3]) ? '0.00%' : '0%' };
   if (m[2]) return { v: n, fmt: m[2] === '$' ? '"$"#,##0.00' : '"₩"#,##0' };
   if (/^0\d/.test(m[3]) && !m[3].includes('.')) return { v: s };
   return { v: n, fmt: m[3].includes(',') ? '#,##0' + (m[3].includes('.') ? '.' + '0'.repeat(m[3].split('.')[1].length) : '') : null };
  }
  if (/^-?\d+(\.\d+)?[eE][-+]?\d+$/.test(s)) return { v: parseFloat(s) };
  m = /^\((\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\)$/.exec(s);
  if (m) return { v: -parseFloat(m[1].replace(/,/g, '') + (m[2] || '')), fmt: m[1].includes(',') ? '#,##0' + (m[2] ? '.' + '0'.repeat(m[2].length - 1) : '') : null };
  const d = FM.parseDate(s);
  if (d != null && !isNaN(d)) return { v: d, fmt: (/년/.test(s) ? 'yyyy"년" m"월" d"일"' : /\. /.test(s) ? 'yyyy. m. d.' : 'yyyy-mm-dd') + (/\d:\d/.test(s) ? ' h:mm' : '') };
  m = /^(오전|오후|am|pm)\s*(\d{1,2}):(\d{2})(?::(\d{2}))?$/i.exec(s);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] < 60) return { v: ((+m[2] % 12 + (/오후|pm/i.test(m[1]) ? 12 : 0)) * 3600 + +m[3] * 60 + +(m[4] || 0)) / 86400, fmt: m[4] ? 'AM/PM h:mm:ss' : 'AM/PM h:mm' };
  m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m) return { v: (+m[1] * 3600 + +m[2] * 60 + +(m[3] || 0)) / 86400, fmt: m[3] ? 'h:mm:ss' : 'h:mm' };
  return { v: t };
 }
 root.WSheetsEditor = SheetsEditor;
 root.WSheetsEditor.parseInput = parseInput;
})(window);
