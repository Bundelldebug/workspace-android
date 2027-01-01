// Docs editor: paginated rich-text editing on a contenteditable surface.
(function (root) {
 'use strict';
 const { h, icon, iconButton, button, menu, dialog, prompt, snackbar, colorPicker } = root.WUI;
 const FONTS = ['맑은 고딕', '나눔고딕', '바탕', '돋움', '굴림', '궁서', 'Arial', 'Calibri', 'Cambria', 'Georgia', 'Times New Roman', 'Verdana', 'Consolas', 'Courier New'];
 const SIZES = [8, 9, 10, 11, 12, 14, 18, 24, 30, 36, 48, 60, 72, 96];
 const STYLES = [
  { tag: 'p', label: WT('본문'), cls: '' }, { tag: 'p', cls: 'title', label: WT('제목'), css: 'font-size:26pt' }, { tag: 'p', cls: 'subtitle', label: WT('부제목'), css: 'font-size:15pt;color:' + root.WPaper.INK.sub + '' },
  { tag: 'h1', label: WT('제목 1'), css: 'font-size:20pt' }, { tag: 'h2', label: WT('제목 2'), css: 'font-size:16pt' }, { tag: 'h3', label: WT('제목 3'), css: 'font-size:14pt;color:#434343' },
  { tag: 'h4', label: WT('제목 4'), css: 'font-size:12pt;color:#666' }, { tag: 'blockquote', label: WT('인용') }, { tag: 'pre', label: WT('코드'), css: 'font-family:Consolas' }];
 const PAGE_SIZES = Object.fromEntries(['A4', 'A5', 'B5', 'Letter', 'Legal'].map(k => [k, [root.WPaper.PX[k].w, root.WPaper.PX[k].h]]));
 const GAP = 16;
 const SPECIAL = '※★☆○●◎◇◆□■△▲▽▼→←↑↓↔〓◁◀▷▶♤♠♡♥♧♣⊙◈▣·‥…§¶†‡°±×÷≠≤≥∞∴♂♀∠⊥⌒∂∇≡≒≪≫√∽∝∵∫∬∈∋⊆⊇⊂⊃∪∩∧∨￢⇒⇔∀∃㉠㉡㉢㉣①②③④⑤⑥⑦⑧⑨⑩ⅰⅱⅲⅳⅴⅠⅡⅢⅣⅤ¹²³ⁿ₁₂₃€£¥₩¢';

 class DocsEditor {
  constructor(ctx, model) {
   this.ctx = ctx;
   // the model keeps the page in points; the editor lays out in CSS px
   const mp = model.page || {}, mm = mp.margin || {};
   const px = (v, d) => Math.round((v != null ? +v : d) * 4 / 3);
   this.page = { w: px(mp.w, root.WPaper.PT.A4.w), h: px(mp.h, root.WPaper.PT.A4.h), margin: { top: px(mm.t, root.WPaper.MARGIN), bottom: px(mm.b, root.WPaper.MARGIN), left: px(mm.l, root.WPaper.MARGIN), right: px(mm.r, root.WPaper.MARGIN) }, header: mp.header || '', footer: mp.footer || '', headerFirst: mp.headerFirst || '', footerFirst: mp.footerFirst || '', diffFirst: !!mp.diffFirst, cols: mp.cols || 1, watermark: mp.watermark ? Object.assign({}, mp.watermark) : null };
   this.footnotes = Array.isArray(model.footnotes) ? model.footnotes.map(f => Object.assign({}, f)) : [];
   this.comments = Array.isArray(model.comments) ? model.comments.map(c => Object.assign({}, c)) : [];
   this.trackChanges = false;
   this.showMarks = !!root.WStore.settings.showMarks;
   this.showRuler = root.WStore.settings.ruler !== false;
   this.tabStops = [];
   this.source = model.source;
   this.html = model.html || '<p><br></p>';
   this.zoom = ctx.compact() ? 'fit' : 100;
   this.paged = true;
   this.undoStack = []; this.redoStack = [];
   this.showOutline = !ctx.compact() && false;
  }

  // ---------- build ----------
  mount({ toolbar, body }) {
   this.toolbarEl = toolbar;
   this.canvas = h('div.dc-canvas');
   this.ruler = h('div.dc-ruler', { hidden: !this.showRuler });
   this.pagesLayer = h('div.dc-pages');
   this.ed = h('div.dc-edit', { contenteditable: 'true', spellcheck: String(root.WStore.settings.spell !== false), role: 'textbox', 'aria-multiline': 'true', 'aria-label': WT('문서 본문') });
   this.ed.innerHTML = this.clean(this.html);
   if (!this.ed.firstElementChild) this.ed.innerHTML = '<p><br></p>';
   if (this.showMarks) this.ed.classList.add('show-marks');
   this.fnBox = h('div.dc-footnotes', { hidden: true });
   this.wmLayer = h('div.dc-watermark', { hidden: true });
   this.sheet = h('div.dc-sheet', null, this.pagesLayer, this.wmLayer, this.ed, this.fnBox);
   this.renderWatermark();
   this.canvas.append(this.ruler, this.sheet);
   this.outline = h('aside.side.left.dc-outline', { hidden: true });
   this.rightPanel = h('aside.side.dc-right', { hidden: true });
   body.append(this.outline, this.canvas, this.rightPanel);
   this.buildToolbar(toolbar);
   this.bind();
   this.applyPage();
   this.renderRuler();
   this.renderFootnotes();
   this.snapshot(true);
   requestAnimationFrame(() => { this.paginate(); this.applyZoom(); });
   if (root.ResizeObserver) { this.ro = new ResizeObserver(() => { if (this.zoom === 'fit') this.applyZoom(); this.renderRuler(); }); this.ro.observe(this.canvas); }
  }
  clean(html) {
   const t = document.createElement('template');
   t.innerHTML = html;
   t.content.querySelectorAll('script, style, meta, link, iframe, object, embed').forEach(x => x.remove());
   t.content.querySelectorAll('*').forEach(el => { for (const a of Array.from(el.attributes)) if (/^on/i.test(a.name) || (a.name === 'href' && /^\s*javascript:/i.test(a.value))) el.removeAttribute(a.name); });
   return t.innerHTML;
  }
  focus() { this.ed.focus(); const s = getSelection(); if (!s.rangeCount || !this.ed.contains(s.anchorNode)) { const r = document.createRange(); r.selectNodeContents(this.ed.firstElementChild || this.ed); r.collapse(true); s.removeAllRanges(); s.addRange(r); } }

  tb(name, label, fn, opts) {
   const b = h('button.ib.sl', { type: 'button', 'aria-label': label, 'data-tip': label + (opts && opts.key ? ' (' + opts.key + ')' : ''), html: icon(name) });
   b.addEventListener('mousedown', e => e.preventDefault());
   b.addEventListener('click', e => fn(e, b));
   return b;
  }
  sel(label, width, fn) {
   const b = h('button.tsel', { type: 'button', 'aria-haspopup': 'true' }, h('span.v', { text: label }), h('span', { html: icon('chevron_down') }));
   b.addEventListener('mousedown', e => e.preventDefault());
   b.addEventListener('click', () => fn(b));
   b.set = v => { b.querySelector('.v').textContent = v; };
   return b;
  }
  buildToolbar(t) {
   const sep = () => h('span.vsep');
   const x = this.tbEls = {};
   x.undo = this.tb('undo', WT('실행 취소'), () => this.undo(), { key: 'Ctrl+Z' });
   x.redo = this.tb('redo', WT('다시 실행'), () => this.redo(), { key: 'Ctrl+Y' });
   x.print = this.tb('print', WT('인쇄'), () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true })), { key: 'Ctrl+P' });
   x.paint = this.tb('paint', WT('서식 복사'), () => this.paintFormat());
   x.zoom = this.sel('100%', 64, b => menu(b, ['fit', 50, 75, 90, 100, 125, 150, 200].map(z => ({ label: z === 'fit' ? WT('너비에 맞춤') : z + '%', check: this.zoom === z, value: z }))).then(v => { if (v != null) { this.zoom = v; this.applyZoom(); } }));
   x.zoom.classList.add('tb-zoom');
   x.style = this.sel(WT('본문'), 92, b => menu(b, STYLES.map(s => ({ label: s.label, style: s.css, check: this.curStyle === s.label, value: s }))).then(s => s && this.setBlock(s)));
   x.font = this.sel('맑은 고딕', 108, b => menu(b, FONTS.map(f => ({ label: f, style: 'font-family:"' + f + '"', check: this.curFont === f, value: f }))).then(f => f && this.exec('fontName', f)));
   const minus = this.tb('remove', WT('글꼴 크기 줄이기'), () => this.bumpSize(-1));
   const plus = this.tb('add', WT('글꼴 크기 늘리기'), () => this.bumpSize(1));
   minus.classList.add('sm'); plus.classList.add('sm');
   x.size = h('input', { 'aria-label': WT('글꼴 크기'), value: '11', inputmode: 'numeric' });
   x.size.addEventListener('mousedown', () => { this.savedRange = this.range(); });
   x.size.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.restoreRange(); this.setSize(+x.size.value); this.ed.focus(); } });
   x.size.addEventListener('focus', () => { this.savedRange = this.range() || this.savedRange; menu(x.size, SIZES.map(s => ({ label: String(s), value: s })), { focus: false }).then(v => { if (v) { this.restoreRange(); this.setSize(v); } }); });
   const sizebox = h('span.sizebox', null, minus, x.size, plus);
   x.bold = this.tb('bold', WT('굵게'), () => this.exec('bold'), { key: 'Ctrl+B' });
   x.italic = this.tb('italic', WT('기울임꼴'), () => this.exec('italic'), { key: 'Ctrl+I' });
   x.underline = this.tb('underline', WT('밑줄'), () => this.exec('underline'), { key: 'Ctrl+U' });
   x.color = this.tb('text_color', WT('글자 색'), (e, b) => { const r = this.range(); colorPicker(b, this.curColor).then(c => { if (c == null) return; this.restoreRange(r); this.exec('foreColor', c || root.WPaper.INK.black); }); });
   x.color.classList.add('swatch-ic');
   x.hilite = this.tb('highlight', WT('강조 색'), (e, b) => { const r = this.range(); colorPicker(b, '', { none: WT('없음') }).then(c => { if (c == null) return; this.restoreRange(r); this.exec('hiliteColor', c || 'transparent'); }); });
   x.hilite.classList.add('swatch-ic');
   x.link = this.tb('link', WT('링크 삽입'), () => this.insertLink(), { key: 'Ctrl+K' });
   x.image = this.tb('image', WT('이미지 삽입'), () => this.insertImage());
   x.table = this.tb('table', WT('표 삽입'), (e, b) => this.tablePicker(b));
   x.align = this.tb('align_left', WT('정렬'), (e, b) => menu(b, [['justifyLeft', WT('왼쪽 정렬'), 'align_left', 'Ctrl+Shift+L'], ['justifyCenter', WT('가운데 정렬'), 'align_center', 'Ctrl+Shift+E'], ['justifyRight', WT('오른쪽 정렬'), 'align_right', 'Ctrl+Shift+R'], ['justifyFull', WT('양쪽 정렬'), 'align_justify', 'Ctrl+Shift+J']].map(([c, l, i, k]) => ({ label: l, icon: i, key: k, on: this.curAlign === c, value: c }))).then(c => c && this.exec(c)));
   x.spacing = this.tb('line_spacing', WT('줄 및 단락 간격'), (e, b) => this.spacingMenu(b));
   x.check = this.tb('checklist', WT('체크리스트'), () => this.toggleChecklist());
   x.bullet = this.tb('list_bullet', WT('글머리 기호'), () => this.list(false));
   x.number = this.tb('list_number', WT('번호 매기기'), () => this.list(true));
   x.outdent = this.tb('indent_less', WT('내어쓰기'), () => this.exec('outdent'));
   x.indent = this.tb('indent_more', WT('들여쓰기'), () => this.exec('indent'));
   x.clear = this.tb('format_clear', WT('서식 지우기'), () => this.clearFormat(), { key: 'Ctrl+\\' });
   x.marks = this.tb('pilcrow', WT('조판 부호 표시'), () => this.toggleMarks(), { key: 'Ctrl+Shift+8' });
   x.marks.setAttribute('aria-pressed', String(this.showMarks));
   x.fn = this.tb('footnote', WT('각주 삽입'), () => this.insertFootnote(), { key: 'Ctrl+Alt+F' });
   x.comment = this.tb('comment', WT('메모 삽입'), () => this.insertComment(), { key: 'Ctrl+Alt+M' });
   x.track = this.tb('track_changes', WT('변경 내용 추적'), () => this.toggleTrackChanges());
   x.track.setAttribute('aria-pressed', String(this.trackChanges));
   t.append(x.undo, x.redo, x.print, x.paint, sep(), x.zoom, sep(), x.style, sep(), x.font, sep(), sizebox, sep(), x.bold, x.italic, x.underline, x.color, x.hilite, sep(), x.link, x.image, x.table, sep(), x.align, x.spacing, x.check, x.bullet, x.number, x.outdent, x.indent, x.clear, sep(), x.marks, x.fn, x.comment, x.track);
  }

  // ---------- events ----------
  bind() {
   const ed = this.ed;
   this.onSel = () => this.syncToolbar();
   document.addEventListener('selectionchange', this.onSel);
   ed.addEventListener('beforeinput', e => {
    if (e.inputType === 'historyUndo') { e.preventDefault(); this.undo(); return; }
    if (e.inputType === 'historyRedo') { e.preventDefault(); this.redo(); return; }
    if (this.trackChanges) {
     const now = new Date().toISOString();
     if (e.inputType === 'insertText' && e.data) {
      e.preventDefault();
      document.execCommand('insertHTML', false, WT('<ins class="ws-ins" data-author="사용자" data-date="{0}">{1}</ins>', now, root.WXml.escHtml(e.data)));
      this.dirty();
     } else if (/^delete/.test(e.inputType)) {
      const s = getSelection();
      if (s && s.rangeCount && !s.isCollapsed && this.ed.contains(s.anchorNode)) {
       e.preventDefault();
       const txt = s.toString();
       document.execCommand('insertHTML', false, WT('<del class="ws-del" data-author="사용자" data-date="{0}">{1}</del>', now, root.WXml.escHtml(txt)));
       this.dirty();
      }
     }
    }
   });
   ed.addEventListener('input', e => { this.dirty(); if (e.inputType === 'insertText' && e.data === ' ' && !this.trackChanges && root.WStore.settings.autotextSpace !== false && (root.WStore.settings.autotext || []).length) setTimeout(() => root.WAutotext.expand(this, true) || this.autoformat(), 0); else this.autoformat(); });
   ed.addEventListener('keydown', e => this.keys(e));
   ed.addEventListener('paste', e => this.paste(e));
   ed.addEventListener('compositionstart', () => { this.composing = true; });
   ed.addEventListener('compositionend', () => { this.composing = false; });
   ed.addEventListener('blur', () => { this.composing = false; });
   ed.addEventListener('drop', e => this.dropFiles(e));
   ed.addEventListener('click', e => this.click(e));
   ed.addEventListener('contextmenu', e => this.context(e));
   ed.addEventListener('focus', () => { document.execCommand('styleWithCSS', false, true); document.execCommand('defaultParagraphSeparator', false, 'p'); });
   // Table column resize drag
   ed.addEventListener('pointermove', e => this.tableHover(e));
   ed.addEventListener('pointerdown', e => this.tableResizeStart(e));
   // Double-click header/footer area opens inline editor dialog
   this.canvas.addEventListener('dblclick', e => {
    const r = this.sheet.getBoundingClientRect();
    const z = this.zoomFactor();
    const relY = (e.clientY - r.top) / z;
    const step = this.page.h + GAP;
    const localY = relY % step;
    if (this.paged && (localY < this.page.margin.top - 4 || (localY > this.page.h - this.page.margin.bottom + 4 && localY < this.page.h))) {
     this.headerFooter();
    }
   });
   this.canvas.addEventListener('scroll', () => this.hideImageTools(), { passive: true });
  }
  dirty() {
   this.ctx.changed();
   clearTimeout(this.snapT); this.snapT = setTimeout(() => this.snapshot(), 400);
   cancelAnimationFrame(this.pgRaf); this.pgRaf = requestAnimationFrame(() => this.paginate());
   clearTimeout(this.olT); this.olT = setTimeout(() => this.renderOutline(), 500);
  }
  keys(e) {
   const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
   if (mod && !e.shiftKey && k === 'z') { e.preventDefault(); this.undo(); }
   else if (mod && (k === 'y' || (e.shiftKey && k === 'z'))) { e.preventDefault(); this.redo(); }
   else if (mod && !e.shiftKey && !e.altKey && (k === 'b' || k === 'i' || k === 'u')) { e.preventDefault(); this.exec({ b: 'bold', i: 'italic', u: 'underline' }[k]); }
   else if (e.key === 'F3' && !mod) { e.preventDefault(); if (e.shiftKey || !root.WAutotext.expand(this)) root.WAutotext.open(this); }
   else if (e.code === 'Space' && mod && e.altKey && root.WReadAloud.available()) { e.preventDefault(); root.WReadAloud.open(this); }
   else if (e.key === 'F7') { e.preventDefault(); root.WProofPanel.open(this); }
   else if (e.key === 'F11') { e.preventDefault(); this.toggleFocusMode(); }
   else if (e.key === 'Escape' && this.focusMode) { e.preventDefault(); this.toggleFocusMode(); }
   else if (mod && k === 'h') { e.preventDefault(); this.openFind(true); }
   else if (mod && k === 'f') { e.preventDefault(); this.openFind(false); }
   else if (mod && k === '\\') { e.preventDefault(); this.clearFormat(); }
   else if (mod && e.shiftKey && k === 'c') { e.preventDefault(); this.wordCount(); }
   else if (mod && e.shiftKey && 'lerj'.includes(k)) { e.preventDefault(); this.exec({ l: 'justifyLeft', e: 'justifyCenter', r: 'justifyRight', j: 'justifyFull' }[k]); }
   else if (mod && e.shiftKey && /^Digit[6-9]$/.test(e.code)) { e.preventDefault(); if (e.code === 'Digit8') this.toggleMarks(); else if (e.code === 'Digit9') this.toggleChecklist(); else this.list(e.code === 'Digit7'); }
   else if (mod && e.altKey && /^[0-6]$/.test(k)) { e.preventDefault(); this.setBlock(k === '0' ? STYLES[0] : STYLES.find(s => s.tag === 'h' + k)); }
   else if (mod && e.shiftKey && (k === '.' || k === '>')) { e.preventDefault(); this.bumpSize(1); }
   else if (mod && e.shiftKey && (k === ',' || k === '<')) { e.preventDefault(); this.bumpSize(-1); }
   else if (mod && k === 'enter') { e.preventDefault(); this.insertPageBreak(); }
   else if (mod && k === '.' && !e.shiftKey) { e.preventDefault(); this.exec('superscript'); }
   else if (mod && k === ',' && !e.shiftKey) { e.preventDefault(); this.exec('subscript'); }
   else if (mod && e.shiftKey && k === 'x') { e.preventDefault(); this.exec('strikeThrough'); }
   else if (mod && e.altKey && k === 'f') { e.preventDefault(); this.insertFootnote(); }
   else if (mod && e.altKey && k === 'm') { e.preventDefault(); this.insertComment(); }
   else if (!mod && e.altKey && !e.shiftKey && root.WStore.settings.keymap === 'hancom' && k === 'l') { e.preventDefault(); this.charSpacingDialog(); }
   else if (!mod && e.altKey && !e.shiftKey && root.WStore.settings.keymap === 'hancom' && k === 't') { e.preventDefault(); this.spacingMenu(this.tbEls.spacing); }
   else if (e.key === 'Tab') {
    const cell = this.cellAt();
    if (cell) { e.preventDefault(); this.moveCell(cell, e.shiftKey ? -1 : 1); }
    else if (this.closest('li')) { e.preventDefault(); this.exec(e.shiftKey ? 'outdent' : 'indent'); }
    else { e.preventDefault(); document.execCommand('insertText', false, '\t'); }
   } else if (e.key === 'Enter' && !e.shiftKey) {
    const li = this.closest('li');
    if (li && li.closest('ul.checklist')) setTimeout(() => { const n = this.closest('li'); if (n && n !== li) n.setAttribute('data-checked', 'false'); }, 0);
   }
  }
  // "- ", "* ", "1. ", "[] " at the start of a paragraph become lists
  autoformat() {
   // "- ", "* ", "1. ", "1) ", "[] " at the start of an empty paragraph start a list
   const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return;
   const node = s.anchorNode; if (!node || node.nodeType !== 3) return;
   const block = this.closest('p, div', node); if (!block || block.closest('li, td, th, pre') || block === this.ed) return;
   const m = /^(\*|-|1\.|1\)|\[\]) $/.exec(block.textContent.replace(/\u00a0/g, ' '));
   if (!m || s.anchorOffset !== node.length) return;
   block.innerHTML = '<br>';
   const r = document.createRange(); r.setStart(block, 0); r.collapse(true);
   s.removeAllRanges(); s.addRange(r);
   if (m[1] === '[]') this.toggleChecklist(); else this.list(/^1/.test(m[1]));
  }

  // ---------- selection helpers ----------
  range() { const s = getSelection(); return s.rangeCount && this.ed.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null; }
  restoreRange(r) { r = r || this.savedRange; if (!r) { this.ed.focus(); return; } const s = getSelection(); s.removeAllRanges(); s.addRange(r); this.ed.focus({ preventScroll: true }); }
  closest(sel, node) {
   const s = getSelection();
   let n = node || (s.rangeCount ? s.anchorNode : null);
   if (!n) return null;
   if (n.nodeType === 3) n = n.parentNode;
   const r = n.closest ? n.closest(sel) : null;
   return r && this.ed.contains(r) ? r : null;
  }
  exec(cmd, val) {
   this.ed.focus({ preventScroll: true });
   document.execCommand('styleWithCSS', false, cmd !== 'hiliteColor' ? true : true);
   document.execCommand(cmd, false, val);
   this.dirty(); this.syncToolbar();
  }

  // ---------- formatting ----------
  setBlock(s) {
   if (!s) return;
   this.ed.focus({ preventScroll: true });
   document.execCommand('formatBlock', false, s.tag);
   const blk = this.closest('p, h1, h2, h3, h4, h5, h6, blockquote, pre');
   if (blk) { blk.classList.remove('title', 'subtitle'); if (s.cls) blk.classList.add(s.cls); if (!blk.className) blk.removeAttribute('class'); root.WHeadNum.join(this, blk); }
   this.dirty(); this.syncToolbar();
  }
  setSize(pt) {
   pt = Math.max(1, Math.min(400, Math.round(+pt || 11)));
   const r = this.range(); if (!r) return;
   if (r.collapsed) { this.pendingSize = pt; this.tbEls.size.value = pt; return; }
   document.execCommand('styleWithCSS', false, false);
   document.execCommand('fontSize', false, '7');
   this.ed.querySelectorAll('font[size="7"]').forEach(f => { const sp = document.createElement('span'); sp.style.fontSize = pt + 'pt'; while (f.firstChild) sp.append(f.firstChild); f.replaceWith(sp); sp.querySelectorAll('span[style*="font-size"]').forEach(inner => inner.style.fontSize = ''); });
   this.ed.querySelectorAll('span[style=""]').forEach(sp => sp.replaceWith(...sp.childNodes));
   this.dirty(); this.syncToolbar();
  }
  bumpSize(d) {
   const cur = +this.tbEls.size.value || 11;
   const i = SIZES.findIndex(s => s >= cur);
   const next = d > 0 ? (SIZES.find(s => s > cur) || cur + 12) : ([...SIZES].reverse().find(s => s < cur) || Math.max(1, cur - 1));
   this.setSize(next || cur + d);
  }
  clearFormat() {
   this.exec('removeFormat');
   const blk = this.closest('h1, h2, h3, h4, h5, h6, blockquote, pre, p.title, p.subtitle');
   if (blk) this.setBlock(STYLES[0]);
  }
  list(ordered) {
   const ul = this.closest('ul.checklist');
   if (ul) { ul.classList.remove('checklist'); ul.querySelectorAll('li').forEach(li => li.removeAttribute('data-checked')); if (!ordered) { this.dirty(); return; } }
   this.exec(ordered ? 'insertOrderedList' : 'insertUnorderedList');
   this.hoistLists();
  }
  // Chromium puts lists inside the <p> they were made from; lift them out, keeping the caret
  hoistLists() {
   const s = getSelection();
   const keep = s.rangeCount ? [s.anchorNode, s.anchorOffset] : null;
   this.liftBlocks();
   if (keep && keep[0] && this.ed.contains(keep[0])) { try { const r = document.createRange(); r.setStart(keep[0], keep[1]); r.collapse(true); s.removeAllRanges(); s.addRange(r); } catch (e) {} }
  }
  liftBlocks() {
   for (const p of Array.from(this.ed.querySelectorAll('p, h1, h2, h3, h4, h5, h6'))) {
    if (!p.querySelector(':scope > ul, :scope > ol, :scope > p, :scope > table, :scope > hr') || !p.parentNode) continue;
    const parts = [];
    let cur = null;
    for (const n of Array.from(p.childNodes)) {
     if (n.nodeType === 1 && /^(UL|OL|P|DIV|TABLE|HR|H\d)$/.test(n.tagName)) { cur = null; parts.push(n); }
     else { if (!cur) { cur = p.cloneNode(false); parts.push(cur); } cur.append(n); }
    }
    const real = parts.filter(n => !(n.tagName === p.tagName && !n.textContent.trim() && !n.querySelector('img, br + *')));
    p.replaceWith(...real);
   }
  }
  toggleChecklist() {
   let ul = this.closest('ul');
   if (ul && ul.classList.contains('checklist')) { this.exec('insertUnorderedList'); this.hoistLists(); return; }
   if (!ul || ul.tagName !== 'UL') { this.exec('insertUnorderedList'); this.hoistLists(); ul = this.closest('ul'); }
   if (ul) { ul.classList.add('checklist'); ul.querySelectorAll(':scope > li').forEach(li => { if (!li.hasAttribute('data-checked')) li.setAttribute('data-checked', 'false'); }); }
   this.dirty();
  }
  spacingMenu(b) {
   const blk = this.closest('p, h1, h2, h3, h4, h5, h6, li, blockquote');
   const LINE = root.WPaper.LINE, cur = blk ? parseFloat(blk.style.lineHeight) / LINE : 0; // lines, as in other office programs
   menu(b, [{ header: WT('줄 간격') }].concat(['1', '1.15', '1.5', '2'].map(v => ({ label: { 1: WT('1줄'), 1.15: WT('1.15줄'), 1.5: WT('1.5줄'), 2: WT('2줄') }[v], check: Math.abs(cur - v) < 0.02, value: 'lh:' + v })),
    ['-', { label: WT('단락 앞에 공백 추가'), value: 'before' }, { label: WT('단락 뒤에 공백 추가'), value: 'after' }, { label: WT('단락 앞뒤 공백 없애기'), value: 'none' }])).then(v => {
    if (!v) return;
    for (const el of this.blocksInSelection()) {
     if (v.startsWith('lh:')) el.style.lineHeight = String(Math.round(v.slice(3) * LINE * 100) / 100);
     else if (v === 'before') el.style.marginTop = '12pt';
     else if (v === 'after') el.style.marginBottom = '12pt';
     else { el.style.marginTop = '0'; el.style.marginBottom = '0'; }
    }
    this.dirty();
   });
  }
  blocksInSelection() {
   const r = this.range(); if (!r) return [];
   const all = Array.from(this.ed.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, blockquote, pre'));
   const hit = all.filter(el => r.intersectsNode(el) && !el.querySelector('p, li'));
   return hit.length ? hit : [this.closest('p, h1, h2, h3, h4, h5, h6, li, blockquote, pre')].filter(Boolean);
  }
  paintFormat() {
   const r = this.range(); if (!r) return;
   let n = r.startContainer; if (n.nodeType === 3) n = n.parentNode;
   const cs = getComputedStyle(n);
   this.painter = { bold: +cs.fontWeight >= 600, italic: cs.fontStyle === 'italic', underline: /underline/.test(cs.textDecorationLine), strike: /line-through/.test(cs.textDecorationLine), color: cs.color, size: parseFloat(cs.fontSize) * 0.75, font: cs.fontFamily.split(',')[0].replace(/"/g, '') };
   this.tbEls.paint.classList.add('on');
   const once = () => {
    this.ed.removeEventListener('mouseup', once);
    setTimeout(() => {
     const p = this.painter; this.painter = null; this.tbEls.paint.classList.remove('on');
     const rr = this.range(); if (!rr || rr.collapsed) return;
     document.execCommand('removeFormat');
     if (p.bold) document.execCommand('bold'); if (p.italic) document.execCommand('italic'); if (p.underline) document.execCommand('underline'); if (p.strike) document.execCommand('strikeThrough');
     document.execCommand('foreColor', false, p.color); document.execCommand('fontName', false, p.font);
     this.setSize(Math.round(p.size));
     this.dirty();
    }, 0);
   };
   this.ed.addEventListener('mouseup', once);
  }

  // ---------- toolbar state ----------
  syncToolbar() {
   if (!this.tbEls) return;
   const r = this.range(); if (!r) return;
   const q = c => { try { return document.queryCommandState(c); } catch (_) { return false; } };
   const x = this.tbEls;
   x.bold.setAttribute('aria-pressed', String(q('bold')));
   x.italic.setAttribute('aria-pressed', String(q('italic')));
   x.underline.setAttribute('aria-pressed', String(q('underline')));
   let n = r.startContainer; if (n.nodeType === 3) n = n.parentNode;
   if (!this.ed.contains(n)) return;
   const cs = getComputedStyle(n);
   const pt = Math.round(parseFloat(cs.fontSize) * 0.75 * 2) / 2;
   if (document.activeElement !== x.size) x.size.value = this.pendingSize || pt;
   this.curFont = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
   x.font.set(FONTS.includes(this.curFont) ? this.curFont : /Malgun|맑은/.test(this.curFont) ? '맑은 고딕' : this.curFont);
   this.curColor = rgbHex(cs.color);
   x.color.style.setProperty('--swatch', cs.color);
   const blk = this.closest('p, h1, h2, h3, h4, h5, h6, blockquote, pre, li');
   const st = !blk ? STYLES[0] : blk.matches('p.title') ? STYLES[1] : blk.matches('p.subtitle') ? STYLES[2] : STYLES.find(s => s.tag === blk.tagName.toLowerCase() && !s.cls) || STYLES[0];
   this.curStyle = st.label; x.style.set(st.label);
   const al = q('justifyCenter') ? 'justifyCenter' : q('justifyRight') ? 'justifyRight' : q('justifyFull') ? 'justifyFull' : 'justifyLeft';
   this.curAlign = al;
   x.align.innerHTML = icon({ justifyLeft: 'align_left', justifyCenter: 'align_center', justifyRight: 'align_right', justifyFull: 'align_justify' }[al]);
   const li = this.closest('li');
   x.check.setAttribute('aria-pressed', String(!!(li && li.closest('ul.checklist'))));
   x.bullet.setAttribute('aria-pressed', String(!!(li && li.parentNode.tagName === 'UL' && !li.parentNode.classList.contains('checklist'))));
   x.number.setAttribute('aria-pressed', String(!!(li && li.parentNode.tagName === 'OL')));
   x.undo.disabled = this.undoStack.length < 2; x.redo.disabled = !this.redoStack.length;
   if (this.pendingSize && r.collapsed) this.applyPendingSize(r);
  }
  applyPendingSize() { /* size picked with an empty selection applies to the next typed text */
   if (!this.pendingSize || this._pendingBound) return;
   this._pendingBound = true;
   const once = e => {
    this.ed.removeEventListener('beforeinput', once); this._pendingBound = false;
    if (e.inputType !== 'insertText' || !this.pendingSize) { this.pendingSize = null; return; }
    e.preventDefault();
    const pt = this.pendingSize; this.pendingSize = null;
    document.execCommand('insertHTML', false, '<span style="font-size:' + pt + 'pt">' + root.WXml.escHtml(e.data) + '</span>');
   };
   this.ed.addEventListener('beforeinput', once);
  }

  // ---------- undo ----------
  serial() { return this.stripped().innerHTML; }
  // Chromium leaves broken structure behind (a list inside a paragraph, a list right inside a list, bare text between
  // paragraphs). Such markup changes when it is read back, which made undo stop halfway, so it is put right first.
  tidy() {
   const ed = this.ed;
   if (this.composing) return;
   const INLINE = /^(SPAN|B|I|U|S|A|FONT|BR|STRONG|EM|SUB|SUP|CODE|INS|DEL|MARK|IMG)$/, bare = n => n.nodeType === 3 ? !!n.data.trim() : n.nodeType === 1 && INLINE.test(n.tagName);
   const QUOTES = 'blockquote:not([style]) + blockquote:not([style])', NEST = ':is(p, h1, h2, h3, h4, h5, h6) > :is(ul, ol, p, table, hr)', LISTS = 'ul > :not(li), ol > :not(li), li > li', SPAN = '[style*="letter-spacing"]';
   const tinyLs = el => { const v = el.style && el.style.letterSpacing; if (!v) return false; const pt = root.WXml.toPt(v); return v === 'normal' || (pt != null && Math.abs(pt) < 0.15); };
   const loose = Array.from(ed.querySelectorAll('ul, ol')).flatMap(l => Array.from(l.childNodes).filter(n => n.nodeType === 3 && n.data.trim()));
   const badSpans = Array.from(ed.querySelectorAll(SPAN)).filter(tinyLs);
   if (!loose.length && !badSpans.length && !ed.querySelector(NEST + ', ' + LISTS + ', ' + QUOTES) && !Array.from(ed.childNodes).some(n => bare(n) || n.nodeName === 'LI')) return;
   const s = getSelection(), keep = s.rangeCount && ed.contains(s.anchorNode) ? [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset] : null;
   // words left between list items go back into the item before them
   for (const n of loose) { let li = n.previousElementSibling; if (!li || li.tagName !== 'LI') { li = document.createElement('li'); n.before(li); } const sub = Array.from(li.children).find(c => /^(UL|OL)$/.test(c.tagName)); if (sub) sub.before(n); else li.append(n); }
   badSpans.forEach(el => {
    el.style.removeProperty('letter-spacing');
    if (el.style.fontSize && el.parentElement && getComputedStyle(el).fontSize === getComputedStyle(el.parentElement).fontSize) el.style.removeProperty('font-size');
    if (!el.getAttribute('style')) { el.removeAttribute('style'); if (el.tagName === 'SPAN' && !el.attributes.length) el.replaceWith(...el.childNodes); }
   });
   for (let k = 0; k < 6 && ed.querySelector(NEST); k++) this.liftBlocks();
   for (let k = 0, x; k < 500 && (x = ed.querySelector(LISTS)); k++) {
    if (x.tagName === 'LI') { const up = x.parentElement; up.after(...Array.from(up.children).filter(c => c.tagName === 'LI')); continue; }
    const prev = x.previousElementSibling;
    if (/^(UL|OL)$/.test(x.tagName) && prev && prev.tagName === 'LI') { prev.append(x); continue; }
    const li = document.createElement('li'); if (/^(UL|OL)$/.test(x.tagName)) li.style.listStyle = 'none';
    x.replaceWith(li); li.append(x);
   }
   // quotes in a row are one quote in every file format
   for (let q; (q = ed.querySelector(QUOTES));) { const first = q.previousElementSibling; for (const x of [first, q]) if (Array.from(x.childNodes).some(bare)) { const w = document.createElement('p'); w.append(...x.childNodes); x.append(w); } first.append(...q.childNodes); q.remove(); }
   let p = null;
   for (const n of Array.from(ed.childNodes)) {
    if (n.nodeName === 'LI') { const ul = document.createElement('ul'); n.replaceWith(ul); ul.append(n); p = null; continue; }
    if (!bare(n)) { if (n.nodeType === 1) p = null; continue; }
    const fresh = !p; if (fresh) { p = document.createElement('p'); n.before(p); }
    if (n.nodeName === 'BR') { if (fresh) p.append(n); else n.remove(); p = null; } else p.append(n);
   }
   if (keep) { try { s.setBaseAndExtent(...keep); } catch (_) { /* the caret's place is gone */ } }
  }
  snapshot(initial) {
   this.tidy();
   if (!initial) { root.WCaptions.renumber(this); root.WCites.renumber(this); }
   root.WHeadNum.renumber(this);
   const html = this.serial();
   const last = this.undoStack[this.undoStack.length - 1], meta = JSON.stringify([this.footnotes, this.comments, this.page]);
   if (last && last.html === html && last.meta === meta) return;
   this.undoStack.push({ html, meta, sel: this.saveSel() });
   if (this.undoStack.length > 200) this.undoStack.shift();
   if (!initial) this.redoStack = [];
   this.syncUndo();
  }
  syncUndo() { if (this.tbEls) { this.tbEls.undo.disabled = this.undoStack.length < 2; this.tbEls.redo.disabled = !this.redoStack.length; } }
  undo() {
   clearTimeout(this.snapT); this.snapshot();
   if (this.undoStack.length < 2) return;
   this.redoStack.push(this.undoStack.pop());
   this.restore(this.undoStack[this.undoStack.length - 1]);
  }
  redo() {
   const s = this.redoStack.pop(); if (!s) return;
   this.undoStack.push(s); this.restore(s);
  }
  restore(s) {
   this.ed.innerHTML = s.html;
   if (s.meta) { const [f, c, p] = JSON.parse(s.meta), moved = p && JSON.stringify(p) !== JSON.stringify(this.page); this.footnotes = f; this.comments = c; if (moved) { this.page = p; this.applyPage(); this.renderWatermark(); if (this.zoom === 'fit') this.applyZoom(); } this.renderFootnotes(); if (moved) this.drawPages(this.pageCount || 1); }
   this.loadSel(s.sel);
   this.tidy();
   this.ctx.changed(); this.paginate(); this.renderOutline(); this.syncUndo(); this.syncToolbar();
   s.html = this.serial(); // what the browser made of it, so the next undo does not see a new edit
  }
  saveSel() {
   const r = this.range(); if (!r) return null;
   const off = (node, o) => { const w = document.createTreeWalker(this.ed, NodeFilter.SHOW_TEXT); let n, sum = 0; while ((n = w.nextNode())) { if (n === node) return sum + o; sum += n.length; } return sum; };
   return [r.startContainer.nodeType === 3 ? off(r.startContainer, r.startOffset) : off(null, 0), r.endContainer.nodeType === 3 ? off(r.endContainer, r.endOffset) : null];
  }
  loadSel(sel) {
   if (!sel) return;
   const find = target => { const w = document.createTreeWalker(this.ed, NodeFilter.SHOW_TEXT); let n, sum = 0, last = null; while ((n = w.nextNode())) { if (sum + n.length >= target) return [n, target - sum]; sum += n.length; last = n; } return last ? [last, last.length] : [this.ed, 0]; };
   try {
    const a = find(sel[0]), b = sel[1] != null ? find(sel[1]) : a;
    const r = document.createRange(); r.setStart(a[0], a[1]); r.setEnd(b[0], b[1]);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
   } catch (_) { /* keep caret where the browser put it */ }
  }

  // ---------- pagination ----------
  applyPage() {
   const p = this.page, m = p.margin;
   this.sheet.style.width = p.w + 'px';
   this.ed.style.padding = m.top + 'px ' + m.right + 'px ' + m.bottom + 'px ' + m.left + 'px';
   this.ed.style.columnCount = p.cols > 1 ? String(p.cols) : '';
   this.ed.style.columnGap = p.cols > 1 ? '28px' : '';
   this.sheet.classList.toggle('pageless', !this.paged);
   this.renderRuler();
  }
  paginate() {
   if (!this.ed.isConnected) return;
   const p = this.page, m = p.margin, step = p.h + GAP;
   const blocks = Array.from(this.ed.children);
   for (const b of blocks) if (b.dataset.pg) { b.style.marginTop = b.dataset.pgm || ''; delete b.dataset.pg; delete b.dataset.pgm; if (!b.getAttribute('style')) b.removeAttribute('style'); }
   if (this.paged) {
    // measure everything once, then work the pushes out on paper: each push moves all later blocks by the same amount
    const base = this.ed.getBoundingClientRect().top, z = this.zoomFactor();
    const box = blocks.map(b => { const r = b.getBoundingClientRect(); return { top: (r.top - base) / z, h: r.height / z, mt: parseFloat(getComputedStyle(b).marginTop) || 0 }; });
    let shift = 0, breakTo = 0;
    const cols = this.page.cols > 1;
    blocks.forEach((b, i) => {
     const top = box[i].top + shift, height = box[i].h;
     const pageIdx = Math.max(0, Math.floor(top / step)), start = pageIdx * step + m.top, bottom = pageIdx * step + p.h - m.bottom;
     const forced = b.matches('hr.page-break');
     let to = 0;
     if (breakTo) { if (top < breakTo) to = breakTo; breakTo = 0; }
     else if (cols || forced) to = 0;
     else if (pageIdx && top < start - 1) to = start;
     else if (top + height > bottom + 1 && height < p.h - m.top - m.bottom && top > start + 1) to = start + step;
     if (forced) { breakTo = start + step; b.dataset.pg = '1'; b.dataset.pgm = b.style.marginTop || ''; }
     if (!(to - top > 0.5)) return;
     const gap = i ? Math.max(box[i].mt, box[i].top - box[i - 1].top - box[i - 1].h) : box[i].mt;
     if (!b.dataset.pg) { b.dataset.pg = '1'; b.dataset.pgm = b.style.marginTop || ''; }
     b.style.marginTop = gap + (to - top) + 'px';
     shift += to - top;
    });
   }
   this.tocPages();
   // the height kept from the last time would hide that the text got shorter; the view must not jump while it is measured
   const view = this.ed.closest('.dc-canvas'), sy = view ? view.scrollTop : 0; this.ed.style.minHeight = '';
   const total = this.ed.scrollHeight;
   const pages = this.paged ? Math.max(1, Math.ceil((total - 1) / step)) : 1;
   this.pageCount = pages;
   const minH = this.paged ? pages * step - GAP : total;
   this.ed.style.minHeight = minH + 'px'; if (view && view.scrollTop !== sy) view.scrollTop = sy;
   this.drawPages(pages);
   if (this.placeImg) this.placeImg(); // the page may have moved under the picture's frame
  }
  pageStep() { return this.page.h + GAP; }
  // page numbers in tables of contents: shown and saved, but not part of what undo compares
  tocPages() {
   const as = this.ed.querySelectorAll('nav.ws-toc a'); if (!as.length) return;
   const base = this.ed.getBoundingClientRect().top, z = this.zoomFactor(), step = this.page.h + GAP, one = this.page.cols > 1;
   for (const a of as) { const href = a.getAttribute('href') || '', t = this.paged && !one && href.length > 1 ? this.ed.querySelector('#' + CSS.escape(href.slice(1))) : null, n = t ? String(Math.max(0, Math.floor(((t.getBoundingClientRect().top || (t.parentElement || t).getBoundingClientRect().top) - base) / z / step + .001)) + 1) : ''; if ((a.dataset.p || '') !== n) { if (n) a.dataset.p = n; else delete a.dataset.p; } }
  }
  drawPages(n) {
   const p = this.page, layer = this.pagesLayer;
   if (!this.paged) { layer.innerHTML = ''; return; }
   while (layer.children.length > n) layer.lastChild.remove();
   while (layer.children.length < n) layer.append(h('div.dc-page', null, h('div.hf.head'), h('div.hf.foot')));
   Array.from(layer.children).forEach((pg, i) => {
    pg.style.top = i * (p.h + GAP) + 'px'; pg.style.height = p.h + 'px';
    const head = pg.firstChild, foot = pg.lastChild;
    head.style.cssText = 'left:' + p.margin.left + 'px;right:' + p.margin.right + 'px;top:' + Math.max(24, p.margin.top / 2 - 10) + 'px';
    foot.style.cssText = 'left:' + p.margin.left + 'px;right:' + p.margin.right + 'px;bottom:' + Math.max(20, p.margin.bottom / 2 - 10) + 'px';
    const hHtml = p.diffFirst && i === 0 ? p.headerFirst : p.header;
    const fHtml = p.diffFirst && i === 0 ? p.footerFirst : p.footer;
    head.innerHTML = this.hfHtml(hHtml, i, n);
    foot.innerHTML = this.hfHtml(fHtml, i, n);
   });
  }
  hfHtml(html, i, n) {
   if (!html) return '';
   const d = new Date();
   const dateStr = d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
   const titleStr = (this.ctx.doc && this.ctx.doc.name) || '';
   return String(html).replace(/\{page\}/g, i + 1).replace(/\{pages\}/g, n).replace(/\{date\}/g, dateStr).replace(/\{title\}/g, root.WXml.escHtml(titleStr));
  }
  zoomFactor() { return parseFloat(this.sheet.style.zoom) || 1; }
  applyZoom() {
   let z = this.zoom;
   if (z === 'fit') z = Math.min(200, Math.max(25, Math.floor((this.canvas.clientWidth - 32) / this.page.w * 100)));
   this.sheet.style.zoom = z / 100;
   this.tbEls.zoom.set(this.zoom === 'fit' ? WT('맞춤') : z + '%');
   this.renderRuler();
  }

  // ---------- inserts ----------
  insertHtml(html) { this.ed.focus({ preventScroll: true }); document.execCommand('insertHTML', false, html); this.dirty(); }
  async insertLink() {
   const r = this.range(); if (!r) return;
   const a = this.closest('a');
   const text = h('input', { value: a ? a.textContent : r.toString(), placeholder: WT('표시할 텍스트') });
   const url = h('input', { value: a ? a.getAttribute('href') : '', placeholder: 'https://' });
   const body = h('div.stack', null, h('div.field', null, h('label', { text: WT('텍스트') }), text), h('div.field', null, h('label', { text: WT('링크') }), url));
   const v = await dialog({ title: a ? WT('링크 수정') : WT('링크 삽입'), size: 'narrow', body, actions: a ? [{ label: WT('링크 삭제'), value: 'remove', kind: 'text danger' }, { label: WT('취소'), value: null }, { label: WT('적용'), value: 'ok', default: true }] : [{ label: WT('취소'), value: null }, { label: WT('적용'), value: 'ok', default: true }] });
   this.restoreRange(r);
   if (v === 'remove' && a) { a.replaceWith(...a.childNodes); this.dirty(); return; }
   if (v !== 'ok' || !url.value.trim()) return;
   let href = url.value.trim(); if (!/^[a-z]+:/i.test(href) && !href.startsWith('#')) href = (/@/.test(href) ? 'mailto:' : 'https://') + href;
   if (/^javascript:/i.test(href)) return;
   if (a) { a.href = href; a.textContent = text.value || href; this.dirty(); }
   else this.insertHtml('<a href="' + root.WXml.escHtml(href) + '">' + root.WXml.escHtml(text.value || href) + '</a>');
  }
  async insertImage() {
   const r = this.range();
   const img = await this.ctx.host.call('pickImage', {}).catch(e => { this.ctx.app.errorDialog(WT('이미지를 넣지 못했습니다'), e); return null; });
   if (!img || !img.data) return;
   const mime = root.WFormats.mimeOf(root.WFormats.extOf(img.name));
   this.restoreRange(r);
   this.insertImageSrc('data:' + mime + ';base64,' + img.data);
  }
  insertImageSrc(src) {
   const probe = new Image();
   probe.onload = () => {
    const maxW = this.page.w - this.page.margin.left - this.page.margin.right;
    const w = Math.min(maxW, probe.naturalWidth), hgt = Math.round(probe.naturalHeight * w / probe.naturalWidth);
    this.insertHtml('<img src="' + src + '" width="' + w + '" height="' + hgt + '" alt="">');
   };
   probe.onerror = () => snackbar(WT('이미지를 읽지 못했습니다.'));
   probe.src = src;
  }
  tablePicker(anchor) {
   const r = this.range();
   const grid = h('div.dc-tgrid');
   const label = h('div.t-label-m.muted', { text: WT('표 삽입'), style: { padding: '4px 8px' } });
   for (let y = 1; y <= 8; y++) for (let x = 1; x <= 10; x++) {
    const c = h('button', { type: 'button', 'data-x': x, 'data-y': y });
    c.addEventListener('pointerenter', () => { grid.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.x <= x && +b.dataset.y <= y)); label.textContent = x + ' × ' + y; });
    c.addEventListener('click', () => { root.WUI.closeMenus(0); this.restoreRange(r); this.insertTable(y, x); });
    grid.append(c);
   }
   menu(anchor, [{ node: label }, { node: grid }], { focus: false });
  }
  insertTable(rows, cols) {
   const w = Math.floor((this.page.w - this.page.margin.left - this.page.margin.right) / cols);
   const tr = '<tr>' + Array.from({ length: cols }, () => '<td style="width:' + Math.round(w * 0.75) + 'pt"><p><br></p></td>').join('') + '</tr>';
   const t = this.insertBlock('<table><tbody>' + tr.repeat(rows) + '</tbody></table>');
   const first = t && t.querySelector('td p');
   if (first) { const r = document.createRange(); r.setStart(first, 0); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  }
  insertPageBreak() { this.insertBlock('<hr class="page-break">'); }
  // put a block after the paragraph holding the caret (never over the selected text), with an empty paragraph after it
  insertBlock(html) {
   const r = this.range() || this.savedRange;
   let top = null;
   if (r) { let n = r.endContainer; while (n && n.parentNode !== this.ed) n = n.parentNode; top = n && n.nodeType === 1 ? n : null; }
   const tmp = document.createElement('div'); tmp.innerHTML = html;
   const node = tmp.firstElementChild;
   const after = document.createElement('p'); after.innerHTML = '<br>';
   if (top && !top.textContent.trim() && !top.querySelector('img, table')) top.replaceWith(node);
   else if (top) top.after(node);
   else this.ed.append(node);
   if (!node.nextElementSibling || node.nextElementSibling.tagName === 'TABLE' || node.nextElementSibling.tagName === 'HR') node.after(after);
   const nx = node.nextElementSibling;
   const sel = getSelection(), rr = document.createRange(); rr.setStart(nx, 0); rr.collapse(true); sel.removeAllRanges(); sel.addRange(rr);
   this.ed.focus({ preventScroll: true });
   this.snapshot(); this.dirty();
   return node;
  }
  insertSpecial() {
   const r = this.range();
   const grid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(12, 32px)', gap: '2px', padding: '8px' } });
   for (const ch of SPECIAL) { const b = h('button.ib.sm.sl', { type: 'button', text: ch, style: { fontSize: '16px', width: '32px', height: '32px' } }); b.addEventListener('click', () => { this.restoreRange(r); this.insertHtml(root.WXml.escHtml(ch)); }); grid.append(b); }
   dialog({ title: WT('특수 문자'), body: grid, actions: [{ label: WT('닫기'), value: true, default: true }] });
  }
  insertDate() { const d = new Date(); this.insertHtml(d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.'); }
  async cropImage(img) {
   const r = await root.WCrop.open(img.src); if (!r || !img.isConnected) return;
   const w = img.offsetWidth * r.w, hh = img.offsetHeight * r.h;
   img.src = r.src; img.setAttribute('width', Math.max(1, Math.round(w))); img.setAttribute('height', Math.max(1, Math.round(hh))); img.style.width = ''; img.style.height = '';
   this.hideImageTools(); this.dirty(); this.snapshot();
  }
  // what the table of contents shows; every heading gets an id of its own (a copied heading brings its old one along)
  tocHtml() {
   const seen = new Set(), stamp = Date.now().toString(36);
   return WT('<div class="toc-head"><span>목차</span><button type="button" class="toc-refresh">목차 업데이트</button></div>{0}', Array.from(this.ed.querySelectorAll('h1, h2, h3, h4')).filter(x => x.textContent.trim()).map((x, i) => {
    if (!/^h-\w+$/.test(x.id) || seen.has(x.id)) x.id = 'h-' + stamp + i;
    seen.add(x.id);
    return '<a href="#' + x.id + '" style="margin-left:' + (+x.tagName[1] - 1) * 16 + 'pt">' + root.WXml.escHtml(x.textContent.trim()) + '</a>';
   }).join(''));
  }
  insertToc() {
   if (this.ed.querySelector('nav.ws-toc:not(.ws-lof)')) { this.updateToc(); return; }
   const html = this.tocHtml();
   if (!html.includes('<a ')) { snackbar(WT('목차를 만들려면 제목 1~4 스타일을 쓴 단락이 필요합니다.')); return; }
   this.insertHtml('<nav class="ws-toc" contenteditable="false">' + html + '</nav><p><br></p>');
  }
  updateToc() {
   const old = this.ed.querySelector('nav.ws-toc:not(.ws-lof)');
   if (!old) return this.insertToc();
   old.innerHTML = this.tocHtml(); this.dirty(); this.snapshot(); snackbar(WT('목차를 업데이트했습니다.'));
  }
  renderWatermark() {
   if (!this.wmLayer) return;
   const wm = this.page.watermark;
   if (!wm || !wm.text) { this.wmLayer.hidden = true; this.wmLayer.innerHTML = ''; return; }
   this.wmLayer.hidden = false;
   this.wmLayer.className = 'dc-watermark' + (wm.angle === 'horiz' ? ' horiz' : '');
   this.wmLayer.innerHTML = '';
   const col = wm.color ? '#' + String(wm.color).replace(/^#/, '') : root.WPaper.INK.slate;
   const sp = h('span', { text: wm.text, style: { opacity: String(wm.opacity != null ? wm.opacity : 0.14), color: col } });
   this.wmLayer.append(sp);
  }
  async watermarkDialog() {
   const cur = this.page.watermark || { text: '', opacity: 0.14, angle: 'diag' };
   const txt = h('input', { value: cur.text || '', placeholder: WT('비우면 워터마크 제거 (예: 대외비)') });
   const presets = h('div.dc-hf-chips', null, [WT('대외비'), WT('사본'), WT('초안'), WT('기밀'), ''].map(p => button(p || WT('없음'), { kind: 'tonal xs', onclick: () => { txt.value = p; } })));
   const op = h('input', { type: 'range', min: '5', max: '40', value: String(Math.round((cur.opacity != null ? cur.opacity : 0.14) * 100)) });
   const ang = h('select', null, h('option', { value: 'diag', text: WT('대각선'), selected: (cur.angle || 'diag') === 'diag' || null }), h('option', { value: 'horiz', text: WT('가로'), selected: cur.angle === 'horiz' || null }));
   const ok = await dialog({
    title: WT('워터마크 설정'), size: 'narrow',
    body: h('div.stack', null, presets, h('div.field', null, h('label', { text: WT('문구') }), txt), h('div.field', null, h('label', { text: WT('투명도') }), op), h('div.field', null, h('label', { text: WT('방향') }), ang)),
    actions: [{ label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }]
   });
   if (!ok) return;
   const val = txt.value.trim();
   this.page.watermark = val ? { text: val, opacity: +op.value / 100, angle: ang.value, color: root.WPaper.INK.slate } : null;
   this.renderWatermark(); this.ctx.changed(); this.snapshot();
  }
  async equationDialog(existingEl) {
   const r = this.range() || this.savedRange;
   const inp = h('input', { value: existingEl ? (existingEl.dataset.eq || '') : '', placeholder: WT('예: x = {-b pm sqrt{b^2 - 4ac}} over {2a}') });
   const prev = h('div.dc-eq-prev');
   const refresh = () => { prev.textContent = root.WFlow.formatHwpEq(inp.value) || WT('수식 미리보기'); };
   inp.addEventListener('input', refresh); refresh();
   const snippets = [[WT('분수'), 'a over b'], [WT('루트'), 'sqrt{x}'], [WT('합계'), 'sum_{i=1}^{n}'], [WT('적분'), 'int_{a}^{b}'], [WT('제곱'), 'x^2'], ['α', 'alpha'], ['β', 'beta'], ['θ', 'theta'], ['π', 'pi'], ['Σ', 'sum'], ['Δ', 'delta'], ['±', 'pm'], ['≠', 'ne'], ['≤', 'le'], ['≥', 'ge']];
   const btns = h('div.dc-eq-btns', null, snippets.map(([l, code]) => { const b = h('button', { type: 'button', text: l }); b.onclick = () => { inp.value += (inp.value ? ' ' : '') + code; inp.focus(); refresh(); }; return b; }));
   const ok = await dialog({
    title: WT('수식 편집기'), size: 'narrow',
    body: h('div.stack', { style: { gap: '10px' } }, btns, h('div.field', null, h('label', { text: WT('수식 문법 (한글/텍스트)') }), inp), prev),
    actions: [{ label: WT('취소'), value: false }, { label: WT('삽입'), value: true, default: true }]
   });
   if (!ok || !inp.value.trim()) return;
   const eq = inp.value.trim();
   if (existingEl) { existingEl.dataset.eq = eq; existingEl.textContent = root.WFlow.formatHwpEq(eq); this.dirty(); return; }
   this.restoreRange(r);
   this.insertHtml('<span class="ws-eq" data-eq="' + root.WXml.escHtml(eq) + '" contenteditable="false">' + root.WXml.escHtml(root.WFlow.formatHwpEq(eq)) + '</span>&nbsp;');
  }
  async insertBookmark() {
   const r = this.range() || this.savedRange;
   const name = await prompt(WT('책갈피 삽입'), '', { label: WT('책갈피 이름 (공백 없이)') });
   if (!name || !name.trim()) return;
   const id = name.trim().replace(/[^\wㄱ-힝-]/g, '_');
   this.restoreRange(r);
   this.insertHtml(WT('<a class="ws-bm" id="bm-{0}" data-bm="{1}" title="책갈피: {2}"></a>', root.WXml.escHtml(id), root.WXml.escHtml(id), root.WXml.escHtml(id)));
   if (!this.outline.hidden) this.renderOutline();
   snackbar(WT('책갈피 ‘{0}’를 넣었습니다.', id));
  }
  transformText(mode) {
   const r = this.range();
   if (!r || r.collapsed) return snackbar(WT('변환할 글자를 먼저 선택하세요.'));
   const src = r.toString();
   let out = src;
   if (mode === 'upper') out = src.toUpperCase();
   else if (mode === 'lower') out = src.toLowerCase();
   else if (mode === 'title') out = src.replace(/\b\w/g, c => c.toUpperCase());
   else if (mode === 'half') out = src.replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, ' ');
   else if (mode === 'full') out = src.replace(/[!-~]/g, c => String.fromCharCode(c.charCodeAt(0) + 0xFEE0)).replace(/ /g, '\u3000');
   document.execCommand('insertText', false, out);
   this.dirty();
  }
  toggleFocusMode() {
   this.focusMode = !this.focusMode;
   document.documentElement.classList.toggle('focus-mode', this.focusMode);
   snackbar(this.focusMode ? WT('집중 모드 (Esc 또는 F11로 종료)') : WT('집중 모드를 종료했습니다.'));
  }
  tableStylePreset(preset) {
   const cell = this.cellAt(); if (!cell) return;
   const tbl = cell.closest('table'); if (!tbl) return;
   const P = {
    default: { hdr: '#F1F3F4', hdrFg: '#1F1F1F', alt: '#FFFFFF', bd: '1px solid #9AA0A6', sideOnly: false },
    navy: { hdr: '#1E3A8A', hdrFg: '#FFFFFF', alt: '#EFF6FF', bd: '1px solid #CBD5E1', sideOnly: false },
    stripe: { hdr: '#374151', hdrFg: '#FFFFFF', alt: '#F3F4F6', bd: '1px solid #D1D5DB', sideOnly: false },
    green: { hdr: '#14532D', hdrFg: '#FFFFFF', alt: '#F0FDF4', bd: '1px solid #BBF7D0', sideOnly: false },
    minimal: { hdr: '#FFFFFF', hdrFg: '#111827', alt: '#FAFAFA', bd: '1px solid #E5E7EB', sideOnly: true }
   }[preset] || null;
   if (!P) return;
   tbl.classList.remove('borderless');
   Array.from(tbl.rows).forEach((tr, ri) => {
    Array.from(tr.cells).forEach(td => {
     if (ri === 0) { td.style.backgroundColor = P.hdr; td.style.color = P.hdrFg; td.style.fontWeight = '700'; }
     else { td.style.backgroundColor = ri % 2 === 0 ? P.alt : root.WPaper.INK.white; td.style.color = root.WPaper.INK.text; td.style.fontWeight = ''; }
     if (P.sideOnly) { td.style.borderLeft = 'none'; td.style.borderRight = 'none'; td.style.borderTop = ri === 0 ? '2px solid #111827' : P.bd; td.style.borderBottom = ri === 0 ? '1.5px solid #111827' : P.bd; }
     else { td.style.borderTop = td.style.borderRight = td.style.borderBottom = td.style.borderLeft = P.bd; }
    });
   });
   this.dirty();
  }
  sortTable(desc) {
   const cell = this.cellAt(); if (!cell) return;
   const tbl = cell.closest('table'); if (!tbl || tbl.rows.length < 3) return snackbar(WT('정렬할 데이터 행이 2줄 이상 필요합니다.'));
   const ci = cell.cellIndex;
   const tbody = tbl.tBodies[0] || tbl;
   const rows = Array.from(tbody.rows).slice(1); // preserve header row 0
   rows.sort((a, b) => {
    const ta = (a.cells[ci] && a.cells[ci].textContent || '').trim();
    const tb = (b.cells[ci] && b.cells[ci].textContent || '').trim();
    const na = parseFloat(ta.replace(/,/g, '')), nb = parseFloat(tb.replace(/,/g, ''));
    const d = !isNaN(na) && !isNaN(nb) ? na - nb : ta.localeCompare(tb, 'ko', { numeric: true });
    return desc ? -d : d;
   });
   rows.forEach(r => tbody.append(r));
   this.dirty();
  }
  compareDialog() { return root.WDocCompare.open(this); }
  async headerFooter() {
   const p = this.page;
   const txt = v => String(v || '').replace(/<[^>]+>/g, '');
   const head = h('input', { value: txt(p.header), placeholder: WT('비워 두면 표시하지 않습니다') });
   const foot = h('input', { value: txt(p.footer), placeholder: WT('예: {page} / {pages}') });
   const head1 = h('input', { value: txt(p.headerFirst), placeholder: WT('첫 페이지 머리글') });
   const foot1 = h('input', { value: txt(p.footerFirst), placeholder: WT('첫 페이지 바닥글') });
   const diffSw = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(!!p.diffFirst), 'aria-label': WT('첫 페이지 다르게') });
   const firstRow = h('div.stack', { hidden: !p.diffFirst }, h('div.field', null, h('label', { text: WT('첫 페이지 머리글') }), head1), h('div.field', null, h('label', { text: WT('첫 페이지 바닥글') }), foot1));
   diffSw.onclick = () => { const on = diffSw.getAttribute('aria-checked') !== 'true'; diffSw.setAttribute('aria-checked', String(on)); firstRow.hidden = !on; };
   let activeInput = foot;
   [head, foot, head1, foot1].forEach(el => el.addEventListener('focus', () => { activeInput = el; }));
   const chips = h('div.dc-hf-chips', null, [['{page}', WT('쪽 번호')], ['{pages}', WT('전체 쪽')], ['{date}', WT('날짜')], ['{title}', WT('문서 제목')]].map(([tok, lbl]) => button(lbl, { kind: 'tonal xs', onclick: () => { activeInput.value += (activeInput.value ? ' ' : '') + tok; activeInput.focus(); } })));
   const body = h('div.stack', null,
    h('div.field', null, h('label', { text: WT('머리글') }), head),
    h('div.field', null, h('label', { text: WT('바닥글') }), foot),
    h('div.row', null, h('span', { text: WT('첫 페이지 다르게') }), diffSw),
    firstRow,
    chips,
    h('span.t-body-s.muted', { text: WT('{page}, {pages}, {date}, {title} 표시자는 자동으로 바뀝니다.') }));
   const ok = await dialog({ title: WT('머리글과 바닥글'), body, actions: [{ label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }] });
   if (!ok) return;
   const wrap = v => v.trim() ? '<p style="text-align:center">' + root.WXml.escHtml(v.trim()) + '</p>' : '';
   p.header = wrap(head.value); p.footer = wrap(foot.value);
   p.diffFirst = diffSw.getAttribute('aria-checked') === 'true';
   p.headerFirst = wrap(head1.value); p.footerFirst = wrap(foot1.value);
   this.drawPages(this.pageCount || 1); this.ctx.changed(); this.snapshot();
  }
  pageNumbers() { this.page.footer = '<p style="text-align:center">{page}</p>'; this.drawPages(this.pageCount || 1); this.ctx.changed(); this.snapshot(); snackbar(WT('쪽 번호를 바닥글에 넣었습니다.')); }
  async pageSetup() {
   const p = this.page;
   const cur = Object.keys(PAGE_SIZES).find(k => { const [w, hh] = PAGE_SIZES[k]; return (w === p.w && hh === p.h) || (w === p.h && hh === p.w); }) || 'A4';
   const size = h('select', null, Object.keys(PAGE_SIZES).map(k => h('option', { value: k, text: k, selected: k === cur || null })));
   const orient = h('select', null, h('option', { value: 'p', text: WT('세로'), selected: p.w <= p.h || null }), h('option', { value: 'l', text: WT('가로'), selected: p.w > p.h || null }));
   const colsSel = h('select', null, [1, 2, 3].map(n => h('option', { value: String(n), text: WT('{0}단', n), selected: (p.cols || 1) === n || null })));
   const mm = px => Math.round(px / 96 * 25.4 * 10) / 10;
   const num = v => h('input', { type: 'number', min: '0', step: '1', value: mm(v) });
   const mt = num(p.margin.top), mb = num(p.margin.bottom), ml = num(p.margin.left), mr = num(p.margin.right);
   const f = (l, el) => h('div.field', null, h('label', { text: l }), el);
   const body = h('div.stack', null, h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' } }, f(WT('용지 크기'), size), f(WT('방향'), orient), f(WT('다단'), colsSel)),
    h('div.t-label-l', { text: WT('여백 (mm)'), style: { color: 'var(--on-surface)' } }), h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' } }, f(WT('위'), mt), f(WT('아래'), mb), f(WT('왼쪽'), ml), f(WT('오른쪽'), mr)),
    h('div.row', null, h('span', { text: WT('페이지로 나누어 보기') }), (() => { const s = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(this.paged) }); s.onclick = () => s.setAttribute('aria-checked', String(s.getAttribute('aria-checked') !== 'true')); this._pgSwitch = s; return s; })()));
   const ok = await dialog({ title: WT('페이지 설정'), body, actions: [{ label: WT('취소'), value: false }, { label: WT('확인'), value: true, default: true }] });
   if (!ok) return;
   let [w, hh] = PAGE_SIZES[size.value];
   if (orient.value === 'l') [w, hh] = [hh, w];
   const px = v => Math.max(0, Math.round((+v || 0) / 25.4 * 96));
   Object.assign(p, { w, h: hh, cols: +colsSel.value || 1, margin: { top: px(mt.value), bottom: px(mb.value), left: px(ml.value), right: px(mr.value) } });
   this.paged = this._pgSwitch.getAttribute('aria-checked') === 'true';
   this.applyPage(); this.paginate(); this.applyZoom(); this.ctx.changed(); this.snapshot();
  }

  // ---------- ruler, marks, char spacing, footnotes, comments, track changes ----------
  toggleMarks() {
   this.showMarks = !this.showMarks;
   this.ed.classList.toggle('show-marks', this.showMarks);
   if (this.tbEls && this.tbEls.marks) this.tbEls.marks.setAttribute('aria-pressed', String(this.showMarks));
   root.WStore.setSetting('showMarks', this.showMarks);
  }
  toggleRuler() {
   this.showRuler = !this.showRuler;
   this.ruler.hidden = !this.showRuler;
   root.WStore.setSetting('ruler', this.showRuler);
   if (this.showRuler) this.renderRuler();
  }
  renderRuler() {
   if (!this.ruler || !this.showRuler) return;
   const z = this.zoomFactor();
   const w = this.page.w * z;
   const cmPx = 96 / 2.54 * z;
   const ml = this.page.margin.left * z, mr = this.page.margin.right * z;
   this.ruler.innerHTML = '';
   this.ruler.style.width = w + 'px';
   // Left/right margin shading
   this.ruler.append(
    h('div.rl-shade', { style: { left: '0', width: ml + 'px' } }),
    h('div.rl-shade', { style: { right: '0', width: mr + 'px' } }));
   const totalCm = Math.floor(this.page.w / (96 / 2.54));
   for (let i = 0; i <= totalCm; i++) {
    const x = i * cmPx;
    if (x > w - 4) break;
    this.ruler.append(h('span.rl-tick', { style: { left: x + 'px' } }, h('b', { text: String(i) })));
    if (i < totalCm && x + cmPx / 2 < w) this.ruler.append(h('span.rl-half', { style: { left: (x + cmPx / 2) + 'px' } }));
   }
   this.tabStops.forEach((pos, idx) => {
    const st = h('span.rl-tab', { style: { left: (pos * z) + 'px' }, title: WT('탭 정지점 (클릭하여 제거)') });
    st.addEventListener('click', e => { e.stopPropagation(); this.tabStops.splice(idx, 1); this.renderRuler(); });
    this.ruler.append(st);
   });
   const mkHandle = (cls, leftPx, side) => {
    const hd = h('span.rl-handle.' + cls, { style: { left: leftPx + 'px' }, title: side === 'l' ? WT('왼쪽 여백') : WT('오른쪽 여백') });
    hd.addEventListener('pointerdown', e => {
     e.preventDefault(); e.stopPropagation(); hd.setPointerCapture(e.pointerId);
     const sx = e.clientX, orig = side === 'l' ? this.page.margin.left : this.page.margin.right;
     const mv = ev => {
      const dx = (ev.clientX - sx) / this.zoomFactor();
      if (side === 'l') this.page.margin.left = Math.max(12, Math.min(this.page.w / 2 - 24, Math.round(orig + dx)));
      else this.page.margin.right = Math.max(12, Math.min(this.page.w / 2 - 24, Math.round(orig - dx)));
      this.applyPage(); this.drawPages(this.pageCount || 1);
     };
     const up = () => { hd.removeEventListener('pointermove', mv); hd.removeEventListener('pointerup', up); this.paginate(); this.ctx.changed(); this.snapshot(); };
     hd.addEventListener('pointermove', mv); hd.addEventListener('pointerup', up);
    });
    return hd;
   };
   this.ruler.append(mkHandle('l', ml, 'l'), mkHandle('r', w - mr, 'r'));
   if (!this._rulerClick) {
    this._rulerClick = true;
    this.ruler.addEventListener('click', e => {
     if (e.target.closest('.rl-handle,.rl-tab')) return;
     const rr = this.ruler.getBoundingClientRect();
     const px = Math.round((e.clientX - rr.left) / this.zoomFactor());
     this.tabStops.push(px); this.renderRuler();
    });
   }
  }
  async charSpacingDialog() {
   const r = this.range();
   const ls = h('input', { type: 'number', step: '0.5', min: '-5', max: '20', value: '0' });
   const sx = h('input', { type: 'number', step: '5', min: '50', max: '200', value: '100' });
   const body = h('div.stack', null,
    h('div.field', null, h('label', { text: WT('자간 (pt, 음수=좁게 / 양수=넓게)') }), ls),
    h('div.field', null, h('label', { text: WT('장평 (%, 50~200)') }), sx));
   const ok = await dialog({ title: WT('글자 간격 · 장평'), size: 'narrow', body, actions: [{ label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }] });
   if (!ok) return;
   this.restoreRange(r);
   const rr = this.range(); if (!rr || rr.collapsed) { snackbar(WT('적용할 글자를 먼저 선택해 주세요.')); return; }
   const lsV = parseFloat(ls.value) || 0, sxV = Math.max(50, Math.min(200, parseFloat(sx.value) || 100));
   const sp = document.createElement('span');
   if (lsV) sp.style.letterSpacing = lsV + 'pt';
   if (sxV !== 100) { sp.dataset.sx = String(sxV); sp.style.display = 'inline-block'; sp.style.transform = 'scaleX(' + (sxV / 100).toFixed(2) + ')'; sp.style.transformOrigin = 'left center'; }
   try { rr.surroundContents(sp); } catch (_) { const frag = rr.extractContents(); sp.append(frag); rr.insertNode(sp); }
   this.dirty();
  }
  async setColumns(n) {
   this.page.cols = Math.max(1, Math.min(3, n));
   this.applyPage(); this.paginate(); this.ctx.changed(); this.snapshot();
   snackbar(WT('{0}단으로 설정했습니다.', this.page.cols));
  }
  async insertFootnote() {
   const r = this.range() || this.savedRange;
   const id = String(1 + this.footnotes.reduce((n, f) => Math.max(n, +f.id || 0), 0));
   const ta = h('textarea', { rows: '3', placeholder: WT('각주 내용을 입력하세요') });
   const ok = await dialog({ title: WT('각주 삽입'), size: 'narrow', body: h('div.field', null, h('label', { text: WT('각주 내용') }), ta), actions: [{ label: WT('취소'), value: false }, { label: WT('삽입'), value: true, default: true }] });
   if (!ok) return;
   this.footnotes.push({ id, html: '<p>' + root.WXml.escHtml(ta.value.trim() || WT('각주 내용')) + '</p>' });
   this.restoreRange(r);
   this.insertHtml('<sup class="ws-fn" data-fn="' + id + '" contenteditable="false">' + id + '</sup>');
   this.numberFootnotes(); this.renderFootnotes(); this.snapshot();
  }
  // footnote numbers follow the order in the text
  numberFootnotes() {
   const order = [], marks = Array.from(this.ed.querySelectorAll('sup.ws-fn'));
   for (const el of marks) { const f = this.footnotes.find(x => x.id === el.dataset.fn); if (f && !order.includes(f)) order.push(f); }
   for (const f of this.footnotes) if (!order.includes(f)) order.push(f);
   const to = new Map(order.map((f, i) => [f.id, String(i + 1)]));
   for (const el of marks) { const n = to.get(el.dataset.fn); if (n && (el.dataset.fn !== n || el.textContent !== n)) { el.dataset.fn = n; el.textContent = n; } }
   order.forEach((f, i) => { f.id = String(i + 1); });
   this.footnotes = order;
  }
  renderFootnotes() {
   if (!this.fnBox) return;
   if (!this.footnotes.length) { this.fnBox.hidden = true; this.fnBox.innerHTML = ''; return; }
   this.fnBox.hidden = false;
   this.fnBox.innerHTML = '';
   const p = this.page;
   this.fnBox.style.padding = '12px ' + p.margin.right + 'px 16px ' + p.margin.left + 'px';
   this.fnBox.append(h('div.fn-head', { text: WT('각주') }));
   this.footnotes.forEach((fn, idx) => {
    const inp = h('input.fn-inp', { value: String(fn.html || '').replace(/<[^>]+>/g, ''), 'aria-label': WT('각주 {0}', fn.id) });
    inp.addEventListener('input', () => { fn.html = '<p>' + root.WXml.escHtml(inp.value) + '</p>'; this.ctx.changed(); });
    const del = iconButton('close', WT('각주 삭제'), () => {
     this.footnotes.splice(idx, 1);
     this.ed.querySelectorAll('sup.ws-fn[data-fn="' + fn.id + '"]').forEach(el => el.remove());
     this.numberFootnotes(); this.renderFootnotes(); this.dirty(); this.snapshot();
    }, 'sm');
    this.fnBox.append(h('div.fn-row', null, h('b.fn-num', { text: fn.id }), inp, del));
   });
  }
  async insertComment() {
   const r = this.range() || this.savedRange;
   const ta = h('textarea', { rows: '3', placeholder: WT('메모를 입력하세요') });
   const ok = await dialog({ title: WT('메모 삽입'), size: 'narrow', body: h('div.field', null, h('label', { text: WT('메모 내용') }), ta), actions: [{ label: WT('취소'), value: false }, { label: WT('삽입'), value: true, default: true }] });
   if (!ok || !ta.value.trim()) return;
   const id = 'c' + Date.now().toString(36);
   this.comments.push({ id, author: WT('사용자'), date: new Date().toISOString(), text: ta.value.trim(), resolved: false });
   if (r && !r.collapsed) {
    this.restoreRange(r);
    const rr = this.range();
    if (rr) {
     const sp = document.createElement('span');
     sp.className = 'ws-cm'; sp.dataset.cm = id;
     try { rr.surroundContents(sp); } catch (_) { sp.append(rr.extractContents()); rr.insertNode(sp); }
    }
   }
   this.dirty();
   this.openReviewPanel();
  }
  toggleTrackChanges() {
   this.trackChanges = !this.trackChanges;
   if (this.tbEls && this.tbEls.track) this.tbEls.track.setAttribute('aria-pressed', String(this.trackChanges));
   snackbar(this.trackChanges ? WT('변경 내용 추적을 켰습니다.') : WT('변경 내용 추적을 껐습니다.'));
   if (this.trackChanges) this.openReviewPanel();
  }
  openReviewPanel() {
   const panel = this.rightPanel;
   panel.hidden = false; panel.innerHTML = '';
   const close = () => { panel.hidden = true; if (this.zoom === 'fit') this.applyZoom(); };
   const wrap = h('div.stack.dc-review', { style: { display: 'grid', gap: '10px' } });
   const revs = Array.from(this.ed.querySelectorAll('ins.ws-ins, del.ws-del'));
   const sw = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(this.trackChanges), 'aria-label': WT('변경 내용 추적') });
   sw.onclick = () => { this.toggleTrackChanges(); sw.setAttribute('aria-checked', String(this.trackChanges)); };
   wrap.append(h('div.row', null, h('span', { text: WT('변경 내용 추적') }), sw));
   if (revs.length) {
    wrap.append(h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
     button(WT('모두 수락'), { kind: 'tonal xs', onclick: () => { this.acceptAllRevs(true); this.openReviewPanel(); } }),
     button(WT('모두 거절'), { kind: 'text xs danger', onclick: () => { this.acceptAllRevs(false); this.openReviewPanel(); } })));
    revs.forEach(el => {
     const isIns = el.tagName === 'INS';
     const card = h('div.rv-card', null,
      h('div.rv-head', null, h('span.rv-kind.' + (isIns ? 'ins' : 'del'), { text: isIns ? WT('삽입') : WT('삭제') }), h('span.muted', { text: el.dataset.author || WT('사용자') })),
      h('div.rv-text', { text: el.textContent.slice(0, 80) }),
      h('div.rv-acts', null,
       button(WT('수락'), { kind: 'tonal xs', onclick: () => { root.WDocCompare.settle(this.ed, el, true); this.dirty(); this.openReviewPanel(); } }),
       button(WT('거절'), { kind: 'text xs danger', onclick: () => { root.WDocCompare.settle(this.ed, el, false); this.dirty(); this.openReviewPanel(); } })));
     wrap.append(card);
    });
   }
   wrap.append(h('div.t-label-l', { text: WT('메모 ({0})', this.comments.length), style: { marginTop: '6px' } }),
    button(WT('메모 추가'), { kind: 'tonal xs', icon: 'comment', onclick: () => this.insertComment() }));
   if (!this.comments.length) wrap.append(h('p.t-body-s.muted', { text: WT('등록된 메모가 없습니다.') }));
   this.comments.forEach((cm, idx) => {
    const card = h('div.rv-card' + (cm.resolved ? '.resolved' : ''), null,
     h('div.rv-head', null, h('b', { text: cm.author || WT('사용자') }), h('span.muted', { text: cm.resolved ? WT('해결됨') : '' })),
     h('div.rv-text', { text: cm.text }),
     h('div.rv-acts', null,
      button(cm.resolved ? WT('다시 열기') : WT('해결'), { kind: 'text xs', onclick: () => { cm.resolved = !cm.resolved; this.ctx.changed(); this.openReviewPanel(); } }),
      button(WT('삭제'), { kind: 'text xs danger', onclick: () => { this.comments.splice(idx, 1); this.ed.querySelectorAll('.ws-cm[data-cm="' + cm.id + '"]').forEach(el => el.replaceWith(...el.childNodes)); this.dirty(); this.openReviewPanel(); } })));
    wrap.append(card);
   });
   panel.append(h('header', null, h('h3', { text: WT('검토 · 메모') }), iconButton('close', WT('닫기'), close)), h('div.scroll', null, wrap));
   root.WMotion.animate(panel, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
  }
  acceptAllRevs(accept) {
   this.ed.querySelectorAll('ins.ws-ins, del.ws-del').forEach(el => root.WDocCompare.settle(this.ed, el, accept));
   this.dirty();
  }

  // ---------- tables ----------
  cellAt() { return this.closest('td, th'); }
  moveCell(cell, d) {
   const cells = Array.from(cell.closest('table').querySelectorAll('td, th'));
   let i = cells.indexOf(cell) + d;
   if (i >= cells.length) { this.tableOp('rowBelow'); i = cells.length; }
   const next = Array.from(cell.closest('table').querySelectorAll('td, th'))[Math.max(0, i)];
   if (next) { const r = document.createRange(); r.selectNodeContents(next); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  }
  tableOp(op) {
   const cell = this.cellAt(); if (!cell) return;
   const tr = cell.parentNode, table = cell.closest('table');
   const col = Array.from(tr.children).indexOf(cell);
   const blank = () => { const td = document.createElement('td'); td.innerHTML = '<p><br></p>'; return td; };
   if (op === 'rowAbove' || op === 'rowBelow') { const n = document.createElement('tr'); for (let i = 0; i < tr.children.length; i++) { const td = blank(); td.style.width = tr.children[i].style.width; n.append(td); } tr.parentNode.insertBefore(n, op === 'rowAbove' ? tr : tr.nextSibling); }
   else if (op === 'colLeft' || op === 'colRight') table.querySelectorAll('tr').forEach(row => { const ref = row.children[col]; const td = blank(); if (ref) row.insertBefore(td, op === 'colLeft' ? ref : ref.nextSibling); else row.append(td); });
   else if (op === 'delRow') { if (table.querySelectorAll('tr').length <= 1) table.remove(); else tr.remove(); }
   else if (op === 'delCol') { if (tr.children.length <= 1) table.remove(); else table.querySelectorAll('tr').forEach(row => row.children[col] && row.children[col].remove()); }
   else if (op === 'delTable') table.remove();
   else if (op === 'borders') table.classList.toggle('borderless');
   else if (op === 'mergeRight') {
    const nx = cell.nextElementSibling;
    if (nx) { cell.colSpan = (cell.colSpan || 1) + (nx.colSpan || 1); while (nx.firstChild) cell.append(nx.firstChild); nx.remove(); }
   } else if (op === 'mergeDown') {
    const nextTr = tr.nextElementSibling;
    if (nextTr && nextTr.children[col]) {
     const below = nextTr.children[col];
     cell.rowSpan = (cell.rowSpan || 1) + (below.rowSpan || 1);
     while (below.firstChild) cell.append(below.firstChild);
     below.remove();
    }
   }
   this.dirty();
  }
  async splitCell() {
   const cell = this.cellAt(); if (!cell) return;
   const tr = cell.parentNode;
   const cs = cell.colSpan || 1, rs = cell.rowSpan || 1;
   if (cs > 1 || rs > 1) {
    cell.colSpan = 1; cell.rowSpan = 1;
    for (let k = 1; k < cs; k++) { const td = document.createElement('td'); td.innerHTML = '<p><br></p>'; cell.after(td); }
    let rEl = tr.nextElementSibling;
    for (let r = 1; r < rs && rEl; r++) {
     for (let k = 0; k < cs; k++) { const td = document.createElement('td'); td.innerHTML = '<p><br></p>'; rEl.append(td); }
     rEl = rEl.nextElementSibling;
    }
    this.dirty();
    return;
   }
   // Split normal cell into inner table columns/rows
   const colsInp = h('input', { type: 'number', min: '1', max: '6', value: '2' });
   const rowsInp = h('input', { type: 'number', min: '1', max: '6', value: '1' });
   const ok = await dialog({ title: WT('셀 나누기'), size: 'narrow', body: h('div.stack', null, h('div.field', null, h('label', { text: WT('줄(행) 수') }), rowsInp), h('div.field', null, h('label', { text: WT('칸(열) 수') }), colsInp)), actions: [{ label: WT('취소'), value: false }, { label: WT('나누기'), value: true, default: true }] });
   if (!ok) return;
   const rn = Math.max(1, Math.min(6, +rowsInp.value || 1)), cn = Math.max(1, Math.min(6, +colsInp.value || 2));
   const txt = cell.innerHTML;
   cell.innerHTML = '<table class="dc-subtbl"><tbody>' + Array.from({ length: rn }, (_, ri) => '<tr>' + Array.from({ length: cn }, (_, ci) => '<td>' + (ri === 0 && ci === 0 ? txt : '<p><br></p>') + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
   this.dirty();
  }
  async cellBorderDialog(anchor) {
   const cell = this.cellAt(); if (!cell) return;
   const sidesSel = h('select', null, [['all', WT('모든 테두리')], ['top', WT('위쪽')], ['bottom', WT('아래쪽')], ['left', WT('왼쪽')], ['right', WT('오른쪽')], ['none', WT('테두리 없음')]].map(([v, l]) => h('option', { value: v, text: l })));
   const styleSel = h('select', null, [['solid', WT('실선')], ['double', WT('이중선')], ['dashed', WT('파선')], ['dotted', WT('점선')]].map(([v, l]) => h('option', { value: v, text: l })));
   const wSel = h('select', null, [['0.75', WT('얇게 (0.75pt)')], ['1.5', WT('보통 (1.5pt)')], ['2.25', WT('굵게 (2.25pt)')], ['3', WT('매우 굵게 (3pt)')]].map(([v, l]) => h('option', { value: v, text: l })));
   const colInp = h('input', { type: 'color', value: root.WPaper.INK.text });
   const body = h('div.stack', null, h('div.field', null, h('label', { text: WT('적용 위치') }), sidesSel), h('div.field', null, h('label', { text: WT('선 종류') }), styleSel), h('div.field', null, h('label', { text: WT('굵기') }), wSel), h('div.field', null, h('label', { text: WT('색상') }), colInp));
   const ok = await dialog({ title: WT('셀 테두리 설정'), size: 'narrow', body, actions: [{ label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }] });
   if (!ok) return;
   const s = sidesSel.value;
   const css = s === 'none' ? 'none' : ((styleSel.value === 'double' ? Math.max(2.25, +wSel.value) : +wSel.value) + 'pt ' + styleSel.value + ' ' + colInp.value);
   if (s === 'all' || s === 'none') {
    cell.style.borderTop = cell.style.borderRight = cell.style.borderBottom = cell.style.borderLeft = css;
   } else {
    cell.style['border' + s[0].toUpperCase() + s.slice(1)] = css;
   }
   this.dirty();
  }
  tableCalc(mode) {
   const cell = this.cellAt(); if (!cell) return;
   const tr = cell.parentNode, tbody = tr.parentNode;
   const col = Array.from(tr.children).indexOf(cell);
   const rows = Array.from(tbody.children);
   const rowIdx = rows.indexOf(tr);
   const nums = [];
   const parseN = td => { const s = String(td.textContent || '').replace(/,/g, '').replace(/[₩$%\s]/g, ''); const n = parseFloat(s); return isFinite(n) ? n : null; };
   if (mode === 'upSum' || mode === 'upAvg' || mode === 'upCount') {
    for (let r = rowIdx - 1; r >= 0; r--) { const td = rows[r].children[col]; if (!td) continue; const n = parseN(td); if (n != null) nums.push(n); else if (nums.length) break; }
   } else {
    for (let c = col - 1; c >= 0; c--) { const td = tr.children[c]; if (!td) continue; const n = parseN(td); if (n != null) nums.push(n); else if (nums.length) break; }
   }
   if (!nums.length) { snackbar(WT('계산할 숫자 셀을 찾지 못했습니다.')); return; }
   let res;
   if (mode.endsWith('Sum')) res = nums.reduce((a, b) => a + b, 0);
   else if (mode.endsWith('Avg')) res = nums.reduce((a, b) => a + b, 0) / nums.length;
   else res = nums.length;
   const formatted = Number.isInteger(res) ? res.toLocaleString('ko-KR') : (Math.round(res * 100) / 100).toLocaleString('ko-KR');
   cell.innerHTML = '<p>' + formatted + '</p>';
   this.dirty();
  }
  tableHover(e) {
   if (this._resizingCol) return;
   const td = e.target.closest && e.target.closest('td, th');
   if (!td || !this.ed.contains(td)) { this.ed.style.cursor = ''; return; }
   const r = td.getBoundingClientRect();
   this.ed.style.cursor = Math.abs(e.clientX - r.right) <= 5 ? 'col-resize' : '';
  }
  tableResizeStart(e) {
   const td = e.target.closest && e.target.closest('td, th');
   if (!td || !this.ed.contains(td)) return;
   const r = td.getBoundingClientRect();
   if (Math.abs(e.clientX - r.right) > 5) return;
   e.preventDefault();
   this._resizingCol = true;
   const z = this.zoomFactor(), sx = e.clientX, w0 = r.width / z;
   const next = td.nextElementSibling, nw0 = next ? next.getBoundingClientRect().width / z : 0;
   const mv = ev => {
    const dx = (ev.clientX - sx) / z;
    const nw = Math.max(24, w0 + dx);
    td.style.width = Math.round(nw * 0.75 * 10) / 10 + 'pt';
    if (next) next.style.width = Math.round(Math.max(24, nw0 - (nw - w0)) * 0.75 * 10) / 10 + 'pt';
   };
   const up = () => {
    this._resizingCol = false; this.ed.style.cursor = '';
    document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up);
    this.dirty();
   };
   document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
  }
  async cellColor(anchor) { const cell = this.cellAt(); if (!cell) return; const c = await colorPicker(anchor, '', { none: WT('없음') }); if (c == null) return; cell.style.backgroundColor = c || ''; this.dirty(); }
  tableItems(anchor) {
   const inT = !!this.cellAt();
   return [
    { label: WT('위에 행 삽입'), icon: 'move_up', disabled: !inT, run: () => this.tableOp('rowAbove') },
    { label: WT('아래에 행 삽입'), icon: 'move_down', disabled: !inT, run: () => this.tableOp('rowBelow') },
    { label: WT('왼쪽에 열 삽입'), icon: 'chevron_left', disabled: !inT, run: () => this.tableOp('colLeft') },
    { label: WT('오른쪽에 열 삽입'), icon: 'chevron_right', disabled: !inT, run: () => this.tableOp('colRight') },
    '-',
    { label: WT('오른쪽 셀과 병합'), icon: 'merge', disabled: !inT, run: () => this.tableOp('mergeRight') },
    { label: WT('아래 셀과 병합'), icon: 'merge', disabled: !inT, run: () => this.tableOp('mergeDown') },
    { label: WT('셀 나누기…'), icon: 'table', disabled: !inT, run: () => this.splitCell() },
    '-',
    { label: WT('글을 표로 바꾸기…'), icon: 'table', disabled: inT, run: () => root.WDocJoin.toTable(this) },
    { label: WT('표를 글로 바꾸기…'), icon: 'text_size', disabled: !inT, run: () => root.WDocJoin.toText(this) },
    '-',
    { label: WT('블록 계산식'), icon: 'sum', disabled: !inT, sub: () => [
     { label: WT('위 셀 합계'), run: () => this.tableCalc('upSum') },
     { label: WT('위 셀 평균'), run: () => this.tableCalc('upAvg') },
     { label: WT('위 숫자 개수'), run: () => this.tableCalc('upCount') },
     '-',
     { label: WT('왼쪽 셀 합계'), run: () => this.tableCalc('leftSum') },
     { label: WT('왼쪽 셀 평균'), run: () => this.tableCalc('leftAvg') }] },
    '-',
    root.WDocSplit.items(this, !inT),
    { label: WT('표 자동 서식'), icon: 'palette', disabled: !inT, sub: () => [['default', WT('기본')], ['navy', WT('네이비 헤더')], ['stripe', WT('줄무늬 회색')], ['green', WT('그린 비즈니스')], ['minimal', WT('미니멀 가로선')]].map(([k, l]) => ({ label: l, run: () => this.tableStylePreset(k) })) },
    { label: WT('열 기준 오름차순 정렬'), icon: 'sort', disabled: !inT, run: () => this.sortTable(false) },
    { label: WT('열 기준 내림차순 정렬'), icon: 'sort', disabled: !inT, run: () => this.sortTable(true) },
    '-',
    { label: WT('행 삭제'), icon: 'delete', disabled: !inT, run: () => this.tableOp('delRow') },
    { label: WT('열 삭제'), icon: 'delete', disabled: !inT, run: () => this.tableOp('delCol') },
    { label: WT('표 삭제'), icon: 'delete', disabled: !inT, danger: true, run: () => this.tableOp('delTable') },
    '-',
    { label: WT('셀 배경색…'), icon: 'fill', disabled: !inT, run: () => this.cellColor(anchor || this.tbEls.table) },
    { label: WT('셀 테두리 설정…'), icon: 'borders', disabled: !inT, run: () => this.cellBorderDialog(anchor || this.tbEls.table) },
    { label: WT('테두리 표시'), icon: 'borders', disabled: !inT, check: inT && !this.cellAt().closest('table').classList.contains('borderless'), run: () => this.tableOp('borders') }
   ];
  }

  // ---------- images ----------
  click(e) {
   const li = e.target.closest('ul.checklist > li');
   if (li && e.offsetX < 0) { li.setAttribute('data-checked', String(li.getAttribute('data-checked') !== 'true')); this.dirty(); return; }
   if (e.target.classList && e.target.classList.contains('toc-refresh')) { e.preventDefault(); const lof = e.target.closest('nav.ws-lof'); if (lof) root.WCaptions.refresh(this, lof); else this.updateToc(); return; }
   if (e.target.classList && e.target.classList.contains('ws-eq')) { e.preventDefault(); this.equationDialog(e.target); return; }
   const a = e.target.closest('a');
   if (a && (e.ctrlKey || e.metaKey || a.closest('nav.ws-toc'))) { e.preventDefault(); const href = a.getAttribute('href'); if (href && href.startsWith('#')) { const t = this.ed.querySelector(href); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'center' }); } else if (href) this.ctx.host.call('openUrl', { url: href }).catch(() => {}); return; }
   if (e.target.tagName === 'IMG') this.showImageTools(e.target); else this.hideImageTools();
  }
  showImageTools(img) {
   this.hideImageTools();
   this.activeImg = img;
   const box = h('div.dc-imgbox');
   const handle = h('span.dc-imghandle');
   box.append(handle);
   const place = () => { const r = img.getBoundingClientRect(), c = this.canvas.getBoundingClientRect(); Object.assign(box.style, { left: (r.left - c.left + this.canvas.scrollLeft) + 'px', top: (r.top - c.top + this.canvas.scrollTop) + 'px', width: r.width + 'px', height: r.height + 'px' }); };
   place(); this.placeImg = place;
   const setWrap = w => {
    img.classList.remove('img-wrap-left', 'img-wrap-right', 'img-wrap-block', 'img-wrap-behind');
    if (w === 'inline') img.removeAttribute('data-wrap');
    else { img.setAttribute('data-wrap', w); img.classList.add('img-wrap-' + (w === 'top-bottom' ? 'block' : w)); }
    this.dirty(); place();
   };
   const bar = h('div.dc-imgbar', null,
    button(WT('글자처럼'), { kind: 'text xs', onclick: () => setWrap('inline') }),
    button(WT('왼쪽 어울림'), { kind: 'text xs', onclick: () => setWrap('left') }),
    button(WT('오른쪽 어울림'), { kind: 'text xs', onclick: () => setWrap('right') }),
    button(WT('자리 차지'), { kind: 'text xs', onclick: () => setWrap('top-bottom') }),
    button(WT('글 뒤로'), { kind: 'text xs', onclick: () => setWrap('behind') }),
    img.dataset.chart ? button(WT('차트 고치기'), { kind: 'text xs', onclick: () => root.WChartBox.docs(this, img) }) : img.dataset.qr ? button(WT('QR 내용'), { kind: 'text xs', onclick: () => root.WQrCode.docs(this, img) }) : button(WT('자르기'), { kind: 'text xs', onclick: () => this.cropImage(img) }),
    button(WT('캡션'), { kind: 'text xs', onclick: () => root.WCaptions.insert(this) }),
    button(WT('원래 크기'), { kind: 'text xs', onclick: () => { img.removeAttribute('width'); img.removeAttribute('height'); img.style.width = ''; img.style.height = ''; this.dirty(); place(); } }),
    iconButton('delete', WT('이미지 삭제'), () => { img.remove(); this.hideImageTools(); this.dirty(); }, 'sm'));
   box.append(bar);
   this.canvas.append(box);
   this.imgBox = box;
   handle.addEventListener('pointerdown', e => {
    e.preventDefault(); handle.setPointerCapture(e.pointerId);
    const z = this.zoomFactor(), sx = e.clientX, w0 = img.getBoundingClientRect().width / z, ratio = img.naturalHeight / img.naturalWidth || (img.height / img.width);
    const maxW = this.page.w - this.page.margin.left - this.page.margin.right;
    const mv = ev => { const w = Math.max(24, Math.min(maxW, w0 + (ev.clientX - sx) / z)); img.setAttribute('width', Math.round(w)); img.setAttribute('height', Math.round(w * ratio)); img.style.width = ''; img.style.height = ''; place(); };
    const up = () => { handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); this.dirty(); };
    handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up);
   });
  }
  hideImageTools() { if (this.imgBox) { this.imgBox.remove(); this.imgBox = null; this.activeImg = null; this.placeImg = null; } }

  // ---------- clipboard ----------
  paste(e) {
   const cd = e.clipboardData; if (!cd) return;
   const files = Array.from(cd.files || []).filter(f => /^image\//.test(f.type));
   if (files.length) { e.preventDefault(); files.forEach(f => { const fr = new FileReader(); fr.onload = () => this.insertImageSrc(fr.result); fr.readAsDataURL(f); }); return; }
   const html = cd.getData('text/html'), text = cd.getData('text/plain');
   e.preventDefault();
   if (html && !this.plainPaste) {
    const clean = root.WFlow.blocksToHtml(root.WFlow.htmlToBlocks(html.replace(/^[\s\S]*<!--StartFragment-->|<!--EndFragment-->[\s\S]*$/g, '')));
    document.execCommand('insertHTML', false, clean);
   } else if (text) {
    const parts = text.replace(/\r\n?/g, '\n').split('\n');
    if (parts.length === 1) document.execCommand('insertText', false, text);
    else document.execCommand('insertHTML', false, parts.map(l => '<p>' + (root.WXml.escHtml(l) || '<br>') + '</p>').join(''));
   }
   this.plainPaste = false;
   this.dirty();
  }
  async pastePlain() {
   try { const t = await navigator.clipboard.readText(); this.ed.focus(); document.execCommand('insertText', false, t); this.dirty(); }
   catch (_) { snackbar(WT('Ctrl+Shift+V로 서식 없이 붙여넣을 수 있습니다.')); }
  }
  dropFiles(e) {
   const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []).filter(f => /^image\//.test(f.type));
   if (!files.length) return;
   e.preventDefault(); e.stopPropagation();
   const pos = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
   if (pos) { const s = getSelection(); s.removeAllRanges(); s.addRange(pos); }
   files.forEach(f => { const fr = new FileReader(); fr.onload = () => this.insertImageSrc(fr.result); fr.readAsDataURL(f); });
  }
  acceptsDrop(e) { const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []); return files.length && files.every(f => /^image\//.test(f.type)) && this.ed.contains(e.target); }
  context(e) {
   e.preventDefault();
   const r = this.range();
   const inT = !!this.cellAt(), a = this.closest('a');
   const items = [
    { label: WT('잘라내기'), icon: 'cut', key: 'Ctrl+X', disabled: !r || r.collapsed, run: () => { this.restoreRange(r); document.execCommand('cut'); this.dirty(); } },
    { label: WT('복사'), icon: 'copy', key: 'Ctrl+C', disabled: !r || r.collapsed, run: () => { this.restoreRange(r); document.execCommand('copy'); } },
    { label: WT('서식 없이 붙여넣기'), icon: 'paste', key: 'Ctrl+Shift+V', run: () => { this.restoreRange(r); this.pastePlain(); } },
    '-',
    { label: a ? WT('링크 수정') : WT('링크 삽입'), icon: 'link', run: () => { this.restoreRange(r); this.insertLink(); } },
    inT ? { label: WT('표'), icon: 'table', sub: () => this.tableItems() } : null,
    '-',
    { label: WT('서식 지우기'), icon: 'format_clear', run: () => { this.restoreRange(r); this.clearFormat(); } }
   ].filter(Boolean);
   menu({ x: e.clientX, y: e.clientY }, items);
  }

  // ---------- find & replace ----------
  openFind(replace) {
   const panel = this.rightPanel;
   panel.hidden = false; panel.innerHTML = '';
   const q = h('input', { placeholder: WT('찾을 내용'), 'aria-label': WT('찾을 내용') });
   const rep = h('input', { placeholder: WT('바꿀 내용'), 'aria-label': WT('바꿀 내용') });
   const count = h('span.t-body-s.muted', { text: '' });
   const caseSw = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-label': WT('대소문자 구분') });
   const wordSw = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-label': WT('단어 전체 일치') });
   let hits = [], cur = -1;
   const run = () => {
    hits = this.search(q.value, caseSw.getAttribute('aria-checked') === 'true', wordSw.getAttribute('aria-checked') === 'true');
    count.textContent = q.value ? (hits.length ? (cur + 1 > 0 ? cur + 1 : 0) + ' / ' + hits.length : WT('결과 없음')) : '';
    if (root.CSS && CSS.highlights) { CSS.highlights.set('ws-find', new Highlight(...hits)); }
   };
   const go = d => { if (!hits.length) return; cur = (cur + d + hits.length) % hits.length; const r = hits[cur]; const s = getSelection(); s.removeAllRanges(); s.addRange(r); const rect = r.getBoundingClientRect(); const c = this.canvas.getBoundingClientRect(); if (rect.top < c.top + 40 || rect.bottom > c.bottom - 40) this.canvas.scrollBy({ top: rect.top - c.top - c.height / 3, behavior: 'smooth' }); count.textContent = (cur + 1) + ' / ' + hits.length; };
   q.addEventListener('input', () => { cur = -1; run(); });
   q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') close(); });
   caseSw.addEventListener('click', () => { caseSw.setAttribute('aria-checked', String(caseSw.getAttribute('aria-checked') !== 'true')); cur = -1; run(); });
   wordSw.addEventListener('click', () => { wordSw.setAttribute('aria-checked', String(wordSw.getAttribute('aria-checked') !== 'true')); cur = -1; run(); });
   const replaceOne = () => { if (cur < 0) { go(1); return; } const r = hits[cur]; if (!r) return; const s = getSelection(); s.removeAllRanges(); s.addRange(r); this.ed.focus({ preventScroll: true }); document.execCommand('insertText', false, rep.value); this.dirty(); run(); if (hits.length) { cur = Math.min(cur, hits.length - 1) - 1; go(1); } };
   const replaceAll = () => { const n = hits.length; if (!n) return; for (let i = hits.length - 1; i >= 0; i--) root.WSearch.replaceRange(hits[i], rep.value); this.ed.normalize(); this.dirty(); this.snapshot(); run(); snackbar(WT('{0}개를 바꿨습니다.', n)); };
   const close = () => { panel.hidden = true; if (root.CSS && CSS.highlights) CSS.highlights.delete('ws-find'); this.ed.focus(); };
   panel.append(h('header', null, h('h3', { text: WT('찾기 및 바꾸기') }), iconButton('close', WT('닫기'), close)),
    h('div.scroll', null, h('div.stack', { style: { display: 'grid', gap: '12px' } },
     h('div.field.compact', null, q), h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, count, h('span', { style: { flex: 1 } }), iconButton('chevron_up', WT('이전'), () => go(-1), 'sm'), iconButton('chevron_down', WT('다음'), () => go(1), 'sm')),
     h('div.row', null, h('span', { text: WT('대소문자 구분') }), caseSw),
     h('div.row', null, h('span', { text: WT('단어 전체 일치') }), wordSw),
     replace !== false ? h('div.field.compact', null, rep) : null,
     h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } }, button(WT('바꾸기'), { kind: 'tonal xs', onclick: replaceOne }), button(WT('모두 바꾸기'), { kind: 'filled xs', onclick: replaceAll })))));
   root.WMotion.animate(panel, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
   const sel = getSelection().toString();
   if (sel && sel.length < 80) q.value = sel;
   setTimeout(() => { q.focus(); q.select(); run(); }, 30);
  }
  search(needle, matchCase, wholeWord) { return root.WSearch.find(this.ed, needle, { matchCase, wholeWord }); }

  // ---------- outline ----------
  toggleOutline(force) {
   this.outline.hidden = force != null ? !force : !this.outline.hidden;
   if (!this.outline.hidden) { this.renderOutline(); root.WMotion.animate(this.outline, [{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial'); }
   if (this.zoom === 'fit') setTimeout(() => this.applyZoom(), 0);
  }
  renderOutline() {
   if (this.outline.hidden) return;
   const hs = Array.from(this.ed.querySelectorAll('h1, h2, h3, h4, p.title'));
   const list = h('div.dc-ol');
   if (!hs.length) list.append(h('p.t-body-m.muted', { text: WT('제목 스타일을 쓴 단락이 여기에 표시됩니다.'), style: { margin: '4px 8px' } }));
   hs.forEach(x => { const lvl = x.matches('p.title') ? 0 : +x.tagName[1] - 1; const b = h('button.mi.sl', { type: 'button', text: x.textContent.trim() || WT('(빈 제목)'), style: { paddingLeft: 12 + lvl * 14 + 'px' } }); b.addEventListener('click', () => x.scrollIntoView({ behavior: 'smooth', block: 'start' })); list.append(b); });
   const bms = Array.from(this.ed.querySelectorAll('a.ws-bm:not([data-bm^="cap_"]):not([data-bm^="ref_"])'));
   if (bms.length) {
    list.append(h('div.t-label-m.muted', { text: WT('책갈피'), style: { margin: '12px 8px 4px' } }));
    bms.forEach(bm => { const b = h('button.mi.sl', { type: 'button', text: '🔖 ' + (bm.dataset.bm || bm.id) }); b.addEventListener('click', () => bm.scrollIntoView({ behavior: 'smooth', block: 'center' })); list.append(b); });
   }
   this.outline.innerHTML = '';
   this.outline.append(h('header', null, h('h3', { text: WT('문서 개요') }), iconButton('move_down', WT('제목 순서 바꾸기'), () => root.WReorder.open(this)), iconButton('close', WT('닫기'), () => this.toggleOutline(false))), h('div.scroll.menu-like', null, list));
  }

  // ---------- word count ----------
  wordCount() {
   const st = this.counts(), rg = this.range() || this.savedRange, part = rg && !rg.collapsed && this.ed.contains(rg.commonAncestorContainer) ? rg.toString() : '', bare = part.replace(/\s/g, '').length;
   const body = h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '10px 24px', color: 'var(--on-surface)' } },
    [[WT('쪽'), st.pages], [WT('단어'), st.words], [WT('글자 (공백 포함)'), st.chars], [WT('글자 (공백 제외)'), st.charsNoSpace], [WT('원고지 (200자)'), Math.ceil(st.charsNoSpace / 200)]].map(([k, v]) => [h('span', { text: k }), h('b.tabular', { text: v.toLocaleString() })]));
   if (bare) body.append(h('span', { text: WT('고른 부분') }), h('b.tabular', { text: WT('{0}자 (공백 제외 {1}자)', part.replace(/\n/g, '').length.toLocaleString(), bare.toLocaleString()) }));
   dialog({ title: WT('글자 수'), body, size: 'narrow', actions: [{ label: WT('닫기'), value: true, default: true }] });
  }
  counts() {
   const text = this.ed.innerText || '';
   return { pages: this.pageCount || 1, words: (text.match(/[^\s]+/g) || []).length, chars: text.replace(/\n/g, '').length, charsNoSpace: text.replace(/\s/g, '').length };
  }
  stats() { const c = this.counts(); return [[WT('쪽 수'), String(c.pages)], [WT('글자 수'), WT('{0}자', c.chars.toLocaleString())], [WT('원고지 (200자)'), WT('{0}매', Math.ceil(c.chars / 200).toLocaleString())]]; }

  // ---------- menus ----------
  menus() {
   const zoomItems = () => ['fit', 50, 75, 90, 100, 125, 150, 200].map(z => ({ label: z === 'fit' ? WT('너비에 맞춤') : z + '%', check: this.zoom === z, run: () => { this.zoom = z; this.applyZoom(); } }));
   return [
    { label: WT('수정'), items: () => [
     { label: WT('실행 취소'), icon: 'undo', key: 'Ctrl+Z', disabled: this.undoStack.length < 2, run: () => this.undo() },
     { label: WT('다시 실행'), icon: 'redo', key: 'Ctrl+Y', disabled: !this.redoStack.length, run: () => this.redo() },
     '-',
     { label: WT('잘라내기'), icon: 'cut', key: 'Ctrl+X', run: () => { this.ed.focus(); document.execCommand('cut'); this.dirty(); } },
     { label: WT('복사'), icon: 'copy', key: 'Ctrl+C', run: () => { this.ed.focus(); document.execCommand('copy'); } },
     { label: WT('서식 없이 붙여넣기'), icon: 'paste', key: 'Ctrl+Shift+V', run: () => this.pastePlain() },
     '-',
     { label: WT('모두 선택'), key: 'Ctrl+A', run: () => { this.ed.focus(); document.execCommand('selectAll'); } },
     '-',
     { label: WT('찾기'), icon: 'search', key: 'Ctrl+F', run: () => this.openFind(false) },
     { label: WT('찾기 및 바꾸기'), icon: 'find_replace', key: 'Ctrl+H', run: () => this.openFind(true) },
     { label: WT('표기 통일…'), icon: 'find_replace', run: () => root.WUnify.open(this) },
     { label: WT('여러 낱말 한꺼번에 바꾸기…'), icon: 'find_replace', run: () => root.WSwapWords.open(this) }] },
    { label: WT('보기'), items: () => [
     { label: WT('문서 개요'), icon: 'outline', on: !this.outline.hidden, run: () => this.toggleOutline() },
     { label: WT('눈금자'), icon: 'ruler', check: this.showRuler, run: () => this.toggleRuler() },
     { label: WT('조판 부호 표시'), icon: 'pilcrow', key: 'Ctrl+Shift+8', check: this.showMarks, run: () => this.toggleMarks() },
     { label: WT('검토 · 메모 패널'), icon: 'comment', on: !this.rightPanel.hidden && !!this.rightPanel.querySelector('.dc-review'), run: () => this.openReviewPanel() },
     { label: WT('페이지로 나누어 보기'), check: this.paged, run: () => { this.paged = !this.paged; this.applyPage(); this.paginate(); } },
     { label: WT('확대/축소'), icon: 'zoom_in', sub: zoomItems },
     '-',
     { label: WT('집중 모드'), icon: 'fullscreen', key: 'F11', check: !!this.focusMode, run: () => this.toggleFocusMode() },
     { label: WT('전체 화면'), icon: 'fullscreen', run: () => this.ctx.host.call('fullscreen', {}).catch(() => document.documentElement.requestFullscreen && document.documentElement.requestFullscreen()) }] },
    { label: WT('삽입'), items: () => [
     { label: WT('이미지'), icon: 'image', run: () => this.insertImage() },
     { label: WT('차트…'), icon: 'chart', run: () => root.WChartBox.docs(this) },
     { label: WT('표'), icon: 'table', sub: () => [2, 3, 4, 5].map(n => ({ label: WT('{0} × {1} 표', n, n), run: () => this.insertTable(n, n) })).concat(['-', { label: WT('크기 직접 고르기…'), run: () => this.tablePicker(this.tbEls.table) }]) },
     { label: WT('링크'), icon: 'link', run: () => this.insertLink() },
     { label: WT('수식…'), icon: 'functions', run: () => this.equationDialog() },
     { label: WT('QR 코드…'), icon: 'grid_view', run: () => root.WQrCode.docs(this) },
     { label: WT('서명 · 도장…'), icon: 'stamp', run: () => root.WSeal.docs(this) },
     { label: WT('책갈피…'), icon: 'bookmark', run: () => this.insertBookmark() },
     '-',
     { label: WT('각주'), icon: 'footnote', key: 'Ctrl+Alt+F', run: () => this.insertFootnote() },
     { label: WT('메모'), icon: 'comment', key: 'Ctrl+Alt+M', run: () => this.insertComment() },
     '-',
     { label: WT('가로선'), icon: 'hr', run: () => this.insertHtml('<hr><p><br></p>') },
     { label: WT('페이지 나누기'), icon: 'page_break', key: 'Ctrl+Enter', run: () => this.insertPageBreak() },
     { label: WT('특수 문자'), icon: 'omega', run: () => this.insertSpecial() },
     { label: WT('오늘 날짜'), icon: 'calendar', run: () => this.insertDate() },
     '-',
     { label: WT('머리글과 바닥글…'), icon: 'header', run: () => this.headerFooter() },
     { label: WT('쪽 번호'), icon: 'list_number', run: () => this.pageNumbers() },
     { label: WT('목차'), icon: 'toc', run: () => this.insertToc() },
     { label: WT('찾아보기 (색인)…'), icon: 'search', run: () => root.WDocIndex.open(this) },
     { label: WT('인용 · 참고문헌'), icon: 'bookmark', sub: () => root.WCites.menu(this) },
     { label: WT('캡션'), icon: 'text_box', sub: () => root.WCaptions.menu(this) }, '-',
     { label: WT('상용구…'), icon: 'text_box', key: 'F3', run: () => root.WAutotext.open(this) },
     { label: WT('메일 머지…'), icon: 'group', run: () => root.WMailMerge.open(this) },
     { label: WT('문서 합치기…'), icon: 'layers_list', run: () => root.WDocJoin.open(this) },
     { label: WT('문서 나누기…'), icon: 'page_break', run: () => root.WDocSplit.open(this) }] },
    { label: WT('서식'), items: () => [
     { label: WT('텍스트'), icon: 'bold', sub: () => [
      { label: WT('굵게'), key: 'Ctrl+B', run: () => this.exec('bold') }, { label: WT('기울임꼴'), key: 'Ctrl+I', run: () => this.exec('italic') }, { label: WT('밑줄'), key: 'Ctrl+U', run: () => this.exec('underline') },
      { label: WT('취소선'), key: 'Alt+Shift+5', run: () => this.exec('strikeThrough') }, { label: WT('위 첨자'), key: 'Ctrl+.', run: () => this.exec('superscript') }, { label: WT('아래 첨자'), key: 'Ctrl+,', run: () => this.exec('subscript') }] },
     { label: WT('로마자로 쓰기…'), icon: 'translate', run: () => root.WRoman.open(this) },
     { label: WT('금액을 글자로 쓰기…'), icon: 'currency', run: () => root.WHanum.open(this) },
     { label: WT('글자 변환'), icon: 'translate', sub: () => [['upper', WT('대문자로')], ['lower', WT('소문자로')], ['title', WT('첫 글자 대문자')], ['half', WT('반각으로')], ['full', WT('전각으로')]].map(([m, l]) => ({ label: l, run: () => this.transformText(m) })) },
     { label: WT('글자 간격 · 장평…'), icon: 'text_size', key: root.WStore.settings.keymap === 'hancom' ? 'Alt+L' : '', run: () => this.charSpacingDialog() },
     { label: WT('단락 스타일'), icon: 'text_size', sub: () => STYLES.map(s => ({ label: s.label, check: this.curStyle === s.label, run: () => this.setBlock(s) })) },
     { label: WT('문서 모양…'), icon: 'palette', run: () => root.WDocLook.open(this) },
     { label: WT('제목 번호'), icon: 'list_number', sub: () => root.WHeadNum.menu(this) },
     { label: WT('제목 순서 바꾸기…'), icon: 'move_down', run: () => root.WReorder.open(this) },
     { label: WT('정렬'), icon: 'align_left', sub: () => [['justifyLeft', WT('왼쪽')], ['justifyCenter', WT('가운데')], ['justifyRight', WT('오른쪽')], ['justifyFull', WT('양쪽')]].map(([c, l]) => ({ label: l, check: this.curAlign === c, run: () => this.exec(c) })) },
     { label: WT('줄 및 단락 간격'), icon: 'line_spacing', run: () => this.spacingMenu(this.tbEls.spacing) },
     { label: WT('다단'), icon: 'columns', sub: () => [1, 2, 3].map(n => ({ label: WT('{0}단', n), check: (this.page.cols || 1) === n, run: () => this.setColumns(n) })) },
     { label: WT('목록'), icon: 'list_bullet', sub: () => [{ label: WT('글머리 기호'), key: 'Ctrl+Shift+6', run: () => this.list(false) }, { label: WT('번호 매기기'), key: 'Ctrl+Shift+7', run: () => this.list(true) }, { label: WT('체크리스트'), key: 'Ctrl+Shift+9', run: () => this.toggleChecklist() }] },
     { label: WT('표'), icon: 'table', sub: () => this.tableItems() },
     '-',
     { label: WT('워터마크…'), icon: 'watermark', run: () => this.watermarkDialog() },
     { label: WT('쪽 수 맞추기…'), icon: 'minimize', run: () => root.WFitPages.open(this) },
     { label: WT('페이지 설정…'), icon: 'page_setup', run: () => this.pageSetup() },
     { label: WT('서식 지우기'), icon: 'format_clear', key: 'Ctrl+\\', run: () => this.clearFormat() }] },
    { label: WT('도구'), items: () => [
     { label: WT('할 일 모으기…'), icon: 'checklist', run: () => root.WTodos.open(this) },
     { label: WT('사진 용량 줄이기…'), icon: 'image', run: () => root.WSlimPics.open(this) },
     { label: WT('빈칸 채우기…'), icon: 'text_box', run: () => root.WFillIn.open(this) },
     { label: WT('번역 대조표…'), icon: 'translate', run: () => root.WBitext.open(this) },
     { label: WT('조항 번호 맞추기…'), icon: 'list_number', run: () => root.WClauses.open(this) },
     { label: WT('시험지 유형 만들기…'), icon: 'checklist', run: () => root.WExam.open(this) },
     { label: WT('맞춤법 · 띄어쓰기 검사'), icon: 'spell', key: 'F7', run: () => root.WProofPanel.open(this) },
     { label: WT('글 분석'), icon: 'chart', run: () => root.WDocStyle.open(this) },
     { label: WT('개인정보 가리기…'), icon: 'lock', run: () => root.WPrivacy.open(this, 'docs') },
     root.WReadAloud.available() ? { label: WT('소리 내어 읽기'), icon: 'play', key: 'Ctrl+Alt+Space', run: () => root.WReadAloud.open(this) } : null,
     { label: WT('프레젠테이션으로 만들기…'), icon: 'slides', run: () => root.WToSlides.open(this) },
     '-',
     { label: WT('변경 내용 추적'), icon: 'track_changes', check: this.trackChanges, run: () => this.toggleTrackChanges() },
     { label: WT('검토 · 메모 패널'), icon: 'comment', run: () => this.openReviewPanel() },
     { label: WT('다른 문서와 비교…'), icon: 'compare', run: () => this.compareDialog() },
     '-',
     { label: WT('글자 수'), icon: 'word_count', key: 'Ctrl+Shift+C', run: () => this.wordCount() },
     { label: WT('브라우저 맞춤법 표시'), icon: 'spell', check: this.ed.spellcheck, run: () => { this.ed.spellcheck = !this.ed.spellcheck; root.WStore.setSetting('spell', this.ed.spellcheck); const html = this.ed.innerHTML; this.ed.innerHTML = html; } }] }
   ];
  }

  // ---------- output ----------
  stripped(pages) {
   const c = this.ed.cloneNode(true);
   if (!pages) c.querySelectorAll('nav a[data-p]').forEach(a => a.removeAttribute('data-p'));
   c.querySelectorAll('[data-pg]').forEach(el => { el.style.marginTop = el.dataset.pgm || ''; el.removeAttribute('data-pg'); el.removeAttribute('data-pgm'); if (!el.getAttribute('style')) el.removeAttribute('style'); });
   c.querySelectorAll('.dc-imgbox').forEach(x => x.remove());
   c.querySelectorAll('[style]').forEach(el => { const t = el.style.cssText; if (t && t !== el.getAttribute('style')) el.setAttribute('style', t); }); // one spelling for the same style
   return c;
  }
  getModel() {
   const p = this.page, pt = v => Math.round(v * 0.75 * 10) / 10;
   const page = { w: pt(p.w), h: pt(p.h), margin: { t: pt(p.margin.top), r: pt(p.margin.right), b: pt(p.margin.bottom), l: pt(p.margin.left) } };
   if (p.header) page.header = p.header; if (p.footer) page.footer = p.footer;
   if (p.headerFirst) page.headerFirst = p.headerFirst; if (p.footerFirst) page.footerFirst = p.footerFirst;
   if (p.diffFirst) page.diffFirst = true;
   if (p.cols > 1) page.cols = p.cols;
   if (p.watermark && p.watermark.text) page.watermark = Object.assign({}, p.watermark);
   const model = { kind: 'docs', html: this.stripped(true).innerHTML, page, source: this.source };
   if (this.footnotes.length) model.footnotes = this.footnotes.map(f => Object.assign({}, f));
   if (this.comments.length) model.comments = this.comments.map(c => Object.assign({}, c));
   return model;
  }
  pageSize() { return { w: this.page.w, h: this.page.h }; }
  printHtml() {
   const p = this.page, m = p.margin;
   const wrap = h('div.dc-print', { style: { width: p.w + 'px' } });
   const colCss = p.cols > 1 ? 'column-count:' + p.cols + ';column-gap:28px;' : '';
   const fnHtml = this.footnotes.length ? '<div class="dc-print-fn"><hr>' + this.footnotes.map(f => '<p><sup>' + root.WXml.escHtml(f.id) + '</sup> ' + String(f.html || '').replace(/<\/?p[^>]*>/g, '') + '</p>').join('') + '</div>' : '';
   const wmHtml = p.watermark && p.watermark.text ? '<div class="dc-watermark' + (p.watermark.angle === 'horiz' ? ' horiz' : '') + '" style="position:fixed;inset:0;display:grid;place-items:center;pointer-events:none;z-index:0;"><span style="font:700 68pt Malgun Gothic,sans-serif;color:' + root.WPaper.INK.slate + ';opacity:' + (p.watermark.opacity != null ? p.watermark.opacity : 0.14) + ';">' + root.WXml.escHtml(p.watermark.text) + '</span></div>' : '';
   const body = h('div.dc-edit.dc-printbody', { html: wmHtml + this.stripped(true).innerHTML + fnHtml, style: { padding: '0 ' + m.right + 'px 0 ' + m.left + 'px;' + colCss } });
   const css = h('style', { text: '@page { size: ' + p.w + 'px ' + p.h + 'px; margin: ' + m.top + 'px 0 ' + m.bottom + 'px 0; } .dc-printbody hr.page-break { break-after: page; border: 0; margin: 0; } .dc-printbody .ws-ins { text-decoration: none; background: transparent; } .dc-printbody .ws-del { display: none; }' });
   wrap.append(css, body);
   return wrap;
  }
  commit() {}
  back() { if (this.focusMode) { this.toggleFocusMode(); return true; } if (!this.rightPanel.hidden) { this.rightPanel.hidden = true; root.WProofPanel.clear(); return true; } return false; }
  destroy() { document.documentElement.classList.remove('focus-mode'); document.removeEventListener('selectionchange', this.onSel); if (this.ro) this.ro.disconnect(); if (root.CSS && CSS.highlights) { CSS.highlights.delete('ws-find'); CSS.highlights.delete('ws-field'); } root.WProofPanel.clear(); root.WReadAloud.stop(); }
 }
 function rgbHex(c) { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); return m ? [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('').toUpperCase() : ''; }
 root.WDocsEditor = DocsEditor;
})(window);
