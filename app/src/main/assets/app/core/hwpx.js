// HWPX (OWPML, KS X 6101) reader and writer ↔ neutral rich-text blocks.
(function (root) {
 'use strict';
 const X = () => root.WXml, Z = () => root.WZip, F = () => root.WFlow;
 const HU = 75; // HWPUNIT per CSS px (7200 per inch / 96)

 // ---------------- read ----------------
 function sw(n) { // resolve <hp:switch>: prefer case, fall back to default
  const out = [];
  for (const c of X().kids(n)) {
   if (X().ln(c) === 'switch') { const cs = X().kids(c).find(k => X().ln(k) === 'case') || X().kids(c).find(k => X().ln(k) === 'default'); if (cs) out.push(...X().kids(cs)); }
   else out.push(c);
  }
  return out;
 }
 const BODY_LINE = Math.round(root.WPaper.BODY.line * 100); // percent
 function header(doc) {
  const h = { chars: {}, paras: {}, styles: {}, fills: {}, fonts: [], heads: {}, changes: {} };
  if (!doc) return h;
  const x = X();
  const word = x.all(doc, 'compatibleDocument').some(c => /MS_WORD/i.test(x.attr(c, 'targetProgram') || '')); // a file that came from Word counts lines the way Word does
  const who = {}; for (const a of x.all(doc, 'trackChangeAuthor')) who[x.attr(a, 'id')] = x.attr(a, 'name') || '';
  for (const c of x.all(doc, 'trackChange')) { const k = { insert: 'ins', delete: 'del' }[(x.attr(c, 'type') || '').toLowerCase()]; if (k) h.changes[x.attr(c, 'id')] = { [k]: { author: who[x.attr(c, 'authorID')] || '', date: x.attr(c, 'date') || '' } }; }
  for (const ff of x.all(doc, 'fontface')) if ((x.attr(ff, 'lang') || '').toUpperCase() === 'HANGUL') for (const f of x.all(ff, 'font')) h.fonts[+x.attr(f, 'id')] = x.attr(f, 'face');
  for (const bf of x.all(doc, 'borderFill')) {
   const b = { border: false, sides: {} };
   const mapSide = { topBorder: 't', rightBorder: 'r', bottomBorder: 'b', leftBorder: 'l' };
   for (const side of ['leftBorder', 'rightBorder', 'topBorder', 'bottomBorder']) {
    const s = x.kid(bf, side);
    if (!s) continue;
    const tp = (x.attr(s, 'type') || 'NONE').toUpperCase();
    if (tp !== 'NONE') {
     b.border = true;
     const style = /DOUBLE/.test(tp) ? 'double' : /DOT/.test(tp) ? 'dotted' : /DASH/.test(tp) ? 'dashed' : 'solid';
     const wm = /([\d.]+)/.exec(x.attr(s, 'width') || '');
     const w = wm ? Math.max(0.5, Math.round(+wm[1] * 2.835 * 10) / 10) : 0.75;
     const col = (x.attr(s, 'color') || '#000000').replace('#', '').toUpperCase();
     b.sides[mapSide[side]] = { style, w, color: /^[0-9A-F]{6}$/.test(col) ? col : '000000' };
    } else {
     b.sides[mapSide[side]] = { style: 'none', w: 0, color: '' };
    }
   }
   const wb = x.all(bf, 'winBrush')[0];
   if (wb) { const c = x.attr(wb, 'faceColor'); if (c && c !== 'none' && !/^#?FFFFFF$/i.test(c)) b.bg = c.replace('#', '').toUpperCase(); }
   h.fills[x.attr(bf, 'id')] = b;
  }
  for (const c of x.all(doc, 'charPr')) {
   const r = {};
   const ht = +x.attr(c, 'height'); if (ht) r.size = ht / 100;
   const tc = x.attr(c, 'textColor'); if (tc && !/^#?000000$/i.test(tc) && tc !== 'none') r.color = tc.replace('#', '').toUpperCase();
   const sc = x.attr(c, 'shadeColor'); if (sc && sc !== 'none' && !/^#?FFFFFF$/i.test(sc)) r.bg = sc.replace('#', '').toUpperCase(); else { const f = h.fills[x.attr(c, 'borderFillIDRef')]; if (f && f.bg) r.bg = f.bg; } // Word's shading arrives as a filled box behind the letters
   for (const k of x.kids(c)) {
    const n = x.ln(k);
    if (n === 'bold') r.b = true; else if (n === 'italic') r.i = true;
    else if (n === 'underline' && (x.attr(k, 'type') || 'NONE') !== 'NONE') r.u = true;
    else if (n === 'strikeout' && !/^(NONE|3D)?$/.test(x.attr(k, 'shape') || 'NONE')) r.s = true;
    else if (n === 'supscript') r.sup = true; else if (n === 'subscript') r.sub = true;
    else if (n === 'fontRef') { const f = h.fonts[+x.attr(k, 'hangul')]; if (f) r.font = f; }
    else if (n === 'spacing') { const sp = +x.attr(k, 'hangul'); if (sp) { const sz = r.size || root.WPaper.BODY.size; r.ls = Math.round(sp * sz / 100 * 10) / 10; } }
    else if (n === 'ratio') { const rt = +x.attr(k, 'hangul'); if (rt && rt !== 100) r.sx = rt; }
   }
    if (r.size === root.WPaper.BODY.size) delete r.size; if (r.font === root.WPaper.BODY.font || r.font === 'Malgun Gothic') delete r.font; // as the page already is
   h.chars[x.attr(c, 'id')] = r;
  }
  h.nums = {}; for (const n of x.all(doc, 'numbering')) for (const k of x.kids(n, 'paraHead')) { const lv = +x.attr(k, 'level') || 1, s = Math.max(+x.attr(k, 'start') || 1, lv === 1 ? +x.attr(n, 'start') || 1 : 1); if (s > 1) h.nums[x.attr(n, 'id') + ':' + ((+x.attr(k, 'level') || 1) - 1)] = s; }
  for (const n of x.all(doc, 'numbering')) for (const k of x.kids(n, 'paraHead')) h.heads[x.attr(n, 'id') + ':' + ((+x.attr(k, 'level') || 1) - 1)] = k.textContent || '';
  const boxes = new Set(); for (const n of x.all(doc, 'bullet')) if (x.kids(n, 'paraHead').some(k => x.attr(k, 'checkable') === '1')) boxes.add(x.attr(n, 'id'));
  for (const p of x.all(doc, 'paraPr')) {
   const ps = {};
   for (const k of sw(p)) {
    const n = x.ln(k);
    if (n === 'align') { const a = (x.attr(k, 'horizontal') || '').toUpperCase(); if (a === 'CENTER') ps.align = 'center'; else if (a === 'RIGHT') ps.align = 'right'; else if (a === 'JUSTIFY' || a === 'DISTRIBUTE') ps.align = 'justify'; }
    else if (n === 'margin') { for (const m of x.kids(k)) { const v = +x.attr(m, 'value') || 0; const ln = x.ln(m); if (ln === 'left' && v > 0) ps.indent = v / 100; else if (ln === 'intent' && v) ps.first = v / 100; else if (ln === 'prev' && v > 0) ps.before = v / 100; else if (ln === 'next' && v > 0) ps.after = v / 100; } }
    else if (n === 'lineSpacing' && (x.attr(k, 'type') || '') === 'PERCENT') { const v = +x.attr(k, 'value'); if (word && v) ps.wordLine = v / 100; else if (v && v !== BODY_LINE) ps.line = Math.round(v / (100 * root.WPaper.LINE) * 1e4) / 1e4; } // percent of the letter height; of the font's own line in a file from Word
    else if (n === 'border') { const f = h.fills[x.attr(k, 'borderFillIDRef')]; if (f && f.bg && !/^FFFFFF$/i.test(f.bg)) ps.shade = f.bg; if (f && f.sides) { const on = s => f.sides[s] && f.sides[s].style !== 'none'; if ((on('t') || on('b')) && !on('l') && !on('r')) ps.edge = true; } }
    else if (n === 'heading') {
     const ht = (x.attr(k, 'type') || '').toUpperCase();
     if (ht === 'OUTLINE') ps.outline = (+x.attr(k, 'level') || 0) + 1;
     else if (ht === 'BULLET') { ps.bulletLvl = +x.attr(k, 'level') || 0; ps.listRef = x.attr(k, 'idRef') || '0'; if (boxes.has(ps.listRef)) ps.box = x.attr(p, 'checked') === '1' ? 'on' : 'off'; }
     else if (ht === 'NUMBER') { const lv = +x.attr(k, 'level') || 0, ref = x.attr(k, 'idRef') || '0', mark = h.heads[ref + ':' + lv]; ps.listRef = ref; if (mark == null || /\^(\d|n)/i.test(mark)) ps.numberLvl = lv; else { ps.bulletLvl = lv; ps.listRef = 'n' + ref; if (/[☐□❑]/.test(mark)) ps.box = 'off'; } } // a "number" without a number in it is a bullet
    }
   }
   h.paras[x.attr(p, 'id')] = ps;
  }
  for (const s of x.all(doc, 'style')) {
   const name = x.attr(s, 'name') || '', en = x.attr(s, 'engName') || '';
   const m = /^(?:개요|제목)\s*(\d)$/.exec(name) || /^(?:Outline|Heading)\s*(\d)$/i.exec(en);
   h.styles[x.attr(s, 'id')] = { heading: m ? Math.min(6, +m[1]) : 0, quote: /^(인용|quote)$/i.test(name.trim()) || /^quot(e|ations)$/i.test(en.trim()), code: /^(코드|code|preformatted text|html preformatted)$/i.test(name.trim()) || /^code$/i.test(en.trim()), title: /^title$/i.test(en.trim()) || /^(제목|title)$/i.test(name.trim()), subtitle: /^subtitle$/i.test(en.trim()) || /^(부제|부제목|subtitle)$/i.test(name.trim()) };
  }
  return h;
 }

 function readParas(parent, ctx, out) {
  const x = X();
  for (const p of x.kids(parent)) if (x.ln(p) === 'p') readPara(p, ctx, out);
 }
 function readPara(p, ctx, out) {
  const x = X();
  const ps = Object.assign({}, ctx.h.paras[x.attr(p, 'paraPrIDRef')] || {});
  const st = ctx.h.styles[x.attr(p, 'styleIDRef')];
  if (st && st.heading) ps.heading = st.heading;
  else if (ps.outline) ps.heading = Math.min(6, ps.outline);
  let list = null; const box = ps.box; delete ps.box;
  if (ps.bulletLvl != null) { list = { ordered: false, level: ps.bulletLvl, id: 'hb-' + ps.listRef + '-' + ps.bulletLvl }; if (box) list.check = true; }
  else if (ps.numberLvl != null) list = { ordered: true, level: ps.numberLvl, id: 'hn-' + ps.listRef + '-' + ps.numberLvl, start: (ctx.h.nums || {})[ps.listRef + ':' + ps.numberLvl] || 1 };
  const edge = ps.edge; delete ps.edge; delete ps.outline; delete ps.bulletLvl; delete ps.numberLvl; delete ps.listRef;
  if (x.attr(p, 'pageBreak') === '1' && out.length) { out.push({ type: 'pagebreak' }); const c = p.previousSibling; if (c && c.nodeType === 8 && c.nodeValue === 'ws-brk' && !p.textContent.trim()) return; }
  let runs = [], put = false, activeHref = null; const after = [];
  // a table or a floating box in the middle of a paragraph parts the text before it from the text after it
  const place = t => { if (runs.length) { out.push(Object.assign({ type: 'p', ps: Object.assign({}, ps), runs }, list ? { list } : null)); runs = []; } out.push(t); put = true; };
  for (const r of x.kids(p)) {
   if (x.ln(r) !== 'run') continue;
   const cs = ctx.h.chars[x.attr(r, 'charPrIDRef')] || {};
   for (const k of x.kids(r)) {
    const n = x.ln(k);
    if (n === 't') { const before = runs.length; readText(k, cs, runs, ctx); if (activeHref) for (let i = before; i < runs.length; i++) if (runs[i].text) runs[i].href = activeHref; }
    else if (n === 'tbl') place(readTable(k, ctx));
    else if (n === 'pic') { const im = readPic(k, ctx); if (im) { if (isInline(k) || im.wrap) runs.push({ image: im }); else after.push({ type: 'p', ps: { align: 'center' }, runs: [{ image: im }] }); } }
    else if (n === 'ctrl') {
     readCtrl(k, ctx, runs);
     for (const ck of x.kids(k)) {
      if (x.ln(ck) === 'fieldBegin' && (x.attr(ck, 'type') || '').toUpperCase() === 'HYPERLINK') {
       const par = {}; for (const sp of x.all(ck, 'stringParam')) par[(x.attr(sp, 'name') || '').toLowerCase()] = sp.textContent || '';
       const cmd = /^((?:[^;\\]|\\.)*)/.exec(par.command || '')[1].replace(/\\(.)/g, '$1');
       for (const u of [par.path, par.url, cmd]) if (/^(https?:|mailto:|#)/i.test(u || '')) { activeHref = u; break; }
      } else if (x.ln(ck) === 'fieldBegin' && (x.attr(ck, 'type') || '').toUpperCase() === 'MEMO') {
       const par = {}; for (const sp of x.all(ck, 'stringParam')) par[x.attr(sp, 'name') || ''] = sp.textContent || '';
       const inner = [], sl = x.kid(ck, 'subList'); if (sl) readParas(sl, Object.assign({}, ctx, { memo: null }), inner);
       const id = String(ctx.comments.length + 1); ctx.comments.push({ id, author: par.Author || '', date: par.CreateDateTime || '', text: F().blocksToText(inner).trim() }); ctx.memo = { id, field: x.attr(ck, 'id') };
      } else if (x.ln(ck) === 'fieldEnd' && ctx.memo && x.attr(ck, 'beginIDRef') === ctx.memo.field) ctx.memo = null;
      else if (x.ln(ck) === 'fieldEnd') activeHref = null;
     }
    }
    else if (n === 'rect' || n === 'container' || n === 'ellipse' || n === 'polygon') {
     for (const dt of x.all(k, 'drawText')) { const sl = x.kid(dt, 'subList'); if (sl) { const inner = []; readParas(sl, ctx, inner); if (inner.length) after.push({ type: 'table', bordered: true, rows: [[{ colspan: 1, rowspan: 1, blocks: inner }]] }); } }
     for (const pc of x.all(k, 'pic')) { const im = readPic(pc, ctx); if (im) after.push({ type: 'p', ps: { align: 'center' }, runs: [{ image: im }] }); }
    } else if (n === 'equation') { const sc = x.kid(k, 'script'); if (sc) runs.push({ eq: sc.textContent }); }
   }
  }
  if (ps.wordLine) { ps.line = root.WPaper.lineIn(ps.wordLine, root.WPaper.fontOf({ runs })); if (!ps.line) delete ps.line; delete ps.wordLine; }
  if (!runs.length && !after.length && !put && !list && edge) { out.push({ type: 'hr' }); return; }
  if (st && st.title && !ps.heading) ps.title = true; else if (st && st.subtitle) ps.subtitle = true;
  if (ps.title || ps.subtitle) for (const r of runs) { delete r.size; delete r.color; if (ps.title) delete r.b; }
  if (st && st.code && !list) { ps.code = true; for (const k of ['line', 'shade', 'after', 'before']) delete ps[k]; for (const r of runs) { delete r.font; delete r.size; } }
  if (st && st.quote && !ps.heading && !list) { ps.quote = true; delete ps.indent; for (const r of runs) if (r.color === '444746') delete r.color; for (const k of ['before', 'after']) if (ps[k] === 8) delete ps[k]; }
  if (ps.heading && st && st.heading) { const H = root.WPaper.HEAD[ps.heading]; for (const r of runs) if (r.b && ((r.size || root.WPaper.BODY.size) === H.size || ps.heading === 6 && r.size === 10)) { delete r.b; delete r.size; if (r.color === H.color) delete r.color; } if (ps.before === H.before || ps.before === 8) delete ps.before; if (ps.after === H.after || ps.after === 4) delete ps.after; } // the look of our own heading
  if (runs.length || !after.length && !put) { const blk = { type: 'p', ps, runs }; if (list) { blk.list = list; if (list.check) blk.checked = box === 'on'; } out.push(blk); }
  out.push(...after);
 }
 function isInline(pic) { const pos = X().kid(pic, 'pos'); return !pos || X().attr(pos, 'treatAsChar') === '1'; }
 function readText(t, cs, runs, ctx) {
  const x = X();
  let buf = '';
  const flush = () => { if (buf) { runs.push(Object.assign({ text: buf }, cs, ctx.pen ? { bg: ctx.pen } : null, ctx.rev, ctx.memo ? { cm: ctx.memo.id } : null)); buf = ''; } };
  for (const c of t.childNodes) {
   if (c.nodeType === 3) buf += c.nodeValue;
   else if (c.nodeType === 1) {
    const n = x.ln(c);
    if (n === 'tab') { flush(); runs.push({ tab: true }); }
    else if (n === 'lineBreak') { flush(); runs.push({ br: true }); }
    else if (n === 'nbSpace' || n === 'fwSpace') buf += ' ';
    else if (n === 'hyphen') buf += '-';
    else if (n === 'markpenBegin') { flush(); ctx.pen = (x.attr(c, 'color') || '').replace('#', '').toUpperCase() || null; }
    else if (n === 'markpenEnd') { flush(); ctx.pen = null; }
    else if (n === 'insertBegin' || n === 'deleteBegin') { flush(); ctx.rev = ctx.h.changes[x.attr(c, 'TcId')] || null; }
    else if (n === 'insertEnd' || n === 'deleteEnd') { flush(); ctx.rev = null; }
    else buf += c.textContent || '';
   }
  }
  flush();
 }
 function readPic(pic, ctx) {
  const x = X();
  const img = x.all(pic, 'img')[0];
  if (!img) return null;
  const src = ctx.bin[x.attr(img, 'binaryItemIDRef')];
  if (!src) return null;
  const sz = x.kid(pic, 'sz') || x.kid(pic, 'curSz');
  const w = sz ? Math.round((+x.attr(sz, 'width') || 0) / HU) : 0, h = sz ? Math.round((+x.attr(sz, 'height') || 0) / HU) : 0;
  const im = { src, w: w > 0 ? w : 0, h: h > 0 ? h : 0 };
  if (!isInline(pic)) { const flow = x.attr(pic, 'textWrap') || '', at = (x.attr(x.kid(pic, 'pos'), 'horzAlign') || '').toUpperCase(); if (flow === 'SQUARE') im.wrap = at === 'RIGHT' || x.attr(pic, 'textFlow') === 'LEFT_ONLY' ? 'right' : 'left'; else if (flow === 'BEHIND_TEXT') im.wrap = 'behind'; else if (flow === 'TOP_AND_BOTTOM' && at === 'CENTER') im.wrap = 'top-bottom'; }
  return im;
 }
 function readCtrl(c, ctx, runs) {
  const x = X();
  for (const k of x.kids(c)) {
   const n = x.ln(k);
   if ((n === 'header' || n === 'footer') && !ctx.page[n]) {
    const sl = x.kid(k, 'subList');
    if (sl) { const b = []; readParas(sl, ctx, b); const html = F().blocksToHtml(b); if (F().blocksToText(b).trim()) ctx.page[n] = html; }
   } else if (n === 'bookmark') { const nm = x.attr(k, 'name'); if (nm) runs.push({ bm: nm });
   } else if (n === 'colPr') {
    const cc = +x.attr(k, 'colCount'); if (cc > 1) ctx.page.cols = Math.min(4, cc);
   } else if (n === 'autoNum') { const nt = (x.attr(k, 'numType') || '').toUpperCase(); if (runs && nt === 'PAGE') runs.push({ text: '{page}' }); else if (runs && nt === 'TOTAL_PAGE') runs.push({ text: '{pages}' }); } else if (n === 'footNote') {
    const sl = x.kid(k, 'subList');
    if (sl) {
     const b = []; readParas(sl, ctx, b);
     const id = String(ctx.footnotes.length + 1);
     ctx.footnotes.push({ id, html: F().blocksToHtml(b) });
     if (runs) runs.push({ fn: id });
    }
   }
  }
 }
 function readTable(tbl, ctx) {
  const x = X();
  const rows = [];
  let bordered = false;
  const tf = ctx.h.fills[x.attr(tbl, 'borderFillIDRef')]; if (tf && tf.border) bordered = true;
  for (const tr of x.kids(tbl)) {
   if (x.ln(tr) !== 'tr') continue;
   const row = [];
   for (const tc of x.kids(tr)) {
    if (x.ln(tc) !== 'tc') continue;
    const span = x.kid(tc, 'cellSpan'), csz = x.kid(tc, 'cellSz');
    const fill = ctx.h.fills[x.attr(tc, 'borderFillIDRef')];
    if (fill && fill.border) bordered = true;
    const blocks = [];
    const sl = x.kid(tc, 'subList');
    if (sl) readParas(sl, ctx, blocks);
    const va = sl ? (x.attr(sl, 'vertAlign') || '').toUpperCase() : '';
    const cell = { colspan: span ? Math.max(1, +x.attr(span, 'colSpan') || 1) : 1, rowspan: span ? Math.max(1, +x.attr(span, 'rowSpan') || 1) : 1, w: csz ? Math.round((+x.attr(csz, 'width') || 0) / 10) / 10 || null : null, bg: fill && fill.bg || null, valign: va === 'CENTER' ? 'middle' : va === 'BOTTOM' ? 'bottom' : null, blocks: blocks.length ? blocks : [{ type: 'p', ps: {}, runs: [] }] };
    if (fill && fill.sides && Object.values(fill.sides).some(s => s.style !== 'solid' || s.color !== '000000' || s.w > 1)) cell.borders = fill.sides;
    row.push(cell);
   }
   rows.push(row);
  }
  return { type: 'table', rows, bordered };
 }
 function readPage(secDoc) {
  // page model is in points (1pt = 100 HWPUNIT), like DOCX/ODT
  const x = X();
  const pp = x.all(secDoc, 'pagePr')[0];
  if (!pp) return null;
  const m = x.kid(pp, 'margin');
  const P = v => Math.round((+v || 0) / 10) / 10;
  let w = P(x.attr(pp, 'width')), h = P(x.attr(pp, 'height'));
  if ((x.attr(pp, 'landscape') || '') === 'NARROWLY' && w < h) [w, h] = [h, w];
  const page = { w, h };
  if (m) page.margin = { t: P(+x.attr(m, 'top') + (+x.attr(m, 'header') || 0)), b: P(+x.attr(m, 'bottom') + (+x.attr(m, 'footer') || 0)), l: P(x.attr(m, 'left')), r: P(x.attr(m, 'right')) };
  return page;
 }

 async function read(bytes) {
  const z = await Z().readZip(bytes);
  const x = X();
  const hpfText = await z.text('Contents/content.hpf');
  const hpf = hpfText ? x.parse(hpfText) : null;
  const items = {}; const spine = [];
  if (hpf) {
   for (const it of x.all(hpf, 'item')) items[x.attr(it, 'id')] = { href: x.attr(it, 'href'), type: x.attr(it, 'media-type') };
   for (const r of x.all(hpf, 'itemref')) spine.push(x.attr(r, 'idref'));
  }
  const headerPath = (items.header && items.header.href) || 'Contents/header.xml';
  const hText = await z.text(headerPath);
  const ctx = { h: header(hText ? x.parse(hText) : null), bin: {}, page: {}, footnotes: [], comments: [] };
  let budget = 64 * 1024 * 1024;
  for (const id in items) {
   const it = items[id];
   if (!/^image\//.test(it.type || '') && !/^BinData\//i.test(it.href || '')) continue;
   const data = z.has(it.href) ? await z.bytes(it.href) : null;
   if (!data || data.length > budget) continue;
   budget -= data.length;
   ctx.bin[id] = x.dataUrl(data, it.href);
  }
  let sections = spine.map(id => items[id] && items[id].href).filter(h => h && /section\d+\.xml$/i.test(h));
  if (!sections.length) sections = z.names.filter(n => /^Contents\/section\d+\.xml$/i.test(n)).sort((a, b) => +a.match(/(\d+)\.xml/i)[1] - +b.match(/(\d+)\.xml/i)[1]);
  if (!sections.length) throw new Error(WT('HWPX 본문(section)을 찾을 수 없습니다.'));
  const blocks = [];
  let page = null;
  for (let i = 0; i < sections.length; i++) {
   const t = await z.text(sections[i]);
   if (!t) continue;
   const wmM = /<!--ws-wm:([^>]+)-->/.exec(t);
   if (wmM && !ctx.page.watermark) { try { ctx.page.watermark = JSON.parse(decodeURIComponent(wmM[1])); } catch (_) {} }
   const doc = x.parse(t);
   if (!page) page = readPage(doc);
   if (i > 0 && blocks.length) blocks.push({ type: 'pagebreak' });
   const from = blocks.length; readParas(doc.documentElement, ctx, blocks); const b0 = blocks[from]; if (/<!--ws-lead-->/.test(t) && blocks[from + 1] && b0.type === 'p' && !(b0.runs || []).some(r => r.text || r.image)) blocks.splice(from, 1); // our own carrier paragraph
  }
  // our own writer draws a horizontal line as a row of ─ characters
  blocks.forEach((b, i) => { if (b.type === 'p' && b.runs && /^─{20}$/.test(b.runs.map(r => r.text || '').join(''))) blocks[i] = { type: 'hr' }; });
  const model = { kind: 'docs', html: F().blocksToHtml(F().checklists(blocks)) };
  if (page || ctx.page.header || ctx.page.footer || ctx.page.cols || ctx.page.watermark) model.page = Object.assign({}, page || {}, ctx.page);
  if (ctx.footnotes.length) model.footnotes = ctx.footnotes;
  if (ctx.comments.length) model.comments = ctx.comments;
  return model;
 }

 // ---------------- write ----------------
 const NS = 'xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hhs="http://www.hancom.co.kr/hwpml/2011/history" xmlns:hm="http://www.hancom.co.kr/hwpml/2011/master-page" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:ooxmlchart="http://www.hancom.co.kr/hwpml/2016/ooxmlchart" xmlns:hwpunitchar="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar" xmlns:epub="http://www.idpf.org/2007/ops" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"';
 const LANGS = ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER'];

 class Writer {
  constructor() {
   this.fonts = [root.WPaper.BODY.font];
   this.chars = []; this.charKey = new Map();
   this.paras = []; this.paraKey = new Map();
   this.fills = [null, { border: false }, { border: false }, { border: true }]; // ids 1..3: none, none(char), solid
   this.fillKey = new Map();
   this.changes = []; this.authors = []; this.memos = 0; this.cms = new Map(); this.ends = new Map();
   this.bins = []; this.idSeq = 1000; this.numIds = new Map(); this.bulletIds = new Map();
   this.charId({}); this.paraId({});
  }
  font(f) { if (!f || f === 'Malgun Gothic') return 0; const i = this.fonts.indexOf(f); if (i >= 0) return i; this.fonts.push(f); return this.fonts.length - 1; }
  charId(r) {
   const sz = r.size || root.WPaper.BODY.size; const ls = r.ls && Math.abs(r.ls) >= 0.15 ? Math.max(-50, Math.min(50, Math.round(r.ls / sz * 100))) : 0; const c = { size: sz, b: !!r.b, i: !!r.i, u: !!r.u, s: !!r.s, sup: !!r.sup, sub: !!r.sub, ls, sx: r.sx ? Math.round(r.sx) : 100, color: (r.color || '000000').toUpperCase(), bg: r.bg ? r.bg.toUpperCase() : '', font: this.font(r.font) };
   const k = JSON.stringify(c);
   if (!this.charKey.has(k)) { this.charKey.set(k, this.chars.length); this.chars.push(c); }
   return this.charKey.get(k);
  }
  // each list has its own definition, so a second numbered list starts again from its own first number
  listRef(list) { const m = list.ordered ? this.numIds : this.bulletIds, k = String(list.id); if (!m.has(k)) m.set(k, { id: m.size + (list.ordered ? 2 : 1), start: list.start || 1, check: !!list.check }); return m.get(k).id; }
  paraId(ps) {
   const p = { align: ps.align || 'left', left: Math.round((ps.indent || 0) * 100), first: Math.round((ps.first || 0) * 100), before: Math.round((ps.before || 0) * 100), after: Math.round((ps.after || 0) * 100), line: ps.line ? Math.round(ps.line * root.WPaper.LINE * 100) : BODY_LINE, pb: !!ps.pageBreakBefore, hType: ps.hType || 'NONE', hLevel: ps.hLevel || 0, hRef: ps.hRef || 0, checked: ps.checked ? 1 : 0, fill: ps.shade ? this.fillId(ps.shade, false) : 2 };
   const k = JSON.stringify(p);
   if (!this.paraKey.has(k)) { this.paraKey.set(k, this.paras.length); this.paras.push(p); }
   return this.paraKey.get(k);
  }
  fillId(bg, border, sides) {
   if (!bg && !sides && border) return 3;
   if (!bg && !sides) return 1;
   const k = (border ? 'b' : 'n') + (bg || '') + (sides ? JSON.stringify(sides) : '');
   if (!this.fillKey.has(k)) { this.fills.push({ border, bg, sides }); this.fillKey.set(k, this.fills.length - 1); }
   return this.fillKey.get(k);
  }
  nid() { return ++this.idSeq; }
  change(type, v) { let a = this.authors.indexOf(v.author || WT('사용자')); if (a < 0) a = this.authors.push(v.author || WT('사용자')) - 1; this.changes.push({ type, author: a + 1, date: F().isoDate(v.date) }); return this.changes.length; }
 }

 const HEADATTR = 'align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="0" checkable="0"';
 function charXml(c, id) {
  const fr = LANGS.map(l => l.toLowerCase() + '="' + c.font + '"').join(' ');
  const all = v => LANGS.map(l => l.toLowerCase() + '="' + v + '"').join(' ');
  return '<hh:charPr id="' + id + '" height="' + Math.round(c.size * 100) + '" textColor="#' + c.color + '" shadeColor="' + (c.bg ? '#' + c.bg : 'none') + '" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="2">' +
   '<hh:fontRef ' + fr + '/><hh:ratio ' + all(c.sx || 100) + '/><hh:spacing ' + all(c.ls || 0) + '/><hh:relSz ' + all(100) + '/><hh:offset ' + all(0) + '/>' +
   (c.b ? '<hh:bold/>' : '') + (c.i ? '<hh:italic/>' : '') +
   '<hh:underline type="' + (c.u ? 'BOTTOM' : 'NONE') + '" shape="SOLID" color="#' + c.color + '"/>' +
   '<hh:strikeout shape="' + (c.s ? 'SOLID' : 'NONE') + '" color="#' + c.color + '"/>' +
   '<hh:outline type="NONE"/><hh:shadow type="NONE" color="#C0C0C0" offsetX="10" offsetY="10"/>' +
   (c.sup ? '<hh:supscript/>' : '') + (c.sub ? '<hh:subscript/>' : '') + '</hh:charPr>';
 }
 function paraXml(p, id) {
  const m = '<hh:margin><hc:intent value="' + p.first + '" unit="HWPUNIT"/><hc:left value="' + p.left + '" unit="HWPUNIT"/><hc:right value="0" unit="HWPUNIT"/><hc:prev value="' + p.before + '" unit="HWPUNIT"/><hc:next value="' + p.after + '" unit="HWPUNIT"/></hh:margin><hh:lineSpacing type="PERCENT" value="' + p.line + '" unit="HWPUNIT"/>';
  return '<hh:paraPr id="' + id + '" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="' + p.checked + '" textDir="LTR">' +
   '<hh:align horizontal="' + p.align.toUpperCase() + '" vertical="BASELINE"/><hh:heading type="' + (p.hType || 'NONE') + '" idRef="' + (p.hRef || 0) + '" level="' + (p.hLevel || 0) + '"/>' +
   '<hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="KEEP_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="' + (p.pb ? 1 : 0) + '" lineWrap="BREAK"/>' +
   '<hh:autoSpacing eAsianEng="0" eAsianNum="0"/><hp:switch><hp:case hp:required-namespace="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar">' + m + '</hp:case><hp:default>' + m + '</hp:default></hp:switch>' +
   '<hh:border borderFillIDRef="' + (p.fill || 2) + '" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/></hh:paraPr>';
 }
 function fillXml(f, id) {
  const mapT = s => !s ? (f.border ? 'SOLID' : 'NONE') : s.style === 'none' ? 'NONE' : s.style === 'double' ? 'DOUBLE_SLIM' : s.style === 'dotted' ? 'DOT' : s.style === 'dashed' ? 'DASH' : 'SOLID';
  const side = (tag, key) => {
   const s = f.sides && f.sides[key];
   const t = mapT(s);
   const w = s && s.w ? (s.w / 2.835).toFixed(2) + ' mm' : '0.12 mm';
   const col = s && s.color ? '#' + s.color : '#000000';
   return '<hh:' + tag + ' type="' + t + '" width="' + w + '" color="' + col + '"/>';
  };
  return '<hh:borderFill id="' + id + '" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>' +
   side('leftBorder', 'l') + side('rightBorder', 'r') + side('topBorder', 't') + side('bottomBorder', 'b') + '<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>' +
   (f.bg ? '<hc:fillBrush><hc:winBrush faceColor="#' + f.bg + '" hatchColor="#999999" alpha="0"/></hc:fillBrush>' : id === 2 ? '<hc:fillBrush><hc:winBrush faceColor="none" hatchColor="#999999" alpha="0"/></hc:fillBrush>' : '') + '</hh:borderFill>';
 }
 function headerXml(w) {
  const fonts = LANGS.map(l => '<hh:fontface lang="' + l + '" fontCnt="' + w.fonts.length + '">' + w.fonts.map((f, i) => '<hh:font id="' + i + '" face="' + X().esc(f) + '" type="TTF" isEmbedded="0"><hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/></hh:font>').join('') + '</hh:fontface>').join('');
  const styles = '<hh:styles itemCnt="9">' +
   '<hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>' +
   '<hh:style id="1" type="PARA" name="개요 1" engName="Outline 1" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>' +
   '<hh:style id="2" type="PARA" name="개요 2" engName="Outline 2" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>' +
   '<hh:style id="3" type="PARA" name="개요 3" engName="Outline 3" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>' +
   '<hh:style id="4" type="PARA" name="개요 4" engName="Outline 4" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>' +
   '<hh:style id="5" type="PARA" name="인용" engName="Quote" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>' +
   '<hh:style id="6" type="PARA" name="코드" engName="Code" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>' +
   '<hh:style id="7" type="PARA" name="제목" engName="Title" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>' +
   '<hh:style id="8" type="PARA" name="부제목" engName="Subtitle" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/>' +
   '</hh:styles>';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><hh:head ' + NS + ' version="1.5" secCnt="1"><hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/><hh:refList>' +
   '<hh:fontfaces itemCnt="7">' + fonts + '</hh:fontfaces>' +
   '<hh:borderFills itemCnt="' + (w.fills.length - 1) + '">' + w.fills.slice(1).map((f, i) => fillXml(f, i + 1)).join('') + '</hh:borderFills>' +
   '<hh:charProperties itemCnt="' + w.chars.length + '">' + w.chars.map(charXml).join('') + '</hh:charProperties>' +
   '<hh:tabProperties itemCnt="1"><hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/></hh:tabProperties>' +
   '<hh:numberings itemCnt="' + (w.numIds.size + 1) + '">' + [{ id: 1, start: 1, bare: true }].concat(Array.from(w.numIds.values())).map( /* number 1 belongs to headings, which show no number; lists begin at 2 */n => '<hh:numbering id="' + n.id + '" start="' + n.start + '">' + [1, 2, 3, 4, 5, 6, 7].map(l => '<hh:paraHead start="' + n.start + '" level="' + l + '" ' + (n.bare ? HEADATTR.replace('textOffset="50"', 'textOffset="0"') : HEADATTR) + '>' + (n.bare ? '' : '^' + l + '.') + '</hh:paraHead>').join('') + '</hh:numbering>').join('') + '</hh:numberings>' +
   '<hh:bullets itemCnt="' + Math.max(1, w.bulletIds.size) + '">' + (w.bulletIds.size ? Array.from(w.bulletIds.values()) : [{ id: 1 }]).map(n => '<hh:bullet id="' + n.id + '" ' + (n.check ? 'char="☐" checkedChar="☑"' : 'char="•"') + ' useImage="0"><hh:paraHead level="1" ' + (n.check ? HEADATTR.replace('checkable="0"', 'checkable="1"') : HEADATTR) + '/></hh:bullet>').join('') + '</hh:bullets>' +
   '<hh:paraProperties itemCnt="' + w.paras.length + '">' + w.paras.map(paraXml).join('') + '</hh:paraProperties>' +
   styles +
   (w.memos ? '<hh:memoProperties itemCnt="1"><hh:memoPr id="1" width="15024" lineWidth="1" lineType="SOLID" lineColor="#B6D7AE" fillColor="#F0FFE9" activeColor="#CFF1C7" memoType="NOMAL"/></hh:memoProperties>' : '') +
   (w.changes.length ? '<hh:trackChanges itemCnt="' + w.changes.length + '">' + w.changes.map((c, i) => '<hh:trackChange type="' + c.type + '" date="' + c.date + '" authorID="' + c.author + '" hide="0" id="' + (i + 1) + '"/>').join('') + '</hh:trackChanges><hh:trackChangeAuthors itemCnt="' + w.authors.length + '">' + w.authors.map((a, i) => '<hh:trackChangeAuthor name="' + X().esc(a) + '" mark="1" id="' + (i + 1) + '"/>').join('') + '</hh:trackChangeAuthors>' : '') +
   '</hh:refList><hh:compatibleDocument targetProgram="HWP201X"><hh:layoutCompatibility/></hh:compatibleDocument><hh:docOption><hh:linkinfo path="" pageInherit="0" footnoteInherit="0"/></hh:docOption><hh:trackchageConfig flags="56"/></hh:head>';
 }

 function runsXml(runs, w, base, footnotes, isHf) {
  let out = '', cur = -1, open = false, inT = false;
  const startRun = id => { if (inT) { out += '</hp:t>'; inT = false; } if (open) out += '</hp:run>'; out += '<hp:run charPrIDRef="' + id + '">'; open = true; cur = id; };
  const t = s => { if (!inT) { out += '<hp:t>'; inT = true; } out += s; };
  const out1 = s => { if (inT) { out += '</hp:t>'; inT = false; } if (cur < 0) startRun(w.charId(base)); out += s; };
  let memo = 0; // the comment open in this paragraph; a field cannot reach into the next one
  const lastOf = id => { for (let i = runs.length - 1; i >= 0; i--) if (String(runs[i].cm) === id) return runs[i]; };
  const memoOpen = r => { const at = w.ends.get(r), c = at && at.start && w.cms.get(at.start); if (!c) return; memo = w.nid(); w.memos++;
   const P = (k, v) => '<hp:stringParam name="' + k + '">' + X().esc(v) + '</hp:stringParam>', author = c.author || WT('사용자'), date = F().isoDate(c.date);
   out1('<hp:ctrl><hp:fieldBegin id="' + memo + '" type="MEMO" name="" editable="1" dirty="1" zorder="' + w.memos + '" fieldid="' + memo + '"><hp:parameters cnt="7" name=""><hp:integerParam name="Prop">0</hp:integerParam>' + P('Command', 'MEMO/65535/' + w.memos + '/0/0/' + author + '/\\;;') + P('ID', 'memo' + w.memos) + '<hp:integerParam name="Number">' + w.memos + '</hp:integerParam>' + P('Author', author) + P('MemoShapeIDRef', '65535') + P('CreateDateTime', date) + '</hp:parameters><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="TOP" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' + String(c.text || '').split('\n').map(s => paraBlockXml({ type: 'p', ps: {}, runs: s ? [{ text: s }] : [] }, w)).join('') + '</hp:subList></hp:fieldBegin></hp:ctrl>'); };
  const memoClose = r => { if (memo && lastOf(String(r.cm)) === r) { out1('<hp:ctrl><hp:fieldEnd beginIDRef="' + memo + '" fieldid="' + memo + '"/></hp:ctrl>'); memo = 0; } };
  for (const r0 of runs) {
   const r = F().bare(r0); if (r0.cm) memoOpen(r0); try {
   if (r.bm) { if (inT) { out += '</hp:t>'; inT = false; } if (cur < 0) startRun(w.charId(base)); out += '<hp:ctrl><hp:bookmark name="' + X().esc(r.bm) + '"/></hp:ctrl>'; continue; }
   if (r.image) { if (cur < 0) startRun(w.charId(base)); if (inT) { out += '</hp:t>'; inT = false; } out += picXml(r.image, w); continue; }
   if (r.eq != null) { if (inT) { out += '</hp:t>'; inT = false; } startRun(w.charId(base)); out += '<hp:equation id="' + w.nid() + '" zOrder="0" numberingType="EQUATION" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" version="Equation Version 60" baseLine="85" textColor="#000000" baseUnit="1000" lineMode="CHAR" font="HYhwpEQ"><hp:sz width="4000" height="1200" widthRelTo="ABSOLUTE" heightRelTo="ABSOLUTE" protect="0"/><hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin left="56" right="56" top="0" bottom="0"/><hp:script>' + X().esc(r.eq) + '</hp:script></hp:equation>'; continue; }
   if (r.fn && footnotes) {
    const fnObj = footnotes.find(f => String(f.id) === String(r.fn));
    if (fnObj) {
     if (inT) { out += '</hp:t>'; inT = false; }
     startRun(w.charId(base));
     const fbs = F().htmlToBlocks(fnObj.html || '').map(b => paraBlockXml(b, w, null, 40000, null)).join('');
     out += '<hp:ctrl><hp:footNote number="' + X().esc(String(r.fn)) + '" suffixChar=")" instId="' + w.nid() + '"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="TOP" linkListIDRef="0" linkListNextIDRef="0" textWidth="40000" textHeight="1000" hasTextRef="0" hasNumRef="0">' + fbs + '</hp:subList></hp:footNote></hp:ctrl>';
     continue;
    }
   }
   const id = w.charId(Object.assign({}, base, r));
   if (id !== cur) startRun(id);
   if (r.href) {
    if (inT) { out += '</hp:t>'; inT = false; }
    const fid = w.nid();
    out += '<hp:ctrl><hp:fieldBegin id="' + fid + '" type="HYPERLINK" name="" editable="0" dirty="1" zorder="-1" fieldid="' + fid + '"><hp:parameters cnt="1" name=""><hp:stringParam name="Command">' + X().esc(r.href.replace(/[\\:;?]/g, '\\$&')) + ';1;0;0;</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl>';
    t(X().esc(r.text || r.href));
    if (inT) { out += '</hp:t>'; inT = false; }
    out += '<hp:ctrl><hp:fieldEnd beginIDRef="' + fid + '" fieldid="' + fid + '"/></hp:ctrl>';
    continue;
   }
   if (r.br) t('<hp:lineBreak/>');
   else if (r.tab) t('<hp:tab width="4000" leader="0" type="1"/>');
   else if (r.pageBreak) continue;
   else if (r.text) { if (isHf && /\{(page|pages)\}/.test(r.text)) { for (const seg of String(r.text).split(/(\{(?:page|pages)\})/)) { if (seg === '{page}' || seg === '{pages}') { if (inT) { out += '</hp:t>'; inT = false; } out += '<hp:ctrl><hp:autoNum num="1" numType="' + (seg === '{page}' ? 'PAGE' : 'TOTAL_PAGE') + '"><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar="" supscript="0"/></hp:autoNum></hp:ctrl>'; } else if (seg) t(X().esc(seg)); } } else { let s = X().esc(r.text); for (const [k, word] of [['ins', 'insert'], ['del', 'delete']]) if (r[k]) { const id = w.change(word[0].toUpperCase() + word.slice(1), r[k]); s = '<hp:' + word + 'Begin Id="' + id + '" TcId="' + id + '"/>' + s + '<hp:' + word + 'End Id="' + id + '" TcId="' + id + '" paraend="0"/>'; } t(s); } }
   } finally { if (r0.cm) memoClose(r0); }
  }
  if (inT) out += '</hp:t>';
  if (open) out += '</hp:run>';
  return out;
 }
 function picXml(im, w) {
  const parsed = X().parseDataUrl(im.src || '');
  if (!parsed) return '';
  const n = w.bins.length + 1;
  const name = 'image' + n;
  w.bins.push({ id: name, path: 'BinData/' + name + '.' + parsed.ext, mime: parsed.mime, data: parsed.bytes });
  let pw = im.w, ph = im.h;
  if (!pw || !ph) { const s = root.WImgSize ? root.WImgSize(parsed.bytes) : null; pw = pw || (s && s.w) || 200; ph = ph || (s && s.h) || Math.round(pw * 0.75); }
  if (pw > 640) { ph = Math.round(ph * 640 / pw); pw = 640; }
  const W = Math.round(pw * HU), H = Math.round(ph * HU);
  const id = w.nid();
  return '<hp:pic id="' + id + '" zOrder="' + id + '" numberingType="PICTURE" textWrap="' + ({ left: 'SQUARE', right: 'SQUARE', behind: 'BEHIND_TEXT' }[im.wrap] || 'TOP_AND_BOTTOM') + '" textFlow="' + ({ left: 'RIGHT_ONLY', right: 'LEFT_ONLY' }[im.wrap] || 'BOTH_SIDES') + '" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="' + (id + 1) + '" reverse="0">' +
   '<hp:offset x="0" y="0"/><hp:orgSz width="' + W + '" height="' + H + '"/><hp:curSz width="' + W + '" height="' + H + '"/><hp:flip horizontal="0" vertical="0"/>' +
   '<hp:rotationInfo angle="0" centerX="' + (W >> 1) + '" centerY="' + (H >> 1) + '" rotateimage="1"/>' +
   '<hp:renderingInfo><hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:scaMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/></hp:renderingInfo>' +
   '<hc:img binaryItemIDRef="' + name + '" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/>' +
   '<hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="' + W + '" y="0"/><hc:pt2 x="' + W + '" y="' + H + '"/><hc:pt3 x="0" y="' + H + '"/></hp:imgRect>' +
   '<hp:imgClip left="0" right="' + W + '" top="0" bottom="' + H + '"/><hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:imgDim dimwidth="' + W + '" dimheight="' + H + '"/><hp:effects/>' +
   '<hp:sz width="' + W + '" widthRelTo="ABSOLUTE" height="' + H + '" heightRelTo="ABSOLUTE" protect="0"/>' +
   '<hp:pos treatAsChar="' + (/^(left|right|behind|top-bottom)$/.test(im.wrap || '') ? 0 : 1) + '" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="' + ({ right: 'RIGHT', 'top-bottom': 'CENTER' }[im.wrap] || 'LEFT') + '" vertOffset="0" horzOffset="0"/>' +
   '<hp:outMargin left="0" right="0" top="0" bottom="0"/></hp:pic>';
 }

 function paraBlockXml(b, w, extra, contentWidth, footnotes, isHf) {
  const ps = Object.assign({}, b.ps || {});
  const base = {};
  let styleId = 0;
  if (ps.heading) { const H = root.WPaper.HEAD[Math.min(6, ps.heading)]; base.b = true; base.size = H.size; if (H.color) base.color = H.color; ps.before = ps.before != null ? ps.before : H.before; ps.after = ps.after != null ? ps.after : H.after; styleId = Math.min(4, ps.heading); ps.hType = 'OUTLINE'; ps.hLevel = Math.min(6, ps.heading) - 1; }
  if (ps.title) { base.size = 26; styleId = 7; }
  if (ps.subtitle) { base.size = 15; base.color = '666666'; styleId = 8; }
  if (ps.code) { base.font = 'Consolas'; ps.shade = ps.shade || 'F6F8FA'; styleId = 6; }
  if (ps.quote) { base.color = base.color || '444746'; styleId = 5; }
  if (b.list) { ps.indent = (ps.indent || 0) + 18 * (b.list.level + 1); ps.hType = b.list.ordered ? 'NUMBER' : 'BULLET'; ps.hLevel = Math.min(6, b.list.level || 0); ps.hRef = w.listRef(b.list); if (b.list.check) ps.checked = b.checked; }
  const runs = (b.runs || []).slice();
  if (extra && extra.pageBreak) ps.pageBreakBefore = true;
  const id = w.nid();
  let body = runsXml(runs, w, base, footnotes, isHf);
  if (!body) body = '<hp:run charPrIDRef="' + w.charId(base) + '"/>';
  return '<hp:p id="' + id + '" paraPrIDRef="' + w.paraId(ps) + '" styleIDRef="' + styleId + '" pageBreak="' + (extra && extra.pageBreak ? 1 : 0) + '" columnBreak="0" merged="0">' + (extra && extra.secPr ? extra.secPr : '') + body + '</hp:p>';
 }
 function tableXml(t, w, width, footnotes) {
  const grid = [];
  let cols = 0;
  t.rows.forEach((row, r) => {
   grid[r] = grid[r] || [];
   let c = 0;
   for (const cell of row) {
    while (grid[r][c]) c++;
    cell._c = c; cell._r = r;
    for (let dr = 0; dr < (cell.rowspan || 1); dr++) for (let dc = 0; dc < (cell.colspan || 1); dc++) { grid[r + dr] = grid[r + dr] || []; grid[r + dr][c + dc] = true; }
    c += cell.colspan || 1;
   }
   cols = Math.max(cols, c);
  });
  cols = Math.max(1, cols);
  const nrows = grid.length;
  // Preserve actual column widths when present
  const colWidths = new Array(cols).fill(0);
  t.rows.forEach(row => row.forEach(cell => { if ((cell.colspan || 1) === 1 && cell.w && !colWidths[cell._c]) colWidths[cell._c] = Math.round(cell.w * 100); }));
  const known = colWidths.filter(Boolean);
  const rem = cols - known.length;
  const fallbackW = rem > 0 ? Math.max(2000, Math.floor((width - known.reduce((a, b) => a + b, 0)) / rem)) : Math.floor(width / cols);
  const colH = colWidths.map(v => v || fallbackW);
  const totalW = colH.reduce((a, b) => a + b, 0);
  const tid = w.nid();
  let rowsXml = '';
  t.rows.forEach(row => {
   rowsXml += '<hp:tr>';
   for (const cell of row) {
    let cw = 0; for (let k = 0; k < (cell.colspan || 1); k++) cw += colH[cell._c + k] || fallbackW;
    const inner = (cell.blocks && cell.blocks.length ? cell.blocks : [{ type: 'p', ps: {}, runs: [] }]).map(b => blockXml(b, w, null, cw - 1020, footnotes)).join('') || paraBlockXml({ type: 'p', ps: {}, runs: [] }, w);
    rowsXml += '<hp:tc name="" header="0" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="' + w.fillId(cell.bg, t.bordered !== false, cell.borders) + '">' +
     '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="' + (cell.valign === 'middle' ? 'CENTER' : cell.valign === 'bottom' ? 'BOTTOM' : 'TOP') + '" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' + inner + '</hp:subList>' +
     '<hp:cellAddr colAddr="' + cell._c + '" rowAddr="' + cell._r + '"/><hp:cellSpan colSpan="' + (cell.colspan || 1) + '" rowSpan="' + (cell.rowspan || 1) + '"/>' +
     '<hp:cellSz width="' + cw + '" height="1000"/><hp:cellMargin left="510" right="510" top="141" bottom="141"/></hp:tc>';
   }
   rowsXml += '</hp:tr>';
  });
  return '<hp:p id="' + w.nid() + '" paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="0">' +
   '<hp:tbl id="' + tid + '" zOrder="' + tid + '" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="' + nrows + '" colCnt="' + cols + '" cellSpacing="0" borderFillIDRef="' + (t.bordered !== false ? 3 : 1) + '" noAdjust="0">' +
   '<hp:sz width="' + totalW + '" widthRelTo="ABSOLUTE" height="' + nrows * 1000 + '" heightRelTo="ABSOLUTE" protect="0"/>' +
   '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>' +
   '<hp:outMargin left="283" right="283" top="283" bottom="283"/><hp:inMargin left="510" right="510" top="141" bottom="141"/>' + rowsXml + '</hp:tbl><hp:t/></hp:run></hp:p>';
 }
 function blockXml(b, w, extra, width, footnotes, isHf) {
  if (b.type === 'table') return tableXml(b, w, width, footnotes);
  if (b.type === 'hr') return paraBlockXml({ type: 'p', ps: { align: 'center' }, runs: [{ text: '────────────────────', color: '9AA0A6' }] }, w, extra, width, footnotes, isHf);
  return paraBlockXml(b, w, extra, width, footnotes, isHf);
 }
 function secPrXml(page) {
  const pw = Math.round((page.w || root.WPaper.PT.A4.w) * 100), ph = Math.round((page.h || root.WPaper.PT.A4.h) * 100);
  const m = page.margin || {};
  const mm = v => Math.round(v * 100);
  const top = mm(m.t != null ? m.t : 56.7), bottom = mm(m.b != null ? m.b : 42.5), left = mm(m.l != null ? m.l : 85), right = mm(m.r != null ? m.r : 85);
  return '<hp:run charPrIDRef="0"><hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">' +
   '<hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>' +
   '<hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>' +
   '<hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/>' +
   '<hp:pagePr landscape="' + (pw > ph ? 'NARROWLY' : 'WIDELY') + '" width="' + Math.min(pw, ph) + '" height="' + Math.max(pw, ph) + '" gutterType="LEFT_ONLY"><hp:margin header="' + Math.round(top / 2) + '" footer="' + Math.round(bottom / 2) + '" gutter="0" left="' + left + '" right="' + right + '" top="' + Math.round(top / 2) + '" bottom="' + Math.round(bottom / 2) + '"/></hp:pagePr>' +
   '<hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr>' +
   '<hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr>' +
   ['BOTH', 'EVEN', 'ODD'].map(t => '<hp:pageBorderFill type="' + t + '" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>').join('') +
   '</hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="' + Math.max(1, Math.min(4, page.cols || 1)) + '" sameSz="1" sameGap="1134"/></hp:ctrl></hp:run>';
 }
 function hfXml(kind, html, w, width) {
  const blocks = F().htmlToBlocks(html || '');
  if (!F().blocksToText(blocks).trim()) return '';
  const inner = blocks.map(b => blockXml(b, w, null, width, null, true)).join('');
  return '<hp:run charPrIDRef="0"><hp:ctrl><hp:' + kind + ' id="' + w.nid() + '" applyPageType="BOTH"><hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="' + (kind === 'header' ? 'TOP' : 'BOTTOM') + '" linkListIDRef="0" linkListNextIDRef="0" textWidth="' + width + '" textHeight="4252" hasTextRef="0" hasNumRef="0">' + inner + '</hp:subList></hp:' + kind + '></hp:ctrl></hp:run>';
 }

 async function write(model) {
  const w = new Writer();
  const page = model.page || {};
  const blocks = F().htmlToBlocks(model.html || '');
  w.ends = F().commentEnds(blocks); for (const c of model.comments || []) if (c && c.id) w.cms.set(String(c.id), c);
  const pm = page.margin || {};
  const width = Math.round(((page.w || root.WPaper.PT.A4.w) - (pm.l != null ? pm.l : 85) - (pm.r != null ? pm.r : 85)) * 100);
  let body = '';
  let pendingBreak = false; const carrier = () => '<!--ws-brk-->' + paraBlockXml({ type: 'p', ps: {}, runs: [] }, w, { pageBreak: true }); // a break with no paragraph after it to hold it
  let first = true;
  const secPr = secPrXml(page) + hfXml('header', page.header, w, width) + hfXml('footer', page.footer, w, width);
  const lead = !!blocks.length && blocks[0].type !== 'p'; if (lead || !blocks.length) blocks.unshift({ type: 'p', ps: {}, runs: [] }); // the page setup needs a paragraph to sit in
  for (const b of blocks) {
   if (b.type === 'pagebreak') { if (pendingBreak) body += carrier(); pendingBreak = true; continue; }
   const extra = {};
   if (first) { extra.secPr = secPr; first = false; }
   if (pendingBreak) { extra.pageBreak = true; pendingBreak = false; }
   if (b.type === 'table') {
    if (extra.pageBreak) body += carrier();
    body += tableXml(b, w, width, model.footnotes);
   } else body += blockXml(b, w, extra, width, model.footnotes);
  }
  if (pendingBreak) body += carrier();
  const wmComment = page.watermark && page.watermark.text ? `<!--ws-wm:${encodeURIComponent(JSON.stringify(page.watermark))}-->` : '';
  const section = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><hs:sec ' + NS + '>' + body + wmComment + (lead ? '<!--ws-lead-->' : '') + '</hs:sec>';
  const head = headerXml(w);
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const title = X().esc((model.source && model.source.name || '').replace(/\.[^.]+$/, ''));
  const manifestItems = '<opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>' +
   w.bins.map(b => '<opf:item id="' + b.id + '" href="' + b.path + '" media-type="' + b.mime + '" isEmbeded="1"/>').join('') +
   '<opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/><opf:item id="settings" href="settings.xml" media-type="application/xml"/>';
  const hpf = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><opf:package ' + NS + ' version="" unique-identifier="" id=""><opf:metadata><opf:title>' + title + '</opf:title><opf:language>ko</opf:language><opf:meta name="CreatedDate" content="text">' + now + '</opf:meta><opf:meta name="ModifiedDate" content="text">' + now + '</opf:meta></opf:metadata><opf:manifest>' + manifestItems + '</opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>';
  const prv = F().blocksToText(blocks).slice(0, 1024);
  const files = [
   { name: 'mimetype', data: 'application/hwp+zip', store: true },
   { name: 'version.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="1" buildNumber="0" os="1" xmlVersion="1.5" application="Workspace" appVersion="9.5"/>', store: true },
   { name: 'Contents/header.xml', data: head },
   ...w.bins.map(b => ({ name: b.path, data: b.data, store: true })),
   { name: 'Contents/section0.xml', data: section },
   { name: 'Preview/PrvText.txt', data: prv },
   { name: 'settings.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><ha:HWPApplicationSetting xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>' },
   { name: 'META-INF/container.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/><ocf:rootfile full-path="Preview/PrvText.txt" media-type="text/plain"/><ocf:rootfile full-path="META-INF/container.rdf" media-type="application/rdf+xml"/></ocf:rootfiles></ocf:container>' },
   { name: 'META-INF/container.rdf', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about=""><ns0:hasPart xmlns:ns0="http://www.hancom.co.kr/hwpml/2016/meta/pkg#" rdf:resource="Contents/header.xml"/></rdf:Description><rdf:Description rdf:about="Contents/header.xml"><rdf:type rdf:resource="http://www.hancom.co.kr/hwpml/2016/meta/pkg#HeaderFile"/></rdf:Description><rdf:Description rdf:about=""><ns0:hasPart xmlns:ns0="http://www.hancom.co.kr/hwpml/2016/meta/pkg#" rdf:resource="Contents/section0.xml"/></rdf:Description><rdf:Description rdf:about="Contents/section0.xml"><rdf:type rdf:resource="http://www.hancom.co.kr/hwpml/2016/meta/pkg#SectionFile"/></rdf:Description><rdf:Description rdf:about=""><rdf:type rdf:resource="http://www.hancom.co.kr/hwpml/2016/meta/pkg#Document"/></rdf:Description></rdf:RDF>' },
   { name: 'META-INF/manifest.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>' },
   { name: 'Contents/content.hpf', data: hpf }
  ];
  return Z().writeZip(files);
 }

 root.WHwpx = { read, write };
})(typeof window !== 'undefined' ? window : globalThis);
