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
  if (t === 'U' || t === 'INS') s.u = true;
  if (t === 'S' || t === 'STRIKE' || t === 'DEL') s.s = true;
  if (t === 'SUP') s.sup = true;
  if (t === 'SUB') s.sub = true;
  if (t === 'CODE' || t === 'KBD' || t === 'SAMP' || t === 'TT') s.font = 'Consolas';
  if (t === 'MARK') s.bg = s.bg || 'FFF3A3';
  if (t === 'A' && el.getAttribute('href')) s.href = el.getAttribute('href');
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
  if (st.lineHeight) { const n = parseFloat(st.lineHeight); if (n > 0 && n < 6 && !/[a-z%]/.test(st.lineHeight.replace(/[\d.]/g, ''))) ps.line = n; }
  const mt = X().toPt(st.marginTop), mb = X().toPt(st.marginBottom);
  if (mt != null) ps.before = mt;
  if (mb != null) ps.after = mb;
  if (st.backgroundColor) { const bg = X().toHex(st.backgroundColor); if (bg) ps.shade = bg; }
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
    const p = newPara(Object.assign(myPs, { heading: +tag[1] }));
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
    walkBlocks(n, out, Object.assign(myPs, { indent: (myPs.indent || 0) + 36, quote: true }), list);
   } else if (tag === 'UL' || tag === 'OL') {
    walkList(n, out, ps, list);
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
  if (tag === 'IMG') {
   const src = n.getAttribute('src') || '';
   if (/^data:/.test(src)) {
    const w = parseFloat(n.getAttribute('width') || n.style.width) || 0;
    const h = parseFloat(n.getAttribute('height') || n.style.height) || 0;
    p.runs.push({ image: { src, w, h, alt: n.getAttribute('alt') || '' } });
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
    row.push({ colspan: td.colSpan || 1, rowspan: td.rowSpan || 1, bg, w, pad, valign: td.style.verticalAlign || '', blocks: blocks.length ? blocks : [newPara({})] });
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
  return css.join(';');
 }
 function runHtml(r) {
  if (r.br) return '<br>';
  if (r.pageBreak) return '';
  if (r.tab) return '<span class="ws-tab"> </span>';
  if (r.image) {
   const w = r.image.w ? ` width="${Math.round(r.image.w)}"` : '';
   const h = r.image.h ? ` height="${Math.round(r.image.h)}"` : '';
   if (!r.image.src) return `<span class="ws-missing-image"${w ? ` style="width:${Math.round(r.image.w)}px;height:${Math.round(r.image.h || 60)}px"` : ''}>${esc(r.image.alt || '그림')}</span>`;
   return `<img src="${r.image.src}"${w}${h} alt="${esc(r.image.alt || '')}">`;
  }
  let s = esc(r.text || '').replace(/ {2}/g, '  ');
  if (!s) return '';
  if (r.b) s = `<b>${s}</b>`;
  if (r.i) s = `<i>${s}</i>`;
  if (r.u) s = `<u>${s}</u>`;
  if (r.s) s = `<s>${s}</s>`;
  if (r.sup) s = `<sup>${s}</sup>`;
  if (r.sub) s = `<sub>${s}</sub>`;
  const css = runCss(r);
  if (css) s = `<span style="${css}">${s}</span>`;
  if (r.href) s = `<a href="${esc(r.href)}">${s}</a>`;
  return s;
 }
 function paraCss(ps) {
  const css = [];
  if (ps.align && ps.align !== 'left') css.push('text-align:' + ps.align);
  if (ps.indent) css.push('margin-left:' + Math.round(ps.indent) + 'pt');
  if (ps.first) css.push('text-indent:' + Math.round(ps.first) + 'pt');
  if (ps.line) css.push('line-height:' + ps.line);
  if (ps.before != null && ps.before > 0) css.push('margin-top:' + Math.round(ps.before) + 'pt');
  if (ps.after != null) css.push('margin-bottom:' + Math.round(ps.after) + 'pt');
  if (ps.shade) css.push('background-color:#' + ps.shade);
  return css.join(';');
 }
 function inner(p) {
  const s = (p.runs || []).map(runHtml).join('');
  return s || '<br>';
 }
 function blocksToHtml(blocks) {
  const out = [];
  let stack = []; // open lists [{tag, id}]
  const closeTo = depth => { while (stack.length > depth) out.push(stack.pop().tag === 'ol' ? '</li></ol>' : '</li></ul>'); };
  for (const b of blocks) {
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
   else if (ps.heading) out.push(`<h${ps.heading}${attr}>${inner(b)}</h${ps.heading}>`);
   else if (ps.quote) out.push(`<blockquote${css ? ` style="${paraCss(Object.assign({}, ps, { indent: 0 }))}"` : ''}><p>${inner(b)}</p></blockquote>`);
   else out.push(`<p${attr}>${inner(b)}</p>`);
  }
  closeTo(0);
  return out.join('').replace(/<\/blockquote><blockquote>/g, '');
 }
 function tableHtml(t) {
  const rows = t.rows.map(r => '<tr>' + r.filter(c => !c.hidden).map(c => {
   const a = [];
   if (c.colspan > 1) a.push(`colspan="${c.colspan}"`);
   if (c.rowspan > 1) a.push(`rowspan="${c.rowspan}"`);
   const css = [];
   if (c.bg) css.push('background-color:#' + c.bg);
   if (c.w) css.push('width:' + Math.round(c.w) + 'pt');
   if (c.valign) css.push('vertical-align:' + c.valign);
   if (c.pad) css.push('padding:' + c.pad.map(v => +(+v).toFixed(1) + 'pt').join(' '));
   if (css.length) a.push(`style="${css.join(';')}"`);
   return `<td${a.length ? ' ' + a.join(' ') : ''}>${blocksToHtml(c.blocks || [])}</td>`;
  }).join('') + '</tr>').join('');
  return `<table${t.bordered === false ? ' class="borderless"' : ''}><tbody>${rows}</tbody></table>`;
 }
 function blocksToText(blocks) {
  const out = [];
  for (const b of blocks) {
   if (b.type === 'p') out.push((b.runs || []).map(r => r.br ? '\n' : r.tab ? '\t' : (r.text || '')).join(''));
   else if (b.type === 'table') b.rows.forEach(r => out.push(r.map(c => blocksToText(c.blocks || []).replace(/\n/g, ' ')).join('\t')));
   else if (b.type === 'pagebreak') out.push('\f');
  }
  return out.join('\n');
 }
 root.WFlow = { htmlToBlocks, blocksToHtml, blocksToText, runHtml };
})(typeof window !== 'undefined' ? window : globalThis);
