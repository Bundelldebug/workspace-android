// Neutral rich-text model shared by the word-processor codecs (DOCX, ODT, HWPX, HWP, RTF).
// block  = { type:'p', ps:{...}, runs:[...] } | { type:'table', rows, widths, bordered } | { type:'pagebreak' }
// run    = { text, b,i,u,s,sup,sub,color,bg,size(pt),font,href } | { br:true } | { tab:true } | { image:{src,w,h} }
(function (root) {
 'use strict';
 const X = () => root.WXml;
 const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'TABLE', 'BLOCKQUOTE', 'PRE', 'HR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'NAV', 'FIGURE', 'FIGCAPTION', 'DL', 'DT', 'DD', 'ADDRESS', 'CENTER']);

 // ---------- HTML → blocks ----------
 function htmlToBlocks(html) {
  const doc = new DOMParser().parseFromString('<!doctype html><meta charset="utf-8"><body>' + (html || '') + '</body>', 'text/html');
  const out = [];
  walkBlocks(doc.body, out, {}, null);
  return out.length ? out : [{ type: 'p', ps: {}, runs: [] }];
 }

 function cssOf(el) {
  const st = el.style || {};
  return st;
 }

 function runStyle(el, base) {
  const s = Object.assign({}, base);
  const t = el.tagName;
  if (t === 'B' || t === 'STRONG') s.b = true;
  if (t === 'I' || t === 'EM' || t === 'CITE' || t === 'VAR') s.i = true;
  // the line under an insertion or through a deletion belongs to the mark (`um`, `sm`), not to the text
  if (t === 'U') { s.u = true; delete s.um; } else if (t === 'INS' && !s.u) s.u = s.um = true;
  if (t === 'S' || t === 'STRIKE') { s.s = true; delete s.sm; } else if (t === 'DEL' && !s.s) s.s = s.sm = true;
  if (t === 'SUP') s.sup = true;
  if (t === 'SUB') s.sub = true;
  if (t === 'CODE' || t === 'KBD' || t === 'SAMP' || t === 'TT') s.font = 'Consolas';
  if (t === 'MARK') s.bg = s.bg || 'FFF3A3';
  if (t === 'A' && el.getAttribute('href') && !/^[\s\u0000-\u001f]*(javascript|vbscript):/i.test(el.getAttribute('href'))) s.href = el.getAttribute('href');
  if (t === 'INS' || (el.classList && el.classList.contains('ws-ins'))) { s.ins = { author: el.getAttribute('data-author') || WT('사용자'), date: el.getAttribute('data-date') || '' }; }
  if (t === 'DEL' || (el.classList && el.classList.contains('ws-del'))) { s.del = { author: el.getAttribute('data-author') || WT('사용자'), date: el.getAttribute('data-date') || '' }; }
  if (el.classList && el.classList.contains('ws-cm') && el.getAttribute('data-cm')) s.cm = el.getAttribute('data-cm');
  if (t === 'FONT') {
   if (el.getAttribute('color')) s.color = X().toHex(el.getAttribute('color')) || s.color;
   if (el.getAttribute('face')) s.font = el.getAttribute('face').split(',')[0].replace(/["']/g, '').trim();
   const sz = { 1: 7.5, 2: 10, 3: 12, 4: 13.5, 5: 18, 6: 24, 7: 36 }[el.getAttribute('size')];
   if (sz) s.size = sz;
  }
  const st = cssOf(el);
  if (st.fontWeight) s.b = st.fontWeight === 'bold' || parseInt(st.fontWeight, 10) >= 600;
  if (st.fontStyle) s.i = st.fontStyle === 'italic' || st.fontStyle === 'oblique';
  const deco = (st.textDecorationLine || st.textDecoration || '');
  if (deco.includes('underline')) s.u = true;
  if (deco.includes('line-through')) s.s = true;
  if (st.color) s.color = X().toHex(st.color) || s.color;
  if (st.backgroundColor) { const bg = X().toHex(st.backgroundColor); if (bg) s.bg = bg; }
  if (st.fontSize) { const pt = X().toPt(st.fontSize, s.size || 11); if (pt) s.size = Math.round(pt * 2) / 2; }
  if (st.fontFamily) s.font = st.fontFamily.split(',')[0].replace(/["']/g, '').trim();
  if (st.verticalAlign === 'super') s.sup = true;
  if (st.verticalAlign === 'sub') s.sub = true;
  if (st.letterSpacing) { const ls = X().toPt(st.letterSpacing); if (ls && Math.abs(ls) >= 0.15) s.ls = Math.round(ls * 10) / 10; }
  if (el.getAttribute && el.getAttribute('data-sx')) { const sx = +el.getAttribute('data-sx'); if (sx && sx !== 100) s.sx = sx; }
  return s;
 }

 function paraStyle(el, inherited) {
  const ps = Object.assign({}, inherited || {});
  const st = cssOf(el);
  const al = st.textAlign || el.getAttribute && el.getAttribute('align');
  if (al) ps.align = al === 'justify' ? 'justify' : al === 'center' ? 'center' : (al === 'right' || al === 'end') ? 'right' : 'left';
  const ml = X().toPt(st.marginLeft || (/^T[DH]$/.test(el.tagName || '') ? '' : st.paddingLeft)); // a cell's padding is not a paragraph indent
  if (ml) ps.indent = (ps.indent || 0) + ml;
  const ti = X().toPt(st.textIndent);
  if (ti) ps.first = ti;
  if (st.lineHeight) { const n = parseFloat(st.lineHeight); if (n > 0 && n < 6 && !/[a-z%]/.test(st.lineHeight.replace(/[\d.]/g, ''))) ps.line = Math.round(n / root.WPaper.LINE * 1e4) / 1e4; } // lines, as every file format counts them
  const mt = X().toPt(st.marginTop), mb = X().toPt(st.marginBottom);
  if (mt != null) ps.before = mt;
  if (mb != null) ps.after = mb;
  if (st.backgroundColor && !/^T[DH]$/.test(el.tagName || '')) { const bg = X().toHex(st.backgroundColor); if (bg) ps.shade = bg; }
  if (st.breakBefore === 'page' || st.pageBreakBefore === 'always') ps.pageBreak = true;
  return ps;
 }

 function newPara(ps) { return { type: 'p', ps: Object.assign({}, ps), runs: [] }; }

 function walkBlocks(parent, out, ps, list) {
  let cur = null;
  const flush = () => { if (cur) { out.push(cur); cur = null; } };
  const ensure = () => cur || (cur = newPara(ps), cur.list = list ? Object.assign({}, list) : undefined, cur);
  for (let n = parent.firstChild; n; n = n.nextSibling) {
   if (n.nodeType === 3) {
    const t = n.nodeValue.replace(/[\r\n\t ]+/g, ' ');
    if (!t.trim() && (!cur || !cur.runs.length)) continue;
    ensure().runs.push(Object.assign({ text: t }, {}));
    continue;
   }
   if (n.nodeType !== 1) continue;
   const tag = n.tagName;
   if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'META' || tag === 'TITLE') continue;
   if (!BLOCK.has(tag)) { const p = ensure(); inline(n, p, {}); continue; }
   flush();
   const myPs = paraStyle(n, ps);
   if (/^H[1-6]$/.test(tag)) {
    const p = newPara(Object.assign(myPs, { heading: +tag[1] })), tid = /^h-(\w+)$/.exec(n.id || '');
    if (tid) p.runs.push({ bm: 'toc_' + tid[1] }); // the place a table of contents points at
    inlineChildren(n, p, {});
    out.push(p);
   } else if (tag === 'P' || tag === 'DT' || tag === 'DD' || tag === 'FIGCAPTION' || tag === 'ADDRESS') {
    if (hasBlockChild(n)) { walkBlocks(n, out, myPs, list); continue; }
    const p = newPara(myPs);
    if (list) p.list = Object.assign({}, list);
    if (n.classList && n.classList.contains('title')) p.ps.title = true;
    if (n.classList && n.classList.contains('subtitle')) p.ps.subtitle = true;
    inlineChildren(n, p, {});
    out.push(p);
   } else if (tag === 'PRE') {
    const lines = n.textContent.replace(/\r/g, '').split('\n');
    lines.forEach(l => { const p = newPara(Object.assign({}, myPs, { code: true })); p.runs.push({ text: l, font: 'Consolas' }); out.push(p); });
   } else if (tag === 'HR') {
    out.push(n.classList.contains('page-break') || /page/.test(n.className) ? { type: 'pagebreak' } : { type: 'hr' });
   } else if (tag === 'BLOCKQUOTE') {
    walkBlocks(n, out, Object.assign(myPs, { indent: (myPs.indent || 0) + root.WPaper.QUOTE, quote: true }), list);
   } else if (tag === 'UL' || tag === 'OL') {
    walkList(n, out, ps, list);
   } else if (tag === 'NAV' && n.classList && n.classList.contains('ws-toc')) {
    const items = Array.from(n.querySelectorAll('a'));
    const hd = newPara(Object.assign({}, myPs, { heading: 2 })); hd.runs.push({ text: (n.querySelector('.toc-head span') || { textContent: (n.getAttribute('data-lof') ? root.WLang.word(n.getAttribute('data-lof')) + ' ' : '') + root.WLang.word('목차') }).textContent, b: true }); out.push(hd);
    items.forEach(a => { const p = newPara(myPs), ml = X().toPt(a.style.marginLeft); if (ml) p.ps.indent = (p.ps.indent || 0) + ml; p.runs.push({ text: a.textContent.trim(), href: (a.getAttribute('href') || '').replace(/^#h-(\w+)$/, '#bm-toc_$1') }); const pg = a.getAttribute('data-p'); if (pg) { p.ps.toc = true; p.runs.push({ tab: true }, { text: pg, href: p.runs[0].href }); } out.push(p); });
   } else if (tag === 'TABLE') {
    out.push(tableBlock(n));
   } else {
    // div & friends
    if (n.classList && n.classList.contains('page-break')) { out.push({ type: 'pagebreak' }); continue; }
    if (hasBlockChild(n)) walkBlocks(n, out, myPs, list);
    else { const p = newPara(myPs); if (list) p.list = Object.assign({}, list); inlineChildren(n, p, {}); out.push(p); }
   }
  }
  flush();
 }

 function walkList(n, out, ps, list) {
  const tag = n.tagName;
  const level = list ? list.level + 1 : 0;
  const id = (root.__wsListSeq = (root.__wsListSeq || 0) + 1);
  const lst = { ordered: tag === 'OL', level: Math.min(level, 8), id, start: +n.getAttribute('start') || 1, check: !!(n.classList && n.classList.contains('checklist')) };
  for (let li = n.firstChild; li; li = li.nextSibling) {
   // words left between the items belong to the item before them
   if (li.nodeType === 3 ? li.data.trim() : li.nodeType === 1 && li.tagName !== 'LI' && li.tagName !== 'BR' && !BLOCK.has(li.tagName) && li.textContent.trim()) { let p = out[out.length - 1]; if (!p || p.type !== 'p' || !p.list || p.list.id !== id) { p = newPara(ps); p.list = Object.assign({}, lst); out.push(p); } inline(li, p, {}); continue; }
   if (li.nodeType !== 1) continue;
   if (li.tagName === 'LI') {
    const before = out.length;
    walkBlocks(li, out, paraStyle(li, ps), lst);
    if (out.length === before) { const p = newPara(ps); p.list = Object.assign({}, lst); out.push(p); }
    if (lst.check && out[before]) out[before].checked = li.getAttribute('data-checked') === 'true';
   } else if (li.tagName === 'UL' || li.tagName === 'OL') {
    walkList(li, out, ps, lst);
   }
  }
 }

 function hasBlockChild(el) {
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (BLOCK.has(c.tagName)) return true;
  return false;
 }

 function inlineChildren(el, p, base) {
  for (let n = el.firstChild; n; n = n.nextSibling) inline(n, p, base);
 }

 function inline(n, p, base) {
  if (n.nodeType === 3) {
   const t = n.nodeValue.replace(/[\r\n\t ]+/g, ' ');
   if (t) p.runs.push(Object.assign({ text: t }, base));
   return;
  }
  if (n.nodeType !== 1) return;
  const tag = n.tagName;
  if (tag === 'BR') { p.runs.push({ br: true }); return; }
  if (tag === 'SUP' && n.classList && n.classList.contains('ws-fn')) {
   p.runs.push({ fn: n.getAttribute('data-fn') || n.textContent.trim() || '1' });
   return;
  }
  if (tag === 'A' && n.classList && n.classList.contains('ws-bm')) {
   p.runs.push({ bm: n.getAttribute('data-bm') || n.getAttribute('id') || 'bm' });
   return;
  }
  if (n.classList && n.classList.contains('ws-tab') && !n.textContent.trim()) { p.runs.push({ tab: true }); return; }
  if (n.classList && n.classList.contains('ws-eq')) {
   p.runs.push({ eq: n.getAttribute('data-eq') || n.textContent || '' });
   return;
  }
  if (tag === 'IMG') {
   const src = n.getAttribute('src') || '';
   if (/^data:/.test(src)) {
    const w = parseFloat(n.getAttribute('width') || n.style.width) || 0;
    const h = parseFloat(n.getAttribute('height') || n.style.height) || 0;
    const wrap = n.getAttribute('data-wrap') || (n.classList.contains('img-wrap-left') ? 'left' : n.classList.contains('img-wrap-right') ? 'right' : n.classList.contains('img-wrap-behind') ? 'behind' : n.classList.contains('img-wrap-block') ? 'top-bottom' : '');
    const im = { src, w, h, alt: n.getAttribute('alt') || '' }; for (const k of ['chart', 'qr']) { const v = n.getAttribute('data-' + k); if (v) im.data = k + ':' + v; }
    if (wrap) im.wrap = wrap;
    const rec = { image: im }; if (base.ins) rec.ins = base.ins; if (base.del) rec.del = base.del;
    p.runs.push(rec);
   }
   return;
  }
  if (tag === 'INPUT' && n.type === 'checkbox') { p.runs.push(Object.assign({ text: n.checked ? '☑ ' : '☐ ' }, base)); return; }
  if (BLOCK.has(tag)) { // stray block inside inline context
   p.runs.push({ br: true });
   inlineChildren(n, p, runStyle(n, base));
   return;
  }
  inlineChildren(n, p, runStyle(n, base));
 }

 function parseBorderCss(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (/^(none|0|hidden)$/i.test(s)) return { style: 'none', w: 0, color: '' };
  const sm = /\b(solid|dashed|dotted|double)\b/i.exec(s);
  const wm = /([\d.]+)(pt|px)/i.exec(s);
  const cm = /(#[0-9a-f]{3,6}|rgb\([^)]+\))/i.exec(s);
  const w = wm ? (wm[2].toLowerCase() === 'px' ? +wm[1] * 0.75 : +wm[1]) : 0.75;
  return { style: sm ? sm[1].toLowerCase() : 'solid', w: Math.round(w * 10) / 10, color: cm ? (X().toHex(cm[1]) || '000000') : '000000' };
 }
 function tableBlock(t) {
  const rows = [];
  const trs = Array.from(t.rows || []);
  for (const tr of trs) {
   const row = [];
   for (const td of Array.from(tr.cells)) {
    const blocks = [];
    walkBlocks(td, blocks, paraStyle(td, {}), null);
    if (td.tagName === 'TH') blocks.forEach(b => b.runs && b.runs.forEach(r => { if (r.text != null && r.b == null) r.b = true; }));
    const bg = X().toHex(td.style.backgroundColor || td.getAttribute('bgcolor'));
    const w = X().toPt(td.style.width || (td.getAttribute('width') ? td.getAttribute('width') + 'px' : ''));
    const pad = td.style.paddingTop ? ['Top', 'Right', 'Bottom', 'Left'].map(k => X().toPt(td.style['padding' + k]) || 0) : null;
    const bmap = { t: parseBorderCss(td.style.borderTop), r: parseBorderCss(td.style.borderRight), b: parseBorderCss(td.style.borderBottom), l: parseBorderCss(td.style.borderLeft) };
    const borders = (bmap.t || bmap.r || bmap.b || bmap.l) ? bmap : null;
    const cell = { colspan: td.colSpan || 1, rowspan: td.rowSpan || 1, bg, w, pad, valign: td.style.verticalAlign || '', blocks: blocks.length ? blocks : [newPara({})] };
    if (borders) cell.borders = borders;
    row.push(cell);
   }
   rows.push(row);
  }
  const bordered = !(t.classList && t.classList.contains('borderless')) && t.getAttribute('border') !== '0';
  return { type: 'table', rows, bordered };
 }

 // ---------- blocks → HTML ----------
 const esc = s => X().escHtml(s);
 function runCss(r) {
  const css = [];
  if (r.color && r.color !== 'auto') css.push('color:#' + r.color);
  if (r.bg) css.push('background-color:#' + r.bg);
  if (r.size) css.push('font-size:' + r.size + 'pt');
  if (r.font) css.push("font-family:'" + String(r.font).replace(/'/g, '') + "'");
  if (r.ls) css.push('letter-spacing:' + r.ls + 'pt');
  if (r.sx && r.sx !== 100) css.push('display:inline-block;transform:scaleX(' + (r.sx / 100).toFixed(2) + ');transform-origin:left center');
  return css.join(';');
 }
 function runHtml(r) {
  if (r.br) return '<br>';
  if (r.pageBreak) return '';
  if (r.tab) return '<span class="ws-tab"> </span>';
  if (r.fn) return `<sup class="ws-fn" data-fn="${esc(r.fn)}" contenteditable="false">${esc(r.fn)}</sup>`;
  if (r.bm) return WT('<a class="ws-bm" id="bm-{0}" data-bm="{1}" title="책갈피: {2}"></a>', esc(r.bm), esc(r.bm), esc(r.bm));
  if (r.eq != null) return `<span class="ws-eq" data-eq="${esc(r.eq)}" contenteditable="false">${esc(formatHwpEq(r.eq))}</span>`;
  if (r.image) {
   const w = r.image.w ? ` width="${Math.round(r.image.w)}"` : '';
   const h = r.image.h ? ` height="${Math.round(r.image.h)}"` : '';
   const wr = r.image.wrap ? ` data-wrap="${esc(r.image.wrap)}" class="img-wrap-${esc(r.image.wrap === 'top-bottom' ? 'block' : r.image.wrap)}"` : '';
   if (!r.image.src) return `<span class="ws-missing-image"${w ? ` style="width:${Math.round(r.image.w)}px;height:${Math.round(r.image.h || 60)}px"` : ''}>${esc(r.image.alt || WT('그림'))}</span>`;
   const pic = `<img src="${r.image.src}"${w}${h}${wr} alt="${esc(r.image.alt || '')}"${r.image.data ? ` data-${r.image.data.split(':')[0]}="${esc(r.image.data.slice(r.image.data.indexOf(':') + 1))}"` : ''}>`, rev = r.ins || r.del, el = r.ins ? 'ins' : 'del';
   return rev ? `<${el} class="ws-${el}" data-author="${esc(rev.author || '')}" data-date="${esc(rev.date || '')}">${pic}</${el}>` : pic;
  }
  let s = esc(r.text || '').replace(/ {2}/g, '  ');
  if (!s) return '';
  if (r.b) s = `<b>${s}</b>`;
  if (r.i) s = `<i>${s}</i>`;
  if (r.u && !(r.um && r.ins)) s = `<u>${s}</u>`;
  if (r.s && !(r.sm && r.del)) s = `<s>${s}</s>`;
  if (r.sup) s = `<sup>${s}</sup>`;
  if (r.sub) s = `<sub>${s}</sub>`;
  const css = runCss(r);
  const sxAttr = r.sx && r.sx !== 100 ? ` data-sx="${r.sx}"` : '';
  if (css || sxAttr) s = `<span${sxAttr}${css ? ` style="${css}"` : ''}>${s}</span>`;
  if (r.cm) s = `<span class="ws-cm" data-cm="${esc(r.cm)}">${s}</span>`;
  if (r.ins) s = `<ins class="ws-ins" data-author="${esc(r.ins.author || '')}" data-date="${esc(r.ins.date || '')}">${s}</ins>`;
  if (r.del) s = `<del class="ws-del" data-author="${esc(r.del.author || '')}" data-date="${esc(r.del.date || '')}">${s}</del>`;
  if (r.href) s = `<a href="${esc(r.href)}">${s}</a>`;
  return s;
 }
 function formatHwpEq(src) {
  let s = String(src || '');
  const map = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', sigma: 'σ', omega: 'ω', sum: '∑', prod: '∏', int: '∫', inf: '∞', infty: '∞', pm: '±', mp: '∓', times: '×', div: '÷', cdot: '·', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', rightarrow: '→', leftarrow: '←', Leftrightarrow: '⇔', sqrt: '√', partial: '∂', nabla: '∇', rm: '', it: '', left: '', right: '', '`': ' ', '~': ' ' };
  s = s.replace(/\s+over\s+/gi, ' / ');
  s = s.replace(/\b(alpha|beta|gamma|delta|epsilon|theta|lambda|mu|pi|sigma|omega|sum|prod|int|inf|infty|pm|mp|times|div|cdot|le|leq|ge|geq|ne|neq|approx|rightarrow|leftarrow|Leftrightarrow|sqrt|partial|nabla|rm|it|left|right)\b/g, m => map[m] != null ? map[m] : m);
  s = s.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
  return s || src;
 }
 function paraCss(ps) {
  const css = [];
  if (ps.align && ps.align !== 'left') css.push('text-align:' + ps.align);
  if (ps.indent) css.push('margin-left:' + Math.round(ps.indent) + 'pt');
  if (ps.first) css.push('text-indent:' + Math.round(ps.first) + 'pt');
  if (ps.line) css.push('line-height:' + Math.round(ps.line * root.WPaper.LINE * 100) / 100);
  if (ps.before != null && ps.before > 0) css.push('margin-top:' + Math.round(ps.before) + 'pt');
  if (ps.after != null) css.push('margin-bottom:' + Math.round(ps.after) + 'pt');
  if (ps.shade) css.push('background-color:#' + ps.shade);
  return css.join(';');
 }
 function inner(p) {
  const s = (p.runs || []).map(runHtml).join('');
  return s || '<br>';
 }
 // files keep a checklist as typed ☐ ☑ ✓ marks; turn those lines back into checklist items
 function checklists(blocks) {
  let n = 0, prev = false, top = null; // two checklists in a row stay two when the file had two lists
  for (const b of blocks) {
   if (b.type === 'table') (b.rows || []).forEach(row => row.forEach(c => c && c.blocks && checklists(c.blocks)));
   const r = b.type === 'p' && b.runs && b.runs[0], own = r && b.list && b.list.check;
   const m = r && r.text != null && (own ? /^([☐☑✓])\s+/ : /^([☐☑])\s+/).exec(r.text), hit = !!m || !!own;
   if (hit) {
    const at = b.list && !b.list.level ? b.list.id : null;
    if (!prev || at != null && top != null && at !== top) n++;
    if (at != null) top = at; else if (!prev) top = null;
    if (m) { r.text = r.text.slice(m[0].length); if (!r.text) b.runs.shift(); }
    b.checked = m ? m[1] !== '☐' : !!b.checked;
    if (!own) b.list = { ordered: false, level: (b.list && b.list.level) || 0, id: 'chk' + n, check: true };
   }
   prev = hit;
  }
  return blocks;
 }
 // a heading "목차" followed by links to headings is a table of contents again, so it can still be updated
 const TOC = new RegExp('^(?:(' + root.WLang.pattern('그림', '표', '수식') + ') )?(?:' + root.WLang.pattern('목차') + ')$');
 function tocAt(blocks, i) {
  const b = blocks[i], hd = b.type === 'p' && b.ps && b.ps.heading && TOC.exec((b.runs || []).map(r => r.text || '').join('').trim()); if (!hd) return null;
  const want = hd[1] ? /^#(?:bm-)?cap_/ : /^#(?:bm-)?toc_/, items = [];
  for (let j = i + 1; j < blocks.length; j++) { const p = blocks[j], all = p.type === 'p' && !p.list && p.runs || [], tab = all.findIndex(r => r.tab), rs = (tab > 0 && /^\s*\d+\s*$/.test(all.slice(tab).map(r => r.text || '').join('')) ? all.slice(0, tab) : all).filter(r => r.text); if (!rs.length || !rs.every(r => r.href && want.test(r.href))) break; items.push(`<a href="${esc(rs[0].href.replace(/^#(?:bm-)?toc_/, '#h-').replace(/^#cap_/, '#bm-cap_'))}"${p.ps && p.ps.indent ? ` style="margin-left:${Math.round(p.ps.indent)}pt"` : ''}>${esc(rs.map(r => r.text).join(''))}</a>`); }
  if (!items.length) return null;
  return { n: items.length, html: WT('<nav class="ws-toc{0}" contenteditable="false"><div class="toc-head"><span>{1}</span><button type="button" class="toc-refresh">목차 업데이트</button></div>{2}</nav>', hd[1] ? ' ws-lof" data-lof="' + root.WLang.wordOf(hd[1]) : '', hd[0], items.join('')) };
 }
 function blocksToHtml(blocks) {
  const out = [];
  let stack = []; // open lists [{tag, id}]
  const closeTo = depth => { while (stack.length > depth) out.push(stack.pop().tag === 'ol' ? '</li></ol>' : '</li></ul>'); };
  for (let bi = 0; bi < blocks.length; bi++) {
   const b = blocks[bi], toc = tocAt(blocks, bi);
   if (toc) { closeTo(0); out.push(toc.html); bi += toc.n; continue; }
   if (b.type === 'p' && b.list) {
    const lvl = b.list.level || 0;
    const tag = b.list.ordered ? 'ol' : 'ul';
    if (stack.length > lvl + 1) closeTo(lvl + 1);
    if (stack.length === lvl + 1 && (stack[lvl].tag !== tag || stack[lvl].id !== b.list.id)) closeTo(lvl);
    if (stack.length === lvl + 1) out.push('</li>');
    while (stack.length < lvl + 1) {
     const cls = b.list.check ? ' class="checklist"' : '';
     const start = b.list.ordered && b.list.start > 1 && stack.length === lvl ? ` start="${b.list.start}"` : '';
     out.push(`<${tag}${cls}${start}>`);
     stack.push({ tag, id: b.list.id });
     if (stack.length < lvl + 1) out.push('<li style="list-style:none">');
    }
    const css = paraCss(Object.assign({}, b.ps, { indent: 0 }));
    out.push(`<li${b.checked != null ? ` data-checked="${b.checked}"` : ''}${css ? ` style="${css}"` : ''}>${inner(b)}`);
    continue;
   }
   closeTo(0);
   if (b.type === 'pagebreak') { out.push('<hr class="page-break">'); continue; }
   if (b.type === 'hr') { out.push('<hr>'); continue; }
   if (b.type === 'table') { out.push(tableHtml(b)); continue; }
   const ps = b.ps || {};
   if (ps.pageBreak) out.push('<hr class="page-break">');
   const css = paraCss(ps);
   const attr = css ? ` style="${css}"` : '';
   if (ps.title) out.push(`<p class="title"${attr}>${inner(b)}</p>`);
   else if (ps.subtitle) out.push(`<p class="subtitle"${attr}>${inner(b)}</p>`);
   else if (ps.heading) {
    const t = (b.runs || []).find(r => /^toc_\w+$/.test(r.bm || ''));
    out.push(`<h${ps.heading}${t ? ` id="h-${t.bm.slice(4)}"` : ''}${attr}>${inner(t ? Object.assign({}, b, { runs: b.runs.filter(r => r !== t) }) : b)}</h${ps.heading}>`);
   }
   else if (ps.code && (b.runs || []).every(r => r.text != null && !['b', 'i', 'u', 's', 'color', 'bg', 'sup', 'sub', 'href', 'cm', 'ins', 'del'].some(k => r[k]))) { const line = (b.runs || []).map(r => esc(r.text)).join(''), last = out[out.length - 1]; if (bi && blocks[bi - 1].ps && blocks[bi - 1].ps.code && /<\/pre>$/.test(last)) out[out.length - 1] = last.slice(0, -6) + '\n' + line + '</pre>'; else out.push('<pre>' + line + '</pre>'); }
   else if (ps.quote) { const own = paraCss(Object.assign({}, ps, { indent: 0 })); out.push(`<blockquote${own ? ` style="${own}"` : ''}><p>${inner(b)}</p></blockquote>`); } // quotes in a row are one quote, joined below
   else out.push(`<p${attr}>${inner(b)}</p>`);
  }
  closeTo(0);
  return out.join('').replace(/<\/blockquote><blockquote>/g, '');
 }
 function borderCss(b) {
  if (!b) return '';
  if (b.style === 'none') return 'none';
  const w = b.w || 0.75;
  const st = b.style || 'solid';
  return `${st === 'double' ? Math.max(2.25, w) : w}pt ${st} #${b.color || '000000'}`;
 }
 function tableHtml(t) {
  const rows = t.rows.map(r => '<tr>' + r.filter(c => !c.hidden).map(c => {
   const a = [];
   if (c.colspan > 1) a.push(`colspan="${c.colspan}"`);
   if (c.rowspan > 1) a.push(`rowspan="${c.rowspan}"`);
   const css = [];
   if (c.bg) css.push('background-color:#' + c.bg);
   if (c.w) css.push('width:' + Math.round(c.w * 10) / 10 + 'pt');
   if (c.valign) css.push('vertical-align:' + c.valign);
   if (c.pad) css.push('padding:' + c.pad.map(v => +(+v).toFixed(1) + 'pt').join(' '));
   if (c.borders) {
    if (c.borders.t) css.push('border-top:' + borderCss(c.borders.t));
    if (c.borders.r) css.push('border-right:' + borderCss(c.borders.r));
    if (c.borders.b) css.push('border-bottom:' + borderCss(c.borders.b));
    if (c.borders.l) css.push('border-left:' + borderCss(c.borders.l));
   }
   if (css.length) a.push(`style="${css.join(';')}"`);
   return `<td${a.length ? ' ' + a.join(' ') : ''}>${blocksToHtml(c.blocks || [])}</td>`;
  }).join('') + '</tr>').join('');
  return `<table${t.bordered === false ? ' class="borderless"' : ''}><tbody>${rows}</tbody></table>`;
 }
 function blocksToText(blocks) {
  const out = [];
  for (const b of blocks) {
   if (b.type === 'p') out.push(b.runs && b.runs.length === 1 && b.runs[0].br ? '' : (b.runs || []).map(r => r.br ? '\n' : r.tab ? '\t' : (r.text || '')).join(''));
   else if (b.type === 'table') b.rows.forEach(r => out.push(r.map(c => blocksToText(c.blocks || []).replace(/\n/g, ' ')).join('\t')));
   else if (b.type === 'pagebreak') out.push('\f');
  }
  return out.join('\n');
 }
 // where each comment begins and ends: run -> { start, end }
 function commentEnds(blocks) {
  const ends = new Map(), first = new Set(), last = new Map();
  const walk = bs => { for (const b of bs || []) { if (b.type === 'table') (b.rows || []).forEach(q => q.forEach(c => c && walk(c.blocks))); for (const r of b.runs || []) if (r.cm) { const id = String(r.cm); if (!first.has(id)) { first.add(id); ends.set(r, { start: id }); } last.set(id, r); } } };
  walk(blocks); for (const [id, r] of last) ends.set(r, Object.assign(ends.get(r) || {}, { end: id }));
  return ends;
 }
 // the time a comment or a change was made, in the form files use; a time without a zone stays as it is written
 const isoDate = d => {
  const s = String(d || '').trim();
  if (/^\d{4}-\d\d-\d\d$/.test(s)) return s + 'T00:00:00Z';
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.test(s)) { const clean = s.replace(/\.\d+/, ''); return /(?:Z|[+-]\d\d:?\d\d)$/i.test(clean) ? clean : clean + 'Z'; }
  return new Date().toISOString().replace(/\.\d+Z$/, 'Z');
 };
 // the line under an insertion and through a deletion is drawn by the mark itself
 const bare = r => (r.ins && r.um) || (r.del && r.sm) ? Object.assign({}, r, r.um ? { u: false } : null, r.sm ? { s: false } : null) : r;
 root.WFlow = { commentEnds, isoDate, bare, htmlToBlocks, blocksToHtml, checklists, blocksToText, runHtml, formatHwpEq };
})(typeof window !== 'undefined' ? window : globalThis);
