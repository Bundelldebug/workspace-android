// Slides editor: filmstrip, slide canvas with move/resize/rotate and snapping, notes, transitions, presenting.
(function (root) {
 'use strict';
 const { h, icon, iconButton, button, menu, dialog, confirm, snackbar, colorPicker } = root.WUI;
 const uid = () => 'i' + Math.random().toString(36).slice(2, 9);
 const clone = o => (root.structuredClone ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
 const SHAPES = [
  ['rect', '직사각형'], ['roundRect', '둥근 직사각형'], ['ellipse', '타원'], ['triangle', '삼각형'],
  ['diamond', '마름모'], ['pentagon', '오각형'], ['hexagon', '육각형'], ['chevron', '갈매기형'],
  ['arrow', '오른쪽 화살표'], ['arrowLeft', '왼쪽 화살표'], ['arrowUp', '위쪽 화살표'], ['arrowDown', '아래쪽 화살표'],
  ['star', '별'], ['cloud', '구름'], ['heart', '하트'], ['plus', '더하기'],
  ['callout', '말풍선'], ['roundCallout', '둥근 말풍선'], ['connector', '꺾인 연결선']
 ];
 const FONTS = ['맑은 고딕', '나눔고딕', '돋움', '바탕', 'Arial', 'Calibri', 'Georgia', 'Times New Roman', 'Verdana'];
 const SIZES = [10, 12, 14, 18, 20, 24, 28, 32, 36, 40, 48, 60, 72, 96];
 const TRANSITIONS = [['', '없음'], ['fade', '페이드'], ['slide', '밀어내기'], ['zoom', '확대'], ['morph', '모프 (변형)']];
 const ANIMS = [['', '없음'], ['fade', '페이드 인'], ['slideUp', '아래에서 올라오기'], ['slideLeft', '오른쪽에서 들어오기'], ['zoom', '확대']];
 const THEMES = [
  { name: '라이트', bg: 'FFFFFF', fg: '1D1B20', accent: '6750A4', sub: '49454F' },
  { name: '다크', bg: '141218', fg: 'E6E0E9', accent: 'D0BCFF', sub: 'CAC4D0' },
  { name: '클래식 네이비', bg: 'F5F7FA', fg: '102A43', accent: '1D4ED8', sub: '486581' },
  { name: '포레스트', bg: 'F4F8F5', fg: '143624', accent: '188038', sub: '3D5A4B' },
  { name: '웜 샌드', bg: 'FAF6F0', fg: '2D231C', accent: 'B45309', sub: '6B5344' },
  { name: '모노크롬', bg: 'F8F9FA', fg: '1F1F1F', accent: '3C4043', sub: '5F6368' }
 ];
 const SNAP = 6;

 function shapeSvg(it, w, hh) {
  const f = it.fill ? '#' + it.fill : 'none', s = it.stroke ? '#' + it.stroke : 'none', sw = it.stroke ? Math.max(1, it.strokeW || 2) : 0;
  const dash = it.strokeDash === 'dash' ? ' stroke-dasharray="8 4"' : it.strokeDash === 'dot' ? ' stroke-dasharray="2 3"' : '';
  const i = sw / 2, W = Math.max(1, w), H = Math.max(1, hh);
  let body;
  switch (it.shape) {
   case 'line': return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" overflow="visible"><line x1="0" y1="0" x2="' + W + '" y2="' + H + '" stroke="' + (it.stroke ? '#' + it.stroke : '#000') + '" stroke-width="' + Math.max(1.5, it.strokeW || 2) + '"' + dash + ' vector-effect="non-scaling-stroke" stroke-linecap="round"/></svg>';
   case 'connector': return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" overflow="visible"><polyline points="0,0 ' + (W / 2) + ',0 ' + (W / 2) + ',' + H + ' ' + W + ',' + H + '" fill="none" stroke="' + (it.stroke ? '#' + it.stroke : '#000') + '" stroke-width="' + Math.max(1.5, it.strokeW || 2) + '"' + dash + ' vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>';
   case 'ellipse': body = '<ellipse cx="' + W / 2 + '" cy="' + H / 2 + '" rx="' + Math.max(0, W / 2 - i) + '" ry="' + Math.max(0, H / 2 - i) + '"/>'; break;
   case 'roundRect': { const r = Math.min(W, H) * 0.16; body = '<rect x="' + i + '" y="' + i + '" width="' + Math.max(0, W - sw) + '" height="' + Math.max(0, H - sw) + '" rx="' + r + '"/>'; break; }
   case 'triangle': body = '<polygon points="' + W / 2 + ',' + i + ' ' + (W - i) + ',' + (H - i) + ' ' + i + ',' + (H - i) + '"/>'; break;
   case 'diamond': body = '<polygon points="' + W / 2 + ',' + i + ' ' + (W - i) + ',' + H / 2 + ' ' + W / 2 + ',' + (H - i) + ' ' + i + ',' + H / 2 + '"/>'; break;
   case 'pentagon': body = '<polygon points="' + i + ',' + i + ' ' + (W * 0.72) + ',' + i + ' ' + (W - i) + ',' + (H / 2) + ' ' + (W * 0.72) + ',' + (H - i) + ' ' + i + ',' + (H - i) + '"/>'; break;
   case 'hexagon': { const d = W * 0.25; body = '<polygon points="' + d + ',' + i + ' ' + (W - d) + ',' + i + ' ' + (W - i) + ',' + H / 2 + ' ' + (W - d) + ',' + (H - i) + ' ' + d + ',' + (H - i) + ' ' + i + ',' + H / 2 + '"/>'; break; }
   case 'chevron': { const d = W * 0.24; body = '<polygon points="' + i + ',' + i + ' ' + (W - d) + ',' + i + ' ' + (W - i) + ',' + (H / 2) + ' ' + (W - d) + ',' + (H - i) + ' ' + i + ',' + (H - i) + ' ' + d + ',' + (H / 2) + '"/>'; break; }
   case 'arrow': { const hx = W * 0.62, t = H * 0.25; body = '<polygon points="' + i + ',' + t + ' ' + hx + ',' + t + ' ' + hx + ',' + i + ' ' + (W - i) + ',' + H / 2 + ' ' + hx + ',' + (H - i) + ' ' + hx + ',' + (H - t) + ' ' + i + ',' + (H - t) + '"/>'; break; }
   case 'arrowLeft': { const hx = W * 0.38, t = H * 0.25; body = '<polygon points="' + (W - i) + ',' + t + ' ' + hx + ',' + t + ' ' + hx + ',' + i + ' ' + i + ',' + H / 2 + ' ' + hx + ',' + (H - i) + ' ' + hx + ',' + (H - t) + ' ' + (W - i) + ',' + (H - t) + '"/>'; break; }
   case 'arrowUp': { const hy = H * 0.38, t = W * 0.25; body = '<polygon points="' + t + ',' + (H - i) + ' ' + t + ',' + hy + ' ' + i + ',' + hy + ' ' + W / 2 + ',' + i + ' ' + (W - i) + ',' + hy + ' ' + (W - t) + ',' + hy + ' ' + (W - t) + ',' + (H - i) + '"/>'; break; }
   case 'arrowDown': { const hy = H * 0.62, t = W * 0.25; body = '<polygon points="' + t + ',' + i + ' ' + t + ',' + hy + ' ' + i + ',' + hy + ' ' + W / 2 + ',' + (H - i) + ' ' + (W - i) + ',' + hy + ' ' + (W - t) + ',' + hy + ' ' + (W - t) + ',' + i + '"/>'; break; }
   case 'plus': { const a = W * 0.33, b = W * 0.67, c = H * 0.33, d = H * 0.67; body = '<polygon points="' + a + ',' + i + ' ' + b + ',' + i + ' ' + b + ',' + c + ' ' + (W - i) + ',' + c + ' ' + (W - i) + ',' + d + ' ' + b + ',' + d + ' ' + b + ',' + (H - i) + ' ' + a + ',' + (H - i) + ' ' + a + ',' + d + ' ' + i + ',' + d + ' ' + i + ',' + c + ' ' + a + ',' + c + '"/>'; break; }
   case 'cloud': body = '<path d="M' + (W * 0.22) + ',' + (H * 0.78) + ' C' + (W * 0.04) + ',' + (H * 0.78) + ' ' + (W * 0.04) + ',' + (H * 0.44) + ' ' + (W * 0.22) + ',' + (H * 0.42) + ' C' + (W * 0.22) + ',' + (H * 0.16) + ' ' + (W * 0.56) + ',' + (H * 0.10) + ' ' + (W * 0.66) + ',' + (H * 0.30) + ' C' + (W * 0.86) + ',' + (H * 0.28) + ' ' + (W * 0.96) + ',' + (H * 0.46) + ' ' + (W * 0.90) + ',' + (H * 0.66) + ' C' + (W * 0.94) + ',' + (H * 0.78) + ' ' + (W * 0.80) + ',' + (H * 0.82) + ' ' + (W * 0.22) + ',' + (H * 0.78) + ' Z"/>'; break;
   case 'heart': body = '<path d="M' + (W * 0.5) + ',' + (H * 0.9) + ' C' + (W * 0.1) + ',' + (H * 0.62) + ' ' + (W * 0.04) + ',' + (H * 0.28) + ' ' + (W * 0.26) + ',' + (H * 0.14) + ' C' + (W * 0.38) + ',' + (H * 0.06) + ' ' + (W * 0.48) + ',' + (H * 0.18) + ' ' + (W * 0.5) + ',' + (H * 0.28) + ' C' + (W * 0.52) + ',' + (H * 0.18) + ' ' + (W * 0.62) + ',' + (H * 0.06) + ' ' + (W * 0.74) + ',' + (H * 0.14) + ' C' + (W * 0.96) + ',' + (H * 0.28) + ' ' + (W * 0.9) + ',' + (H * 0.62) + ' ' + (W * 0.5) + ',' + (H * 0.9) + ' Z"/>'; break;
   case 'callout': body = '<polygon points="' + i + ',' + i + ' ' + (W - i) + ',' + i + ' ' + (W - i) + ',' + (H * 0.74) + ' ' + (W * 0.38) + ',' + (H * 0.74) + ' ' + (W * 0.18) + ',' + (H - i) + ' ' + (W * 0.24) + ',' + (H * 0.74) + ' ' + i + ',' + (H * 0.74) + '"/>'; break;
   case 'roundCallout': { const b = H * 0.74, r = Math.min(W, b) * 0.18; body = '<path d="M' + r + ',' + i + ' H' + (W - r) + ' Q' + (W - i) + ',' + i + ' ' + (W - i) + ',' + r + ' V' + (b - r) + ' Q' + (W - i) + ',' + b + ' ' + (W - r) + ',' + b + ' H' + (W * 0.38) + ' L' + (W * 0.2) + ',' + (H - i) + ' L' + (W * 0.24) + ',' + b + ' H' + r + ' Q' + i + ',' + b + ' ' + i + ',' + (b - r) + ' V' + r + ' Q' + i + ',' + i + ' ' + r + ',' + i + ' Z"/>'; break; }
   case 'star': { const pts = []; for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 0.4 : 1; pts.push((W / 2 + Math.cos(a) * r * (W / 2 - i)).toFixed(1) + ',' + (H / 2 + Math.sin(a) * r * (H / 2 - i) + H * 0.05).toFixed(1)); } body = '<polygon points="' + pts.join(' ') + '"/>'; break; }
   default: body = '<rect x="' + i + '" y="' + i + '" width="' + Math.max(0, W - sw) + '" height="' + Math.max(0, H - sw) + '"/>';
  }
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><g fill="' + f + '" stroke="' + s + '" stroke-width="' + sw + '"' + dash + ' stroke-linejoin="round">' + body + '</g></svg>';
 }
 function chartBookOf(chart) {
  const rows = (chart && chart.data) || [['항목', '값'], ['1분기', 40], ['2분기', 65], ['3분기', 52]];
  const cells = {};
  rows.forEach((r, ri) => r.forEach((v, ci) => {
   const n = (ri > 0 && ci > 0 && v !== '' && !isNaN(Number(String(v).replace(/,/g, '')))) ? Number(String(v).replace(/,/g, '')) : v;
   cells[root.WFormula.addr(ri, ci)] = { v: n };
  }));
  return {
   rows,
   book: { value: (si, a) => { const c = cells[a]; return c ? c.v : null; } },
   range: 'A1:' + root.WFormula.addr(Math.max(0, rows.length - 1), Math.max(0, (rows[0] || ['']).length - 1))
  };
 }
 function itemNode(it, editable) {
  const el = h('div.sl-item.t-' + it.type + (it.shape ? '.s-' + it.shape : '') + (it.hidden ? '.is-hidden' : ''), { 'data-id': it.id });
  placeNode(el, it);
  if (it.hidden && !editable) { el.style.display = 'none'; return el; }
  if (it.opacity != null && it.opacity < 1) el.style.opacity = String(it.opacity);
  if (it.shadow) el.style.filter = 'drop-shadow(0 4px 10px rgba(0,0,0,0.22))';
  if (it.type === 'image') {
   const im = h('img', { src: it.src, alt: '', draggable: 'false' });
   if (it.radius > 0) { im.style.borderRadius = it.radius + 'px'; el.style.borderRadius = it.radius + 'px'; }
   if (it.stroke) { el.style.border = Math.max(1, it.strokeW || 2) + 'px solid #' + it.stroke; el.style.overflow = 'hidden'; }
   el.append(im);
  }
  if (it.type === 'chart') {
   if (root.WCharts) {
    const cb = chartBookOf(it.chart);
    const chCfg = Object.assign({ type: 'col', title: '', legend: true }, it.chart || {}, { range: cb.range, w: Math.max(220, Math.round(it.w)), h: Math.max(160, Math.round(it.h)) });
    el.innerHTML = root.WCharts.renderSvg(chCfg, cb.book, 0, false);
   } else if (it.src) {
    el.append(h('img', { src: it.src, alt: '차트', draggable: 'false' }));
   }
  }
  if (it.type === 'shape') el.innerHTML = shapeSvg(it, it.w, it.h);
  if (it.type === 'table') {
   const tbl = h('table.sl-tbl');
   const rows = it.rows || [[{ html: '<p><br></p>' }]];
   if (it.colW && it.colW.length) {
    const cg = h('colgroup');
    it.colW.forEach(w => cg.append(h('col', { style: { width: w + 'px' } })));
    tbl.append(cg);
   }
   rows.forEach((r, ri) => {
    const tr = h('tr');
    r.forEach((cell, ci) => {
     if (!cell || cell.skip) return;
     const td = h('td', { 'data-r': ri, 'data-c': ci, html: cell.html || '<p><br></p>' });
     if (cell.colspan > 1) td.colSpan = cell.colspan;
     if (cell.rowspan > 1) td.rowSpan = cell.rowspan;
     if (cell.bg) td.style.backgroundColor = '#' + cell.bg;
     else if (ri === 0) td.classList.add('hdr');
     tr.append(td);
    });
    tbl.append(tr);
   });
   el.append(tbl);
  } else if (it.type !== 'image' && it.type !== 'chart' && it.shape !== 'line' && it.shape !== 'connector') {
   const tx = h('div.tx', { html: it.html || '' });
   tx.style.justifyContent = it.valign === 'middle' || (it.type === 'shape' && !it.valign) ? 'center' : it.valign === 'bottom' ? 'flex-end' : 'flex-start';
   if (editable && !tx.textContent.trim() && it.placeholder) tx.dataset.ph = it.placeholder === 'title' ? '제목을 추가하려면 클릭하세요' : it.placeholder === 'subtitle' ? '부제목을 추가하려면 클릭하세요' : '텍스트를 추가하려면 클릭하세요';
   el.append(tx);
  }
  return el;
 }
 function placeNode(el, it) {
  Object.assign(el.style, { left: it.x + 'px', top: it.y + 'px', width: Math.max(1, it.w) + 'px', height: Math.max(1, it.h) + 'px', transform: it.rot ? 'rotate(' + it.rot + 'deg)' : '' });
 }
 function slideNode(slide, size, editable) {
  const el = h('div.sl-slide', { style: { width: size.w + 'px', height: size.h + 'px', background: slide.bg ? '#' + slide.bg : '#ffffff' } });
  if (slide.bgImage) { el.style.backgroundImage = 'url("' + slide.bgImage + '")'; el.style.backgroundSize = 'cover'; el.style.backgroundPosition = 'center'; }
  for (const it of slide.items) {
   // empty placeholders are editing aids: thumbnails, the slideshow and print leave them out
   if (!editable && it.placeholder && it.type === 'text' && !String(it.html || '').replace(/<[^>]+>|&nbsp;|\s/g, '')) continue;
   el.append(itemNode(it, editable));
  }
  return el;
 }

 class SlidesEditor {
  constructor(ctx, model) {
   this.ctx = ctx;
   this.size = Object.assign({ w: 960, h: 540 }, model.size || {});
   this.slides = (model.slides && model.slides.length ? model.slides : [{ id: uid(), bg: 'FFFFFF', items: [], notes: '' }]).map(s => Object.assign({ id: uid(), items: [], notes: '' }, s, { items: (s.items || []).map(it => Object.assign({ id: uid() }, it)) }));
   this.source = model.source;
   this.theme = model.theme ? clone(model.theme) : null;
   this.masterItems = model.master ? clone(model.master) : [];
   this.editingMaster = false;
   this.cur = 0;
   this.selected = new Set();
   this.history = []; this.future = [];
   this.zoom = 'fit';
   this.showNotes = true; // phones hide notes in CSS
   this.sorterOn = false;
   this.gridOn = false;
  }
  get slide() { return this.slides[this.cur]; }
  items() { return this.slide.items.filter(i => this.selected.has(i.id)); }

  // ---------- build ----------
  mount({ toolbar, body }) {
   this.toolbarEl = toolbar;
   this.buildToolbar(toolbar);
   this.strip = h('nav.sl-strip', { 'aria-label': '슬라이드 목록' });
   this.stage = h('div.sl-stage');
   this.holder = h('div.sl-holder');
   this.stage.append(this.holder);
   this.notes = h('textarea.sl-notes', { placeholder: '발표자 노트를 입력하세요', 'aria-label': '발표자 노트' });
   this.notesWrap = h('div.sl-noteswrap', { hidden: !this.showNotes }, this.notes);
   this.sorter = h('div.sl-sorter', { hidden: true });
   this.side = h('aside.side.sl-side', { hidden: true });
   body.append(this.strip, h('div.sl-center', null, this.stage, this.sorter, this.notesWrap), this.side);
   this.notes.addEventListener('input', () => { this.slide.notes = this.notes.value; this.ctx.changed(); this.snapLater(); });
   this.bind();
   this.snapshot(true);
   this.renderStrip(); this.renderSlide();
   if (root.ResizeObserver) { this.ro = new ResizeObserver(() => this.fit()); this.ro.observe(this.stage); }
  }
  focus() { this.stage.focus({ preventScroll: true }); }
  tb(name, label, fn, key) {
   const b = h('button.ib.sl', { type: 'button', 'aria-label': label, 'data-tip': label + (key ? ' (' + key + ')' : ''), html: icon(name) });
   b.addEventListener('mousedown', e => e.preventDefault());
   b.addEventListener('click', e => fn(e, b));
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
   x.newSlide = this.tb('new_slide', '새 슬라이드', (e, b) => this.layoutMenu(b), 'Ctrl+M');
   x.undo = this.tb('undo', '실행 취소', () => this.undo(), 'Ctrl+Z');
   x.redo = this.tb('redo', '다시 실행', () => this.redo(), 'Ctrl+Y');
   x.print = this.tb('print', '인쇄', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true })), 'Ctrl+P');
   x.zoom = this.sel_('맞춤', 64, b => menu(b, ['fit', 50, 75, 100, 150, 200].map(z => ({ label: z === 'fit' ? '맞춤' : z + '%', check: this.zoom === z, value: z }))).then(v => { if (v != null) { this.zoom = v; this.fit(); } }));
   x.zoom.classList.add('tb-zoom');
   x.text = this.tb('text_box', '텍스트 상자', () => this.addText());
   x.image = this.tb('image', '이미지 삽입', () => this.addImage());
   x.table = this.tb('table', '표 삽입', () => this.addTable());
   x.chart = this.tb('chart', '차트 삽입', () => this.addChart());
   x.shape = this.tb('shapes', '도형', (e, b) => menu(b, SHAPES.map(([k, l]) => ({ label: l, value: k }))).then(k => k && this.addShape(k)));
   x.line = this.tb('line', '선', () => this.addShape('line'));
   x.sorter = this.tb('sorter', '슬라이드 여러 장 보기', () => this.toggleSorter());
   x.grid = this.tb('grid_on', '정렬 눈금선', () => this.toggleGrid());
   x.layersBtn = this.tb('layers_list', '개체 목록', () => this.layersPanel());
   // text formatting (shown while a text box is being edited or selected)
   x.font = this.sel_('맑은 고딕', 96, b => menu(b, FONTS.map(f => ({ label: f, style: 'font-family:"' + f + '"', value: f }))).then(f => f && this.textCmd('fontName', f)));
   x.size = this.sel_('18', 44, b => menu(b, SIZES.map(s => ({ label: String(s), value: s }))).then(s => s && this.textSize(s)));
   x.bold = this.tb('bold', '굵게', () => this.textCmd('bold'), 'Ctrl+B');
   x.italic = this.tb('italic', '기울임꼴', () => this.textCmd('italic'), 'Ctrl+I');
   x.underline = this.tb('underline', '밑줄', () => this.textCmd('underline'), 'Ctrl+U');
   x.color = this.tb('text_color', '글자 색', (e, b) => { const r = this.saveRange(); colorPicker(b, '').then(c => { if (c != null) { this.restoreRange(r); this.textCmd('foreColor', c || '#000000'); } }); });
   x.color.classList.add('swatch-ic');
   x.align = this.tb('align_left', '정렬', (e, b) => menu(b, [['justifyLeft', '왼쪽', 'align_left'], ['justifyCenter', '가운데', 'align_center'], ['justifyRight', '오른쪽', 'align_right'], ['justifyFull', '양쪽', 'align_justify']].map(([c, l, i]) => ({ label: l, icon: i, value: c }))).then(c => c && this.textCmd(c)));
   x.valign = this.tb('valign', '세로 맞춤', (e, b) => menu(b, [['top', '위'], ['middle', '가운데'], ['bottom', '아래']].map(([v, l]) => ({ label: l, value: v }))).then(v => v && this.setProp('valign', v)));
   x.bullets = this.tb('list_bullet', '글머리 기호', () => this.textCmd('insertUnorderedList'));
   x.numbers = this.tb('list_number', '번호 매기기', () => this.textCmd('insertOrderedList'));
   // object
   x.fill = this.tb('fill', '채우기 색상', (e, b) => colorPicker(b, '', { none: '투명' }).then(c => { if (c != null) this.setProp('fill', c ? c.replace('#', '').toUpperCase() : ''); }));
   x.fill.classList.add('swatch-ic');
   x.stroke = this.tb('borders', '테두리 색상', (e, b) => colorPicker(b, '', { none: '없음' }).then(c => { if (c != null) this.setProp('stroke', c ? c.replace('#', '').toUpperCase() : ''); }));
   x.arrange = this.tb('layers', '정렬', (e, b) => menu(b, this.arrangeItems()));
   x.del = this.tb('delete', '삭제', () => this.deleteItems(), 'Delete');
   // slide
   x.styleBtn = this.tb('palette', '도형 스타일', () => this.stylePanel());
   x.animBtn = this.tb('animate', '애니메이션', () => this.animPanel());
   x.bg = button('배경', { kind: 'text xs', onclick: () => this.backgroundPanel() });
   x.theme = button('테마', { kind: 'text xs', onclick: () => this.themePanel() });
   x.trans = button('전환', { kind: 'text xs', onclick: () => this.transitionPanel() });
   x.groupText = h('span.tb-group', null, sep(), x.font, sep(), x.size, sep(), x.bold, x.italic, x.underline, x.color, sep(), x.align, x.valign, x.bullets, x.numbers);
   x.groupObj = h('span.tb-group', null, sep(), x.fill, x.stroke, x.styleBtn, x.animBtn, x.arrange, x.del);
   x.groupSlide = h('span.tb-group', null, sep(), x.bg, x.theme, x.trans);
   t.append(x.newSlide, x.undo, x.redo, x.print, sep(), x.zoom, x.sorter, x.grid, x.layersBtn, sep(), x.text, x.image, x.table, x.chart, x.shape, x.line, x.groupText, x.groupObj, x.groupSlide);
   const present = button('슬라이드쇼', { kind: 'tonal xs', icon: 'play', onclick: () => this.present(this.cur) });
   present.classList.add('sl-present-btn');
   this.ctx.app.ui.actions.append(present);
  }
  syncToolbar() {
   const x = this.tbEls, sel = this.items();
   const textish = this.editingEl || sel.some(i => i.type !== 'image' && i.type !== 'chart' && i.shape !== 'line');
   x.groupText.hidden = !textish;
   x.groupObj.hidden = !sel.length;
   x.groupSlide.hidden = !!sel.length;
   x.fill.disabled = !sel.some(i => i.type === 'shape' && i.shape !== 'line') && !sel.some(i => i.type === 'text');
   x.undo.disabled = this.history.length < 2; x.redo.disabled = !this.future.length;
   if (this.editingEl) {
    const q = c => { try { return document.queryCommandState(c); } catch (_) { return false; } };
    x.bold.setAttribute('aria-pressed', String(q('bold'))); x.italic.setAttribute('aria-pressed', String(q('italic'))); x.underline.setAttribute('aria-pressed', String(q('underline')));
    const s = getSelection();
    if (s.rangeCount) { let n = s.anchorNode; if (n && n.nodeType === 3) n = n.parentNode; if (n && this.editingEl.contains(n)) { const cs = getComputedStyle(n); x.size.set(String(Math.round(parseFloat(cs.fontSize) * 0.75))); x.font.set(cs.fontFamily.split(',')[0].replace(/["']/g, '')); x.color.style.setProperty('--swatch', cs.color); } }
   }
  }

  // ---------- rendering ----------
  renderStrip() {
   const strip = this.strip;
   strip.innerHTML = '';
   this.slides.forEach((s, i) => {
    const thumb = h('div.sl-thumb');
    const card = h('button.sl-card' + (i === this.cur ? '.on' : '') + (s.skip ? '.skip' : ''), { type: 'button', draggable: 'true', 'aria-label': (i + 1) + '번 슬라이드' }, h('span.num', { text: String(i + 1) }), thumb);
    const mini = slideNode(s, this.size, false);
    thumb.append(mini);
    requestAnimationFrame(() => this.scaleThumb(thumb));
    card.addEventListener('click', () => this.go(i));
    card.addEventListener('contextmenu', e => { e.preventDefault(); this.go(i); menu({ x: e.clientX, y: e.clientY }, this.slideItems()); });
    card.addEventListener('dragstart', e => { this.dragFrom = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-slide', String(i)); });
    card.addEventListener('dragover', e => { if (this.dragFrom == null) return; e.preventDefault(); const r = card.getBoundingClientRect(); card.classList.toggle('drop-before', e.clientY < r.top + r.height / 2); card.classList.toggle('drop-after', e.clientY >= r.top + r.height / 2); });
    card.addEventListener('dragleave', () => card.classList.remove('drop-before', 'drop-after'));
    card.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); const after = card.classList.contains('drop-after'); card.classList.remove('drop-before', 'drop-after'); const from = this.dragFrom; this.dragFrom = null; if (from == null) return; let to = i + (after ? 1 : 0); if (from < to) to--; if (to !== from) this.moveSlide(from, to); });
    card.addEventListener('dragend', () => { this.dragFrom = null; });
    strip.append(card);
   });
   const add = h('button.sl-add.sl', { type: 'button', 'aria-label': '새 슬라이드', html: icon('add') });
   add.addEventListener('click', () => this.addSlide(this.cur === 0 && this.slides.length === 1 ? 'body' : (this.slide.layout || 'body')));
   strip.append(add);
   const on = strip.querySelector('.sl-card.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  }
  updateThumb(i) {
   i = i == null ? this.cur : i;
   const card = this.strip.children[i]; if (!card) return;
   const thumb = card.querySelector('.sl-thumb');
   const mini = slideNode(this.slides[i], this.size, false);
   thumb.innerHTML = ''; thumb.append(mini);
   this.scaleThumb(thumb);
  }
  scaleThumb(thumb) {
   const w = thumb.clientWidth; if (!w) return;
   const mini = thumb.firstElementChild; if (mini) mini.style.transform = 'scale(' + (w / this.size.w) + ')';
   thumb.style.height = (w * this.size.h / this.size.w) + 'px';
  }
  renderSlide() {
   this.stopEdit();
   this.holder.innerHTML = '';
   this.slideEl = slideNode(this.slide, this.size, true);
   this.slideEl.classList.add('editing');
   this.overlay = h('div.sl-overlay');
   this.holder.append(this.slideEl, this.overlay);
   this.notes.value = this.slide.notes || '';
   this.selected = new Set(Array.from(this.selected).filter(id => this.slide.items.some(i => i.id === id)));
   this.fit();
   this.drawSelection();
   this.syncToolbar();
  }
  fit() {
   const pad = this.ctx.compact() ? 12 : 40;
   const W = this.stage.clientWidth - pad * 2, H = this.stage.clientHeight - pad * 2;
   if (W <= 0 || H <= 0) return;
   const z = this.zoom === 'fit' ? Math.max(0.1, Math.min(W / this.size.w, H / this.size.h)) : this.zoom / 100;
   this.scale = z;
   this.holder.style.margin = pad + 'px';
   this.holder.style.width = this.size.w * z + 'px'; this.holder.style.height = this.size.h * z + 'px';
   this.slideEl.style.transform = 'scale(' + z + ')';
   this.tbEls.zoom.set(this.zoom === 'fit' ? '맞춤' : this.zoom + '%');
   this.drawSelection();
   this.strip.querySelectorAll('.sl-thumb').forEach(t => this.scaleThumb(t));
  }
  nodeOf(id) { return this.slideEl.querySelector('[data-id="' + id + '"]'); }
  refreshItem(it) {
   const old = this.nodeOf(it.id); if (!old) return;
   const n = itemNode(it, true);
   old.replaceWith(n);
  }
  drawSelection() {
   const o = this.overlay; if (!o) return;
   o.innerHTML = '';
   const z = this.scale || 1;
   const sel = this.items();
   for (const it of sel) {
    const box = h('div.sl-sel' + (sel.length > 1 ? '.multi' : '') + (it.shape === 'line' || it.shape === 'connector' ? '.line' : ''), { style: { left: it.x * z + 'px', top: it.y * z + 'px', width: Math.max(1, it.w * z) + 'px', height: Math.max(1, it.h * z) + 'px', transform: it.rot ? 'rotate(' + it.rot + 'deg)' : '' } });
    if (it.anim) {
     const idx = this.slide.items.filter(x => x.anim).indexOf(it) + 1;
     box.append(h('span.sl-anim-badge', { text: String(idx) }));
    }
    if (sel.length === 1 && !this.editingEl) {
     const handles = it.shape === 'line' || it.shape === 'connector' ? ['nw', 'se'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
     for (const d of handles) { const hd = h('span.hd.' + d, { 'data-h': d }); box.append(hd); }
     if (it.shape !== 'line' && it.shape !== 'connector') box.append(h('span.rot', { 'data-h': 'rot' }));
    }
    o.append(box);
   }
   if (this.guides) for (const g of this.guides) o.append(h('div.sl-guide.' + g.axis, { style: g.axis === 'v' ? { left: g.pos * z + 'px' } : { top: g.pos * z + 'px' } }));
   if (this.band) { const b = this.band; o.append(h('div.sl-band', { style: { left: Math.min(b.x0, b.x1) * z + 'px', top: Math.min(b.y0, b.y1) * z + 'px', width: Math.abs(b.x1 - b.x0) * z + 'px', height: Math.abs(b.y1 - b.y0) * z + 'px' } })); }
  }

  // ---------- history ----------
  model() { return { size: this.size, slides: this.slides }; }
  snapshot(initial) {
   const s = JSON.stringify(this.model());
   if (this.history.length && this.history[this.history.length - 1].s === s) return;
   this.history.push({ s, cur: this.cur });
   if (this.history.length > 80) this.history.shift();
   if (!initial) this.future = [];
   if (this.tbEls) { this.tbEls.undo.disabled = this.history.length < 2; this.tbEls.redo.disabled = !this.future.length; }
  }
  snapLater() { clearTimeout(this.snapT); this.snapT = setTimeout(() => this.snapshot(), 500); }
  changed(full) {
   this.ctx.changed();
   this.snapshot();
   if (full) this.renderStrip(); else this.updateThumb();
   this.syncToolbar();
  }
  restore(st) {
   const m = JSON.parse(st.s);
   this.size = m.size; this.slides = m.slides;
   this.cur = Math.min(st.cur, this.slides.length - 1);
   this.selected.clear();
   this.renderStrip(); this.renderSlide();
   this.ctx.changed();
  }
  undo() { if (this.editingEl) { document.execCommand('undo'); return; } clearTimeout(this.snapT); this.snapshot(); if (this.history.length < 2) return; this.future.push(this.history.pop()); this.restore(this.history[this.history.length - 1]); }
  redo() { if (this.editingEl) { document.execCommand('redo'); return; } const s = this.future.pop(); if (!s) return; this.history.push(s); this.restore(s); }

  // ---------- slides ----------
  go(i) {
   if (i < 0 || i >= this.slides.length) return;
   if (this.editingEl) this.stopEdit();
   const prev = this.cur;
   this.cur = i; this.selected.clear();
   this.strip.querySelectorAll('.sl-card').forEach((c, k) => c.classList.toggle('on', k === i));
   const on = this.strip.querySelector('.sl-card.on'); if (on) on.scrollIntoView({ block: 'nearest' });
   this.renderSlide();
   if (prev !== i) root.WMotion.animate(this.slideEl, [{ opacity: .4 }, { opacity: 1 }], 'fast-effects');
  }
  layoutMenu(anchor) {
   menu(anchor, [{ header: '레이아웃' },
    { label: '제목', value: 'title' }, { label: '제목 및 본문', value: 'body' }, { label: '제목만', value: 'titleOnly' }, { label: '두 열', value: 'two' }, { label: '빈 슬라이드', value: 'blank' }]).then(v => v && this.addSlide(v));
  }
  layout(kind) {
   const W = this.size.w, H = this.size.h, m = Math.round(W * 0.07);
   const t = (x, y, w, hh, html, ph) => ({ id: uid(), type: 'text', x, y, w, h: hh, html, placeholder: ph });
   if (kind === 'title') return [t(m, H * 0.3, W - 2 * m, H * 0.22, '<p style="text-align:center"><span style="font-size:40pt"></span></p>', 'title'), t(m, H * 0.55, W - 2 * m, H * 0.12, '<p style="text-align:center"><span style="font-size:20pt;color:#5F6368"></span></p>', 'subtitle')];
   if (kind === 'body') return [t(m, H * 0.08, W - 2 * m, H * 0.16, '<p><span style="font-size:32pt"></span></p>', 'title'), t(m, H * 0.28, W - 2 * m, H * 0.62, '<ul><li><span style="font-size:20pt"></span></li></ul>', 'body')];
   if (kind === 'titleOnly') return [t(m, H * 0.08, W - 2 * m, H * 0.16, '<p><span style="font-size:32pt"></span></p>', 'title')];
   if (kind === 'two') { const cw = (W - 3 * m) / 2; return [t(m, H * 0.08, W - 2 * m, H * 0.16, '<p><span style="font-size:32pt"></span></p>', 'title'), t(m, H * 0.28, cw, H * 0.62, '<ul><li><span style="font-size:18pt"></span></li></ul>', 'body'), t(m * 2 + cw, H * 0.28, cw, H * 0.62, '<ul><li><span style="font-size:18pt"></span></li></ul>', 'body')]; }
   return [];
  }
  addSlide(kind) {
   const s = { id: uid(), bg: this.slide ? this.slide.bg : 'FFFFFF', notes: '', items: this.layout(kind || 'body') };
   if (this.slide && this.slide.bgImage) s.bgImage = this.slide.bgImage;
   this.slides.splice(this.cur + 1, 0, s);
   this.cur++;
   this.selected.clear();
   this.renderStrip(); this.renderSlide();
   this.changed(true);
  }
  duplicateSlide() { const c = clone(this.slide); c.id = uid(); c.items.forEach(i => i.id = uid()); this.slides.splice(this.cur + 1, 0, c); this.cur++; this.renderStrip(); this.renderSlide(); this.changed(true); }
  deleteSlide() {
   if (this.slides.length < 2) { this.slides[0].items = []; this.renderStrip(); this.renderSlide(); this.changed(true); return; }
   this.slides.splice(this.cur, 1);
   this.cur = Math.min(this.cur, this.slides.length - 1);
   this.selected.clear(); this.renderStrip(); this.renderSlide(); this.changed(true);
  }
  moveSlide(from, to) { const [s] = this.slides.splice(from, 1); this.slides.splice(to, 0, s); this.cur = to; this.renderStrip(); this.renderSlide(); this.changed(true); }
  slideItems() {
   return [
    { label: '새 슬라이드', icon: 'new_slide', key: 'Ctrl+M', run: () => this.addSlide('body') },
    { label: '슬라이드 복제', icon: 'duplicate', run: () => this.duplicateSlide() },
    { label: '슬라이드 삭제', icon: 'delete', run: () => this.deleteSlide() },
    { label: this.slide.skip ? '슬라이드 건너뛰기 해제' : '슬라이드 건너뛰기', icon: 'eye', run: () => { this.slide.skip = !this.slide.skip || undefined; if (!this.slide.skip) delete this.slide.skip; this.renderStrip(); this.changed(); } },
    '-',
    { label: '위로 이동', icon: 'move_up', disabled: this.cur === 0, run: () => this.moveSlide(this.cur, this.cur - 1) },
    { label: '아래로 이동', icon: 'move_down', disabled: this.cur === this.slides.length - 1, run: () => this.moveSlide(this.cur, this.cur + 1) },
    '-',
    { label: '배경 변경…', icon: 'palette', run: () => this.backgroundPanel() },
    { label: '전환…', icon: 'transition', run: () => this.transitionPanel() }];
  }

  // ---------- items ----------
  addItem(it, edit) {
   this.slide.items.push(it);
   this.slideEl.append(itemNode(it, true));
   this.selected = new Set([it.id]);
   this.drawSelection();
   this.changed();
   if (edit) this.startEdit(it);
  }
  addText() {
   const W = this.size.w, H = this.size.h;
   this.addItem({ id: uid(), type: 'text', x: W * 0.3, y: H * 0.42, w: W * 0.4, h: H * 0.14, html: '<p><span style="font-size:18pt"><br></span></p>' }, true);
  }
  addTable() {
   const W = this.size.w, H = this.size.h;
   const rows = [
    [{ html: '<p><b>항목</b></p>', bg: 'E8F0FE' }, { html: '<p><b>1분기</b></p>', bg: 'E8F0FE' }, { html: '<p><b>2분기</b></p>', bg: 'E8F0FE' }],
    [{ html: '<p>매출</p>' }, { html: '<p>120</p>' }, { html: '<p>145</p>' }],
    [{ html: '<p>비용</p>' }, { html: '<p>80</p>' }, { html: '<p>92</p>' }]
   ];
   this.addItem({ id: uid(), type: 'table', x: Math.round(W * 0.18), y: Math.round(H * 0.30), w: Math.round(W * 0.64), h: Math.round(H * 0.36), rows });
  }
  addShape(kind) {
   const W = this.size.w, H = this.size.h;
   if (kind === 'line' || kind === 'connector') return this.addItem({ id: uid(), type: 'shape', shape: kind, x: W * 0.35, y: H * 0.45, w: W * 0.3, h: kind === 'connector' ? H * 0.12 : 0, stroke: '1F1F1F' });
   const s = Math.round(Math.min(W, H) * 0.3);
   this.addItem({ id: uid(), type: 'shape', shape: kind, x: (W - s) / 2, y: (H - s) / 2, w: s, h: s, fill: (this.theme && this.theme.accent) || '4285F4', stroke: '', html: '', valign: 'middle' });
  }
  async addImage(src) {
   if (!src) {
    const img = await this.ctx.host.call('pickImage', {}).catch(e => { this.ctx.app.errorDialog('이미지를 넣지 못했습니다', e); return null; });
    if (!img || !img.data) return;
    const mime = /\.png$/i.test(img.name) ? 'image/png' : /\.gif$/i.test(img.name) ? 'image/gif' : /\.webp$/i.test(img.name) ? 'image/webp' : /\.svg$/i.test(img.name) ? 'image/svg+xml' : 'image/jpeg';
    src = 'data:' + mime + ';base64,' + img.data;
   }
   const p = new Image();
   p.onload = () => {
    const W = this.size.w, H = this.size.h;
    const k = Math.min(1, W * 0.6 / p.naturalWidth, H * 0.6 / p.naturalHeight);
    const w = Math.round(p.naturalWidth * k), hh = Math.round(p.naturalHeight * k);
    this.addItem({ id: uid(), type: 'image', x: Math.round((W - w) / 2), y: Math.round((H - hh) / 2), w, h: hh, src });
   };
   p.onerror = () => snackbar('이미지를 읽지 못했습니다.');
   p.src = src;
  }
  deleteItems() {
   if (!this.selected.size) return;
   this.slide.items = this.slide.items.filter(i => !this.selected.has(i.id));
   this.selected.clear();
   this.renderSlide(); this.changed();
  }
  duplicateItems() {
   const copies = this.items().map(i => Object.assign(clone(i), { id: uid(), x: i.x + 16, y: i.y + 16 }));
   if (!copies.length) return;
   this.slide.items.push(...copies);
   this.selected = new Set(copies.map(c => c.id));
   this.renderSlide(); this.changed();
  }
  setProp(key, val) {
   const sel = this.items(); if (!sel.length) return;
   for (const it of sel) {
    if (key === 'fill' && it.type === 'text') { it.fill = val; }
    else it[key] = val;
    this.refreshItem(it);
   }
   this.slideEl.querySelectorAll('.sl-item.t-text').forEach(n => { const it = this.slide.items.find(i => i.id === n.dataset.id); n.style.background = it && it.fill ? '#' + it.fill : ''; });
   this.drawSelection(); this.changed();
  }
  arrangeItems() {
   const sel = this.items();
   const z = (fn) => () => { const ids = new Set(sel.map(i => i.id)); const rest = this.slide.items.filter(i => !ids.has(i.id)); this.slide.items = fn(rest, sel); this.renderSlide(); this.changed(); };
   const nudge = d => () => { const arr = this.slide.items; for (const it of (d > 0 ? sel.slice().reverse() : sel)) { const i = arr.indexOf(it), j = i + d; if (j < 0 || j >= arr.length) continue; [arr[i], arr[j]] = [arr[j], arr[i]]; } this.renderSlide(); this.changed(); };
   const alignTo = (k) => () => { for (const it of sel) { if (k === 'cx') it.x = (this.size.w - it.w) / 2; if (k === 'cy') it.y = (this.size.h - it.h) / 2; if (k === 'l') it.x = 0; if (k === 'r') it.x = this.size.w - it.w; if (k === 't') it.y = 0; if (k === 'b') it.y = this.size.h - it.h; this.refreshItem(it); } this.drawSelection(); this.changed(); };
   const alignSel = (k) => () => {
    if (sel.length < 2) return;
    const L = Math.min(...sel.map(i => i.x)), R = Math.max(...sel.map(i => i.x + i.w));
    const T = Math.min(...sel.map(i => i.y)), B = Math.max(...sel.map(i => i.y + i.h));
    for (const it of sel) {
     if (k === 'l') it.x = L;
     else if (k === 'c') it.x = Math.round((L + R - it.w) / 2);
     else if (k === 'r') it.x = R - it.w;
     else if (k === 't') it.y = T;
     else if (k === 'm') it.y = Math.round((T + B - it.h) / 2);
     else if (k === 'b') it.y = B - it.h;
     this.refreshItem(it);
    }
    this.drawSelection(); this.changed();
   };
   const distribute = (axis) => () => {
    if (sel.length < 3) return;
    const sorted = sel.slice().sort((a, b) => axis === 'h' ? a.x - b.x : a.y - b.y);
    const start = axis === 'h' ? sorted[0].x : sorted[0].y;
    const last = sorted[sorted.length - 1];
    const end = axis === 'h' ? last.x + last.w : last.y + last.h;
    const total = sorted.reduce((s, i) => s + (axis === 'h' ? i.w : i.h), 0);
    const gap = (end - start - total) / (sorted.length - 1);
    let pos = start;
    for (const it of sorted) { if (axis === 'h') it.x = Math.round(pos); else it.y = Math.round(pos); pos += (axis === 'h' ? it.w : it.h) + gap; this.refreshItem(it); }
    this.drawSelection(); this.changed();
   };
   const hasGroup = sel.some(i => i.groupId);
   return [
    { label: '그룹화', icon: 'group', key: 'Ctrl+G', disabled: sel.length < 2, run: () => this.groupSelected() },
    { label: '그룹 해제', icon: 'ungroup', key: 'Ctrl+Shift+G', disabled: !hasGroup, run: () => this.ungroupSelected() }, '-',
    { label: '맨 앞으로 가져오기', icon: 'bring_front', key: 'Ctrl+Shift+↑', run: z((rest, s) => rest.concat(s)) },
    { label: '앞으로 가져오기', icon: 'move_up', key: 'Ctrl+↑', run: nudge(1) },
    { label: '뒤로 보내기', icon: 'move_down', key: 'Ctrl+↓', run: nudge(-1) },
    { label: '맨 뒤로 보내기', icon: 'send_back', key: 'Ctrl+Shift+↓', run: z((rest, s) => s.concat(rest)) },
    '-',
    { label: '슬라이드 가로 가운데', icon: 'align_center', run: alignTo('cx') },
    { label: '슬라이드 세로 가운데', icon: 'valign', run: alignTo('cy') },
    { label: '선택 맞춤', sub: () => [['왼쪽', 'l'], ['가운데', 'c'], ['오른쪽', 'r'], ['위', 't'], ['중간', 'm'], ['아래', 'b']].map(([l, k]) => ({ label: l, disabled: sel.length < 2, run: alignSel(k) })) },
    { label: '균등 배치', sub: () => [{ label: '가로 균등 배치', disabled: sel.length < 3, run: distribute('h') }, { label: '세로 균등 배치', disabled: sel.length < 3, run: distribute('v') }] },
    '-',
    { label: '회전 초기화', icon: 'rotate', disabled: !sel.some(i => i.rot), run: () => { sel.forEach(i => { delete i.rot; this.refreshItem(i); }); this.drawSelection(); this.changed(); } }];
  }
  groupSelected() {
   const sel = this.items(); if (sel.length < 2) return;
   const gid = 'g' + uid();
   sel.forEach(i => i.groupId = gid);
   this.changed(); snackbar(sel.length + '개 개체를 그룹으로 묶었습니다.');
  }
  ungroupSelected() {
   const sel = this.items(); if (!sel.length) return;
   sel.forEach(i => delete i.groupId);
   this.changed(); snackbar('그룹을 해제했습니다.');
  }

  // ---------- text editing ----------
  startEdit(it) {
   const node = this.nodeOf(it.id); if (!node) return;
   const tx = node.querySelector('.tx'); if (!tx) return;
   this.stopEdit();
   delete tx.dataset.ph;
   tx.contentEditable = 'true';
   tx.spellcheck = root.WStore.settings.spell !== false;
   this.editingEl = tx; this.editingItem = it;
   node.classList.add('is-editing');
   tx.focus();
   const r = document.createRange(); r.selectNodeContents(tx);
   if (tx.textContent.trim()) r.collapse(false);
   else { const last = tx.querySelector('span') || tx.querySelector('p') || tx; r.selectNodeContents(last); r.collapse(true); }
   const s = getSelection(); s.removeAllRanges(); s.addRange(r);
   document.execCommand('styleWithCSS', false, true);
   tx.addEventListener('input', this.onTextInput = () => { it.html = tx.innerHTML; this.ctx.changed(); this.snapLater(); clearTimeout(this.thumbT); this.thumbT = setTimeout(() => this.updateThumb(), 400); });
   tx.addEventListener('keydown', this.onTextKey = e => { if (e.key === 'Escape') { e.preventDefault(); this.stopEdit(); this.selected = new Set([it.id]); this.drawSelection(); this.syncToolbar(); this.focus(); } });
   tx.addEventListener('paste', this.onTextPaste = e => { const t = e.clipboardData && e.clipboardData.getData('text/plain'); if (t != null && !e.clipboardData.files.length) { e.preventDefault(); document.execCommand('insertText', false, t); } });
   this.drawSelection(); this.syncToolbar();
  }
  stopEdit() {
   const tx = this.editingEl; if (!tx) return;
   const it = this.editingItem;
   tx.contentEditable = 'false';
   tx.removeEventListener('input', this.onTextInput); tx.removeEventListener('keydown', this.onTextKey); tx.removeEventListener('paste', this.onTextPaste);
   tx.closest('.sl-item').classList.remove('is-editing');
   this.editingEl = null; this.editingItem = null;
   it.html = tx.innerHTML;
   // a new, still empty text box disappears like in Google Slides
   if (!tx.textContent.trim() && it.type === 'text' && !it.placeholder && !tx.querySelector('img')) { this.slide.items = this.slide.items.filter(i => i !== it); tx.closest('.sl-item').remove(); this.selected.delete(it.id); }
   else if (!tx.textContent.trim() && it.placeholder) this.refreshItem(it);
   this.snapshot(); this.updateThumb(); this.drawSelection(); this.syncToolbar();
  }
  saveRange() { const s = getSelection(); return s.rangeCount && this.editingEl && this.editingEl.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null; }
  restoreRange(r) { if (!r) return; this.editingEl && this.editingEl.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  textCmd(cmd, val) {
   if (this.editingEl) { this.editingEl.focus(); document.execCommand('styleWithCSS', false, true); document.execCommand(cmd, false, val); this.onTextInput && this.onTextInput(); this.syncToolbar(); return; }
   // apply to whole text of the selected boxes
   const sel = this.items().filter(i => i.type !== 'image' && i.shape !== 'line'); if (!sel.length) return;
   for (const it of sel) {
    const node = this.nodeOf(it.id), tx = node && node.querySelector('.tx'); if (!tx) continue;
    tx.contentEditable = 'true'; tx.focus();
    const r = document.createRange(); r.selectNodeContents(tx); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    document.execCommand('styleWithCSS', false, true); document.execCommand(cmd, false, val);
    s.removeAllRanges(); tx.contentEditable = 'false';
    it.html = tx.innerHTML;
   }
   this.focus(); this.changed();
  }
  textSize(pt) {
   const apply = tx => {
    document.execCommand('styleWithCSS', false, false);
    document.execCommand('fontSize', false, '7');
    tx.querySelectorAll('font[size="7"]').forEach(f => { const sp = document.createElement('span'); sp.style.fontSize = pt + 'pt'; while (f.firstChild) sp.append(f.firstChild); f.replaceWith(sp); sp.querySelectorAll('span').forEach(x => { x.style.fontSize = ''; if (!x.getAttribute('style')) x.replaceWith(...x.childNodes); }); });
   };
   if (this.editingEl) { const s = getSelection(); if (s.isCollapsed) { const r = document.createRange(); r.selectNodeContents(this.editingEl); s.removeAllRanges(); s.addRange(r); } apply(this.editingEl); this.onTextInput(); return; }
   for (const it of this.items().filter(i => i.type !== 'image' && i.shape !== 'line')) {
    const tx = this.nodeOf(it.id).querySelector('.tx'); tx.contentEditable = 'true'; tx.focus();
    const r = document.createRange(); r.selectNodeContents(tx); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    apply(tx); s.removeAllRanges(); tx.contentEditable = 'false'; it.html = tx.innerHTML;
   }
   this.focus(); this.changed();
  }

  // ---------- pointer ----------
  bind() {
   this.stage.tabIndex = -1;
   this.stage.addEventListener('pointerdown', e => this.pointerDown(e));
   this.stage.addEventListener('dblclick', e => {
    const n = e.target.closest('.sl-item'); if (!n) return;
    const it = this.slide.items.find(i => i.id === n.dataset.id);
    if (!it) return;
    if (it.type === 'table') { const td = e.target.closest('td'); if (td) this.startTableEdit(it, td); }
    else if (it.type === 'chart') this.editChartData(it);
    else if (it.type !== 'image' && it.shape !== 'line' && it.shape !== 'connector') this.startEdit(it);
   });
   this.stage.addEventListener('contextmenu', e => this.context(e));
   this.stage.addEventListener('keydown', e => this.keys(e));
   this.strip.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.go(this.cur + (e.key === 'ArrowDown' ? 1 : -1)); this.strip.querySelector('.sl-card.on').focus(); }
    if (e.key === 'Delete') { e.preventDefault(); this.deleteSlide(); }
   });
   this.onSel = () => { if (this.editingEl) this.syncToolbar(); };
   document.addEventListener('selectionchange', this.onSel);
   this.onCopy = e => { if (this.editingEl || !this.selected.size || !this.stage.contains(document.activeElement)) return; e.preventDefault(); this.clip = clone(this.items()); e.clipboardData.setData('text/plain', this.items().map(i => (i.html || '').replace(/<[^>]+>/g, ' ')).join('\n').trim() || ' '); if (e.type === 'cut') this.deleteItems(); };
   this.onPaste = e => {
    if (this.editingEl || !this.stage.contains(document.activeElement)) return;
    const files = Array.from(e.clipboardData.files || []).filter(f => /^image\//.test(f.type));
    if (files.length) { e.preventDefault(); files.forEach(f => { const fr = new FileReader(); fr.onload = () => this.addImage(fr.result); fr.readAsDataURL(f); }); return; }
    if (this.clip && this.clip.length) { e.preventDefault(); const copies = this.clip.map(i => Object.assign(clone(i), { id: uid(), x: i.x + 16, y: i.y + 16 })); this.clip = copies; this.slide.items.push(...copies); this.selected = new Set(copies.map(c => c.id)); this.renderSlide(); this.changed(); return; }
    const t = e.clipboardData.getData('text/plain');
    if (t) { e.preventDefault(); this.addItem({ id: uid(), type: 'text', x: this.size.w * 0.2, y: this.size.h * 0.4, w: this.size.w * 0.6, h: this.size.h * 0.2, html: t.split(/\r?\n/).map(l => '<p><span style="font-size:18pt">' + (root.WXml.escHtml(l) || '<br>') + '</span></p>').join('') }); }
   };
   document.addEventListener('copy', this.onCopy); document.addEventListener('cut', this.onCopy); document.addEventListener('paste', this.onPaste);
  }
  toSlide(e) { const r = this.holder.getBoundingClientRect(); return { x: (e.clientX - r.left) / this.scale, y: (e.clientY - r.top) / this.scale }; }
  pointerDown(e) {
   if (e.button !== 0) return;
   if (this.editingEl && this.editingEl.contains(e.target)) return;
   const handle = e.target.closest('[data-h]');
   const node = e.target.closest('.sl-item');
   if (this.editingEl) this.stopEdit();
   this.stage.focus({ preventScroll: true });
   const p0 = this.toSlide(e);
   if (handle) { e.preventDefault(); return this.dragHandle(e, handle.dataset.h, p0); }
   if (node) {
    const it = this.slide.items.find(i => i.id === node.dataset.id);
    if (!it) return;
    e.preventDefault();
    if (e.shiftKey || e.ctrlKey) { if (this.selected.has(it.id)) this.selected.delete(it.id); else this.selected.add(it.id); this.drawSelection(); this.syncToolbar(); return; }
    const wasSel = this.selected.has(it.id) && this.selected.size === 1;
    if (!this.selected.has(it.id)) {
     if (it.groupId) this.selected = new Set(this.slide.items.filter(x => x.groupId === it.groupId).map(x => x.id));
     else this.selected = new Set([it.id]);
    }
    this.drawSelection(); this.syncToolbar();
    if (it.type === 'table') {
     const td = e.target.closest('td');
     if (td && wasSel) { this.startTableEdit(it, td); return; }
    }
    return this.dragMove(e, p0, wasSel && it.type !== 'image' && it.type !== 'table' && it.shape !== 'line' && it.shape !== 'connector' ? it : null);
   }
   // empty area: rubber band
   if (!e.shiftKey) this.selected.clear();
   this.band = { x0: p0.x, y0: p0.y, x1: p0.x, y1: p0.y };
   const base = new Set(this.selected);
   this.capture(e, ev => {
    const p = this.toSlide(ev); Object.assign(this.band, { x1: p.x, y1: p.y });
    const b = this.band, L = Math.min(b.x0, b.x1), R = Math.max(b.x0, b.x1), T = Math.min(b.y0, b.y1), B = Math.max(b.y0, b.y1);
    this.selected = new Set(base);
    for (const it of this.slide.items) if (it.x < R && it.x + it.w > L && it.y < B && it.y + it.h > T) this.selected.add(it.id);
    this.drawSelection();
   }, () => { this.band = null; this.drawSelection(); this.syncToolbar(); });
  }
  capture(e, move, up) {
   const t = this.stage;
   t.setPointerCapture(e.pointerId);
   const mv = ev => move(ev);
   const end = ev => { t.removeEventListener('pointermove', mv); t.removeEventListener('pointerup', end); t.removeEventListener('pointercancel', end); up && up(ev); };
   t.addEventListener('pointermove', mv); t.addEventListener('pointerup', end); t.addEventListener('pointercancel', end);
  }
  snapTargets(exclude) {
   const xs = [0, this.size.w / 2, this.size.w], ys = [0, this.size.h / 2, this.size.h];
   for (const it of this.slide.items) { if (exclude.has(it.id) || it.rot) continue; xs.push(it.x, it.x + it.w / 2, it.x + it.w); ys.push(it.y, it.y + it.h / 2, it.y + it.h); }
   return { xs, ys };
  }
  dragMove(e, p0, editCandidate) {
   const sel = this.items(), start = sel.map(i => ({ it: i, x: i.x, y: i.y }));
   const ids = new Set(sel.map(i => i.id));
   const T = this.snapTargets(ids);
   let moved = false;
   const bounds = () => { const L = Math.min(...start.map(s => s.x)), Tt = Math.min(...start.map(s => s.y)), R = Math.max(...start.map(s => s.x + s.it.w)), B = Math.max(...start.map(s => s.y + s.it.h)); return { L, T: Tt, R, B }; };
   const b0 = bounds();
   this.capture(e, ev => {
    const p = this.toSlide(ev);
    let dx = p.x - p0.x, dy = p.y - p0.y;
    if (!moved && Math.hypot(dx, dy) * this.scale < 3) return;
    moved = true;
    if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    this.guides = [];
    if (!ev.altKey) {
     const tol = SNAP / this.scale;
     const cx = [b0.L + dx, (b0.L + b0.R) / 2 + dx, b0.R + dx], cy = [b0.T + dy, (b0.T + b0.B) / 2 + dy, b0.B + dy];
     let bx = null, by = null;
     for (const c of cx) for (const t of T.xs) { const d = t - c; if (Math.abs(d) <= tol && (bx == null || Math.abs(d) < Math.abs(bx.d))) bx = { d, pos: t }; }
     for (const c of cy) for (const t of T.ys) { const d = t - c; if (Math.abs(d) <= tol && (by == null || Math.abs(d) < Math.abs(by.d))) by = { d, pos: t }; }
     if (bx) { dx += bx.d; this.guides.push({ axis: 'v', pos: bx.pos }); }
     if (by) { dy += by.d; this.guides.push({ axis: 'h', pos: by.pos }); }
    }
    for (const s of start) { s.it.x = Math.round(s.x + dx); s.it.y = Math.round(s.y + dy); placeNode(this.nodeOf(s.it.id), s.it); }
    this.drawSelection();
   }, () => {
    this.guides = null;
    if (moved) { this.drawSelection(); this.changed(); }
    else if (editCandidate) this.startEdit(editCandidate);
    else this.drawSelection();
   });
  }
  dragHandle(e, which, p0) {
   const it = this.items()[0]; if (!it) return;
   const s0 = { x: it.x, y: it.y, w: it.w, h: it.h, rot: it.rot || 0 };
   const node = this.nodeOf(it.id);
   const keepRatio = it.type === 'image';
   if (which === 'rot') {
    const cx = s0.x + s0.w / 2, cy = s0.y + s0.h / 2;
    this.capture(e, ev => {
     const p = this.toSlide(ev);
     let deg = Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI + 90;
     deg = ((deg % 360) + 360) % 360;
     if (ev.shiftKey) deg = Math.round(deg / 15) * 15; else for (const snap of [0, 90, 180, 270, 360]) if (Math.abs(deg - snap) < 4) deg = snap % 360;
     it.rot = Math.round(deg * 10) / 10; if (!it.rot) delete it.rot;
     placeNode(node, it); this.drawSelection();
    }, () => this.changed());
    return;
   }
   const rad = s0.rot * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
   this.capture(e, ev => {
    const p = this.toSlide(ev);
    // movement in the box's own (rotated) frame
    const gx = p.x - p0.x, gy = p.y - p0.y;
    let dx = gx * cos + gy * sin, dy = -gx * sin + gy * cos;
    let { x, y, w, h: hh } = s0;
    if (it.shape === 'line') {
     if (which === 'nw') { x = s0.x + gx; y = s0.y + gy; w = s0.w - gx; hh = s0.h - gy; }
     else { w = s0.w + gx; hh = s0.h + gy; }
     if (ev.shiftKey) { if (Math.abs(w) > Math.abs(hh)) hh = 0; else w = 0; }
     Object.assign(it, normLine(x, y, w, hh));
     node.innerHTML = shapeSvg(it, it.w, it.h); placeNode(node, it); this.drawSelection();
     return;
    }
    if (/e/.test(which)) w = s0.w + dx; if (/w/.test(which)) w = s0.w - dx;
    if (/s/.test(which)) hh = s0.h + dy; if (/n/.test(which)) hh = s0.h - dy;
    if ((keepRatio || ev.shiftKey) && /^(nw|ne|sw|se)$/.test(which)) { const k = Math.max(w / s0.w, hh / s0.h); w = s0.w * k; hh = s0.h * k; }
    w = Math.max(8, w); hh = Math.max(8, hh);
    // keep the opposite edge fixed (in the rotated frame)
    const ax = /w/.test(which) ? 1 : /e/.test(which) ? 0 : 0.5, ay = /n/.test(which) ? 1 : /s/.test(which) ? 0 : 0.5;
    const fx = s0.w * ax, fy = s0.h * ay, nfx = w * ax, nfy = hh * ay;
    const ocx = s0.x + s0.w / 2, ocy = s0.y + s0.h / 2;
    const fixedX = ocx + (fx - s0.w / 2) * cos - (fy - s0.h / 2) * sin, fixedY = ocy + (fx - s0.w / 2) * sin + (fy - s0.h / 2) * cos;
    const ncx = fixedX - ((nfx - w / 2) * cos - (nfy - hh / 2) * sin), ncy = fixedY - ((nfx - w / 2) * sin + (nfy - hh / 2) * cos);
    x = ncx - w / 2; y = ncy - hh / 2;
    Object.assign(it, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh) });
    if (it.type === 'shape') node.querySelector('svg') && (node.querySelector('svg').outerHTML = shapeSvg(it, it.w, it.h));
    placeNode(node, it); this.drawSelection();
   }, () => this.changed());
  }
  keys(e) {
   if (this.editingEl) return;
   const mod = e.ctrlKey || e.metaKey, k = e.key;
   const sel = this.items();
   if ((k === 'Delete' || k === 'Backspace') && sel.length) { e.preventDefault(); this.deleteItems(); }
   else if (/^Arrow/.test(k) && sel.length && !mod) {
    e.preventDefault();
    const d = e.shiftKey ? 10 : 1;
    for (const it of sel) { it.x += k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0; it.y += k === 'ArrowUp' ? -d : k === 'ArrowDown' ? d : 0; placeNode(this.nodeOf(it.id), it); }
    this.drawSelection(); this.ctx.changed(); this.snapLater(); clearTimeout(this.thumbT); this.thumbT = setTimeout(() => this.updateThumb(), 300);
   }
   else if (/^Arrow(Up|Down)$/.test(k) && mod && sel.length) { e.preventDefault(); const items = this.arrangeItems(); (e.shiftKey ? items[k === 'ArrowUp' ? 0 : 3] : items[k === 'ArrowUp' ? 1 : 2]).run(); }
   else if ((k === 'PageDown' || (k === 'ArrowDown' && !sel.length)) && !mod) { e.preventDefault(); this.go(this.cur + 1); }
   else if ((k === 'PageUp' || (k === 'ArrowUp' && !sel.length)) && !mod) { e.preventDefault(); this.go(this.cur - 1); }
   else if (k === 'Enter' && sel.length === 1 && sel[0].type !== 'image' && sel[0].shape !== 'line') { e.preventDefault(); this.startEdit(sel[0]); }
   else if (k === 'Escape' && sel.length) { this.selected.clear(); this.drawSelection(); this.syncToolbar(); }
   else if (mod && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); }
   else if (mod && k.toLowerCase() === 'y') { e.preventDefault(); this.redo(); }
   else if (mod && k.toLowerCase() === 'd') { e.preventDefault(); this.duplicateItems(); }
   else if (mod && k.toLowerCase() === 'g') { e.preventDefault(); e.shiftKey ? this.ungroupSelected() : this.groupSelected(); }
   else if (mod && k.toLowerCase() === 'a') { e.preventDefault(); this.selected = new Set(this.slide.items.map(i => i.id)); this.drawSelection(); this.syncToolbar(); }
   else if (mod && k.toLowerCase() === 'm') { e.preventDefault(); this.addSlide('body'); }
   else if (mod && k === 'Enter') { e.preventDefault(); this.present(this.cur); }
   else if (mod && k.toLowerCase() === 'b' && sel.length) { e.preventDefault(); this.textCmd('bold'); }
   else if (mod && k.toLowerCase() === 'i' && sel.length) { e.preventDefault(); this.textCmd('italic'); }
   else if (mod && k.toLowerCase() === 'u' && sel.length) { e.preventDefault(); this.textCmd('underline'); }
  }
  context(e) {
   if (this.editingEl && this.editingEl.contains(e.target)) return;
   e.preventDefault();
   const node = e.target.closest('.sl-item');
   if (node && !this.selected.has(node.dataset.id)) { this.selected = new Set([node.dataset.id]); this.drawSelection(); this.syncToolbar(); }
   const sel = this.items();
   const td = e.target.closest('table.sl-tbl td');
   const tableExtra = (sel.length === 1 && sel[0].type === 'table' && td) ? ['-', { label: '표 편집', icon: 'table', sub: () => this.tableContextItems(sel[0], td) }] : [];
   const chartExtra = (sel.length === 1 && sel[0].type === 'chart') ? ['-', { label: '차트 데이터 편집…', icon: 'chart', run: () => this.editChartData(sel[0]) }] : [];
   const items = sel.length ? [
    { label: '잘라내기', icon: 'cut', key: 'Ctrl+X', run: () => { this.clip = clone(sel); this.deleteItems(); } },
    { label: '복사', icon: 'copy', key: 'Ctrl+C', run: () => { this.clip = clone(sel); } },
    { label: '붙여넣기', icon: 'paste', key: 'Ctrl+V', disabled: !this.clip, run: () => { const copies = this.clip.map(i => Object.assign(clone(i), { id: uid(), x: i.x + 16, y: i.y + 16 })); this.clip = copies; this.slide.items.push(...copies); this.selected = new Set(copies.map(c => c.id)); this.renderSlide(); this.changed(); } },
    { label: '복제', icon: 'duplicate', key: 'Ctrl+D', run: () => this.duplicateItems() },
    { label: '삭제', icon: 'delete', key: 'Delete', run: () => this.deleteItems() }, '-',
    { label: '정렬', icon: 'layers', sub: () => this.arrangeItems() }].concat(tableExtra, chartExtra) : [
    { label: '붙여넣기', icon: 'paste', key: 'Ctrl+V', disabled: !this.clip, run: () => { const copies = this.clip.map(i => Object.assign(clone(i), { id: uid() })); this.slide.items.push(...copies); this.selected = new Set(copies.map(c => c.id)); this.renderSlide(); this.changed(); } }, '-'].concat(this.slideItems());
   menu({ x: e.clientX, y: e.clientY }, items);
  }

  // ---------- side panels ----------
  panel(title, content) {
   const p = this.side;
   p.hidden = false; p.innerHTML = '';
   p.append(h('header', null, h('h3', { text: title }), iconButton('close', '닫기', () => { p.hidden = true; this.fit(); })), h('div.scroll', null, content));
   root.WMotion.animate(p, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
   setTimeout(() => this.fit(), 0);
  }
  startTableEdit(it, td) {
   this.stopEdit();
   td.contentEditable = 'true';
   td.focus();
   const r = +td.dataset.r, c = +td.dataset.c;
   const save = () => { if (it.rows && it.rows[r] && it.rows[r][c]) it.rows[r][c].html = td.innerHTML; this.ctx.changed(); this.snapLater(); };
   const onKey = ev => {
    if (ev.key === 'Tab') {
     ev.preventDefault(); save();
     const cells = Array.from(td.closest('table').querySelectorAll('td'));
     const next = cells[cells.indexOf(td) + (ev.shiftKey ? -1 : 1)];
     if (next) this.startTableEdit(it, next);
    } else if (ev.key === 'Escape') { ev.preventDefault(); save(); cleanup(); this.focus(); }
   };
   const cleanup = () => { td.contentEditable = 'false'; td.removeEventListener('input', save); td.removeEventListener('keydown', onKey); td.removeEventListener('blur', onBlur); this.updateThumb(); };
   const onBlur = () => { save(); cleanup(); };
   td.addEventListener('input', save); td.addEventListener('keydown', onKey); td.addEventListener('blur', onBlur);
  }
  stylePanel() {
   const sel = this.items(); if (!sel.length) return;
   const it = sel[0];
   const box = h('div.stack', { style: { gap: '12px' } });
   const sw = h('input', { type: 'range', min: '1', max: '8', value: String(it.strokeW || 2) });
   sw.oninput = () => { sel.forEach(x => { x.strokeW = +sw.value; this.refreshItem(x); }); this.changed(); };
   const dash = h('select', null, [['solid', '실선'], ['dash', '파선'], ['dot', '점선']].map(([v, l]) => h('option', { value: v, text: l, selected: (it.strokeDash || 'solid') === v || null })));
   dash.onchange = () => { sel.forEach(x => { x.strokeDash = dash.value === 'solid' ? undefined : dash.value; this.refreshItem(x); }); this.changed(); };
   const op = h('input', { type: 'range', min: '20', max: '100', value: String(Math.round((it.opacity != null ? it.opacity : 1) * 100)) });
   op.oninput = () => { sel.forEach(x => { x.opacity = +op.value / 100; if (x.opacity >= 1) delete x.opacity; this.refreshItem(x); }); this.changed(); };
   const shd = h('input', { type: 'checkbox', checked: !!it.shadow || null });
   shd.onchange = () => { sel.forEach(x => { if (shd.checked) x.shadow = true; else delete x.shadow; this.refreshItem(x); }); this.changed(); };
   const rad = h('input', { type: 'range', min: '0', max: '48', value: String(it.radius || 0) });
   rad.oninput = () => { sel.forEach(x => { x.radius = +rad.value || undefined; if (!x.radius) delete x.radius; this.refreshItem(x); }); this.changed(); };
   const bdCol = h('input', { type: 'color', value: '#' + (it.stroke || '1F1F1F'), style: { width: '48px', height: '28px', border: '0', padding: '0' } });
   bdCol.oninput = () => { sel.forEach(x => { x.stroke = bdCol.value.replace('#', '').toUpperCase(); this.refreshItem(x); }); this.changed(); };
   box.append(
    h('div.field', null, h('label', { text: '모서리 둥글기 (이미지)' }), rad),
    h('div.row', null, h('span', { text: '테두리 색' }), bdCol),
    h('div.field', null, h('label', { text: '선 굵기' }), sw),
    h('div.field', null, h('label', { text: '선 종류' }), dash),
    h('div.field', null, h('label', { text: '불투명도' }), op),
    h('label.row', null, shd, h('span', { text: '그림자 효과' })));
   this.panel('도형·이미지 스타일', box);
  }
  animPanel() {
   const sel = this.items(); if (!sel.length) return;
   const box = h('div.stack', { style: { gap: '8px' } });
   const group = h('div.seg');
   const cur = sel[0].anim || '';
   ANIMS.forEach(([v, l]) => {
    const b = h('button.sl', { type: 'button', text: l, 'aria-pressed': String(cur === v) });
    b.onclick = () => {
     sel.forEach(x => { if (v) x.anim = v; else delete x.anim; });
     group.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
     this.drawSelection(); this.changed();
     if (v) { const n = this.nodeOf(sel[0].id); if (n) animIn(n, v); }
    };
    group.append(b);
   });
   box.append(h('p.t-body-m', { text: '선택한 개체가 슬라이드쇼에서 클릭할 때 나타나는 효과입니다.' }), group);
   this.panel('애니메이션', box);
  }
  themePanel() {
   const box = h('div.sl-themes');
   THEMES.forEach(th => {
    const card = h('button.sl-theme-card', { type: 'button', style: { background: '#' + th.bg, color: '#' + th.fg, borderColor: '#' + th.accent } },
     h('span.dot', { style: { background: '#' + th.accent } }),
     h('span', { text: th.name }));
    card.onclick = () => {
     this.theme = clone(th);
     this.slides.forEach(s => { s.bg = th.bg; });
     this.renderStrip(); this.renderSlide(); this.changed(true);
     snackbar('‘' + th.name + '’ 테마를 적용했습니다.');
    };
    box.append(card);
   });
   const masterBtn = button(this.editingMaster ? '마스터 편집 끝내기' : '슬라이드 마스터 편집', { kind: 'outlined', onclick: () => { this.toggleMaster(); } });
   this.panel('테마 및 마스터', h('div.stack', { style: { gap: '12px' } }, box, masterBtn));
  }
  toggleMaster() {
   this.editingMaster = !this.editingMaster;
   if (this.editingMaster) snackbar('마스터 모드: 추가/수정한 로고·바닥글을 종료 시 전체 슬라이드에 복제합니다.');
   else {
    const footer = this.slide.items.filter(it => it.role === 'masterFooter');
    if (footer.length) this.slides.forEach((s, i) => { if (i !== this.cur) { s.items = s.items.filter(x => x.role !== 'masterFooter').concat(clone(footer).map(x => Object.assign(x, { id: uid() }))); } });
    this.renderStrip(); this.changed(true);
   }
   this.themePanel();
  }
  backgroundPanel() {
   const sw = h('div', { style: { display: 'grid', gap: '12px' } });
   const colorBtn = button('색상 선택', { kind: 'tonal', icon: 'palette' });
   colorBtn.onclick = () => colorPicker(colorBtn, this.slide.bg ? '#' + this.slide.bg : '#FFFFFF').then(c => { if (c != null) { this.slide.bg = c ? c.replace('#', '').toUpperCase() : 'FFFFFF'; this.slideEl.style.background = '#' + this.slide.bg; this.changed(); } });
   const imgBtn = button('이미지 선택', { kind: 'tonal', icon: 'image' });
   imgBtn.onclick = async () => { const img = await this.ctx.host.call('pickImage', {}).catch(() => null); if (!img || !img.data) return; const mime = /\.png$/i.test(img.name) ? 'image/png' : 'image/jpeg'; this.slide.bgImage = 'data:' + mime + ';base64,' + img.data; this.renderSlide(); this.changed(); };
   const reset = button('배경 초기화', { kind: 'text', onclick: () => { this.slide.bg = 'FFFFFF'; delete this.slide.bgImage; this.renderSlide(); this.changed(); } });
   const all = button('모든 슬라이드에 적용', { kind: 'outlined', onclick: () => { for (const s of this.slides) { s.bg = this.slide.bg; if (this.slide.bgImage) s.bgImage = this.slide.bgImage; else delete s.bgImage; } this.renderStrip(); this.changed(true); snackbar('모든 슬라이드에 배경을 적용했습니다.'); } });
   sw.append(h('p.t-body-m', { text: '이 슬라이드의 배경을 바꿉니다. 배경 이미지는 PPTX로 저장할 때 색상으로 바뀔 수 있습니다.' }), colorBtn, imgBtn, reset, all);
   this.panel('배경', sw);
  }
  transitionPanel() {
   const box = h('div', { style: { display: 'grid', gap: '8px' } });
   const group = h('div.seg');
   TRANSITIONS.forEach(([v, l]) => { const b = h('button.sl', { type: 'button', text: l, 'aria-pressed': String((this.slide.transition || '') === v) }); b.onclick = () => { this.slide.transition = v; group.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); this.changed(); if (v) this.previewTransition(); }; group.append(b); });
   box.append(h('p.t-body-m', { text: '이 슬라이드가 나타날 때의 효과입니다.' }), group,
    button('모든 슬라이드에 적용', { kind: 'outlined', onclick: () => { this.slides.forEach(s => s.transition = this.slide.transition || ''); this.changed(); snackbar('모든 슬라이드에 전환 효과를 적용했습니다.'); } }),
    button('재생', { kind: 'text', icon: 'play', onclick: () => this.previewTransition() }));
   this.panel('슬라이드 전환', box);
  }
  previewTransition() { const t = this.slide.transition; if (t) transitionIn(this.slideEl, t, false); }

  // ---------- present ----------
  present(start) {
   if (this.editingEl) this.stopEdit();
   const order = this.slides.map((s, i) => i).filter(i => !this.slides[i].skip);
   if (!order.length) { snackbar('건너뛰지 않는 슬라이드가 없습니다.'); return; }
   let pos = Math.max(0, order.indexOf(start)); if (order.indexOf(start) < 0) pos = 0;
   const veil = h('div.sl-show', { tabindex: '0' });
   const frame = h('div.sl-showframe');
   const ink = h('canvas.sl-ink');
   const laser = h('div.sl-laser', { hidden: true });
   const presenter = h('div.sl-presenter', { hidden: true });
   let tool = '', presenterOn = false, drawing = false, lastPt = null, tSec = 0, slideSec = 0, animIdx = 0;
   const fmtT = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
   const timerEl = h('span.sl-timer', { text: '00:00' });
   const sTimerEl = h('span.sl-timer', { text: '00:00' });
   const timerIv = setInterval(() => { tSec++; slideSec++; timerEl.textContent = fmtT(tSec); sTimerEl.textContent = fmtT(slideSec); }, 1000);
   const hud = h('div.sl-hud', null,
    iconButton('chevron_left', '이전', () => step(-1)),
    h('span.cnt'),
    iconButton('chevron_right', '다음', () => step(1)),
    iconButton('laser', '레이저 포인터 (L)', () => setTool(tool === 'laser' ? '' : 'laser'), 'sm'),
    iconButton('edit', '펜 (D)', () => setTool(tool === 'pen' ? '' : 'pen'), 'sm'),
    iconButton('highlight', '형광펜 (H)', () => setTool(tool === 'hl' ? '' : 'hl'), 'sm'),
    iconButton('clear', '필기 지우기 (E)', () => clearInk(), 'sm'),
    iconButton('notes', '발표자 보기 (V)', () => togglePresenter(), 'sm'),
    iconButton('close', '끝내기', () => end()));
   veil.append(frame, ink, laser, presenter, hud);
   document.body.append(veil);
   const setTool = t => {
    tool = t;
    ink.style.pointerEvents = (t === 'pen' || t === 'hl') ? 'auto' : 'none';
    veil.style.cursor = t === 'laser' ? 'none' : (t === 'pen' || t === 'hl') ? 'crosshair' : '';
    laser.hidden = t !== 'laser';
   };
   const sizeInk = () => { ink.width = innerWidth; ink.height = innerHeight; };
   const clearInk = () => { const c = ink.getContext('2d'); c.clearRect(0, 0, ink.width, ink.height); };
   sizeInk();
   ink.addEventListener('pointerdown', e => { if (tool !== 'pen' && tool !== 'hl') return; e.stopPropagation(); drawing = true; lastPt = [e.clientX, e.clientY]; ink.setPointerCapture(e.pointerId); });
   ink.addEventListener('pointermove', e => {
    if (!drawing || !lastPt) return;
    const c = ink.getContext('2d');
    c.beginPath(); c.moveTo(lastPt[0], lastPt[1]); c.lineTo(e.clientX, e.clientY);
    c.lineCap = 'round'; c.strokeStyle = tool === 'hl' ? 'rgba(255,235,59,0.42)' : '#E53935';
    c.lineWidth = tool === 'hl' ? 18 : 3.5; c.stroke();
    lastPt = [e.clientX, e.clientY];
   });
   ink.addEventListener('pointerup', () => { drawing = false; lastPt = null; });
   veil.addEventListener('pointermove', e => { if (tool === 'laser') { laser.style.left = e.clientX + 'px'; laser.style.top = e.clientY + 'px'; } });
   const renderPresenter = () => {
    if (!presenterOn) { presenter.hidden = true; return; }
    presenter.hidden = false; presenter.innerHTML = '';
    const s = this.slides[order[pos]];
    const nxt = this.slides[order[pos + 1]];
    const nxtWrap = h('div.sl-pnext');
    if (nxt) { const m = slideNode(nxt, this.size, false); const sc = 220 / this.size.w; m.style.transform = 'scale(' + sc + ')'; m.style.transformOrigin = '0 0'; nxtWrap.style.height = Math.round(this.size.h * sc) + 'px'; nxtWrap.append(m); }
    else nxtWrap.textContent = '마지막 슬라이드';
    const resetTimers = button('초기화', { kind: 'text xs', onclick: () => { tSec = 0; slideSec = 0; timerEl.textContent = '00:00'; sTimerEl.textContent = '00:00'; } });
    presenter.append(
     h('div.sl-prow', null, h('b', { text: '발표자 보기' }), resetTimers),
     h('div.sl-timers', null, h('span', { text: '전체' }), timerEl, h('span', { text: '· 현재 슬라이드' }), sTimerEl),
     h('div.t-label-m.muted', { text: '다음 슬라이드' }), nxtWrap,
     h('div.t-label-m.muted', { text: '노트' }), h('div.sl-pnotes', { text: s.notes || '발표자 노트가 없습니다.' }));
   };
   const togglePresenter = () => { presenterOn = !presenterOn; renderPresenter(); };
   const enterFs = document.documentElement.requestFullscreen ? document.documentElement.requestFullscreen().catch(() => {}) : null;
   this.ctx.host.call('fullscreen', { on: true }).catch(() => {});
   let black = false, typed = '';
   const fitShow = el => { const k = Math.min(innerWidth / this.size.w, innerHeight / this.size.h); el.style.transform = 'translate(-50%, -50%) scale(' + k + ')'; };
   const show = (dir) => {
    clearInk();
    slideSec = 0; sTimerEl.textContent = '00:00';
    const s = this.slides[order[pos]];
    const prevS = dir && this.slides[order[pos - dir]];
    const el = slideNode(s, this.size, false);
    el.classList.add('sl-showslide');
    fitShow(el);
    // Hide animated items until step advances
    const animNodes = s.items.filter(i => i.anim).map(i => el.querySelector('[data-id="' + i.id + '"]')).filter(Boolean);
    animNodes.forEach(n => { n.style.opacity = '0'; });
    el._animNodes = animNodes; el._animItems = s.items.filter(i => i.anim);
    animIdx = 0;
    const old = frame.lastChild;
    frame.append(el);
    hud.querySelector('.cnt').textContent = (pos + 1) + ' / ' + order.length;
    if (old) {
     if (s.transition === 'morph' && prevS) morphTransition(old, el, prevS, s);
     else if (s.transition && dir) transitionIn(el, s.transition, dir < 0, old);
     else old.remove();
    }
    renderPresenter();
   };
   const step = d => {
    if (black) { black = false; veil.classList.remove('black'); return; }
    const curEl = frame.querySelector('.sl-showslide:last-of-type');
    if (d > 0 && curEl && curEl._animNodes && animIdx < curEl._animNodes.length) {
     const nd = curEl._animNodes[animIdx], it = curEl._animItems[animIdx];
     nd.style.opacity = '1'; animIn(nd, it.anim); animIdx++; return;
    }
    const n = pos + d; if (n < 0) return;
    if (n >= order.length) { if (frame.querySelector('.sl-end')) return end(); frame.append(h('div.sl-end', { text: '슬라이드쇼가 끝났습니다. 클릭하면 나갑니다.' })); return; }
    const endCard = frame.querySelector('.sl-end'); if (endCard) { endCard.remove(); if (d < 0) return; }
    pos = n; show(d);
   };
   const key = e => {
    const k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'n' || (k === 'Enter' && !typed)) { e.preventDefault(); step(1); }
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace' || k === 'p') { e.preventDefault(); step(-1); }
    else if (k === 'Home') { pos = 0; show(0); } else if (k === 'End') { pos = order.length - 1; show(0); }
    else if (k === 'Escape') { e.preventDefault(); end(); }
    else if (k === 'b' || k === '.') { black = !black; veil.classList.toggle('black', black); }
    else if (k.toLowerCase() === 'l') setTool(tool === 'laser' ? '' : 'laser');
    else if (k.toLowerCase() === 'd') setTool(tool === 'pen' ? '' : 'pen');
    else if (k.toLowerCase() === 'h') setTool(tool === 'hl' ? '' : 'hl');
    else if (k.toLowerCase() === 'e') clearInk();
    else if (k.toLowerCase() === 'v') togglePresenter();
    else if (/^\d$/.test(k)) { typed += k; } else if (k === 'Enter' && typed) { const n = Math.min(order.length, Math.max(1, +typed)) - 1; typed = ''; pos = n; show(0); }
   };
   const click = e => { if (e.target.closest('.sl-hud') || e.target.closest('.sl-presenter') || tool === 'pen' || tool === 'hl') return; if (frame.querySelector('.sl-end')) return end(); step(e.clientX < innerWidth * 0.25 ? -1 : 1); };
   const resize = () => { frame.querySelectorAll('.sl-showslide').forEach(fitShow); sizeInk(); };
   const fsChange = () => { if (!document.fullscreenElement && enterFs) end(); };
   const end = () => {
    clearInterval(timerIv);
    document.removeEventListener('keydown', key, true); removeEventListener('resize', resize); document.removeEventListener('fullscreenchange', fsChange);
    veil.remove();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    this.ctx.host.call('fullscreen', { on: false }).catch(() => {});
    this.ctx.host.off && this.ctx.host.off('back', backH);
    const last = order[pos]; if (last !== this.cur) this.go(last);
    this.presenting = null;
   };
   const backH = () => end();
   this.presenting = end;
   document.addEventListener('keydown', key, true); addEventListener('resize', resize); setTimeout(() => document.addEventListener('fullscreenchange', fsChange), 400);
   veil.addEventListener('click', click);
   let tx0 = null;
   veil.addEventListener('touchstart', e => { tx0 = e.touches[0].clientX; }, { passive: true });
   veil.addEventListener('touchend', e => { if (tx0 == null) return; const dx = e.changedTouches[0].clientX - tx0; tx0 = null; if (Math.abs(dx) > 50) { e.preventDefault(); step(dx < 0 ? 1 : -1); } }, { passive: false });
   show(0);
   veil.focus();
  }

  // ---------- B1A8: sorter grid, table menu, charts, layers, alignment grid, PNG export ----------
  toggleSorter() {
   this.sorterOn = !this.sorterOn;
   this.stage.hidden = this.sorterOn;
   this.strip.hidden = this.sorterOn;
   this.notesWrap.hidden = this.sorterOn || !this.showNotes;
   this.sorter.hidden = !this.sorterOn;
   if (this.tbEls && this.tbEls.sorter) this.tbEls.sorter.classList.toggle('on', this.sorterOn);
   if (this.sorterOn) this.renderSorter();
   else this.fit();
  }
  renderSorter() {
   if (!this.sorter || !this.sorterOn) return;
   const trNames = { fade: '페이드', slide: '밀어내기', zoom: '확대', morph: '모프' };
   this.sorter.innerHTML = '';
   this.slides.forEach((s, i) => {
    const thumb = h('div.sl-thumb');
    thumb.append(slideNode(s, this.size, false));
    requestAnimationFrame(() => this.scaleThumb(thumb));
    const tools = h('div.sl-scard-tools', null,
     iconButton('duplicate', '복제', e => { e.stopPropagation(); this.cur = i; this.duplicateSlide(); this.renderSorter(); }, 'sm'),
     iconButton('delete', '삭제', e => { e.stopPropagation(); this.cur = i; this.deleteSlide(); this.renderSorter(); }, 'sm'));
    const card = h('div.sl-scard' + (i === this.cur ? '.on' : '') + (s.skip ? '.skip' : ''), { draggable: 'true', 'data-si': i },
     thumb,
     h('div.sl-scard-meta', null, h('b', { text: String(i + 1) }), s.transition ? h('span.sl-scard-badge', { text: trNames[s.transition] || s.transition }) : null, s.skip ? h('span.sl-scard-badge', { text: '건너뛰기' }) : null, tools));
    card.addEventListener('click', () => { this.cur = i; this.sorter.querySelectorAll('.sl-scard').forEach((x, k) => x.classList.toggle('on', k === i)); });
    card.addEventListener('dblclick', () => { this.cur = i; this.toggleSorter(); this.renderStrip(); this.renderSlide(); });
    card.addEventListener('dragstart', e => { this.dragFrom = i; e.dataTransfer.effectAllowed = 'move'; });
    card.addEventListener('dragover', e => { if (this.dragFrom == null) return; e.preventDefault(); const r = card.getBoundingClientRect(); card.classList.toggle('drop-before', e.clientX < r.left + r.width / 2); card.classList.toggle('drop-after', e.clientX >= r.left + r.width / 2); });
    card.addEventListener('dragleave', () => card.classList.remove('drop-before', 'drop-after'));
    card.addEventListener('drop', e => { e.preventDefault(); const after = card.classList.contains('drop-after'); card.classList.remove('drop-before', 'drop-after'); const from = this.dragFrom; this.dragFrom = null; if (from == null) return; let to = i + (after ? 1 : 0); if (from < to) to--; if (to !== from) { this.moveSlide(from, to); this.renderSorter(); } });
    this.sorter.append(card);
   });
  }
  toggleGrid() {
   this.gridOn = !this.gridOn;
   this.stage.classList.toggle('show-grid', this.gridOn);
   if (this.tbEls && this.tbEls.grid) this.tbEls.grid.classList.toggle('on', this.gridOn);
  }
  tableContextItems(it, td) {
   const r = +td.dataset.r, c = +td.dataset.c;
   const nCols = Math.max(1, ...it.rows.map(row => row.length));
   const emptyRow = () => Array.from({ length: nCols }, () => ({ html: '<p><br></p>' }));
   const upd = () => { this.refreshItem(it); this.drawSelection(); this.changed(); };
   return [
    { label: '위에 행 삽입', run: () => { it.rows.splice(r, 0, emptyRow()); upd(); } },
    { label: '아래에 행 삽입', run: () => { it.rows.splice(r + 1, 0, emptyRow()); upd(); } },
    { label: '왼쪽에 열 삽입', run: () => { it.rows.forEach(row => row.splice(c, 0, { html: '<p><br></p>' })); upd(); } },
    { label: '오른쪽에 열 삽입', run: () => { it.rows.forEach(row => row.splice(c + 1, 0, { html: '<p><br></p>' })); upd(); } }, '-',
    { label: '행 삭제', disabled: it.rows.length <= 1, run: () => { it.rows.splice(r, 1); upd(); } },
    { label: '열 삭제', disabled: nCols <= 1, run: () => { it.rows.forEach(row => row.splice(c, 1)); upd(); } }, '-',
    { label: '셀 배경색…', icon: 'fill', run: () => colorPicker(td, it.rows[r][c].bg || '', { none: '기본' }).then(col => { if (col != null) { if (col) it.rows[r][c].bg = col.replace('#', '').toUpperCase(); else delete it.rows[r][c].bg; upd(); } }) }
   ];
  }
  cacheChartPng(it) {
   if (!root.WCharts) return;
   const cb = chartBookOf(it.chart);
   const chCfg = Object.assign({ type: 'col', title: '', legend: true }, it.chart || {}, { range: cb.range, w: Math.max(220, Math.round(it.w)), h: Math.max(160, Math.round(it.h)) });
   const svg = root.WCharts.renderSvg(chCfg, cb.book, 0, false);
   const im = new Image();
   im.onload = () => {
    const cv = document.createElement('canvas'); cv.width = chCfg.w * 2; cv.height = chCfg.h * 2;
    const g = cv.getContext('2d'); g.scale(2, 2); g.drawImage(im, 0, 0, chCfg.w, chCfg.h);
    it.src = cv.toDataURL('image/png');
   };
   im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  async addChart() {
   if (!root.WCharts) return snackbar('차트 모듈을 불러오지 못했습니다.');
   const defData = '항목,1분기,2분기\n매출,120,145\n비용,80,92\n이익,40,53';
   const typeSel = h('select', null, root.WCharts.TYPES.map(([v, l]) => h('option', { value: v, text: l })));
   const titleIn = h('input', { value: '분기별 실적', placeholder: '차트 제목' });
   const csvIn = h('textarea', { rows: '5', style: { width: '100%', fontFamily: 'Consolas, var(--font)', fontSize: '12px' } });
   csvIn.value = defData;
   const ok = await dialog({
    title: '슬라이드 차트 삽입', size: 'narrow',
    body: h('div.stack', null,
     h('div.field', null, h('label', { text: '차트 종류' }), typeSel),
     h('div.field', null, h('label', { text: '제목' }), titleIn),
     h('div.field', null, h('label', { text: '데이터 (CSV: 첫 행 머리글)' }), csvIn)),
    actions: [{ label: '취소', value: false }, { label: '삽입', value: true, default: true }]
   });
   if (!ok) return;
   const data = csvIn.value.trim().split(/\r?\n/).filter(Boolean).map(line => line.split(',').map(s => s.trim()));
   const W = this.size.w, H = this.size.h;
   const it = { id: uid(), type: 'chart', x: Math.round(W * 0.2), y: Math.round(H * 0.22), w: Math.round(W * 0.6), h: Math.round(H * 0.56), chart: { type: typeSel.value, title: titleIn.value.trim(), legend: true, data } };
   this.addItem(it, false);
   this.cacheChartPng(it);
  }
  async editChartData(it) {
   const ch = it.chart || { type: 'col', title: '', legend: true, data: [['항목', '값'], ['A', 10], ['B', 20]] };
   const typeSel = h('select', null, root.WCharts.TYPES.map(([v, l]) => h('option', { value: v, text: l, selected: ch.type === v || null })));
   const titleIn = h('input', { value: ch.title || '' });
   const csvIn = h('textarea', { rows: '6', style: { width: '100%', fontFamily: 'Consolas, var(--font)', fontSize: '12px' } });
   csvIn.value = (ch.data || []).map(r => r.join(',')).join('\n');
   const ok = await dialog({
    title: '차트 데이터 편집', size: 'narrow',
    body: h('div.stack', null,
     h('div.field', null, h('label', { text: '차트 종류' }), typeSel),
     h('div.field', null, h('label', { text: '제목' }), titleIn),
     h('div.field', null, h('label', { text: '데이터 (CSV)' }), csvIn)),
    actions: [{ label: '취소', value: false }, { label: '적용', value: true, default: true }]
   });
   if (!ok) return;
   const data = csvIn.value.trim().split(/\r?\n/).filter(Boolean).map(line => line.split(',').map(s => s.trim()));
   it.chart = { type: typeSel.value, title: titleIn.value.trim(), legend: ch.legend !== false, data };
   this.refreshItem(it); this.cacheChartPng(it); this.drawSelection(); this.changed();
  }
  layersPanel() {
   const box = h('div.stack', { style: { gap: '6px' } });
   const typeLbl = { text: '텍스트', shape: '도형', image: '이미지', table: '표', chart: '차트' };
   const render = () => {
    box.innerHTML = '';
    const arr = this.slide.items;
    if (!arr.length) { box.append(h('div.t-body-s.muted', { text: '개체가 없습니다.' })); return; }
    for (let i = arr.length - 1; i >= 0; i--) {
     const it = arr[i];
     const raw = it.type === 'text' ? String(it.html || '').replace(/<[^>]+>/g, '').trim() : it.type === 'chart' ? ((it.chart && it.chart.title) || '차트') : (it.shape || '');
     const lbl = (typeLbl[it.type] || it.type) + (raw ? ' · ' + raw.slice(0, 14) : '');
     const row = h('div.sl-layer-row' + (this.selected.has(it.id) ? '.on' : ''), null,
      h('span.lbl', { text: lbl }),
      iconButton('chevron_up', '앞으로', e => { e.stopPropagation(); if (i < arr.length - 1) { [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]]; this.renderSlide(); render(); this.changed(); } }, 'sm'),
      iconButton('chevron_down', '뒤로', e => { e.stopPropagation(); if (i > 0) { [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]]; this.renderSlide(); render(); this.changed(); } }, 'sm'),
      iconButton('eye', it.hidden ? '표시' : '숨기기', e => { e.stopPropagation(); it.hidden = !it.hidden || undefined; if (!it.hidden) delete it.hidden; this.refreshItem(it); render(); this.changed(); }, 'sm'),
      iconButton('lock_sheet', it.locked ? '잠금 해제' : '잠그기', e => { e.stopPropagation(); it.locked = !it.locked || undefined; if (!it.locked) delete it.locked; render(); this.changed(); }, 'sm'),
      iconButton('delete', '삭제', e => { e.stopPropagation(); this.slide.items = arr.filter(x => x !== it); this.selected.delete(it.id); this.renderSlide(); render(); this.changed(); }, 'sm'));
     row.onclick = () => { this.selected = new Set([it.id]); this.drawSelection(); this.syncToolbar(); render(); };
     box.append(row);
    }
   };
   render();
   this.panel('개체 목록 (레이어)', box);
  }
  async exportSlidePng() {
   const s = this.slide, W = this.size.w, H = this.size.h, sc = 2;
   const cv = document.createElement('canvas'); cv.width = W * sc; cv.height = H * sc;
   const g = cv.getContext('2d'); g.scale(sc, sc);
   g.fillStyle = '#' + (s.bg || 'FFFFFF'); g.fillRect(0, 0, W, H);
   const loadI = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
   if (s.bgImage) { const bi = await loadI(s.bgImage); if (bi) g.drawImage(bi, 0, 0, W, H); }
   for (const it of s.items || []) {
    if (it.hidden) continue;
    g.save();
    g.globalAlpha = it.opacity != null ? it.opacity : 1;
    if (it.rot) { g.translate(it.x + it.w / 2, it.y + it.h / 2); g.rotate(it.rot * Math.PI / 180); g.translate(-(it.x + it.w / 2), -(it.y + it.h / 2)); }
    if (it.type === 'image' && it.src) {
     const im = await loadI(it.src);
     if (im) g.drawImage(im, it.x, it.y, it.w, it.h);
    } else if (it.type === 'chart' && root.WCharts) {
     const cb = chartBookOf(it.chart);
     const svg = root.WCharts.renderSvg(Object.assign({ type: 'col', legend: true }, it.chart || {}, { range: cb.range, w: Math.max(220, Math.round(it.w)), h: Math.max(160, Math.round(it.h)) }), cb.book, 0, false);
     const im = await loadI('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
     if (im) g.drawImage(im, it.x, it.y, it.w, it.h);
    } else if (it.type === 'shape') {
     const svg = shapeSvg(it, it.w, it.h);
     const fullSvg = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.max(1, it.w) + '" height="' + Math.max(1, it.h) + '" ');
     const im = await loadI('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(fullSvg));
     if (im) g.drawImage(im, it.x, it.y, Math.max(1, it.w), Math.max(1, it.h));
    }
    if (it.html && (it.type === 'text' || it.type === 'shape')) {
     const txt = String(it.html).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div)>/gi, '\n').replace(/<[^>]+>/g, '').trim();
     if (txt) {
      g.fillStyle = '#' + (this.theme && this.theme.fg || '1F1F1F');
      g.font = '20px "Malgun Gothic", sans-serif';
      g.textBaseline = 'top';
      let ty = it.y + 8;
      txt.split('\n').forEach(line => { g.fillText(line, it.x + 10, ty); ty += 26; });
     }
    }
    g.restore();
   }
   const url = cv.toDataURL('image/png');
   const b64 = url.slice(url.indexOf(',') + 1);
   await this.ctx.host.call('saveFile', { path: '', name: ((this.ctx.doc && this.ctx.doc.name) || 'slide') + '_' + (this.cur + 1) + '.png', ext: 'png', kind: 'image', saveAs: true, data: b64, formats: ['png'] });
   snackbar('현재 슬라이드를 PNG로 저장했습니다.');
  }

  // ---------- menus ----------
  menus() {
   const sel = this.items();
   return [
    { label: '수정', items: () => [
     { label: '실행 취소', icon: 'undo', key: 'Ctrl+Z', disabled: this.history.length < 2, run: () => this.undo() },
     { label: '다시 실행', icon: 'redo', key: 'Ctrl+Y', disabled: !this.future.length, run: () => this.redo() }, '-',
     { label: '복제', icon: 'duplicate', key: 'Ctrl+D', disabled: !this.selected.size, run: () => this.duplicateItems() },
     { label: '삭제', icon: 'delete', key: 'Delete', disabled: !this.selected.size, run: () => this.deleteItems() },
     { label: '모두 선택', key: 'Ctrl+A', run: () => { this.selected = new Set(this.slide.items.map(i => i.id)); this.drawSelection(); this.syncToolbar(); } }] },
    { label: '보기', items: () => [
     { label: '슬라이드쇼', icon: 'play', key: 'Ctrl+Enter', run: () => this.present(this.cur) },
     { label: '처음부터 슬라이드쇼', icon: 'play', run: () => this.present(0) }, '-',
     { label: '발표자 노트 표시', icon: 'notes', check: !this.notesWrap.hidden, run: () => { this.notesWrap.hidden = !this.notesWrap.hidden; this.fit(); } },
     { label: '슬라이드 여러 장 보기', icon: 'sorter', check: !!this.sorterOn, run: () => this.toggleSorter() },
     { label: '정렬 눈금선', icon: 'grid_on', check: !!this.gridOn, run: () => this.toggleGrid() },
     { label: '개체 목록 (레이어)', icon: 'layers_list', run: () => this.layersPanel() },
     { label: '현재 슬라이드 PNG 저장…', icon: 'image', run: () => this.exportSlidePng() },
     { label: '확대/축소', icon: 'zoom_in', sub: () => ['fit', 50, 75, 100, 150, 200].map(z => ({ label: z === 'fit' ? '맞춤' : z + '%', check: this.zoom === z, run: () => { this.zoom = z; this.fit(); } })) }] },
    { label: '삽입', items: () => [
     { label: '텍스트 상자', icon: 'text_box', run: () => this.addText() },
     { label: '이미지', icon: 'image', run: () => this.addImage() },
     { label: '표', icon: 'table', run: () => this.addTable() },
     { label: '차트…', icon: 'chart', run: () => this.addChart() },
     { label: '도형', icon: 'shapes', sub: () => SHAPES.map(([k, l]) => ({ label: l, run: () => this.addShape(k) })) },
     { label: '선', icon: 'line', run: () => this.addShape('line') }, '-',
     { label: '새 슬라이드', icon: 'new_slide', key: 'Ctrl+M', run: () => this.addSlide('body') },
     { label: '슬라이드 번호', icon: 'list_number', run: () => this.slideNumbers() }] },
    { label: '서식', items: () => [
     { label: '텍스트', icon: 'bold', disabled: !sel.length && !this.editingEl, sub: () => [{ label: '굵게', key: 'Ctrl+B', run: () => this.textCmd('bold') }, { label: '기울임꼴', key: 'Ctrl+I', run: () => this.textCmd('italic') }, { label: '밑줄', key: 'Ctrl+U', run: () => this.textCmd('underline') }, { label: '취소선', run: () => this.textCmd('strikeThrough') }] },
     { label: '정렬 및 들여쓰기', icon: 'align_left', disabled: !sel.length && !this.editingEl, sub: () => [['justifyLeft', '왼쪽'], ['justifyCenter', '가운데'], ['justifyRight', '오른쪽'], ['justifyFull', '양쪽']].map(([c, l]) => ({ label: l, run: () => this.textCmd(c) })) },
     { label: '정렬', icon: 'layers', disabled: !sel.length, sub: () => this.arrangeItems() }, '-',
     { label: '서식 지우기', icon: 'format_clear', disabled: !sel.length && !this.editingEl, run: () => this.textCmd('removeFormat') }] },
    { label: '슬라이드', items: () => this.slideItems().concat(['-', { label: '슬라이드 크기', icon: 'page_setup', sub: () => [['16:9 (와이드)', 960, 540], ['4:3 (표준)', 720, 540], ['16:10', 960, 600]].map(([l, w, hh]) => ({ label: l, check: this.size.w === w && this.size.h === hh, run: () => this.setSize(w, hh) })) }]) }
   ];
  }
  setSize(w, hh) {
   const kx = w / this.size.w, ky = hh / this.size.h;
   for (const s of this.slides) for (const it of s.items) { it.x = Math.round(it.x * kx); it.w = Math.round(it.w * kx); it.y = Math.round(it.y * ky); it.h = Math.round(it.h * ky); }
   this.size = { w, h: hh };
   this.renderStrip(); this.renderSlide(); this.changed(true);
  }
  slideNumbers() {
   this.slides.forEach((s, i) => {
    s.items = s.items.filter(it => it.role !== 'slideNumber');
    if (i === 0) return;
    s.items.push({ id: uid(), type: 'text', role: 'slideNumber', x: this.size.w - 110, y: this.size.h - 44, w: 80, h: 30, html: '<p style="text-align:right"><span style="font-size:12pt;color:#5F6368">' + (i + 1) + '</span></p>' });
   });
   this.renderStrip(); this.renderSlide(); this.changed(true);
   snackbar('첫 슬라이드를 뺀 모든 슬라이드에 번호를 넣었습니다.');
  }

  // ---------- output ----------
  getModel() {
   if (this.editingEl) this.editingItem.html = this.editingEl.innerHTML;
   const out = { kind: 'slides', size: clone(this.size), slides: clone(this.slides), source: this.source };
   if (this.theme) out.theme = clone(this.theme);
   return out;
  }
  pageSize() { return { w: this.size.w, h: this.size.h }; }
  printHtml() {
   const wrap = h('div.sl-print');
   for (const s of this.slides) { const el = slideNode(s, this.size, false); el.classList.add('sl-printslide'); wrap.append(el); }
   return wrap;
  }
  stats() { return [['슬라이드', this.slides.length + '장']]; }
  acceptsDrop(e) {
   const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []).filter(f => /^image\//.test(f.type));
   if (!files.length || !this.stage.contains(e.target)) return false;
   files.forEach(f => { const fr = new FileReader(); fr.onload = () => this.addImage(fr.result); fr.readAsDataURL(f); });
   return true;
  }
  commit() { if (this.editingEl) this.editingItem.html = this.editingEl.innerHTML; }
  back() { if (this.presenting) { this.presenting(); return true; } if (this.sorterOn) { this.toggleSorter(); return true; } if (this.editingEl) { this.stopEdit(); return true; } if (!this.side.hidden) { this.side.hidden = true; this.fit(); return true; } if (this.selected.size) { this.selected.clear(); this.drawSelection(); this.syncToolbar(); return true; } return false; }
  destroy() {
   if (this.ro) this.ro.disconnect();
   document.removeEventListener('selectionchange', this.onSel);
   document.removeEventListener('copy', this.onCopy); document.removeEventListener('cut', this.onCopy); document.removeEventListener('paste', this.onPaste);
   if (this.presenting) this.presenting();
  }
 }
 function normLine(x, y, w, hh) { return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh) }; }
 function animIn(el, kind) {
 const M = root.WMotion;
 if (kind === 'slideUp') M.animate(el, [{ opacity: 0, transform: (el.style.transform || '') + ' translateY(40px)' }, { opacity: 1, transform: el.style.transform || 'none' }], 'default-spatial');
 else if (kind === 'slideLeft') M.animate(el, [{ opacity: 0, transform: (el.style.transform || '') + ' translateX(48px)' }, { opacity: 1, transform: el.style.transform || 'none' }], 'default-spatial');
 else if (kind === 'zoom') M.animate(el, [{ opacity: 0, transform: (el.style.transform || '') + ' scale(.65)' }, { opacity: 1, transform: el.style.transform || 'none' }], 'default-spatial');
 else M.animate(el, [{ opacity: 0 }, { opacity: 1 }], 'default-effects');
}
function morphTransition(oldEl, newEl, prevS, curS) {
 const M = root.WMotion;
 const matched = new Set();
 (curS.items || []).forEach(it => {
  const prev = (prevS.items || []).find(p => (it.groupId && p.groupId === it.groupId && p.type === it.type) || (it.type === p.type && it.shape === p.shape && p.html === it.html && it.html));
  const node = newEl.querySelector('[data-id="' + it.id + '"]');
  if (prev && node) {
   matched.add(it.id);
   const dx = prev.x - it.x, dy = prev.y - it.y, sx = prev.w / Math.max(1, it.w), sy = prev.h / Math.max(1, it.h);
   const from = 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx + ',' + sy + ')';
   M.animate(node, [{ transform: from }, { transform: it.rot ? 'rotate(' + it.rot + 'deg)' : 'none' }], 'slow-spatial');
  }
 });
 const a = M.animate(newEl, [{ opacity: 0.2 }, { opacity: 1 }], 'slow-effects');
 if (a && a.finished) a.finished.then(() => oldEl.remove(), () => oldEl.remove()); else oldEl.remove();
}
function transitionIn(el, kind, back, old) {
  const M = root.WMotion;
  let a;
  if (kind === 'fade') a = M.animate(el, [{ opacity: 0 }, { opacity: 1 }], 'slow-effects');
  else if (kind === 'slide') { const base = el.style.transform; a = M.animate(el, [{ transform: base + ' translateX(' + (back ? '-' : '') + '100%)' }, { transform: base }], 'default-spatial'); if (old) M.animate(old, [{ transform: old.style.transform }, { transform: old.style.transform + ' translateX(' + (back ? '' : '-') + '100%)' }], 'default-spatial'); }
  else if (kind === 'zoom') { const base = el.style.transform; a = M.animate(el, [{ transform: base + ' scale(.6)', opacity: 0 }, { transform: base, opacity: 1 }], 'default-spatial'); }
  if (old) { if (a && a.finished) a.finished.then(() => old.remove(), () => old.remove()); else old.remove(); }
 }
 root.WSlidesEditor = SlidesEditor;
 root.WSlidesEditor.slideNode = slideNode;
})(window);
