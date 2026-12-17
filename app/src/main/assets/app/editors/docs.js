// Docs editor: paginated rich-text editing on a contenteditable surface.
(function (root) {
 'use strict';
 const { h, icon, iconButton, button, menu, dialog, prompt, snackbar, colorPicker } = root.WUI;
 const FONTS = ['맑은 고딕', '나눔고딕', '바탕', '돋움', '굴림', '궁서', 'Arial', 'Calibri', 'Cambria', 'Georgia', 'Times New Roman', 'Verdana', 'Consolas', 'Courier New'];
 const SIZES = [8, 9, 10, 11, 12, 14, 18, 24, 30, 36, 48, 60, 72, 96];
 const STYLES = [
  { tag: 'p', label: '본문', cls: '' }, { tag: 'p', cls: 'title', label: '제목', css: 'font-size:26pt' }, { tag: 'p', cls: 'subtitle', label: '부제목', css: 'font-size:15pt;color:#5f6368' },
  { tag: 'h1', label: '제목 1', css: 'font-size:20pt' }, { tag: 'h2', label: '제목 2', css: 'font-size:16pt' }, { tag: 'h3', label: '제목 3', css: 'font-size:14pt;color:#434343' },
  { tag: 'h4', label: '제목 4', css: 'font-size:12pt;color:#666' }, { tag: 'blockquote', label: '인용' }, { tag: 'pre', label: '코드', css: 'font-family:Consolas' }];
 const PAGE_SIZES = { A4: [794, 1123], A5: [559, 794], B5: [665, 945], Letter: [816, 1056], Legal: [816, 1344] };
 const GAP = 16;
 const SPECIAL = '※★☆○●◎◇◆□■△▲▽▼→←↑↓↔〓◁◀▷▶♤♠♡♥♧♣⊙◈▣·‥…§¶†‡°±×÷≠≤≥∞∴♂♀∠⊥⌒∂∇≡≒≪≫√∽∝∵∫∬∈∋⊆⊇⊂⊃∪∩∧∨￢⇒⇔∀∃㉠㉡㉢㉣①②③④⑤⑥⑦⑧⑨⑩ⅰⅱⅲⅳⅴⅠⅡⅢⅣⅤ¹²³ⁿ₁₂₃€£¥₩¢';

 class DocsEditor {
  constructor(ctx, model) {
   this.ctx = ctx;
   // the model keeps the page in points; the editor lays out in CSS px
   const mp = model.page || {}, mm = mp.margin || {};
   const px = (v, d) => Math.round((v != null ? +v : d) * 4 / 3);
   this.page = { w: px(mp.w, 595.3), h: px(mp.h, 841.9), margin: { top: px(mm.t, 72), bottom: px(mm.b, 72), left: px(mm.l, 72), right: px(mm.r, 72) }, header: mp.header || '', footer: mp.footer || '' };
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
   this.pagesLayer = h('div.dc-pages');
   this.ed = h('div.dc-edit', { contenteditable: 'true', spellcheck: String(root.WStore.settings.spell !== false), role: 'textbox', 'aria-multiline': 'true', 'aria-label': '문서 본문' });
   this.ed.innerHTML = this.clean(this.html);
   if (!this.ed.firstElementChild) this.ed.innerHTML = '<p><br></p>';
   this.sheet = h('div.dc-sheet', null, this.pagesLayer, this.ed);
   this.canvas.append(this.sheet);
   this.outline = h('aside.side.left.dc-outline', { hidden: true });
   this.rightPanel = h('aside.side.dc-right', { hidden: true });
   body.append(this.outline, this.canvas, this.rightPanel);
   this.buildToolbar(toolbar);
   this.bind();
   this.applyPage();
   this.snapshot(true);
   requestAnimationFrame(() => { this.paginate(); this.applyZoom(); });
   if (root.ResizeObserver) { this.ro = new ResizeObserver(() => { if (this.zoom === 'fit') this.applyZoom(); }); this.ro.observe(this.canvas); }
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
   const b = h('button.tsel', { type: 'button', 'aria-haspopup': 'true', style: { minWidth: width + 'px' } }, h('span.v', { text: label }), h('span', { html: icon('chevron_down') }));
   b.addEventListener('mousedown', e => e.preventDefault());
   b.addEventListener('click', () => fn(b));
   b.set = v => { b.querySelector('.v').textContent = v; };
   return b;
  }
  buildToolbar(t) {
   const sep = () => h('span.vsep');
   const x = this.tbEls = {};
   x.undo = this.tb('undo', '실행 취소', () => this.undo(), { key: 'Ctrl+Z' });
   x.redo = this.tb('redo', '다시 실행', () => this.redo(), { key: 'Ctrl+Y' });
   x.print = this.tb('print', '인쇄', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true })), { key: 'Ctrl+P' });
   x.paint = this.tb('paint', '서식 복사', () => this.paintFormat());
   x.zoom = this.sel('100%', 64, b => menu(b, ['fit', 50, 75, 90, 100, 125, 150, 200].map(z => ({ label: z === 'fit' ? '너비에 맞춤' : z + '%', check: this.zoom === z, value: z }))).then(v => { if (v != null) { this.zoom = v; this.applyZoom(); } }));
   x.zoom.classList.add('tb-zoom');
   x.style = this.sel('본문', 92, b => menu(b, STYLES.map(s => ({ label: s.label, style: s.css, check: this.curStyle === s.label, value: s }))).then(s => s && this.setBlock(s)));
   x.font = this.sel('맑은 고딕', 108, b => menu(b, FONTS.map(f => ({ label: f, style: 'font-family:"' + f + '"', check: this.curFont === f, value: f }))).then(f => f && this.exec('fontName', f)));
   const minus = this.tb('remove', '글꼴 크기 줄이기', () => this.bumpSize(-1));
   const plus = this.tb('add', '글꼴 크기 늘리기', () => this.bumpSize(1));
   minus.classList.add('sm'); plus.classList.add('sm');
   x.size = h('input', { 'aria-label': '글꼴 크기', value: '11', inputmode: 'numeric' });
   x.size.addEventListener('mousedown', () => { this.savedRange = this.range(); });
   x.size.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.restoreRange(); this.setSize(+x.size.value); this.ed.focus(); } });
   x.size.addEventListener('focus', () => { this.savedRange = this.range() || this.savedRange; menu(x.size, SIZES.map(s => ({ label: String(s), value: s })), { focus: false }).then(v => { if (v) { this.restoreRange(); this.setSize(v); } }); });
   const sizebox = h('span.sizebox', null, minus, x.size, plus);
   x.bold = this.tb('bold', '굵게', () => this.exec('bold'), { key: 'Ctrl+B' });
   x.italic = this.tb('italic', '기울임꼴', () => this.exec('italic'), { key: 'Ctrl+I' });
   x.underline = this.tb('underline', '밑줄', () => this.exec('underline'), { key: 'Ctrl+U' });
   x.color = this.tb('text_color', '글자 색', (e, b) => { const r = this.range(); colorPicker(b, this.curColor).then(c => { if (c == null) return; this.restoreRange(r); this.exec('foreColor', c || '#000000'); }); });
   x.color.classList.add('swatch-ic');
   x.hilite = this.tb('highlight', '강조 색', (e, b) => { const r = this.range(); colorPicker(b, '', { none: '없음' }).then(c => { if (c == null) return; this.restoreRange(r); this.exec('hiliteColor', c || 'transparent'); }); });
   x.hilite.classList.add('swatch-ic');
   x.link = this.tb('link', '링크 삽입', () => this.insertLink(), { key: 'Ctrl+K' });
   x.image = this.tb('image', '이미지 삽입', () => this.insertImage());
   x.table = this.tb('table', '표 삽입', (e, b) => this.tablePicker(b));
   x.align = this.tb('align_left', '정렬', (e, b) => menu(b, [['justifyLeft', '왼쪽 정렬', 'align_left', 'Ctrl+Shift+L'], ['justifyCenter', '가운데 정렬', 'align_center', 'Ctrl+Shift+E'], ['justifyRight', '오른쪽 정렬', 'align_right', 'Ctrl+Shift+R'], ['justifyFull', '양쪽 정렬', 'align_justify', 'Ctrl+Shift+J']].map(([c, l, i, k]) => ({ label: l, icon: i, key: k, on: this.curAlign === c, value: c }))).then(c => c && this.exec(c)));
   x.spacing = this.tb('line_spacing', '줄 및 단락 간격', (e, b) => this.spacingMenu(b));
   x.check = this.tb('checklist', '체크리스트', () => this.toggleChecklist());
   x.bullet = this.tb('list_bullet', '글머리 기호', () => this.list(false));
   x.number = this.tb('list_number', '번호 매기기', () => this.list(true));
   x.outdent = this.tb('indent_less', '내어쓰기', () => this.exec('outdent'));
   x.indent = this.tb('indent_more', '들여쓰기', () => this.exec('indent'));
   x.clear = this.tb('format_clear', '서식 지우기', () => this.clearFormat(), { key: 'Ctrl+\\' });
   t.append(x.undo, x.redo, x.print, x.paint, sep(), x.zoom, sep(), x.style, sep(), x.font, sep(), sizebox, sep(), x.bold, x.italic, x.underline, x.color, x.hilite, sep(), x.link, x.image, x.table, sep(), x.align, x.spacing, x.check, x.bullet, x.number, x.outdent, x.indent, x.clear);
  }

  // ---------- events ----------
  bind() {
   const ed = this.ed;
   this.onSel = () => this.syncToolbar();
   document.addEventListener('selectionchange', this.onSel);
   ed.addEventListener('beforeinput', e => {
    if (e.inputType === 'historyUndo') { e.preventDefault(); this.undo(); }
    else if (e.inputType === 'historyRedo') { e.preventDefault(); this.redo(); }
   });
   ed.addEventListener('input', () => { this.dirty(); this.autoformat(); });
   ed.addEventListener('keydown', e => this.keys(e));
   ed.addEventListener('paste', e => this.paste(e));
   ed.addEventListener('drop', e => this.dropFiles(e));
   ed.addEventListener('click', e => this.click(e));
   ed.addEventListener('contextmenu', e => this.context(e));
   ed.addEventListener('focus', () => { document.execCommand('styleWithCSS', false, true); document.execCommand('defaultParagraphSeparator', false, 'p'); });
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
   else if (mod && k === 'k') { e.preventDefault(); this.insertLink(); }
   else if (mod && k === 'h') { e.preventDefault(); this.openFind(true); }
   else if (mod && k === 'f') { e.preventDefault(); this.openFind(false); }
   else if (mod && k === '\\') { e.preventDefault(); this.clearFormat(); }
   else if (mod && e.shiftKey && k === 'c') { e.preventDefault(); this.wordCount(); }
   else if (mod && e.shiftKey && 'lerj'.includes(k)) { e.preventDefault(); this.exec({ l: 'justifyLeft', e: 'justifyCenter', r: 'justifyRight', j: 'justifyFull' }[k]); }
   else if (mod && e.shiftKey && (k === '7' || k === '8' || k === '9')) { e.preventDefault(); if (k === '9') this.toggleChecklist(); else this.list(k === '7'); }
   else if (mod && e.altKey && /^[0-6]$/.test(k)) { e.preventDefault(); this.setBlock(k === '0' ? STYLES[0] : STYLES.find(s => s.tag === 'h' + k)); }
   else if (mod && e.shiftKey && (k === '.' || k === '>')) { e.preventDefault(); this.bumpSize(1); }
   else if (mod && e.shiftKey && (k === ',' || k === '<')) { e.preventDefault(); this.bumpSize(-1); }
   else if (mod && k === 'enter') { e.preventDefault(); this.insertPageBreak(); }
   else if (mod && k === '.' && !e.shiftKey) { e.preventDefault(); this.exec('superscript'); }
   else if (mod && k === ',' && !e.shiftKey) { e.preventDefault(); this.exec('subscript'); }
   else if (mod && e.shiftKey && k === 'x') { e.preventDefault(); this.exec('strikeThrough'); }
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
   if (blk) { blk.classList.remove('title', 'subtitle'); if (s.cls) blk.classList.add(s.cls); if (!blk.className) blk.removeAttribute('class'); }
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
   for (const p of Array.from(this.ed.querySelectorAll('p, h1, h2, h3, h4, h5, h6'))) {
    if (!p.querySelector(':scope > ul, :scope > ol') || !p.parentNode) continue;
    const parts = [];
    let cur = null;
    for (const n of Array.from(p.childNodes)) {
     if (n.nodeType === 1 && /^(UL|OL|P|DIV|TABLE|H\d)$/.test(n.tagName)) { cur = null; parts.push(n); }
     else { if (!cur) { cur = p.cloneNode(false); parts.push(cur); } cur.append(n); }
    }
    const real = parts.filter(n => !(n.tagName === p.tagName && !n.textContent.trim() && !n.querySelector('img, br + *')));
    p.replaceWith(...real);
   }
   if (keep && keep[0] && this.ed.contains(keep[0])) { try { const r = document.createRange(); r.setStart(keep[0], keep[1]); r.collapse(true); s.removeAllRanges(); s.addRange(r); } catch (e) {} }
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
   const cur = blk ? blk.style.lineHeight : '';
   menu(b, [{ header: '줄 간격' }].concat(['1', '1.15', '1.5', '2'].map(v => ({ label: { 1: '1줄', 1.15: '1.15줄', 1.5: '1.5줄', 2: '2줄' }[v], check: cur === v, value: 'lh:' + v })),
    ['-', { label: '단락 앞에 공백 추가', value: 'before' }, { label: '단락 뒤에 공백 추가', value: 'after' }, { label: '단락 앞뒤 공백 없애기', value: 'none' }])).then(v => {
    if (!v) return;
    for (const el of this.blocksInSelection()) {
     if (v.startsWith('lh:')) el.style.lineHeight = v.slice(3);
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
  snapshot(initial) {
   const html = this.serial();
   const last = this.undoStack[this.undoStack.length - 1];
   if (last && last.html === html) return;
   this.undoStack.push({ html, sel: this.saveSel() });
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
   this.loadSel(s.sel);
   this.ctx.changed(); this.paginate(); this.renderOutline(); this.syncUndo(); this.syncToolbar();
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
   this.sheet.classList.toggle('pageless', !this.paged);
  }
  paginate() {
   if (!this.ed.isConnected) return;
   const p = this.page, m = p.margin, step = p.h + GAP;
   const blocks = Array.from(this.ed.children);
   for (const b of blocks) if (b.dataset.pg) { b.style.marginTop = b.dataset.pgm || ''; delete b.dataset.pg; delete b.dataset.pgm; if (!b.getAttribute('style')) b.removeAttribute('style'); }
   if (this.paged) {
    for (let pass = 0; pass < 3; pass++) {
     const base = this.ed.getBoundingClientRect().top;
     const z = this.zoomFactor();
     let shift = 0, changedAny = false;
     for (const b of blocks) {
      const r = b.getBoundingClientRect();
      const top = (r.top - base) / z + shift, height = r.height / z;
      const pageIdx = Math.max(0, Math.floor(top / step));
      const contentBottom = pageIdx * step + p.h - m.bottom;
      const forced = b.matches('hr.page-break');
      if ((top + height > contentBottom + 1 && height < p.h - m.top - m.bottom && top > pageIdx * step + m.top + 1) || (forced && top < contentBottom)) {
       const nextTop = (pageIdx + 1) * step + m.top;
       const push = forced ? nextTop - top - height : nextTop - top;
       if (push > 0.5) {
        const cur = parseFloat(getComputedStyle(b).marginTop) || 0;
        b.dataset.pg = '1'; b.dataset.pgm = b.style.marginTop || '';
        const el = forced ? b.nextElementSibling : b;
        if (forced) { b.dataset.pg = '1'; b.style.marginBottom = ''; }
        if (el && el !== b) { if (!el.dataset.pg) { el.dataset.pg = '1'; el.dataset.pgm = el.style.marginTop || ''; } el.style.marginTop = ((parseFloat(getComputedStyle(el).marginTop) || 0) + push) + 'px'; }
        else b.style.marginTop = (cur + push) + 'px';
        shift += push; changedAny = true;
       }
      }
     }
     if (!changedAny) break;
     if (pass === 0) continue;
    }
   }
   const total = this.ed.scrollHeight;
   const pages = this.paged ? Math.max(1, Math.ceil((total - 1) / step)) : 1;
   this.pageCount = pages;
   const minH = this.paged ? pages * step - GAP : total;
   this.ed.style.minHeight = minH + 'px';
   this.drawPages(pages);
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
    head.innerHTML = this.hfHtml(p.header, i, n);
    foot.innerHTML = this.hfHtml(p.footer, i, n);
   });
  }
  hfHtml(html, i, n) { return html ? String(html).replace(/\{page\}/g, i + 1).replace(/\{pages\}/g, n) : ''; }
  zoomFactor() { return parseFloat(this.sheet.style.zoom) || 1; }
  applyZoom() {
   let z = this.zoom;
   if (z === 'fit') z = Math.min(200, Math.max(25, Math.floor((this.canvas.clientWidth - 32) / this.page.w * 100)));
   this.sheet.style.zoom = z / 100;
   this.tbEls.zoom.set(this.zoom === 'fit' ? '맞춤' : z + '%');
  }

  // ---------- inserts ----------
  insertHtml(html) { this.ed.focus({ preventScroll: true }); document.execCommand('insertHTML', false, html); this.dirty(); }
  async insertLink() {
   const r = this.range(); if (!r) return;
   const a = this.closest('a');
   const text = h('input', { value: a ? a.textContent : r.toString(), placeholder: '표시할 텍스트' });
   const url = h('input', { value: a ? a.getAttribute('href') : '', placeholder: 'https://' });
   const body = h('div.stack', null, h('div.field', null, h('label', { text: '텍스트' }), text), h('div.field', null, h('label', { text: '링크' }), url));
   const v = await dialog({ title: a ? '링크 수정' : '링크 삽입', size: 'narrow', body, actions: a ? [{ label: '링크 삭제', value: 'remove', kind: 'text danger' }, { label: '취소', value: null }, { label: '적용', value: 'ok', default: true }] : [{ label: '취소', value: null }, { label: '적용', value: 'ok', default: true }] });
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
   const img = await this.ctx.host.call('pickImage', {}).catch(e => { this.ctx.app.errorDialog('이미지를 넣지 못했습니다', e); return null; });
   if (!img || !img.data) return;
   const mime = /\.png$/i.test(img.name) ? 'image/png' : /\.gif$/i.test(img.name) ? 'image/gif' : /\.webp$/i.test(img.name) ? 'image/webp' : /\.svg$/i.test(img.name) ? 'image/svg+xml' : 'image/jpeg';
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
   probe.onerror = () => snackbar('이미지를 읽지 못했습니다.');
   probe.src = src;
  }
  tablePicker(anchor) {
   const r = this.range();
   const grid = h('div.dc-tgrid');
   const label = h('div.t-label-m.muted', { text: '표 삽입', style: { padding: '4px 8px' } });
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
   dialog({ title: '특수 문자', body: grid, actions: [{ label: '닫기', value: true, default: true }] });
  }
  insertDate() { const d = new Date(); this.insertHtml(d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.'); }
  insertToc() {
   const hs = Array.from(this.ed.querySelectorAll('h1, h2, h3'));
   if (!hs.length) { snackbar('목차를 만들려면 제목 1~3 스타일을 쓴 단락이 필요합니다.'); return; }
   hs.forEach((x, i) => { if (!x.id) x.id = 'h-' + Date.now().toString(36) + i; });
   this.insertHtml('<p class="toc-title"><b>목차</b></p>' + hs.map(x => '<p style="margin-left:' + (+x.tagName[1] - 1) * 18 + 'pt"><a href="#' + x.id + '">' + root.WXml.escHtml(x.textContent) + '</a></p>').join(''));
  }
  async headerFooter() {
   const p = this.page;
   const txt = v => String(v || '').replace(/<[^>]+>/g, '');
   const head = h('input', { value: txt(p.header), placeholder: '비워 두면 표시하지 않습니다' });
   const foot = h('input', { value: txt(p.footer), placeholder: '예: {page} / {pages}' });
   const body = h('div.stack', null, h('div.field', null, h('label', { text: '머리글' }), head), h('div.field', null, h('label', { text: '바닥글' }), foot), h('span.t-body-s', { text: '{page}는 쪽 번호, {pages}는 전체 쪽 수로 바뀝니다.' }));
   const ok = await dialog({ title: '머리글과 바닥글', body, actions: [{ label: '취소', value: false }, { label: '적용', value: true, default: true }] });
   if (!ok) return;
   const wrap = v => v.trim() ? '<p style="text-align:center">' + root.WXml.escHtml(v.trim()) + '</p>' : '';
   p.header = wrap(head.value); p.footer = wrap(foot.value);
   this.drawPages(this.pageCount || 1); this.ctx.changed();
  }
  pageNumbers() { this.page.footer = '<p style="text-align:center">{page}</p>'; this.drawPages(this.pageCount || 1); this.ctx.changed(); snackbar('쪽 번호를 바닥글에 넣었습니다.'); }
  async pageSetup() {
   const p = this.page;
   const cur = Object.keys(PAGE_SIZES).find(k => { const [w, hh] = PAGE_SIZES[k]; return (w === p.w && hh === p.h) || (w === p.h && hh === p.w); }) || 'A4';
   const size = h('select', null, Object.keys(PAGE_SIZES).map(k => h('option', { value: k, text: k, selected: k === cur || null })));
   const orient = h('select', null, h('option', { value: 'p', text: '세로', selected: p.w <= p.h || null }), h('option', { value: 'l', text: '가로', selected: p.w > p.h || null }));
   const mm = px => Math.round(px / 96 * 25.4 * 10) / 10;
   const num = v => h('input', { type: 'number', min: '0', step: '1', value: mm(v) });
   const mt = num(p.margin.top), mb = num(p.margin.bottom), ml = num(p.margin.left), mr = num(p.margin.right);
   const f = (l, el) => h('div.field', null, h('label', { text: l }), el);
   const body = h('div.stack', null, h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' } }, f('용지 크기', size), f('방향', orient)),
    h('div.t-label-l', { text: '여백 (mm)', style: { color: 'var(--on-surface)' } }), h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' } }, f('위', mt), f('아래', mb), f('왼쪽', ml), f('오른쪽', mr)),
    h('div.row', null, h('span', { text: '페이지로 나누어 보기' }), (() => { const s = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(this.paged) }); s.onclick = () => s.setAttribute('aria-checked', String(s.getAttribute('aria-checked') !== 'true')); this._pgSwitch = s; return s; })()));
   const ok = await dialog({ title: '페이지 설정', body, actions: [{ label: '취소', value: false }, { label: '확인', value: true, default: true }] });
   if (!ok) return;
   let [w, hh] = PAGE_SIZES[size.value];
   if (orient.value === 'l') [w, hh] = [hh, w];
   const px = v => Math.max(0, Math.round((+v || 0) / 25.4 * 96));
   Object.assign(p, { w, h: hh, margin: { top: px(mt.value), bottom: px(mb.value), left: px(ml.value), right: px(mr.value) } });
   this.paged = this._pgSwitch.getAttribute('aria-checked') === 'true';
   this.applyPage(); this.paginate(); this.applyZoom(); this.ctx.changed();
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
   this.dirty();
  }
  async cellColor(anchor) { const cell = this.cellAt(); if (!cell) return; const c = await colorPicker(anchor, '', { none: '없음' }); if (c == null) return; cell.style.backgroundColor = c || ''; this.dirty(); }
  tableItems(anchor) {
   const inT = !!this.cellAt();
   return [
    { label: '위에 행 삽입', icon: 'move_up', disabled: !inT, run: () => this.tableOp('rowAbove') },
    { label: '아래에 행 삽입', icon: 'move_down', disabled: !inT, run: () => this.tableOp('rowBelow') },
    { label: '왼쪽에 열 삽입', icon: 'chevron_left', disabled: !inT, run: () => this.tableOp('colLeft') },
    { label: '오른쪽에 열 삽입', icon: 'chevron_right', disabled: !inT, run: () => this.tableOp('colRight') },
    '-',
    { label: '행 삭제', icon: 'delete', disabled: !inT, run: () => this.tableOp('delRow') },
    { label: '열 삭제', icon: 'delete', disabled: !inT, run: () => this.tableOp('delCol') },
    { label: '표 삭제', icon: 'delete', disabled: !inT, danger: true, run: () => this.tableOp('delTable') },
    '-',
    { label: '셀 배경색…', icon: 'fill', disabled: !inT, run: () => this.cellColor(anchor || this.tbEls.table) },
    { label: '테두리 표시', icon: 'borders', disabled: !inT, check: inT && !this.cellAt().closest('table').classList.contains('borderless'), run: () => this.tableOp('borders') }
   ];
  }

  // ---------- images ----------
  click(e) {
   const li = e.target.closest('ul.checklist > li');
   if (li && e.offsetX < 0) { li.setAttribute('data-checked', String(li.getAttribute('data-checked') !== 'true')); this.dirty(); return; }
   const a = e.target.closest('a');
   if (a && (e.ctrlKey || e.metaKey)) { e.preventDefault(); const href = a.getAttribute('href'); if (href && href.startsWith('#')) { const t = this.ed.querySelector(href); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'center' }); } else if (href) this.ctx.host.call('openUrl', { url: href }).catch(() => {}); return; }
   if (e.target.tagName === 'IMG') this.showImageTools(e.target); else this.hideImageTools();
  }
  showImageTools(img) {
   this.hideImageTools();
   this.activeImg = img;
   const box = h('div.dc-imgbox');
   const handle = h('span.dc-imghandle');
   box.append(handle);
   const place = () => { const r = img.getBoundingClientRect(), c = this.canvas.getBoundingClientRect(); Object.assign(box.style, { left: (r.left - c.left + this.canvas.scrollLeft) + 'px', top: (r.top - c.top + this.canvas.scrollTop) + 'px', width: r.width + 'px', height: r.height + 'px' }); };
   place();
   const bar = h('div.dc-imgbar', null,
    button('왼쪽', { kind: 'text xs', onclick: () => { img.style.cssText = ''; img.style.display = 'block'; img.style.marginRight = 'auto'; this.dirty(); place(); } }),
    button('가운데', { kind: 'text xs', onclick: () => { img.style.cssText = ''; img.style.display = 'block'; img.style.margin = '0 auto'; this.dirty(); place(); } }),
    button('오른쪽', { kind: 'text xs', onclick: () => { img.style.cssText = ''; img.style.display = 'block'; img.style.marginLeft = 'auto'; this.dirty(); place(); } }),
    button('원래 크기', { kind: 'text xs', onclick: () => { img.removeAttribute('width'); img.removeAttribute('height'); img.style.width = ''; img.style.height = ''; this.dirty(); place(); } }),
    iconButton('delete', '이미지 삭제', () => { img.remove(); this.hideImageTools(); this.dirty(); }, 'sm'));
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
  hideImageTools() { if (this.imgBox) { this.imgBox.remove(); this.imgBox = null; this.activeImg = null; } }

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
   catch (_) { snackbar('Ctrl+Shift+V로 서식 없이 붙여넣을 수 있습니다.'); }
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
    { label: '잘라내기', icon: 'cut', key: 'Ctrl+X', disabled: !r || r.collapsed, run: () => { this.restoreRange(r); document.execCommand('cut'); this.dirty(); } },
    { label: '복사', icon: 'copy', key: 'Ctrl+C', disabled: !r || r.collapsed, run: () => { this.restoreRange(r); document.execCommand('copy'); } },
    { label: '서식 없이 붙여넣기', icon: 'paste', key: 'Ctrl+Shift+V', run: () => { this.restoreRange(r); this.pastePlain(); } },
    '-',
    { label: a ? '링크 수정' : '링크 삽입', icon: 'link', run: () => { this.restoreRange(r); this.insertLink(); } },
    inT ? { label: '표', icon: 'table', sub: () => this.tableItems() } : null,
    '-',
    { label: '서식 지우기', icon: 'format_clear', run: () => { this.restoreRange(r); this.clearFormat(); } }
   ].filter(Boolean);
   menu({ x: e.clientX, y: e.clientY }, items);
  }

  // ---------- find & replace ----------
  openFind(replace) {
   const panel = this.rightPanel;
   panel.hidden = false; panel.innerHTML = '';
   const q = h('input', { placeholder: '찾을 내용', 'aria-label': '찾을 내용' });
   const rep = h('input', { placeholder: '바꿀 내용', 'aria-label': '바꿀 내용' });
   const count = h('span.t-body-s.muted', { text: '' });
   const caseSw = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-label': '대소문자 구분' });
   let hits = [], cur = -1;
   const run = () => {
    hits = this.search(q.value, caseSw.getAttribute('aria-checked') === 'true');
    count.textContent = q.value ? (hits.length ? (cur + 1 > 0 ? cur + 1 : 0) + ' / ' + hits.length : '결과 없음') : '';
    if (root.CSS && CSS.highlights) { CSS.highlights.set('ws-find', new Highlight(...hits)); }
   };
   const go = d => { if (!hits.length) return; cur = (cur + d + hits.length) % hits.length; const r = hits[cur]; const s = getSelection(); s.removeAllRanges(); s.addRange(r); const rect = r.getBoundingClientRect(); const c = this.canvas.getBoundingClientRect(); if (rect.top < c.top + 40 || rect.bottom > c.bottom - 40) this.canvas.scrollBy({ top: rect.top - c.top - c.height / 3, behavior: 'smooth' }); count.textContent = (cur + 1) + ' / ' + hits.length; };
   q.addEventListener('input', () => { cur = -1; run(); });
   q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') close(); });
   caseSw.addEventListener('click', () => { caseSw.setAttribute('aria-checked', String(caseSw.getAttribute('aria-checked') !== 'true')); cur = -1; run(); });
   const replaceOne = () => { if (cur < 0) { go(1); return; } const r = hits[cur]; if (!r) return; const s = getSelection(); s.removeAllRanges(); s.addRange(r); this.ed.focus({ preventScroll: true }); document.execCommand('insertText', false, rep.value); this.dirty(); run(); if (hits.length) { cur = Math.min(cur, hits.length - 1) - 1; go(1); } };
   const replaceAll = () => { const n = hits.length; if (!n) return; for (let i = hits.length - 1; i >= 0; i--) { const r = hits[i]; r.deleteContents(); r.insertNode(document.createTextNode(rep.value)); } this.ed.normalize(); this.dirty(); this.snapshot(); run(); snackbar(n + '개를 바꿨습니다.'); };
   const close = () => { panel.hidden = true; if (root.CSS && CSS.highlights) CSS.highlights.delete('ws-find'); this.ed.focus(); };
   panel.append(h('header', null, h('h3', { text: '찾기 및 바꾸기' }), iconButton('close', '닫기', close)),
    h('div.scroll', null, h('div.stack', { style: { display: 'grid', gap: '12px' } },
     h('div.field.compact', null, q), h('div', { style: { display: 'flex', alignItems: 'center', gap: '4px' } }, count, h('span', { style: { flex: 1 } }), iconButton('chevron_up', '이전', () => go(-1), 'sm'), iconButton('chevron_down', '다음', () => go(1), 'sm')),
     h('div.row', null, h('span', { text: '대소문자 구분' }), caseSw),
     replace !== false ? h('div.field.compact', null, rep) : null,
     h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } }, button('바꾸기', { kind: 'tonal xs', onclick: replaceOne }), button('모두 바꾸기', { kind: 'filled xs', onclick: replaceAll })))));
   root.WMotion.animate(panel, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
   const sel = getSelection().toString();
   if (sel && sel.length < 80) q.value = sel;
   setTimeout(() => { q.focus(); q.select(); run(); }, 30);
  }
  search(needle, matchCase) {
   const out = [];
   if (!needle) return out;
   const w = document.createTreeWalker(this.ed, NodeFilter.SHOW_TEXT);
   const n2 = matchCase ? needle : needle.toLowerCase();
   let n;
   while ((n = w.nextNode())) {
    const t = matchCase ? n.nodeValue : n.nodeValue.toLowerCase();
    let i = t.indexOf(n2);
    while (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + needle.length); out.push(r); i = t.indexOf(n2, i + needle.length); }
   }
   return out;
  }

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
   if (!hs.length) list.append(h('p.t-body-m.muted', { text: '제목 스타일을 쓴 단락이 여기에 표시됩니다.', style: { margin: '4px 8px' } }));
   hs.forEach(x => { const lvl = x.matches('p.title') ? 0 : +x.tagName[1] - 1; const b = h('button.mi.sl', { type: 'button', text: x.textContent.trim() || '(빈 제목)', style: { paddingLeft: 12 + lvl * 14 + 'px' } }); b.addEventListener('click', () => x.scrollIntoView({ behavior: 'smooth', block: 'start' })); list.append(b); });
   this.outline.innerHTML = '';
   this.outline.append(h('header', null, h('h3', { text: '문서 개요' }), iconButton('close', '닫기', () => this.toggleOutline(false))), h('div.scroll.menu-like', null, list));
  }

  // ---------- word count ----------
  wordCount() {
   const st = this.counts();
   const body = h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '10px 24px', color: 'var(--on-surface)' } },
    [['쪽', st.pages], ['단어', st.words], ['글자 (공백 포함)', st.chars], ['글자 (공백 제외)', st.charsNoSpace], ['원고지 (200자)', Math.ceil(st.charsNoSpace / 200)]].map(([k, v]) => [h('span', { text: k }), h('b.tabular', { text: v.toLocaleString() })]));
   dialog({ title: '글자 수', body, size: 'narrow', actions: [{ label: '닫기', value: true, default: true }] });
  }
  counts() {
   const text = this.ed.innerText || '';
   return { pages: this.pageCount || 1, words: (text.match(/[^\s]+/g) || []).length, chars: text.replace(/\n/g, '').length, charsNoSpace: text.replace(/\s/g, '').length };
  }
  stats() { const c = this.counts(); return [['쪽 수', String(c.pages)], ['글자 수', c.chars.toLocaleString() + '자']]; }

  // ---------- menus ----------
  menus() {
   const zoomItems = () => ['fit', 50, 75, 90, 100, 125, 150, 200].map(z => ({ label: z === 'fit' ? '너비에 맞춤' : z + '%', check: this.zoom === z, run: () => { this.zoom = z; this.applyZoom(); } }));
   return [
    { label: '수정', items: () => [
     { label: '실행 취소', icon: 'undo', key: 'Ctrl+Z', disabled: this.undoStack.length < 2, run: () => this.undo() },
     { label: '다시 실행', icon: 'redo', key: 'Ctrl+Y', disabled: !this.redoStack.length, run: () => this.redo() },
     '-',
     { label: '잘라내기', icon: 'cut', key: 'Ctrl+X', run: () => { this.ed.focus(); document.execCommand('cut'); this.dirty(); } },
     { label: '복사', icon: 'copy', key: 'Ctrl+C', run: () => { this.ed.focus(); document.execCommand('copy'); } },
     { label: '서식 없이 붙여넣기', icon: 'paste', key: 'Ctrl+Shift+V', run: () => this.pastePlain() },
     '-',
     { label: '모두 선택', key: 'Ctrl+A', run: () => { this.ed.focus(); document.execCommand('selectAll'); } },
     '-',
     { label: '찾기', icon: 'search', key: 'Ctrl+F', run: () => this.openFind(false) },
     { label: '찾기 및 바꾸기', icon: 'find_replace', key: 'Ctrl+H', run: () => this.openFind(true) }] },
    { label: '보기', items: () => [
     { label: '문서 개요', icon: 'outline', on: !this.outline.hidden, run: () => this.toggleOutline() },
     { label: '페이지로 나누어 보기', check: this.paged, run: () => { this.paged = !this.paged; this.applyPage(); this.paginate(); } },
     { label: '확대/축소', icon: 'zoom_in', sub: zoomItems },
     '-',
     { label: '전체 화면', icon: 'fullscreen', run: () => this.ctx.host.call('fullscreen', {}).catch(() => document.documentElement.requestFullscreen && document.documentElement.requestFullscreen()) }] },
    { label: '삽입', items: () => [
     { label: '이미지', icon: 'image', run: () => this.insertImage() },
     { label: '표', icon: 'table', sub: () => [2, 3, 4, 5].map(n => ({ label: n + ' × ' + n + ' 표', run: () => this.insertTable(n, n) })).concat(['-', { label: '크기 직접 고르기…', run: () => this.tablePicker(this.tbEls.table) }]) },
     { label: '링크', icon: 'link', key: 'Ctrl+K', run: () => this.insertLink() },
     '-',
     { label: '가로선', icon: 'hr', run: () => this.insertHtml('<hr><p><br></p>') },
     { label: '페이지 나누기', icon: 'page_break', key: 'Ctrl+Enter', run: () => this.insertPageBreak() },
     { label: '특수 문자', icon: 'omega', run: () => this.insertSpecial() },
     { label: '오늘 날짜', icon: 'calendar', run: () => this.insertDate() },
     '-',
     { label: '머리글과 바닥글…', icon: 'header', run: () => this.headerFooter() },
     { label: '쪽 번호', icon: 'list_number', run: () => this.pageNumbers() },
     { label: '목차', icon: 'outline', run: () => this.insertToc() }] },
    { label: '서식', items: () => [
     { label: '텍스트', icon: 'bold', sub: () => [
      { label: '굵게', key: 'Ctrl+B', run: () => this.exec('bold') }, { label: '기울임꼴', key: 'Ctrl+I', run: () => this.exec('italic') }, { label: '밑줄', key: 'Ctrl+U', run: () => this.exec('underline') },
      { label: '취소선', key: 'Alt+Shift+5', run: () => this.exec('strikeThrough') }, { label: '위 첨자', key: 'Ctrl+.', run: () => this.exec('superscript') }, { label: '아래 첨자', key: 'Ctrl+,', run: () => this.exec('subscript') }] },
     { label: '단락 스타일', icon: 'text_size', sub: () => STYLES.map(s => ({ label: s.label, check: this.curStyle === s.label, run: () => this.setBlock(s) })) },
     { label: '정렬', icon: 'align_left', sub: () => [['justifyLeft', '왼쪽'], ['justifyCenter', '가운데'], ['justifyRight', '오른쪽'], ['justifyFull', '양쪽']].map(([c, l]) => ({ label: l, check: this.curAlign === c, run: () => this.exec(c) })) },
     { label: '줄 및 단락 간격', icon: 'line_spacing', run: () => this.spacingMenu(this.tbEls.spacing) },
     { label: '목록', icon: 'list_bullet', sub: () => [{ label: '글머리 기호', run: () => this.list(false) }, { label: '번호 매기기', run: () => this.list(true) }, { label: '체크리스트', run: () => this.toggleChecklist() }] },
     { label: '표', icon: 'table', sub: () => this.tableItems() },
     '-',
     { label: '페이지 설정…', icon: 'page_setup', run: () => this.pageSetup() },
     { label: '서식 지우기', icon: 'format_clear', key: 'Ctrl+\\', run: () => this.clearFormat() }] },
    { label: '도구', items: () => [
     { label: '글자 수', icon: 'word_count', key: 'Ctrl+Shift+C', run: () => this.wordCount() },
     { label: '맞춤법 검사 표시', icon: 'spell', check: this.ed.spellcheck, run: () => { this.ed.spellcheck = !this.ed.spellcheck; root.WStore.setSetting('spell', this.ed.spellcheck); const html = this.ed.innerHTML; this.ed.innerHTML = html; } }] }
   ];
  }

  // ---------- output ----------
  stripped() {
   const c = this.ed.cloneNode(true);
   c.querySelectorAll('[data-pg]').forEach(el => { el.style.marginTop = el.dataset.pgm || ''; el.removeAttribute('data-pg'); el.removeAttribute('data-pgm'); if (!el.getAttribute('style')) el.removeAttribute('style'); });
   c.querySelectorAll('.dc-imgbox').forEach(x => x.remove());
   return c;
  }
  getModel() {
   const p = this.page, pt = v => Math.round(v * 0.75 * 10) / 10;
   const page = { w: pt(p.w), h: pt(p.h), margin: { t: pt(p.margin.top), r: pt(p.margin.right), b: pt(p.margin.bottom), l: pt(p.margin.left) } };
   if (p.header) page.header = p.header; if (p.footer) page.footer = p.footer;
   return { kind: 'docs', html: this.stripped().innerHTML, page, source: this.source };
  }
  pageSize() { return { w: this.page.w, h: this.page.h }; }
  printHtml() {
   const p = this.page, m = p.margin;
   const wrap = h('div.dc-print', { style: { width: p.w + 'px' } });
   const body = h('div.dc-edit.dc-printbody', { html: this.stripped().innerHTML, style: { padding: '0 ' + m.right + 'px 0 ' + m.left + 'px' } });
   const css = h('style', { text: '@page { size: ' + p.w + 'px ' + p.h + 'px; margin: ' + m.top + 'px 0 ' + m.bottom + 'px 0; } .dc-printbody hr.page-break { break-after: page; border: 0; margin: 0; }' });
   wrap.append(css, body);
   return wrap;
  }
  commit() {}
  back() { if (!this.rightPanel.hidden) { this.rightPanel.hidden = true; return true; } return false; }
  destroy() { document.removeEventListener('selectionchange', this.onSel); if (this.ro) this.ro.disconnect(); if (root.CSS && CSS.highlights) CSS.highlights.delete('ws-find'); }
 }
 function rgbHex(c) { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); return m ? [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('').toUpperCase() : ''; }
 root.WDocsEditor = DocsEditor;
})(window);
