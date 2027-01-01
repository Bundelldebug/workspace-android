// OpenDocument text / spreadsheet / presentation codecs.
(function (root) {
 'use strict';
 const X = () => root.WXml;
 const F = () => root.WFlow;
 const FM = () => root.WFormula;
 const e = s => X().esc(s);
 const NS = 'xmlns:script="urn:oasis:names:tc:opendocument:xmlns:script:1.0" xmlns:dom="http://www.w3.org/2001/xml-events" xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" xmlns:smil="urn:oasis:names:tc:opendocument:xmlns:smil-compatible:1.0" xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2" office:version="1.3" xmlns:calcext="urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0"';
 const PT = v => { const p = X().toPt(v); return p == null ? null : p; };

 async function openPkg(bytes, flat) {
  if (flat) { const d = X().parse(root.WText.decode(bytes)).documentElement; return { content: d, styles: d, zip: null, own: {} }; }
  const zip = root.WZip.readZip(bytes);
  const content = X().parse(await zip.text('content.xml')).documentElement;
  const sx = await zip.text('styles.xml');
  let own = {}; const mx = await zip.text('meta.xml'); if (mx) try { const u = X().all(X().parse(mx).documentElement, 'user-defined').find(q => X().attr(q, 'name') === 'Workspace'); if (u) own = JSON.parse(u.textContent) || {}; } catch (_) {}
  return { content, styles: sx ? X().parse(sx).documentElement : null, zip, own };
 }

 // ---------- style table ----------
 function collectStyles(pkg) {
  const map = {};
  const add = container => { for (const s of X().kids(container, 'style')) map[(X().attr(s, 'family') || '') + ':' + X().attr(s, 'name')] = s; };
  for (const d of [pkg.styles, pkg.content]) {
   if (!d) continue;
   add(X().kid(d, 'styles')); add(X().kid(d, 'automatic-styles'));
  }
  const lists = {};
  for (const d of [pkg.styles, pkg.content]) {
   if (!d) continue;
   for (const c of [X().kid(d, 'styles'), X().kid(d, 'automatic-styles')]) for (const l of X().kids(c, 'list-style')) lists[X().attr(l, 'name')] = l;
  }
  return { map, lists };
 }
 function styleChain(st, family, name) {
  const out = []; let cur = st.map[family + ':' + name], guard = 0;
  while (cur && guard++ < 10) { out.unshift(cur); cur = st.map[family + ':' + X().attr(cur, 'parent-style-name')]; }
  return out;
 }
 function textProps(el, base) {
  const r = Object.assign({}, base);
  const tp = X().kid(el, 'text-properties');
  if (!tp) return r;
  const fw = X().attr(tp, 'font-weight') || X().attr(tp, 'font-weight-asian') || X().attr(tp, 'font-weight-complex'); if (fw) r.b = fw === 'bold' || +fw >= 600;
  const fs = X().attr(tp, 'font-style') || X().attr(tp, 'font-style-asian') || X().attr(tp, 'font-style-complex'); if (fs) r.i = fs === 'italic';
  const ul = X().attr(tp, 'text-underline-style'); if (ul) r.u = ul !== 'none';
  const lt = X().attr(tp, 'text-line-through-style'); if (lt) r.s = lt !== 'none';
  const c = X().attr(tp, 'color'); if (c) { const h = X().toHex(c); if (h) r.color = h; }
  const bg = X().attr(tp, 'background-color'); if (bg && bg !== 'transparent') { const h = X().toHex(bg); if (h) r.bg = h; }
  const sz = X().attr(tp, 'font-size') || X().attr(tp, 'font-size-asian'); if (sz && !/%/.test(sz)) r.size = PT(sz);
  const fn = X().attr(tp, 'font-name') || X().attr(tp, 'font-name-asian'), fam = X().attr(tp, 'font-family') || X().attr(tp, 'font-family-asian'); if (fn) r.font = fn.replace(/\d+$/, ''); else if (fam) r.font = fam.split(',')[0].replace(/^\s*['"]?|['"]?\s*$/g, '');
  const pos = X().attr(tp, 'text-position'); if (pos) { r.sup = /^super|^[1-9]/.test(pos); r.sub = /^sub|^-/.test(pos); }
  const ls = X().attr(tp, 'letter-spacing'); if (ls) { const v = Math.round((PT(ls) || 0) * 10) / 10; if (v) r.ls = v; else delete r.ls; }
  const sx = parseFloat(X().attr(tp, 'text-scale')); if (sx) r.sx = Math.round(sx);
  return r;
 }
 function paraProps(el, ps) {
  const pp = X().kid(el, 'paragraph-properties');
  if (!pp) return ps;
  const al = X().attr(pp, 'text-align'); if (al) ps.align = al === 'center' ? 'center' : (al === 'end' || al === 'right') ? 'right' : al === 'justify' ? 'justify' : 'left';
  const ml = PT(X().attr(pp, 'margin-left')); if (ml) ps.indent = ml;
  const ti = PT(X().attr(pp, 'text-indent')); if (ti) ps.first = ti;
  const bb = X().attr(pp, 'break-before'); if (bb === 'page') ps.pageBreak = true;
  const bg = X().attr(pp, 'background-color'); if (bg && bg !== 'transparent') { const h = X().toHex(bg); if (h && h !== 'FFFFFF') ps.shade = h; }
  const lh = X().attr(pp, 'line-height'); if (lh && /%$/.test(lh)) ps.line = parseFloat(lh) / 100; if ((X().attr(pp, 'border-bottom') || X().attr(pp, 'border-top')) && !/^none/.test(X().attr(pp, 'border-bottom') || X().attr(pp, 'border-top')) && !X().attr(pp, 'border-left') && !X().attr(pp, 'border')) ps.edge = true;
  if (X().ln(el.parentNode) === 'automatic-styles') { const up = X().attr(pp, 'margin-top'), dn = X().attr(pp, 'margin-bottom'); if (up && !/%/.test(up)) ps.before = Math.round(PT(up) * 10) / 10 || 0; if (dn && !/%/.test(dn)) ps.after = Math.round(PT(dn) * 10) / 10 || 0; }
  return ps;
 }

 // ================= ODT =================
 let ctxBms = new Set(); // bookmark names of the file being read, so links to them stay links to them
 async function readText(bytes, flat) {
  const pkg = await openPkg(bytes, flat);
  ctxBms = new Set(X().all(pkg.content, 'bookmark').concat(X().all(pkg.content, 'bookmark-start')).map(b => X().attr(b, 'name')));
  const st = collectStyles(pkg), first = X().all(pkg.styles, 'default-style').find(s => X().attr(s, 'family') === 'paragraph');
  if (first) { st.line = paraProps(first, {}).line; st.font = textProps(first, {}).font; st.old = st.font === 'Malgun Gothic' && st.line === 1.15; } // old: files of ours from before lines were counted by font
  const body = X().path(pkg.content, 'body', 'text');
  const ctx = { pkg, st, media: {}, footnotes: [], comments: [], names: {}, changes: {}, mark: null, own: pkg.own || {} };
  for (const c of X().all(X().kid(body, 'tracked-changes'), 'changed-region')) {
   const kind = X().kids(c)[0], info = X().kid(kind, 'change-info'), get = k => { const q = X().kid(info, k); return q ? q.textContent : ''; }, k = { insertion: 'ins', deletion: 'del' }[X().ln(kind)];
   if (k) ctx.changes[X().attr(c, 'id')] = { [k]: { author: get('creator'), date: get('date') }, body: kind };
  }
  const blocks = [];
  await textBlocks(body, blocks, ctx, null);
  const model = { kind: 'docs', html: F().blocksToHtml(F().checklists(blocks)) }; if (ctx.comments.length) model.comments = ctx.comments;
  const page = await odtPage(pkg, Object.assign({}, ctx, { comments: null, mark: null }));
  if (page) model.page = page;
  if (ctx.footnotes.length) model.footnotes = ctx.footnotes;
  return model;
 }
 // paper, margins, columns and the lines above and below the page
 async function odtPage(pkg, ctx) {
  const box = X().kid(pkg.styles, 'master-styles'), masters = X().kids(box, 'master-page'), mp = masters.find(q => X().attr(q, 'name') === 'Standard') || masters[0]; if (!mp) return null;
  const lay = [pkg.styles, pkg.content].flatMap(d => X().kids(X().kid(d, 'automatic-styles'), 'page-layout')).find(q => X().attr(q, 'name') === X().attr(mp, 'page-layout-name')), pp = X().kid(lay, 'page-layout-properties'); if (!pp) return null;
  const n = (k, d) => { const v = PT(X().attr(pp, k)); return v == null || isNaN(v) ? d : Math.round(v * 10) / 10; }, all = n('margin', 72), page = { w: n('page-width', root.WPaper.PT.A4.w), h: n('page-height', root.WPaper.PT.A4.h), margin: { t: n('margin-top', all), r: n('margin-right', all), b: n('margin-bottom', all), l: n('margin-left', all) } };
  const read = async el => { const out = []; ctx.hf = true; await textBlocks(el, out, ctx, null); ctx.hf = false; return F().blocksToText(out).trim() || out.some(b => (b.runs || []).some(q => q.image)) ? F().blocksToHtml(out) : ''; };
  for (const [k, side] of [['header', 't'], ['footer', 'b']]) {
   const el = X().kid(mp, k); if (!el || X().attr(el, 'display') === 'false') continue;
   const hs = X().kid(X().kid(lay, k + '-style'), 'header-footer-properties'), tall = hs && (PT(X().attr(hs, 'min-height')) || PT(X().attr(hs, 'height'))); if (tall) page.margin[side] = Math.round((page.margin[side] + tall) * 10) / 10;
   const html = await read(el); if (html) page[k] = html;
   const first = X().kid(mp, k + '-first'); if (first) { page.diffFirst = true; const f = await read(first); if (f) page[k + 'First'] = f; }
  }
  const cols = +X().attr(X().kid(pp, 'columns'), 'column-count') || 1; if (cols > 1) page.cols = Math.min(cols, 6);
  if (pkg.own.watermark) page.watermark = pkg.own.watermark;
  return page;
 }
 async function textBlocks(el, out, ctx, list) {
  for (const c of X().kids(el)) {
   const n = X().ln(c);
   if (n === 'p' || n === 'h') await odtPara(c, out, ctx, list, n === 'h' ? Math.min(6, +(X().attr(c, 'outline-level') || 1)) : 0);
   else if (n === 'list') await odtList(c, out, ctx, list);
   else if (n === 'table') out.push(await odtTable(c, ctx));
   else if (n === 'section' || n === 'index-body' || n === 'table-of-content' || n === 'illustration-index' || n === 'alphabetical-index') await textBlocks(n === 'table-of-content' ? (X().kid(c, 'index-body') || c) : c, out, ctx, list);
  }
 }
 async function odtList(l, out, ctx, parent) {
  const level = parent ? parent.level + 1 : 0;
  const styleName = X().attr(l, 'style-name') || (parent && parent.style);
  const ls = styleName && ctx.st.lists[styleName];
  let ordered = false;
  if (ls) { const lv = X().kids(ls).find(x => +(X().attr(x, 'level') || 1) === level + 1) || X().kids(ls)[0]; ordered = lv && X().ln(lv) === 'list-level-style-number' && (X().attr(lv, 'num-format') || '') !== ''; }
  const id = (root.__wsListSeq = (root.__wsListSeq || 0) + 1);
  const lst = { ordered, level: Math.min(level, 8), id, style: styleName }, lead = X().kids(l, 'list-item')[0];
  const from = lead && +X().attr(lead, 'start-value') || (ls && +(X().attr(X().kids(ls).find(x => +(X().attr(x, 'level') || 1) === level + 1), 'start-value') || 0)) || 1;
  if (ordered && from > 1) lst.start = from;
  for (const item of X().kids(l)) {
   if (X().ln(item) !== 'list-item' && X().ln(item) !== 'list-header') continue;
   await textBlocks(item, out, ctx, lst);
  }
 }
 async function odtPara(p, out, ctx, list, heading) {
  const sname = X().attr(p, 'style-name');
  const chain = styleChain(ctx.st, 'paragraph', sname);
  let ps = {}, base = {}, rule = sname === 'Horizontal_20_Line';
  for (const s of chain) {
   if (/^horizontal(_20_| )line$/i.test(X().attr(s, 'display-name') || X().attr(s, 'name') || '')) rule = true;
   paraProps(s, ps); base = textProps(s, base);
   const dn = (X().attr(s, 'display-name') || X().attr(s, 'name') || '').toLowerCase();
   const m = /heading[ _]*(?:_20_)?(\d)/.exec(dn.replace(/_20_/g, ' '));
   if (!heading && m) heading = +m[1];
   if (/^title$/.test(dn)) ps.title = true;
   if (/^subtitle$/.test(dn)) ps.subtitle = true;
   if (/quotations?|^quote$/.test(dn)) ps.quote = true;
   if (/preformatted|^code$/.test(dn)) ps.code = true;
  }
  if (ps.edge && !ps.quote) rule = true; delete ps.edge;
  if (heading) { ps.heading = heading; base = {}; }
  if (ps.title || ps.subtitle) base = {};
  if (ps.code) { base = {}; for (const k of ['shade', 'line', 'before', 'after']) delete ps[k]; }
  if (base.size === 12) delete base.size;
  if (ps.quote && base.color === '444746') delete base.color;
  if (rule && !list && !p.textContent && !p.firstElementChild) { out.push({ type: 'hr' }); return; }
  const block = { type: 'p', ps, runs: [] };
  if (list) { block.list = { ordered: list.ordered, level: list.level, id: list.id, start: list.start }; delete ps.indent; delete ps.first; }
  await odtRuns(p, block, base, ctx, null);
  if (!ctx.st.old && !ps.code) { const n = ps.line || (ctx.deck ? 0 : ctx.st.line || 1); ps.line = n ? root.WPaper.lineIn(n, root.WPaper.fontOf(block, ctx.st.font), true) : 0; if (!ps.line) delete ps.line; }
  if (ps.code) for (const r of block.runs) { delete r.size; delete r.font; if (r.color === '000000') delete r.color; }
  if (ps.pageBreak && !p.textContent && !p.firstElementChild && /^ws-break-/.test(X().attr(p, 'id') || '')) { out.push({ type: 'pagebreak' }); return; }
  if (ps.pageBreak && out.length) { delete ps.pageBreak; out.push({ type: 'pagebreak' }); }
  out.push(block);
 }
 const FIELD = { 'page-number': '{page}', 'page-count': '{pages}', date: '{date}', title: '{title}' };
 async function odtRuns(el, block, style, ctx, href) {
  for (let n = el.firstChild; n; n = n.nextSibling) {
   if (n.nodeType === 3) { push(block, n.nodeValue, ctx.mark ? Object.assign({}, style, ctx.mark) : style, href); continue; }
   if (n.nodeType !== 1) continue;
   const ln = X().ln(n);
   if (ln === 'span') {
    const sn = X().attr(n, 'style-name');
    if (sn && ctx.own && ctx.own.eqs && ctx.own.eqs[sn] != null) { block.runs.push({ eq: ctx.own.eqs[sn] }); continue; }
    let s = style; for (const st of styleChain(ctx.st, 'text', sn)) s = textProps(st, s); await odtRuns(n, block, s, ctx, href);
   }
   else if (ln === 'a') await odtRuns(n, block, style, ctx, X().attr(n, 'href'));
   else if (ln === 's') push(block, ' '.repeat(+(X().attr(n, 'c') || 1)), ctx.mark ? Object.assign({}, style, ctx.mark) : style, href);
   else if (ln === 'tab') block.runs.push({ tab: true });
   else if (ln === 'line-break') block.runs.push({ br: true });
   else if (ln === 'frame') await odtFrame(n, block, ctx);
   else if (ln === 'note' && ctx.footnotes) { const inner = []; await textBlocks(X().kid(n, 'note-body'), inner, Object.assign({}, ctx, { footnotes: null }), null); const id = String(ctx.footnotes.length + 1); ctx.footnotes.push({ id, html: F().blocksToHtml(inner) }); block.runs.push({ fn: id }); }
   else if (ln === 'placeholder' && /^ws-eq:/.test(X().attr(n, 'description') || '')) block.runs.push({ eq: X().attr(n, 'description').slice(6) });
   else if (ctx.hf && FIELD[ln]) push(block, FIELD[ln], style, href);
   else if (ln === 'note') { const cit = X().kid(n, 'note-citation'); push(block, cit ? cit.textContent : '*', Object.assign({}, style, { sup: true }), href); }
   else if (ln === 'bookmark' || ln === 'bookmark-start') { const nm = X().attr(n, 'name'); if (nm && !/^_/.test(nm)) block.runs.push({ bm: nm }); }
   else if (ln === 'annotation' && ctx.comments) {
    const id = String(ctx.comments.length + 1), inner = [], get = k => { const q = X().kid(n, k); return q ? q.textContent : ''; };
    await textBlocks(n, inner, { pkg: ctx.pkg, st: ctx.st, media: {}, own: {} }, null);
    ctx.comments.push({ id, author: get('creator'), date: get('date'), text: F().blocksToText(inner).trim() });
    if (X().attr(n, 'name')) { ctx.names[X().attr(n, 'name')] = id; ctx.mark = Object.assign({}, ctx.mark, { cm: id }); }
   }
   else if (ln === 'annotation-end' && ctx.comments) { if (ctx.mark && ctx.mark.cm === ctx.names[X().attr(n, 'name')]) { ctx.mark = Object.assign({}, ctx.mark); delete ctx.mark.cm; } }
   else if (ln === 'change-start') { const c = (ctx.changes || {})[X().attr(n, 'change-id')]; if (c && c.ins) ctx.mark = Object.assign({}, ctx.mark, { ins: c.ins }); }
   else if (ln === 'change-end') { if (ctx.mark) { ctx.mark = Object.assign({}, ctx.mark); delete ctx.mark.ins; } }
   else if (ln === 'change') { const c = (ctx.changes || {})[X().attr(n, 'change-id')]; if (c && c.del) for (const q of X().kids(c.body)) if (/^(p|h)$/.test(X().ln(q))) { const keep = ctx.mark; ctx.mark = Object.assign({}, keep, { del: c.del }); await odtRuns(q, block, style, ctx, href); ctx.mark = keep; } }
   else if ( ln === 'bookmark-end' || ln === 'soft-page-break' || ln === 'annotation' || ln === 'annotation-end' || ln === 'sequence-decls') continue;
   else await odtRuns(n, block, style, ctx, href);
  }
 }
 function push(block, t, style, href) {
  if (!t) return;
  const r = { text: t };
  for (const k of ['b', 'i', 'u', 's', 'color', 'bg', 'size', 'font', 'sup', 'sub', 'ls', 'sx', 'cm', 'ins', 'del']) if (style[k]) r[k] = style[k];
  if (href) r.href = /^#/.test(href) && ctxBms.has(href.slice(1)) ? '#bm-' + href.slice(1) : href;
  block.runs.push(r);
 }
 async function odtFrame(f, block, ctx) {
  const img = X().kid(f, 'image');
  const w = PT(X().attr(f, 'width')), h = PT(X().attr(f, 'height'));
  if (img) {
   const href = X().attr(img, 'href');
   let src = null;
   if (href && ctx.pkg.zip && !/^https?:/.test(href)) { const b = await ctx.pkg.zip.bytes(href.replace(/^\.\//, '')); if (b && !/\.(wmf|emf|svm)$/i.test(href)) src = X().dataUrl(b, href); }
   const bin = X().kid(img, 'binary-data');
   if (!src && bin) src = 'data:image/png;base64,' + bin.textContent.replace(/\s+/g, '');
   const im = { src, w: w ? w / 0.75 : 0, h: h ? h / 0.75 : 0 }, anchor = X().attr(f, 'anchor-type');
   if (anchor && anchor !== 'as-char') { let flow = '', pos = '', back = ''; for (const q of styleChain(ctx.st, 'graphic', X().attr(f, 'style-name'))) { const g = X().kid(q, 'graphic-properties'); if (!g) continue; flow = X().attr(g, 'wrap') || flow; pos = X().attr(g, 'horizontal-pos') || pos; back = X().attr(g, 'run-through') || back; } im.wrap = flow === 'none' ? 'top-bottom' : flow === 'run-through' ? (back === 'background' ? 'behind' : '') : flow === 'right' || flow && pos === 'left' ? 'left' : flow === 'left' || flow && pos === 'right' ? 'right' : ''; if (!im.wrap) delete im.wrap; }
   block.runs.push({ image: im });
   return;
  }
  const tb = X().kid(f, 'text-box');
  if (tb) { const inner = []; await textBlocks(tb, inner, ctx, null); const t = F().blocksToText(inner).trim(); if (t) { block.runs.push({ br: true }); push(block, t, {}, null); } }
 }
 async function odtTable(t, ctx) {
  const rows = [], colW = [];
  const rowEls = [];
  const widths = el => { for (const c of X().kids(el)) { const n = X().ln(c); if (n === 'table-column') { const q = ctx.st.map['table-column:' + X().attr(c, 'style-name')], w = PT(X().attr(X().kid(q, 'table-column-properties'), 'column-width')) || 0; for (let k = Math.min(+X().attr(c, 'number-columns-repeated') || 1, 200); k > 0; k--) colW.push(w); } else if (/^table-(header-columns|columns|column-group)$/.test(n)) widths(c); } }; widths(t);
  const collect = el => { for (const c of X().kids(el)) { const n = X().ln(c); if (n === 'table-row') rowEls.push(c); else if (n === 'table-header-rows' || n === 'table-rows' || n === 'table-row-group') collect(c); } };
  collect(t);
  for (const tr of rowEls) {
   const row = [];
   const rep = Math.min(+(X().attr(tr, 'number-rows-repeated') || 1), 200);
   for (const tc of X().kids(tr)) {
    const n = X().ln(tc);
    if (n === 'covered-table-cell') continue;
    if (n !== 'table-cell') continue;
    const blocks = [];
    await textBlocks(tc, blocks, ctx, null);
    let bg = null;
    const cs = ctx.st.map['table-cell:' + X().attr(tc, 'style-name')];
    if (cs) { const tp = X().kid(cs, 'table-cell-properties'); const b = tp && X().attr(tp, 'background-color'); if (b && b !== 'transparent') bg = X().toHex(b); const gp = X().kid(cs, 'graphic-properties'); if (!b && gp && X().attr(gp, 'fill') === 'solid') bg = X().toHex(X().attr(gp, 'fill-color')); }
    const cell = { colspan: +(X().attr(tc, 'number-columns-spanned') || 1), rowspan: +(X().attr(tc, 'number-rows-spanned') || 1), bg: bg && bg !== 'FFFFFF' ? bg : null, blocks: blocks.length ? blocks : [{ type: 'p', ps: {}, runs: [] }] };
    const crep = Math.min(+(X().attr(tc, 'number-columns-repeated') || 1), 64);
    for (let k = 0; k < crep; k++) row.push(k ? JSON.parse(JSON.stringify(cell)) : cell);
   }
   for (let k = 0; k < rep; k++) rows.push(k ? JSON.parse(JSON.stringify(row)) : row);
  }
  if (colW.some(Boolean)) { const busy = []; rows.forEach((row, ri) => { let c = 0; for (const q of row) { while (busy[ri] && busy[ri][c]) c++; if (q.colspan === 1 && colW[c]) q.w = Math.round(colW[c] * 10) / 10; for (let i = 1; i < q.rowspan; i++) for (let j = 0; j < q.colspan; j++) (busy[ri + i] = busy[ri + i] || [])[c + j] = 1; c += q.colspan; } }); }
  return { type: 'table', rows, bordered: true, colW };
 }

 // ---- ODT write ----
 const NUMBERS = (name, level, from) => `<text:list-style style:name="${name}">${Array.from({ length: 10 }, (_, i) => `<text:list-level-style-number text:level="${i + 1}"${i === level && from > 1 ? ` text:start-value="${from}"` : ''} style:num-suffix="." style:num-format="${['1', 'a', 'i'][i % 3]}"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${(0.635 * (i + 1)).toFixed(3)}cm" fo:text-indent="-0.635cm" fo:margin-left="${(0.635 * (i + 1)).toFixed(3)}cm"/></style:list-level-properties></text:list-level-style-number>`).join('')}</text:list-style>`;
 const LISTS = `<text:list-style style:name="LBullet">${Array.from({ length: 10 }, (_, i) => `<text:list-level-style-bullet text:level="${i + 1}" text:bullet-char="${['•', '◦', '▪'][i % 3]}"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${(0.635 * (i + 1)).toFixed(3)}cm" fo:text-indent="-0.635cm" fo:margin-left="${(0.635 * (i + 1)).toFixed(3)}cm"/></style:list-level-properties></text:list-level-style-bullet>`).join('')}</text:list-style>${NUMBERS('LNum')}<text:list-style style:name="LCheck">${Array.from({ length: 10 }, (_, i) => `<text:list-level-style-bullet text:level="${i + 1}" text:bullet-char=""><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="nothing" fo:text-indent="0cm" fo:margin-left="${(0.635 * (i + 1)).toFixed(3)}cm"/></style:list-level-properties></text:list-level-style-bullet>`).join('')}</text:list-style>`;
 function fontDeclsXml(fonts) {
  return '<office:font-face-decls>' + Array.from(fonts).map(f => `<style:font-face style:name="${e(f)}" svg:font-family="'${e(f)}'"/>`).join('') + '</office:font-face-decls>';
 }
 // o: auto (styles), media (pictures), pre (style name prefix), plain (text on a slide), notes (footnotes), hf (header or footer: {page} … become fields), fonts (Set), eqs (map)
 function bodyWriter(o) {
  const st = { text: new Map(), para: new Map(), media: o.media, auto: o.auto, fonts: o.fonts || new Set([root.WPaper.BODY.font, 'Consolas']), eqs: o.eqs || {} }, pre = o.pre || '';
  const textStyle = r => {
   if (o.base) r = Object.assign({}, o.base, r.href ? { color: null } : null, r); // a slide says its colour and size aloud: other programs start from their own
   const props = [];
   if (r.b) props.push('fo:font-weight="bold" style:font-weight-asian="bold"');
   if (r.i) props.push('fo:font-style="italic" style:font-style-asian="italic"');
   if (r.u) props.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
   if (r.s) props.push('style:text-line-through-style="solid"');
   if (r.color) props.push(`fo:color="#${r.color}"`);
   if (r.bg) props.push(`fo:background-color="#${r.bg}"`);
   if (r.size) props.push(`fo:font-size="${r.size}pt" style:font-size-asian="${r.size}pt"`);
   if (r.font) { st.fonts.add(r.font); props.push(`style:font-name="${e(r.font)}" style:font-name-asian="${e(r.font)}"`); }
   if (r.sup) props.push('style:text-position="super 58%"');
   if (r.sub) props.push('style:text-position="sub 58%"');
   if (r.ls && Math.abs(r.ls) >= 0.15) props.push(`fo:letter-spacing="${r.ls}pt"`);
   if (r.sx && r.sx !== 100) props.push(`style:text-scale="${r.sx}%"`);
   if (!props.length) return null;
   const key = props.join(' ');
   if (!st.text.has(key)) { const name = pre + 'T' + (st.text.size + 1); st.text.set(key, name); st.auto.push(`<style:style style:name="${name}" style:family="text"><style:text-properties ${key}/></style:style>`); }
   return st.text.get(key);
  };
  const paraStyle = (ps, parent) => {
   const props = [];
   const al = ps.align || o.defaultAlign;
   if (al && al !== 'left') props.push(`fo:text-align="${al}"`);
   if (ps.indent) props.push(`fo:margin-left="${ps.indent.toFixed(1)}pt"`);
   if (ps.first) props.push(`fo:text-indent="${ps.first.toFixed(1)}pt"`);
   if (ps.line) props.push(`fo:line-height="${Math.round(ps.line * 1000) / 10}%"`);
   const listed = ps.listStyle ? ` style:list-style-name="${ps.listStyle}"` : ''; // some programs look for the list here and not on the list itself
   if (ps.shade) props.push(`fo:background-color="#${ps.shade}"`);
   if (ps.pageBreak) props.push('fo:break-before="page"');
   if (ps.before != null) props.push(`fo:margin-top="${ps.before.toFixed(1)}pt"`);
   if (ps.after != null) props.push(`fo:margin-bottom="${ps.after.toFixed(1)}pt"`);
   if (!props.length && !listed) return parent;
   const key = parent + '|' + listed + props.join(' ');
   if (!st.para.has(key)) { const name = pre + 'P' + (st.para.size + 1); st.para.set(key, name); st.auto.push(`<style:style style:name="${name}" style:family="paragraph"${parent ? ` style:parent-style-name="${parent}"` : ''}${listed}><style:paragraph-properties ${props.join(' ')}/></style:style>`); }
   return st.para.get(key);
  };
  let noteN = 0;
  const info = v => `<office:change-info><dc:creator>${e(v.author || WT('사용자'))}</dc:creator><dc:date>${F().isoDate(v.date).replace(/Z$/, '')}</dc:date></office:change-info>`, notesOf = new Map((o.comments || []).map(c => [String(c.id), c]));
  const runsXml = runs => runs.map(r => {
   if (!o.changes) return runXml(r);
   let xml = runXml(F().bare(r));
   for (const [k, tag] of [['ins', 'insertion'], ['del', 'deletion']]) if (r[k]) { const id = 'ct' + (o.changes.length + 1); o.changes.push(`<text:changed-region xml:id="${id}" text:id="${id}"><text:${tag}>${info(r[k])}${k === 'del' ? `<text:p>${xml}</text:p>` : ''}</text:${tag}></text:changed-region>`); xml = k === 'del' ? `<text:change text:change-id="${id}"/>` : `<text:change-start text:change-id="${id}"/>${xml}<text:change-end text:change-id="${id}"/>`; }
   const at = r.cm && st.ends && st.ends.get(r), c = at && notesOf.get(String(r.cm));
   if (c) xml = (at.start ? `<office:annotation office:name="ws-cm-${e(at.start)}"><dc:creator>${e(c.author || WT('사용자'))}</dc:creator><dc:date>${F().isoDate(c.date).replace(/Z$/, '')}</dc:date>${String(c.text || '').split('\n').map(t => `<text:p>${e(t)}</text:p>`).join('')}</office:annotation>` : '') + xml + (at.end ? `<office:annotation-end office:name="ws-cm-${e(at.end)}"/>` : '');
   return xml;
  }).join('');
  let spaced = true, lastRun = null;
  const runXml = r => {
   if (r.bm) return o.plain ? '' : `<text:bookmark text:name="${e(r.bm)}"/>`;
   if (r.br) return '<text:line-break/>';
   if (r.tab) return '<text:tab/>';
   if (r.fn) { const f = (o.notes || []).find(q => String(q.id) === String(r.fn)), k = ++noteN; return `<text:note text:id="ftn${k}" text:note-class="footnote"><text:note-citation>${k}</text:note-citation><text:note-body>${(f ? F().htmlToBlocks(f.html || e(f.text || '')) : []).filter(b => b.type === 'p').map(b => `<text:p>${runsXml((b.runs || []).filter(q => !q.fn))}</text:p>`).join('') || '<text:p/>'}</text:note-body></text:note>`; }
   if (r.eq != null) {
    const eqName = pre + 'WsEq' + (Object.keys(st.eqs).length + 1);
    st.eqs[eqName] = String(r.eq);
    st.auto.push(`<style:style style:name="${eqName}" style:family="text"><style:text-properties fo:font-style="italic" style:font-style-asian="italic"/></style:style>`);
    return `<text:span text:style-name="${eqName}">${e(F().formatHwpEq ? F().formatHwpEq(r.eq) : r.eq)}</text:span>`;
   }
   if (r.image) {
    const p = !o.plain && X().parseDataUrl(r.image.src); if (!p) return '';
    const name = `Pictures/img${st.media.length + 1}.${p.ext}`; st.media.push({ name, bytes: p.bytes, mime: p.mime });
    const dims = root.WImgSize(p.bytes) || { w: 200, h: 150 };
    let w = r.image.w || dims.w, h = r.image.h || (r.image.w ? r.image.w * dims.h / dims.w : dims.h);
    if (w > 640) { h = h * 640 / w; w = 640; }
    const wrap = { left: 'style:wrap="right" style:horizontal-pos="left"', right: 'style:wrap="left" style:horizontal-pos="right"', 'top-bottom': 'style:wrap="none" style:horizontal-pos="center"', behind: 'style:wrap="run-through" style:run-through="background" style:horizontal-pos="left"' }[r.image.wrap], fly = pre + 'Fr' + st.media.length;
    st.auto.push(!wrap ? `<style:style style:name="${fly}" style:family="graphic" style:parent-style-name="Graphics"><style:graphic-properties style:vertical-pos="top" style:vertical-rel="baseline"/></style:style>` : `<style:style style:name="${fly}" style:family="graphic" style:parent-style-name="Graphics"><style:graphic-properties ${wrap} style:horizontal-rel="paragraph" style:vertical-pos="top" style:vertical-rel="paragraph" style:number-wrapped-paragraphs="no-limit" fo:margin-left="6pt" fo:margin-right="6pt"/></style:style>`);
    return `<draw:frame draw:name="img${st.media.length}" draw:style-name="${fly}" text:anchor-type="${wrap ? 'paragraph' : 'as-char'}" svg:width="${(w * 0.75).toFixed(1)}pt" svg:height="${(h * 0.75).toFixed(1)}pt" draw:z-index="0"><draw:image xlink:href="${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`;
   }
   let t = e(r.text || ''); if (!o.plain) t = t.replace(/^ | $/g, '<text:s/>'); else { if (spaced) t = t.replace(/^ /, '<text:s/>'); if (r === lastRun) t = t.replace(/ $/, '<text:s/>'); spaced = / $/.test(t); } // Hancom Show drops the spaces said as marks, so on slides only those a reader would fold are
   t = t.replace(/ {2,}/g, m => ' <text:s text:c="' + (m.length - 1) + '"/>').replace(/\t/g, '<text:tab/>');
   if (o.hf) t = t.replace(/\{(page|pages|date|title)\}/g, (m, k) => ({ page: '<text:page-number text:select-page="current">1</text:page-number>', pages: '<text:page-count>1</text:page-count>', date: '<text:date/>', title: '<text:title/>' })[k]);
   const s = textStyle(r);
   if (s) t = `<text:span text:style-name="${s}">${t}</text:span>`;
   if (r.href) t = `<text:a xlink:type="simple" xlink:href="${e(r.href.replace(/^#bm-/, '#'))}">${t}</text:a>`;
   return t;
  };
  const out = [];
  const listOpen = []; // stack of {ordered}
  const closeLists = d => { while (listOpen.length > d) { out.push('</text:list-item></text:list>'); listOpen.pop(); } };
  // a page break belongs to the paragraph after it; before a table, a list or the end it needs a paragraph of its own, marked so that opening it again adds no blank line
  let brk = 0, brks = 0;
  const flushBreak = () => { while (brk) { brk--; out.push(`<text:p xml:id="ws-break-${++brks}" text:style-name="${paraStyle({ pageBreak: true }, 'Standard')}"/>`); } };
  // a numbered list that does not begin at 1 has a style that says so, besides the number on its first item
  const starts = new Set(), listName = l => { if (l.check) return 'LCheck'; if (!l.ordered) return 'LBullet'; if (!(l.start > 1) || o.plain) return 'LNum'; const n = pre + 'LNum' + l.start + 'x' + (l.level || 0); if (!starts.has(n)) { starts.add(n); st.auto.push(NUMBERS(n, l.level || 0, l.start)); } return n; };
  const at = n => n ? ` text:style-name="${n}"` : '';
  const emit = b => {
   spaced = true; lastRun = (b.runs || [])[(b.runs || []).length - 1];
   if (o.plain && b.type !== 'p') { closeLists(0); if (b.type === 'table') b.rows.forEach(q => out.push(`<text:p>${e(q.map(c => F().blocksToText(c.blocks || [])).join('    '))}</text:p>`)); return; }
   if (b.type !== 'p') closeLists(0); // a table or a line never sits inside the list before it
   if (b.type === 'pagebreak') { flushBreak(); brk = 1; return; }
   const own = b.type === 'p' && !b.list && brk && out.length; if (own) brk = 0; else if (brk) { closeLists(0); flushBreak(); }
   if (b.type === 'hr') { out.push('<text:p text:style-name="Horizontal_20_Line"/>'); return; }
   if (b.type === 'table') { out.push(tableXml(b)); return; }
   const ps = b.ps || {};
   const parent = o.plain ? '' : ps.title ? 'Title' : ps.subtitle ? 'Subtitle' : ps.heading ? 'Heading_20_' + ps.heading : ps.quote ? 'Quotations' : ps.code ? 'Preformatted_20_Text' : b.list ? 'List_20_Paragraph' : 'Standard';
   const font = root.WPaper.fontOf(b), line = ps.line || !o.plain && !ps.code && font !== root.WPaper.BODY.font ? root.WPaper.lineOut(ps.line, font, true) : 0;
   const sname = paraStyle(Object.assign({}, ps, { line, pageBreak: !!(ps.pageBreak || own), listStyle: b.list && !o.plain ? listName(b.list) : '' }), parent);
   if (o.plain && ps.heading) (b.runs || []).forEach(q => { if (q.text) q.b = true; });
   const inner = (b.list && b.list.check ? (b.checked ? '☑ ' : '☐ ') : '') + runsXml(b.runs || []);
   if (b.list) {
    const lvl = b.list.level || 0;
    if (listOpen.length > lvl + 1) closeLists(lvl + 1);
    if (listOpen.length === lvl + 1 && (listOpen[lvl].ordered !== b.list.ordered || listOpen[lvl].id !== b.list.id)) closeLists(lvl);
    if (listOpen.length === lvl + 1) out.push('</text:list-item><text:list-item>');
    while (listOpen.length < lvl + 1) {
     const from = b.list.ordered && b.list.start > 1 && listOpen.length === lvl ? ` text:start-value="${b.list.start}"` : '';
     out.push(`<text:list text:style-name="${listName(b.list)}"><text:list-item${from}>`);
     listOpen.push({ ordered: b.list.ordered, id: b.list.id });
    }
    out.push(`<text:p${at(sname)}>${inner}</text:p>`);
    return;
   }
   closeLists(0);
   if (ps.heading && !o.plain) out.push(`<text:h text:style-name="${sname}" text:outline-level="${ps.heading}">${inner}</text:h>`);
   else out.push(`<text:p${at(sname)}>${inner}</text:p>`);
  };
  let tcount = 0;
  const tableXml = t => {
   const ncol = Math.max(1, ...t.rows.map(r => r.reduce((s, c) => s + (c.colspan || 1), 0)));
   const name = pre + 'Table' + (++tcount), ws = Array(ncol).fill(0);
   const save = out.length;
   const occ = [];
   const rows = t.rows.map((row, ri) => {
    occ[ri] = occ[ri] || [];
    let col = 0; const cells = [];
    const pushCovered = () => { while (occ[ri][col]) { cells.push('<table:covered-table-cell/>'); col++; } };
    for (const c of row) {
     pushCovered();
     const blocksSaved = out.length;
     (c.blocks || []).forEach(b => emit(b)); flushBreak();
     closeLists(0);
     const content = out.splice(blocksSaved).join('') || '<text:p/>';
     const bgStyle = c.bg ? (() => { const n = name + 'C' + ri + '_' + col; st.auto.push(`<style:style style:name="${n}" style:family="table-cell"><style:table-cell-properties fo:background-color="#${c.bg}" fo:border="${t.bordered === false ? 'none' : '0.75pt solid #000000'}" fo:padding="0.1cm"/></style:style>`); return n; })() : name + 'Cell';
     cells.push(`<table:table-cell table:style-name="${bgStyle}" office:value-type="string"${c.colspan > 1 ? ` table:number-columns-spanned="${c.colspan}"` : ''}${c.rowspan > 1 ? ` table:number-rows-spanned="${c.rowspan}"` : ''}>${content}</table:table-cell>`);
     if ((c.colspan || 1) === 1 && c.w > 0 && !ws[col]) ws[col] = c.w;
     for (let k = 1; k < (c.colspan || 1); k++) cells.push('<table:covered-table-cell/>');
     for (let r2 = 1; r2 < (c.rowspan || 1); r2++) { occ[ri + r2] = occ[ri + r2] || []; for (let k = 0; k < (c.colspan || 1); k++) occ[ri + r2][col + k] = 1; }
     col += c.colspan || 1;
    }
    pushCovered();
    while (col < ncol) { cells.push('<table:table-cell/>'); col++; }
    return '<table:table-row>' + cells.join('') + '</table:table-row>';
   });
   out.length = save;
   st.auto.push(`<style:style style:name="${name}" style:family="table"><style:table-properties ${ws.every(Boolean) ? `style:width="${ws.reduce((a, b) => a + b, 0).toFixed(1)}pt" table:align="left"` : 'style:width="16cm" table:align="margins"'}/></style:style><style:style style:name="${name}Cell" style:family="table-cell"><style:table-cell-properties fo:padding="0.1cm" fo:border="${t.bordered === false ? 'none' : '0.75pt solid #000000'}"/></style:style>`);
   { const known = ws.filter(Boolean), left = (o.width || 453) - known.reduce((a, b) => a + b, 0), each = known.length < ncol ? Math.max(24, left / (ncol - known.length)) : 0; ws.forEach((w, i) => { if (!w) ws[i] = each; }); }
   ws.forEach((w, i) => st.auto.push(`<style:style style:name="${name}w${i}" style:family="table-column"><style:table-column-properties style:column-width="${w.toFixed(1)}pt"/></style:style>`));
   return `<table:table table:name="${name}" table:style-name="${name}">${ws.every(Boolean) ? ws.map((w, i) => `<table:table-column table:style-name="${name}w${i}"/>`).join('') : `${ws.map((w, i) => `<table:table-column table:style-name="${name}w${i}"/>`).join('')}`}${rows.join('')}</table:table>`;
  };
  return html => { const all = F().htmlToBlocks(html || ''); st.ends = F().commentEnds(all); for (const b of all) emit(b); flushBreak(); closeLists(0); return out.splice(0).join(''); };
 }
 async function writeText(model) {
  const fonts = new Set([root.WPaper.BODY.font, 'Consolas']), eqs = {};
  const changes = [], pg = Object.assign(root.WPaper.page(), model.page || {});
  const st = { auto: [], media: [] }, body = bodyWriter({ auto: st.auto, media: st.media, notes: model.footnotes, comments: model.comments, changes, fonts, eqs, width: pg.w - pg.margin.l - pg.margin.r })(model.html);
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}>${fontDeclsXml(fonts)}<office:automatic-styles>${st.auto.join('')}${LISTS}</office:automatic-styles><office:body><office:text>${changes.length ? `<text:tracked-changes text:track-changes="false">${changes.join('')}</text:tracked-changes>` : ''}${body}</office:text></office:body></office:document-content>`;
  const heading = n => { const H = root.WPaper.HEAD[n]; return `<style:style style:name="Heading_20_${n}" style:display-name="Heading ${n}" style:family="paragraph" style:parent-style-name="Standard" style:next-style-name="Standard" style:default-outline-level="${n}"><style:paragraph-properties fo:margin-top="${H.before}pt" fo:margin-bottom="${H.after}pt" fo:keep-with-next="always"/><style:text-properties fo:font-size="${H.size}pt" fo:font-weight="bold"${H.color ? ` fo:color="#${H.color}"` : ''} style:font-size-asian="${H.size}pt" style:font-weight-asian="bold"/></style:style>`; };
  const page = Object.assign(root.WPaper.page(), model.page || {}), hfAuto = [], hfW = bodyWriter({ auto: hfAuto, media: st.media, pre: 'H', hf: true, fonts, eqs }), top = page.header || page.headerFirst, low = page.footer || page.footerFirst;
  const zone = (k, on) => !on ? '' : `<style:${k}>${hfW(page[k]) || '<text:p/>'}</style:${k}>` + (page.diffFirst ? `<style:${k}-first>${hfW(page[k + 'First']) || '<text:p/>'}</style:${k}-first>` : ''), master = zone('header', top) + zone('footer', low), half = v => (v / 2).toFixed(1);
  const hfStyle = (k, on, v, near) => on ? `<style:${k}-style><style:header-footer-properties fo:min-height="${half(v)}pt" fo:margin-${near}="0pt"/></style:${k}-style>` : '';
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS}>${fontDeclsXml(fonts)}<office:styles><style:default-style style:family="paragraph"><style:paragraph-properties fo:margin-top="0cm" fo:margin-bottom="0cm" fo:text-align="start" fo:line-height="${Math.round(root.WPaper.lineOut(0, '', true) * 100)}%"/><style:text-properties style:font-name="${root.WPaper.BODY.font}" style:font-name-asian="${root.WPaper.BODY.font}" fo:font-size="11pt" style:font-size-asian="11pt" fo:language="ko" fo:country="KR"/></style:default-style><style:style style:name="Standard" style:family="paragraph" style:class="text"/><style:style style:name="Title" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="26pt" style:font-size-asian="26pt"/></style:style><style:style style:name="Subtitle" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="15pt" fo:color="#666666" style:font-size-asian="15pt"/></style:style>${[1, 2, 3, 4, 5, 6].map(heading).join('')}<style:style style:name="Quotations" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-left="1cm"/><style:text-properties fo:color="#444746"/></style:style><style:style style:name="Preformatted_20_Text" style:display-name="Preformatted Text" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0cm" fo:background-color="#F1F3F4"/><style:text-properties style:font-name="Consolas" fo:font-family="Consolas" fo:font-size="10pt"/></style:style><style:style style:name="List_20_Paragraph" style:display-name="List Paragraph" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0cm"/></style:style><style:style style:name="Graphics" style:family="graphic"><style:graphic-properties text:anchor-type="paragraph" svg:x="0cm" svg:y="0cm" style:vertical-pos="top" style:vertical-rel="paragraph" style:horizontal-pos="center" style:horizontal-rel="paragraph"/></style:style><style:style style:name="Horizontal_20_Line" style:display-name="Horizontal Line" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:border-bottom="0.5pt solid ${root.WPaper.INK.line}" fo:padding="0cm"/></style:style></office:styles><office:automatic-styles>${hfAuto.join('')}<style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="${page.w.toFixed(1)}pt" fo:page-height="${page.h.toFixed(1)}pt" fo:margin-top="${top ? half(page.margin.t) : page.margin.t}pt" fo:margin-bottom="${low ? half(page.margin.b) : page.margin.b}pt" fo:margin-left="${page.margin.l}pt" fo:margin-right="${page.margin.r}pt" style:print-orientation="${page.w > page.h ? 'landscape' : 'portrait'}">${page.cols > 1 ? `<style:columns fo:column-count="${page.cols}" fo:column-gap="24pt"/>` : ''}</style:page-layout-properties>${hfStyle('header', top, page.margin.t, 'bottom')}${hfStyle('footer', low, page.margin.b, 'top')}</style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1">${master}</style:master-page></office:master-styles></office:document-styles>`;
  const ownMeta = Object.assign({}, page.watermark ? { watermark: page.watermark } : null, Object.keys(eqs).length ? { eqs } : null);
  return pack('application/vnd.oasis.opendocument.text', content, styles, st.media, Object.keys(ownMeta).length ? ownMeta : null);
 }

 // what ODF has no place for (watermark, charts kept as data …) goes in one named document property, so other programs ignore it and opening here brings it back
 function meta(own) { return `<?xml version="1.0" encoding="UTF-8"?><office:document-meta ${NS}><office:meta><meta:generator>Workspace</meta:generator><meta:creation-date>${new Date().toISOString().replace(/\.\d+Z$/, '')}</meta:creation-date>${own && Object.keys(own).length ? `<meta:user-defined meta:name="Workspace">${e(JSON.stringify(own))}</meta:user-defined>` : ''}</office:meta></office:document-meta>`; }
 // Hancom Office reads lengths in centimetres only; letters and lines keep their points
 const inCm = xml => xml.replace(/translate\((-?[\d.]+)pt (-?[\d.]+)pt\)/g, (m, x, y) => `translate (${(x * 2.54 / 72).toFixed(4)}cm ${(y * 2.54 / 72).toFixed(4)}cm)`).replace(/ ((?:fo|svg|style|text|draw|table):(?!font-size|border|letter-spacing)[a-z-]+)="(-?[\d.]+)pt"/g, (m, k, v) => ` ${k}="${(v * 2.54 / 72).toFixed(4)}cm"`);
 function pack(mime, content, styles, media, own, settings) {
  settings = settings || `<?xml version="1.0" encoding="UTF-8"?><office:document-settings ${NS}><office:settings/></office:document-settings>`; // Hancom Show refuses a package without this part
  const manifest = `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${mime}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="settings.xml" manifest:media-type="text/xml"/>${media.map(m => `<manifest:file-entry manifest:full-path="${m.name}" manifest:media-type="${m.mime}"/>`).join('')}</manifest:manifest>`;
  return root.WZip.writeZip([
   { name: 'mimetype', data: mime, store: true },
   { name: 'content.xml', data: inCm(content) },
   { name: 'styles.xml', data: inCm(styles) },
   { name: 'meta.xml', data: meta(own) },
   { name: 'META-INF/manifest.xml', data: manifest }
  ].concat([{ name: 'settings.xml', data: settings }], media.filter(m => m.bytes || m.text).map(m => m.text ? { name: m.name, data: m.text } : { name: m.name, data: m.bytes, store: true })));
 }

 // ================= ODS =================
 function odfFormulaToExcel(f) {
  if (!f) return f;
  let s = root.WXlCompat.fromXlsx(root.WXlCompat.fromOdf(f.replace(/^(of|oooc|msoxl):/, ''))); // Hancom leaves Excel's prefixes in
  if (s[0] !== '=') s = '=' + s;
  s = s.replace(/\[\$?'?([^\].']*)'?\.(\$?[A-Z]+\$?\d+)(?::\$?'?([^\].']*)'?\.(\$?[A-Z]+\$?\d+))?\]/g, (m, sh, a, sh2, b) => {
   const prefix = sh ? (/[^\wㄱ-힝]/.test(sh) ? `'${sh.replace(/'/g, "''")}'!` : sh + '!') : '';
   return prefix + a + (b ? ':' + b : '');
  });
  s = s.replace(/\[\.(\$?[A-Z]+\$?\d+)(?::\.(\$?[A-Z]+\$?\d+))?\]/g, (m, a, b) => a + (b ? ':' + b : ''));
  s = s.replace(/\[(?:\$?'?([^\].']*)'?)?\.(\$?[A-Z]{1,3}|\$?\d+):(?:\$?'?[^\].']*'?)?\.(\$?[A-Z]{1,3}|\$?\d+)\]/g, (m, sh, a, b) => (sh ? (/[^\wㄱ-힝]/.test(sh) ? `'${sh}'!` : sh + '!') : '') + a + ':' + b); // whole columns and rows
  // separators: ; → , outside strings
  let out = '', q = false;
  for (const ch of s) { if (ch === '"') q = !q; out += (!q && ch === ';') ? ',' : ch; }
  return out;
 }
 function excelFormulaToOdf(f) {
  let out = '', q = false;
  const body = root.WXlCompat.toOdf(f.slice(1));
  let i = 0;
  while (i < body.length) {
   const ch = body[i];
   if (ch === '"') { q = !q; out += ch; i++; continue; }
   if (q) { out += ch; i++; continue; }
   const m = /^((?:'(?:[^']|'')+'|[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*)!)?(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?(?![\w(])/.exec(body.slice(i));
   if (m && !/[\w$.]/.test(body[i - 1] || '')) {
    const sh = m[1] ? m[1].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : '';
    const pre = sh ? `$'${sh.replace(/'/g, "''")}'.` : '.';
    out += '[' + pre + m[2].toUpperCase() + (m[3] ? ':' + (sh ? pre : '.') + m[3].toUpperCase() : '') + ']';
    i += m[0].length; continue;
   }
   const w = /^((?:'(?:[^']|'')+'|[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*)!)?(\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}|\$?\d+:\$?\d+)(?![\w(!.])/.exec(body.slice(i));
   if (w && !/[\w$.ㄱ-힝]/.test(body[i - 1] || '')) { const sh = w[1] ? w[1].slice(0, -1).replace(/^'|'$/g, '') : '', [p, q2] = w[2].toUpperCase().split(':'); out += '[' + (sh ? `$'${sh}'` : '') + '.' + p + ':.' + q2 + ']'; i += w[0].length; continue; }
   out += ch === ',' ? ';' : ch; i++;
  }
  return 'of:=' + out;
 }
 // input rules: a list, or a whole/decimal number between two values
 function readRules(ss) {
  const out = {};
  for (const v of X().all(ss, 'content-validation')) {
   const cond = X().attr(v, 'condition') || '', name = X().attr(v, 'name'), num = re => { const m = re.exec(cond); return m ? m.slice(1).map(s => s.trim()) : null; };
   if (/cell-content-is-in-list\(/.test(cond)) {
    const from = /in-list\((\[[^\]]+\])\)/.exec(cond); if (from) { out[name] = { type: 'list', list: [], src: odfFormulaToExcel('of:=' + from[1]).slice(1) }; continue; }
    const list = Array.from(cond.matchAll(/"((?:[^"]|"")*)"/g)).map(m => m[1].replace(/""/g, '"'));
    if (list.length) out[name] = /^true,false$/i.test(list.join()) ? { type: 'check' } : { type: 'list', list };
   } else if (/is-(whole|decimal)-number/.test(cond)) {
    const b = num(/is-between\(([^,)]+),([^)]+)\)/), lo = num(/cell-content\(\)\s*>=\s*([-\d.eE+]+)/), hi = num(/cell-content\(\)\s*<=\s*([-\d.eE+]+)/);
    out[name] = { type: /is-whole/.test(cond) ? 'whole' : 'decimal', min: b ? b[0] : lo ? lo[0] : '', max: b ? b[1] : hi ? hi[0] : '' };
   }
  }
  return out;
 }
 // cells come in row by row, so pieces that ended up under each other become one range again
 function joinAreas(list) {
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j]; if (a.rule === b.rule && a.c0 === b.c0 && a.c1 === b.c1 && a.r1 + 1 === b.r0) { a.r1 = b.r1; list.splice(j, 1); j = i; } }
  return list;
 }
 function ruleXml(d, name, sheet) {
  const q = s => '"' + String(s).replace(/"/g, '""') + '"', lo = d.min !== '' && d.min != null, hi = d.max !== '' && d.max != null;
  const cond = d.type === 'check' || d.type === 'list' ? 'cell-content-is-in-list(' + (d.src && d.type === 'list' ? [excelFormulaToOdf("=" + (/!/.test(d.src) ? '' : root.WXlCompat.quote(sheet) + '!') + String(d.src).replace(/^=/, '')).slice(4)] : d.type === 'check' ? ['TRUE', 'FALSE'].map(q) : (d.list || []).map(q)).join(';') + ')'
   : 'cell-content-is-' + (d.type === 'decimal' ? 'decimal' : 'whole') + '-number()' + (lo && hi ? ' and cell-content-is-between(' + d.min + ',' + d.max + ')' : lo ? ' and cell-content()>=' + d.min : hi ? ' and cell-content()<=' + d.max : '');
  return `<table:content-validation table:name="${name}" table:condition="${e('of:' + cond)}" table:allow-empty-cell="true"/>`;
 }
 async function readSheet(bytes) {
  const pkg = await openPkg(bytes);
  const st = collectStyles(pkg);
  const ss = X().path(pkg.content, 'body', 'spreadsheet');
  const views = await readViews(pkg.zip), sheets = [], rules = readRules(ss), C = root.WOdfCalc; st.data = C.dataStyles(pkg.styles, pkg.content);
  for (const t of X().kids(ss, 'table')) {
   const cells = {}, cols = {}, merges = [], areas = [], arrs = [];
   let r = 0, colIdx = 0;
   const deepOf = el => { let n = 0; for (let p = el.parentNode; p && p !== t; p = p.parentNode) if (/^table-(row|column)-group$/.test(X().ln(p))) n++; return Math.min(n, 7); }, outl = { row: {}, col: {} }, marks = { row: new Set(), col: new Set() }, shutEnd = (el, i, ax) => { for (let p = el.parentNode, q = el; p && p !== t; q = p, p = p.parentNode) { if (/-group$/.test(X().ln(p)) && X().attr(p, 'display') === 'false') marks[ax].add(i); const k = X().kids(p); if (k[k.length - 1] !== q) break; } };
   for (const col of X().all(t, 'table-column')) {
    const dc = deepOf(col); if (dc) { const e = Math.min(300, colIdx + (+X().attr(col, 'number-columns-repeated') || 1)); for (let k = colIdx; k < e; k++) outl.col[FM().colName(k)] = dc; shutEnd(col, e, 'col'); }
    const rep = Math.min(+(X().attr(col, 'number-columns-repeated') || 1), 1024);
    const cs = st.map['table-column:' + X().attr(col, 'style-name')];
    const w = cs && PT(X().attr(X().kid(cs, 'table-column-properties'), 'column-width')), gone = X().attr(col, 'visibility') === 'collapse';
    if (gone) { for (let k = 0; k < rep && colIdx < 300; k++, colIdx++) cols[FM().colName(colIdx)] = 0; continue; }
    for (let k = 0; k < rep && colIdx < 300; k++, colIdx++) if (w && Math.abs(w / 0.75 - root.WPaper.CELL.w) > .5) cols[FM().colName(colIdx)] = Math.round(w / 0.75);
   }
   const rowEls = [];
   const collect = el => { for (const c of X().kids(el)) { const n = X().ln(c); if (n === 'table-row') rowEls.push(c); else if (/^table-(header-rows|rows|row-group)$/.test(n)) collect(c); } };
   collect(t);
   const rowsH = {}, flt = C.readFilter(ss, X().attr(t, 'name'));
   for (const tr of rowEls) {
    const rrep = +(X().attr(tr, 'number-rows-repeated') || 1), dr = deepOf(tr); if (dr) { const e = r + Math.min(rrep, 1000); for (let k = r; k < e; k++) outl.row[k + 1] = dr; shutEnd(tr, e, 'row'); }
    const hasContent = X().kids(tr).some(c => X().kids(c).length || X().attr(c, 'value-type'));
    const times = hasContent ? Math.min(rrep, 1000) : 1;
    const rst = st.map['table-row:' + X().attr(tr, 'style-name')], rp = rst && X().kid(rst, 'table-row-properties'), vis = X().attr(tr, 'visibility'), hide = vis === 'collapse' || vis === 'filter' && !(flt && flt.live), ht = hide ? 0 : rp && X().attr(rp, 'use-optimal-row-height') !== 'true' ? Math.round((PT(X().attr(rp, 'row-height')) || 0) / .75) : null;
    if (hide || ht && Math.abs(ht - root.WPaper.CELL.h) > 3) for (let k = 0; k < Math.min(rrep, 1000); k++) rowsH[r + k + 1] = ht;
    for (let k = 0; k < times; k++) {
     let c = 0;
     for (const tc of X().kids(tr)) {
      const n = X().ln(tc);
      const crep = +(X().attr(tc, 'number-columns-repeated') || 1);
      if (n !== 'table-cell' && n !== 'covered-table-cell') continue;
      const rule = X().attr(tc, 'content-validation-name');
      if (rule && rules[rule] && !k) {
       const c1 = c + Math.min(crep, 300) - 1, r1 = r + Math.min(rrep, 1000) - 1, up = areas.find(q => q.rule === rule && q.c0 === c && q.c1 === c1 && q.r1 === r - 1), left = areas.find(q => q.rule === rule && q.r0 === r && q.r1 === r1 && q.c1 === c - 1);
       if (left) left.c1 = c1; else if (up) up.r1 = r1; else areas.push({ rule, r0: r, r1, c0: c, c1 });
      }
      const vt = X().attr(tc, 'value-type');
      const formula = X().attr(tc, 'formula');
      let v = null;
      if (vt === 'float' || vt === 'percentage' || vt === 'currency') v = Number(X().attr(tc, 'value'));
      else if (vt === 'boolean') v = X().attr(tc, 'boolean-value') === 'true';
      else if (vt === 'date') v = FM().parseDate(String(X().attr(tc, 'date-value')).replace('T', ' ').slice(0, 19));
      else if (vt === 'time') { const m = /PT(\d+)H(\d+)M([\d.]+)S/.exec(X().attr(tc, 'time-value') || ''); v = m ? (+m[1] * 3600 + +m[2] * 60 + +m[3]) / 86400 : null; }
      else if (vt === 'string' || (!vt && n === 'table-cell')) { const ps = X().kids(tc, 'p'); if (ps.length) v = ps.map(p => odsText(p)).join('\n'); else if (X().attr(tc, 'string-value')) v = X().attr(tc, 'string-value'); }
      const realRep = (v == null && !formula) ? 1 : Math.min(crep, 300);
      if (n === 'table-cell') {
       for (let q = 0; q < realRep; q++) {
        const a = FM().addr(r, c + q);
        const cell = {};
        if (formula) { cell.v = odfFormulaToExcel(formula); if (v != null) cell.c = v; const mw = +X().attr(tc, 'number-matrix-columns-spanned') || 1, mh = +X().attr(tc, 'number-matrix-rows-spanned') || 1; if (mw * mh > 1) arrs.push([a, a + ':' + FM().addr(r + mh - 1, c + q + mw - 1)]); }
        else if (v != null && v !== '') cell.v = vt === 'string' && /^(=.|')/.test(v) ? "'" + v : v; // words that only look like a formula stay words
        const style = cellStyle(st, X().attr(tc, 'style-name')), note = X().kid(tc, 'annotation');
        if (vt === 'percentage' && !(style.s && style.s.fmt)) (style.s = style.s || {}).fmt = '0%';
        if (vt === 'date' && !(style.s && style.s.fmt)) (style.s = style.s || {}).fmt = 'yyyy-mm-dd';
        if (note && !q) { const t = X().kids(note, 'p').map(p => odsText(p)).join('\n'); if (t) cell.note = t; }
        if (style.s) cell.s = style.s;
        if (cell.v != null || cell.s || cell.note) cells[a] = cell;
        const cs = +(X().attr(tc, 'number-columns-spanned') || 1), rs = +(X().attr(tc, 'number-rows-spanned') || 1);
        if (cs > 1 || rs > 1) merges.push(a + ':' + FM().addr(r + rs - 1, c + q + cs - 1));
       }
      } else { const style = cellStyle(st, X().attr(tc, 'style-name')), under = {}; if (formula) { under.v = odfFormulaToExcel(formula); if (v != null) under.c = v; } else if (v != null && v !== '') under.v = v; if (style.s) under.s = style.s; if (under.v != null || under.s) for (let q = 0; q < Math.min(crep, 300); q++) cells[FM().addr(r, c + q)] = Object.assign({}, under); } // a value under a joined cell
      c += crep;
     }
     r++;
    }
    if (!hasContent && rrep > 1) r += rrep - 1;
   }
   root.WXlCompat.clear(cells, arrs);
   const made = { name: X().attr(t, 'name') || WT('시트{0}', sheets.length + 1), cells, cols, merges }, view = views[made.name] || {}, kept = (pkg.own.sheets || {})[made.name] || {};
   if (view.r || view.c) made.freeze = { r: view.r || 0, c: view.c || 0 }; if (view.noGrid) made.noGrid = true;
   if (X().attr(t, 'protected') === 'true') made.protected = true;
   if (kept.print) made.print = kept.print;
   else { // how the sheet is printed: its style names a master page, which names a page layout
    const ts0 = st.map['table:' + X().attr(t, 'style-name')], mp = ts0 && X().all(pkg.styles, 'master-page').find(q => X().attr(q, 'name') === X().attr(ts0, 'master-page-name')), pl = mp && X().all(pkg.styles, 'page-layout').find(q => X().attr(q, 'name') === X().attr(mp, 'page-layout-name')), pp = pl && X().kid(pl, 'page-layout-properties');
    if (pp) { const fitW = +X().attr(pp, 'scale-to-X') || 0, fitH = +X().attr(pp, 'scale-to-Y') || 0, land = X().attr(pp, 'print-orientation') === 'landscape'; if (land || fitW || fitH) made.print = { orient: land ? 'landscape' : 'portrait', fitW, fitH, area: '', gridlines: false }; }
   }
   const charts = []; for (const fr of X().all(t, 'frame')) { const ob = X().kid(fr, 'object'), href = ob && String(X().attr(ob, 'href') || '').replace(/^\.\//, '').replace(/\/$/, ''); if (!href || !pkg.zip) continue; try { const tx = await pkg.zip.text(href + '/content.xml'), c = tx && root.WChartXml.readOdf(X().parse(tx).documentElement, made.name); if (c) charts.push(Object.assign(c, { fr })); } catch (_) {} }
   if (!charts.length && Array.isArray(kept.charts)) made.charts = kept.charts; // files of 9.5 B1C8 kept them only here
   for (const a in kept.spark || {}) (cells[a] = cells[a] || {}).spark = kept.spark[a];
   if (flt) made.filter = { range: flt.range, keep: flt.keep }; sheets.push(made);
   if (Object.keys(rowsH).length) made.rows = rowsH; if (Object.keys(outl.row).length || Object.keys(outl.col).length) { made.outline = { row: outl.row, col: outl.col }; if (kept.above) made.outline.above = true; if (kept.left) made.outline.left = true; for (const ax of ['row', 'col']) root.WOutline.settle(made, ax, marks[ax], (kept.keep || {})[ax]); } if (charts.length) made.charts = charts.map(c => { const fr = c.fr; delete c.fr; return Object.assign(c, root.WChartXml.placeOdf(fr, made)); });
   const ts = st.map['table:' + X().attr(t, 'style-name')], tp = ts && X().kid(ts, 'table-properties'); if (tp && X().attr(tp, 'display') === 'false') made.hidden = true;
   const tab = tp && X().toHex(X().attr(tp, 'tab-color') || ''); if (tab) made.tabColor = tab;
   const cf = C.readCf(t, odfFormulaToExcel, n => { const s = cellStyle(st, n).s || {}, o = {}; for (const k of ['bg', 'color', 'b']) if (s[k]) o[k] = s[k]; return o; }); if (cf.length) made.cf = cf;
   if (areas.length) sheets[sheets.length - 1].dv = joinAreas(areas).map(q => Object.assign({ range: FM().addr(q.r0, q.c0) + (q.r0 === q.r1 && q.c0 === q.c1 ? '' : ':' + FM().addr(q.r1, q.c1)) }, rules[q.rule]));
  }
  if (!sheets.length) sheets.push({ name: WT('시트1'), cells: {} });
  const names = {}, box = X().kid(ss, 'named-expressions');
  for (const x of X().kids(box)) { const n = X().attr(x, 'name'), at = X().attr(x, 'cell-range-address'), ex = X().attr(x, 'expression'); if (n && (at || ex)) names[n] = odfFormulaToExcel(at ? 'of:=[' + at + ']' : ex).slice(1); }
  const model = { kind: 'sheets', sheets, active: Math.max(0, sheets.findIndex(s => !s.hidden)) }; if (Object.keys(names).length) model.names = names;
  const tmp = new (FM().Book)(sheets, names); sheets.forEach((s, i) => (s.dv || []).forEach(d => { if (d.src) d.list = root.WXlCompat.choices(tmp, i, d); }));
  return model;
 }
 function odsText(p) {
  let s = '';
  for (let n = p.firstChild; n; n = n.nextSibling) {
   if (n.nodeType === 3) s += n.nodeValue;
   else if (n.nodeType === 1) { const l = X().ln(n); if (l === 's') s += ' '.repeat(+(X().attr(n, 'c') || 1)); else if (l === 'tab') s += '\t'; else if (l === 'line-break') s += '\n'; else s += odsText(n); }
  }
  return s;
 }
 function cellStyle(st, name) {
  const s = st.map['table-cell:' + name];
  if (!s) return {};
  const t = textProps(s, {});
  const o = {};
  if (t.b) o.b = 1; if (t.i) o.i = 1; if (t.u) o.u = 1; if (t.s) o.s = 1; if (t.size && t.size !== root.WPaper.CELL.size) o.size = t.size; if (t.font && !/^(Malgun Gothic|맑은 고딕|Liberation Sans|Arial)$/.test(t.font)) o.font = t.font; if (t.color && t.color !== '000000') o.color = t.color;
  const cp = X().kid(s, 'table-cell-properties');
  const bg = cp && X().attr(cp, 'background-color'); if (bg && bg !== 'transparent') { const h = X().toHex(bg); if (h && h !== 'FFFFFF') o.bg = h; }
  if (cp && X().attr(cp, 'wrap-option') === 'wrap') o.wrap = 1;
  const va = cp && X().attr(cp, 'vertical-align'); if (/^(top|middle)$/.test(va || '')) o.valign = va;
  const line = v => { const m = /([\d.]+)(pt|cm|mm|in|px)?\s+([\w-]+)\s+(#[0-9a-f]{6})/i.exec(v || ''); return m && m[3] !== 'none' ? { style: /^double/.test(m[3]) ? 'double' : m[3] === 'dashed' || m[3] === 'dotted' ? m[3] : PT(m[1] + (m[2] || 'pt')) > 2 ? 'thick' : PT(m[1] + (m[2] || 'pt')) > 1 ? 'medium' : 'thin', color: m[4].slice(1).toUpperCase() } : null; };
  if (cp) { const all = line(X().attr(cp, 'border')), sides = {}; for (const k of ['top', 'right', 'bottom', 'left']) { const b = line(X().attr(cp, 'border-' + k)) || all; if (b) sides[k[0]] = b; } const l = Object.values(sides); if (l.length === 4 && l.every(b => b.style === 'thin' && b.color === '000000')) o.border = 1; else if (l.length) o.borders = sides; }
  const fmt = X().attr(s, 'data-style-name') && st.data ? root.WOdfCalc.readFmt(st.data, X().attr(s, 'data-style-name')) : ''; if (fmt) o.fmt = fmt;
  const pp = X().kid(s, 'paragraph-properties');
  const al = pp && X().attr(pp, 'text-align'); if (al) o.align = al === 'center' ? 'center' : al === 'end' ? 'right' : al === 'start' ? 'left' : al;
  return Object.keys(o).length ? { s: o } : {};
 }
 async function writeSheet(model) {
  const book = new (FM().Book)(model.sheets, model.names), C = root.WOdfCalc, cfStyles = [], fmtNames = new Map(), rowStyles = new Set();
  const auto = [], styleKey = new Map(), ruleList = [], layouts = [], masters = [];
  const css = s => `${s.bg ? `<style:table-cell-properties fo:background-color="#${s.bg}"/>` : ''}${s.color || s.b ? `<style:text-properties${s.color ? ` fo:color="#${s.color}"` : ''}${s.b ? ' fo:font-weight="bold" style:font-weight-asian="bold"' : ''}/>` : ''}`, fonts = new Set([root.WPaper.CELL.font]);
  const fmtOf = f => { if (!f) return ''; if (!fmtNames.has(f)) { const n = 'N' + (fmtNames.size + 1), x = C.styleXml(f, n); if (x) auto.push(x); fmtNames.set(f, x ? n : ''); } return fmtNames.get(f); };
  const LINE = { thin: '0.75pt solid', medium: '1.75pt solid', thick: '2.5pt solid', double: '2.5pt double', dashed: '0.75pt dashed', dotted: '0.75pt dotted', hair: '0.05pt solid' };
  const styleOf = s => {
   if (!s) return null;
   const tp = [], cp = [], pp = [];
   if (s.b) tp.push('fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"'); if (s.i) tp.push('fo:font-style="italic" style:font-style-asian="italic" style:font-style-complex="italic"'); if (s.u) tp.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
   if (s.color) tp.push(`fo:color="#${s.color}"`); if (s.size) tp.push(`fo:font-size="${s.size}pt" style:font-size-asian="${s.size}pt" style:font-size-complex="${s.size}pt"`);
   if (s.bg) cp.push(`fo:background-color="#${s.bg}"`);
   if (s.wrap) cp.push('fo:wrap-option="wrap"');
   if (s.s) tp.push('style:text-line-through-style="solid"'); if (s.font) { fonts.add(s.font); tp.push(`style:font-name="${e(s.font)}" style:font-name-asian="${e(s.font)}"`); }
   if (s.valign) cp.push(`style:vertical-align="${s.valign === 'middle' ? 'middle' : s.valign === 'top' ? 'top' : 'bottom'}"`);
   if (s.border) cp.push(`fo:border="${LINE.thin} #000000"`);
   else if (s.borders) for (const k of ['top', 'right', 'bottom', 'left']) { const b = s.borders[k[0]]; if (b && b.style !== 'none') cp.push(`fo:border-${k}="${LINE[b.style] || LINE.thin} #${b.color || '000000'}"` + (b.style === 'double' ? ` style:border-line-width-${k}="0.018cm 0.026cm 0.018cm"` : '')); }
   if (s.align) pp.push(`fo:text-align="${s.align === 'right' ? 'end' : s.align === 'left' ? 'start' : 'center'}"`);
   const nf = fmtOf(s.fmt), key = tp.join(' ') + '|' + cp.join(' ') + '|' + pp.join(' ') + (nf ? '|' + nf : '');
   if (key === '||') return null;
   if (!styleKey.has(key)) { const n = 'ce' + (styleKey.size + 1); styleKey.set(key, n); auto.push(`<style:style style:name="${n}" style:family="table-cell" style:parent-style-name="Default"${nf ? ` style:data-style-name="${nf}"` : ''}>${cp.length ? `<style:table-cell-properties ${cp.join(' ')}/>` : ''}${pp.length ? `<style:paragraph-properties ${pp.join(' ')}/>` : ''}${tp.length ? `<style:text-properties ${tp.join(' ')}/>` : ''}</style:style>`); }
   return styleKey.get(key);
  };
  const colStyles = new Map(), objects = []; let objNo = 0;
  const chartsOf = (sh, si) => (sh.charts || []).length ? '<table:shapes>' + sh.charts.map(ch => { const n = ++objNo, x = root.WChartXml.odfChart(ch, book, si, NS); objects.push({ name: 'Object ' + n + '/', mime: 'application/vnd.oasis.opendocument.chart' }, { name: 'Object ' + n + '/content.xml', mime: 'text/xml', text: x }); return root.WChartXml.odfFrame(ch, book, si, n); }).join('') + '</table:shapes>' : '';
  const tables = model.sheets.map((sh, si) => {
   let maxR = -1, maxC = -1;
   const arrs = root.WXlCompat.arrays(book, si), under = new Map(); arrs.forEach(q => q.cells.forEach(([a, v]) => { const p = FM().parseAddr(a); under.set(a, v); maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c); }));
   for (const a in sh.cells) { const p = FM().parseAddr(a); if (p) { maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c); } }
   const merged = {}, covered = new Set();
   for (const m of sh.merges || []) { const [a, b] = m.split(':'); const p = FM().parseAddr(a), q = FM().parseAddr(b || a); if (!p || !q) continue; merged[FM().addr(p.r, p.c)] = [q.c - p.c + 1, q.r - p.r + 1]; for (let r = p.r; r <= q.r; r++) for (let c = p.c; c <= q.c; c++) if (r !== p.r || c !== p.c) covered.add(FM().addr(r, c)); maxR = Math.max(maxR, q.r); maxC = Math.max(maxC, q.c); }
   const areas = (sh.dv || []).map(d => { const [a, b] = String(d.range).split(':'), p = FM().parseAddr(a), q = FM().parseAddr(b || a); if (!p || !q || !/^(check|list|whole|decimal)$/.test(d.type)) return null; const name = 'val' + (ruleList.length + 1); ruleList.push(ruleXml(d, name, sh.name)); maxR = Math.max(maxR, Math.min(q.r, 5000)); maxC = Math.max(maxC, q.c); return { p, q, name }; }).filter(Boolean);
   const cols = [];
   for (const k in sh.rows || {}) maxR = Math.max(maxR, Math.min(+k - 1, 5000));
   const OL = root.WOutline, wrap = (ax, list) => { for (const g of OL.groups(sh, ax).reverse()) { const b = Math.min(g.b, list.length - 1); if (g.a > b) continue; const n = ax === 'row' ? 'row' : 'column'; list[g.a] = `<table:table-${n}-group${g.shut ? ' table:display="false"' : ''}>` + list[g.a]; list[b] += `</table:table-${n}-group>`; } }; for (const k in OL.levels(sh, 'row')) maxR = Math.max(maxR, Math.min(+k - 1, 5000));
   const lastCol = Math.max(0, maxC, ...Object.keys(OL.levels(sh, 'col')).map(k => FM().colIndex(k)), ...Object.keys(sh.cols || {}).map(k => FM().colIndex(k)));
   for (let c = 0; c <= lastCol; c++) {
    const set = sh.cols && sh.cols[FM().colName(c)], w = set == null ? sh.defW || root.WPaper.CELL.w : set; // no width would mean "whatever the program likes"
    if (w === 0) cols.push('<table:table-column table:visibility="collapse"/>');
    else { const key = 'co' + w; if (!colStyles.has(key)) { colStyles.set(key, true); auto.push(`<style:style style:name="${key}" style:family="table-column"><style:table-column-properties style:column-width="${(w * 0.75).toFixed(1)}pt"/></style:style>`); } cols.push(`<table:table-column table:style-name="${key}"/>`); }
   }
   const rows = [];
   for (let r = 0; r <= maxR; r++) {
    const cells = [];
    for (let c = 0; c <= maxC; c++) {
     const a = FM().addr(r, c);
     let cell = sh.cells[a]; if (under.has(a) && (!cell || cell.v == null || cell.v === '')) { const v = under.get(a); cell = { s: cell && cell.s, note: cell && cell.note, v: typeof v === 'string' && /^(=.|')/.test(v) ? "'" + v : v }; }
     const rule = areas.find(k => r >= k.p.r && r <= k.q.r && c >= k.p.c && c <= k.q.c);
     const span = (merged[a] ? ` table:number-columns-spanned="${merged[a][0]}" table:number-rows-spanned="${merged[a][1]}"` : '') + (rule ? ` table:content-validation-name="${rule.name}"` : '');
     const sn = cell && styleOf(cell.s);
     const sa = sn ? ` table:style-name="${sn}"` : '';
     if (!cell) { cells.push(`<table:table-cell${span}/>`); continue; }
     let v = cell.v;
     if (typeof v === 'string' && v[0] === '=' && v.length > 1) {
      const val = book.value(si, a);
      const ar = arrs.get(a), f = ` table:formula="${e(excelFormulaToOdf(v))}"` + (ar ? ` table:number-matrix-columns-spanned="${ar.w}" table:number-matrix-rows-spanned="${ar.h}"` : '');
      if (typeof val === 'number') cells.push(`<table:table-cell${sa}${span}${f} office:value-type="float" office:value="${val}"><text:p>${e(FM().formatValue(val, cell.s && cell.s.fmt))}</text:p></table:table-cell>`);
      else if (typeof val === 'boolean') cells.push(`<table:table-cell${sa}${span}${f} office:value-type="boolean" office:boolean-value="${val}"><text:p>${val ? 'TRUE' : 'FALSE'}</text:p></table:table-cell>`);
      else cells.push(`<table:table-cell${sa}${span}${f} office:value-type="string" office:string-value="${e(val == null ? '' : val)}"><text:p>${e(val == null ? '' : val)}</text:p></table:table-cell>`);
      continue;
     }
     if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) && !/^0\d/.test(v)) v = Number(v);
     if (typeof v === 'number') cells.push(`<table:table-cell${sa}${span} office:value-type="float" office:value="${v}"><text:p>${e(FM().formatValue(v, cell.s && cell.s.fmt))}</text:p></table:table-cell>`);
     else if (typeof v === 'boolean') cells.push(`<table:table-cell${sa}${span} office:value-type="boolean" office:boolean-value="${v}"><text:p>${v ? 'TRUE' : 'FALSE'}</text:p></table:table-cell>`);
     else if (v == null || v === '') cells.push(`<table:table-cell${sa}${span}/>`);
     else cells.push(`<table:table-cell${sa}${span} office:value-type="string"><text:p>${String(v).replace(/^'/, '').split('\n').map(e).join('</text:p><text:p>')}</text:p></table:table-cell>`);
    }
    for (let c = 0; c <= maxC; c++) if (covered.has(FM().addr(r, c))) cells[c] = cells[c].replace(/^<table:table-cell/, '<table:covered-table-cell').replace(/<\/table:table-cell>$/, '</table:covered-table-cell>'); // cells under a joined one keep their value
    for (let c = 0; c <= maxC; c++) { const x = sh.cells[FM().addr(r, c)]; if (!x || !x.note || !/^<table:table-cell/.test(cells[c])) continue; const nx = `<office:annotation><text:p>${String(x.note).split('\n').map(e).join('</text:p><text:p>')}</text:p></office:annotation>`; cells[c] = /<text:p/.test(cells[c]) ? cells[c].replace(/^<table:table-cell(?:[^">]|"[^"]*")*>/, m => m + nx) : cells[c].slice(0, -2) + '>' + nx + '</table:table-cell>'; }
    const ht = sh.rows && sh.rows[r + 1] != null ? sh.rows[r + 1] : sh.defH || root.WPaper.CELL.h, fit = !(sh.rows && sh.rows[r + 1] != null), rowKey = fit ? ht + 'a' : ht; if (ht && !rowStyles.has(rowKey)) { rowStyles.add(rowKey); auto.push(`<style:style style:name="ro${rowKey}" style:family="table-row"><style:table-row-properties style:row-height="${(ht * .75).toFixed(2)}pt" style:use-optimal-row-height="${fit}"/></style:style>`); }
    rows.push(`<table:table-row${ht ? ` table:style-name="ro${rowKey}"` : ht === 0 ? ' table:visibility="collapse"' : ''}${ht !== 0 && sh.filter && (sh.filter.hidden || []).includes(r) ? ' table:visibility="filter"' : ''}>` + cells.join('') + '</table:table-row>');
   }
   if (!rows.length) rows.push('<table:table-row><table:table-cell/></table:table-row>'); wrap('row', rows); wrap('col', cols);
   const ta = 'ta' + (si + 1), pr = sh.print || {}, A4 = root.WPaper.PT.A4, wide = pr.orient === 'landscape'; masters.push(`<style:master-page style:name="mp${si + 1}" style:page-layout-name="pm${si + 1}"/>`);
   layouts.push(`<style:page-layout style:name="pm${si + 1}"><style:page-layout-properties fo:page-width="${wide ? A4.h : A4.w}pt" fo:page-height="${wide ? A4.w : A4.h}pt" style:print-orientation="${wide ? 'landscape' : 'portrait'}" fo:margin-top="54pt" fo:margin-bottom="54pt" fo:margin-left="50.4pt" fo:margin-right="50.4pt"${pr.fitW || pr.fitH ? ` style:scale-to-X="${pr.fitW || 0}" style:scale-to-Y="${pr.fitH || 0}"` : ''}${pr.gridlines ? ' style:print="objects charts drawings grid"' : ''}/></style:page-layout>`);
   auto.push(`<style:style style:name="${ta}" style:family="table" style:master-page-name="mp${si + 1}"><style:table-properties${sh.hidden ? ' table:display="false"' : ''}${sh.tabColor ? ` table:tab-color="#${sh.tabColor}"` : ''}/></style:style>`);
   return `<table:table table:name="${e(sh.name || WT('시트{0}', si + 1))}" table:style-name="${ta}"${sh.protected ? ' table:protected="true"' : ''}>${chartsOf(sh, si)}${cols.join('')}${rows.join('')}${C.cfXml(sh.cf, sh.name || WT('시트{0}', si + 1), excelFormulaToOdf, css, cfStyles)}</table:table>`;
  });
  const names = Object.entries(model.names || {}).map(([n, v]) => { const m = /^=?((?:'(?:[^']|'')+'|[^!'"(]+)!)?(\$?[A-Z]{1,3}\$?\d+)(?::(\$?[A-Z]{1,3}\$?\d+))?$/i.exec(String(v)), sh = m && (m[1] ? m[1].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : model.sheets[0].name); return m ? `<table:named-range table:name="${e(n)}" table:base-cell-address="${e('$' + C.sheetQ(sh) + '.$A$1')}" table:cell-range-address="${e('$' + C.sheetQ(sh) + '.' + m[2] + (m[3] ? ':.' + m[3] : ''))}"/>` : `<table:named-expression table:name="${e(n)}" table:base-cell-address="${e('$' + C.sheetQ(model.sheets[0].name) + '.$A$1')}" table:expression="${e(excelFormulaToOdf('=' + String(v).replace(/^=/, '')))}"/>`; }).join(''), namesXml = names ? '<table:named-expressions>' + names + '</table:named-expressions>' : '';
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}>${fontDeclsXml(fonts)}<office:automatic-styles>${auto.join('')}</office:automatic-styles><office:body><office:spreadsheet>${ruleList.length ? `<table:content-validations>${ruleList.join('')}</table:content-validations>` : ''}${tables.join('')}${namesXml}${C.filterXml(model.sheets)}</office:spreadsheet></office:body></office:document-content>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS}>${fontDeclsXml(fonts)}<office:styles><style:default-style style:family="table-cell"><style:text-properties style:font-name="${root.WPaper.CELL.font}" fo:font-size="${root.WPaper.CELL.size}pt" style:font-size-asian="${root.WPaper.CELL.size}pt"/></style:default-style><style:style style:name="Default" style:family="table-cell"/>${cfStyles.map(([n, x]) => `<style:style style:name="${n}" style:family="table-cell" style:parent-style-name="Default">${x}</style:style>`).join('')}</office:styles><office:automatic-styles>${layouts.join('')}</office:automatic-styles><office:master-styles>${masters.join('')}</office:master-styles></office:document-styles>`;
  const own = {}; let any = false;
  model.sheets.forEach((sh, i) => { const o = {}, spark = {}; if (sh.print && Object.keys(sh.print).length) o.print = sh.print; for (const a in sh.cells) if (sh.cells[a].spark) spark[a] = sh.cells[a].spark; if (Object.keys(spark).length) o.spark = spark; if (sh.outline) { if (sh.outline.above) o.above = 1; if (sh.outline.left) o.left = 1; for (const ax of ['row', 'col']) for (const k in (sh.outline.keep || {})[ax] || {}) { const v = sh.outline.keep[ax][k][0]; if (v) ((o.keep = o.keep || {})[ax] = o.keep[ax] || {})[k] = v; } } if (Object.keys(o).length) { own[sh.name || WT('시트{0}', i + 1)] = o; any = true; } });
  return pack('application/vnd.oasis.opendocument.spreadsheet', content, styles, objects, any ? { sheets: own } : null, viewXml(model));
 }
 // frozen rows and columns and the grid live in settings.xml
 function viewXml(model) {
  const it = (n, t, v) => `<config:config-item config:name="${n}" config:type="${t}">${v}</config:config-item>`;
  const one = (sh, i) => { const f = sh.freeze || {}, c = +f.c || 0, r = +f.r || 0; return `<config:config-item-map-entry config:name="${e(sh.name || WT('시트{0}', i + 1))}">` + (c || r ? it('CursorPositionX', 'int', 0) + it('CursorPositionY', 'int', 0) + it('HorizontalSplitMode', 'short', c ? 2 : 0) + it('VerticalSplitMode', 'short', r ? 2 : 0) + it('HorizontalSplitPosition', 'int', c) + it('VerticalSplitPosition', 'int', r) + it('ActiveSplitRange', 'short', c && r ? 3 : c ? 1 : 2) + it('PositionLeft', 'int', 0) + it('PositionRight', 'int', c) + it('PositionTop', 'int', 0) + it('PositionBottom', 'int', r) : '') + it('ShowGrid', 'boolean', !sh.noGrid) + '</config:config-item-map-entry>'; };
  return `<?xml version="1.0" encoding="UTF-8"?><office:document-settings xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0" xmlns:ooo="http://openoffice.org/2004/office" office:version="1.3"><office:settings><config:config-item-set config:name="ooo:view-settings"><config:config-item-map-indexed config:name="Views"><config:config-item-map-entry>${it('ViewId', 'string', 'view1')}<config:config-item-map-named config:name="Tables">${model.sheets.map(one).join('')}</config:config-item-map-named>${it('ActiveTable', 'string', e((model.sheets[model.active || 0] || model.sheets[0]).name || ''))}</config:config-item-map-entry></config:config-item-map-indexed></config:config-item-set></office:settings></office:document-settings>`;
 }
 async function readViews(zip) {
  const out = {}, t = zip && await zip.text('settings.xml'); if (!t) return out; let d; try { d = X().parse(t).documentElement; } catch (_) { return out; }
  const box = X().all(d, 'config-item-map-named').find(q => X().attr(q, 'name') === 'Tables');
  for (const m of X().kids(box, 'config-item-map-entry')) { const g = {}; for (const i of X().kids(m, 'config-item')) g[X().attr(i, 'name')] = i.textContent; out[X().attr(m, 'name')] = { c: +g.HorizontalSplitMode === 2 ? +g.HorizontalSplitPosition || 0 : 0, r: +g.VerticalSplitMode === 2 ? +g.VerticalSplitPosition || 0 : 0, noGrid: g.ShowGrid === 'false' }; }
  return out;
 }

 // ================= ODP =================
 async function readSlides(bytes) {
  const pkg = await openPkg(bytes);
  const st = collectStyles(pkg);
  const pres = X().path(pkg.content, 'body', 'presentation');
  let size = Object.assign({}, root.WPaper.DECK);
  if (pkg.styles) { const mp = X().all(pkg.styles, 'master-page')[0], lay = X().all(pkg.styles, 'page-layout').find(q => mp && X().attr(q, 'name') === X().attr(mp, 'page-layout-name')), pl = X().kid(lay, 'page-layout-properties') || X().all(pkg.styles, 'page-layout-properties')[0]; if (pl) { const w = PT(X().attr(pl, 'page-width')), h = PT(X().attr(pl, 'page-height')); if (w && h) size = { w: Math.round(w / 0.75), h: Math.round(h / 0.75) }; } }
  const px = v => { const p = PT(v); return p == null ? 0 : p / 0.75; };
  const slides = [];
  const ctx = { pkg, st, media: {}, deck: true };
  const pics = [pkg.styles, pkg.content].flatMap(d => d ? X().all(d, 'fill-image') : []);
  for (const page of X().kids(pres, 'page')) {
   const s = { id: 'p' + slides.length, bg: 'FFFFFF', notes: '', items: [] };
   const ps = st.map['drawing-page:' + X().attr(page, 'style-name')];
   if (ps) { const dp = X().kid(ps, 'drawing-page-properties'); const fc = dp && X().attr(dp, 'fill-color'); if (fc && X().attr(dp, 'fill') !== 'none') s.bg = X().toHex(fc) || 'FFFFFF';
    const own = (pkg.own.slides || [])[slides.length] || {}, kind = dp && X().attr(dp, 'transition-type'), smil = dp && X().attr(dp, 'type'), secs = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(dp && X().attr(dp, 'duration') || '');
    if (dp && X().attr(dp, 'fill') === 'bitmap') { const im = pics.find(q => X().attr(q, 'name') === X().attr(dp, 'fill-image-name')), href = im && (X().attr(im, 'href') || '').replace(/^\.\//, ''), b = href && pkg.zip && await pkg.zip.bytes(href); if (b && !/\.(wmf|emf|svm)$/i.test(href)) s.bgImage = X().dataUrl(b, href); }
    if (smil) s.transition = own.transition === 'morph' && smil === 'fade' ? 'morph' : ({ fade: 'fade', dissolve: 'fade', zoom: 'zoom' }[smil] || 'slide');
    if (kind === 'automatic' && secs) { const n = (+secs[1] || 0) * 3600 + (+secs[2] || 0) * 60 + (+secs[3] || 0); if (n > 0) s.advance = n; }
    if (dp && X().attr(dp, 'visibility') === 'hidden') s.skip = true;
    if (own.section) s.section = String(own.section);
   }
   for (const el of X().kids(page).flatMap(x => X().ln(x) === 'a' ? X().kids(x) : [x])) {
    const n = X().ln(el);
    if (n === 'notes') { s.notes = X().all(el, 'p').map(p => p.textContent).join('\n').trim(); continue; }
    if (!/^(frame|rect|ellipse|custom-shape|line|connector|polygon|g)$/.test(n)) continue;
    const link = slideLinkOf(el);
    const item = { ...(link ? { link } : {}), id: 'e' + Math.random().toString(36).slice(2, 8), x: px(X().attr(el, 'x')), y: px(X().attr(el, 'y')), w: px(X().attr(el, 'width')), h: px(X().attr(el, 'height')) };
    const nm = X().attr(el, 'name') || '', gr = /^grp:([\w-]+)\|/.exec(nm), ro = /^(?:grp:[\w-]+\|)?role:(slideNumber|stamp|masterFooter)\|/.exec(nm); if (gr) item.groupId = gr[1]; if (ro) item.role = ro[1];
    turned(X().attr(el, 'transform'), item);
    const gs = st.map['graphic:' + X().attr(el, 'style-name')], gp = gs && X().kid(gs, 'graphic-properties'), look = k => gp && X().attr(gp, k) || '';
    const stroke = look('stroke') && look('stroke') !== 'none' ? (X().toHex(look('stroke-color') || '#000000')) : null;
    if (stroke) { const w = Math.round((PT(look('stroke-width')) || 0) * 10) / 10; if (w) item.strokeW = w; if (look('stroke') === 'dash') item.strokeDash = /dot/i.test(look('stroke-dash')) ? 'dot' : 'dash'; }
    if (look('shadow') === 'visible') item.shadow = true;
    const see = parseFloat(look(n === 'frame' && X().kid(el, 'image') ? 'image-opacity' : 'opacity') || look('opacity')) / 100; if (see > 0 && see < 1) item.opacity = Math.round(see * 100) / 100;
    for (const t of ((/(?:^|\|)fx:([^|]*)\|/.exec(nm) || [])[1] || '').split(',')) { const [k, v] = t.split('='); if (k === 'anim' && /^(fade|slideUp|slideLeft|zoom)$/.test(v)) item.anim = v; else if (k === 'hidden' || k === 'locked') item[k] = true; else if (k === 'rad' && +v > 0) item.radius = +v; else if (k === 'op' && +v > 0 && +v < 1) item.opacity = +v; }
    if (/^(line|connector)$/.test(n)) { const x1 = px(X().attr(el, 'x1')), y1 = px(X().attr(el, 'y1')), x2 = px(X().attr(el, 'x2')), y2 = px(X().attr(el, 'y2')); s.items.push(Object.assign(item, { type: 'shape', shape: n, x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1) || 1, h: Math.abs(y2 - y1) || 1, stroke: stroke || '000000' })); continue; }
    const fill = gp && X().attr(gp, 'fill') !== 'none' && X().attr(gp, 'fill-color') ? X().toHex(X().attr(gp, 'fill-color')) : null;
    const va = look('textarea-vertical-align'); if (/^(top|middle|bottom)$/.test(va)) item.valign = va;
    if (n === 'frame') {
     const tbl = X().kid(el, 'table'), desc = X().kid(el, 'desc');
     if (tbl || X().kid(el, 'image')) delete item.valign;
     if (tbl) { const t = await odtTable(tbl, ctx), rows = []; t.rows.forEach((r, ri) => { rows[ri] = rows[ri] || []; let c = 0; for (const x of r) { while (rows[ri][c]) c++; for (let i = 0; i < x.rowspan; i++) for (let j = 0; j < x.colspan; j++) (rows[ri + i] = rows[ri + i] || [])[c + j] = i || j ? { skip: true, html: '' } : Object.assign({ html: F().blocksToHtml(x.blocks) || '<p><br></p>' }, x.bg ? { bg: x.bg } : null, x.colspan > 1 ? { colspan: x.colspan } : null, x.rowspan > 1 ? { rowspan: x.rowspan } : null); } }); if (rows.length) s.items.push(Object.assign(item, { type: 'table', rows: rows.slice(0, t.rows.length) }, t.colW.some(Boolean) ? { colW: t.colW.map(w => Math.round(w / .75)) } : null)); continue; }
     let chart = null; if (desc && /^ws-chart:/.test(desc.textContent)) try { chart = JSON.parse(desc.textContent.slice(9)); } catch (_) {}
     const img = X().kid(el, 'image');
     if (img && !X().kid(el, 'text-box')) {
      const href = X().attr(img, 'href');
      if (href && pkg.zip) { const b = await pkg.zip.bytes(href); if (b && !/\.(wmf|emf|svm)$/i.test(href)) s.items.push(Object.assign(item, chart ? { type: 'chart', chart, src: X().dataUrl(b, href) } : { type: 'image', src: X().dataUrl(b, href) }, stroke ? { stroke } : null)); }
      continue;
     }
     const tb = X().kid(el, 'text-box') || el;
     const html = await odpHtml(tb, ctx);
     const hold = desc && /^ws-ph:/.test(desc.textContent) && (() => { try { return JSON.parse(desc.textContent.slice(6)); } catch (_) { return null; } })();
     if (hold && Array.isArray(hold)) { s.items.push(Object.assign(item, { type: 'text', placeholder: String(hold[0]), html: html || F().blocksToHtml(F().htmlToBlocks(String(hold[1] || ''))) })); continue; }
     if (html) s.items.push(Object.assign(item, { type: 'text', html }, fill ? { fill } : null, stroke ? { stroke } : null));
     continue;
    }
    const geo = X().kid(el, 'enhanced-geometry');
    const type = n === 'ellipse' ? 'ellipse' : geo ? ODP_IN[String(X().attr(geo, 'type')).replace(/^mso-spt.*/, '')] || 'rect' : 'rect';
    s.items.push(Object.assign(item, { type: 'shape', shape: type, fill: fill || '', stroke: stroke || '', html: await odpHtml(el, ctx) }));
   }
   slides.push(s);
  }
  if (!slides.length) slides.push({ id: 'p0', bg: 'FFFFFF', items: [] });
  const names = X().kids(pres, 'page').map(p => X().attr(p, 'name'));
  for (const s of slides) for (const it of s.items) if (/^#page:/.test(it.link || '')) { const i = names.indexOf(it.link.slice(6)); if (i < 0) delete it.link; else it.link = '#slide:' + slides[i].id; }
  return { kind: 'slides', size, slides, active: 0 };
 }
 // shape names as LibreOffice writes them
 const ODP_SHAPE = { rect: 'rectangle', roundRect: 'round-rectangle', ellipse: 'ellipse', triangle: 'isosceles-triangle', diamond: 'diamond', arrow: 'right-arrow', arrowLeft: 'left-arrow', arrowUp: 'up-arrow', arrowDown: 'down-arrow', star: 'star5', hexagon: 'hexagon', pentagon: 'pentagon-right', chevron: 'chevron', cloud: 'cloud', heart: 'heart', plus: 'cross', callout: 'rectangular-callout', roundCallout: 'round-rectangular-callout' };
 // the same depths in OpenDocument: places inside a box of 21600 by 21600
 function odpDepth(it) {
  const D = root.WPaper.SHAPE, at = v => Math.round(v * 21600), edge = (1 - D.shaft) / 2;
  const m = { roundRect: [D.corner], pentagon: [1 - D.pentagon], hexagon: [D.hexagon], chevron: [1 - D.chevron], arrow: [1 - D.head, edge], arrowLeft: [D.head, edge], arrowUp: [D.head, edge], arrowDown: [1 - D.head, edge] }[it.shape];
  return m ? ` draw:modifiers="${m.map(at).join(' ')}"` : '';
 }
 const ODP_IN = Object.assign({ pentagon: 'pentagon', 'right-triangle': 'triangle', 'ooxml-rtTriangle': 'triangle', 'ooxml-heart': 'heart', 'ooxml-cloud': 'cloud', 'round-callout': 'callout', 'cloud-callout': 'roundCallout' }, Object.fromEntries(Object.entries(ODP_SHAPE).map(([a, b]) => [b, a])));
 // a turned object has no x and y, only "rotate(a) translate(x y)": the corner turned about the page origin (radians, counter-clockwise), then moved
 const turnXml = (it, pt) => { const a = -(it.rot || 0) * Math.PI / 180, w = it.w / 2, h = it.h / 2, x = it.x + w - (w * Math.cos(a) + h * Math.sin(a)), y = it.y + h - (h * Math.cos(a) - w * Math.sin(a)); return `svg:width="${pt(it.w)}" svg:height="${pt(it.h)}" draw:transform="rotate (${a.toFixed(6)}) translate(${pt(x)} ${pt(y)})"`; };
 function turned(t, it) {
  const m = /rotate\s*\(\s*(-?[\d.e-]+)\s*\)/i.exec(t || ''), q = /translate\s*\(\s*([^\s,)]+)[\s,]*([^\s)]*)/i.exec(t || ''); if (!m && !q) return;
  const a = m ? +m[1] : 0, w = it.w / 2, h = it.h / 2, px = v => (PT(v) || 0) / .75;
  if (q) { it.x = Math.round((px(q[1]) + w * Math.cos(a) + h * Math.sin(a) - w) * 10) / 10; it.y = Math.round((px(q[2]) + h * Math.cos(a) - w * Math.sin(a) - h) * 10) / 10; }
  const deg = ((Math.round(-a * 1800 / Math.PI) / 10) % 360 + 360) % 360; if (deg) it.rot = deg;
 }
 const ACTS = { '#next': 'next-page', '#prev': 'previous-page', '#first': 'first-page', '#last': 'last-page', '#back': 'last-visited-page', '#end': 'stop' };
 function slideLinkOf(el) {
  const ev = X().kid(X().kid(el, 'event-listeners'), 'event-listener'), up = el.parentElement, wrap = up && X().ln(up) === 'a' ? X().attr(up, 'href') : '', act = ev && X().attr(ev, 'action'), known = Object.entries(ACTS).find(a => a[1] === act);
  if (known) return known[0]; const h = (act === 'show' && X().attr(ev, 'href')) || wrap || '';
  return /^#/.test(h) ? '#page:' + decodeURIComponent(h.slice(1)) : /^(https?:|mailto:)/i.test(h) ? h : '';
 }
 function slideLinkXml(link, ids) {
  if (!link) return ''; const id = (/^#slide:(.+)$/.exec(link) || [])[1], n = id ? ids.indexOf(id) : -1, act = ACTS[link]; if (id && n < 0 || !id && !act && !/^(https?:|mailto:)/i.test(link)) return '';
  return `<office:event-listeners><presentation:event-listener script:event-name="dom:click" ${act ? `presentation:action="${act}"` : `presentation:action="show" xlink:href="${e(id ? '#page' + (n + 1) : link)}" xlink:type="simple" xlink:show="embed" xlink:actuate="onRequest"`}/></office:event-listeners>`;
 }
 async function odpHtml(el, ctx) {
  const blocks = [];
  for (const c of X().kids(el)) {
   const n = X().ln(c);
   if (n === 'p' || n === 'h') await odtPara(c, blocks, ctx, null, 0);
   else if (n === 'list') await odtList(c, blocks, ctx, null);
  }
  for (const b of blocks) for (const r of b.runs || []) if ('#' + r.color === root.WPaper.INK.text) delete r.color; // what a slide starts with
  const html = F().blocksToHtml(blocks);
  return F().blocksToText(blocks).trim() ? html : '';
 }
 async function writeSlides(model) {
  const size = model.size || root.WPaper.DECK;
  const pt = v => ((+v || 0) * 0.75).toFixed(2) + 'pt';
  // Hancom Show knows only the older way of placing list marks, and draws only marks whose letters are described
  const STEP = root.WPaper.SLIDE.size * root.WPaper.SLIDE.step * 2.54 / 72;
  const auto = [LISTS.replace(/<style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="([\d.]+)cm" fo:text-indent="-0.635cm" fo:margin-left="[\d.]+cm"\/><\/style:list-level-properties>/g, (m, at) => `<style:list-level-properties text:space-before="${((Math.round(at / 0.635) - 1) * STEP).toFixed(3)}cm" text:min-label-width="${STEP.toFixed(3)}cm"/><style:text-properties fo:font-family="Arial" style:use-window-font-color="true" fo:font-size="100%"/>`)], media = [], fills = [], own = [], fonts = new Set([root.WPaper.BODY.font, 'Consolas']), SL = root.WPaper.SLIDE, ink = root.WPaper.INK.text.slice(1), write = bodyWriter({ auto, media, plain: true, fonts, base: { color: ink, size: SL.size } }), writeCtr = bodyWriter({ auto, media, plain: true, fonts, pre: 'C', base: { color: ink, size: SL.size }, defaultAlign: 'center' }), writeCell = bodyWriter({ auto, media, plain: true, fonts, pre: 'B', base: { color: ink, size: SL.table } });
  let gs = 0;
  const fillOf = (s, i) => { const p = s.bgImage && X().parseDataUrl(s.bgImage); if (!p) return 'draw:fill="solid"'; const name = `Pictures/bg${i + 1}.${p.ext}`; media.push({ name, bytes: p.bytes, mime: p.mime }); fills.push(`<draw:fill-image draw:name="bg${i + 1}" xlink:href="${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>`); return `draw:fill="bitmap" draw:fill-image-name="bg${i + 1}" style:repeat="stretch"`; };
  const turnOf = (s, i) => { own[i] = Object.assign({}, s.section ? { section: s.section } : null, s.transition === 'morph' ? { transition: 'morph' } : null); const t = { fade: 'smil:type="fade" smil:subtype="crossfade"', morph: 'smil:type="fade" smil:subtype="crossfade"', slide: 'smil:type="pushWipe" smil:subtype="fromRight"', zoom: 'smil:type="zoom" smil:subtype="fromScreenCenter"' }[s.transition]; return (t ? ' ' + t : '') + (+s.advance > 0 ? ` presentation:transition-type="automatic" presentation:duration="PT${+s.advance}S"` : '') + (s.skip ? ' presentation:visibility="hidden"' : ''); };
  // what a graphic style can hold; the rest travels in the object's name
  const frameLook = it => { const dash = it.strokeDash === 'dash' || it.strokeDash === 'dot' ? it.strokeDash : '', lineOnly = it.type === 'shape' && /^(line|connector)$/.test(it.shape), color = it.stroke || (lineOnly ? '000000' : ''), op = it.opacity > 0 && it.opacity < 1 ? Math.round(it.opacity * 100) + '%' : ''; return [it.fill && /^(shape|text)$/.test(it.type) ? `draw:fill="solid" draw:fill-color="#${it.fill}"` : 'draw:fill="none"', color ? `draw:stroke="${dash || 'solid'}"${dash ? ` draw:stroke-dash="ws_${dash}"` : ''} svg:stroke-color="#${color}" svg:stroke-width="${it.strokeW || root.WPaper.SLIDE.line}pt"` : 'draw:stroke="none"', it.shadow ? 'draw:shadow="visible" draw:shadow-offset-x="0cm" draw:shadow-offset-y="0.07cm" draw:shadow-color="#000000" draw:shadow-opacity="25%"' : '', op ? `draw:opacity="${op}"` + (it.type === 'image' ? ` draw:image-opacity="${op}"` : '') : '', it.locked ? 'style:protect="position size"' : ''].filter(Boolean).join(' '); };
  const fxOf = it => { const t = [it.anim && 'anim=' + it.anim, it.hidden && 'hidden', it.locked && 'locked', it.radius > 0 && 'rad=' + it.radius, it.opacity > 0 && it.opacity < 1 && it.type !== 'shape' && 'op=' + it.opacity].filter(Boolean); return t.length ? 'fx:' + t.join(',') + '|' : ''; };
  const N = root.WPaper.PT.A4, tw = N.w - 144, NOTE_AT = `svg:x="72pt" svg:y="${N.h / 2}pt" svg:width="${tw}pt" svg:height="${N.h / 2 - 72}pt"`, thumb = n => `<draw:page-thumbnail draw:layer="layout" svg:x="72pt" svg:y="72pt" svg:width="${tw}pt" svg:height="${(tw * size.h / size.w).toFixed(1)}pt"${n} presentation:class="page"/>`; // the notes page: the slide above, the words below
  auto.push('<style:style style:name="prNote" style:family="presentation" style:parent-style-name="Default-notes"><style:graphic-properties draw:stroke="none" draw:fill="none"/></style:style>');
  const pages = (model.slides || []).map((s, i) => {
   const dp = `dp${i + 1}`;
   auto.push(`<style:style style:name="${dp}" style:family="drawing-page"><style:drawing-page-properties ${fillOf(s, i)} draw:fill-color="#${s.bg || 'FFFFFF'}"${turnOf(s, i)} presentation:background-visible="true" presentation:background-objects-visible="true"/></style:style>`);
   // the listener sits before the description or the drawing that ends the element
   const linked = (xml, it) => { const l = slideLinkXml(it.link, (model.slides || []).map(q => q.id)); return !l || !xml ? xml : /^<draw:custom-shape/.test(xml) ? xml.replace('>', '>' + l) : /^<draw:(line|connector)/.test(xml) ? xml.replace('>', '>' + l) : /<svg:desc>/.test(xml) ? xml.replace(/<svg:desc>(?![\s\S]*<svg:desc>)/, l + '<svg:desc>') : xml.replace(/<\/draw:frame>$/, l + '</draw:frame>'); };
   const named = (xml, it) => { const n = (it.groupId ? 'grp:' + it.groupId + '|' : '') + (/^(slideNumber|stamp|masterFooter)$/.test(it.role || '') ? 'role:' + it.role + '|' : '') + fxOf(it); return n && xml ? xml.replace(/^<draw:[\w-]+/, m => m + ' draw:name="' + e(n + it.id) + '"') : xml; };
   const items = (s.items || []).map(it => named(linked(((it) => {
    const geo = it.rot ? turnXml(it, pt) : `svg:x="${pt(it.x)}" svg:y="${pt(it.y)}" svg:width="${pt(it.w)}" svg:height="${pt(it.h)}"`;
    if (it.type === 'table' || it.type === 'chart' && !it.src) return slideTable(it, geo, auto, writeCell);
    if (it.type === 'image' || it.type === 'chart') {
     const p = X().parseDataUrl(it.src); if (!p) return '';
     const desc = it.type === 'chart' ? `<svg:desc>${e('ws-chart:' + JSON.stringify(it.chart || {}))}</svg:desc>` : '';
     const name = `Pictures/s${i + 1}_${media.length + 1}.${p.ext}`; media.push({ name, bytes: p.bytes, mime: p.mime });
     const look = 'gr' + (++gs); auto.push(`<style:style style:name="${look}" style:family="graphic"><style:graphic-properties ${frameLook(it)}/></style:style>`);
     return `<draw:frame draw:style-name="${look}" draw:layer="layout" ${geo}><draw:image xlink:href="${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"><text:p/></draw:image>${desc}</draw:frame>`;
    }
    const gname = 'gr' + (++gs);
    const va = /^(top|middle|bottom)$/.test(it.valign || '') ? it.valign : it.type === 'shape' ? 'middle' : 'top';
    auto.push(`<style:style style:name="${gname}" style:family="graphic"${/<[ou]l/.test(it.html || '') ? ` style:list-style-name="${/<ol/.test(it.html) ? 'LNum' : 'LBullet'}"` : ''}><style:graphic-properties ${frameLook(it)} draw:textarea-vertical-align="${va}" draw:auto-grow-height="false" fo:padding-top="0.1cm" fo:padding-left="0.25cm" fo:padding-right="0.25cm"/><style:text-properties fo:color="${root.WPaper.INK.text}"/></style:style>`);
    const paras = (it.type === 'shape' ? writeCtr : write)(it.html);
    if (it.type === 'shape') {
     if (it.shape === 'connector') return `<draw:connector draw:style-name="${gname}" draw:type="standard" svg:x1="${pt(it.x)}" svg:y1="${pt(it.y)}" svg:x2="${pt(it.x + it.w)}" svg:y2="${pt(it.y + it.h)}"><text:p/></draw:connector>`;
     if (it.shape === 'line') return `<draw:line draw:style-name="${gname}" svg:x1="${pt(it.x)}" svg:y1="${pt(it.y)}" svg:x2="${pt(it.x + it.w)}" svg:y2="${pt(it.y + it.h)}"><text:p/></draw:line>`;
     const t = ODP_SHAPE[it.shape] || 'rectangle';
     return `<draw:custom-shape draw:style-name="${gname}" ${geo}>${paras}<draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="${t}"${odpDepth(it)}/></draw:custom-shape>`;
    }
    return `<draw:frame draw:style-name="${gname}" draw:layer="layout" ${geo}><draw:text-box>${paras || '<text:p/>'}</draw:text-box>${it.placeholder ? `<svg:desc>${e('ws-ph:' + JSON.stringify([it.placeholder, F().blocksToText(F().htmlToBlocks(it.html || '')).trim() ? '' : it.html || '']))}</svg:desc>` : ''}</draw:frame>`;
   })(it), it), it)).join('');
   // Hancom Show opens a page only when its notes page is there, even an empty one
   const notes = `<presentation:notes>${thumb(` draw:page-number="${i + 1}"`)}<draw:frame presentation:style-name="prNote" draw:layer="layout" presentation:class="notes" ${NOTE_AT}><draw:text-box>${String(s.notes || '').split('\n').map(l => `<text:p>${e(l)}</text:p>`).join('')}</draw:text-box></draw:frame></presentation:notes>`;
   return `<draw:page draw:name="page${i + 1}" draw:style-name="${dp}" draw:master-page-name="Default">${items}${notes}</draw:page>`;
  });
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}>${fontDeclsXml(fonts)}<office:automatic-styles>${auto.join('')}</office:automatic-styles><office:body><office:presentation>${pages.join('')}</office:presentation></office:body></office:document-content>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS}>${fontDeclsXml(fonts)}<office:styles><style:default-style style:family="graphic"><style:text-properties fo:color="${root.WPaper.INK.text}" style:font-name="${root.WPaper.BODY.font}" style:font-name-asian="${root.WPaper.BODY.font}" fo:font-size="${SL.size}pt" style:font-size-asian="${SL.size}pt"/></style:default-style><draw:stroke-dash draw:name="ws_dash" draw:style="rect" draw:dots1="1" draw:dots1-length="${SL.dash[0]}00%" draw:distance="${SL.dash[1]}00%"/><draw:stroke-dash draw:name="ws_dot" draw:style="rect" draw:dots1="1" draw:dots1-length="${SL.dot[0]}00%" draw:distance="${SL.dot[1]}00%"/>${fills.join('')}<style:style style:name="Default-notes" style:family="presentation"><style:graphic-properties draw:stroke="none" draw:fill="none"/></style:style></office:styles><office:automatic-styles><style:page-layout style:name="PM1"><style:page-layout-properties fo:margin-top="0cm" fo:margin-bottom="0cm" fo:margin-left="0cm" fo:margin-right="0cm" fo:page-width="${pt(size.w)}" fo:page-height="${pt(size.h)}" style:print-orientation="landscape"/></style:page-layout><style:page-layout style:name="PM0"><style:page-layout-properties fo:page-width="${N.w}pt" fo:page-height="${N.h}pt" style:print-orientation="portrait"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Default" style:page-layout-name="PM1"><presentation:notes style:page-layout-name="PM0">${thumb('')}<draw:frame draw:layer="layout" presentation:class="notes" presentation:placeholder="true" ${NOTE_AT}><draw:text-box/></draw:frame></presentation:notes></style:master-page></office:master-styles></office:document-styles>`;
  return pack('application/vnd.oasis.opendocument.presentation', content, styles, media, own.some(o => Object.keys(o).length) ? { slides: own } : null);
 }
 // a chart that was never drawn is written as its data, so nothing is lost
 function slideTable(it, geo, auto, write) {
  const rows = it.type === 'chart' ? ((it.chart && it.chart.data) || []).map(r => r.map(v => ({ html: '<p>' + e(String(v == null ? '' : v)) + '</p>' }))) : it.rows || [];
  if (!rows.length) return '';
  const cols = Math.max(1, ...rows.map(r => r.length)), id = 'tb' + auto.length;
  const ws = it.colW && it.colW.length === cols ? it.colW : Array(cols).fill(it.w / cols), sum = ws.reduce((a, b) => a + b, 0) || 1;
  auto.push(`<style:style style:name="${id}" style:family="table"><style:table-properties style:width="${(it.w * .75).toFixed(2)}pt"/></style:style>`, `<style:style style:name="${id}r" style:family="table-row"><style:table-row-properties style:row-height="${(it.h * .75 / rows.length).toFixed(2)}pt"/></style:style>`);
  ws.forEach((w, i) => auto.push(`<style:style style:name="${id}c${i}" style:family="table-column"><style:table-column-properties style:column-width="${(w / sum * it.w * .75).toFixed(2)}pt"/></style:style>`));
  const cellStyle = bg => { const n = 'tc' + auto.length; auto.push(`<style:style style:name="${n}" style:family="table-cell"><style:graphic-properties ${bg ? `draw:fill="solid" draw:fill-color="#${bg}"` : 'draw:fill="none"'}/><style:table-cell-properties${bg ? ` fo:background-color="#${bg}"` : ''} fo:border="1pt solid ${root.WPaper.INK.line}"/><style:paragraph-properties fo:border="1pt solid ${root.WPaper.INK.line}"/></style:style>`); return n; };
  const body = rows.map(r => `<table:table-row table:style-name="${id}r">` + Array.from({ length: cols }, (_, i) => {
   const c = r[i]; if (!c || c.skip) return c ? '<table:covered-table-cell/>' : '<table:table-cell/>';
   return `<table:table-cell table:style-name="${cellStyle(c.bg)}"${c.colspan > 1 ? ` table:number-columns-spanned="${c.colspan}"` : ''}${c.rowspan > 1 ? ` table:number-rows-spanned="${c.rowspan}"` : ''}>${write(c.html) || '<text:p/>'}</table:table-cell>`;
  }).join('') + '</table:table-row>').join('');
  return `<draw:frame draw:layer="layout" ${geo}><table:table table:style-name="${id}">${ws.map((w, i) => `<table:table-column table:style-name="${id}c${i}"/>`).join('')}${body}</table:table></draw:frame>`;
 }


 root.WOdf = { readText, writeText, readSheet, writeSheet, readSlides, writeSlides, odfFormulaToExcel, excelFormulaToOdf };
})(typeof window !== 'undefined' ? window : globalThis);
