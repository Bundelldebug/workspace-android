// Sheets editor: canvas-drawn grid with freeze panes, merges, formulas, fill handle and sheet tabs.
(function (root) {
 'use strict';
 const { h, icon, iconButton, button, menu, dialog, prompt, confirm, snackbar, colorPicker } = root.WUI;
 const FM = root.WFormula;
 const DEF_W = 100, DEF_H = 21, HEAD_W = 46, HEAD_H = 24, DEF_PT = 10, DEF_FONT = 'Arial';
 const FONTS = ['Arial', '맑은 고딕', '나눔고딕', '돋움', '굴림', '바탕', 'Calibri', 'Georgia', 'Times New Roman', 'Verdana', 'Consolas'];
 const SIZES = [6, 7, 8, 9, 10, 11, 12, 14, 18, 24, 36];
 const FORMATS = [
  { label: '자동', fmt: '' }, { label: '일반 텍스트', fmt: '@' }, '-',
  { label: '숫자', fmt: '#,##0.00', ex: '1,000.12' }, { label: '퍼센트', fmt: '0.00%', ex: '10.12%' }, '-',
  { label: '통화 (원)', fmt: '"₩"#,##0', ex: '₩1,000' }, { label: '통화 (달러)', fmt: '"$"#,##0.00', ex: '$1,000.12' }, '-',
  { label: '날짜', fmt: 'yyyy-mm-dd', ex: '2026-12-16' }, { label: '시간', fmt: 'h:mm:ss', ex: '15:59:00' }, { label: '날짜 시간', fmt: 'yyyy-mm-dd h:mm', ex: '2026-12-16 15:59' }];
 const COMMON_FN = ['SUM', 'AVERAGE', 'COUNT', 'MAX', 'MIN', 'IF', 'SUMIF', 'COUNTIF', 'VLOOKUP', 'ROUND', 'CONCATENATE', 'TODAY'];
 const STAT_KINDS = [['sum', '합계'], ['avg', '평균'], ['min', '최소'], ['max', '최대'], ['count', '개수'], ['countNum', '숫자 개수']];
 const clone = o => (root.structuredClone ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
 const A = (r, c) => FM.colName(c) + (r + 1);
 const isFormula = v => typeof v === 'string' && v[0] === '=' && v.length > 1;
 const bsearch = (arr, x) => { let lo = 0, hi = arr.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (arr[m] <= x) lo = m; else hi = m - 1; } return lo; };
 const parseRange = s => { const [a, b] = String(s).split(':'); const p = FM.parseAddr(a), q = FM.parseAddr(b || a); return p && q ? { r0: Math.min(p.r, q.r), c0: Math.min(p.c, q.c), r1: Math.max(p.r, q.r), c1: Math.max(p.c, q.c) } : null; };
 const rangeStr = g => A(g.r0, g.c0) + (g.r0 === g.r1 && g.c0 === g.c1 ? '' : ':' + A(g.r1, g.c1));

 class SheetsEditor {
  constructor(ctx, model) {
   this.ctx = ctx;
   this.sheets = (model.sheets && model.sheets.length ? model.sheets : [{ name: '시트1', cells: {} }]).map(s => Object.assign({ cells: {}, cols: {}, rows: {}, merges: [] }, s));
   this.active = Math.min(model.active || 0, this.sheets.length - 1);
   if (this.sheets[this.active].hidden) this.active = Math.max(0, this.sheets.findIndex(s => !s.hidden));
   this.source = model.source;
   this.book = new FM.Book(this.sheets);
   this.zoom = 1;
   this.sel = { r: 0, c: 0, ar: 0, ac: 0, r0: 0, c0: 0, r1: 0, c1: 0 };
   this.history = []; this.future = [];
   this.editing = null;
   this.statKind = root.WStore.settings.sheetStat || 'sum';
   this.filters = {};
   this.showGrid = {};
  }
  get sh() { return this.sheets[this.active]; }

  // ---------- build ----------
  mount({ toolbar, body }) {
   this.buildToolbar(toolbar);
   this.nameBox = h('input.sh-name', { 'aria-label': '셀 이름', spellcheck: 'false' });
   this.fx = h('input.sh-fx', { 'aria-label': '수식', spellcheck: 'false' });
   const bar = h('div.sh-bar', null, this.nameBox, h('span.sh-fxmark', { text: 'fx' }), this.fx);
   this.canvas = h('canvas.sh-canvas');
   this.input = h('textarea.sh-input', { spellcheck: 'false', autocomplete: 'off', 'aria-label': '셀 입력', rows: '1' });
   this.sticky = h('div.sh-sticky', null, this.canvas, this.input);
   this.spacer = h('div.sh-spacer');
   this.scroller = h('div.sh-scroll', { tabindex: '-1' }, this.sticky, this.spacer);
   this.ac = h('div.sh-ac.menu', { hidden: true, role: 'listbox' });
   this.tabs = h('div.sh-tabs');
   this.stat = h('button.sh-stat', { type: 'button' });
   this.side = h('aside.side.sh-side', { hidden: true });
   const grid = h('div.sh-gridwrap', null, this.scroller, this.ac);
   const foot = h('footer.sh-foot', null,
    iconButton('add', '시트 추가', () => this.addSheet(), 'sm'),
    iconButton('menu', '모든 시트', b => this.sheetList(b && b.currentTarget || this.tabs), 'sm'),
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
   const b = h('button.tsel', { type: 'button', style: { minWidth: width + 'px' } }, h('span.v', { text: label }), h('span', { html: icon('chevron_down') }));
   b.addEventListener('mousedown', e => e.preventDefault());
   b.addEventListener('click', () => fn(b));
   b.set = v => { b.querySelector('.v').textContent = v; };
   return b;
  }
  buildToolbar(t) {
   const sep = () => h('span.vsep');
   const x = this.tbEls = {};
   x.undo = this.tb('undo', '실행 취소', () => this.undo(), 'Ctrl+Z');
   x.redo = this.tb('redo', '다시 실행', () => this.redo(), 'Ctrl+Y');
   x.print = this.tb('print', '인쇄', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true })), 'Ctrl+P');
   x.paint = this.tb('paint', '서식 복사', () => this.paintFormat());
   x.zoom = this.sel_('100%', 64, b => menu(b, [50, 75, 90, 100, 125, 150, 200].map(z => ({ label: z + '%', check: Math.round(this.zoom * 100) === z, value: z }))).then(v => { if (v) this.setZoom(v / 100); }));
   x.zoom.classList.add('tb-zoom');
   x.cur = this.tb('currency', '통화 형식', () => this.setFormat('"₩"#,##0'));
   x.pct = this.tb('percent', '퍼센트 형식', () => this.setFormat('0%'));
   x.decL = this.tb('decimal_less', '소수점 이하 자릿수 줄이기', () => this.bumpDecimals(-1));
   x.decM = this.tb('decimal_more', '소수점 이하 자릿수 늘리기', () => this.bumpDecimals(1));
   x.fmt = this.sel_('123', 52, b => menu(b, this.formatItems()));
   x.font = this.sel_(DEF_FONT, 100, b => menu(b, FONTS.map(f => ({ label: f, style: 'font-family:"' + f + '"', check: this.curStyle().font === f || (!this.curStyle().font && f === DEF_FONT), value: f }))).then(f => f && this.applyStyle({ font: f === DEF_FONT ? null : f })));
   x.size = this.sel_('10', 44, b => menu(b, SIZES.map(s => ({ label: String(s), check: (this.curStyle().size || DEF_PT) === s, value: s }))).then(s => s && this.applyStyle({ size: s === DEF_PT ? null : s })));
   x.bold = this.tb('bold', '굵게', () => this.toggleStyle('b'), 'Ctrl+B');
   x.italic = this.tb('italic', '기울임꼴', () => this.toggleStyle('i'), 'Ctrl+I');
   x.strike = this.tb('strike', '취소선', () => this.toggleStyle('s'), 'Alt+Shift+5');
   x.color = this.tb('text_color', '텍스트 색상', (e, b) => colorPicker(b, this.curStyle().color).then(c => { if (c != null) this.applyStyle({ color: c ? c.replace('#', '').toUpperCase() : null }); }));
   x.color.classList.add('swatch-ic');
   x.fill = this.tb('fill', '채우기 색상', (e, b) => colorPicker(b, this.curStyle().bg, { none: '없음' }).then(c => { if (c != null) this.applyStyle({ bg: c ? c.replace('#', '').toUpperCase() : null }); }));
   x.fill.classList.add('swatch-ic');
   x.borders = this.tb('borders', '테두리', (e, b) => menu(b, [{ label: '모든 테두리', icon: 'borders', value: 1 }, { label: '테두리 없음', icon: 'clear', value: 0 }]).then(v => { if (v != null) this.applyStyle({ border: v ? 1 : null }); }));
   x.merge = this.tb('merge', '셀 병합', (e, b) => menu(b, this.mergeItems()));
   x.align = this.tb('align_left', '가로 맞춤', (e, b) => menu(b, [['left', '왼쪽', 'align_left'], ['center', '가운데', 'align_center'], ['right', '오른쪽', 'align_right']].map(([v, l, i]) => ({ label: l, icon: i, on: this.curStyle().align === v, value: v }))).then(v => v && this.applyStyle({ align: v })));
   x.valign = this.tb('valign', '세로 맞춤', (e, b) => menu(b, [['top', '위'], ['middle', '가운데'], ['bottom', '아래']].map(([v, l]) => ({ label: l, check: (this.curStyle().valign || 'bottom') === v, value: v }))).then(v => v && this.applyStyle({ valign: v === 'bottom' ? null : v })));
   x.wrap = this.tb('wrap', '텍스트 줄바꿈', () => this.applyStyle({ wrap: this.curStyle().wrap ? null : true }));
   x.fn = this.tb('functions', '함수', (e, b) => menu(b, COMMON_FN.map(f => ({ label: f, value: f })).concat(['-', { label: '모든 함수…', value: '*' }])).then(f => { if (f === '*') this.allFunctions(); else if (f) this.startFunction(f); }));
   x.filter = this.tb('filter', '필터 만들기', () => this.toggleFilter());
   t.append(x.undo, x.redo, x.print, x.paint, sep(), x.zoom, sep(), x.cur, x.pct, x.decL, x.decM, x.fmt, sep(), x.font, sep(), x.size, sep(), x.bold, x.italic, x.strike, x.color, sep(), x.fill, x.borders, x.merge, sep(), x.align, x.valign, x.wrap, sep(), x.fn, x.filter);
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
  layout() {
   const z = this.zoom, sh = this.sh;
   const filt = this.filters[this.active];
   this.colX = new Float64Array(this.nCols + 1);
   for (let c = 0; c < this.nCols; c++) { const w = sh.cols && sh.cols[FM.colName(c)]; this.colX[c + 1] = this.colX[c] + Math.round((w == null ? DEF_W : w) * z); }
   this.rowY = new Float64Array(this.nRows + 1);
   for (let r = 0; r < this.nRows; r++) { const hh = filt && filt.hidden.has(r) ? 0 : sh.rows && sh.rows[r + 1]; this.rowY[r + 1] = this.rowY[r] + Math.round((hh == null ? DEF_H : hh) * z); }
   this.HW = Math.round(HEAD_W * Math.max(z, .8)); this.HH = Math.round(HEAD_H * Math.max(z, .8));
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
    dark, bg: dark ? v('--surface-container-lowest') || '#111' : '#ffffff', grid: dark ? '#3a3f45' : '#e1e3e1', text: dark ? '#e3e3e3' : '#1f1f1f',
    head: v('--surface-container') || '#f0f4f9', headSel: v('--secondary-container') || '#d3e3fd', headText: v('--on-surface-variant') || '#444746', headSelText: v('--on-secondary-container') || '#001d35',
    primary: v('--primary') || '#0b57d0', selFill: dark ? 'rgba(168,199,250,.14)' : 'rgba(11,87,208,.09)', freeze: dark ? '#5f6368' : '#c4c7c5', err: '#d93025', font: v('--font-text') || 'sans-serif'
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
   const a = A(r, c), cell = this.sh.cells[a];
   if (!cell) return null;
   let text = '', val = null;
   if (cell.v != null && cell.v !== '') {
    try { val = this.book.value(this.active, a); text = FM.formatValue(val, cell.s && cell.s.fmt); }
    catch (_) { val = '#ERROR!'; text = '#ERROR!'; }
   }
   return { cell, s: cell.s || {}, text: text == null ? '' : String(text), val };
  }
  paintRegion(ctx, P, r0, r1, c0, c1, cx, cy, cw, ch) {
   if (cw <= 0 || ch <= 0 || r1 < r0 || c1 < c0) return;
   const z = this.zoom;
   ctx.save();
   ctx.beginPath(); ctx.rect(cx, cy, cw, ch); ctx.clip();
   const views = [];
   // backgrounds
   for (let r = r0; r <= r1; r++) {
    const rh = this.rowY[r + 1] - this.rowY[r]; if (!rh) continue;
    const y = this.yOf(r);
    for (let c = c0; c <= c1; c++) {
     const cw2 = this.colX[c + 1] - this.colX[c]; if (!cw2) continue;
     const v = this.mergeMap.has(r * 16384 + c) ? null : this.cellView(r, c);
     if (v) { views.push([r, c, v]); if (v.s.bg) { ctx.fillStyle = '#' + v.s.bg; ctx.fillRect(this.xOf(c), y, cw2, rh); } }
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
    if (v) views.push([g.r0, g.c0, v, rc]);
   }
   // borders
   ctx.strokeStyle = P.dark ? '#bdc1c6' : '#1f1f1f'; ctx.lineWidth = 1;
   for (const [r, c, v, rc0] of views) if (v.s.border) { const rc = rc0 || this.cellRect(r, c); ctx.strokeRect(Math.round(rc.x) - .5, Math.round(rc.y) - .5, Math.round(rc.w), Math.round(rc.h)); }
   // text
   ctx.textBaseline = 'alphabetic';
   for (const [r, c, v, rc0] of views) if (v.text !== '') this.paintText(ctx, P, r, c, v, rc0 || this.cellRect(r, c), c1);
   // filter buttons
   const f = this.filters[this.active];
   if (f && f.r0 >= r0 && f.r0 <= r1) for (let c = Math.max(c0, f.c0); c <= Math.min(c1, f.c1); c++) {
    const x = this.xOf(c + 1) - 18 * z, y = this.yOf(f.r0) + (this.rowY[f.r0 + 1] - this.rowY[f.r0] - 14 * z) / 2;
    ctx.fillStyle = f.hiddenBy[c] && f.hiddenBy[c].size ? P.primary : P.dark ? '#5f6368' : '#dadce0';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, 14 * z, 14 * z, 3) : ctx.rect(x, y, 14 * z, 14 * z); ctx.fill();
    ctx.fillStyle = f.hiddenBy[c] && f.hiddenBy[c].size ? '#fff' : P.text;
    ctx.beginPath(); ctx.moveTo(x + 3.5 * z, y + 5 * z); ctx.lineTo(x + 10.5 * z, y + 5 * z); ctx.lineTo(x + 7 * z, y + 9.5 * z); ctx.fill();
   }
   this.paintSelection(ctx, P);
   ctx.restore();
  }
  paintText(ctx, P, r, c, v, rc, cMax) {
   const s = v.s, z = this.zoom, pad = 3 * z;
   ctx.font = this.styleFont(s, z);
   let color = s.color ? '#' + s.color : P.text;
   if (P.dark && s.color && !s.bg && lum(s.color) < .25) color = P.text;
   if (P.dark && !s.color && s.bg && lum(s.bg) > .6) color = '#1f1f1f';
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
   if (this.refMark) {
    const g = this.refMark;
    const x = this.xOf(g.c0), y = this.yOf(g.r0), w = this.xOf(g.c1 + 1) - x, hh = this.yOf(g.r1 + 1) - y;
    ctx.save(); ctx.setLineDash([4, 2]); ctx.strokeStyle = '#e8710a'; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(232,113,10,.08)'; ctx.fillRect(x, y, w, hh); ctx.strokeRect(x, y, w, hh); ctx.restore();
   }
   const x = this.xOf(s.c0), y = this.yOf(s.r0), x2 = this.xOf(s.c1 + 1), y2 = this.yOf(s.r1 + 1);
   const multi = s.r0 !== s.r1 || s.c0 !== s.c1;
   const act = this.cellRect(s.r, s.c);
   if (multi) {
    ctx.fillStyle = P.selFill; ctx.fillRect(x, y, x2 - x, y2 - y);
    ctx.fillStyle = P.bg === '#ffffff' ? '#ffffff' : P.bg; ctx.globalAlpha = 0;
    ctx.globalAlpha = 1;
    ctx.strokeStyle = P.primary; ctx.lineWidth = 1; ctx.strokeRect(x + .5, y + .5, x2 - x - 1, y2 - y - 1);
   }
   ctx.strokeStyle = P.primary; ctx.lineWidth = 2; ctx.strokeRect(act.x + 1, act.y + 1, act.w - 2, act.h - 2);
   if (this.fillPreview) {
    const g = this.fillPreview;
    const fx = this.xOf(g.c0), fy = this.yOf(g.r0);
    ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = P.primary; ctx.lineWidth = 1.5; ctx.strokeRect(fx + .5, fy + .5, this.xOf(g.c1 + 1) - fx - 1, this.yOf(g.r1 + 1) - fy - 1); ctx.restore();
   }
   if (!this.editing) { ctx.fillStyle = P.primary; ctx.fillRect(x2 - 4, y2 - 4, 7, 7); ctx.strokeStyle = P.bg; ctx.lineWidth = 1; ctx.strokeRect(x2 - 4.5, y2 - 4.5, 8, 8); }
  }
  paintHeaders(ctx, P, vis) {
   const HW = this.HW, HH = this.HH, s = this.sel, z = this.zoom;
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
     ctx.fillText(FM.colName(c), x + w / 2, HH / 2 + 1);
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
     if (hh > 9) ctx.fillText(String(r + 1), HW / 2, y + hh / 2 + 1);
     ctx.fillStyle = P.grid; ctx.fillRect(0, Math.round(y + hh) - 1, HW, 1);
    }
   }
   ctx.restore();
   ctx.fillStyle = P.head; ctx.fillRect(0, 0, HW, HH);
   ctx.fillStyle = P.grid; ctx.fillRect(HW - 1, 0, 1, this.H); ctx.fillRect(0, HH - 1, this.W, 1);
   ctx.textAlign = 'start';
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
  syncBar() {
   const s = this.sel;
   if (document.activeElement !== this.nameBox) this.nameBox.value = s.r0 === s.r1 && s.c0 === s.c1 || (this.mergeMap.get(s.r * 16384 + s.c) && rangeStr(this.mergeMap.get(s.r * 16384 + s.c)) === rangeStr(s)) ? A(s.r, s.c) : rangeStr(s);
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
   const vals = [];
   let count = 0;
   const g = this.sel;
   if ((g.r1 - g.r0 + 1) * (g.c1 - g.c0 + 1) > 1) this.rangeCells(g, (r, c, a) => { const cell = this.sh.cells[a]; if (!cell || cell.v == null || cell.v === '') return; count++; const v = this.book.value(this.active, a); if (typeof v === 'number') vals.push(v); });
   if (count < 2) { this.stat.hidden = true; return; }
   this.stat.hidden = false;
   const sum = vals.reduce((p, v) => p + v, 0);
   const res = { sum, avg: vals.length ? sum / vals.length : 0, min: vals.length ? Math.min(...vals) : 0, max: vals.length ? Math.max(...vals) : 0, count, countNum: vals.length };
   const fmt = n => typeof n === 'number' ? (Number.isInteger(n) ? n.toLocaleString() : (+n.toPrecision(10)).toLocaleString(undefined, { maximumFractionDigits: 6 })) : n;
   const label = (STAT_KINDS.find(k => k[0] === this.statKind) || STAT_KINDS[0])[1];
   this.stat.innerHTML = '<span></span>' + icon('chevron_down', 16);
   this.stat.firstChild.textContent = label + ': ' + fmt(res[this.statKind]);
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
   inp.addEventListener('copy', e => this.copy(e, false));
   inp.addEventListener('cut', e => this.copy(e, true));
   inp.addEventListener('paste', e => this.paste(e));
   inp.addEventListener('blur', () => setTimeout(() => { if (this.editing && document.activeElement !== this.input && document.activeElement !== this.fx && !this.pointing) this.commit(); }, 0));
   // formula bar
   this.fx.addEventListener('focus', () => { if (!this.editing) this.beginEdit(this.fx.value, 'bar', false); });
   this.fx.addEventListener('input', () => { if (!this.editing) this.beginEdit(this.fx.value, 'bar', false); this.input.value = this.fx.value; this.fitInput(); this.markRef(); });
   this.fx.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.altKey) { e.preventDefault(); this.commit(); this.move(1, 0); this.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); this.cancel(); this.focus(); }
    else if (e.key === 'Tab') { e.preventDefault(); this.commit(); this.move(0, e.shiftKey ? -1 : 1); this.focus(); }
   });
   this.nameBox.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); const g = parseRange(this.nameBox.value.trim().toUpperCase()); if (g) { this.select(g.r0, g.c0); if (g.r1 !== g.r0 || g.c1 !== g.c0) this.select(g.r1, g.c1, true); } else snackbar('셀 주소를 A1이나 B2:D5처럼 입력하세요.'); this.focus(); }
    if (e.key === 'Escape') { this.syncBar(); this.focus(); }
   });
   this.nameBox.addEventListener('focus', () => this.nameBox.select());
  }
  hit(e) {
   const r = this.canvas.getBoundingClientRect();
   const x = e.clientX - r.left, y = e.clientY - r.top;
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
    cap(ev => { const q = this.hit(ev); if (q.r >= 0 && q.c >= 0) this.select(Math.max(0, q.r), Math.max(0, q.c), true, true); });
   } else if (t.kind === 'col' || t.kind === 'row') {
    const isCol = t.kind === 'col';
    const start = isCol ? (e.shiftKey ? this.sel.ac : t.c) : (e.shiftKey ? this.sel.ar : t.r);
    const apply = end => { if (isCol) { Object.assign(this.sel, { r: 0, c: start, ar: 0, ac: start }); this.setRange(0, start, this.nRows - 1, end); } else { Object.assign(this.sel, { r: start, c: 0, ar: start, ac: 0 }); this.setRange(start, 0, end, this.nCols - 1); } this.syncBar(); this.syncToolbar(); this.syncStat(); this.draw(); };
    apply(isCol ? t.c : t.r);
    cap(ev => { const q = this.hit(ev); const v = isCol ? this.colAt(q.x) : this.rowAt(q.y); if (v >= 0) apply(v); });
   } else if (t.kind === 'corner') { this.selectAll(); }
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
   if (/^Arrow/.test(k)) { e.preventDefault(); this.move(k === 'ArrowDown' ? 1 : k === 'ArrowUp' ? -1 : 0, k === 'ArrowRight' ? 1 : k === 'ArrowLeft' ? -1 : 0, e.shiftKey, mod); return; }
   if (k === 'Enter') { e.preventDefault(); if (e.shiftKey) this.move(-1, 0); else this.move(1, 0); return; }
   if (k === 'Tab') { e.preventDefault(); this.move(0, e.shiftKey ? -1 : 1); return; }
   if (k === 'Home') { e.preventDefault(); mod ? this.select(0, 0, e.shiftKey) : this.select(this.sel.r, 0, e.shiftKey); return; }
   if (k === 'End') { e.preventDefault(); mod ? this.select(this.used.r, this.used.c, e.shiftKey) : this.select(this.sel.r, this.used.c, e.shiftKey); return; }
   if (k === 'PageDown' || k === 'PageUp') { e.preventDefault(); const n = Math.max(1, Math.floor((this.H - this.HH) / (DEF_H * this.zoom)) - 1); this.move(k === 'PageDown' ? n : -n, 0, e.shiftKey); return; }
   if (k === 'F2') { e.preventDefault(); this.beginEdit(this.rawText(this.sh.cells[A(this.sel.r, this.sel.c)]), 'edit', false); return; }
   if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); this.clearValues(); return; }
   if (k === 'Escape') { if (this.copyMark) { this.copyMark = null; this.draw(); } return; }
   if (mod) {
    if (lk === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); }
    else if (lk === 'y' || (lk === 'z' && e.shiftKey)) { e.preventDefault(); this.redo(); }
    else if (lk === 'b') { e.preventDefault(); this.toggleStyle('b'); }
    else if (lk === 'i') { e.preventDefault(); this.toggleStyle('i'); }
    else if (lk === 'u') { e.preventDefault(); this.toggleStyle('u'); }
    else if (lk === 'a') { e.preventDefault(); this.selectAll(); }
    else if (lk === 'f') { e.preventDefault(); this.openFind(false); }
    else if (lk === 'h') { e.preventDefault(); this.openFind(true); }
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
  readOnlyCell() { return false; }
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
   this.record('sheet');
   this.writeInput(ed.r, ed.c, text);
   this.after();
  }
  cancel() { this.endEdit(); this.syncBar(); }
  endEdit() {
   this.editing = null; this.refMark = null; this.pointing = false;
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
   const before = el.value.slice(0, el.selectionStart);
   const m = /(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?)$/.exec(before);
   this.pointing = false;
   this.refMark = el.value[0] === '=' && m ? parseRange(m[1].replace(/\$/g, '').toUpperCase()) : null;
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
  updateAc() {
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
   list.forEach((f, i) => { const b = h('button.mi.sl', { type: 'button', role: 'option', 'aria-selected': String(i === 0) }, h('span.lbl', null, h('b', { text: f.slice(0, q.length) }), f.slice(q.length))); b.addEventListener('mousedown', ev => { ev.preventDefault(); this.acIndex = i; this.acAccept(); }); this.ac.append(b); });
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
   this.hideAc(); this.fitInput();
  }
  hideAc() { if (this.ac) { this.ac.hidden = true; this.acList = []; this.acIndex = -1; } }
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
   const q = h('input', { placeholder: '함수 이름', 'aria-label': '함수 검색' });
   const list = h('div.sh-fnlist');
   const render = () => { list.innerHTML = ''; FM.FUNCTIONS.filter(f => f.includes(q.value.trim().toUpperCase())).forEach(f => { const b = h('button.mi.sl', { type: 'button', text: f }); b.onclick = () => { root.WUI.closeDialog && root.WUI.closeDialog(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); setTimeout(() => this.startFunction(f), 50); }; list.append(b); }); };
   q.addEventListener('input', render); render();
   dialog({ title: '함수 ' + FM.FUNCTIONS.length + '개', body: h('div.stack', null, h('div.field.compact', null, q), list), onOpen: () => q.focus(), actions: [{ label: '닫기', value: true }] });
  }

  // ---------- mutations ----------
  record(scope) {
   const snap = scope === 'book' ? { kind: 'book', sheets: clone(this.sheets), active: this.active } : { kind: 'sheet', idx: this.active, data: clone(this.sh) };
   snap.sel = clone(this.sel);
   this.history.push(snap);
   if (this.history.length > 60) this.history.shift();
   this.future = [];
  }
  current(like) { return like.kind === 'book' ? { kind: 'book', sheets: clone(this.sheets), active: this.active, sel: clone(this.sel) } : { kind: 'sheet', idx: like.idx, data: clone(this.sheets[like.idx]), sel: clone(this.sel) }; }
  apply(s) {
   if (s.kind === 'book') { this.sheets.length = 0; s.sheets.forEach(x => this.sheets.push(x)); this.active = Math.min(s.active, this.sheets.length - 1); }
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
   this.book.sheets = this.sheets;
   this.book.invalidate();
   if (!noDims) this.computeDims(); else this.layout();
   this.ctx.changed();
   this.syncBar(); this.syncToolbar(); this.syncStat();
   this.draw();
  }
  setSize(isCol, i, px) {
   const sh = this.sh;
   if (isCol) { sh.cols = sh.cols || {}; if (px === DEF_W) delete sh.cols[FM.colName(i)]; else sh.cols[FM.colName(i)] = px; }
   else { sh.rows = sh.rows || {}; if (px === DEF_H) delete sh.rows[i + 1]; else sh.rows[i + 1] = px; }
  }
  autofit(isCol, idx) {
   const ctx = this.canvas.getContext('2d');
   this.record('sheet');
   if (isCol) {
    let w = 30;
    for (const a in this.sh.cells) { const p = FM.parseAddr(a); if (!p || p.c !== idx || this.mergeMap.has(p.r * 16384 + p.c)) continue; const v = this.cellView(p.r, p.c); if (!v || !v.text) continue; ctx.font = this.styleFont(v.s, 1); w = Math.max(w, Math.ceil(ctx.measureText(v.text).width) + 10); }
    this.setSize(true, idx, Math.min(600, w));
   } else this.setSize(false, idx, DEF_H);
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
   return FORMATS.map(f => f === '-' ? '-' : { label: f.label, check: cur === f.fmt, key: f.ex || '', run: () => this.setFormat(f.fmt) }).concat(['-', { label: '맞춤 숫자 형식…', run: async () => { const v = await prompt('맞춤 숫자 형식', cur, { label: '형식 (예: #,##0.0 "개")' }); if (v != null) this.setFormat(v.trim()); } }]);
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
    { label: '모두 병합', disabled: !multi, run: () => this.merge('all') },
    { label: '가로로 병합', disabled: s.c0 === s.c1, run: () => this.merge('h') },
    { label: '세로로 병합', disabled: s.r0 === s.r1, run: () => this.merge('v') },
    { label: '병합 해제', disabled: !this.mergeList.some(g => g.r1 >= s.r0 && g.r0 <= s.r1 && g.c1 >= s.c0 && g.c0 <= s.c1), run: () => this.merge('none') }];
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
    if (lost && !(await confirm('셀을 병합할까요?', '병합하면 왼쪽 위 셀의 값만 남고 나머지 ' + lost + '개 셀의 값은 지워집니다.', '병합'))) return;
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
     else if (allNum && n > 1) v = +(nums[back ? 0 : n - 1] + step * (back ? -(k + 1) : k + 1)).toPrecision(15);
     else if (allNum && n === 1) v = from.v;
     else if (textNum[idx] && cells.length === 1) { const m = textNum[idx]; const num = +m[2] + (back ? -(k + 1) : k + 1); v = m[1] + String(Math.max(0, num)).padStart(m[2].length, '0'); }
     sh.cells[a] = from.s ? { v, s: clone(from.s) } : { v };
    });
   }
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
  fillDir(dir) {
   const s = clone(this.sel);
   if (dir === 'down' && s.r1 > s.r0) this.fill({ r0: s.r0, r1: s.r0, c0: s.c0, c1: s.c1 }, s);
   else if (dir === 'right' && s.c1 > s.c0) this.fill({ r0: s.r0, r1: s.r1, c0: s.c0, c1: s.c0 }, s);
  }

  // rows / columns
  insert(axis, at, count) {
   this.record('book');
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
   delete this.filters[this.active];
   this.after();
  }
  rowColItems() {
   const s = this.sel;
   const nr = s.r1 - s.r0 + 1, nc = s.c1 - s.c0 + 1;
   const wholeRows = s.c0 === 0 && s.c1 >= this.nCols - 1, wholeCols = s.r0 === 0 && s.r1 >= this.nRows - 1;
   return [
    { label: '위에 행 ' + nr + '개 삽입', icon: 'move_up', run: () => this.insert('row', s.r0, nr) },
    { label: '아래에 행 ' + nr + '개 삽입', icon: 'move_down', run: () => this.insert('row', s.r1 + 1, nr) },
    { label: '왼쪽에 열 ' + nc + '개 삽입', icon: 'chevron_left', run: () => this.insert('col', s.c0, nc) },
    { label: '오른쪽에 열 ' + nc + '개 삽입', icon: 'chevron_right', run: () => this.insert('col', s.c1 + 1, nc) },
    '-',
    { label: wholeCols ? '열 ' + nc + '개 삭제' : '행 ' + (wholeRows || !wholeCols ? nr : nr) + '개 삭제', icon: 'delete', run: () => wholeCols ? this.insert('col', s.c0, -nc) : this.insert('row', s.r0, -nr) },
    !wholeCols ? { label: '열 ' + nc + '개 삭제', icon: 'delete', run: () => this.insert('col', s.c0, -nc) } : null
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
    { label: '행 고정 안 함', check: !f.r, run: () => this.setFreeze(0, null) },
    { label: '1행', check: f.r === 1, run: () => this.setFreeze(1, null) },
    { label: '2행', check: f.r === 2, run: () => this.setFreeze(2, null) },
    { label: '현재 행(' + (this.sel.r + 1) + ')까지', check: f.r === this.sel.r + 1 && f.r > 2, run: () => this.setFreeze(this.sel.r + 1, null) },
    '-',
    { label: '열 고정 안 함', check: !f.c, run: () => this.setFreeze(null, 0) },
    { label: '1열', check: f.c === 1, run: () => this.setFreeze(null, 1) },
    { label: '2열', check: f.c === 2, run: () => this.setFreeze(null, 2) },
    { label: '현재 열(' + FM.colName(this.sel.c) + ')까지', check: f.c === this.sel.c + 1 && f.c > 2, run: () => this.setFreeze(null, this.sel.c + 1) }];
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
  sortRange(g, col, desc, header) {
   this.record('sheet');
   const sh = this.sh;
   const start = header ? g.r0 + 1 : g.r0;
   const rows = range(start, g.r1).map(r => ({ r, cells: range(g.c0, g.c1).map(c => sh.cells[A(r, c)]), key: (() => { const a = A(r, col), x = sh.cells[a]; return x && x.v != null && x.v !== '' ? this.book.value(this.active, a) : null; })() }));
   rows.sort((a, b) => {
    const x = a.key, y = b.key;
    if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
    const tx = typeof x === 'number' ? 0 : 1, ty = typeof y === 'number' ? 0 : 1;
    if (tx !== ty) return tx - ty;
    const d = tx === 0 ? x - y : String(x).localeCompare(String(y), 'ko', { numeric: true });
    return desc ? -d : d;
   });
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
   if (g.r1 <= g.r0) { snackbar('정렬할 데이터가 두 행 이상 필요합니다.'); return; }
   let header = this.hasHeader(g);
   const sw = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(header) });
   const colSel = h('select');
   const fill = () => { colSel.innerHTML = ''; range(g.c0, g.c1).forEach(c => { const x = this.sh.cells[A(g.r0, c)]; colSel.append(h('option', { value: c, text: header && x && x.v != null ? String(x.v) : '열 ' + FM.colName(c), selected: c === this.sel.c || null })); }); };
   sw.onclick = () => { header = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', String(header)); fill(); };
   fill();
   const order = h('select', null, h('option', { value: 'a', text: '오름차순 (A→Z, 1→9)' }), h('option', { value: 'd', text: '내림차순 (Z→A, 9→1)' }));
   const body = h('div.stack', null, h('div.t-body-m', { text: '범위 ' + rangeStr(g) }), h('div.row', null, h('span', { text: '첫 행은 머리글' }), sw), h('div.field', null, h('label', { text: '정렬 기준' }), colSel), h('div.field', null, h('label', { text: '순서' }), order));
   const ok = await dialog({ title: '범위 정렬', body, actions: [{ label: '취소', value: false }, { label: '정렬', value: true, default: true }] });
   if (ok) this.sortRange(g, +colSel.value, order.value === 'd', header);
  }
  quickSort(desc) { const g = this.dataRange(); this.sortRange(g, this.sel.c, desc, g.r1 > g.r0 && this.hasHeader(g)); }
  removeDuplicates() {
   const g = this.dataRange(), sh = this.sh;
   const header = this.hasHeader(g);
   this.record('sheet');
   const seen = new Set(), keep = [];
   for (let r = header ? g.r0 + 1 : g.r0; r <= g.r1; r++) {
    const key = range(g.c0, g.c1).map(c => { const x = sh.cells[A(r, c)]; return x && x.v != null ? String(this.book.value(this.active, A(r, c))) : ''; }).join('\u0001');
    if (seen.has(key)) continue;
    seen.add(key); keep.push(range(g.c0, g.c1).map(c => sh.cells[A(r, c)]));
   }
   const start = header ? g.r0 + 1 : g.r0, removed = g.r1 - start + 1 - keep.length;
   if (!removed) { this.history.pop(); snackbar('중복된 행이 없습니다.'); return; }
   for (let r = start; r <= g.r1; r++) range(g.c0, g.c1).forEach((c, j) => { const src = keep[r - start]; const cell = src && src[j]; if (cell) sh.cells[A(r, c)] = cell; else delete sh.cells[A(r, c)]; });
   this.after();
   snackbar('중복된 행 ' + removed + '개를 삭제했습니다.');
  }
  trimSpaces() {
   this.record('sheet'); let n = 0;
   this.rangeCells(null, (r, c, a) => { const x = this.sh.cells[a]; if (x && typeof x.v === 'string' && !isFormula(x.v)) { const t = x.v.replace(/\s+/g, ' ').trim(); if (t !== x.v) { x.v = t; n++; } } });
   if (!n) { this.history.pop(); snackbar('정리할 공백이 없습니다.'); return; }
   this.after(); snackbar(n + '개 셀의 공백을 정리했습니다.');
  }
  async splitText() {
   const sepSel = h('select', null, [['auto', '자동 감지'], [',', '쉼표'], [';', '세미콜론'], ['.', '마침표'], [' ', '공백'], ['\t', '탭']].map(([v, l]) => h('option', { value: v, text: l })));
   const ok = await dialog({ title: '텍스트를 열로 분할', size: 'narrow', body: h('div.field', null, h('label', { text: '구분자' }), sepSel), actions: [{ label: '취소', value: false }, { label: '분할', value: true, default: true }] });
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

  // filter (a view: hidden rows are not written to the file)
  toggleFilter() {
   if (this.filters[this.active]) { delete this.filters[this.active]; this.layout(); this.draw(); this.syncToolbar(); return; }
   const g = this.dataRange();
   if (g.r1 <= g.r0) { snackbar('필터를 만들 데이터를 선택하세요.'); return; }
   this.filters[this.active] = { r0: g.r0, r1: g.r1, c0: g.c0, c1: g.c1, hiddenBy: {}, hidden: new Set() };
   this.layout(); this.draw(); this.syncToolbar();
  }
  filterMenu(c, e) {
   const f = this.filters[this.active];
   const vals = new Map();
   for (let r = f.r0 + 1; r <= f.r1; r++) { const a = A(r, c), x = this.sh.cells[a]; const t = x && x.v != null ? FM.formatValue(this.book.value(this.active, a), x.s && x.s.fmt) : ''; vals.set(t, (vals.get(t) || 0) + 1); }
   const hidden = f.hiddenBy[c] || new Set();
   const keys = Array.from(vals.keys()).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })).slice(0, 300);
   const box = h('div.sh-filter');
   const checks = keys.map(k => { const cb = h('input', { type: 'checkbox', checked: !hidden.has(k) || null }); box.append(h('label.mi', null, cb, h('span.lbl', { text: k === '' ? '(빈 셀)' : k }), h('span.key', { text: String(vals.get(k)) }))); return [k, cb]; });
   const all = h('button.btn.text.xs', { type: 'button', text: '모두 선택' }); all.onclick = () => checks.forEach(([, cb]) => cb.checked = true);
   const none = h('button.btn.text.xs', { type: 'button', text: '모두 해제' }); none.onclick = () => checks.forEach(([, cb]) => cb.checked = false);
   const apply = h('button.btn.filled.xs', { type: 'button', text: '확인' });
   apply.onclick = () => { root.WUI.closeMenus(0); f.hiddenBy[c] = new Set(checks.filter(([, cb]) => !cb.checked).map(([k]) => k)); this.refilter(); };
   menu({ x: e.clientX, y: e.clientY }, [
    { label: '오름차순 정렬', icon: 'sort', run: () => { this.sortRange(f, c, false, true); this.refilter(); } },
    { label: '내림차순 정렬', icon: 'sort', run: () => { this.sortRange(f, c, true, true); this.refilter(); } }, '-',
    { node: h('div', { style: { display: 'flex', gap: '4px', padding: '0 8px' } }, all, none) }, { node: box },
    { node: h('div', { style: { display: 'flex', justifyContent: 'flex-end', padding: '8px 12px 4px' } }, apply) }], { focus: false });
  }
  refilter() {
   const f = this.filters[this.active]; if (!f) return;
   f.hidden = new Set();
   for (let r = f.r0 + 1; r <= f.r1; r++) for (const c in f.hiddenBy) { const a = A(r, +c), x = this.sh.cells[a]; const t = x && x.v != null ? FM.formatValue(this.book.value(this.active, a), x.s && x.s.fmt) : ''; if (f.hiddenBy[c].has(t)) { f.hidden.add(r); break; } }
   this.layout(); this.draw();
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
   this.clip = { text, cells, g, sheet: this.active, cut };
   this.copyMark = Object.assign({ sheet: this.active }, g);
   this.draw();
  }
  paste(e, valuesOnly) {
   if (this.editing) return;
   e && e.preventDefault();
   const text = e ? (e.clipboardData.getData('text/plain') || '') : (this._pasteText || '');
   const s = this.sel, sh = this.sh;
   this.record('sheet');
   let block;
   if (this.clip && text.replace(/\r/g, '') === this.clip.text.replace(/\r/g, '')) {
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
    if (src.cut) { this.clip = null; this.copyMark = null; }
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
  async pasteValuesOnly() {
   try { this._pasteText = await navigator.clipboard.readText(); this.paste(null, true); }
   catch (_) { snackbar('클립보드를 읽지 못했습니다. Ctrl+Shift+V를 눌러 보세요.'); }
  }
  clipAction(kind) {
   this.focus();
   if (kind === 'paste' || kind === 'values') {
    if (kind === 'values') return this.pasteValuesOnly();
    navigator.clipboard.readText().then(t => { this._pasteText = t; this.paste(null); }, () => snackbar('Ctrl+V를 눌러 붙여넣으세요.'));
    return;
   }
   if (!document.execCommand(kind)) snackbar((kind === 'copy' ? 'Ctrl+C' : 'Ctrl+X') + '를 눌러 주세요.');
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
    { label: '잘라내기', icon: 'cut', key: 'Ctrl+X', run: () => this.clipAction('cut') },
    { label: '복사', icon: 'copy', key: 'Ctrl+C', run: () => this.clipAction('copy') },
    { label: '붙여넣기', icon: 'paste', key: 'Ctrl+V', run: () => this.clipAction('paste') },
    { label: '값만 붙여넣기', icon: 'paste', key: 'Ctrl+Shift+V', run: () => this.clipAction('values') },
    '-'].concat(this.rowColItems(), ['-',
    t.kind === 'col' ? { label: '열 너비 맞춤', icon: 'drag', run: () => range(this.sel.c0, this.sel.c1).forEach(c => this.autofit(true, c)) } : null,
    t.kind === 'col' || t.kind === 'cell' ? { label: '오름차순 정렬', icon: 'sort', run: () => this.quickSort(false) } : null,
    t.kind === 'col' || t.kind === 'cell' ? { label: '내림차순 정렬', icon: 'sort', run: () => this.quickSort(true) } : null,
    '-',
    { label: '값 지우기', icon: 'clear', key: 'Delete', run: () => this.clearValues() },
    { label: '서식 지우기', icon: 'format_clear', key: 'Ctrl+\\', run: () => this.applyStyle(null) }]).filter(Boolean);
   menu({ x: e.clientX, y: e.clientY }, items);
  }

  // ---------- sheets ----------
  renderTabs() {
   const t = this.tabs;
   t.innerHTML = '';
   this.sheets.forEach((sh, i) => {
    if (sh.hidden) return;
    const b = h('button.sh-tab.sl', { type: 'button', 'aria-selected': String(i === this.active), role: 'tab' }, h('span', { text: sh.name }), i === this.active ? h('span.dd', { html: icon('chevron_down', 16) }) : null);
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
  uniqueName(base) { let n = this.sheets.length + 1, name = base || '시트' + n; while (this.sheets.some(s => s.name === name)) name = (base ? base + ' ' : '시트') + (++n); return name; }
  addSheet() { this.record('book'); this.sheets.push({ name: this.uniqueName(), cells: {}, cols: {}, rows: {}, merges: [] }); this.after(true); this.renderTabs(); this.switchSheet(this.sheets.length - 1); }
  async renameSheet(i) {
   const v = await prompt('시트 이름 바꾸기', this.sheets[i].name, { label: '이름', validate: v => !v.trim() ? '이름을 입력하세요.' : /[\\/?*[\]:]/.test(v) ? '\\ / ? * [ ] : 는 쓸 수 없습니다.' : this.sheets.some((s, j) => j !== i && s.name === v.trim()) ? '같은 이름의 시트가 있습니다.' : v.length > 31 ? '31자까지 쓸 수 있습니다.' : null });
   if (v == null || v.trim() === this.sheets[i].name) return;
   this.record('book');
   const old = this.sheets[i].name, nu = v.trim();
   const q = n => /^[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*$/.test(n) ? n : "'" + n.replace(/'/g, "''") + "'";
   this.sheets.forEach(sh => { for (const a in sh.cells) { const x = sh.cells[a]; if (isFormula(x.v) && x.v.includes(old)) x.v = x.v.split(q(old) + '!').join(q(nu) + '!'); } });
   this.sheets[i].name = nu;
   this.after(true); this.renderTabs();
  }
  tabMenu(anchor, i) {
   const visible = this.sheets.filter(s => !s.hidden).length;
   menu(anchor, [
    { label: '이름 바꾸기', icon: 'edit', run: () => this.renameSheet(i) },
    { label: '복제', icon: 'duplicate', run: () => { this.record('book'); const c = clone(this.sheets[i]); c.name = this.uniqueName(this.sheets[i].name + ' 사본'); this.sheets.splice(i + 1, 0, c); this.after(true); this.switchSheet(i + 1); this.renderTabs(); } },
    { label: '왼쪽으로 이동', icon: 'chevron_left', disabled: i === 0, run: () => this.moveSheet(i, -1) },
    { label: '오른쪽으로 이동', icon: 'chevron_right', disabled: i === this.sheets.length - 1, run: () => this.moveSheet(i, 1) },
    { label: '시트 숨기기', icon: 'eye', disabled: visible < 2, run: () => { this.record('book'); this.sheets[i].hidden = true; const n = this.sheets.findIndex(s => !s.hidden); this.after(true); this.active = -1; this.switchSheet(n); } },
    '-',
    { label: '삭제', icon: 'delete', danger: true, disabled: this.sheets.length < 2 || visible < 2, run: async () => { if (!(await confirm('‘' + this.sheets[i].name + '’ 시트를 삭제할까요?', '실행 취소로 되돌릴 수 있습니다.', '삭제', { danger: true }))) return; this.record('book'); this.sheets.splice(i, 1); this.active = -1; this.after(true); this.switchSheet(Math.max(0, Math.min(i, this.sheets.length - 1))); } }
   ]);
  }
  moveSheet(i, d) { this.record('book'); const [x] = this.sheets.splice(i, 1); this.sheets.splice(i + d, 0, x); this.active = i + d; this.after(true); this.renderTabs(); }
  sheetList(anchor) {
   menu(anchor, this.sheets.map((s, i) => ({ label: s.name + (s.hidden ? ' (숨김)' : ''), check: i === this.active, run: () => { if (s.hidden) { this.record('book'); s.hidden = false; this.after(true); } this.active = this.active === i ? -1 : this.active; this.switchSheet(i); this.renderTabs(); } })), { side: 'top' });
  }

  // ---------- find / replace ----------
  openFind(replace) {
   const panel = this.side;
   panel.hidden = false; panel.innerHTML = '';
   const q = h('input', { placeholder: '찾을 내용', 'aria-label': '찾을 내용' });
   const rep = h('input', { placeholder: '바꿀 내용', 'aria-label': '바꿀 내용' });
   const count = h('span.t-body-s.muted');
   const opt = (label, on) => { const s = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(!!on), 'aria-label': label }); s.onclick = () => { s.setAttribute('aria-checked', String(s.getAttribute('aria-checked') !== 'true')); hits = null; }; return [s, h('div.row', null, h('span', { text: label }), s)]; };
   const [caseS, caseRow] = opt('대소문자 구분'), [wholeS, wholeRow] = opt('셀 전체 일치'), [allS, allRow] = opt('모든 시트'), [fxS, fxRow] = opt('수식에서도 찾기');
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
    if (!hits.length) { count.textContent = q.value ? '결과 없음' : ''; return; }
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
   const replaceOne = () => { if (!hits) search(); if (cur < 0) { go(1); return; } const x = hits[cur]; if (!x) return; this.record('book'); if (replaceIn(x)) this.after(); hits = null; search(); if (hits.length) { cur = Math.min(cur, hits.length - 1) - 1; go(1); } else count.textContent = '결과 없음'; };
   const replaceAll = () => { search(); if (!hits.length) { count.textContent = '결과 없음'; return; } this.record('book'); let n = 0; hits.forEach(x => { if (replaceIn(x)) n++; }); this.after(); hits = null; snackbar(n + '개를 바꿨습니다.'); };
   const close = () => { panel.hidden = true; this.focus(); };
   panel.append(h('header', null, h('h3', { text: '찾기 및 바꾸기' }), iconButton('close', '닫기', close)),
    h('div.scroll', null, h('div', { style: { display: 'grid', gap: '10px' } },
     h('div.field.compact', null, q), h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, count, h('span', { style: { flex: 1 } }), iconButton('chevron_up', '이전', () => go(-1), 'sm'), iconButton('chevron_down', '다음', () => go(1), 'sm')),
     caseRow, wholeRow, allRow, fxRow,
     replace ? h('div.field.compact', null, rep) : null,
     replace ? h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } }, button('바꾸기', { kind: 'tonal xs', onclick: replaceOne }), button('모두 바꾸기', { kind: 'filled xs', onclick: replaceAll })) : null)));
   root.WMotion.animate(panel, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
   setTimeout(() => q.focus(), 30);
  }

  // ---------- menus ----------
  setZoom(z) { this.zoom = z; this.palette = null; this.layout(); this.tbEls.zoom.set(Math.round(z * 100) + '%'); this.draw(); }
  menus() {
   return [
    { label: '수정', items: () => [
     { label: '실행 취소', icon: 'undo', key: 'Ctrl+Z', disabled: !this.history.length, run: () => this.undo() },
     { label: '다시 실행', icon: 'redo', key: 'Ctrl+Y', disabled: !this.future.length, run: () => this.redo() }, '-',
     { label: '잘라내기', icon: 'cut', key: 'Ctrl+X', run: () => this.clipAction('cut') },
     { label: '복사', icon: 'copy', key: 'Ctrl+C', run: () => this.clipAction('copy') },
     { label: '붙여넣기', icon: 'paste', key: 'Ctrl+V', run: () => this.clipAction('paste') },
     { label: '값만 붙여넣기', icon: 'paste', key: 'Ctrl+Shift+V', run: () => this.clipAction('values') }, '-',
     { label: '아래로 채우기', key: 'Ctrl+D', run: () => this.fillDir('down') },
     { label: '오른쪽으로 채우기', key: 'Ctrl+R', run: () => this.fillDir('right') },
     { label: '값 지우기', icon: 'clear', key: 'Delete', run: () => this.clearValues() }, '-',
     { label: '찾기', icon: 'search', key: 'Ctrl+F', run: () => this.openFind(false) },
     { label: '찾기 및 바꾸기', icon: 'find_replace', key: 'Ctrl+H', run: () => this.openFind(true) }] },
    { label: '보기', items: () => [
     { label: '고정', icon: 'freeze', sub: () => this.freezeItems() },
     { label: '눈금선', check: this.showGrid[this.active] !== false && !this.sh.noGrid, run: () => { const on = this.showGrid[this.active] !== false && !this.sh.noGrid; this.record('sheet'); this.sh.noGrid = on || undefined; if (!on) delete this.sh.noGrid; this.showGrid[this.active] = !on; this.after(true); } },
     { label: '확대/축소', icon: 'zoom_in', sub: () => [50, 75, 90, 100, 125, 150, 200].map(z => ({ label: z + '%', check: Math.round(this.zoom * 100) === z, run: () => this.setZoom(z / 100) })) }] },
    { label: '삽입', items: () => this.rowColItems().slice(0, 4).concat(['-',
     { label: '시트', icon: 'add', run: () => this.addSheet() },
     { label: '함수', icon: 'functions', sub: () => COMMON_FN.map(f => ({ label: f, run: () => this.startFunction(f) })).concat(['-', { label: '모든 함수…', run: () => this.allFunctions() }]) },
     { label: '오늘 날짜', icon: 'calendar', key: 'Ctrl+;', run: () => this.setValue(this.sel.r, this.sel.c, this.todaySerial(), 'yyyy-mm-dd') }]) },
    { label: '서식', items: () => [
     { label: '숫자', icon: 'decimal_more', sub: () => this.formatItems() },
     { label: '텍스트', icon: 'bold', sub: () => [{ label: '굵게', key: 'Ctrl+B', check: !!this.curStyle().b, run: () => this.toggleStyle('b') }, { label: '기울임꼴', key: 'Ctrl+I', check: !!this.curStyle().i, run: () => this.toggleStyle('i') }, { label: '밑줄', key: 'Ctrl+U', check: !!this.curStyle().u, run: () => this.toggleStyle('u') }, { label: '취소선', key: 'Alt+Shift+5', check: !!this.curStyle().s, run: () => this.toggleStyle('s') }] },
     { label: '맞춤', icon: 'align_left', sub: () => [['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']].map(([v, l]) => ({ label: l, check: this.curStyle().align === v, run: () => this.applyStyle({ align: v }) })).concat(['-'], [['top', '위'], ['middle', '가운데'], ['bottom', '아래']].map(([v, l]) => ({ label: '세로 ' + l, check: (this.curStyle().valign || 'bottom') === v, run: () => this.applyStyle({ valign: v === 'bottom' ? null : v }) }))) },
     { label: '텍스트 줄바꿈', icon: 'wrap', check: !!this.curStyle().wrap, run: () => this.applyStyle({ wrap: this.curStyle().wrap ? null : true }) },
     { label: '셀 병합', icon: 'merge', sub: () => this.mergeItems() },
     { label: '테두리', icon: 'borders', sub: () => [{ label: '모든 테두리', run: () => this.applyStyle({ border: 1 }) }, { label: '테두리 없음', run: () => this.applyStyle({ border: null }) }] }, '-',
     { label: '열 너비 맞춤', icon: 'drag', run: () => range(this.sel.c0, Math.min(this.sel.c1, this.used.c)).forEach(c => this.autofit(true, c)) },
     { label: '서식 지우기', icon: 'format_clear', key: 'Ctrl+\\', run: () => this.applyStyle(null) }] },
    { label: '데이터', items: () => [
     { label: '오름차순 정렬 (A→Z)', icon: 'sort', run: () => this.quickSort(false) },
     { label: '내림차순 정렬 (Z→A)', icon: 'sort', run: () => this.quickSort(true) },
     { label: '범위 정렬…', icon: 'sort', run: () => this.sortDialog() }, '-',
     { label: this.filters[this.active] ? '필터 삭제' : '필터 만들기', icon: 'filter', run: () => this.toggleFilter() }, '-',
     { label: '중복 항목 삭제', icon: 'delete', run: () => this.removeDuplicates() },
     { label: '공백 정리', icon: 'clear', run: () => this.trimSpaces() },
     { label: '텍스트를 열로 분할…', icon: 'view_sidebar', run: () => this.splitText() }] }
   ];
  }

  // ---------- output ----------
  getModel() {
   if (this.editing) this.commit();
   const sheets = this.sheets.map(s => { const c = Object.assign({}, s); return c; });
   const book = new FM.Book(sheets);
   sheets.forEach((s, si) => { for (const a in s.cells) { const x = s.cells[a]; if (isFormula(x.v)) { try { const v = book.value(si, a); if (v != null && typeof v !== 'object') x.c = v; } catch (_) { /* keep old cache */ } } } });
   return { kind: 'sheets', sheets, active: this.active, source: this.source };
  }
  printHtml() {
   const sh = this.sh, u = this.used;
   const cols = range(0, u.c).map(c => '<col style="width:' + ((sh.cols && sh.cols[FM.colName(c)]) != null ? sh.cols[FM.colName(c)] : DEF_W) + 'px">').join('');
   const covered = new Set(); const span = new Map();
   for (const g of this.mergeList) { span.set(g.r0 * 16384 + g.c0, g); for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) if (r !== g.r0 || c !== g.c0) covered.add(r * 16384 + c); }
   const rows = range(0, u.r).map(r => '<tr>' + range(0, u.c).map(c => {
    if (covered.has(r * 16384 + c)) return '';
    const v = this.cellView(r, c), g = span.get(r * 16384 + c);
    const s = v ? v.s : {};
    const css = [s.b ? 'font-weight:bold' : '', s.i ? 'font-style:italic' : '', s.color ? 'color:#' + s.color : '', s.bg ? 'background:#' + s.bg : '', s.size ? 'font-size:' + s.size + 'pt' : '', s.font ? 'font-family:"' + s.font + '"' : '', 'text-align:' + (s.align || (v && typeof v.val === 'number' ? 'right' : 'left')), s.border ? 'border:1px solid #000' : '', s.wrap ? 'white-space:pre-wrap' : 'white-space:nowrap'].filter(Boolean).join(';');
    return '<td' + (g ? ' colspan="' + (g.c1 - g.c0 + 1) + '" rowspan="' + (g.r1 - g.r0 + 1) + '"' : '') + ' style="' + css + '">' + root.WXml.escHtml(v ? v.text : '') + '</td>';
   }).join('') + '</tr>').join('');
   return '<table class="sh-print"><colgroup>' + cols + '</colgroup>' + rows + '</table>';
  }
  stats() { let n = 0; this.sheets.forEach(s => n += Object.keys(s.cells).length); return [['시트', String(this.sheets.length)], ['값이 있는 셀', n.toLocaleString() + '개']]; }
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
  let m = /^([-+]?)(₩|\$|￦)?\s*([\d,]*\.?\d+)\s*(%)?$/.exec(s);
  if (m && (!m[3].includes(',') || /^\d{1,3}(,\d{3})*(\.\d+)?$/.test(m[3]))) {
   let n = parseFloat(m[3].replace(/,/g, '')) * (m[1] === '-' ? -1 : 1);
   if (m[4]) return { v: +(n / 100).toPrecision(15), fmt: /\./.test(m[3]) ? '0.00%' : '0%' };
   if (m[2]) return { v: n, fmt: m[2] === '$' ? '"$"#,##0.00' : '"₩"#,##0' };
   if (/^0\d/.test(m[3]) && !m[3].includes('.')) return { v: s };
   return { v: n, fmt: m[3].includes(',') ? '#,##0' + (m[3].includes('.') ? '.' + '0'.repeat(m[3].split('.')[1].length) : '') : null };
  }
  if (/^-?\d+(\.\d+)?[eE][-+]?\d+$/.test(s)) return { v: parseFloat(s) };
  const d = FM.parseDate(s);
  if (d != null && !isNaN(d)) return { v: d, fmt: /\d:\d/.test(s) ? 'yyyy-mm-dd h:mm' : 'yyyy-mm-dd' };
  m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (m) return { v: (+m[1] * 3600 + +m[2] * 60 + +(m[3] || 0)) / 86400, fmt: m[3] ? 'h:mm:ss' : 'h:mm' };
  return { v: t };
 }
 root.WSheetsEditor = SheetsEditor;
 root.WSheetsEditor.parseInput = parseInput;
})(window);
