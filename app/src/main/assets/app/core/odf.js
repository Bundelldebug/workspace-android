// OpenDocument text / spreadsheet / presentation codecs.
(function (root) {
 'use strict';
 const X = () => root.WXml;
 const F = () => root.WFlow;
 const FM = () => root.WFormula;
 const e = s => X().esc(s);
 const NS = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0" xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2" office:version="1.3"';
 const PT = v => { const p = X().toPt(v); return p == null ? null : p; };

 async function openPkg(bytes, flat) {
  if (flat) { const d = X().parse(root.WText.decode(bytes)).documentElement; return { content: d, styles: d, zip: null }; }
  const zip = root.WZip.readZip(bytes);
  const content = X().parse(await zip.text('content.xml')).documentElement;
  const sx = await zip.text('styles.xml');
  return { content, styles: sx ? X().parse(sx).documentElement : null, zip };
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
  const fn = X().attr(tp, 'font-name') || X().attr(tp, 'font-name-asian'); if (fn) r.font = fn.replace(/\d+$/, '');
  const pos = X().attr(tp, 'text-position'); if (pos) { r.sup = /^super|^[1-9]/.test(pos); r.sub = /^sub|^-/.test(pos); }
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
  const lh = X().attr(pp, 'line-height'); if (lh && /%$/.test(lh)) ps.line = parseFloat(lh) / 100;
  return ps;
 }

 // ================= ODT =================
 async function readText(bytes, flat) {
  const pkg = await openPkg(bytes, flat);
  const st = collectStyles(pkg);
  const body = X().path(pkg.content, 'body', 'text');
  const ctx = { pkg, st, media: {} };
  const blocks = [];
  await textBlocks(body, blocks, ctx, null);
  return { kind: 'docs', html: F().blocksToHtml(blocks) };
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
  const lst = { ordered, level: Math.min(level, 8), id, style: styleName };
  for (const item of X().kids(l)) {
   if (X().ln(item) !== 'list-item' && X().ln(item) !== 'list-header') continue;
   await textBlocks(item, out, ctx, lst);
  }
 }
 async function odtPara(p, out, ctx, list, heading) {
  const sname = X().attr(p, 'style-name');
  const chain = styleChain(ctx.st, 'paragraph', sname);
  let ps = {}, base = {};
  for (const s of chain) {
   paraProps(s, ps); base = textProps(s, base);
   const dn = (X().attr(s, 'display-name') || X().attr(s, 'name') || '').toLowerCase();
   const m = /heading[ _]*(?:_20_)?(\d)/.exec(dn.replace(/_20_/g, ' '));
   if (!heading && m) heading = +m[1];
   if (/^title$/.test(dn)) ps.title = true;
   if (/^subtitle$/.test(dn)) ps.subtitle = true;
   if (/quotations?/.test(dn)) ps.quote = true;
   if (/preformatted/.test(dn)) ps.code = true;
  }
  if (heading) { ps.heading = heading; base = {}; }
  if (ps.title || ps.subtitle) base = {};
  if (base.size === 12) delete base.size;
  const block = { type: 'p', ps, runs: [] };
  if (list) { block.list = { ordered: list.ordered, level: list.level, id: list.id }; delete ps.indent; delete ps.first; }
  await odtRuns(p, block, base, ctx, null);
  if (ps.pageBreak && out.length) { delete ps.pageBreak; out.push({ type: 'pagebreak' }); }
  out.push(block);
 }
 async function odtRuns(el, block, style, ctx, href) {
  for (let n = el.firstChild; n; n = n.nextSibling) {
   if (n.nodeType === 3) { push(block, n.nodeValue, style, href); continue; }
   if (n.nodeType !== 1) continue;
   const ln = X().ln(n);
   if (ln === 'span') { let s = style; for (const st of styleChain(ctx.st, 'text', X().attr(n, 'style-name'))) s = textProps(st, s); await odtRuns(n, block, s, ctx, href); }
   else if (ln === 'a') await odtRuns(n, block, style, ctx, X().attr(n, 'href'));
   else if (ln === 's') push(block, ' '.repeat(+(X().attr(n, 'c') || 1)), style, href);
   else if (ln === 'tab') block.runs.push({ tab: true });
   else if (ln === 'line-break') block.runs.push({ br: true });
   else if (ln === 'frame') await odtFrame(n, block, ctx);
   else if (ln === 'note') { const cit = X().kid(n, 'note-citation'); push(block, cit ? cit.textContent : '*', Object.assign({}, style, { sup: true }), href); }
   else if (ln === 'bookmark' || ln === 'bookmark-start' || ln === 'bookmark-end' || ln === 'soft-page-break' || ln === 'annotation' || ln === 'annotation-end' || ln === 'sequence-decls') continue;
   else await odtRuns(n, block, style, ctx, href);
  }
 }
 function push(block, t, style, href) {
  if (!t) return;
  const r = { text: t };
  for (const k of ['b', 'i', 'u', 's', 'color', 'bg', 'size', 'font', 'sup', 'sub']) if (style[k]) r[k] = style[k];
  if (href) r.href = href;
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
   block.runs.push({ image: { src, w: w ? w / 0.75 : 0, h: h ? h / 0.75 : 0 } });
   return;
  }
  const tb = X().kid(f, 'text-box');
  if (tb) { const inner = []; await textBlocks(tb, inner, ctx, null); const t = F().blocksToText(inner).trim(); if (t) { block.runs.push({ br: true }); push(block, t, {}, null); } }
 }
 async function odtTable(t, ctx) {
  const rows = [];
  const pending = [];
  const rowEls = [];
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
    if (cs) { const tp = X().kid(cs, 'table-cell-properties'); const b = tp && X().attr(tp, 'background-color'); if (b && b !== 'transparent') bg = X().toHex(b); }
    const cell = { colspan: +(X().attr(tc, 'number-columns-spanned') || 1), rowspan: +(X().attr(tc, 'number-rows-spanned') || 1), bg: bg && bg !== 'FFFFFF' ? bg : null, blocks: blocks.length ? blocks : [{ type: 'p', ps: {}, runs: [] }] };
    const crep = Math.min(+(X().attr(tc, 'number-columns-repeated') || 1), 64);
    for (let k = 0; k < crep; k++) row.push(k ? JSON.parse(JSON.stringify(cell)) : cell);
   }
   for (let k = 0; k < rep; k++) rows.push(k ? JSON.parse(JSON.stringify(row)) : row);
  }
  return { type: 'table', rows, bordered: true };
 }

 // ---- ODT write ----
 async function writeText(model) {
  const blocks = F().htmlToBlocks(model.html || '');
  const st = { text: new Map(), para: new Map(), media: [], auto: [] };
  const textStyle = r => {
   const props = [];
   if (r.b) props.push('fo:font-weight="bold" style:font-weight-asian="bold"');
   if (r.i) props.push('fo:font-style="italic" style:font-style-asian="italic"');
   if (r.u) props.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
   if (r.s) props.push('style:text-line-through-style="solid"');
   if (r.color) props.push(`fo:color="#${r.color}"`);
   if (r.bg) props.push(`fo:background-color="#${r.bg}"`);
   if (r.size) props.push(`fo:font-size="${r.size}pt" style:font-size-asian="${r.size}pt"`);
   if (r.font) props.push(`style:font-name="${e(r.font)}" style:font-name-asian="${e(r.font)}"`);
   if (r.sup) props.push('style:text-position="super 58%"');
   if (r.sub) props.push('style:text-position="sub 58%"');
   if (!props.length) return null;
   const key = props.join(' ');
   if (!st.text.has(key)) { const name = 'T' + (st.text.size + 1); st.text.set(key, name); st.auto.push(`<style:style style:name="${name}" style:family="text"><style:text-properties ${key}/></style:style>`); }
   return st.text.get(key);
  };
  const paraStyle = (ps, parent) => {
   const props = [];
   if (ps.align && ps.align !== 'left') props.push(`fo:text-align="${ps.align === 'right' ? 'end' : ps.align}"`);
   if (ps.indent) props.push(`fo:margin-left="${ps.indent.toFixed(1)}pt"`);
   if (ps.first) props.push(`fo:text-indent="${ps.first.toFixed(1)}pt"`);
   if (ps.line) props.push(`fo:line-height="${Math.round(ps.line * 100)}%"`);
   if (ps.shade) props.push(`fo:background-color="#${ps.shade}"`);
   if (ps.pageBreak) props.push('fo:break-before="page"');
   if (ps.after != null) props.push(`fo:margin-bottom="${ps.after.toFixed(1)}pt"`);
   if (!props.length) return parent;
   const key = parent + '|' + props.join(' ');
   if (!st.para.has(key)) { const name = 'P' + (st.para.size + 1); st.para.set(key, name); st.auto.push(`<style:style style:name="${name}" style:family="paragraph" style:parent-style-name="${parent}"><style:paragraph-properties ${props.join(' ')}/></style:style>`); }
   return st.para.get(key);
  };
  const runsXml = runs => runs.map(r => {
   if (r.br) return '<text:line-break/>';
   if (r.tab) return '<text:tab/>';
   if (r.image) {
    const p = X().parseDataUrl(r.image.src); if (!p) return '';
    const name = `Pictures/img${st.media.length + 1}.${p.ext}`; st.media.push({ name, bytes: p.bytes, mime: p.mime });
    const dims = root.WImgSize(p.bytes) || { w: 200, h: 150 };
    let w = r.image.w || dims.w, h = r.image.h || (r.image.w ? r.image.w * dims.h / dims.w : dims.h);
    if (w > 640) { h = h * 640 / w; w = 640; }
    return `<draw:frame draw:name="img${st.media.length}" text:anchor-type="as-char" svg:width="${(w * 0.75).toFixed(1)}pt" svg:height="${(h * 0.75).toFixed(1)}pt" draw:z-index="0"><draw:image xlink:href="${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`;
   }
   let t = e(r.text || '').replace(/ {2,}/g, m => ' <text:s text:c="' + (m.length - 1) + '"/>').replace(/\t/g, '<text:tab/>');
   const s = textStyle(r);
   if (s) t = `<text:span text:style-name="${s}">${t}</text:span>`;
   if (r.href) t = `<text:a xlink:type="simple" xlink:href="${e(r.href)}">${t}</text:a>`;
   return t;
  }).join('');
  const out = [];
  const listOpen = []; // stack of {ordered}
  const closeLists = d => { while (listOpen.length > d) { out.push('</text:list-item></text:list>'); listOpen.pop(); } };
  const emit = (b, inCell) => {
   if (b.type === 'pagebreak') { out.push(`<text:p text:style-name="${paraStyle({ pageBreak: true }, 'Standard')}"/>`); return; }
   if (b.type === 'hr') { out.push('<text:p text:style-name="Horizontal_20_Line"/>'); return; }
   if (b.type === 'table') { out.push(tableXml(b)); return; }
   const ps = b.ps || {};
   const parent = ps.title ? 'Title' : ps.subtitle ? 'Subtitle' : ps.heading ? 'Heading_20_' + ps.heading : ps.quote ? 'Quotations' : ps.code ? 'Preformatted_20_Text' : b.list ? 'List_20_Paragraph' : 'Standard';
   const sname = paraStyle(Object.assign({}, ps, { pageBreak: false }), parent);
   if (ps.pageBreak) out.push(`<text:p text:style-name="${paraStyle({ pageBreak: true }, 'Standard')}"/>`);
   const inner = runsXml(b.runs || []);
   if (b.list && !inCell) {
    const lvl = b.list.level || 0;
    if (listOpen.length > lvl + 1) closeLists(lvl + 1);
    if (listOpen.length === lvl + 1 && (listOpen[lvl].ordered !== b.list.ordered || listOpen[lvl].id !== b.list.id)) closeLists(lvl);
    if (listOpen.length === lvl + 1) out.push('</text:list-item><text:list-item>');
    while (listOpen.length < lvl + 1) {
     out.push(listOpen.length === 0 ? `<text:list text:style-name="${b.list.ordered ? 'LNum' : 'LBullet'}"><text:list-item>` : '<text:list><text:list-item>');
     listOpen.push({ ordered: b.list.ordered, id: b.list.id });
    }
    out.push(`<text:p text:style-name="${sname}">${inner}</text:p>`);
    return;
   }
   closeLists(0);
   if (ps.heading) out.push(`<text:h text:style-name="${sname}" text:outline-level="${ps.heading}">${inner}</text:h>`);
   else out.push(`<text:p text:style-name="${sname}">${inner}</text:p>`);
  };
  let tcount = 0;
  const tableXml = t => {
   const ncol = Math.max(1, ...t.rows.map(r => r.reduce((s, c) => s + (c.colspan || 1), 0)));
   const name = 'Table' + (++tcount);
   const save = out.length;
   const occ = [];
   const rows = t.rows.map((row, ri) => {
    occ[ri] = occ[ri] || [];
    let col = 0; const cells = [];
    const pushCovered = () => { while (occ[ri][col]) { cells.push('<table:covered-table-cell/>'); col++; } };
    for (const c of row) {
     pushCovered();
     const blocksSaved = out.length;
     (c.blocks || []).forEach(b => emit(b, true));
     closeLists(0);
     const content = out.splice(blocksSaved).join('') || '<text:p/>';
     const bgStyle = c.bg ? (() => { const n = name + 'C' + ri + '_' + col; st.auto.push(`<style:style style:name="${n}" style:family="table-cell"><style:table-cell-properties fo:background-color="#${c.bg}" fo:border="0.5pt solid #000000" fo:padding="0.1cm"/></style:style>`); return n; })() : name + 'Cell';
     cells.push(`<table:table-cell table:style-name="${bgStyle}" office:value-type="string"${c.colspan > 1 ? ` table:number-columns-spanned="${c.colspan}"` : ''}${c.rowspan > 1 ? ` table:number-rows-spanned="${c.rowspan}"` : ''}>${content}</table:table-cell>`);
     for (let k = 1; k < (c.colspan || 1); k++) cells.push('<table:covered-table-cell/>');
     for (let r2 = 1; r2 < (c.rowspan || 1); r2++) { occ[ri + r2] = occ[ri + r2] || []; for (let k = 0; k < (c.colspan || 1); k++) occ[ri + r2][col + k] = 1; }
     col += c.colspan || 1;
    }
    pushCovered();
    while (col < ncol) { cells.push('<table:table-cell/>'); col++; }
    return '<table:table-row>' + cells.join('') + '</table:table-row>';
   });
   out.length = save;
   st.auto.push(`<style:style style:name="${name}" style:family="table"><style:table-properties style:width="16cm" table:align="margins"/></style:style><style:style style:name="${name}Cell" style:family="table-cell"><style:table-cell-properties fo:padding="0.1cm" fo:border="${t.bordered === false ? 'none' : '0.5pt solid #000000'}"/></style:style>`);
   return `<table:table table:name="${name}" table:style-name="${name}"><table:table-column table:number-columns-repeated="${ncol}"/>${rows.join('')}</table:table>`;
  };
  for (const b of blocks) emit(b, false);
  closeLists(0);
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}><office:font-face-decls><style:font-face style:name="Malgun Gothic" svg:font-family="'Malgun Gothic'"/></office:font-face-decls><office:automatic-styles>${st.auto.join('')}<text:list-style style:name="LBullet">${Array.from({ length: 10 }, (_, i) => `<text:list-level-style-bullet text:level="${i + 1}" text:bullet-char="${['•', '◦', '▪'][i % 3]}"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${(0.635 * (i + 1)).toFixed(3)}cm" fo:text-indent="-0.635cm" fo:margin-left="${(0.635 * (i + 1)).toFixed(3)}cm"/></style:list-level-properties></text:list-level-style-bullet>`).join('')}</text:list-style><text:list-style style:name="LNum">${Array.from({ length: 10 }, (_, i) => `<text:list-level-style-number text:level="${i + 1}" style:num-suffix="." style:num-format="${['1', 'a', 'i'][i % 3]}"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${(0.635 * (i + 1)).toFixed(3)}cm" fo:text-indent="-0.635cm" fo:margin-left="${(0.635 * (i + 1)).toFixed(3)}cm"/></style:list-level-properties></text:list-level-style-number>`).join('')}</text:list-style></office:automatic-styles><office:body><office:text>${out.join('')}</office:text></office:body></office:document-content>`;
  const heading = (n, size) => `<style:style style:name="Heading_20_${n}" style:display-name="Heading ${n}" style:family="paragraph" style:parent-style-name="Standard" style:next-style-name="Standard" style:default-outline-level="${n}"><style:paragraph-properties fo:margin-top="${n < 3 ? 0.42 : 0.35}cm" fo:margin-bottom="0.21cm" fo:keep-with-next="always"/><style:text-properties fo:font-size="${size}pt" fo:font-weight="bold" style:font-size-asian="${size}pt" style:font-weight-asian="bold"/></style:style>`;
  const page = Object.assign({ w: 595.3, h: 841.9, margin: { t: 72, r: 72, b: 72, l: 72 } }, model.page || {});
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS}><office:font-face-decls><style:font-face style:name="Malgun Gothic" svg:font-family="'Malgun Gothic'"/></office:font-face-decls><office:styles><style:default-style style:family="paragraph"><style:paragraph-properties fo:margin-bottom="0.21cm" fo:line-height="115%"/><style:text-properties style:font-name="Malgun Gothic" style:font-name-asian="Malgun Gothic" fo:font-size="11pt" style:font-size-asian="11pt" fo:language="ko" fo:country="KR"/></style:default-style><style:style style:name="Standard" style:family="paragraph" style:class="text"/><style:style style:name="Title" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="26pt" style:font-size-asian="26pt"/></style:style><style:style style:name="Subtitle" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties fo:font-size="15pt" fo:color="#666666" style:font-size-asian="15pt"/></style:style>${heading(1, 20)}${heading(2, 16)}${heading(3, 14)}${heading(4, 12)}${heading(5, 11)}${heading(6, 11)}<style:style style:name="Quotations" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-left="1cm"/><style:text-properties fo:color="#444746"/></style:style><style:style style:name="Preformatted_20_Text" style:display-name="Preformatted Text" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0cm" fo:background-color="#F1F3F4"/><style:text-properties style:font-name="Consolas" fo:font-family="Consolas" fo:font-size="10pt"/></style:style><style:style style:name="List_20_Paragraph" style:display-name="List Paragraph" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0cm"/></style:style><style:style style:name="Horizontal_20_Line" style:display-name="Horizontal Line" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:border-bottom="0.5pt solid #C4C7C5" fo:padding="0cm"/></style:style></office:styles><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="${page.w.toFixed(1)}pt" fo:page-height="${page.h.toFixed(1)}pt" fo:margin-top="${page.margin.t}pt" fo:margin-bottom="${page.margin.b}pt" fo:margin-left="${page.margin.l}pt" fo:margin-right="${page.margin.r}pt" style:print-orientation="${page.w > page.h ? 'landscape' : 'portrait'}"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"/></office:master-styles></office:document-styles>`;
  return pack('application/vnd.oasis.opendocument.text', content, styles, st.media);
 }

 function meta() { return `<?xml version="1.0" encoding="UTF-8"?><office:document-meta ${NS}><office:meta><meta:generator>Workspace</meta:generator><meta:creation-date>${new Date().toISOString().replace(/\.\d+Z$/, '')}</meta:creation-date></office:meta></office:document-meta>`; }
 function pack(mime, content, styles, media) {
  const manifest = `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${mime}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>${media.map(m => `<manifest:file-entry manifest:full-path="${m.name}" manifest:media-type="${m.mime}"/>`).join('')}</manifest:manifest>`;
  return root.WZip.writeZip([
   { name: 'mimetype', data: mime, store: true },
   { name: 'content.xml', data: content },
   { name: 'styles.xml', data: styles },
   { name: 'meta.xml', data: meta() },
   { name: 'META-INF/manifest.xml', data: manifest }
  ].concat(media.map(m => ({ name: m.name, data: m.bytes, store: true }))));
 }

 // ================= ODS =================
 function odfFormulaToExcel(f) {
  if (!f) return f;
  let s = f.replace(/^(of|oooc|msoxl):/, '');
  if (s[0] !== '=') s = '=' + s;
  s = s.replace(/\[\$?'?([^\].']*)'?\.(\$?[A-Z]+\$?\d+)(?::\$?'?([^\].']*)'?\.(\$?[A-Z]+\$?\d+))?\]/g, (m, sh, a, sh2, b) => {
   const prefix = sh ? (/[^\wㄱ-힝]/.test(sh) ? `'${sh.replace(/'/g, "''")}'!` : sh + '!') : '';
   return prefix + a + (b ? ':' + b : '');
  });
  s = s.replace(/\[\.(\$?[A-Z]+\$?\d+)(?::\.(\$?[A-Z]+\$?\d+))?\]/g, (m, a, b) => a + (b ? ':' + b : ''));
  // separators: ; → , outside strings
  let out = '', q = false;
  for (const ch of s) { if (ch === '"') q = !q; out += (!q && ch === ';') ? ',' : ch; }
  return out;
 }
 function excelFormulaToOdf(f) {
  let out = '', q = false;
  const body = f.slice(1);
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
   out += ch === ',' ? ';' : ch; i++;
  }
  return 'of:=' + out;
 }
 async function readSheet(bytes) {
  const pkg = await openPkg(bytes);
  const st = collectStyles(pkg);
  const ss = X().path(pkg.content, 'body', 'spreadsheet');
  const sheets = [];
  for (const t of X().kids(ss, 'table')) {
   const cells = {}, cols = {}, merges = [];
   let r = 0, colIdx = 0;
   for (const col of X().all(t, 'table-column')) {
    const rep = Math.min(+(X().attr(col, 'number-columns-repeated') || 1), 1024);
    const cs = st.map['table-column:' + X().attr(col, 'style-name')];
    const w = cs && PT(X().attr(X().kid(cs, 'table-column-properties'), 'column-width'));
    for (let k = 0; k < rep && colIdx < 300; k++, colIdx++) if (w && Math.abs(w / 0.75 - 85) > 4) cols[FM().colName(colIdx)] = Math.round(w / 0.75);
   }
   const rowEls = [];
   const collect = el => { for (const c of X().kids(el)) { const n = X().ln(c); if (n === 'table-row') rowEls.push(c); else if (/^table-(header-rows|rows|row-group)$/.test(n)) collect(c); } };
   collect(t);
   for (const tr of rowEls) {
    const rrep = +(X().attr(tr, 'number-rows-repeated') || 1);
    const hasContent = X().kids(tr).some(c => X().kids(c).length || X().attr(c, 'value-type'));
    const times = hasContent ? Math.min(rrep, 1000) : 1;
    for (let k = 0; k < times; k++) {
     let c = 0;
     for (const tc of X().kids(tr)) {
      const n = X().ln(tc);
      const crep = +(X().attr(tc, 'number-columns-repeated') || 1);
      if (n !== 'table-cell' && n !== 'covered-table-cell') continue;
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
        if (formula) { cell.v = odfFormulaToExcel(formula); if (v != null) cell.c = v; }
        else if (v != null && v !== '') cell.v = v;
        const style = cellStyle(st, X().attr(tc, 'style-name'));
        if (vt === 'percentage') (style.s = style.s || {}).fmt = '0%';
        if (vt === 'date') (style.s = style.s || {}).fmt = 'yyyy-mm-dd';
        if (style.s) cell.s = style.s;
        if (cell.v != null || cell.s) cells[a] = cell;
        const cs = +(X().attr(tc, 'number-columns-spanned') || 1), rs = +(X().attr(tc, 'number-rows-spanned') || 1);
        if (cs > 1 || rs > 1) merges.push(a + ':' + FM().addr(r + rs - 1, c + q + cs - 1));
       }
      }
      c += crep;
     }
     r++;
    }
    if (!hasContent && rrep > 1) r += rrep - 1;
   }
   sheets.push({ name: X().attr(t, 'name') || '시트' + (sheets.length + 1), cells, cols, merges });
  }
  if (!sheets.length) sheets.push({ name: '시트1', cells: {} });
  return { kind: 'sheets', sheets, active: 0 };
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
  if (t.b) o.b = 1; if (t.i) o.i = 1; if (t.u) o.u = 1; if (t.color && t.color !== '000000') o.color = t.color;
  const cp = X().kid(s, 'table-cell-properties');
  const bg = cp && X().attr(cp, 'background-color'); if (bg && bg !== 'transparent') { const h = X().toHex(bg); if (h && h !== 'FFFFFF') o.bg = h; }
  const pp = X().kid(s, 'paragraph-properties');
  const al = pp && X().attr(pp, 'text-align'); if (al) o.align = al === 'center' ? 'center' : al === 'end' ? 'right' : al === 'start' ? 'left' : al;
  return Object.keys(o).length ? { s: o } : {};
 }
 async function writeSheet(model) {
  const book = new (FM().Book)(model.sheets);
  const auto = [], styleKey = new Map();
  const styleOf = s => {
   if (!s) return null;
   const tp = [], cp = [], pp = [];
   if (s.b) tp.push('fo:font-weight="bold"'); if (s.i) tp.push('fo:font-style="italic"'); if (s.u) tp.push('style:text-underline-style="solid"');
   if (s.color) tp.push(`fo:color="#${s.color}"`); if (s.size) tp.push(`fo:font-size="${s.size}pt"`);
   if (s.bg) cp.push(`fo:background-color="#${s.bg}"`);
   if (s.wrap) cp.push('fo:wrap-option="wrap"');
   if (s.border) cp.push('fo:border="0.5pt solid #000000"');
   if (s.align) pp.push(`fo:text-align="${s.align === 'right' ? 'end' : s.align === 'left' ? 'start' : 'center'}"`);
   const key = tp.join(' ') + '|' + cp.join(' ') + '|' + pp.join(' ');
   if (key === '||') return null;
   if (!styleKey.has(key)) { const n = 'ce' + (styleKey.size + 1); styleKey.set(key, n); auto.push(`<style:style style:name="${n}" style:family="table-cell" style:parent-style-name="Default">${cp.length ? `<style:table-cell-properties ${cp.join(' ')}/>` : ''}${pp.length ? `<style:paragraph-properties ${pp.join(' ')}/>` : ''}${tp.length ? `<style:text-properties ${tp.join(' ')}/>` : ''}</style:style>`); }
   return styleKey.get(key);
  };
  const colStyles = new Map();
  const tables = model.sheets.map((sh, si) => {
   let maxR = -1, maxC = -1;
   for (const a in sh.cells) { const p = FM().parseAddr(a); if (p) { maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c); } }
   const merged = {}, covered = new Set();
   for (const m of sh.merges || []) { const [a, b] = m.split(':'); const p = FM().parseAddr(a), q = FM().parseAddr(b || a); if (!p || !q) continue; merged[FM().addr(p.r, p.c)] = [q.c - p.c + 1, q.r - p.r + 1]; for (let r = p.r; r <= q.r; r++) for (let c = p.c; c <= q.c; c++) if (r !== p.r || c !== p.c) covered.add(FM().addr(r, c)); maxR = Math.max(maxR, q.r); maxC = Math.max(maxC, q.c); }
   const cols = [];
   for (let c = 0; c <= Math.max(0, maxC); c++) {
    const w = sh.cols && sh.cols[FM().colName(c)];
    if (w != null) { const key = 'co' + w; if (!colStyles.has(key)) { colStyles.set(key, true); auto.push(`<style:style style:name="${key}" style:family="table-column"><style:table-column-properties style:column-width="${(w * 0.75).toFixed(1)}pt"/></style:style>`); } cols.push(`<table:table-column table:style-name="${key}"/>`); }
    else cols.push('<table:table-column/>');
   }
   const rows = [];
   for (let r = 0; r <= maxR; r++) {
    const cells = [];
    for (let c = 0; c <= maxC; c++) {
     const a = FM().addr(r, c);
     if (covered.has(a)) { cells.push('<table:covered-table-cell/>'); continue; }
     const cell = sh.cells[a];
     const span = merged[a] ? ` table:number-columns-spanned="${merged[a][0]}" table:number-rows-spanned="${merged[a][1]}"` : '';
     if (!cell) { cells.push(`<table:table-cell${span}/>`); continue; }
     const sn = styleOf(cell.s);
     const sa = sn ? ` table:style-name="${sn}"` : '';
     let v = cell.v;
     if (typeof v === 'string' && v[0] === '=' && v.length > 1) {
      const val = book.value(si, a);
      const f = ` table:formula="${e(excelFormulaToOdf(v))}"`;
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
    rows.push('<table:table-row>' + cells.join('') + '</table:table-row>');
   }
   if (!rows.length) rows.push('<table:table-row><table:table-cell/></table:table-row>');
   return `<table:table table:name="${e(sh.name || '시트' + (si + 1))}">${cols.join('')}${rows.join('')}</table:table>`;
  });
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}><office:automatic-styles>${auto.join('')}</office:automatic-styles><office:body><office:spreadsheet>${tables.join('')}</office:spreadsheet></office:body></office:document-content>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS}><office:styles><style:default-style style:family="table-cell"><style:text-properties style:font-name="Malgun Gothic" fo:font-size="10pt"/></style:default-style><style:style style:name="Default" style:family="table-cell"/></office:styles></office:document-styles>`;
  return pack('application/vnd.oasis.opendocument.spreadsheet', content, styles, []);
 }

 // ================= ODP =================
 async function readSlides(bytes) {
  const pkg = await openPkg(bytes);
  const st = collectStyles(pkg);
  const pres = X().path(pkg.content, 'body', 'presentation');
  let size = { w: 960, h: 540 };
  if (pkg.styles) { const pl = X().all(pkg.styles, 'page-layout-properties')[0]; if (pl) { const w = PT(X().attr(pl, 'page-width')), h = PT(X().attr(pl, 'page-height')); if (w && h) size = { w: Math.round(w / 0.75), h: Math.round(h / 0.75) }; } }
  const px = v => { const p = PT(v); return p == null ? 0 : p / 0.75; };
  const slides = [];
  const ctx = { pkg, st, media: {} };
  for (const page of X().kids(pres, 'page')) {
   const s = { id: 'p' + slides.length, bg: 'FFFFFF', notes: '', items: [] };
   const ps = st.map['drawing-page:' + X().attr(page, 'style-name')];
   if (ps) { const dp = X().kid(ps, 'drawing-page-properties'); const fc = dp && X().attr(dp, 'fill-color'); if (fc && X().attr(dp, 'fill') !== 'none') s.bg = X().toHex(fc) || 'FFFFFF'; }
   for (const el of X().kids(page)) {
    const n = X().ln(el);
    if (n === 'notes') { s.notes = X().all(el, 'p').map(p => p.textContent).join('\n').trim(); continue; }
    if (!/^(frame|rect|ellipse|custom-shape|line|polygon|g)$/.test(n)) continue;
    const item = { id: 'e' + Math.random().toString(36).slice(2, 8), x: px(X().attr(el, 'x')), y: px(X().attr(el, 'y')), w: px(X().attr(el, 'width')), h: px(X().attr(el, 'height')) };
    if (n === 'line') { const x1 = px(X().attr(el, 'x1')), y1 = px(X().attr(el, 'y1')), x2 = px(X().attr(el, 'x2')), y2 = px(X().attr(el, 'y2')); s.items.push(Object.assign(item, { type: 'shape', shape: 'line', x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1) || 1, h: Math.abs(y2 - y1) || 1, stroke: '000000' })); continue; }
    const gs = st.map['graphic:' + X().attr(el, 'style-name')];
    const gp = gs && X().kid(gs, 'graphic-properties');
    const fill = gp && X().attr(gp, 'fill') !== 'none' && X().attr(gp, 'fill-color') ? X().toHex(X().attr(gp, 'fill-color')) : null;
    const stroke = gp && X().attr(gp, 'stroke') && X().attr(gp, 'stroke') !== 'none' ? (X().toHex(X().attr(gp, 'stroke-color') || '#000000')) : null;
    if (n === 'frame') {
     const img = X().kid(el, 'image');
     if (img && !X().kid(el, 'text-box')) {
      const href = X().attr(img, 'href');
      if (href && pkg.zip) { const b = await pkg.zip.bytes(href); if (b && !/\.(wmf|emf|svm)$/i.test(href)) s.items.push(Object.assign(item, { type: 'image', src: X().dataUrl(b, href) })); }
      continue;
     }
     const tb = X().kid(el, 'text-box') || el;
     const html = await odpHtml(tb, ctx);
     if (html) s.items.push(Object.assign(item, { type: 'text', html }));
     continue;
    }
    const geo = X().kid(el, 'enhanced-geometry');
    const type = n === 'ellipse' ? 'ellipse' : geo ? ({ ellipse: 'ellipse', 'round-rectangle': 'roundRect', 'isosceles-triangle': 'triangle', diamond: 'diamond', 'right-arrow': 'arrow', 'star5': 'star', hexagon: 'hexagon' }[X().attr(geo, 'type')] || 'rect') : 'rect';
    s.items.push(Object.assign(item, { type: 'shape', shape: type, fill: fill || '', stroke: stroke || '', html: await odpHtml(el, ctx) }));
   }
   slides.push(s);
  }
  if (!slides.length) slides.push({ id: 'p0', bg: 'FFFFFF', items: [] });
  return { kind: 'slides', size, slides, active: 0 };
 }
 async function odpHtml(el, ctx) {
  const blocks = [];
  for (const c of X().kids(el)) {
   const n = X().ln(c);
   if (n === 'p' || n === 'h') await odtPara(c, blocks, ctx, null, 0);
   else if (n === 'list') await odtList(c, blocks, ctx, null);
  }
  const html = F().blocksToHtml(blocks);
  return F().blocksToText(blocks).trim() ? html : '';
 }
 async function writeSlides(model) {
  const size = model.size || { w: 960, h: 540 };
  const pt = v => ((+v || 0) * 0.75).toFixed(2) + 'pt';
  const auto = [], media = [];
  let gs = 0;
  const pages = (model.slides || []).map((s, i) => {
   const dp = `dp${i + 1}`;
   auto.push(`<style:style style:name="${dp}" style:family="drawing-page"><style:drawing-page-properties draw:fill="solid" draw:fill-color="#${s.bg || 'FFFFFF'}" presentation:background-visible="true" presentation:background-objects-visible="true"/></style:style>`);
   const items = (s.items || []).map(it => {
    const geo = `svg:x="${pt(it.x)}" svg:y="${pt(it.y)}" svg:width="${pt(it.w)}" svg:height="${pt(it.h)}"`;
    if (it.type === 'image') {
     const p = X().parseDataUrl(it.src); if (!p) return '';
     const name = `Pictures/s${i + 1}_${media.length + 1}.${p.ext}`; media.push({ name, bytes: p.bytes, mime: p.mime });
     return `<draw:frame draw:layer="layout" ${geo}><draw:image xlink:href="${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"><text:p/></draw:image></draw:frame>`;
    }
    const gname = 'gr' + (++gs);
    const fill = it.type === 'shape' && it.fill ? `draw:fill="solid" draw:fill-color="#${it.fill}"` : 'draw:fill="none"';
    const stroke = it.stroke ? `draw:stroke="solid" svg:stroke-color="#${it.stroke}" svg:stroke-width="1.5pt"` : (it.shape === 'line' ? 'draw:stroke="solid" svg:stroke-color="#000000"' : 'draw:stroke="none"');
    const va = it.valign === 'middle' || it.type === 'shape' ? 'middle' : it.valign === 'bottom' ? 'bottom' : 'top';
    auto.push(`<style:style style:name="${gname}" style:family="graphic"><style:graphic-properties ${fill} ${stroke} draw:textarea-vertical-align="${va}" draw:auto-grow-height="false" fo:padding-top="0.1cm" fo:padding-left="0.25cm" fo:padding-right="0.25cm"/></style:style>`);
    const paras = odpParas(it.html || '', auto);
    if (it.type === 'shape') {
     if (it.shape === 'line') return `<draw:line draw:style-name="${gname}" svg:x1="${pt(it.x)}" svg:y1="${pt(it.y)}" svg:x2="${pt(it.x + it.w)}" svg:y2="${pt(it.y + it.h)}"><text:p/></draw:line>`;
     const t = { rect: 'rectangle', roundRect: 'round-rectangle', ellipse: 'ellipse', triangle: 'isosceles-triangle', diamond: 'diamond', arrow: 'right-arrow', star: 'star5', hexagon: 'hexagon' }[it.shape] || 'rectangle';
     return `<draw:custom-shape draw:style-name="${gname}" ${geo}>${paras}<draw:enhanced-geometry svg:viewBox="0 0 21600 21600" draw:type="${t}"/></draw:custom-shape>`;
    }
    return `<draw:frame draw:style-name="${gname}" draw:layer="layout" ${geo}><draw:text-box>${paras || '<text:p/>'}</draw:text-box></draw:frame>`;
   }).join('');
   const notes = s.notes ? `<presentation:notes><draw:frame presentation:class="notes" svg:x="2cm" svg:y="14cm" svg:width="17cm" svg:height="10cm"><draw:text-box>${String(s.notes).split('\n').map(l => `<text:p>${e(l)}</text:p>`).join('')}</draw:text-box></draw:frame></presentation:notes>` : '';
   return `<draw:page draw:name="page${i + 1}" draw:style-name="${dp}" draw:master-page-name="Default">${items}${notes}</draw:page>`;
  });
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}><office:automatic-styles>${auto.join('')}</office:automatic-styles><office:body><office:presentation>${pages.join('')}</office:presentation></office:body></office:document-content>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS}><office:styles><style:default-style style:family="graphic"><style:text-properties style:font-name="Malgun Gothic" style:font-name-asian="Malgun Gothic" fo:font-size="18pt" style:font-size-asian="18pt"/></style:default-style></office:styles><office:automatic-styles><style:page-layout style:name="PM1"><style:page-layout-properties fo:margin-top="0cm" fo:margin-bottom="0cm" fo:margin-left="0cm" fo:margin-right="0cm" fo:page-width="${pt(size.w)}" fo:page-height="${pt(size.h)}" style:print-orientation="landscape"/></style:page-layout></office:automatic-styles><office:master-styles><style:master-page style:name="Default" style:page-layout-name="PM1"/></office:master-styles></office:document-styles>`;
  return pack('application/vnd.oasis.opendocument.presentation', content, styles, media);
 }
 function odpParas(html, auto) {
  const blocks = F().htmlToBlocks(html);
  const out = [];
  for (const b of blocks) {
   if (b.type !== 'p') { if (b.type === 'table') b.rows.forEach(r => out.push(`<text:p>${e(r.map(c => F().blocksToText(c.blocks || [])).join('    '))}</text:p>`)); continue; }
   const ps = b.ps || {};
   let pstyle = '';
   if (ps.align && ps.align !== 'left') { const n = 'P' + auto.length; auto.push(`<style:style style:name="${n}" style:family="paragraph"><style:paragraph-properties fo:text-align="${ps.align === 'right' ? 'end' : ps.align}"/></style:style>`); pstyle = ` text:style-name="${n}"`; }
   const runs = (b.runs || []).map(r => {
    if (r.br) return '<text:line-break/>';
    if (r.image || r.tab) return '';
    const tp = [];
    if (r.b) tp.push('fo:font-weight="bold"'); if (r.i) tp.push('fo:font-style="italic"'); if (r.u) tp.push('style:text-underline-style="solid"');
    if (r.color) tp.push(`fo:color="#${r.color}"`); if (r.size) tp.push(`fo:font-size="${r.size}pt" style:font-size-asian="${r.size}pt"`);
    if (r.font) tp.push(`style:font-name="${e(r.font)}" fo:font-family="${e(r.font)}"`);
    const t = e(r.text || '');
    if (!tp.length) return t;
    const n = 'T' + auto.length; auto.push(`<style:style style:name="${n}" style:family="text"><style:text-properties ${tp.join(' ')}/></style:style>`);
    return `<text:span text:style-name="${n}">${t}</text:span>`;
   }).join('');
   if (b.list) out.push(`<text:list><text:list-item><text:p${pstyle}>${runs}</text:p></text:list-item></text:list>`);
   else out.push(`<text:p${pstyle}>${runs}</text:p>`);
  }
  return out.join('');
 }

 root.WOdf = { readText, writeText, readSheet, writeSheet, readSlides, writeSlides, odfFormulaToExcel, excelFormulaToOdf };
})(typeof window !== 'undefined' ? window : globalThis);
