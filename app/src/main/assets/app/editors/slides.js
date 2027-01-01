// Slides editor: filmstrip, slide canvas with move/resize/rotate and snapping, notes, transitions, presenting.
(function (root) {
 'use strict';
 const { h, icon, iconButton, button, menu, dialog, confirm, snackbar, colorPicker } = root.WUI;
 const uid = () => 'i' + Math.random().toString(36).slice(2, 9);
 const clone = o => (root.structuredClone ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
 const SHAPES = [
  ['rect', WT('직사각형')], ['roundRect', WT('둥근 직사각형')], ['ellipse', WT('타원')], ['triangle', WT('삼각형')],
  ['diamond', WT('마름모')], ['pentagon', WT('오각형')], ['hexagon', WT('육각형')], ['chevron', WT('갈매기형')],
  ['arrow', WT('오른쪽 화살표')], ['arrowLeft', WT('왼쪽 화살표')], ['arrowUp', WT('위쪽 화살표')], ['arrowDown', WT('아래쪽 화살표')],
  ['star', WT('별')], ['cloud', WT('구름')], ['heart', WT('하트')], ['plus', WT('더하기')],
  ['callout', WT('말풍선')], ['roundCallout', WT('둥근 말풍선')], ['connector', WT('꺾인 연결선')]
 ];
 const FONTS = ['맑은 고딕', '나눔고딕', '돋움', '바탕', 'Arial', 'Calibri', 'Georgia', 'Times New Roman', 'Verdana'];
 const SIZES = [10, 12, 14, 18, 20, 24, 28, 32, 36, 40, 48, 60, 72, 96];
 const TRANSITIONS = [['', WT('없음')], ['fade', WT('페이드')], ['slide', WT('밀어내기')], ['zoom', WT('확대')], ['morph', WT('모프 (변형)')]];
 const ANIMS = [['', WT('없음')], ['fade', WT('페이드 인')], ['slideUp', WT('아래에서 올라오기')], ['slideLeft', WT('오른쪽에서 들어오기')], ['zoom', WT('확대')]];
 const lum = c => { const v = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4)); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
 const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
 // after a theme change, recolour only the text that can no longer be read on what is behind it
 function recolor(html, behind, fg) {
  if (!html) return html;
  const box = document.createElement('div'); box.innerHTML = html;
  const hex = c => { const m = /(\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); return m ? [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('') : ''; };
  box.querySelectorAll('[style*="color"]').forEach(el => { const c = hex(el.style.color); if (c && contrast(c, behind) < 3) el.style.color = '#' + fg; });
  if (contrast('1F1F1F', behind) < 3) {
   const w = document.createTreeWalker(box, 4), todo = [];
   for (let n; (n = w.nextNode());) { let e = n.parentElement; while (e !== box && !e.style.color) e = e.parentElement; if (e === box && n.nodeValue.trim()) todo.push(n); }
   for (const n of todo) { const sp = document.createElement('span'); sp.style.color = '#' + fg; n.replaceWith(sp); sp.append(n); }
  }
  return box.innerHTML;
 }
 function readable(slide, th) {
  const pick = bg => contrast(th.fg, bg) >= 3 ? th.fg : contrast('FFFFFF', bg) > contrast('1F1F1F', bg) ? 'FFFFFF' : '1F1F1F';
  for (const it of slide.items) {
   if (it.type === 'table') (it.rows || []).forEach((r, ri) => r.forEach(c => { if (c && c.html) { const bg = c.bg || (ri ? th.bg : 'E8F0FE'); c.html = recolor(c.html, bg, pick(bg)); } }));
   else if (it.html) { const bg = it.fill || th.bg; if (/^[0-9a-f]{6}$/i.test(bg)) it.html = recolor(it.html, bg, pick(bg)); }
   if (it.type === 'shape' && /^(line|connector)$/.test(it.shape) && it.stroke && contrast(it.stroke, th.bg) < 1.5) it.stroke = th.fg;
  }
 }
 const THEMES = [
  { name: WT('라이트'), bg: 'FFFFFF', fg: '1D1B20', accent: '6750A4', sub: '49454F' },
  { name: WT('다크'), bg: '141218', fg: 'E6E0E9', accent: 'D0BCFF', sub: 'CAC4D0' },
  { name: WT('클래식 네이비'), bg: 'F5F7FA', fg: '102A43', accent: '1D4ED8', sub: '486581' },
  { name: WT('포레스트'), bg: 'F4F8F5', fg: '143624', accent: '188038', sub: '3D5A4B' },
  { name: WT('웜 샌드'), bg: 'FAF6F0', fg: '2D231C', accent: 'B45309', sub: '6B5344' },
  { name: WT('모노크롬'), bg: 'F8F9FA', fg: '1F1F1F', accent: '3C4043', sub: '5F6368' }
 ];
 const SNAP = 6;

 document.documentElement.style.setProperty('--sl-step', root.WPaper.SLIDE.step + 'em');
 // line widths are points in the model, as in the files; the page is drawn in pixels
 const penOf = it => Math.max(1, (it.strokeW || root.WPaper.SLIDE.line) * root.WPaper.PER_PT);
 function shapeSvg(it, w, hh) {
  const D = root.WPaper.SHAPE, edge = (1 - D.shaft) / 2;
  const f = it.fill ? '#' + it.fill : 'none', s = it.stroke ? '#' + it.stroke : 'none', pen = penOf(it), sw = it.stroke ? pen : 0, steps = root.WPaper.SLIDE[it.strokeDash];
  const dash = /^(dash|dot)$/.test(it.strokeDash) ? ' stroke-dasharray="' + steps.map(n => (n * pen).toFixed(1)).join(' ') + '"' : '';
  const i = sw / 2, W = Math.max(1, w), H = Math.max(1, hh);
  let body;
  switch (it.shape) {
   case 'line': return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" overflow="visible"><line x1="0" y1="0" x2="' + W + '" y2="' + H + '" stroke="' + (it.stroke ? '#' + it.stroke : '#000') + '" stroke-width="' + pen + '"' + dash + ' vector-effect="non-scaling-stroke" stroke-linecap="' + (dash ? 'butt' : 'round') + '"/></svg>';
   case 'connector': return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" overflow="visible"><polyline points="0,0 ' + (W / 2) + ',0 ' + (W / 2) + ',' + H + ' ' + W + ',' + H + '" fill="none" stroke="' + (it.stroke ? '#' + it.stroke : '#000') + '" stroke-width="' + pen + '"' + dash + ' vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>';
   case 'ellipse': body = '<ellipse cx="' + W / 2 + '" cy="' + H / 2 + '" rx="' + Math.max(0, W / 2 - i) + '" ry="' + Math.max(0, H / 2 - i) + '"/>'; break;
   case 'roundRect': { const r = Math.min(W, H) * D.corner; body = '<rect x="' + i + '" y="' + i + '" width="' + Math.max(0, W - sw) + '" height="' + Math.max(0, H - sw) + '" rx="' + r + '"/>'; break; }
   case 'triangle': body = '<polygon points="' + W / 2 + ',' + i + ' ' + (W - i) + ',' + (H - i) + ' ' + i + ',' + (H - i) + '"/>'; break;
   case 'diamond': body = '<polygon points="' + W / 2 + ',' + i + ' ' + (W - i) + ',' + H / 2 + ' ' + W / 2 + ',' + (H - i) + ' ' + i + ',' + H / 2 + '"/>'; break;
   case 'pentagon': body = '<polygon points="' + i + ',' + i + ' ' + (W * (1 - D.pentagon)) + ',' + i + ' ' + (W - i) + ',' + (H / 2) + ' ' + (W * (1 - D.pentagon)) + ',' + (H - i) + ' ' + i + ',' + (H - i) + '"/>'; break;
   case 'hexagon': { const d = W * D.hexagon; body = '<polygon points="' + d + ',' + i + ' ' + (W - d) + ',' + i + ' ' + (W - i) + ',' + H / 2 + ' ' + (W - d) + ',' + (H - i) + ' ' + d + ',' + (H - i) + ' ' + i + ',' + H / 2 + '"/>'; break; }
   case 'chevron': { const d = W * D.chevron; body = '<polygon points="' + i + ',' + i + ' ' + (W - d) + ',' + i + ' ' + (W - i) + ',' + (H / 2) + ' ' + (W - d) + ',' + (H - i) + ' ' + i + ',' + (H - i) + ' ' + d + ',' + (H / 2) + '"/>'; break; }
   case 'arrow': { const hx = W * (1 - D.head), t = H * edge; body = '<polygon points="' + i + ',' + t + ' ' + hx + ',' + t + ' ' + hx + ',' + i + ' ' + (W - i) + ',' + H / 2 + ' ' + hx + ',' + (H - i) + ' ' + hx + ',' + (H - t) + ' ' + i + ',' + (H - t) + '"/>'; break; }
   case 'arrowLeft': { const hx = W * D.head, t = H * edge; body = '<polygon points="' + (W - i) + ',' + t + ' ' + hx + ',' + t + ' ' + hx + ',' + i + ' ' + i + ',' + H / 2 + ' ' + hx + ',' + (H - i) + ' ' + hx + ',' + (H - t) + ' ' + (W - i) + ',' + (H - t) + '"/>'; break; }
   case 'arrowUp': { const hy = H * D.head, t = W * edge; body = '<polygon points="' + t + ',' + (H - i) + ' ' + t + ',' + hy + ' ' + i + ',' + hy + ' ' + W / 2 + ',' + i + ' ' + (W - i) + ',' + hy + ' ' + (W - t) + ',' + hy + ' ' + (W - t) + ',' + (H - i) + '"/>'; break; }
   case 'arrowDown': { const hy = H * (1 - D.head), t = W * edge; body = '<polygon points="' + t + ',' + i + ' ' + t + ',' + hy + ' ' + i + ',' + hy + ' ' + W / 2 + ',' + (H - i) + ' ' + (W - i) + ',' + hy + ' ' + (W - t) + ',' + hy + ' ' + (W - t) + ',' + i + '"/>'; break; }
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
  const rows = (chart && chart.data) || [[WT('항목'), WT('값')], [WT('1분기'), 40], [WT('2분기'), 65], [WT('3분기'), 52]];
  const cells = {};
  rows.forEach((r, ri) => r.forEach((v, ci) => {
   const num = ri > 0 && ci > 0 ? root.WChartBox.numeric(v) : null, n = num == null ? v : num;
   cells[root.WFormula.addr(ri, ci)] = { v: n };
  }));
  return {
   rows,
   book: { value: (si, a) => { const c = cells[a]; return c ? c.v : null; } },
   range: 'A1:' + root.WFormula.addr(Math.max(0, rows.length - 1), Math.max(0, (rows[0] || ['']).length - 1))
  };
 }
 // A line is as tall as its paragraph's own letters (18pt by default), so a paragraph of smaller text takes the size of its largest letters while shown.
 function strut(el) {
  for (const p of el.querySelectorAll('p, li')) {
   if (p.dataset.fs == null && p.style.fontSize || p.querySelector('p, li')) continue;
   let most = 0, all = true; const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), see = e => { while (e && e !== p && !e.style.fontSize) e = e.parentElement; const m = e && e !== p && /^([\d.]+)pt$/.exec(e.style.fontSize); if (m) most = Math.max(most, +m[1]); else all = false; }; let n, any = false;
   while ((n = w.nextNode())) if (n.nodeValue.trim()) { any = true; see(n.parentElement); } if (!any) { const s = p.querySelector('br'); if (s) see(s.parentElement); else all = false; }
   if (!all || !most || most >= 18) continue; if (p.dataset.fs == null) p.dataset.fs = p.getAttribute('style') || ''; p.style.fontSize = most + 'pt';
  }
 }
 // the html to keep: without what strut() added or browser-leaked tiny letter-spacing
 function plainHtml(el) {
  if (!el.querySelector('[data-fs], [style*="letter-spacing"]')) return el.innerHTML;
  const c = el.cloneNode(true), norm = s => { const t = document.createElement('p'); t.style.cssText = s; return t.style.cssText; };
  c.querySelectorAll('[data-fs]').forEach(p => { const was = p.dataset.fs; delete p.dataset.fs; p.style.fontSize = ''; const now = p.style.cssText; if (now === norm(was)) { if (was) p.setAttribute('style', was); else p.removeAttribute('style'); } else if (!now) p.removeAttribute('style'); });
  c.querySelectorAll('[style*="letter-spacing"]').forEach(sp => {
   const v = sp.style && sp.style.letterSpacing; if (!v) return;
   const pt = root.WXml && root.WXml.toPt(v);
   if (v === 'normal' || (pt != null && Math.abs(pt) < 0.15)) {
    sp.style.removeProperty('letter-spacing');
    if (!sp.getAttribute('style')) { sp.removeAttribute('style'); if (sp.tagName === 'SPAN' && !sp.attributes.length) sp.replaceWith(...sp.childNodes); }
   }
  });
  return c.innerHTML;
 }
 const LINES = { solid: 'solid', dash: 'dashed', dot: 'dotted' };
 function itemNode(it, editable) {
  const el = h('div.sl-item.t-' + it.type + (it.shape ? '.s-' + it.shape : '') + (it.hidden ? '.is-hidden' : ''), { 'data-id': it.id });
  placeNode(el, it);
  if (it.hidden && !editable) { el.style.display = 'none'; return el; }
  if (it.opacity != null && it.opacity < 1) el.style.opacity = String(it.opacity);
  if (it.shadow) el.style.filter = 'drop-shadow(0 4px 10px rgba(0,0,0,0.22))';
  if (it.type === 'image') {
   const im = h('img', { src: it.src, alt: '', draggable: 'false' });
   if (it.radius > 0) { im.style.borderRadius = it.radius + 'px'; el.style.borderRadius = it.radius + 'px'; }
   if (it.stroke) { el.style.border = penOf(it) + 'px ' + (LINES[it.strokeDash] || 'solid') + ' #' + it.stroke; el.style.overflow = 'hidden'; }
   el.append(im);
  }
  if (it.type === 'chart') {
   if (root.WCharts) {
    const cb = chartBookOf(it.chart);
    const chCfg = Object.assign({ type: 'col', title: '', legend: true }, it.chart || {}, { range: cb.range, w: Math.max(220, Math.round(it.w)), h: Math.max(160, Math.round(it.h)) });
    el.innerHTML = root.WCharts.renderSvg(chCfg, cb.book, 0, false);
   } else if (it.src) {
    el.append(h('img', { src: it.src, alt: WT('차트'), draggable: 'false' }));
   }
  }
  if (it.type === 'text') { if (it.fill) el.style.background = '#' + it.fill; if (it.stroke) { el.style.outline = penOf(it) + 'px ' + LINES[it.strokeDash || 'solid'] + ' #' + it.stroke; el.style.outlineOffset = '-1px'; } }
  if (it.type === 'shape') el.innerHTML = shapeSvg(it, it.w, it.h);
  if (it.type === 'table') {
   const tbl = h('table.sl-tbl', { style: { fontSize: WPaper.SLIDE.table + 'pt' } });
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
   strut(tbl); el.append(tbl);
  } else if (it.type !== 'image' && it.type !== 'chart' && it.shape !== 'line' && it.shape !== 'connector') {
   const tx = h('div.tx', { html: it.html || '' }); strut(tx);
   tx.style.justifyContent = it.valign === 'middle' || (it.type === 'shape' && !it.valign) ? 'center' : it.valign === 'bottom' ? 'flex-end' : 'flex-start';
   if (editable && !tx.textContent.trim() && it.placeholder) tx.dataset.ph = it.placeholder === 'title' ? WT('제목을 추가하려면 클릭하세요') : it.placeholder === 'subtitle' ? WT('부제목을 추가하려면 클릭하세요') : WT('텍스트를 추가하려면 클릭하세요');
   el.append(tx);
  }
  if (editable && it.link) el.append(h('span.sl-link', { html: icon('link'), 'data-tip': WT('링크 있음') }));
  return el;
 }
 function placeNode(el, it) {
  Object.assign(el.style, { left: it.x + 'px', top: it.y + 'px', width: Math.max(1, it.w) + 'px', height: Math.max(1, it.h) + 'px', transform: it.rot ? 'rotate(' + it.rot + 'deg)' : '' });
 }
 function slideNode(slide, size, editable) {
  const el = h('div.sl-slide', { style: { width: size.w + 'px', height: size.h + 'px', background: slide.bg ? '#' + slide.bg : root.WPaper.INK.white } });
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
   this.size = Object.assign({}, root.WPaper.DECK, model.size || {});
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
   this.strip = h('nav.sl-strip', { 'aria-label': WT('슬라이드 목록') });
   this.stage = h('div.sl-stage');
   this.holder = h('div.sl-holder');
   this.stage.append(this.holder);
   this.notes = h('textarea.sl-notes', { placeholder: WT('발표자 노트를 입력하세요'), 'aria-label': WT('발표자 노트') });
   this.notesWrap = h('div.sl-noteswrap', { hidden: !this.showNotes }, this.notes);
   this.sorter = h('div.sl-sorter', { hidden: true });
   this.side = h('aside.side.sl-side', { hidden: true });
   body.append(this.strip, h('div.sl-center', null, this.stage, this.sorter, this.notesWrap), this.side);
   this.notes.addEventListener('input', () => { this.slide.notes = this.notes.value; this.ctx.changed(); this.snapLater(); });
   this.bind();
   this.snapshot(true);
   for (const s of this.slides) for (const it of s.items) if (it.type === 'chart' && !it.src) this.cacheChartPng(it);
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
   x.newSlide = this.tb('new_slide', WT('새 슬라이드'), (e, b) => this.layoutMenu(b), 'Ctrl+M');
   x.undo = this.tb('undo', WT('실행 취소'), () => this.undo(), 'Ctrl+Z');
   x.redo = this.tb('redo', WT('다시 실행'), () => this.redo(), 'Ctrl+Y');
   x.print = this.tb('print', WT('인쇄'), () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true })), 'Ctrl+P');
   x.zoom = this.sel_(WT('맞춤'), 64, b => menu(b, ['fit', 50, 75, 100, 150, 200].map(z => ({ label: z === 'fit' ? WT('맞춤') : z + '%', check: this.zoom === z, value: z }))).then(v => { if (v != null) { this.zoom = v; this.fit(); } }));
   x.zoom.classList.add('tb-zoom');
   x.text = this.tb('text_box', WT('텍스트 상자'), () => this.addText());
   x.image = this.tb('image', WT('이미지 삽입'), () => this.addImage());
   x.table = this.tb('table', WT('표 삽입'), () => this.addTable());
   x.chart = this.tb('chart', WT('차트 삽입'), () => this.addChart());
   x.shape = this.tb('shapes', WT('도형'), (e, b) => menu(b, SHAPES.map(([k, l]) => ({ label: l, value: k }))).then(k => k && this.addShape(k)));
   x.line = this.tb('line', WT('선'), () => this.addShape('line'));
   x.sorter = this.tb('sorter', WT('슬라이드 여러 장 보기'), () => this.toggleSorter());
   x.grid = this.tb('grid_on', WT('정렬 눈금선'), () => this.toggleGrid());
   x.layersBtn = this.tb('layers_list', WT('개체 목록'), () => this.layersPanel());
   // text formatting (shown while a text box is being edited or selected)
   x.font = this.sel_('맑은 고딕', 96, b => menu(b, FONTS.map(f => ({ label: f, style: 'font-family:"' + f + '"', value: f }))).then(f => f && this.textCmd('fontName', f)));
   x.size = this.sel_('18', 44, b => menu(b, SIZES.map(s => ({ label: String(s), value: s }))).then(s => s && this.textSize(s)));
   x.bold = this.tb('bold', WT('굵게'), () => this.textCmd('bold'), 'Ctrl+B');
   x.italic = this.tb('italic', WT('기울임꼴'), () => this.textCmd('italic'), 'Ctrl+I');
   x.underline = this.tb('underline', WT('밑줄'), () => this.textCmd('underline'), 'Ctrl+U');
   x.color = this.tb('text_color', WT('글자 색'), (e, b) => { const r = this.saveRange(); colorPicker(b, '').then(c => { if (c != null) { this.restoreRange(r); this.textCmd('foreColor', c || root.WPaper.INK.black); } }); });
   x.color.classList.add('swatch-ic');
   x.align = this.tb('align_left', WT('정렬'), (e, b) => menu(b, [['justifyLeft', WT('왼쪽'), 'align_left'], ['justifyCenter', WT('가운데'), 'align_center'], ['justifyRight', WT('오른쪽'), 'align_right'], ['justifyFull', WT('양쪽'), 'align_justify']].map(([c, l, i]) => ({ label: l, icon: i, value: c }))).then(c => c && this.textCmd(c)));
   x.valign = this.tb('valign', WT('세로 맞춤'), (e, b) => menu(b, [['top', WT('위')], ['middle', WT('가운데')], ['bottom', WT('아래')]].map(([v, l]) => ({ label: l, value: v }))).then(v => v && this.setProp('valign', v)));
   x.bullets = this.tb('list_bullet', WT('글머리 기호'), () => this.textCmd('insertUnorderedList'));
   x.numbers = this.tb('list_number', WT('번호 매기기'), () => this.textCmd('insertOrderedList'));
   // object
   x.fill = this.tb('fill', WT('채우기 색상'), (e, b) => colorPicker(b, '', { none: WT('투명') }).then(c => { if (c != null) this.setProp('fill', c ? c.replace('#', '').toUpperCase() : ''); }));
   x.fill.classList.add('swatch-ic');
   x.stroke = this.tb('borders', WT('테두리 색상'), (e, b) => colorPicker(b, '', { none: WT('없음') }).then(c => { if (c != null) this.setProp('stroke', c ? c.replace('#', '').toUpperCase() : ''); }));
   x.arrange = this.tb('layers', WT('정렬'), (e, b) => menu(b, this.arrangeItems()));
   x.del = this.tb('delete', WT('삭제'), () => this.deleteItems(), 'Delete');
   // slide
   x.styleBtn = this.tb('palette', WT('도형 스타일'), () => this.stylePanel());
   x.animBtn = this.tb('animate', WT('애니메이션'), () => this.animPanel());
   x.bg = button(WT('배경'), { kind: 'text xs', onclick: () => this.backgroundPanel() });
   x.theme = button(WT('테마'), { kind: 'text xs', onclick: () => this.themePanel() });
   x.trans = button(WT('전환'), { kind: 'text xs', onclick: () => this.transitionPanel() });
   x.groupText = h('span.tb-group', null, sep(), x.font, sep(), x.size, sep(), x.bold, x.italic, x.underline, x.color, sep(), x.align, x.valign, x.bullets, x.numbers);
   x.groupObj = h('span.tb-group', null, sep(), x.fill, x.stroke, x.styleBtn, x.animBtn, x.arrange, x.del);
   x.groupSlide = h('span.tb-group', null, sep(), x.bg, x.theme, x.trans);
   t.append(x.newSlide, x.undo, x.redo, x.print, sep(), x.zoom, x.sorter, x.grid, x.layersBtn, sep(), x.text, x.image, x.table, x.chart, x.shape, x.line, x.groupText, x.groupObj, x.groupSlide);
   const present = button(WT('슬라이드쇼'), { kind: 'tonal xs', icon: 'play', onclick: () => this.present(this.cur) });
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
   if (this.onSlideDrawn) this.onSlideDrawn();
   const strip = this.strip;
   strip.innerHTML = '';
   const SEC = root.WSections; SEC.norm(this.slides);
   this.slides.forEach((s, i) => {
    if (typeof s.section === 'string') strip.append(SEC.head(this, i));
    const thumb = h('div.sl-thumb');
    const card = h('button.sl-card' + (i === this.cur ? '.on' : '') + (s.skip ? '.skip' : ''), { type: 'button', draggable: 'true', 'aria-label': WT('{0}번 슬라이드', i + 1) }, h('span.num', { text: String(i + 1) }), thumb);
    const mini = slideNode(s, this.size, false);
    thumb.append(mini);
    requestAnimationFrame(() => this.scaleThumb(thumb));
    card.addEventListener('click', () => this.go(i));
    card.addEventListener('contextmenu', e => { e.preventDefault(); this.go(i); menu({ x: e.clientX, y: e.clientY }, this.slideItems()); });
    card.addEventListener('dragstart', e => { this.dragFrom = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-slide', String(i)); });
    card.addEventListener('dragover', e => { if (this.dragFrom == null) return; e.preventDefault(); const r = card.getBoundingClientRect(); card.classList.toggle('drop-before', e.clientY < r.top + r.height / 2); card.classList.toggle('drop-after', e.clientY >= r.top + r.height / 2); });
    card.addEventListener('dragleave', () => card.classList.remove('drop-before', 'drop-after'));
    card.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); const after = card.classList.contains('drop-after'); card.classList.remove('drop-before', 'drop-after'); const from = this.dragFrom; this.dragFrom = null; if (from == null || from === i) return; const join = !after && typeof s.section === 'string'; let to = i + (after ? 1 : 0); if (from < to) to--; if (to !== from || join) this.moveSlide(from, to, join); });
    card.addEventListener('dragend', () => { this.dragFrom = null; });
    card.hidden = SEC.hidden(this, i);
    strip.append(card);
   });
   const add = h('button.sl-add.sl', { type: 'button', 'aria-label': WT('새 슬라이드'), html: icon('add') });
   add.addEventListener('click', () => this.addSlide(this.cur === 0 && this.slides.length === 1 ? 'body' : (this.slide.layout || 'body')));
   strip.append(add);
   const on = strip.querySelector('.sl-card.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  }
  updateThumb(i) {
   if (this.onSlideDrawn) this.onSlideDrawn();
   i = i == null ? this.cur : i;
   const card = this.strip.querySelectorAll('.sl-card')[i]; if (!card) return;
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
   this.tbEls.zoom.set(this.zoom === 'fit' ? WT('맞춤') : this.zoom + '%');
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
  // slide numbers follow the slides when they are moved, added or removed
  renumber() {
   let n = 0;
   this.slides.forEach((s, i) => { for (const it of s.items) { if (it.role !== 'slideNumber') continue; const to = String(it.html || '').replace(/>(\s*)\d+(\s*)</, '>$1' + (i + 1) + '$2<'); if (to !== it.html) { it.html = to; n++; if (i === this.cur && this.editingItem !== it) this.refreshItem(it); } } });
   return n;
  }
  changed(full) {
   if (this.renumber()) full = true;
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
  undo() {
   // a text box that is still empty has nothing to undo inside it, so undo takes the box away
   if (this.editingEl) { if (!this.editingEl.textContent.trim() && !this.editingItem.placeholder) this.stopEdit(); else document.execCommand('undo'); return; }
   clearTimeout(this.snapT); this.snapshot(); if (this.history.length < 2) return; this.future.push(this.history.pop()); this.restore(this.history[this.history.length - 1]); }
  redo() { if (this.editingEl) { document.execCommand('redo'); return; } const s = this.future.pop(); if (!s) return; this.history.push(s); this.restore(s); }

  // ---------- slides ----------
  go(i) {
   if (i < 0 || i >= this.slides.length) return;
   if (this.editingEl) this.stopEdit();
   const prev = this.cur;
   this.cur = i; this.selected.clear(); root.WSections.reveal(this, i);
   this.strip.querySelectorAll('.sl-card').forEach((c, k) => c.classList.toggle('on', k === i));
   const on = this.strip.querySelector('.sl-card.on'); if (on) on.scrollIntoView({ block: 'nearest' });
   this.renderSlide();
   if (prev !== i && this.onSlideDrawn) this.onSlideDrawn();
   if (prev !== i) root.WMotion.animate(this.slideEl, [{ opacity: .4 }, { opacity: 1 }], 'fast-effects');
  }
  layoutMenu(anchor) {
   menu(anchor, [{ header: WT('레이아웃') },
    { label: WT('제목'), value: 'title' }, { label: WT('제목 및 본문'), value: 'body' }, { label: WT('제목만'), value: 'titleOnly' }, { label: WT('두 열'), value: 'two' }, { label: WT('비교'), value: 'compare' }, { label: WT('글과 그림'), value: 'picture' }, { label: WT('구역 제목'), value: 'section' }, { label: WT('빈 슬라이드'), value: 'blank' }]).then(v => v && this.addSlide(v));
  }
  layout(kind) {
   const more = root.WSlideLayout.boxes(this, kind); if (more) return more;
   const W = this.size.w, H = this.size.h, m = Math.round(W * 0.07);
   const t = (x, y, w, hh, html, ph) => ({ id: uid(), type: 'text', x, y, w, h: hh, html, placeholder: ph });
   if (kind === 'title') return [t(m, H * 0.3, W - 2 * m, H * 0.22, '<p style="text-align:center"><span style="font-size:40pt"></span></p>', 'title'), t(m, H * 0.55, W - 2 * m, H * 0.12, '<p style="text-align:center"><span style="font-size:20pt;color:' + root.WPaper.INK.sub + '"></span></p>', 'subtitle')];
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
  duplicateSlide() { const c = clone(this.slide); c.id = uid(); delete c.section; c.items.forEach(i => i.id = uid()); this.slides.splice(this.cur + 1, 0, c); this.cur++; this.renderStrip(); this.renderSlide(); this.changed(true); }
  deleteSlide() {
   if (this.slides.length < 2) { this.slides[0].items = []; this.renderStrip(); this.renderSlide(); this.changed(true); return; }
   root.WSections.leave(this.slides, this.cur); this.slides.splice(this.cur, 1);
   this.cur = Math.min(this.cur, this.slides.length - 1);
   this.selected.clear(); this.renderStrip(); this.renderSlide(); this.changed(true);
  }
  // join: the slide becomes the first of the section it is dropped in front of
  moveSlide(from, to, join) { const S = root.WSections; S.leave(this.slides, from); const [s] = this.slides.splice(from, 1); this.slides.splice(to, 0, s); if (join || to === 0) S.enter(this.slides, to); S.norm(this.slides); this.cur = to; this.renderStrip(); this.renderSlide(); this.changed(true); }
  slideItems() {
   return [
    { label: WT('새 슬라이드'), icon: 'new_slide', key: 'Ctrl+M', run: () => this.addSlide('body') },
    { label: WT('슬라이드 복제'), icon: 'duplicate', run: () => this.duplicateSlide() },
    { label: WT('레이아웃 바꾸기…'), icon: 'grid_view', run: () => root.WSlideLayout.open(this) },
    { label: WT('긴 슬라이드 나누기…'), icon: 'page_break', run: () => root.WSlideSplit.open(this) },
    { label: WT('슬라이드 삭제'), icon: 'delete', run: () => this.deleteSlide() },
    { label: this.slide.skip ? WT('슬라이드 건너뛰기 해제') : WT('슬라이드 건너뛰기'), icon: 'eye', run: () => { this.slide.skip = !this.slide.skip || undefined; if (!this.slide.skip) delete this.slide.skip; this.renderStrip(); this.changed(); } },
    '-',
    { label: WT('위로 이동'), icon: 'move_up', disabled: this.cur === 0, run: () => this.moveSlide(this.cur, this.cur - 1) },
    { label: WT('아래로 이동'), icon: 'move_down', disabled: this.cur === this.slides.length - 1, run: () => this.moveSlide(this.cur, this.cur + 1) },
    { label: WT('구역'), icon: 'layers_list', sub: () => root.WSections.items(this, this.cur) },
    '-',
    { label: WT('배경 변경…'), icon: 'palette', run: () => this.backgroundPanel() },
    { label: WT('전환…'), icon: 'transition', run: () => this.transitionPanel() }];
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
  async cropImage(it) {
   const r = await root.WCrop.open(it.src); if (!r || !this.slide.items.includes(it)) return;
   it.src = r.src; it.x += it.w * r.x; it.y += it.h * r.y; it.w *= r.w; it.h *= r.h;
   this.renderSlide(); this.selected = new Set([it.id]); this.drawSelection(); this.changed();
  }
  addTable() {
   const W = this.size.w, H = this.size.h;
   const rows = [
    [{ html: WT('<p><b>항목</b></p>'), bg: 'E8F0FE' }, { html: WT('<p><b>1분기</b></p>'), bg: 'E8F0FE' }, { html: WT('<p><b>2분기</b></p>'), bg: 'E8F0FE' }],
    [{ html: WT('<p>매출</p>') }, { html: '<p>120</p>' }, { html: '<p>145</p>' }],
    [{ html: WT('<p>비용</p>') }, { html: '<p>80</p>' }, { html: '<p>92</p>' }]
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
    const img = await this.ctx.host.call('pickImage', {}).catch(e => { this.ctx.app.errorDialog(WT('이미지를 넣지 못했습니다'), e); return null; });
    if (!img || !img.data) return;
    const mime = root.WFormats.mimeOf(root.WFormats.extOf(img.name));
    src = 'data:' + mime + ';base64,' + img.data;
   }
   const p = new Image();
   p.onload = () => {
    const W = this.size.w, H = this.size.h;
    const k = Math.min(1, W * 0.6 / p.naturalWidth, H * 0.6 / p.naturalHeight);
    const w = Math.round(p.naturalWidth * k), hh = Math.round(p.naturalHeight * k);
    this.addItem({ id: uid(), type: 'image', x: Math.round((W - w) / 2), y: Math.round((H - hh) / 2), w, h: hh, src });
   };
   p.onerror = () => snackbar(WT('이미지를 읽지 못했습니다.'));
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
  // look of a box: fill, line, effects and the style of its first letters
  copyFormat() {
   const it = this.items()[0]; if (!it) return;
   const f = { box: {} };
   for (const k of ['fill', 'stroke', 'strokeW', 'strokeDash', 'opacity', 'shadow', 'radius', 'valign']) if (it[k] !== undefined) f.box[k] = it[k];
   const node = this.nodeOf(it.id), w = node && node.querySelector('.tx') && document.createTreeWalker(node.querySelector('.tx'), NodeFilter.SHOW_TEXT);
   let n; while (w && (n = w.nextNode()) && !n.nodeValue.trim());
   if (n) {
    const cs = getComputedStyle(n.parentElement), line = [];
    for (let e = n.parentElement; e && !e.classList.contains('tx'); e = e.parentElement) line.push(getComputedStyle(e).textDecorationLine);
    f.text = { 'font-size': Math.round(parseFloat(cs.fontSize) * .75 * 10) / 10 + 'pt', color: cs.color, 'font-family': cs.fontFamily, bold: +cs.fontWeight >= 600, italic: cs.fontStyle === 'italic', underline: line.some(x => /underline/.test(x)), strike: line.some(x => /line-through/.test(x)) };
    f.align = cs.textAlign;
   }
   this.formatClip = f;
   snackbar(WT('서식을 복사했습니다. 다른 개체를 고르고 Ctrl+Shift+V를 누르세요.'));
  }
  pasteFormat() {
   const f = this.formatClip, sel = this.items(); if (!f || !sel.length) return;
   for (const it of sel) {
    if (it.type === 'table' || it.type === 'chart') continue;
    const line = it.shape === 'line' || it.shape === 'connector';
    for (const k of ['fill', 'stroke', 'strokeW', 'strokeDash', 'opacity', 'shadow', 'radius', 'valign']) {
     if ((k === 'fill' || k === 'valign') && (line || it.type === 'image') || k === 'stroke' && line && !f.box.stroke) continue;
     if (f.box[k] !== undefined) it[k] = f.box[k]; else delete it[k];
    }
    if (f.text && it.html) {
     const t = document.createElement('div'); t.innerHTML = it.html;
     t.querySelectorAll('b, strong, i, em, u, s, strike, font, span').forEach(x => x.replaceWith(...x.childNodes));
     t.normalize();
     const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT), nodes = []; let n; while ((n = w.nextNode())) if (n.nodeValue.trim()) nodes.push(n);
     for (const x of nodes) {
      const s = document.createElement('span'); for (const k of ['font-size', 'color', 'font-family']) s.style.setProperty(k, f.text[k]);
      let top = s; for (const [on, tag] of [['bold', 'b'], ['italic', 'i'], ['underline', 'u'], ['strike', 's']]) if (f.text[on]) { const e = document.createElement(tag); top.append(e); top = e; }
      x.replaceWith(s); top.append(x);
     }
     t.querySelectorAll('p, li').forEach(p => { p.style.textAlign = f.align === 'start' ? '' : f.align; if (!p.getAttribute('style')) p.removeAttribute('style'); });
     it.html = t.innerHTML;
    }
   }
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
    { label: WT('그룹화'), icon: 'group', key: 'Ctrl+G', disabled: sel.length < 2, run: () => this.groupSelected() },
    { label: WT('그룹 해제'), icon: 'ungroup', key: 'Ctrl+Shift+G', disabled: !hasGroup, run: () => this.ungroupSelected() }, '-',
    { label: WT('맨 앞으로 가져오기'), icon: 'bring_front', key: 'Ctrl+Shift+↑', run: z((rest, s) => rest.concat(s)) },
    { label: WT('앞으로 가져오기'), icon: 'move_up', key: 'Ctrl+↑', run: nudge(1) },
    { label: WT('뒤로 보내기'), icon: 'move_down', key: 'Ctrl+↓', run: nudge(-1) },
    { label: WT('맨 뒤로 보내기'), icon: 'send_back', key: 'Ctrl+Shift+↓', run: z((rest, s) => s.concat(rest)) },
    '-',
    { label: WT('슬라이드 가로 가운데'), icon: 'align_center', run: alignTo('cx') },
    { label: WT('슬라이드 세로 가운데'), icon: 'valign', run: alignTo('cy') },
    { label: WT('선택 맞춤'), sub: () => [[WT('왼쪽'), 'l'], [WT('가운데'), 'c'], [WT('오른쪽'), 'r'], [WT('위'), 't'], [WT('중간'), 'm'], [WT('아래'), 'b']].map(([l, k]) => ({ label: l, disabled: sel.length < 2, run: alignSel(k) })) },
    { label: WT('균등 배치'), sub: () => [{ label: WT('가로 균등 배치'), disabled: sel.length < 3, run: distribute('h') }, { label: WT('세로 균등 배치'), disabled: sel.length < 3, run: distribute('v') }] },
    '-',
    { label: WT('회전 초기화'), icon: 'rotate', disabled: !sel.some(i => i.rot), run: () => { sel.forEach(i => { delete i.rot; this.refreshItem(i); }); this.drawSelection(); this.changed(); } }];
  }
  groupSelected() {
   const sel = this.items(); if (sel.length < 2) return;
   const gid = 'g' + uid();
   sel.forEach(i => i.groupId = gid);
   this.changed(); snackbar(WT('{0}개 개체를 그룹으로 묶었습니다.', sel.length));
  }
  ungroupSelected() {
   const sel = this.items(); if (!sel.length) return;
   sel.forEach(i => delete i.groupId);
   this.changed(); snackbar(WT('그룹을 해제했습니다.'));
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
   tx.addEventListener('input', this.onTextInput = () => { it.html = plainHtml(tx); this.ctx.changed(); this.snapLater(); clearTimeout(this.thumbT); this.thumbT = setTimeout(() => this.updateThumb(), 400); });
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
   it.html = plainHtml(tx);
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
    it.html = plainHtml(tx);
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
    const nd = this.nodeOf(it.id), tx = nd && nd.querySelector('.tx'); if (!tx) continue; // charts and tables have no text of their own
    tx.contentEditable = 'true'; tx.focus();
    const r = document.createRange(); r.selectNodeContents(tx); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    apply(tx); s.removeAllRanges(); tx.contentEditable = 'false'; it.html = plainHtml(tx);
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
   this.onFindKey = e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && /^(f|h)$/i.test(e.key) && !this.presenting) { e.preventDefault(); this.openFind(); } };
   document.addEventListener('keydown', this.onFindKey);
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
   else if (/^Arrow(Up|Down)$/.test(k) && mod && sel.length) { e.preventDefault(); const key = 'Ctrl+' + (e.shiftKey ? 'Shift+' : '') + (k === 'ArrowUp' ? '↑' : '↓'); this.arrangeItems().find(i => i.key === key).run(); }
   else if ((k === 'PageDown' || (k === 'ArrowDown' && !sel.length)) && !mod) { e.preventDefault(); this.go(this.cur + 1); }
   else if ((k === 'PageUp' || (k === 'ArrowUp' && !sel.length)) && !mod) { e.preventDefault(); this.go(this.cur - 1); }
   else if (k === 'Enter' && sel.length === 1 && sel[0].type !== 'image' && sel[0].shape !== 'line') { e.preventDefault(); this.startEdit(sel[0]); }
   else if (k === 'Escape' && sel.length) { this.selected.clear(); this.drawSelection(); this.syncToolbar(); }
   else if (mod && e.shiftKey && k.toLowerCase() === 'c' && sel.length) { e.preventDefault(); this.copyFormat(); }
   else if (mod && e.shiftKey && k.toLowerCase() === 'v' && sel.length && this.formatClip) { e.preventDefault(); this.pasteFormat(); }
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
   const tableExtra = (sel.length === 1 && sel[0].type === 'table' && td) ? ['-', { label: WT('표 편집'), icon: 'table', sub: () => this.tableContextItems(sel[0], td) }] : [];
   const chartExtra = (sel.length === 1 && sel[0].type === 'chart') ? ['-', { label: WT('차트 데이터 편집…'), icon: 'chart', run: () => this.editChartData(sel[0]) }] : [];
   const imgExtra = sel.length === 1 && sel[0].type === 'image' ? ['-', sel[0].qr ? { label: WT('QR 코드 고치기…'), icon: 'grid_view', run: () => root.WQrCode.slides(this, sel[0]) } : { label: WT('이미지 자르기…'), icon: 'crop', run: () => this.cropImage(sel[0]) }] : [];
   const diaExtra = sel.length && sel[0].dia ? ['-', { label: WT('도해 고치기…'), icon: 'shapes', run: () => root.WDiagrams.open(this) }] : [];
   const items = sel.length ? [
    { label: WT('잘라내기'), icon: 'cut', key: 'Ctrl+X', run: () => { this.clip = clone(sel); this.deleteItems(); } },
    { label: WT('복사'), icon: 'copy', key: 'Ctrl+C', run: () => { this.clip = clone(sel); } },
    { label: WT('붙여넣기'), icon: 'paste', key: 'Ctrl+V', disabled: !this.clip, run: () => { const copies = this.clip.map(i => Object.assign(clone(i), { id: uid(), x: i.x + 16, y: i.y + 16 })); this.clip = copies; this.slide.items.push(...copies); this.selected = new Set(copies.map(c => c.id)); this.renderSlide(); this.changed(); } },
    { label: WT('복제'), icon: 'duplicate', key: 'Ctrl+D', run: () => this.duplicateItems() },
    { label: WT('서식 복사'), icon: 'paint', key: 'Ctrl+Shift+C', run: () => this.copyFormat() },
    { label: WT('서식 붙여넣기'), icon: 'paint', key: 'Ctrl+Shift+V', disabled: !this.formatClip, run: () => this.pasteFormat() },
    { label: WT('삭제'), icon: 'delete', key: 'Delete', run: () => this.deleteItems() }, '-',
    { label: sel[0].link ? WT('링크 고치기…') : WT('링크 걸기…'), icon: 'link', run: () => root.WSlideLink.open(this) },
    { label: WT('정렬'), icon: 'layers', sub: () => this.arrangeItems() }].concat(tableExtra, chartExtra, imgExtra, diaExtra) : [
    { label: WT('붙여넣기'), icon: 'paste', key: 'Ctrl+V', disabled: !this.clip, run: () => { const copies = this.clip.map(i => Object.assign(clone(i), { id: uid() })); this.slide.items.push(...copies); this.selected = new Set(copies.map(c => c.id)); this.renderSlide(); this.changed(); } }, '-'].concat(this.slideItems());
   menu({ x: e.clientX, y: e.clientY }, items);
  }

  // ---------- side panels ----------
  panel(title, content) {
   const p = this.side;
   p.hidden = false; p.innerHTML = '';
   p.append(h('header', null, h('h3', { text: title }), iconButton('close', WT('닫기'), () => { p.hidden = true; this.fit(); })), h('div.scroll', null, content));
   root.WMotion.animate(p, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
   setTimeout(() => this.fit(), 0);
  }
  startTableEdit(it, td) {
   this.stopEdit();
   td.contentEditable = 'true';
   td.focus();
   const r = +td.dataset.r, c = +td.dataset.c;
   const save = () => { if (it.rows && it.rows[r] && it.rows[r][c]) it.rows[r][c].html = plainHtml(td); this.ctx.changed(); this.snapLater(); };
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
   const sw = h('input', { type: 'range', min: '0.5', max: '8', step: '0.5', value: String(it.strokeW || root.WPaper.SLIDE.line) });
   sw.oninput = () => { sel.forEach(x => { x.strokeW = +sw.value; this.refreshItem(x); }); this.changed(); };
   const dash = h('select', null, [['solid', WT('실선')], ['dash', WT('파선')], ['dot', WT('점선')]].map(([v, l]) => h('option', { value: v, text: l, selected: (it.strokeDash || 'solid') === v || null })));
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
    h('div.field', null, h('label', { text: WT('모서리 둥글기 (이미지)') }), rad),
    h('div.row', null, h('span', { text: WT('테두리 색') }), bdCol),
    h('div.field', null, h('label', { text: WT('선 굵기') }), sw),
    h('div.field', null, h('label', { text: WT('선 종류') }), dash),
    h('div.field', null, h('label', { text: WT('불투명도') }), op),
    h('label.row', null, shd, h('span', { text: WT('그림자 효과') })));
   this.panel(WT('도형·이미지 스타일'), box);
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
   box.append(h('p.t-body-m', { text: WT('선택한 개체가 슬라이드쇼에서 클릭할 때 나타나는 효과입니다.') }), group);
   this.panel(WT('애니메이션'), box);
  }
  themePanel() {
   const box = h('div.sl-themes');
   THEMES.forEach(th => {
    const card = h('button.sl-theme-card', { type: 'button', style: { background: '#' + th.bg, color: '#' + th.fg, borderColor: '#' + th.accent } },
     h('span.dot', { style: { background: '#' + th.accent } }),
     h('span', { text: th.name }));
    card.onclick = () => {
     this.theme = clone(th);
     this.slides.forEach(s => { s.bg = th.bg; delete s.bgImage; readable(s, th); });
     this.renderStrip(); this.renderSlide(); this.changed(true);
     snackbar(WT('‘{0}’ 테마를 적용했습니다.', th.name));
    };
    box.append(card);
   });
   const masterBtn = button(this.editingMaster ? WT('마스터 편집 끝내기') : WT('슬라이드 마스터 편집'), { kind: 'outlined', onclick: () => { this.toggleMaster(); } });
   this.panel(WT('테마 및 마스터'), h('div.stack', { style: { gap: '12px' } }, box, masterBtn));
  }
  toggleMaster() {
   this.editingMaster = !this.editingMaster;
   if (this.editingMaster) snackbar(WT('마스터 모드: 추가/수정한 로고·바닥글을 종료 시 전체 슬라이드에 복제합니다.'));
   else {
    const footer = this.slide.items.filter(it => it.role === 'masterFooter');
    if (footer.length) this.slides.forEach((s, i) => { if (i !== this.cur) { s.items = s.items.filter(x => x.role !== 'masterFooter').concat(clone(footer).map(x => Object.assign(x, { id: uid() }))); } });
    this.renderStrip(); this.changed(true);
   }
   this.themePanel();
  }
  backgroundPanel() {
   const sw = h('div', { style: { display: 'grid', gap: '12px' } });
   const colorBtn = button(WT('색상 선택'), { kind: 'tonal', icon: 'palette' });
   colorBtn.onclick = () => colorPicker(colorBtn, this.slide.bg ? '#' + this.slide.bg : root.WPaper.INK.white).then(c => { if (c != null) { this.slide.bg = c ? c.replace('#', '').toUpperCase() : 'FFFFFF'; this.slideEl.style.background = '#' + this.slide.bg; this.changed(); } });
   const imgBtn = button(WT('이미지 선택'), { kind: 'tonal', icon: 'image' });
   imgBtn.onclick = async () => { const img = await this.ctx.host.call('pickImage', {}).catch(e => { this.ctx.app.errorDialog(WT('이미지를 넣지 못했습니다'), e); return null; }); if (!img || !img.data) return; const mime = root.WFormats.mimeOf(root.WFormats.extOf(img.name)); this.slide.bgImage = 'data:' + mime + ';base64,' + img.data; this.renderSlide(); this.changed(); };
   const reset = button(WT('배경 초기화'), { kind: 'text', onclick: () => { this.slide.bg = 'FFFFFF'; delete this.slide.bgImage; this.renderSlide(); this.changed(); } });
   const all = button(WT('모든 슬라이드에 적용'), { kind: 'outlined', onclick: () => { for (const s of this.slides) { s.bg = this.slide.bg; if (this.slide.bgImage) s.bgImage = this.slide.bgImage; else delete s.bgImage; } this.renderStrip(); this.changed(true); snackbar(WT('모든 슬라이드에 배경을 적용했습니다.')); } });
   sw.append(h('p.t-body-m', { text: WT('이 슬라이드의 배경을 바꿉니다. 배경 이미지는 PPTX로 저장할 때 색상으로 바뀔 수 있습니다.') }), colorBtn, imgBtn, reset, all);
   this.panel(WT('배경'), sw);
  }
  transitionPanel() {
   const box = h('div', { style: { display: 'grid', gap: '8px' } });
   const group = h('div.seg');
   TRANSITIONS.forEach(([v, l]) => { const b = h('button.sl', { type: 'button', text: l, 'aria-pressed': String((this.slide.transition || '') === v) }); b.onclick = () => { this.slide.transition = v; group.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); this.changed(); if (v) this.previewTransition(); }; group.append(b); });
   const secs = h('input', { type: 'number', min: '0', max: '3600', step: '1', value: this.slide.advance || '', placeholder: WT('사용 안 함'), 'aria-label': WT('자동으로 넘기기 (초)') });
   secs.oninput = () => { const v = Math.min(3600, Math.max(0, +secs.value || 0)); if (v) this.slide.advance = v; else delete this.slide.advance; this.ctx.changed(); this.snapLater(); };
   box.append(h('p.t-body-m', { text: WT('이 슬라이드가 나타날 때의 효과입니다.') }), group,
    h('div.field', null, h('label', { text: WT('자동으로 넘기기 (초)') }), secs),
    button(WT('모든 슬라이드에 적용'), { kind: 'outlined', onclick: () => { this.slides.forEach(s => { s.transition = this.slide.transition || ''; if (this.slide.advance) s.advance = this.slide.advance; else delete s.advance; }); this.changed(); snackbar(WT('모든 슬라이드에 전환 효과와 자동 넘기기를 적용했습니다.')); } }),
    button(WT('재생'), { kind: 'text', icon: 'play', onclick: () => this.previewTransition() }));
   this.panel(WT('슬라이드 전환'), box);
  }
  previewTransition() { const t = this.slide.transition; if (t) transitionIn(this.slideEl, t, false); }

  // ---------- present ----------
  present(start, loop, rehearse, only) {
   if (this.editingEl) this.stopEdit();
   const order = this.slides.map((s, i) => i).filter(i => !this.slides[i].skip && (!only || only(i)));
   if (!order.length) { snackbar(WT('건너뛰지 않는 슬라이드가 없습니다.')); return; }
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
   let paused = false;
   const auto = !rehearse && (loop || this.slides.some(s => s.advance));
   const times = {}; let since = 0; // rehearsal: seconds spent on each slide
   const lap = () => { if (!rehearse || paused) return; const now = performance.now(), i = order[pos]; if (since && !frame.querySelector('.sl-end')) times[i] = (times[i] || 0) + (now - since) / 1000; since = now; };
   const waits = () => { if (rehearse) return 0; const s = this.slides[order[pos]], left = (s.items.filter(i => i.anim && !i.hidden).length + 1); return (s.advance || (loop ? 5 : 0)) / left; };
   const timerIv = setInterval(() => { if (rehearse && paused) return; tSec++; slideSec++; if (reh) rehT.textContent = WT('{0} · 전체 {1}', fmtT(slideSec), fmtT(tSec)); const w = waits(); if (w && !paused && !black && !tool && !kit.busy() && !frame.querySelector('.sl-end') && slideSec >= Math.max(1, Math.round(w * (animIdx + 1)))) step(1); timerEl.textContent = fmtT(tSec); sTimerEl.textContent = fmtT(slideSec); }, 1000);
   const autoBtn = auto ? iconButton('pause', WT('자동 넘기기 멈춤 (S)'), () => pause(), 'sm') : null;
   const rehT = h('span', { text: WT('00:00 · 전체 00:00') }), rehB = rehearse ? iconButton('pause', WT('연습 멈춤 (S)'), () => pause(), 'sm') : null, reh = rehearse ? h('div.sl-hud.sl-rehearse', { style: { opacity: '1', bottom: 'auto', left: '50%' } }, rehT, rehB) : null;
   const hud = h('div.sl-hud', null,
    iconButton('chevron_left', WT('이전'), () => step(-1)),
    h('span.cnt'),
    iconButton('chevron_right', WT('다음'), () => step(1)),
    autoBtn,
    iconButton('laser', WT('레이저 포인터 (L)'), () => setTool(tool === 'laser' ? '' : 'laser'), 'sm'),
    iconButton('edit', WT('펜 (D)'), () => setTool(tool === 'pen' ? '' : 'pen'), 'sm'),
    iconButton('highlight', WT('형광펜 (H)'), () => setTool(tool === 'hl' ? '' : 'hl'), 'sm'),
    iconButton('undo', WT('마지막 필기 취소 (Z)'), () => undoInk(), 'sm'), iconButton('clear', WT('이 슬라이드의 필기 지우기 (E)'), () => clearInk(), 'sm'),
    iconButton('zoom_in', WT('확대 (+, 마우스 휠)'), () => zoomTo(zm.z >= 4 ? 1 : zm.z * 1.6), 'sm'),
    iconButton('notes', WT('발표자 보기 (V)'), () => togglePresenter(), 'sm'),
    iconButton('history', WT('타이머 (T)'), () => kit.open('time'), 'sm'),
    iconButton('compare', WT('뽑기 (R)'), () => kit.open('lots'), 'sm'),
    iconButton('close', WT('끝내기'), () => end()));
   veil.append(frame, ink, laser, presenter, hud); if (reh) veil.append(reh);
   document.body.append(veil); const kit = root.WShowTools.attach(veil);
   const pause = () => { if (rehearse) { if (!paused) lap(); paused = !paused; since = performance.now(); rehB.innerHTML = icon(paused ? 'play' : 'pause'); rehB.setAttribute('aria-label', paused ? WT('연습 계속 (S)') : WT('연습 멈춤 (S)')); return; } if (!auto) return; paused = !paused; const b = autoBtn; b.innerHTML = icon(paused ? 'play' : 'pause'); b.setAttribute('aria-label', paused ? WT('자동 넘기기 계속 (S)') : WT('자동 넘기기 멈춤 (S)')); b.dataset.tip = b.getAttribute('aria-label'); };
   const setTool = t => {
    tool = t;
    ink.style.pointerEvents = (t === 'pen' || t === 'hl') ? 'auto' : 'none';
    veil.style.cursor = t === 'laser' ? 'none' : (t === 'pen' || t === 'hl') ? 'crosshair' : '';
    laser.hidden = t !== 'laser';
   };
   // what was drawn stays with its slide: strokes in slide units, so they fit any window size
   // a closer look: wheel, two fingers or + and -, moved by dragging
   const zm = { z: 1, x: 0, y: 0 }; let grab = null, moved = false, pinch = null, tx0 = null, black = false;
   const zoomTo = (z, cx, cy) => { z = Math.max(1, Math.min(6, z)); if (z < 1.02) z = 1; if (cx == null) { cx = innerWidth / 2; cy = innerHeight / 2; } const k = z / zm.z; zm.x = cx - (cx - zm.x) * k; zm.y = cy - (cy - zm.y) * k; zm.z = z; place(); };
   const place = () => { zm.x = Math.min(0, Math.max(innerWidth * (1 - zm.z), zm.x)); zm.y = Math.min(0, Math.max(innerHeight * (1 - zm.z), zm.y)); frame.style.transformOrigin = '0 0'; frame.style.transform = zm.z > 1 ? 'translate(' + zm.x + 'px,' + zm.y + 'px) scale(' + zm.z + ')' : ''; veil.classList.toggle('zoomed', zm.z > 1); drawInk(); };
   veil.addEventListener('wheel', e => { if (e.target.closest('.sl-presenter, .sl-hud, .sw-panel') || black || !e.deltaY) return; e.preventDefault(); zoomTo(zm.z * Math.pow(1.0016, -e.deltaY), e.clientX, e.clientY); }, { passive: false });
   veil.addEventListener('pointerdown', e => { moved = false; if (zm.z > 1 && !tool && e.isPrimary && e.button === 0 && !e.target.closest('.sl-hud, .sl-presenter')) grab = [e.clientX, e.clientY, zm.x, zm.y]; });
   veil.addEventListener('pointermove', e => { if (!grab || pinch) return; const dx = e.clientX - grab[0], dy = e.clientY - grab[1]; if (!moved && Math.hypot(dx, dy) < 6) return; moved = true; zm.x = grab[2] + dx; zm.y = grab[3] + dy; place(); });
   for (const n of ['pointerup', 'pointercancel']) veil.addEventListener(n, () => { grab = null; });
   const span = t => [Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
   veil.addEventListener('touchstart', e => { if (e.touches.length === 2) { const s = span(e.touches); pinch = { d: s[0], z: zm.z, x: s[1], y: s[2] }; moved = true; } }, { passive: true });
   veil.addEventListener('touchmove', e => { if (!pinch || e.touches.length !== 2) return; e.preventDefault(); const s = span(e.touches); zm.x += s[1] - pinch.x; zm.y += s[2] - pinch.y; pinch.x = s[1]; pinch.y = s[2]; zoomTo(pinch.z * s[0] / pinch.d, s[1], s[2]); }, { passive: false });
   veil.addEventListener('touchend', e => { if (pinch && !e.touches.length) { pinch = null; tx0 = null; } });
   const strokes = {}, view = () => { const k = Math.min(innerWidth / this.size.w, innerHeight / this.size.h); return [k * zm.z, (innerWidth - this.size.w * k) / 2 * zm.z + zm.x, (innerHeight - this.size.h * k) / 2 * zm.z + zm.y]; };
   const line = st => { const c = ink.getContext('2d'), [k, x, y] = view(); c.beginPath(); st.p.forEach((q, i) => { const a = q[0] * k + x, b = q[1] * k + y; if (i) c.lineTo(a, b); else c.moveTo(a, b); }); if (st.p.length === 1) c.lineTo(st.p[0][0] * k + x + .1, st.p[0][1] * k + y); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = st.hl ? 'rgba(255,235,59,0.42)' : '#E53935'; c.lineWidth = st.w * k; c.stroke(); };
   const drawInk = () => { ink.getContext('2d').clearRect(0, 0, ink.width, ink.height); (strokes[order[pos]] || []).forEach(line); };
   const sizeInk = () => { ink.width = innerWidth; ink.height = innerHeight; drawInk(); };
   const clearInk = () => { delete strokes[order[pos]]; drawInk(); }, undoInk = () => { const l = strokes[order[pos]]; if (l) { l.pop(); drawInk(); } };
   sizeInk();
   ink.addEventListener('pointerdown', e => { if (tool !== 'pen' && tool !== 'hl') return; e.stopPropagation(); if (frame.querySelector('.sl-end')) return; const [k, x, y] = view(); drawing = true; lastPt = { hl: tool === 'hl', w: (tool === 'hl' ? 18 : 3.5) / k, p: [[(e.clientX - x) / k, (e.clientY - y) / k]] }; (strokes[order[pos]] = strokes[order[pos]] || []).push(lastPt); drawInk(); ink.setPointerCapture(e.pointerId); });
   ink.addEventListener('pointermove', e => {
    if (!drawing || !lastPt) return;
    const [k, x, y] = view(); lastPt.p.push([(e.clientX - x) / k, (e.clientY - y) / k]); drawInk();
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
    else nxtWrap.textContent = WT('마지막 슬라이드');
    const resetTimers = button(WT('초기화'), { kind: 'text xs', onclick: () => { tSec = 0; slideSec = 0; timerEl.textContent = '00:00'; sTimerEl.textContent = '00:00'; } });
    presenter.append(
     h('div.sl-prow', null, h('b', { text: WT('발표자 보기') }), resetTimers),
     h('div.sl-timers', null, h('span', { text: WT('전체') }), timerEl, h('span', { text: WT('· 현재 슬라이드') }), sTimerEl),
     h('div.t-label-m.muted', { text: WT('다음 슬라이드') }), nxtWrap,
     h('div.t-label-m.muted', { text: WT('노트') }), h('div.sl-pnotes', { text: s.notes || WT('발표자 노트가 없습니다.') }));
   };
   const togglePresenter = () => { presenterOn = !presenterOn; renderPresenter(); };
   const enterFs = document.documentElement.requestFullscreen ? document.documentElement.requestFullscreen().catch(() => {}) : null;
   this.ctx.host.call('fullscreen', { on: true }).catch(() => {});
   let typed = '';
   const fitShow = el => { const k = Math.min(innerWidth / this.size.w, innerHeight / this.size.h); el.style.transform = 'translate(-50%, -50%) scale(' + k + ')'; };
   const show = (dir) => {
    drawing = false; lastPt = null; zm.z = 1; zm.x = zm.y = 0; place();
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
    let n = pos + d; if (n < 0) return;
    if (loop && n >= order.length) { pos = 0; show(0); return; }
    if (n >= order.length) { if (frame.querySelector('.sl-end')) return end(); lap(); frame.append(h('div.sl-end', { text: rehearse ? WT('연습이 끝났습니다. 클릭하면 걸린 시간을 보여 줍니다.') : WT('슬라이드쇼가 끝났습니다. 클릭하면 나갑니다.') })); return; }
    const endCard = frame.querySelector('.sl-end'); if (endCard) { endCard.remove(); since = performance.now(); if (d < 0) return; }
    lap(); pos = n; show(d);
   };
   const key = e => {
    if (kit.key(e)) return; const k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'n' || (k === 'Enter' && !typed)) { e.preventDefault(); step(1); }
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace' || k === 'p') { e.preventDefault(); step(-1); }
    else if (k === 'Home') { lap(); pos = 0; show(0); } else if (k === 'End') { lap(); pos = order.length - 1; show(0); }
    else if (k === 'Escape') { e.preventDefault(); if (zm.z > 1) zoomTo(1); else end(); }
    else if (k === '+' || k === '=') { e.preventDefault(); zoomTo(zm.z * 1.4); } else if (k === '-') { e.preventDefault(); zoomTo(zm.z / 1.4); }
    else if (k === 'b' || k === '.') { black = !black; veil.classList.toggle('black', black); }
    else if (k.toLowerCase() === 'l') setTool(tool === 'laser' ? '' : 'laser');
    else if (k.toLowerCase() === 'd') setTool(tool === 'pen' ? '' : 'pen');
    else if (k.toLowerCase() === 'h') setTool(tool === 'hl' ? '' : 'hl');
    else if (k.toLowerCase() === 'z') { e.preventDefault(); undoInk(); }
    else if (k.toLowerCase() === 'e') clearInk();
    else if (k.toLowerCase() === 'v') togglePresenter();
    else if (k.toLowerCase() === 's') pause();
    else if (/^\d$/.test(k)) { typed += k; } else if (k === 'Enter' && typed) { const n = Math.min(order.length, Math.max(1, +typed)) - 1; typed = ''; lap(); pos = n; show(0); }
   };
   const click = e => { if (moved) { moved = false; return; } if (e.target.closest('.sl-hud') || e.target.closest('.sl-presenter') || tool === 'pen' || tool === 'hl') return; if (frame.querySelector('.sl-end')) return end(); if (!black && follow(e.target)) return; step(e.clientX < innerWidth * 0.25 ? -1 : 1); };
   const seen = []; // slides left through a link, for "the slide seen last"
   const follow = t => {
    const a = t.closest('.sl-showslide a[href]'), node = t.closest('.sl-showslide .sl-item'), it = node && this.slides[order[pos]].items.find(i => i.id === node.dataset.id), link = a ? a.getAttribute('href') : it && it.link; if (!link || node && node.style.opacity === '0') return false;
    if (link[0] !== '#') { const u = root.WSlideLink.address(link); if (u) this.ctx.host.call('openUrl', { url: u }).catch(() => snackbar(WT('주소를 열지 못했습니다.'))); return true; }
    if (link === '#end') { end(); return true; }
    const id = (/^#slide:(.+)$/.exec(link) || [])[1], n = id ? order.findIndex(i => this.slides[i].id === id) : link === '#next' ? pos + 1 : link === '#prev' ? pos - 1 : link === '#first' ? 0 : link === '#last' ? order.length - 1 : link === '#back' ? seen.length ? order.indexOf(seen.pop()) : -1 : -1;
    if (n < 0 || n >= order.length) { if (id) snackbar(WT('건너뛰거나 지운 슬라이드입니다.')); return true; }
    if (link !== '#back') seen.push(order[pos]); lap(); pos = n; show(0); since = performance.now(); return true;
   };
   const resize = () => { frame.querySelectorAll('.sl-showslide').forEach(fitShow); sizeInk(); place(); };
   const fsChange = () => { if (!document.fullscreenElement && enterFs) end(); };
   const end = () => {
    lap(); clearInterval(timerIv); kit.end();
    document.removeEventListener('keydown', key, true); removeEventListener('resize', resize); document.removeEventListener('fullscreenchange', fsChange);
    veil.remove();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    this.ctx.host.call('fullscreen', { on: false }).catch(() => {});
    this.ctx.host.off && this.ctx.host.off('back', backH);
    const last = order[pos]; if (last !== this.cur) this.go(last);
    this.presenting = null;
    if (rehearse) root.WRehearse.result(this, times);
   };
   const backH = () => end();
   this.presenting = end;
   document.addEventListener('keydown', key, true); addEventListener('resize', resize); setTimeout(() => document.addEventListener('fullscreenchange', fsChange), 400);
   veil.addEventListener('click', click);
   veil.addEventListener('touchstart', e => { tx0 = e.touches.length === 1 && zm.z === 1 ? e.touches[0].clientX : null; }, { passive: true });
   veil.addEventListener('touchend', e => { if (tx0 == null) return; const dx = e.changedTouches[0].clientX - tx0; tx0 = null; if (Math.abs(dx) > 50) { e.preventDefault(); step(dx < 0 ? 1 : -1); } }, { passive: false });
   show(0); since = performance.now();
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
   const trNames = { fade: WT('페이드'), slide: WT('밀어내기'), zoom: WT('확대'), morph: WT('모프') };
   this.sorter.innerHTML = '';
   this.slides.forEach((s, i) => {
    const thumb = h('div.sl-thumb');
    thumb.append(slideNode(s, this.size, false));
    requestAnimationFrame(() => this.scaleThumb(thumb));
    const tools = h('div.sl-scard-tools', null,
     iconButton('duplicate', WT('복제'), e => { e.stopPropagation(); this.cur = i; this.duplicateSlide(); this.renderSorter(); }, 'sm'),
     iconButton('delete', WT('삭제'), e => { e.stopPropagation(); this.cur = i; this.deleteSlide(); this.renderSorter(); }, 'sm'));
    const card = h('div.sl-scard' + (i === this.cur ? '.on' : '') + (s.skip ? '.skip' : ''), { draggable: 'true', 'data-si': i },
     thumb,
     h('div.sl-scard-meta', null, h('b', { text: String(i + 1) }), s.transition ? h('span.sl-scard-badge', { text: trNames[s.transition] || s.transition }) : null, s.skip ? h('span.sl-scard-badge', { text: WT('건너뛰기') }) : null, tools));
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
    { label: WT('위에 행 삽입'), run: () => { it.rows.splice(r, 0, emptyRow()); upd(); } },
    { label: WT('아래에 행 삽입'), run: () => { it.rows.splice(r + 1, 0, emptyRow()); upd(); } },
    { label: WT('왼쪽에 열 삽입'), run: () => { it.rows.forEach(row => row.splice(c, 0, { html: '<p><br></p>' })); upd(); } },
    { label: WT('오른쪽에 열 삽입'), run: () => { it.rows.forEach(row => row.splice(c + 1, 0, { html: '<p><br></p>' })); upd(); } }, '-',
    { label: WT('행 삭제'), disabled: it.rows.length <= 1, run: () => { it.rows.splice(r, 1); upd(); } },
    { label: WT('열 삭제'), disabled: nCols <= 1, run: () => { it.rows.forEach(row => row.splice(c, 1)); upd(); } }, '-',
    { label: WT('셀 배경색…'), icon: 'fill', run: () => colorPicker(td, it.rows[r][c].bg || '', { none: WT('기본') }).then(col => { if (col != null) { if (col) it.rows[r][c].bg = col.replace('#', '').toUpperCase(); else delete it.rows[r][c].bg; upd(); } }) }
   ];
  }
  cacheChartPng(it) {
   if (!root.WCharts) return;
   const cb = chartBookOf(it.chart);
   const chCfg = Object.assign({ type: 'col', title: '', legend: true }, it.chart || {}, { range: cb.range, w: Math.max(220, Math.round(it.w)), h: Math.max(160, Math.round(it.h)) });
   const svg = root.WCharts.renderSvg(chCfg, cb.book, 0, false);
   const im = new Image();
   im.onload = () => {
    // the picture is only a cache for other apps, so it must not become an undo step of its own
    const last = this.history[this.history.length - 1], clean = last && last.s === JSON.stringify(this.model());
    const cv = document.createElement('canvas'); cv.width = chCfg.w * 2; cv.height = chCfg.h * 2;
    const g = cv.getContext('2d'); g.scale(2, 2); g.drawImage(im, 0, 0, chCfg.w, chCfg.h);
    it.src = cv.toDataURL('image/png');
    if (clean) last.s = JSON.stringify(this.model());
   };
   im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  async addChart() {
   if (!root.WCharts) return snackbar(WT('차트 모듈을 불러오지 못했습니다.'));
   const chart = await root.WChartBox.ask(); if (!chart) return;
   const W = this.size.w, H = this.size.h;
   const it = { id: uid(), type: 'chart', x: Math.round(W * 0.2), y: Math.round(H * 0.22), w: Math.round(W * 0.6), h: Math.round(H * 0.56), chart };
   this.addItem(it, false);
   this.cacheChartPng(it);
  }
  async editChartData(it) {
   const chart = await root.WChartBox.ask(it.chart || {}); if (!chart) return; it.chart = chart;
   this.refreshItem(it); this.cacheChartPng(it); this.drawSelection(); this.changed();
  }
  layersPanel() {
   const box = h('div.stack', { style: { gap: '6px' } });
   const typeLbl = { text: WT('텍스트'), shape: WT('도형'), image: WT('이미지'), table: WT('표'), chart: WT('차트') };
   const render = () => {
    box.innerHTML = '';
    const arr = this.slide.items;
    if (!arr.length) { box.append(h('div.t-body-s.muted', { text: WT('개체가 없습니다.') })); return; }
    for (let i = arr.length - 1; i >= 0; i--) {
     const it = arr[i];
     const raw = it.type === 'text' ? String(it.html || '').replace(/<[^>]+>/g, '').trim() : it.type === 'chart' ? ((it.chart && it.chart.title) || WT('차트')) : (it.shape || '');
     const lbl = (typeLbl[it.type] || it.type) + (raw ? ' · ' + raw.slice(0, 14) : '');
     const row = h('div.sl-layer-row' + (this.selected.has(it.id) ? '.on' : ''), null,
      h('span.lbl', { text: lbl }),
      iconButton('chevron_up', WT('앞으로'), e => { e.stopPropagation(); if (i < arr.length - 1) { [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]]; this.renderSlide(); render(); this.changed(); } }, 'sm'),
      iconButton('chevron_down', WT('뒤로'), e => { e.stopPropagation(); if (i > 0) { [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]]; this.renderSlide(); render(); this.changed(); } }, 'sm'),
      iconButton('eye', it.hidden ? WT('표시') : WT('숨기기'), e => { e.stopPropagation(); it.hidden = !it.hidden || undefined; if (!it.hidden) delete it.hidden; this.refreshItem(it); render(); this.changed(); }, 'sm'),
      iconButton('lock_sheet', it.locked ? WT('잠금 해제') : WT('잠그기'), e => { e.stopPropagation(); it.locked = !it.locked || undefined; if (!it.locked) delete it.locked; render(); this.changed(); }, 'sm'),
      iconButton('delete', WT('삭제'), e => { e.stopPropagation(); this.slide.items = arr.filter(x => x !== it); this.selected.delete(it.id); this.renderSlide(); render(); this.changed(); }, 'sm'));
     row.onclick = () => { this.selected = new Set([it.id]); this.drawSelection(); this.syncToolbar(); render(); };
     box.append(row);
    }
   };
   render();
   this.panel(WT('개체 목록 (레이어)'), box);
  }
  // the slide is drawn from the same markup as on screen, so fonts, colours and tables stay as they are
  async slideCanvas(s, sc) {
   const W = this.size.w, H = this.size.h, node = slideNode(s, this.size, false);
   node.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
   const css = Array.from(document.styleSheets).flatMap(x => { try { return Array.from(x.cssRules); } catch (_) { return []; } }).map(r => r.cssText).filter(t => /^\.(sl-|t-chart)/.test(t) && !/^\.sl-(show|hud|sorter|scard|side|strip)/.test(t)).join('\n');
   const root_ = getComputedStyle(document.documentElement), vars = Array.from(new Set((css + node.outerHTML).match(/--[\w-]+/g) || [])).map(v => v + ':' + root_.getPropertyValue(v)).join(';');
   const body = new XMLSerializer().serializeToString(node);
   const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W * sc + '" height="' + H * sc + '" viewBox="0 0 ' + W + ' ' + H + '"><foreignObject x="0" y="0" width="' + W + '" height="' + H + '"><div xmlns="http://www.w3.org/1999/xhtml" style="' + root.WXml.escHtml(vars) + '"><style>*{box-sizing:border-box}' + css.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</style>' + body + '</div></foreignObject></svg>';
   const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(WT('슬라이드를 그림으로 만들지 못했습니다.'))); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
   const cv = document.createElement('canvas'); cv.width = W * sc; cv.height = H * sc;
   cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
   return cv;
  }
  async exportSlidePng() {
   let cv;
   try { cv = await this.slideCanvas(this.slide, 2); } catch (e) { this.ctx.app.errorDialog(WT('PNG로 저장하지 못했습니다'), e); return; }
   const url = cv.toDataURL('image/png');
   const b64 = url.slice(url.indexOf(',') + 1);
   const got = await this.ctx.host.call('saveFile', { path: '', name: ((this.ctx.doc && this.ctx.doc.name) || 'slide') + '_' + (this.cur + 1) + '.png', ext: 'png', kind: 'image', saveAs: true, data: b64, formats: ['png'] }).catch(e => { this.ctx.app.errorDialog(WT('PNG로 저장하지 못했습니다'), e); });
   if (got) snackbar(WT('현재 슬라이드를 PNG로 저장했습니다.'));
  }

  async exportAllPng() {
   this.stopEdit(); const pad = Math.max(2, String(this.slides.length).length), files = [], base = (this.ctx.doc && this.ctx.doc.name) || 'slide'; snackbar(WT('슬라이드 {0}장을 그림으로 만드는 중입니다…', this.slides.length));
   try { for (let i = 0; i < this.slides.length; i++) { const cv = await this.slideCanvas(this.slides[i], 2), b = await new Promise(r => cv.toBlob(r, 'image/png')); files.push({ name: base.replace(/[\\/:*?"<>|]/g, ' ') + '_' + String(i + 1).padStart(pad, '0') + '.png', data: new Uint8Array(await b.arrayBuffer()), store: true }); } } catch (e) { this.ctx.app.errorDialog(WT('PNG로 저장하지 못했습니다'), e); return; }
   const got = await this.ctx.host.call('saveFile', { path: '', name: WT('{0}_슬라이드.zip', base), ext: 'zip', kind: 'image', saveAs: true, data: root.WZip.b64encode(await root.WZip.writeZip(files)), formats: ['zip'] }).catch(e => { this.ctx.app.errorDialog(WT('그림을 저장하지 못했습니다'), e); });
   if (got) snackbar(WT('슬라이드 {0}장을 ZIP 파일로 저장했습니다.', files.length));
  }

  // ---------- find and replace (every slide: text boxes, shapes, tables, notes) ----------
  openFind() {
   this.stopEdit();
   const q = h('input', { placeholder: WT('찾을 내용'), 'aria-label': WT('찾을 내용') }), rep = h('input', { placeholder: WT('바꿀 내용'), 'aria-label': WT('바꿀 내용') });
   const count = h('span.t-body-s.muted');
   const sw = label => { const s = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-label': label }); s.onclick = () => { s.setAttribute('aria-checked', String(s.getAttribute('aria-checked') !== 'true')); refresh(); }; return s; };
   const caseS = sw(WT('대소문자 구분')), wordS = sw(WT('단어 전체 일치'));
   const opts = () => ({ matchCase: caseS.getAttribute('aria-checked') === 'true', wholeWord: wordS.getAttribute('aria-checked') === 'true' });
   let hits = [], cur = -1;
   // each place that holds text, with a way to write it back
   const places = () => this.slides.flatMap((s, si) => s.items.flatMap(it => it.type === 'table'
    ? (it.rows || []).flatMap(row => row.filter(c => c && !c.skip).map(c => ({ si, it, get: () => c.html, set: v => { c.html = v; } })))
    : it.html ? [{ si, it, get: () => it.html, set: v => { it.html = v; } }] : [])
    .concat(s.notes ? [{ si, notes: true, get: () => root.WXml.escHtml(s.notes).replace(/\n/g, '<br>'), set: v => { const t = document.createElement('div'); t.innerHTML = v.replace(/<br>/g, '\n'); s.notes = t.textContent; } }] : []));
   const scan = () => { hits = []; if (q.value) for (const p of places()) { const { n } = root.WSearch.inHtml(p.get(), t => root.WSearch.find(t, q.value, opts()).length); for (let i = 0; i < n; i++) hits.push({ p, i }); } };
   const label = () => { count.textContent = !q.value ? '' : hits.length ? (cur >= 0 ? (cur + 1) + ' / ' : '') + hits.length + (cur >= 0 ? '' : WT('개')) : WT('결과 없음'); };
   const paint = () => {
    if (!root.CSS || !CSS.highlights) return;
    const x = hits[cur], node = x && x.p.it && this.nodeOf(x.p.it.id);
    if (node) CSS.highlights.set('ws-find', new Highlight(...root.WSearch.find(node, q.value, opts()))); else CSS.highlights.delete('ws-find');
   };
   const refresh = () => { cur = -1; scan(); label(); paint(); };
   const show = () => {
    const x = hits[cur]; if (!x) return;
    if (x.p.si !== this.cur) this.go(x.p.si);
    this.selected = new Set(x.p.it ? [x.p.it.id] : []);
    if (x.p.notes) { this.notesWrap.hidden = false; const at = this.notes.value.toLowerCase().indexOf(q.value.toLowerCase()); if (at >= 0) this.notes.setSelectionRange(at, at + q.value.length); }
    this.drawSelection(); this.syncToolbar(); label(); paint();
   };
   const go = d => { scan(); if (!hits.length) { cur = -1; label(); return; } cur = (cur + d + hits.length) % hits.length; show(); };
   const put = (p, only) => { const r = root.WSearch.inHtml(p.get(), t => { const list = root.WSearch.find(t, q.value, opts()); for (let i = list.length - 1; i >= 0; i--) if (only == null || only === i) root.WSearch.replaceRange(list[i], rep.value); return only == null ? list.length : 1; }); p.set(r.html); return r.n; };
   const done = () => { this.renderSlide(); this.changed(true); };
   const one = () => { if (cur < 0 || !hits[cur]) { go(1); return; } put(hits[cur].p, hits[cur].i); done(); scan(); cur = Math.min(cur, hits.length - 1); if (hits.length) show(); else { label(); paint(); } };
   const all = () => { scan(); if (!hits.length) { label(); return; } const n = Array.from(new Set(hits.map(x => x.p))).reduce((s, p) => s + put(p), 0); done(); refresh(); snackbar(WT('{0}개를 바꿨습니다.', n), { action: WT('실행 취소'), onAction: () => this.undo() }); };
   q.addEventListener('input', refresh);
   q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); q.focus(); } });
   this.panel(WT('찾기 및 바꾸기'), h('div.stack', { style: { display: 'grid', gap: '12px' } },
    h('div.field.compact', null, q), h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, count, h('span', { style: { flex: 1 } }), iconButton('chevron_up', WT('이전'), () => go(-1), 'sm'), iconButton('chevron_down', WT('다음'), () => go(1), 'sm')),
    h('div.row', null, h('span', { text: WT('대소문자 구분') }), caseS), h('div.row', null, h('span', { text: WT('단어 전체 일치') }), wordS),
    h('div.field.compact', null, rep),
    h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } }, button(WT('바꾸기'), { kind: 'tonal xs', onclick: one }), button(WT('모두 바꾸기'), { kind: 'filled xs', onclick: all }))));
   setTimeout(() => q.focus(), 30);
  }

  // ---------- menus ----------
  menus() {
   const sel = this.items();
   return [
    { label: WT('수정'), items: () => [
     { label: WT('실행 취소'), icon: 'undo', key: 'Ctrl+Z', disabled: this.history.length < 2, run: () => this.undo() },
     { label: WT('다시 실행'), icon: 'redo', key: 'Ctrl+Y', disabled: !this.future.length, run: () => this.redo() }, '-',
     { label: WT('복제'), icon: 'duplicate', key: 'Ctrl+D', disabled: !this.selected.size, run: () => this.duplicateItems() },
     { label: WT('삭제'), icon: 'delete', key: 'Delete', disabled: !this.selected.size, run: () => this.deleteItems() },
     { label: WT('모두 선택'), key: 'Ctrl+A', run: () => { this.selected = new Set(this.slide.items.map(i => i.id)); this.drawSelection(); this.syncToolbar(); } }, '-',
     { label: WT('찾기 및 바꾸기'), icon: 'find_replace', key: 'Ctrl+H', run: () => this.openFind() },
     { label: WT('모든 글 고치기…'), icon: 'text_size', run: () => root.WSlideText.open(this) }] },
    { label: WT('보기'), items: () => [
     { label: WT('슬라이드쇼'), icon: 'play', key: 'Ctrl+Enter', run: () => this.present(this.cur) },
     { label: WT('처음부터 슬라이드쇼'), icon: 'play', run: () => this.present(0) },
     { label: WT('계속 반복하기 (키오스크)'), icon: 'rotate', run: () => this.present(0, true) },
     { label: WT('사진 용량 줄이기…'), icon: 'image', run: () => root.WSlimPics.open(this) },
     { label: WT('슬라이드 점검'), icon: 'check_circle', run: () => root.WSlideCheck.open(this) },
     { label: WT('글꼴 · 색 바꾸기'), icon: 'palette', run: () => root.WSlideLook.open(this) },
     { label: WT('개인정보 가리기…'), icon: 'lock', run: () => root.WPrivacy.open(this, 'slides') },
     { label: WT('다른 파일과 비교…'), icon: 'compare', run: () => root.WSlideDiff.open(this) },
     { label: WT('발표 연습'), icon: 'history', run: () => this.present(0, false, true) }, '-',
     { label: WT('발표자 노트 표시'), icon: 'notes', check: !this.notesWrap.hidden, run: () => { this.notesWrap.hidden = !this.notesWrap.hidden; this.fit(); } },
     { label: WT('슬라이드 여러 장 보기'), icon: 'sorter', check: !!this.sorterOn, run: () => this.toggleSorter() },
     { label: WT('정렬 눈금선'), icon: 'grid_on', check: !!this.gridOn, run: () => this.toggleGrid() },
     { label: WT('개체 목록 (레이어)'), icon: 'layers_list', run: () => this.layersPanel() },
     { label: WT('현재 슬라이드 PNG 저장…'), icon: 'image', run: () => this.exportSlidePng() },
     { label: WT('대본 문서 만들기…'), icon: 'doc', run: () => root.WScriptDoc.open(this) },
     { label: WT('공유용 그림 만들기 (GIF · 긴 그림)…'), icon: 'image', run: () => root.WSlideGif.open(this) },
     { label: WT('모든 슬라이드 PNG 저장 (ZIP)…'), icon: 'image', run: () => this.exportAllPng() },
     { label: WT('확대/축소'), icon: 'zoom_in', sub: () => ['fit', 50, 75, 100, 150, 200].map(z => ({ label: z === 'fit' ? WT('맞춤') : z + '%', check: this.zoom === z, run: () => { this.zoom = z; this.fit(); } })) }] },
    { label: WT('삽입'), items: () => [
     { label: WT('텍스트 상자'), icon: 'text_box', run: () => this.addText() },
     { label: WT('이미지'), icon: 'image', run: () => this.addImage() },
     { label: WT('표'), icon: 'table', run: () => this.addTable() },
     { label: WT('차트…'), icon: 'chart', run: () => this.addChart() },
     { label: WT('링크…'), icon: 'link', disabled: !this.items().length, run: () => root.WSlideLink.open(this) },
     { label: WT('차례 슬라이드'), icon: 'toc', run: () => root.WSlideLink.agenda(this) },
     { label: WT('개요로 슬라이드 만들기…'), icon: 'list_bullet', run: () => root.WOutliner.open(this) },
     { label: WT('다른 파일의 슬라이드…'), icon: 'slides', run: () => root.WSlidePick.open(this) },
     { label: WT('명단으로 슬라이드 만들기…'), icon: 'group', run: () => root.WSlideMerge.open(this) },
     { label: WT('사진 앨범…'), icon: 'image', run: () => root.WAlbum.open(this) },
     { label: WT('QR 코드…'), icon: 'grid_view', run: () => root.WQrCode.slides(this) },
     { label: WT('서명 · 도장…'), icon: 'stamp', run: () => root.WSeal.slides(this) },
     { label: WT('도해…'), icon: 'shapes', run: () => root.WDiagrams.open(this) },
     { label: WT('도형'), icon: 'shapes', sub: () => SHAPES.map(([k, l]) => ({ label: l, run: () => this.addShape(k) })) },
     { label: WT('선'), icon: 'line', run: () => this.addShape('line') }, '-',
     { label: WT('새 슬라이드'), icon: 'new_slide', key: 'Ctrl+M', run: () => this.addSlide('body') },
     { label: WT('모든 슬라이드에 로고 · 문구…'), icon: 'stamp', run: () => root.WSlideStamp.open(this) },
     { label: WT('긴 슬라이드 나누기…'), icon: 'page_break', run: () => root.WSlideSplit.open(this) },
     { label: WT('슬라이드 번호'), icon: 'list_number', run: () => this.slideNumbers() }] },
    { label: WT('서식'), items: () => [
     { label: WT('텍스트'), icon: 'bold', disabled: !sel.length && !this.editingEl, sub: () => [{ label: WT('굵게'), key: 'Ctrl+B', run: () => this.textCmd('bold') }, { label: WT('기울임꼴'), key: 'Ctrl+I', run: () => this.textCmd('italic') }, { label: WT('밑줄'), key: 'Ctrl+U', run: () => this.textCmd('underline') }, { label: WT('취소선'), run: () => this.textCmd('strikeThrough') }] },
     { label: WT('정렬 및 들여쓰기'), icon: 'align_left', disabled: !sel.length && !this.editingEl, sub: () => [['justifyLeft', WT('왼쪽')], ['justifyCenter', WT('가운데')], ['justifyRight', WT('오른쪽')], ['justifyFull', WT('양쪽')]].map(([c, l]) => ({ label: l, run: () => this.textCmd(c) })) },
     { label: WT('정렬'), icon: 'layers', disabled: !sel.length, sub: () => this.arrangeItems() }, '-',
     { label: WT('서식 복사'), icon: 'paint', key: 'Ctrl+Shift+C', disabled: !sel.length, run: () => this.copyFormat() },
     { label: WT('서식 붙여넣기'), icon: 'paint', key: 'Ctrl+Shift+V', disabled: !sel.length || !this.formatClip, run: () => this.pasteFormat() },
     { label: WT('서식 지우기'), icon: 'format_clear', disabled: !sel.length && !this.editingEl, run: () => this.textCmd('removeFormat') }] },
    { label: WT('슬라이드'), items: () => this.slideItems().concat(['-', { label: WT('슬라이드 크기'), icon: 'page_setup', sub: () => [[WT('16:9 (와이드)'), 960, 540], [WT('4:3 (표준)'), 720, 540], ['16:10', 960, 600]].map(([l, w, hh]) => ({ label: l, check: this.size.w === w && this.size.h === hh, run: () => this.setSize(w, hh) })) }]) }
   ];
  }
  setSize(w, hh) {
   const kx = w / this.size.w, ky = hh / this.size.h;
   if (Math.abs(kx - 1) < .001 && Math.abs(ky - 1) < .001) return;
   const to = { w, h: hh }; this.slides = this.slides.map(s => root.WSlidePick.fit(s, this.size, to, true)); // letters and pictures keep their proportions
   this.size = to;
   this.renderStrip(); this.renderSlide(); this.changed(true);
  }
  slideNumbers() {
   this.slides.forEach((s, i) => {
    s.items = s.items.filter(it => it.role !== 'slideNumber');
    if (i === 0) return;
    s.items.push({ id: uid(), type: 'text', role: 'slideNumber', x: this.size.w - 110, y: this.size.h - 44, w: 80, h: 30, html: '<p style="text-align:right"><span style="font-size:12pt;color:' + root.WPaper.INK.sub + '">' + (i + 1) + '</span></p>' });
   });
   this.renderStrip(); this.renderSlide(); this.changed(true);
   snackbar(WT('첫 슬라이드를 뺀 모든 슬라이드에 번호를 넣었습니다.'));
  }

  // ---------- output ----------
  getModel() {
   if (this.editingEl) this.editingItem.html = plainHtml(this.editingEl);
   const out = { kind: 'slides', size: clone(this.size), slides: clone(this.slides), source: this.source };
   if (this.theme) out.theme = clone(this.theme);
   return out;
  }
  pageSize() { return this.handout ? root.WPaper.PX.A4 : { w: this.size.w, h: this.size.h }; }
  // asks how to lay the slides out before printing; false cancels
  async printSetup() {
   this.handout = null;
   const kinds = [['1', WT('슬라이드'), WT('한 장에 하나씩 꽉 차게')], ['2', WT('유인물 2장'), WT('A4 한 쪽에 두 장')], ['3', WT('유인물 3장 + 메모 줄'), WT('오른쪽에 적을 자리')], ['6', WT('유인물 6장'), WT('A4 한 쪽에 여섯 장')], ['n', WT('발표자 노트'), WT('슬라이드와 노트를 함께')]];
   let pick = '1';
   const cards = kinds.map(([v, name, sub]) => h('button.sl-hand', { type: 'button', role: 'radio', 'aria-checked': String(v === pick), onclick: () => { pick = v; cards.forEach((c, i) => c.setAttribute('aria-checked', String(kinds[i][0] === v))); } }, h('span.pv.p' + v, null, Array.from({ length: v === 'n' ? 1 : +v }, () => h('i'))), h('b', { text: name }), h('small', { text: sub })));
   const frame = h('input', { type: 'checkbox', checked: true });
   const ok = await dialog({ title: WT('인쇄 모양'), body: h('div.stack', null, h('div.sl-hands', { role: 'radiogroup', 'aria-label': WT('인쇄 모양') }, cards), h('div.sl-handopt', null, h('label', null, frame, h('span', { text: WT('유인물에 테두리와 쪽 번호 넣기') })))), actions: [{ label: WT('취소'), value: false }, { label: WT('인쇄'), value: true, default: true }] });
   if (!ok) return false;
   if (pick !== '1') this.handout = { kind: pick, frame: frame.checked };
   return true;
  }
  handoutHtml() {
   const { kind, frame } = this.handout, notes = kind === 'n', per = notes ? 1 : +kind, wrap = h('div.sl-handout');
   const W = notes ? 620 : per === 2 ? 640 : per === 3 ? 330 : 320, k = Math.min(W / this.size.w, (notes ? 420 : per === 2 ? 460 : 300) / this.size.h), total = Math.ceil(this.slides.length / per);
   for (let i = 0; i < this.slides.length; i += per) {
    const page = h('section.k' + kind);
    this.slides.slice(i, i + per).forEach((s, j) => {
     const el = slideNode(s, this.size, false); el.style.transform = 'scale(' + k + ')';
     page.append(h('div.cell', null, h('div.pic' + (frame ? '.framed' : ''), { style: { width: this.size.w * k + 'px', height: this.size.h * k + 'px' } }, el),
      notes ? h('div.memo', { text: s.notes || '' }) : per === 3 ? h('div.lines', null, Array.from({ length: 7 }, () => h('i'))) : null, frame && !notes ? h('span.no', { text: String(i + j + 1) }) : null));
    });
    if (frame) page.append(h('footer', { text: (i / per + 1) + ' / ' + total }));
    wrap.append(page);
   }
   return wrap;
  }
  printHtml() {
   if (this.handout) return this.handoutHtml();
   const wrap = h('div.sl-print');
   for (const s of this.slides) { const el = slideNode(s, this.size, false); el.classList.add('sl-printslide'); wrap.append(el); }
   return wrap;
  }
  stats() { const n = t => String(t || '').replace(/<[^>]+>|&nbsp;|\s/g, '').length, all = this.slides.reduce((s, x) => s + x.items.reduce((k, it) => k + (it.type === 'table' ? (it.rows || []).flat().reduce((q, c) => q + n(c && c.html), 0) : n(it.html)), 0), 0), notes = this.slides.reduce((s, x) => s + n(x.notes), 0), out = [[WT('슬라이드'), WT('{0}장', this.slides.length)], [WT('글자 (공백 제외)'), WT('{0}자', all.toLocaleString())]]; if (notes) out.push([WT('발표자 노트'), WT('{0}자, 읽으면 약 {1}분', notes.toLocaleString(), Math.max(1, Math.round(notes / 300)))]); return out; }
  acceptsDrop(e) {
   const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []).filter(f => /^image\//.test(f.type));
   if (!files.length || !this.stage.contains(e.target)) return false;
   files.forEach(f => { const fr = new FileReader(); fr.onload = () => this.addImage(fr.result); fr.readAsDataURL(f); });
   return true;
  }
  commit() { if (this.editingEl) this.editingItem.html = plainHtml(this.editingEl); }
  back() { if (this.presenting) { this.presenting(); return true; } if (this.sorterOn) { this.toggleSorter(); return true; } if (this.editingEl) { this.stopEdit(); return true; } if (!this.side.hidden) { this.side.hidden = true; this.fit(); return true; } if (this.selected.size) { this.selected.clear(); this.drawSelection(); this.syncToolbar(); return true; } return false; }
  destroy() {
   if (this.ro) this.ro.disconnect();
   document.removeEventListener('selectionchange', this.onSel); document.removeEventListener('keydown', this.onFindKey);
   if (root.CSS && CSS.highlights) CSS.highlights.delete('ws-find');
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
 root.WSlidesView = { node: (s, size) => slideNode(s, size, false), item: it => itemNode(it, false) };
 root.WSlidesEditor = SlidesEditor;
 root.WSlidesEditor.slideNode = slideNode;
 root.WSlidesEditor.THEMES = THEMES; root.WSlidesEditor.slideNode = slideNode;
})(window);
