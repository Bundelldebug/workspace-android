// DOCX ⇄ neutral rich-text model.
(function (root) {
 'use strict';
 const X = () => root.WXml;
 const Z = () => root.WZip;
 const F = () => root.WFlow;
 const EMU_PX = 9525;
 const HL = { yellow: 'FFFF00', green: '00FF00', cyan: '00FFFF', magenta: 'FF00FF', blue: '0000FF', red: 'FF0000', darkBlue: '000080', darkCyan: '008080', darkGreen: '008000', darkMagenta: '800080', darkRed: '800000', darkYellow: '808000', darkGray: '808080', lightGray: 'C0C0C0', black: '000000', white: 'FFFFFF' };

 // ================= IMPORT =================
 async function read(bytes) {
  const zip = Z().readZip(bytes);
  let mainPath = 'word/document.xml';
  const rootRels = X().relsMap(await zip.text('_rels/.rels'), '');
  for (const id in rootRels) if (rootRels[id].type === 'officeDocument') mainPath = rootRels[id].target;
  const docXml = await zip.text(mainPath);
  if (!docXml) throw new Error(WT('Word 문서 본문(document.xml)이 없습니다.'));
  const base = mainPath.replace(/\/[^/]*$/, '');
  const relPath = base + '/_rels/' + mainPath.replace(/^.*\//, '') + '.rels';
  const rels = X().relsMap(await zip.text(relPath), base);
  const ctx = { zip, rels, base, styles: await readStyles(zip, base), numbering: await readNumbering(zip, base), media: {}, listIds: {}, activeCm: null, footnotes: [], comments: [] };
  const doc = X().parse(docXml);
  const body = X().path(doc.documentElement, 'body');
  const blocks = [];
  await bodyBlocks(body, blocks, ctx);
  const sect = X().kid(body, 'sectPr') || X().all(body, 'sectPr').pop();
  const page = readPage(sect);
  // header / footer (default + first page)
  if (sect) {
   if (X().kid(sect, 'titlePg')) page.diffFirst = true;
   const colsEl = X().kid(sect, 'cols');
   if (colsEl && +X().attr(colsEl, 'num') > 1) page.cols = Math.min(4, +X().attr(colsEl, 'num'));
   for (const kind of ['header', 'footer']) {
    const refs = X().kids(sect, kind + 'Reference');
    const defRef = refs.find(r => (X().attr(r, 'type') || 'default') === 'default') || refs[0];
    const firstRef = refs.find(r => X().attr(r, 'type') === 'first');
    for (const [ref, key] of [[defRef, kind], [firstRef, kind + 'First']]) {
     const rel = ref && rels[X().rid(ref)];
     if (!rel) continue;
     const xml = await zip.text(rel.target);
     if (!xml) continue;
     const hrels = X().relsMap(await zip.text(rel.target.replace(/([^/]*)$/, '_rels/$1.rels')), base);
     const hb = [];
     await bodyBlocks(X().parse(xml).documentElement, hb, Object.assign({}, ctx, { rels: hrels, hf: true }));
     const html = F().blocksToHtml(hb);
     if (F().blocksToText(hb).trim()) page[key] = html;
    }
   }
  }
  // footnotes
  const fnXml = await zip.text(base + '/footnotes.xml');
  if (fnXml) {
   const fnRels = X().relsMap(await zip.text(base + '/_rels/footnotes.xml.rels'), base);
   const fd = X().parse(fnXml).documentElement;
   for (const fn of X().kids(fd, 'footnote')) {
    const id = X().attr(fn, 'id');
    const type = X().attr(fn, 'type');
    if (type === 'separator' || type === 'continuationSeparator' || +id <= 0) continue;
    const fb = [];
    await bodyBlocks(fn, fb, Object.assign({}, ctx, { rels: fnRels, inFootnote: true }));
    if (fb[0] && fb[0].type === 'p' && fb[0].runs && fb[0].runs[0] && fb[0].runs[0].text != null && fb[0].runs[0].text.startsWith(' ')) {
     const firstRun = fb[0].runs[0];
     firstRun.text = firstRun.text.slice(1);
     if (!firstRun.text) fb[0].runs.shift();
    }
    ctx.footnotes.push({ id, html: F().blocksToHtml(fb) });
   }
  }
  // comments
  const cmXml = await zip.text(base + '/comments.xml');
  if (cmXml) {
   const cd = X().parse(cmXml).documentElement;
   for (const cm of X().kids(cd, 'comment')) {
    const id = X().attr(cm, 'id');
    const author = X().attr(cm, 'author') || WT('작성자');
    const date = X().attr(cm, 'date') || '';
    const cb = [];
    await bodyBlocks(cm, cb, ctx);
    ctx.comments.push({ id, author, date, text: F().blocksToText(cb).trim() });
   }
  }
  // watermark metadata (optional, lossless round-trip)
  const wmM = /<!--ws-wm:([^>]+)-->/.exec(docXml);
  if (wmM) { try { page.watermark = JSON.parse(decodeURIComponent(wmM[1])); } catch (_) {} }
  const model = { kind: 'docs', html: F().blocksToHtml(F().checklists(blocks)), page };
  if (ctx.footnotes.length) model.footnotes = ctx.footnotes;
  if (ctx.comments.length) model.comments = ctx.comments;
  return model;
 }

 function readPage(sect) {
  const page = root.WPaper.page();
  if (!sect) return page;
  const sz = X().kid(sect, 'pgSz'), mar = X().kid(sect, 'pgMar');
  if (sz) { page.w = (+X().attr(sz, 'w') || root.WPaper.PT.A4.w * 20) / 20; page.h = (+X().attr(sz, 'h') || root.WPaper.PT.A4.h * 20) / 20; if (X().attr(sz, 'orient') === 'landscape' && page.w < page.h) [page.w, page.h] = [page.h, page.w]; }
  if (mar) page.margin = { t: (+X().attr(mar, 'top') || 1440) / 20, r: (+X().attr(mar, 'right') || 1440) / 20, b: (+X().attr(mar, 'bottom') || 1440) / 20, l: (+X().attr(mar, 'left') || 1440) / 20 };
  return page;
 }

 // what Word and LibreOffice (also its Korean version) call these styles
 const QUOTE_NAMES = ['quote', 'intense quote', 'block quotation', 'quotations', '인용구'], CODE_NAMES = ['code', 'html preformatted', 'preformatted text', '사전 서식 지정된 텍스트'];
 const DEFAULT_LINE = String(Math.round(root.WPaper.lineOut(0) * 240)), OLD_LINE = '277'; // Word counts lines in 240ths
 async function readStyles(zip, base) {
  const map = {}; let defaults = {};
  const xml = await zip.text(base + '/styles.xml');
  if (!xml) return { map, defaults, para: { line: 1 } };
  const doc = X().parse(xml);
  const dd = X().path(doc.documentElement, 'docDefaults', 'rPrDefault', 'rPr');
  if (dd) defaults = runProps(dd, {});
  const pd = X().path(doc.documentElement, 'docDefaults', 'pPrDefault', 'pPr'), sp = X().kid(pd, 'spacing'), old = sp && ['120 276', '0 ' + OLD_LINE].includes(X().attr(sp, 'after') + ' ' + X().attr(sp, 'line')); // files of ours from before lines were counted by font
  const para = pd && !old ? paraProps(pd, null, {}) : {}; if (!old && !para.line) para.line = 1; if (para.after === 0) delete para.after;
  for (const s of X().kids(doc.documentElement, 'style')) {
   const id = X().attr(s, 'styleId');
   const name = (X().attr(X().kid(s, 'name'), 'val') || '').toLowerCase();
   const ppr = X().kid(s, 'pPr');
   const outline = ppr && X().kid(ppr, 'outlineLvl');
   let heading = null;
   const m = /^heading\s*([1-9])$/.exec(name);
   if (m) heading = +m[1]; else if (outline) heading = (+X().attr(outline, 'val')) + 1;
   if (heading > 6) heading = 6;
   map[id] = {
    type: X().attr(s, 'type'), name, heading, basedOn: X().attr(X().kid(s, 'basedOn'), 'val'),
    title: name === 'title', subtitle: name === 'subtitle', code: CODE_NAMES.includes(name), tight: !!(ppr && X().kid(ppr, 'contextualSpacing')), quote: QUOTE_NAMES.includes(name),
    rpr: X().kid(s, 'rPr'), ppr,
    numPr: ppr && X().kid(ppr, 'numPr')
   };
  }
  return { map, defaults, para, old };
 }

 function styleChain(styles, id) {
  const chain = [];
  let cur = styles.map[id], guard = 0;
  while (cur && guard++ < 12) { chain.unshift(cur); cur = styles.map[cur.basedOn]; }
  return chain;
 }

 async function readNumbering(zip, base) {
  const xml = await zip.text(base + '/numbering.xml');
  const abs = {}, nums = {}, starts = {};
  if (!xml) return { abs, nums };
  const doc = X().parse(xml);
  for (const a of X().kids(doc.documentElement, 'abstractNum')) {
   const levels = {};
   for (const l of X().kids(a, 'lvl')) levels[X().attr(l, 'ilvl')] = { fmt: X().attr(X().kid(l, 'numFmt'), 'val') || 'decimal', start: +X().attr(X().kid(l, 'start'), 'val') || 1, text: X().attr(X().kid(l, 'lvlText'), 'val') };
   abs[X().attr(a, 'abstractNumId')] = levels;
  }
  for (const n of X().kids(doc.documentElement, 'num')) {
   nums[X().attr(n, 'numId')] = X().attr(X().kid(n, 'abstractNumId'), 'val');
   for (const o of X().kids(n, 'lvlOverride')) { const s = X().kid(o, 'startOverride'); if (s) starts[X().attr(n, 'numId') + ':' + X().attr(o, 'ilvl')] = +X().attr(s, 'val') || 1; }
  }
  return { abs, nums, starts };
 }

 async function bodyBlocks(el, out, ctx) {
  for (const c of X().kids(el)) {
   const n = X().ln(c);
   if (n === 'p' && X().attr(c, 'rsidR') === '00B0C0D1' && !X().kids(c).length) continue; // our own gap between two tables
   if (n === 'p') await para(c, out, ctx);
   else if (n === 'tbl') out.push(await table(c, ctx));
   else if (n === 'sdt') { const content = X().kid(c, 'sdtContent'); if (content) await bodyBlocks(content, out, ctx); }
   else if (n === 'customXml' || n === 'ins' || n === 'smartTag') await bodyBlocks(c, out, ctx);
   else if (n === 'altChunk') out.push({ type: 'p', ps: {}, runs: [{ text: WT('(포함된 외부 콘텐츠)') }] });
  }
 }

 function runProps(rpr, base) {
  const r = Object.assign({}, base);
  if (!rpr) return r;
  const on = el => el && !/^(0|false|off)$/i.test(X().attr(el, 'val') || '');
  const b = X().kid(rpr, 'b'); if (b) r.b = on(b);
  const i = X().kid(rpr, 'i'); if (i) r.i = on(i);
  const u = X().kid(rpr, 'u'); if (u) r.u = (X().attr(u, 'val') || 'single') !== 'none';
  const s = X().kid(rpr, 'strike') || X().kid(rpr, 'dstrike'); if (s) r.s = on(s);
  const col = X().kid(rpr, 'color'); if (col) { const v = X().attr(col, 'val'); if (v && v !== 'auto') r.color = v.toUpperCase(); }
  const sz = X().kid(rpr, 'sz'); if (sz) r.size = (+X().attr(sz, 'val') || 22) / 2;
  const hl = X().kid(rpr, 'highlight'); if (hl && HL[X().attr(hl, 'val')]) r.bg = HL[X().attr(hl, 'val')];
  const shd = X().kid(rpr, 'shd'); if (shd) { const f = X().attr(shd, 'fill'); if (f && f !== 'auto' && /^[0-9A-Fa-f]{6}$/.test(f)) r.bg = f.toUpperCase(); }
  const fonts = X().kid(rpr, 'rFonts');
  if (fonts) { const f = X().attr(fonts, 'eastAsia') || X().attr(fonts, 'ascii') || X().attr(fonts, 'hAnsi'); if (f) r.font = f; }
  const va = X().kid(rpr, 'vertAlign'); if (va) { const v = X().attr(va, 'val'); r.sup = v === 'superscript'; r.sub = v === 'subscript'; }
  const vanish = X().kid(rpr, 'vanish'); if (vanish && on(vanish)) r.hidden = true;
  const caps = X().kid(rpr, 'caps'); if (caps && on(caps)) r.caps = true;
  const ls = X().kid(rpr, 'spacing'); if (ls && X().attr(ls, 'val')) { const v = +X().attr(ls, 'val'); if (v) r.ls = Math.round(v / 20 * 10) / 10; }
  const sx = X().kid(rpr, 'w'); if (sx && X().attr(sx, 'val')) { const v = +X().attr(sx, 'val'); if (v && v !== 100) r.sx = v; }
  return r;
 }

 function paraProps(ppr, ctx, ps) {
  if (!ppr) return ps;
  const jc = X().kid(ppr, 'jc');
  if (jc) { const v = X().attr(jc, 'val'); ps.align = v === 'center' ? 'center' : (v === 'right' || v === 'end') ? 'right' : (v === 'both' || v === 'distribute') ? 'justify' : 'left'; }
  const ind = X().kid(ppr, 'ind');
  if (ind) {
   const left = +(X().attr(ind, 'left') || X().attr(ind, 'start') || 0);
   if (left) ps.indent = left / 20;
   const first = +(X().attr(ind, 'firstLine') || 0), hang = +(X().attr(ind, 'hanging') || 0);
   if (first) ps.first = first / 20; else if (hang) ps.first = -hang / 20;
  }
  const sp = X().kid(ppr, 'spacing');
  if (sp) {
   const line = +X().attr(sp, 'line'), rule = X().attr(sp, 'lineRule');
   if (line && (!rule || rule === 'auto')) ps.line = Math.round(line / 240 * 1e4) / 1e4;
   const before = X().attr(sp, 'before'), after = X().attr(sp, 'after');
   if (before != null) ps.before = +before / 20;
   if (after != null) ps.after = +after / 20;
   if (X().attr(sp, 'beforeAutospacing') === '1') ps.before = 14; if (X().attr(sp, 'afterAutospacing') === '1') ps.after = 14; // Word leaves 14 pt for "auto"
  }
  const shd = X().kid(ppr, 'shd');
  if (shd) { const f = X().attr(shd, 'fill'); if (f && /^[0-9A-Fa-f]{6}$/.test(f) && f.toUpperCase() !== 'FFFFFF') ps.shade = f.toUpperCase(); }
  if (X().kid(ppr, 'pageBreakBefore')) ps.pageBreak = true;
  return ps;
 }

 async function para(p, out, ctx) {
  const ppr = X().kid(p, 'pPr');
  const styleId = X().attr(X().kid(ppr, 'pStyle'), 'val');
  const chain = styleChain(ctx.styles, styleId);
  let ps = Object.assign({}, ctx.styles.para, ctx.tablePara), baseRun = Object.assign({}, ctx.styles.defaults);
  let numPr = null, tight = false;
  for (const st of chain) {
   if (st.heading) ps.heading = st.heading;
   if (st.title) ps.title = true;
   if (st.subtitle) ps.subtitle = true;
   if (st.quote) ps.quote = true;
   if (st.code) ps.code = true;
   if (st.tight) tight = true;
   paraProps(st.ppr, ctx, ps);
   baseRun = runProps(st.rpr, baseRun);
   if (st.numPr) numPr = st.numPr;
  }
  paraProps(ppr, ctx, ps);
  const outline = ppr && X().kid(ppr, 'outlineLvl');
  if (outline && !ps.heading) { const l = +X().attr(outline, 'val'); if (l < 6) ps.heading = l + 1; }
  if (ppr && X().kid(ppr, 'numPr')) numPr = X().kid(ppr, 'numPr');
  const block = { type: 'p', ps, runs: [] };
  if (numPr) {
   const numId = X().attr(X().kid(numPr, 'numId'), 'val');
   const ilvl = +(X().attr(X().kid(numPr, 'ilvl'), 'val') || 0);
   const absId = ctx.numbering.nums[numId];
   const lvl = absId != null && ctx.numbering.abs[absId] ? ctx.numbering.abs[absId][ilvl] : null;
   if (numId && numId !== '0' && !(lvl && lvl.fmt === 'none')) {
    const ordered = lvl ? !/bullet|none/.test(lvl.fmt) : false;
    // definitions that share one abstract list go on counting together, until one of them says where to start again
    const runKey = absId + '-' + ilvl, own = (ctx.numbering.starts || {})[numId + ':' + ilvl], seenNum = ctx.listIds[numId + '-' + ilvl];
    if (!seenNum && (own || !ctx.listIds['a' + runKey])) ctx.listIds['a' + runKey] = { id: 'n' + numId + '-' + ilvl, start: own || (lvl ? lvl.start : 1) };
    const as = ctx.listIds[numId + '-' + ilvl] = seenNum || ctx.listIds['a' + runKey];
    block.list = { ordered, level: ilvl, id: as.id, start: as.start };
    if (lvl && lvl.fmt === 'bullet' && /[☐□❑]/.test(lvl.text || '')) block.list.check = true;
    if (tight && !(ppr && X().kid(ppr, 'spacing'))) { delete ps.before; delete ps.after; }
    delete ps.indent; delete ps.first;
   }
  }
  // Paragraph mark properties do not style text, but headings keep their own size.
  if (ps.heading || ps.title || ps.subtitle) { delete baseRun.size; delete baseRun.b; delete baseRun.color; delete baseRun.font; }
  else { if (baseRun.size === 11 || baseRun.size === ctx.styles.defaults.size) delete baseRun.size; }
  delete baseRun.hidden;
  if (ps.quote) for (const k of ['before', 'after']) if (ps[k] === 8) delete ps[k];
  if (ps.code) for (const k of ['shade', 'line', 'before', 'after']) delete ps[k]; // drawn by the code block itself
  if (ps.quote && baseRun.color === '444746') delete baseRun.color; // our own quote style
  const breaks = [];
  await runs(p, block, baseRun, ctx, null, breaks);
  if (!ctx.styles.old && ps.line) { ps.line = root.WPaper.lineIn(ps.line, root.WPaper.fontOf(block, ctx.styles.defaults.font)); if (!ps.line) delete ps.line; }
  if (ps.code) for (const r of block.runs) { delete r.size; delete r.font; if (r.color === '000000') delete r.color; }
  const edge = X().kid(ppr, 'pBdr'); // an empty paragraph with only a line above or below it is a rule
  if (edge && !block.list && !breaks.length && !block.runs.length && ['top', 'bottom'].some(k => { const v = X().attr(X().kid(edge, k), 'val'); return v && !/^(nil|none)$/.test(v); }) && !X().kid(edge, 'left')) { out.push({ type: 'hr' }); return; }
  // split at explicit page breaks
  if (breaks.length) {
   let cur = { type: 'p', ps: Object.assign({}, ps), runs: [], list: block.list };
   for (const r of block.runs) {
    if (r.pageBreak) { if (cur.runs.length) out.push(cur); /* a paragraph holding only the break is not a blank line */ out.push({ type: 'pagebreak' }); cur = { type: 'p', ps: Object.assign({}, ps), runs: [] }; }
    else cur.runs.push(r);
   }
   if (cur.runs.length) out.push(cur);
   return;
  }
  out.push(block);
 }

 // links inside the document point at a bookmark by its plain name
 const bookmarks = new WeakMap();
 function hasBookmark(el, name) { const d = el.ownerDocument; if (!bookmarks.has(d)) bookmarks.set(d, new Set(X().all(d, 'bookmarkStart').map(b => X().attr(b, 'name')).filter(n => !/^_/.test(n || '')))); return bookmarks.get(d).has(name); }
 async function runs(el, block, baseRun, ctx, href, breaks, rev) {
  let field = 0, fieldInstr = '', fieldEmitted = false; // complex field state: 1 = instruction, 2 = result
  for (const c of X().kids(el)) {
   const n = X().ln(c);
   if (n === 'bookmarkStart') { const bn = X().attr(c, 'name'); if (bn && !/^_/.test(bn)) block.runs.push({ bm: bn }); continue; }
   if (n === 'bookmarkEnd') continue;
   if (n === 'commentRangeStart') { ctx.activeCm = X().attr(c, 'id'); continue; }
   if (n === 'commentRangeEnd') { if (ctx.activeCm === X().attr(c, 'id')) ctx.activeCm = null; continue; }
   if (n === 'ins') { await runs(c, block, baseRun, ctx, href, breaks, { ins: { author: X().attr(c, 'author') || '', date: X().attr(c, 'date') || '' } }); continue; }
   if (n === 'del') { await runs(c, block, baseRun, ctx, href, breaks, { del: { author: X().attr(c, 'author') || '', date: X().attr(c, 'date') || '' } }); continue; }
   if (n === 'r') {
    const fc = X().kid(c, 'fldChar');
    if (fc) {
     const t = X().attr(fc, 'fldCharType');
     if (t === 'begin') { field = 1; fieldInstr = ''; fieldEmitted = false; }
     else if (t === 'separate') field = 2;
     else if (t === 'end') { field = 0; fieldInstr = ''; fieldEmitted = false; }
     continue;
    }
    if (field === 1) {
     if (ctx.hf) for (const it of X().kids(c, 'instrText')) fieldInstr += it.textContent || '';
     continue;
    }
    if (field === 2 && ctx.hf) {
     const m = /\b(PAGE|NUMPAGES)\b/i.exec(fieldInstr);
     if (m) {
      if (!fieldEmitted) { pushText(block, m[1].toUpperCase() === 'PAGE' ? '{page}' : '{pages}', runProps(X().kid(c, 'rPr'), baseRun), href); fieldEmitted = true; }
      continue;
     }
    }
    const rpr = runProps(X().kid(c, 'rPr'), baseRun);
    const rstyle = X().attr(X().path(c, 'rPr', 'rStyle'), 'val');
    let style = rpr;
    if (rstyle) { let s2 = Object.assign({}, baseRun); for (const st of styleChain(ctx.styles, rstyle)) s2 = runProps(st.rpr, s2); style = runProps(X().kid(c, 'rPr'), s2); }
    if (rev) style = Object.assign({}, style, rev);
    if (ctx.activeCm) style = Object.assign({}, style, { cm: ctx.activeCm });
    if (style.hidden) continue;
    for (const k of X().kids(c)) {
     const kn = X().ln(k);
     if (kn === 't' || kn === 'delText') { let t = k.textContent; if (style.caps) t = t.toUpperCase(); pushText(block, t, style, href); }
     else if (kn === 'tab' || kn === 'ptab') block.runs.push({ tab: true });
     else if (kn === 'br') { if (X().attr(k, 'type') === 'page') { block.runs.push({ pageBreak: true }); breaks.push(1); } else block.runs.push({ br: true }); }
     else if (kn === 'cr') block.runs.push({ br: true });
     else if (kn === 'noBreakHyphen') pushText(block, '‑', style, href);
     else if (kn === 'softHyphen') {}
     else if (kn === 'sym') { const ch = parseInt(X().attr(k, 'char') || '0', 16); pushText(block, ch >= 0xF000 ? '•' : String.fromCharCode(ch), style, href); }
     else if (kn === 'drawing') await drawing(k, block, ctx);
     else if (kn === 'pict' || kn === 'object') await pict(k, block, ctx);
     else if (kn === 'AlternateContent') { const fb = X().kid(k, 'Choice') || X().kid(k, 'Fallback'); if (fb) for (const d of X().kids(fb)) { if (X().ln(d) === 'drawing') await drawing(d, block, ctx); } }
     else if (kn === 'footnoteRef') { /* marker generated on export */ }
     else if (kn === 'footnoteReference' || kn === 'endnoteReference') { const fid = X().attr(k, 'id'); if (fid && +fid > 0) block.runs.push({ fn: fid }); else pushText(block, '*', Object.assign({}, style, { sup: true }), href); }
    }
   } else if (n === 'hyperlink') {
    const rel = ctx.rels[X().rid(c)];
    const link = rel ? rel.target : (X().attr(c, 'anchor') ? '#' + (hasBookmark(c, X().attr(c, 'anchor')) ? 'bm-' : '') + X().attr(c, 'anchor') : null);
    await runs(c, block, baseRun, ctx, link, breaks, rev);
   } else if (n === 'fldSimple' || n === 'smartTag' || n === 'customXml' || n === 'sdt' || n === 'sdtContent' || n === 'dir' || n === 'bdo') {
    if (n === 'fldSimple' && ctx.hf) {
     const instr = X().attr(c, 'instr') || '';
     const m = /\b(PAGE|NUMPAGES)\b/i.exec(instr);
     if (m) { pushText(block, m[1].toUpperCase() === 'PAGE' ? '{page}' : '{pages}', baseRun, href); continue; }
    }
    const inner = n === 'sdt' ? X().kid(c, 'sdtContent') : c, tag = n === 'sdt' && X().attr(X().path(c, 'sdtPr', 'tag'), 'val') || '';
    if (/^ws-eq:./.test(tag)) { block.runs.push({ eq: tag.slice(6) }); continue; }
    if (inner) await runs(inner, block, baseRun, ctx, href, breaks, rev);
   } else if (n === 'AlternateContent') {
    const ch = X().kid(c, 'Choice') || X().kid(c, 'Fallback');
    if (ch) await runs(ch, block, baseRun, ctx, href, breaks, rev);
   }
  }
 }

 function pushText(block, t, style, href) {
  if (!t) return;
  const r = { text: t };
  for (const k of ['b', 'i', 'u', 's', 'color', 'bg', 'size', 'font', 'sup', 'sub', 'ls', 'sx', 'cm', 'ins', 'del']) if (style[k]) r[k] = style[k];
  if (href) r.href = href;
  const last = block.runs[block.runs.length - 1];
  if (last && last.text != null && sameRun(last, r)) last.text += t; else block.runs.push(r);
 }
 const sameRun = (a, b) => ['b', 'i', 'u', 's', 'color', 'bg', 'size', 'font', 'sup', 'sub', 'ls', 'sx', 'cm', 'href'].every(k => (a[k] || null) === (b[k] || null)) && (a.ins && a.ins.author || '') === (b.ins && b.ins.author || '') && (a.del && a.del.author || '') === (b.del && b.del.author || '');

 async function media(ctx, rid) {
  const rel = ctx.rels[rid];
  if (!rel || rel.external) return null;
  if (ctx.media[rel.target] !== undefined) return ctx.media[rel.target];
  const bytes = await ctx.zip.bytes(rel.target);
  let src = null;
  if (bytes && !/\.(emf|wmf)$/i.test(rel.target)) src = X().dataUrl(bytes, rel.target);
  ctx.media[rel.target] = src;
  return src;
 }

 async function drawing(d, block, ctx) {
  const ext = X().all(d, 'extent')[0];
  const w = ext ? (+X().attr(ext, 'cx') || 0) / EMU_PX : 0, h = ext ? (+X().attr(ext, 'cy') || 0) / EMU_PX : 0;
  const anchor = X().kid(d, 'anchor');
  let wrap = '';
  if (anchor) {
   if (X().attr(anchor, 'behindDoc') === '1') wrap = 'behind';
   else if (X().kid(anchor, 'wrapTopAndBottom')) wrap = 'top-bottom';
   else if (X().kid(anchor, 'wrapSquare')) { const wt = X().attr(X().kid(anchor, 'wrapSquare'), 'wrapText'); wrap = wt === 'left' ? 'right' : 'left'; }
  }
  const blip = X().all(d, 'blip')[0];
  if (blip) {
   const src = await media(ctx, X().attr(blip, 'embed') || X().attr(blip, 'link'));
   const alt = X().attr(X().all(d, 'docPr')[0], 'descr') || '';
   const im = { src, w, h, alt }, made = /^ws-((?:chart|qr):\{[\s\S]*\})$/.exec(X().attr(X().all(d, 'docPr')[0], 'title') || ''); if (made) im.data = made[1];
   if (wrap) im.wrap = wrap;
   block.runs.push({ image: im });
   return;
  }
  // text boxes / shapes with text
  const tx = X().all(d, 'txbxContent')[0];
  if (tx) { const inner = []; await bodyBlocks(tx, inner, ctx); const t = F().blocksToText(inner).trim(); if (t) { block.runs.push({ br: true }); pushText(block, t, {}, null); } }
 }

 async function pict(d, block, ctx) {
  const im = X().all(d, 'imagedata')[0];
  if (im) {
   const src = await media(ctx, X().rid(im));
   const shape = X().all(d, 'shape')[0];
   const style = shape ? X().attr(shape, 'style') || '' : '';
   const wm = /width:([\d.]+)pt/.exec(style), hm = /height:([\d.]+)pt/.exec(style);
   block.runs.push({ image: { src, w: wm ? +wm[1] / 0.75 : 0, h: hm ? +hm[1] / 0.75 : 0 } });
   return;
  }
  const tx = X().all(d, 'txbxContent')[0];
  if (tx) { const inner = []; await bodyBlocks(tx, inner, ctx); const t = F().blocksToText(inner).trim(); if (t) pushText(block, t, {}, null); }
 }

 async function table(t, ctx) {
  const grid = X().kids(X().kid(t, 'tblGrid'), 'gridCol').map(g => (+X().attr(g, 'w') || 0) / 20);
  const tblPr = X().kid(t, 'tblPr');
  const styleId = X().attr(X().kid(tblPr, 'tblStyle'), 'val') || '';
  const borders = X().kid(tblPr, 'tblBorders');
  let bordered = /grid|table/i.test(styleId) && !/plain|light(?!grid)/i.test(styleId);
  // cell margins (twips → pt); Word's default is 5.4pt left and right, none above and below
  const mar = X().kid(tblPr, 'tblCellMar');
  const side = (names, d) => { for (const n of names) { const m = X().kid(mar, n); if (m && X().attr(m, 'w') != null) return (+X().attr(m, 'w') || 0) / 20; } return d; };
  const pad = [side(['top'], 0), side(['right', 'end'], 5.4), side(['bottom'], 0), side(['left', 'start'], 5.4)];
  let look = {}; for (const st of styleChain(ctx.styles, styleId)) paraProps(st.ppr, ctx, look); // the table's style sets the lines inside it
  const inner = Object.assign({}, ctx, { tablePara: Object.keys(ctx.styles.para || {}).length ? look : null });
  if (borders) bordered = X().kids(borders).some(b => !/^(nil|none)$/.test(X().attr(b, 'val') || ''));
  const rows = [];
  const vm = []; // per grid column: open rowspan cell
  for (const tr of X().kids(t, 'tr')) {
   const row = [];
   let col = 0;
   for (const tc of X().kids(tr).filter(e => X().ln(e) === 'tc' || X().ln(e) === 'sdt')) {
    const cell = X().ln(tc) === 'sdt' ? X().path(tc, 'sdtContent', 'tc') : tc;
    if (!cell) continue;
    const tcPr = X().kid(cell, 'tcPr');
    const span = +(X().attr(X().kid(tcPr, 'gridSpan'), 'val') || 1);
    const vMerge = X().kid(tcPr, 'vMerge');
    const vm_val = vMerge ? (X().attr(vMerge, 'val') || 'continue') : null;
    if (vm_val === 'continue' && vm[col]) {
     vm[col].rowspan++;
     col += span;
     continue;
    }
    const blocks = [];
    inner.activeCm = ctx.activeCm; await bodyBlocks(cell, blocks, inner); ctx.activeCm = inner.activeCm;
    const shd = X().kid(tcPr, 'shd');
    let bg = shd && X().attr(shd, 'fill');
    bg = bg && /^[0-9A-Fa-f]{6}$/.test(bg) && bg.toUpperCase() !== 'FFFFFF' ? bg.toUpperCase() : null;
    const va = X().attr(X().kid(tcPr, 'vAlign'), 'val');
    const tcb = X().kid(tcPr, 'tcBorders'); // borders drawn per cell count as a bordered table
    const readSide = el => {
     if (!el) return null;
     const v = (X().attr(el, 'val') || 'single').toLowerCase();
     if (v === 'nil' || v === 'none') return { style: 'none', w: 0, color: '' };
     const style = /double/i.test(v) ? 'double' : /dot/i.test(v) ? 'dotted' : /dash/i.test(v) ? 'dashed' : 'solid';
     const sz = +(X().attr(el, 'sz') || 4);
     const col = (X().attr(el, 'color') || '000000');
     return { style, w: Math.round(sz / 8 * 10) / 10 || 0.5, color: /^[0-9A-Fa-f]{6}$/.test(col) ? col.toUpperCase() : '000000' };
    };
    let cellBorders = null;
    if (tcb) {
     const bm = { t: readSide(X().kid(tcb, 'top')), r: readSide(X().kid(tcb, 'right') || X().kid(tcb, 'end')), b: readSide(X().kid(tcb, 'bottom')), l: readSide(X().kid(tcb, 'left') || X().kid(tcb, 'start')) };
     if (bm.t || bm.r || bm.b || bm.l) cellBorders = bm;
     if (!borders && X().kids(tcb).some(b => !/^(nil|none)$/.test(X().attr(b, 'val') || ''))) bordered = true;
    }
    const w = grid.slice(col, col + span).reduce((a, b) => a + b, 0);
    const tcW = X().kid(tcPr, 'tcW');
    const explicitW = tcW && X().attr(tcW, 'type') === 'dxa' ? (+X().attr(tcW, 'w') || 0) / 20 : 0;
    const c = { colspan: span, rowspan: 1, bg, w: explicitW || w || null, pad, valign: va === 'center' ? 'middle' : va === 'bottom' ? 'bottom' : '', blocks: blocks.length ? blocks : [{ type: 'p', ps: {}, runs: [] }] };
    if (cellBorders) c.borders = cellBorders;
    for (let k = 0; k < span; k++) vm[col + k] = vm_val === 'restart' ? c : null;
    row.push(c);
    col += span;
   }
   rows.push(row);
  }
  return { type: 'table', rows, bordered };
 }

 // ================= EXPORT =================
 const NS = 'xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
 const e = s => X().esc(s);

 async function write(model) {
  const blocks = F().htmlToBlocks(model.html || '');
  const page = Object.assign(root.WPaper.page(), model.page || {});
  const nowIso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const isoDate = F().isoDate;
  const counters = { ann: 1, docPr: 1 };
  const fns = Array.isArray(model.footnotes) ? model.footnotes.filter(f => f && f.id) : [];
  const fnMap = new Map();
  fns.forEach((f, i) => fnMap.set(String(f.id), String(i + 1)));
  const cms = Array.isArray(model.comments) ? model.comments.filter(c => c && c.id) : [];
  const cmMap = new Map();
  cms.forEach(c => cmMap.set(String(c.id), String(counters.ann++)));
  const st = { rels: [], media: [], rid: 10, lists: {}, numDefs: [], counters, fnMap, cmMap, cmEnds: F().commentEnds(blocks), isoDate, hf: false };
  const textW = page.w - page.margin.l - page.margin.r;
  const body = blocksXml(blocks, st, textW);
  const files = [];
  let headerRef = '', footerRef = '';
  const extraCt = [];
  const writePartRels = (name, rels) => {
   if (rels.length) files.push({ name: 'word/_rels/' + name + '.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>` });
  };
  for (const [kind, key, type, name] of [['header', 'header', 'default', 'header1.xml'], ['footer', 'footer', 'default', 'footer1.xml'], ['header', 'headerFirst', 'first', 'header2.xml'], ['footer', 'footerFirst', 'first', 'footer2.xml']]) {
   if (!page[key]) continue;
   const hb = F().htmlToBlocks(page[key]);
   const partRels = [];
   const partSt = Object.assign({}, st, { rels: partRels, rid: 1, hf: true });
   const id = 'rId' + (st.rid++);
   const tag = kind === 'header' ? 'hdr' : 'ftr';
   files.push({ name: 'word/' + name, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${tag} ${NS}>${blocksXml(hb, partSt, textW) || '<w:p/>'}</w:${tag}>` });
   writePartRels(name, partRels);
   st.rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${kind}" Target="${name}"/>`);
   extraCt.push(`<Override PartName="/word/${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`);
   if (kind === 'header') headerRef += `<w:headerReference w:type="${type}" r:id="${id}"/>`; else footerRef += `<w:footerReference w:type="${type}" r:id="${id}"/>`;
  }
  if (fns.length) {
   const fid = 'rId' + (st.rid++);
   const fnRels = [];
   const fnSt = Object.assign({}, st, { rels: fnRels, rid: 1, hf: false });
   const fnRefRun = '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>';
   const fnBody = fns.map(f => {
    const numId = fnMap.get(String(f.id));
    let xml = blocksXml(F().htmlToBlocks(f.html || ''), fnSt, textW) || '<w:p/>';
    if (/^<w:p><w:pPr>/.test(xml)) xml = xml.replace(/<\/w:pPr>/, '</w:pPr>' + fnRefRun);
    else if (/^<w:p>/.test(xml)) xml = xml.replace('<w:p>', '<w:p>' + fnRefRun);
    else if (/^<w:p\/>/.test(xml)) xml = xml.replace('<w:p/>', '<w:p>' + fnRefRun + '</w:p>');
    else xml = '<w:p>' + fnRefRun + '</w:p>' + xml;
    return `<w:footnote w:id="${numId}">${xml}</w:footnote>`;
   }).join('');
   files.push({ name: 'word/footnotes.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes ${NS}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${fnBody}</w:footnotes>` });
   writePartRels('footnotes.xml', fnRels);
   st.rels.push(`<Relationship Id="${fid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>`);
   extraCt.push('<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>');
  }
  if (cms.length) {
   const cid = 'rId' + (st.rid++);
   const cmBody = cms.map(c => `<w:comment w:id="${cmMap.get(String(c.id))}" w:author="${e(c.author || WT('사용자'))}" w:date="${e(isoDate(c.date))}"><w:p><w:r><w:t xml:space="preserve">${e(c.text || '')}</w:t></w:r></w:p></w:comment>`).join('');
   files.push({ name: 'word/comments.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments ${NS}>${cmBody}</w:comments>` });
   st.rels.push(`<Relationship Id="${cid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>`);
   extraCt.push('<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>');
  }
  const tw = v => Math.round(v * 20);
  const landscape = page.w > page.h ? ' w:orient="landscape"' : '';
  const colsAttr = page.cols > 1 ? ` w:num="${page.cols}" w:space="708"` : ' w:space="708"';
  const titlePg = page.diffFirst ? '<w:titlePg/>' : '';
  const sect = `<w:sectPr>${headerRef}${footerRef}<w:pgSz w:w="${tw(page.w)}" w:h="${tw(page.h)}"${landscape}/><w:pgMar w:top="${tw(page.margin.t)}" w:right="${tw(page.margin.r)}" w:bottom="${tw(page.margin.b)}" w:left="${tw(page.margin.l)}" w:header="708" w:footer="708" w:gutter="0"/><w:cols${colsAttr}/>${titlePg}<w:docGrid w:linePitch="360"/></w:sectPr>`;
  const wmComment = page.watermark && page.watermark.text ? `<!--ws-wm:${encodeURIComponent(JSON.stringify(page.watermark))}-->` : '';
  const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}${sect}</w:body>${wmComment}</w:document>`;
  const defaultExt = new Set();
  st.media.forEach(m => defaultExt.add(m.ext));
  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${Array.from(defaultExt).map(x => `<Default Extension="${x}" ContentType="${X().mimeOf('a.' + x)}"/>`).join('')}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>${extraCt.join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>${st.rels.join('')}</Relationships>`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const title = model.title ? String(model.title).replace(/\.[^.]+$/, '') : '';
  files.push(
   { name: '[Content_Types].xml', data: ct },
   { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>' },
   { name: 'word/document.xml', data: docXml },
   { name: 'word/_rels/document.xml.rels', data: docRels },
   { name: 'word/styles.xml', data: stylesXml() },
   { name: 'word/settings.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:defaultTabStop w:val="800"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>' },
   { name: 'word/numbering.xml', data: numberingXml(st) },
   { name: 'docProps/core.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${e(title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>` },
   { name: 'docProps/app.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Workspace</Application></Properties>' }
  );
  for (const m of st.media) files.push({ name: 'word/media/' + m.name, data: m.bytes, store: true });
  return Z().writeZip(files);
 }

 function stylesXml() {
  const H = root.WPaper.HEAD, tw = v => Math.round(v * 20);
  const head = n => { const size = H[n].size * 2, before = tw(H[n].before), after = tw(H[n].after), color = H[n].color || '000000'; return `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="${after}"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`; };
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${root.WPaper.BODY.font}" w:eastAsia="${root.WPaper.BODY.font}" w:hAnsi="${root.WPaper.BODY.font}" w:cs="${root.WPaper.BODY.font}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="${DEFAULT_LINE}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
   + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
   + '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="60"/></w:pPr><w:rPr><w:sz w:val="52"/><w:szCs w:val="52"/></w:rPr></w:style>'
   + '<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="320"/></w:pPr><w:rPr><w:color w:val="666666"/><w:sz w:val="30"/><w:szCs w:val="30"/></w:rPr></w:style>'
   + [1, 2, 3, 4, 5, 6].map(head).join('')
   + '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="DADCE0"/></w:pBdr><w:spacing w:before="160" w:after="160"/><w:ind w:left="320"/></w:pPr><w:rPr><w:color w:val="444746"/></w:rPr></w:style>'
   + '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="0"/><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style>'
   + '<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F6F8FA"/><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="20"/></w:rPr></w:style>'
   + '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="1155CC"/><w:u w:val="single"/></w:rPr></w:style>'
   + '<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>'
   + '<w:style w:type="character" w:styleId="CommentReference"><w:name w:val="annotation reference"/><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr></w:style>'
   + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
   + '<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:pPr><w:spacing w:after="0" w:line="' + DEFAULT_LINE + '" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/></w:tblBorders></w:tblPr></w:style>'
   + '</w:styles>';
 }

 function numberingXml(st) {
  const bullets = ['•', '◦', '▪'];
  const fmts = ['decimal', 'lowerLetter', 'lowerRoman'];
  const lvls = d => Array.from({ length: 9 }, (_, i) => {
   const ind = 720 + i * 360, place = `<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${ind}" w:hanging="360"/></w:pPr>`;
   if (d.ordered) return `<w:lvl w:ilvl="${i}"><w:start w:val="${i === d.level ? d.start || 1 : 1}"/><w:numFmt w:val="${fmts[i % 3]}"/><w:lvlText w:val="%${i + 1}."/>${place}</w:lvl>`;
   return `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${d.check ? '' : bullets[i % 3]}"/>${place}<w:rPr><w:rFonts w:ascii="${root.WPaper.BODY.font}" w:hAnsi="${root.WPaper.BODY.font}" w:eastAsia="${root.WPaper.BODY.font}"/></w:rPr></w:lvl>`; // a checklist types its own ☐ and ☑, since a bullet cannot differ from item to item
  }).join('');
  // each list has its own definition: some programs only look there for the first number
  const defs = st.numDefs.length ? st.numDefs : [{ numId: 1, level: 0 }];
  let xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">';
  const ID = d => (0x10000000 + +d.numId).toString(16).toUpperCase(); // tells one list from another
  for (const d of defs) xml += `<w:abstractNum w:abstractNumId="${d.numId}"><w:nsid w:val="${ID(d)}"/><w:multiLevelType w:val="hybridMultilevel"/><w:tmpl w:val="${ID(d)}"/>${lvls(d)}</w:abstractNum>`;
  for (const d of defs) xml += `<w:num w:numId="${d.numId}"><w:abstractNumId w:val="${d.numId}"/>${d.ordered ? `<w:lvlOverride w:ilvl="${d.level}"><w:startOverride w:val="${d.start || 1}"/></w:lvlOverride>` : ''}</w:num>`;
  return xml + '</w:numbering>';
 }

 function blocksXml(blocks, st, widthPt) {
  const out = [];
  for (let i = 0; i < blocks.length; i++) {
   const b = blocks[i];
   if (b.type === 'pagebreak') { out.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>'); continue; }
   if (b.type === 'hr') { out.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="C4C7C5"/></w:pBdr></w:pPr></w:p>'); continue; }
   if (b.type === 'table') { out.push(tableXml(b, st, widthPt)); if (!blocks[i + 1] || blocks[i + 1].type === 'table') out.push('<w:p w:rsidR="00B0C0D1"/>'); continue; /* Word needs a paragraph between tables and at the end */ }
   out.push(paraXml(b, st, widthPt));
  }
  return out.join('');
 }

 function listNum(st, list) {
  // one numId per (list id) so numbering restarts between separate lists
  const key = list.id;
  if (!st.lists[key]) {
   const numId = st.numDefs.length + 1;
   st.lists[key] = numId;
   st.numDefs.push({ numId, ordered: list.ordered, level: list.level || 0, start: list.start, check: list.check });
  }
  return st.lists[key];
 }

 function paraXml(b, st, widthPt) {
  const ps = b.ps || {};
  const ppr = [];
  if (ps.title) ppr.push('<w:pStyle w:val="Title"/>');
  else if (ps.subtitle) ppr.push('<w:pStyle w:val="Subtitle"/>');
  else if (ps.heading) ppr.push(`<w:pStyle w:val="Heading${ps.heading}"/>`);
  else if (ps.code) ppr.push('<w:pStyle w:val="Code"/>');
  else if (ps.quote) ppr.push('<w:pStyle w:val="Quote"/>');
  else if (b.list) ppr.push('<w:pStyle w:val="ListParagraph"/>');
  if (ps.pageBreak) ppr.push('<w:pageBreakBefore/>');
  if (b.list) ppr.push(`<w:numPr><w:ilvl w:val="${b.list.level || 0}"/><w:numId w:val="${listNum(st, b.list)}"/></w:numPr>`);
  if (ps.shade) ppr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${ps.shade}"/>`);
  const sp = [];
  if (ps.before != null) sp.push(`w:before="${Math.round(ps.before * 20)}"`);
  if (ps.after != null) sp.push(`w:after="${Math.round(ps.after * 20)}"`);
  const font = root.WPaper.fontOf(b); if (ps.line || font !== root.WPaper.BODY.font && !ps.code) sp.push(`w:line="${Math.round(root.WPaper.lineOut(ps.line, font) * 240)}" w:lineRule="auto"`);
  if (ps.toc && widthPt) ppr.push(`<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${Math.round(widthPt * 20)}"/></w:tabs>`);
  if (sp.length) ppr.push(`<w:spacing ${sp.join(' ')}/>`);
  if (!b.list && (ps.indent || ps.first)) {
   const a = [];
   if (ps.indent) a.push(`w:left="${Math.round(ps.indent * 20)}"`);
   if (ps.first > 0) a.push(`w:firstLine="${Math.round(ps.first * 20)}"`);
   if (ps.first < 0) a.push(`w:hanging="${Math.round(-ps.first * 20)}"`);
   ppr.push(`<w:ind ${a.join(' ')}/>`);
  }
  if (ps.align && ps.align !== 'left') ppr.push(`<w:jc w:val="${ps.align === 'justify' ? 'both' : ps.align}"/>`);
  const runs = [];
  if (b.list && b.list.check) runs.push(runXml({ text: b.checked ? '☑ ' : '☐ ' }, st, widthPt));
  let i = 0;
  const rs = b.runs || [];
  while (i < rs.length) {
   const r = rs[i];
   if (r.href) {
    let j = i; const group = [];
    while (j < rs.length && rs[j].href === r.href) group.push(rs[j++]);
    const id = 'rId' + (st.rid++);
    if (/^#/.test(r.href)) runs.push(`<w:hyperlink w:anchor="${e(r.href.replace(/^#(bm-)?/, ''))}">${group.map(g => runXml(g, st, widthPt, true)).join('')}</w:hyperlink>`);
    else {
     st.rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${e(r.href)}" TargetMode="External"/>`);
     runs.push(`<w:hyperlink r:id="${id}">${group.map(g => runXml(g, st, widthPt, true)).join('')}</w:hyperlink>`);
    }
    i = j;
    continue;
   }
   runs.push(runXml(r, st, widthPt));
   i++;
  }
  return `<w:p>${ppr.length ? '<w:pPr>' + ppr.join('') + '</w:pPr>' : ''}${runs.join('')}</w:p>`;
 }

 function revision(xml, r, st) {
  for (const [k, v] of [['ins', r.ins], ['del', r.del]]) if (v) xml = `<w:${k} w:id="${st.counters.ann++}" w:author="${e(v.author || WT('사용자'))}" w:date="${e(st.isoDate(v.date))}">${xml}</w:${k}>`;
  return xml;
 }
 function runXml(r, st, widthPt, link) {
  if (r.br) return '<w:r><w:br/></w:r>';
  if (r.tab) return '<w:r><w:tab/></w:r>';
  if (r.pageBreak) return '<w:r><w:br w:type="page"/></w:r>';
  if (r.fn) { const fid = st.fnMap && st.fnMap.get(String(r.fn)); return fid ? `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${fid}"/></w:r>` : ''; }
  if (r.bm) { const bid = st.counters.ann++; return `<w:bookmarkStart w:id="${bid}" w:name="${e(r.bm)}"/><w:bookmarkEnd w:id="${bid}"/>`; }
  // the equation is written as it looks; its source travels in the tag of a content control (64 letters at most in Word)
  if (r.eq != null) { const seen = `<w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">${e(F().formatHwpEq(r.eq))}</w:t></w:r>`, tag = 'ws-eq:' + r.eq; return tag.length <= 64 ? `<w:sdt><w:sdtPr><w:tag w:val="${e(tag)}"/></w:sdtPr><w:sdtContent>${seen}</w:sdtContent></w:sdt>` : seen; }
  if (r.image) return revision(imageXml(r.image, st, widthPt), r, st);
  const rpr = [];
  if (link) rpr.push('<w:rStyle w:val="Hyperlink"/>');
  if (r.font) rpr.push(`<w:rFonts w:ascii="${e(r.font)}" w:hAnsi="${e(r.font)}" w:eastAsia="${e(r.font)}" w:cs="${e(r.font)}"/>`);
  if (r.b) rpr.push('<w:b/><w:bCs/>');
  if (r.i) rpr.push('<w:i/><w:iCs/>');
  if (r.s && !(r.sm && r.del)) rpr.push('<w:strike/>');
  if (r.color) rpr.push(`<w:color w:val="${r.color}"/>`);
  if (r.ls && Math.abs(r.ls) >= 0.15) rpr.push(`<w:spacing w:val="${Math.round(r.ls * 20)}"/>`);
  if (r.sx && r.sx !== 100) rpr.push(`<w:w w:val="${Math.round(r.sx)}"/>`);
  if (r.size) rpr.push(`<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/>`);
  if (r.u && !(r.um && r.ins)) rpr.push('<w:u w:val="single"/>');
  if (r.bg) rpr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${r.bg}"/>`);
  if (r.sup) rpr.push('<w:vertAlign w:val="superscript"/>');
  else if (r.sub) rpr.push('<w:vertAlign w:val="subscript"/>');
  const rprXml = rpr.length ? '<w:rPr>' + rpr.join('') + '</w:rPr>' : '';
  const text = String(r.text || '').replace(/\u00a0/g, ' ');
  const isDel = !!r.del;
  const tag = isDel ? 'w:delText' : 'w:t';
  let xml;
  if (st.hf && !isDel && /\{(page|pages)\}/.test(text)) {
   const segs = text.split(/(\{(?:page|pages)\})/);
   xml = segs.map(seg => {
    if (seg === '{page}') return '<w:fldSimple w:instr=" PAGE "><w:r>' + rprXml + '<w:t>1</w:t></w:r></w:fldSimple>';
    if (seg === '{pages}') return '<w:fldSimple w:instr=" NUMPAGES "><w:r>' + rprXml + '<w:t>1</w:t></w:r></w:fldSimple>';
    if (!seg) return '';
    const inner = seg.split('\t').map((p, k) => (k ? '<w:tab/>' : '') + (p ? `<${tag} xml:space="preserve">${e(p)}</${tag}>` : '')).join('');
    return inner ? `<w:r>${rprXml}${inner}</w:r>` : '';
   }).join('');
  } else {
   const parts = text.split('\t');
   const body = parts.map((p, k) => (k ? '<w:tab/>' : '') + (p ? `<${tag} xml:space="preserve">${e(p)}</${tag}>` : '')).join('');
   xml = `<w:r>${rprXml}${body}</w:r>`;
  }
  xml = revision(xml, r, st);
  const at = st.cmEnds && st.cmEnds.get(r), cid = at && st.cmMap.get(String(r.cm));
  if (cid) xml = (at.start ? `<w:commentRangeStart w:id="${cid}"/>` : '') + xml + (at.end ? `<w:commentRangeEnd w:id="${cid}"/><w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:commentReference w:id="${cid}"/></w:r>` : '');
  return xml;
 }

 function imageXml(img, st, widthPt) {
  const parsed = X().parseDataUrl(img.src);
  if (!parsed) return '';
  let { ext, bytes } = parsed;
  if (ext === 'svg') return ''; // Word needs a raster fallback; skip vector images
  const dims = root.WImgSize(bytes) || { w: 400, h: 300 };
  let w = img.w || dims.w, h = img.h || (img.w ? img.w * dims.h / dims.w : dims.h);
  const maxPx = widthPt / 0.75;
  if (w > maxPx) { h = h * maxPx / w; w = maxPx; }
  const name = 'image' + (st.media.length + 1) + '.' + ext;
  const id = 'rId' + (st.rid++);
  st.media.push({ name, ext, bytes });
  st.rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`);
  const cx = Math.round(w * EMU_PX), cy = Math.round(h * EMU_PX), pid = st.counters.docPr++, cnvId = st.counters.docPr++;
  const graphic = `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${cnvId}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
  if (img.wrap && img.wrap !== 'inline') {
   const behind = img.wrap === 'behind' ? '1' : '0';
   const wrapEl = img.wrap === 'top-bottom' ? '<wp:wrapTopAndBottom/>' : img.wrap === 'behind' ? '<wp:wrapNone/>' : `<wp:wrapSquare wrapText="${img.wrap === 'left' ? 'right' : 'left'}"/>`;
   return `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="251658240" behindDoc="${behind}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:align>${img.wrap === 'right' ? 'right' : 'left'}</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>${wrapEl}<wp:docPr id="${pid}" name="그림 ${pid}" descr="${e(img.alt || '')}"${img.data ? ` title="${e('ws-' + img.data)}"` : ''}/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>${graphic}</wp:anchor></w:drawing></w:r>`;
  }
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${pid}" name="그림 ${pid}" descr="${e(img.alt || '')}"${img.data ? ` title="${e('ws-' + img.data)}"` : ''}/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>${graphic}</wp:inline></w:drawing></w:r>`;
 }

 function sideBorderXml(tag, b) {
  if (!b) return '';
  if (b.style === 'none') return `<w:${tag} w:val="none"/>`;
  const val = b.style === 'double' ? 'double' : b.style === 'dotted' ? 'dotted' : b.style === 'dashed' ? 'dashed' : 'single';
  const sz = Math.max(2, Math.round((b.w || 0.75) * 8));
  return `<w:${tag} w:val="${val}" w:sz="${sz}" w:space="0" w:color="${e(b.color || '000000')}"/>`;
 }
 function tableXml(t, st, widthPt) {
  // compute grid columns
  const ncol = Math.max(1, ...t.rows.map(r => r.reduce((s, c) => s + (c.colspan || 1), 0)));
  // occupancy for rowspans
  const occ = [];
  const layout = t.rows.map((row, ri) => {
   occ[ri] = occ[ri] || [];
   let col = 0; const cells = [];
   for (const c of row) {
    while (occ[ri][col]) { cells.push({ cont: occ[ri][col], col }); col += occ[ri][col].colspan || 1; }
    cells.push({ cell: c, col });
    for (let k = 1; k < (c.rowspan || 1); k++) { occ[ri + k] = occ[ri + k] || []; occ[ri + k][col] = c; }
    col += c.colspan || 1;
   }
   while (col < ncol && occ[ri][col]) { cells.push({ cont: occ[ri][col], col }); col += occ[ri][col].colspan || 1; }
   return cells;
  });
  // Preserve actual column widths when present
  const colWidths = new Array(ncol).fill(0);
  for (const cells of layout) {
   for (const x of cells) {
    if (x.cell && x.cell.w && (x.cell.colspan || 1) === 1 && !colWidths[x.col]) colWidths[x.col] = x.cell.w;
   }
  }
  const known = colWidths.filter(Boolean);
  const usedW = known.reduce((a, b) => a + b, 0);
  const remCount = ncol - known.length;
  const fallbackW = remCount > 0 ? Math.max(24, (widthPt - usedW) / remCount) : (widthPt / ncol);
  const colDxa = colWidths.map(w => Math.round((w || fallbackW) * 20));
  const grid = colDxa.map(w => `<w:gridCol w:w="${w}"/>`).join('');
  const borders = t.bordered === false ? '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>' : '';
  const rows = layout.map(cells => '<w:tr>' + cells.map(x => {
   const c = x.cell || x.cont;
   const span = c.colspan || 1;
   let cwDxa = 0; for (let k = 0; k < span; k++) cwDxa += colDxa[x.col + k] || Math.round(fallbackW * 20);
   const pr = [`<w:tcW w:w="${cwDxa}" w:type="dxa"/>`];
   if (span > 1) pr.push(`<w:gridSpan w:val="${span}"/>`);
   if (x.cont) pr.push('<w:vMerge/>');
   else if ((c.rowspan || 1) > 1) pr.push('<w:vMerge w:val="restart"/>');
   if (c.borders) {
    const bxml = sideBorderXml('top', c.borders.t) + sideBorderXml('left', c.borders.l) + sideBorderXml('bottom', c.borders.b) + sideBorderXml('right', c.borders.r);
    if (bxml) pr.push(`<w:tcBorders>${bxml}</w:tcBorders>`);
   }
   if (c.bg) pr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${c.bg}"/>`);
   if (c.valign) pr.push(`<w:vAlign w:val="${c.valign === 'middle' ? 'center' : c.valign}"/>`);
   const content = x.cont ? '<w:p/>' : (blocksXml(c.blocks || [], st, cwDxa / 20) || '<w:p/>');
   const safe = /<w:p[ >\/]/.test(content.slice(-400)) || content.endsWith('</w:p>') ? content : content + '<w:p/>';
   return `<w:tc><w:tcPr>${pr.join('')}</w:tcPr>${safe}</w:tc>`;
  }).join('') + '</w:tr>').join('');
  return `<w:tbl><w:tblPr><w:tblStyle w:val="${t.bordered === false ? 'TableNormal' : 'TableGrid'}"/><w:tblW w:w="0" w:type="auto"/>${borders}<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl>`;
 }

 root.WDocx = { read, write };
})(typeof window !== 'undefined' ? window : globalThis);
