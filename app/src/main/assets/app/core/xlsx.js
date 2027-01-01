// XLSX ⇄ sheet model { sheets:[{ name, cells:{A1:{v,s,c}}, cols:{A:px}, rows:{1:px}, merges:['A1:B2'], freeze:{r,c} }] }
(function (root) {
 'use strict';
 const X = () => root.WXml;
 const FM = () => root.WFormula;
 const BUILTIN = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 14: 'yyyy-mm-dd', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'yyyy-mm-dd h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mmss.0', 48: '##0.0E+0', 49: '@' };
 const THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'];

 function colorOf(el) {
  if (!el) return null;
  const rgb = X().attr(el, 'rgb');
  if (rgb) return rgb.slice(-6).toUpperCase();
  const th = X().attr(el, 'theme');
  if (th != null) { const base = THEME[+th]; const tint = parseFloat(X().attr(el, 'tint') || 0); return base ? tintHex(base, tint) : null; }
  const idx = X().attr(el, 'indexed');
  if (idx != null) return { 8: '000000', 9: 'FFFFFF', 10: 'FF0000', 11: '00FF00', 12: '0000FF', 13: 'FFFF00', 64: null }[idx] || null;
  return null;
 }
 function tintHex(hex, t) {
  if (!t) return hex;
  return [0, 2, 4].map(i => { let v = parseInt(hex.substr(i, 2), 16); v = t < 0 ? v * (1 + t) : v + (255 - v) * t; return Math.round(v).toString(16).padStart(2, '0'); }).join('').toUpperCase();
 }

 function parseSide(el) {
  if (!el) return null;
  const st = X().attr(el, 'style');
  if (!st || st === 'none') return null;
  return { style: st, color: colorOf(X().kid(el, 'color')) || '000000' };
 }
 // width of a digit in letter heights, for the fonts spreadsheets start with: columns are measured in digits of the workbook's first font
 const DIGIT = { arial: .556, calibri: .507, 'malgun gothic': .596, '맑은 고딕': .596, gulim: .574, '굴림': .574, dotum: .583, '돋움': .583, 'times new roman': .5, 'yu gothic': .556 };
 const digitPx = (font, size) => Math.max(1, Math.floor((DIGIT[String(font).toLowerCase()] || DIGIT.calibri) * size * 4 / 3));
 async function readStyles(zip, base) {
  const xml = await zip.text(base + '/styles.xml');
  const xf = [];
  if (!xml) return xf;
  const d = X().plain(X().parse(xml).documentElement);
  const CELL = root.WPaper.CELL, first = X().kid(X().kid(d, 'fonts'), 'font'), first$ = k => X().attr(X().kid(first, k), 'val');
  // older files of ours named a font the page never showed, and counted column widths as Excel's own window does
  xf.old = first$('name') === 'Malgun Gothic' && +first$('sz') === 11 && /<Application>Workspace</.test(await zip.text('docProps/app.xml') || '');
  xf.digit = xf.old ? 7 : digitPx(first$('name') || 'Calibri', +first$('sz') || 11);
  const usual = { size: xf.old ? 11 : CELL.size, font: xf.old ? 'Malgun Gothic' : CELL.font };
  const fmts = Object.assign({}, BUILTIN);
  for (const f of X().kids(X().kid(d, 'numFmts'), 'numFmt')) fmts[X().attr(f, 'numFmtId')] = X().attr(f, 'formatCode');
  const fonts = X().kids(X().kid(d, 'fonts'), 'font').map(f => {
   const o = {};
   const on = n => { const e = X().kid(f, n); return e && !/^(0|false)$/.test(X().attr(e, 'val') || ''); };
   if (on('b')) o.b = 1; if (on('i')) o.i = 1; if (on('strike')) o.s = 1;
   const u = X().kid(f, 'u'); if (u && X().attr(u, 'val') !== 'none') o.u = 1;
   const c = colorOf(X().kid(f, 'color')); if (c && c !== '000000') o.color = c;
   const sz = X().attr(X().kid(f, 'sz'), 'val'); if (sz && +sz !== usual.size) o.size = +sz;
   const nm = X().attr(X().kid(f, 'name'), 'val'); if (nm && nm !== usual.font) o.font = nm;
   return o;
  });
  const fills = X().kids(X().kid(d, 'fills'), 'fill').map(f => {
   const p = X().kid(f, 'patternFill');
   if (!p || (X().attr(p, 'patternType') || 'none') === 'none') return null;
   return colorOf(X().kid(p, 'fgColor')) || colorOf(X().kid(p, 'bgColor'));
  });
  const borders = X().kids(X().kid(d, 'borders'), 'border').map(b => {
   const map = { l: parseSide(X().kid(b, 'left')), r: parseSide(X().kid(b, 'right')), t: parseSide(X().kid(b, 'top')), b: parseSide(X().kid(b, 'bottom')) };
   const any = map.l || map.r || map.t || map.b;
   if (!any) return null;
   const allThin = map.l && map.r && map.t && map.b && ['l', 'r', 't', 'b'].every(k => map[k].style === 'thin' && map[k].color === '000000');
   return allThin ? { simple: true } : { sides: map };
  });
  const dxfs = X().kids(X().kid(d, 'dxfs'), 'dxf').map(x => {
   const o = {};
   const fe = X().kid(x, 'font');
   if (fe) { if (X().kid(fe, 'b')) o.b = 1; const c = colorOf(X().kid(fe, 'color')); if (c) o.color = c; }
   const fl = X().kid(x, 'fill');
   if (fl) { const pf = X().kid(fl, 'patternFill'); const bg = pf && (colorOf(X().kid(pf, 'bgColor')) || colorOf(X().kid(pf, 'fgColor'))); if (bg) o.bg = bg; }
   return o;
  });
  for (const x of X().kids(X().kid(d, 'cellXfs'), 'xf')) {
   const s = Object.assign({}, fonts[+X().attr(x, 'fontId') || 0] || {});
   const fill = fills[+X().attr(x, 'fillId') || 0]; if (fill) s.bg = fill;
   const fmt = fmts[X().attr(x, 'numFmtId') || 0]; if (fmt && fmt !== 'General') s.fmt = fmt;
   const bd = borders[+X().attr(x, 'borderId') || 0];
   if (bd) { if (bd.simple) s.border = 1; else s.borders = bd.sides; }
   const al = X().kid(x, 'alignment');
   if (al) {
    const h = X().attr(al, 'horizontal'); if (h && h !== 'general') s.align = h === 'centerContinuous' ? 'center' : h;
    const v = X().attr(al, 'vertical'); if (v) s.valign = v === 'center' ? 'middle' : v;
    if (/^(1|true)$/.test(X().attr(al, 'wrapText') || '')) s.wrap = 1;
   }
   xf.push(Object.keys(s).length ? s : null);
  }
  xf._dxfs = dxfs;
  return xf;
 }

 async function read(bytes) {
  const zip = root.WZip.readZip(bytes);
  let wbPath = 'xl/workbook.xml';
  const rr = X().relsMap(await zip.text('_rels/.rels'), '');
  for (const id in rr) if (rr[id].type === 'officeDocument') wbPath = rr[id].target;
  const base = wbPath.replace(/\/[^/]*$/, '');
  const wb = X().parse(await zip.text(wbPath)).documentElement;
  const rels = X().relsMap(await zip.text(base + '/_rels/' + wbPath.replace(/^.*\//, '') + '.rels'), base);
  const shared = [];
  const ssPath = Object.values(rels).find(r => r.type === 'sharedStrings');
  const ssx = await zip.text(ssPath ? ssPath.target : base + '/sharedStrings.xml');
  if (ssx) for (const si of X().kids(X().parse(ssx).documentElement, 'si')) shared.push(X().all(si, 't').filter(t => X().ln(t.parentNode) !== 'rPh').map(t => t.textContent).join(''));
  const xf = await readStyles(zip, base);
  const date1904 = /^(1|true)$/.test(X().attr(X().kid(wb, 'workbookPr'), 'date1904') || '');
  const names = {};
  const printAreas = {};
  for (const dn of X().kids(X().kid(wb, 'definedNames'), 'definedName')) {
   const nm = X().attr(dn, 'name');
   const val = String(dn.textContent || '').trim();
   if (nm === '_xlnm.Print_Area') { const ls = X().attr(dn, 'localSheetId'); if (ls != null) printAreas[+ls] = val.split(/,(?=(?:[^']*'[^']*')*[^']*$)/).map(q => q.replace(/^.*!/, '').replace(/\$/g, '')).join(','); continue; }
   if (nm && !/^_xlnm\./.test(nm)) names[nm] = root.WXlCompat.fromXlsx(val);
  }
  const sheets = [];
  for (const s of X().kids(X().kid(wb, 'sheets'), 'sheet')) {
   const rel = rels[X().rid(s)];
   const name = X().attr(s, 'name') || (WT('시트{0}', sheets.length + 1));
   const hidden = X().attr(s, 'state') && X().attr(s, 'state') !== 'visible';
   if (!rel || rel.type !== 'worksheet') { continue; }
   const xml = await zip.text(rel.target);
   if (!xml) continue;
   const wsDoc = X().plain(X().parse(xml).documentElement);
   const sheet = readSheet(wsDoc, shared, xf, date1904, xml, name);
   sheet.name = name; if (hidden) sheet.hidden = true;
   if (printAreas[sheets.length]) sheet.print = Object.assign(sheet.print || {}, { area: printAreas[sheets.length] });
   // Sheet rels for comments and drawings (charts)
   const sRelPath = rel.target.replace(/([^/]*)$/, '_rels/$1.rels');
   const sRels = X().relsMap(await zip.text(sRelPath), rel.target.replace(/\/[^/]*$/, ''));
   for (const r of Object.values(sRels)) {
    if (/^comments$/i.test(r.type)) {
     const cx = await zip.text(r.target);
     if (cx) for (const cm of X().all(X().parse(cx).documentElement, 'comment')) {
      const ref = String(X().attr(cm, 'ref') || '').replace(/:.*/, ''); // Hancom writes E3:E3
      const txt = X().all(cm, 't').map(t => t.textContent).join('').trim();
      if (ref && txt) { sheet.cells[ref] = sheet.cells[ref] || {}; sheet.cells[ref].note = txt; }
     }
    } else if (/^drawing$/i.test(r.type)) {
     const dx = await zip.text(r.target);
     if (dx) {
      const dDoc = X().parse(dx).documentElement;
      const dRels = X().relsMap(await zip.text(r.target.replace(/([^/]*)$/, '_rels/$1.rels')), r.target.replace(/\/[^/]*$/, ''));
      const charts = [];
      for (const chRef of X().all(dDoc, 'chart')) {
       const cr = dRels[X().rid(chRef)];
       if (!cr) continue;
       const chXml = await zip.text(cr.target);
       if (!chXml) continue;
       const chDoc = X().parse(chXml).documentElement;
       const made = root.WChartXml.readXlsx(chDoc, sheet.name), an = (() => { let n = chRef; while (n && !/Anchor$/.test(X().ln(n))) n = n.parentElement; return n; })(); if (made) charts.push(Object.assign(made, an ? root.WChartXml.placeXlsx(an, sheet) : { x: 70 + charts.length * 24, y: 48 + charts.length * 24, w: 420, h: 260 }));
      }
      if (charts.length) sheet.charts = charts;
     }
    }
   }
   sheets.push(sheet);
  }
  if (!sheets.length) sheets.push({ name: WT('시트1'), cells: {} });
  // choices taken from cells: the ones this app put aside itself become a plain list again
  const LS = root.WXlCompat.LISTS, tmp = new (FM().Book)(sheets, names); sheets.forEach((s, i) => (s.dv || []).forEach(d => { if (!d.src) return; d.list = root.WXlCompat.choices(tmp, i, d); if (d.src.replace(/'/g, '').startsWith(LS + '!')) delete d.src; }));
  if (sheets.length > 1 && sheets[sheets.length - 1].name === LS && sheets[sheets.length - 1].hidden) sheets.pop();
  let active = +(X().attr(X().path(wb, 'bookViews', 'workbookView'), 'activeTab') || 0);
  if (active >= sheets.length) active = 0;
  const model = { kind: 'sheets', sheets, active };
  if (Object.keys(names).length) model.names = names;
  return model;
 }

 // plain value lists are read; other kinds of condition leave their rows hidden and only the arrows stay
 function readFilter(el) {
  const range = el && String(X().attr(el, 'ref') || '').replace(/\$/g, ''), [a, b] = (range || '').split(':').map(s => FM().parseAddr(s)); if (!a || !b) return null; const keep = {}; let live = true;
  for (const fc of X().kids(el, 'filterColumn')) { const f = X().kid(fc, 'filters'); if (!f || X().kids(f, 'dateGroupItem').length) { if (X().kids(fc).length) live = false; continue; } keep[a.c + +X().attr(fc, 'colId')] = X().kids(f, 'filter').map(x => X().attr(x, 'val') || '').concat(/^(1|true)$/.test(X().attr(f, 'blank') || '') ? [''] : []); }
  return { range, r0: a.r, r1: b.r, live, keep: live ? keep : {} };
 }
 function readSheet(ws, shared, xf, date1904, rawXml, sheetName) {
  const cells = {}, cols = {}, rows = {}, merges = [];
  const sharedF = {}, arrs = [], out = { row: {}, col: {} }, marks = { row: new Set(), col: new Set() }, high = { row: {}, col: {} }, yes = v => /^(1|true)$/.test(v || ''), filter = readFilter(X().kid(ws, 'autoFilter'));
  const wide = w => Math.round(w * xf.digit + (xf.old ? 5 : 0)), fp = X().kid(ws, 'sheetFormatPr'), CELL = root.WPaper.CELL, base = +X().attr(fp, 'defaultColWidth'), tall = +X().attr(fp, 'defaultRowHeight');
  const defW = xf.old || !xf.digit ? CELL.w : base ? wide(base) : Math.ceil(((+X().attr(fp, 'baseColWidth') || 8) * xf.digit + 5) / 8) * 8, defH = xf.old || !tall ? CELL.h : Math.round(tall / .75); // Excel rounds its starting width up to 8 px
  for (const c of X().kids(X().kid(ws, 'cols'), 'col')) {
   const w = parseFloat(X().attr(c, 'width')), ol = +X().attr(c, 'outlineLevel') || 0; for (let k = +X().attr(c, 'min'); (ol || yes(X().attr(c, 'collapsed'))) && k <= Math.min(+X().attr(c, 'max'), 300); k++) { if (yes(X().attr(c, 'collapsed'))) marks.col.add(k - 1); if (ol) { out.col[FM().colName(k - 1)] = Math.min(ol, 7); if (w) high.col[FM().colName(k - 1)] = wide(w); } }
   if (!w || /^(1|true)$/.test(X().attr(c, 'hidden') || '')) { if (/^(1|true)$/.test(X().attr(c, 'hidden') || '')) for (let k = +X().attr(c, 'min'); k <= Math.min(+X().attr(c, 'max'), 300); k++) cols[FM().colName(k - 1)] = 0; continue; }
   for (let k = +X().attr(c, 'min'); k <= Math.min(+X().attr(c, 'max'), 300); k++) cols[FM().colName(k - 1)] = wide(w);
  }
  for (const r of X().kids(X().kid(ws, 'sheetData'), 'row')) {
   const ht = parseFloat(X().attr(r, 'ht'));
   const rn = X().attr(r, 'r'), ol = +X().attr(r, 'outlineLevel') || 0; if (yes(X().attr(r, 'collapsed'))) marks.row.add(rn - 1); if (ol) { out.row[rn] = Math.min(ol, 7); if (ht && yes(X().attr(r, 'customHeight'))) high.row[rn] = Math.round(ht / 0.75); }
   if (/^(1|true)$/.test(X().attr(r, 'hidden') || '')) { if (!filter || !filter.live || +rn <= filter.r0 + 1 || +rn > filter.r1 + 1) rows[rn] = 0; else if (ht && /^(1|true)$/.test(X().attr(r, 'customHeight') || '')) rows[rn] = Math.round(ht / 0.75); }
   else if (ht && /^(1|true)$/.test(X().attr(r, 'customHeight') || '')) rows[rn] = Math.round(ht / 0.75);
   let col = -1;
   for (const c of X().kids(r, 'c')) {
    let ref = X().attr(c, 'r');
    if (!ref) { col++; ref = FM().colName(col) + rn; } else col = FM().parseAddr(ref).c;
    const t = X().attr(c, 't');
    const s = xf[+(X().attr(c, 's') || 0)];
    const vEl = X().kid(c, 'v'), fEl = X().kid(c, 'f');
    let v = vEl ? vEl.textContent : null;
    if (t === 's') v = shared[+v] != null ? shared[+v] : '';
    else if (t === 'inlineStr') v = X().all(c, 't').map(x => x.textContent).join('');
    else if (t === 'b') v = v === '1';
    else if (t === 'e') v = v;
    else if (t === 'str') v = v == null ? '' : v;
    if (!fEl && (t === 's' || t === 'inlineStr' || t === 'str') && /^(=.|')/.test(v)) v = "'" + v; // words that only look like a formula stay words
    else if (/^(s|b|e|inlineStr|str)$/.test(t || '')) ;
    else if (v != null && t !== 'd') { v = Number(v); if (date1904 && s && s.fmt && /[ymd]/i.test(s.fmt)) v += 1462; }
    const cell = {};
    if (fEl) {
     const ft = X().attr(fEl, 't');
     let f = fEl.textContent;
     if (ft === 'shared') {
      const si = X().attr(fEl, 'si');
      if (f) sharedF[si] = { f, at: FM().parseAddr(ref) };
      else if (sharedF[si]) { const m = sharedF[si], p = FM().parseAddr(ref); f = FM().shift('=' + m.f, p.r - m.at.r, p.c - m.at.c).slice(1); }
     }
     if (f && ft === 'array' && X().attr(fEl, 'ref')) arrs.push([ref, X().attr(fEl, 'ref')]);
     if (f) { cell.v = '=' + root.WXlCompat.fromXlsx(f); if (v != null) cell.c = v; }
     else if (v != null) cell.v = v;
    } else if (v != null && v !== '') cell.v = v;
    if (s) cell.s = Object.assign({}, s);
    if (cell.v != null || cell.s) cells[ref] = cell;
   }
  }
  root.WXlCompat.clear(cells, arrs);
  for (const m of X().kids(X().kid(ws, 'mergeCells'), 'mergeCell')) merges.push(X().attr(m, 'ref'));
  const sheet = { cells, cols, rows, merges }, op = X().path(ws, 'sheetPr', 'outlinePr');
  if (Object.keys(out.row).length || Object.keys(out.col).length) { sheet.outline = { row: out.row, col: out.col }; if (op && /^(0|false)$/.test(X().attr(op, 'summaryBelow') || '')) sheet.outline.above = true; if (op && /^(0|false)$/.test(X().attr(op, 'summaryRight') || '')) sheet.outline.left = true; for (const ax of ['row', 'col']) root.WOutline.settle(sheet, ax, marks[ax], high[ax]); }
  if (filter) sheet.filter = { range: filter.range, keep: filter.keep };
  const scen = X().kids(X().kid(ws, 'scenarios'), 'scenario').map(s => ({ name: X().attr(s, 'name') || '경우', cells: Object.fromEntries(X().kids(s, 'inputCells').filter(c => FM().parseAddr(X().attr(c, 'r') || '')).map(c => { const v = X().attr(c, 'val') || ''; return [X().attr(c, 'r'), /^(true|false)$/i.test(v) ? /^t/i.test(v) : v !== '' && String(+v) === v ? +v : v]; })) })).filter(s => Object.keys(s.cells).length);
  if (scen.length) sheet.scen = scen;
  const tcEl = X().path(ws, 'sheetPr', 'tabColor');
  if (tcEl) { const tc = colorOf(tcEl); if (tc) sheet.tabColor = tc; }
  const spEl = X().kid(ws, 'sheetProtection');
  if (spEl && /^(1|true)$/.test(X().attr(spEl, 'sheet') || '')) sheet.protected = true;
  if (rawXml) {
   const sm = /<!--ws-sparks:([\s\S]*?)-->/.exec(rawXml);
   if (sm) {
    try {
     const map = JSON.parse(sm[1].replace(/--\\u003e/g, '-->'));
     for (const ref in map) { sheet.cells[ref] = sheet.cells[ref] || {}; sheet.cells[ref].spark = map[ref]; }
    } catch (_) {}
   }
  }
  { const got = root.WXlCompat.sparks(ws, sheetName); for (const ref in got) { const c = sheet.cells[ref] = sheet.cells[ref] || {}; if (!c.spark) c.spark = got[ref]; } }
  const pane = X().all(ws, 'pane')[0];
  if (pane && /frozen/.test(X().attr(pane, 'state') || '')) sheet.freeze = { r: +(X().attr(pane, 'ySplit') || 0), c: +(X().attr(pane, 'xSplit') || 0) };
  const gl = X().all(ws, 'sheetView')[0];
  if (gl && X().attr(gl, 'showGridLines') === '0') sheet.noGrid = true;
  // conditional formatting
  const cfList = [];
  const OPS = { greaterThan: 'gt', greaterThanOrEqual: 'ge', lessThan: 'lt', lessThanOrEqual: 'le', equal: 'eq', notEqual: 'ne', between: 'between' };
  for (const cf of X().kids(ws, 'conditionalFormatting')) for (const range of (X().attr(cf, 'sqref') || '').trim().split(/\s+/)) for (const rule of X().kids(cf, 'cfRule')) {
   const at = n => X().attr(rule, n), tp = at('type'), dxf = xf._dxfs && at('dxfId') != null && xf._dxfs[+at('dxfId')] || {}, fs = X().kids(rule, 'formula').map(f => root.WXlCompat.fromXlsx(f.textContent)), prio = +at('priority') || 0, unq = s => /^"[\s\S]*"$/.test(s || '') ? s.slice(1, -1).replace(/""/g, '"') : s || '';
   const put = o => cfList.push(Object.assign({ range }, o, { prio }));
   if (tp === 'cellIs' && OPS[at('operator')]) put(Object.assign({ type: OPS[at('operator')], val: unq(fs[0]) }, fs[1] != null ? { val2: unq(fs[1]) } : {}, dxf));
   else if (tp === 'duplicateValues' || tp === 'uniqueValues') put(Object.assign({ type: tp === 'uniqueValues' ? 'uniq' : 'dup' }, dxf));
   else if (tp === 'containsText' && at('text')) put(Object.assign({ type: 'contains', val: at('text') }, dxf));
   else if (tp === 'containsBlanks') put(Object.assign({ type: 'blank' }, dxf));
   else if (tp === 'top10') put(Object.assign({ type: at('bottom') === '1' ? 'bottom' : 'top', val: at('rank') || '10' }, at('percent') === '1' ? { percent: 1 } : {}, dxf));
   else if (tp === 'aboveAverage') put(Object.assign({ type: at('aboveAverage') === '0' ? 'below' : 'above' }, dxf));
   else if (tp === 'dataBar') put({ type: 'dataBar', barColor: colorOf(X().all(rule, 'color')[0]) || '0B57D0' });
   else if (tp === 'colorScale') { const cols = X().all(rule, 'color').map(c => colorOf(c)).filter(Boolean); put({ type: 'colorScale', colors: cols.length >= 2 ? cols : ['F8B4AE', 'A8DAB5'] }); }
   else if (tp === 'iconSet') { const ic = X().kid(rule, 'iconSet'), nm = X().attr(ic, 'iconSet') || '3TrafficLights1'; put(Object.assign({ type: 'icons', set: /Arrow|Triangle/.test(nm) ? 'arrows' : /Symbol/.test(nm) ? 'marks' : 'lights' }, X().attr(ic, 'reverse') === '1' ? { reverse: 1 } : {})); }
   else if (fs[0]) put(Object.assign({ type: 'formula', formula: fs[0] }, dxf)); // every other kind also carries the formula it stands for
  }
  cfList.sort((a, b) => a.prio - b.prio); cfList.forEach(r => delete r.prio);
  if (cfList.length) sheet.cf = cfList;
  // data validations
  const dvList = [];
  for (const dv of X().kids(X().kid(ws, 'dataValidations'), 'dataValidation')) {
   const range = X().attr(dv, 'sqref') || '';
   const tp = X().attr(dv, 'type') || 'list';
   const f1 = (X().kid(dv, 'formula1') || {}).textContent || '';
   const f2 = (X().kid(dv, 'formula2') || {}).textContent || '';
   const src = tp === 'list' && f1 && !/^"/.test(f1.trim()) ? f1.trim() : ''; if (src) { for (const one of range.split(/\s+/).filter(Boolean)) dvList.push({ range: one, type: 'list', list: [], src }); continue; }
   const items = f1.replace(/^"|"$/g, '').replace(/""/g, '"').split(',').map(s => s.trim()).filter(Boolean);
   // one rule can cover several separate ranges; TRUE,FALSE is how checkbox cells are written
   for (const one of range.split(/\s+/).filter(Boolean)) dvList.push(tp === 'list' ? (/^true,false$/i.test(items.join()) ? { range: one, type: 'check' } : { range: one, type: 'list', list: items }) : (op => op === 'greaterThanOrEqual' ? { range: one, type: tp, min: f1, max: '' } : op === 'lessThanOrEqual' ? { range: one, type: tp, min: '', max: f1 } : op === 'equal' ? { range: one, type: tp, min: f1, max: f1 } : { range: one, type: tp, min: f1, max: f2 })(X().attr(dv, 'operator')));
  }
  if (dvList.length) sheet.dv = dvList;
  // print setup
  const ps = X().kid(ws, 'pageSetup');
  const po = X().kid(ws, 'printOptions'), fit = /^(1|true)$/.test(X().attr(X().path(ws, 'sheetPr', 'pageSetUpPr'), 'fitToPage') || '');
  if (ps || po) {
   sheet.print = {
    orient: ps && X().attr(ps, 'orientation') === 'landscape' ? 'landscape' : 'portrait',
    fitW: ps && fit ? +(X().attr(ps, 'fitToWidth') ?? 1) : 0,
    fitH: ps && fit ? +(X().attr(ps, 'fitToHeight') ?? 1) : 0,
    gridlines: !!(po && X().attr(po, 'gridLines') === '1')
   };
  }
  if (defW !== CELL.w) sheet.defW = defW; if (defH !== CELL.h) sheet.defH = defH;
  return sheet;
 }

 // ================= WRITE =================
 // a rule holds at most 255 letters of choices and none with a comma; longer lists go to a hidden sheet
 function longChoices(model) {
  const cells = {}; let col = 0; const sheets = model.sheets.map(sh => { if (!(sh.dv || []).some(d => d.type === 'list' && !d.src && ((d.list || []).join(',').length > 255 || (d.list || []).some(t => String(t).includes(','))))) return sh; return Object.assign({}, sh, { dv: sh.dv.map(d => { if (d.type !== 'list' || d.src || (d.list || []).join(',').length <= 255 && !(d.list || []).some(t => String(t).includes(','))) return d; const c = FM().colName(col++); d.list.forEach((t, i) => { cells[c + (i + 1)] = { v: "'" + t }; }); return Object.assign({}, d, { src: root.WXlCompat.LISTS + '!$' + c + '$1:$' + c + '$' + d.list.length }); }) }); });
  return col ? Object.assign({}, model, { sheets: sheets.concat({ name: root.WXlCompat.LISTS, hidden: true, cells, cols: {}, rows: {}, merges: [] }) }) : model;
 }
 async function write(model) {
  model = longChoices(model);
  const book = new (FM().Book)(model.sheets, model.names);
  const strings = [], strIdx = new Map();
  const sstr = s => { s = String(s); if (!strIdx.has(s)) { strIdx.set(s, strings.length); strings.push(s); } return strIdx.get(s); };
  const borderXmlOf = (bd) => {
   const s = (tag, o) => !o || o.style === 'none' ? `<${tag}/>` : `<${tag} style="${o.style || 'thin'}"><color rgb="FF${o.color || '000000'}"/></${tag}>`;
   return `<border>${s('left', bd.l)}${s('right', bd.r)}${s('top', bd.t)}${s('bottom', bd.b)}<diagonal/></border>`;
  };
  const styles = { fonts: [`<font><sz val="${root.WPaper.CELL.size}"/><name val="${root.WPaper.CELL.font}"/><family val="2"/></font>`], fontKey: new Map(), fills: ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], fillKey: new Map(), borders: ['<border><left/><right/><top/><bottom/><diagonal/></border>', '<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border>'], borderKey: new Map(), dxfs: [], numFmts: [], xfs: ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'], key: new Map([['', 0]]) };
  const fmtId = code => { const b = Object.keys(BUILTIN).find(k => BUILTIN[k] === code); if (b != null) return +b; let i = styles.numFmts.indexOf(code); if (i < 0) { styles.numFmts.push(code); i = styles.numFmts.length - 1; } return 164 + i; };
  const borderIdOf = s => {
   if (s.borders) {
    const k = JSON.stringify(s.borders);
    if (!styles.borderKey.has(k)) { styles.borderKey.set(k, styles.borders.length); styles.borders.push(borderXmlOf(s.borders)); }
    return styles.borderKey.get(k);
   }
   return s.border ? 1 : 0;
  };
  const styleIdx = s => {
   if (!s) return 0;
   const key = JSON.stringify(s);
   if (styles.key.has(key)) return styles.key.get(key);
   let font = 0;
   if (s.b || s.i || s.u || s.s || s.color || s.size || s.font) {
    const fXml = `<font>${s.b ? '<b/>' : ''}${s.i ? '<i/>' : ''}${s.s ? '<strike/>' : ''}${s.u ? '<u/>' : ''}<sz val="${s.size || root.WPaper.CELL.size}"/>${s.color ? `<color rgb="FF${s.color}"/>` : ''}<name val="${X().esc(s.font || root.WPaper.CELL.font)}"/><family val="2"/></font>`;
    if (!styles.fontKey.has(fXml)) { styles.fontKey.set(fXml, styles.fonts.length); styles.fonts.push(fXml); }
    font = styles.fontKey.get(fXml);
   }
   let fill = 0;
   if (s.bg) {
    const flXml = `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.bg}"/><bgColor indexed="64"/></patternFill></fill>`;
    if (!styles.fillKey.has(flXml)) { styles.fillKey.set(flXml, styles.fills.length); styles.fills.push(flXml); }
    fill = styles.fillKey.get(flXml);
   }
   const bid = borderIdOf(s);
   const nf = s.fmt ? fmtId(s.fmt) : 0;
   const al = (s.align || s.valign || s.wrap) ? `<alignment${s.align ? ` horizontal="${s.align}"` : ''}${s.valign ? ` vertical="${s.valign === 'middle' ? 'center' : s.valign}"` : ''}${s.wrap ? ' wrapText="1"' : ''}/>` : '';
   styles.xfs.push(`<xf numFmtId="${nf}" fontId="${font}" fillId="${fill}" borderId="${bid}" xfId="0"${nf ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''}${bid ? ' applyBorder="1"' : ''}${al ? ' applyAlignment="1">' + al + '</xf>' : '/>'}`);
   const idx = styles.xfs.length - 1;
   styles.key.set(key, idx);
   return idx;
  };
  const files = [];
  const sheetEntries = [];
  const extraCt = [];
  let chartSeq = 0, drawingSeq = 0, commentSeq = 0;
  const XC = root.WXlCompat, fileNames = XC.sheetNames(model.sheets.map(s => s.name)), renamed = new Map(model.sheets.map((s, i) => [s.name, fileNames[i]]).filter(([a, b]) => a !== b)), FX = f => X().esc(XC.toXlsx(f, renamed.size ? renamed : null)), longLists = []; let dynamic = false;
  model.sheets.forEach((sh, si) => {
   const arrs = XC.arrays(book, si), under = new Map(); arrs.forEach(q => q.cells.forEach(([a, v]) => under.set(a, v)));
   const byRow = new Map();
   const notes = [];
   for (const a in sh.cells) { const p = FM().parseAddr(a); if (!p) continue; if (!byRow.has(p.r)) byRow.set(p.r, []); byRow.get(p.r).push([p.c, a]); if (sh.cells[a].note) notes.push([a, sh.cells[a].note]); }
   for (const a of under.keys()) if (!sh.cells[a]) { const p = FM().parseAddr(a); if (!byRow.has(p.r)) byRow.set(p.r, []); byRow.get(p.r).push([p.c, a]); }
   const filtered = new Set(sh.filter && sh.filter.hidden || []); filtered.forEach(r => { if (!byRow.has(r)) byRow.set(r, []); });
   for (const k in sh.rows || {}) if (sh.rows[k] === 0 && !byRow.has(k - 1)) byRow.set(k - 1, []); // empty hidden rows
   const OL = root.WOutline, shutAt = { row: new Set(), col: new Set() }, deep = { row: OL.levels(sh, 'row'), col: OL.levels(sh, 'col') }; for (const ax of ['row', 'col']) for (const g of OL.groups(sh, ax)) if (g.shut && g.at >= 0) shutAt[ax].add(g.at);
   for (const r of Object.keys(deep.row).map(k => k - 1).concat(Array.from(shutAt.row))) if (!byRow.has(r)) byRow.set(r, []);
   const rowsXml = [];
   let maxR = 0, maxC = 0;
   for (const r of Array.from(byRow.keys()).sort((a, b) => a - b)) {
    const cs = byRow.get(r).sort((a, b) => a[0] - b[0]);
    const real = sh.rows && sh.rows[r + 1], ht = real === 0 && OL.real(sh, 'row', r) || real, gone = real === 0;
    let x = `<row r="${r + 1}"${ht ? ` ht="${(ht * 0.75).toFixed(2)}" customHeight="1"` : ''}${gone || filtered.has(r) ? ' hidden="1"' : ''}${deep.row[r + 1] ? ` outlineLevel="${deep.row[r + 1]}"` : ''}${shutAt.row.has(r) ? ' collapsed="1"' : ''}>`;
    for (const [c, a] of cs) {
     maxR = Math.max(maxR, r); maxC = Math.max(maxC, c);
     let cell = sh.cells[a]; if (under.has(a) && (!cell || cell.v == null || cell.v === '')) { const v = under.get(a); cell = { s: cell && cell.s, v: FM().isErr(v) ? '' : typeof v === 'string' && /^(=.|')/.test(v) ? "'" + v : v }; }
     const st = styleIdx(cell.s);
     const sAttr = st ? ` s="${st}"` : '';
     const v = cell.v;
     if (typeof v === 'string' && v[0] === '=' && v.length > 1) {
      const val = book.value(si, a);
      const f = FX(v.slice(1)), ar = arrs.get(a), fo = ar ? `<f t="array" ref="${ar.ref}">` : '<f>', cm = ar ? ' cm="1"' : ''; if (ar) dynamic = true;
      if (typeof val === 'number') { if (isFinite(val)) x += `<c r="${a}"${sAttr}${cm}>${fo}${f}</f><v>${val}</v></c>`; else x += `<c r="${a}"${sAttr} t="e"${cm}>${fo}${f}</f><v>#NUM!</v></c>`; }
      else if (typeof val === 'boolean') x += `<c r="${a}"${sAttr} t="b"${cm}>${fo}${f}</f><v>${val ? 1 : 0}</v></c>`;
      else if (FM().isErr(val)) x += `<c r="${a}"${sAttr} t="e"${cm}>${fo}${f}</f><v>${val === '#CIRC!' ? '#REF!' : val}</v></c>`;
      else x += `<c r="${a}"${sAttr} t="str"${cm}>${fo}${f}</f><v>${X().esc(val == null ? '' : val)}</v></c>`;
     } else if (typeof v === 'number') { if (isFinite(v)) x += `<c r="${a}"${sAttr}><v>${v}</v></c>`; else x += `<c r="${a}"${sAttr}/>`; }
     else if (typeof v === 'boolean') x += `<c r="${a}"${sAttr} t="b"><v>${v ? 1 : 0}</v></c>`;
     else if (v == null || v === '') x += `<c r="${a}"${sAttr}/>`;
     else {
      const sv = String(v);
      if (/^-?\d+(\.\d+)?$/.test(sv) && !/^0\d/.test(sv) && sv.length < 16) x += `<c r="${a}"${sAttr}><v>${sv}</v></c>`;
      else x += `<c r="${a}"${sAttr} t="s"><v>${sstr(sv[0] === "'" ? sv.slice(1) : sv)}</v></c>`;
     }
    }
    rowsXml.push(x + '</row>');
   }
   const usualW = sh.defW || root.WPaper.CELL.w, usualH = sh.defH || root.WPaper.CELL.h, chars = px => Math.max(1, px / digitPx(root.WPaper.CELL.font, root.WPaper.CELL.size)).toFixed(4);
   const colKeys = new Set(Object.keys(sh.cols || {}).concat(Object.keys(deep.col), Array.from(shutAt.col, c => FM().colName(c)))), colXml = Array.from(colKeys).map(k => [FM().colIndex(k), sh.cols && sh.cols[k] != null ? sh.cols[k] : usualW]).sort((a, b) => a[0] - b[0]).map(([c, w]) => { const lv = deep.col[FM().colName(c)], own = OL.real(sh, 'col', c) || (lv ? usualW : 0); return `<col min="${c + 1}" max="${c + 1}" width="${chars(w === 0 && !own ? usualW : w || own)}"${w === 0 ? ' hidden="1"' : ''} customWidth="1"${lv ? ` outlineLevel="${lv}"` : ''}${shutAt.col.has(c) ? ' collapsed="1"' : ''}/>`; }).join('');
   let pane = '';
   if (sh.freeze && (sh.freeze.r || sh.freeze.c)) {
    const tl = FM().addr(sh.freeze.r || 0, sh.freeze.c || 0);
    const which = sh.freeze.r && sh.freeze.c ? 'bottomRight' : sh.freeze.r ? 'bottomLeft' : 'topRight';
    pane = `<pane${sh.freeze.c ? ` xSplit="${sh.freeze.c}"` : ''}${sh.freeze.r ? ` ySplit="${sh.freeze.r}"` : ''} topLeftCell="${tl}" activePane="${which}" state="frozen"/>`;
   }
   const dim = byRow.size ? `A1:${FM().addr(maxR, maxC)}` : 'A1';
   const merges = (sh.merges || []).length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
   // conditionalFormatting
   let cfXml = '';
   if (sh.cf && sh.cf.length) {
    sh.cf.forEach((rule, i) => {
     const p = ` priority="${i + 1}"`, first = String(rule.range).split(':')[0].replace(/\$/g, ''), E = X().esc, wrap = x => { cfXml += `<conditionalFormatting sqref="${E(rule.range)}">${x}</conditionalFormatting>`; };
     if (rule.type === 'dataBar') return wrap(`<cfRule type="dataBar"${p}><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF${rule.barColor || '0B57D0'}"/></dataBar></cfRule>`);
     if (rule.type === 'colorScale') { const cols = (rule.colors || ['F8B4AE', 'A8DAB5']).slice(0, 3); return wrap(`<cfRule type="colorScale"${p}><colorScale>${cols.map((_, i) => `<cfvo type="${i === 0 ? 'min' : i === cols.length - 1 ? 'max' : 'percentile'}"${i > 0 && i < cols.length - 1 ? ' val="50"' : ''}/>`).join('')}${cols.map(c => `<color rgb="FF${c}"/>`).join('')}</colorScale></cfRule>`); }
     if (rule.type === 'icons') return wrap(`<cfRule type="iconSet"${p}><iconSet iconSet="${{ lights: '3TrafficLights1', marks: '3Symbols2' }[rule.set] || '3Arrows'}"${rule.reverse ? ' reverse="1"' : ''}><cfvo type="percent" val="0"/><cfvo type="percent" val="33"/><cfvo type="percent" val="67"/></iconSet></cfRule>`);
     const dxfId = styles.dxfs.length, d = ` dxfId="${dxfId}"${p}`, F = x => `<formula>${FX(x)}</formula>`, q = v => { const t = String(v == null ? '' : v).trim(), n = t.replace(/,/g, ''); return n !== '' && !isNaN(n) ? n : /^=/.test(t) ? t.slice(1) : /^\$?[A-Z]{1,3}\$?\d+$/.test(t) ? t : '"' + t.replace(/"/g, '""') + '"'; };
     styles.dxfs.push(`<dxf>${rule.color || rule.b ? `<font>${rule.b ? '<b/>' : ''}${rule.color ? `<color rgb="FF${rule.color}"/>` : ''}</font>` : ''}${rule.bg ? `<fill><patternFill patternType="solid"><bgColor rgb="FF${rule.bg}"/></patternFill></fill>` : ''}</dxf>`);
     const op = { gt: 'greaterThan', ge: 'greaterThanOrEqual', lt: 'lessThan', le: 'lessThanOrEqual', eq: 'equal', ne: 'notEqual', between: 'between' }[rule.type];
     if (op) wrap(`<cfRule type="cellIs"${d} operator="${op}">${F(q(rule.val))}${rule.type === 'between' ? F(q(rule.val2)) : ''}</cfRule>`);
     else if (rule.type === 'dup' || rule.type === 'uniq') wrap(`<cfRule type="${rule.type === 'dup' ? 'duplicateValues' : 'uniqueValues'}"${d}/>`);
     else if (rule.type === 'contains') wrap(`<cfRule type="containsText"${d} operator="containsText" text="${E(rule.val)}">${F('NOT(ISERROR(SEARCH("' + String(rule.val).replace(/"/g, '""') + '",' + first + ')))')}</cfRule>`);
     else if (rule.type === 'blank') wrap(`<cfRule type="containsBlanks"${d}>${F('LEN(TRIM(' + first + '))=0')}</cfRule>`);
     else if (rule.type === 'top' || rule.type === 'bottom') wrap(`<cfRule type="top10"${d}${rule.percent ? ' percent="1"' : ''}${rule.type === 'bottom' ? ' bottom="1"' : ''} rank="${Math.max(1, Math.min(1000, parseInt(rule.val, 10) || 10))}"/>`);
     else if (rule.type === 'above' || rule.type === 'below') wrap(`<cfRule type="aboveAverage"${d}${rule.type === 'below' ? ' aboveAverage="0"' : ''}/>`);
     else if (rule.type === 'formula' && rule.formula) wrap(`<cfRule type="expression"${d}>${F(String(rule.formula).replace(/^=/, ''))}</cfRule>`);
    });
   }
   // dataValidations
   let dvXml = '';
   if (sh.dv && sh.dv.length) {
    dvXml = `<dataValidations count="${sh.dv.length}">` + sh.dv.map(d => d.type === 'check' ? Object.assign({}, d, { type: 'list', list: ['TRUE', 'FALSE'] }) : d).map(d => d.type === 'list'
     ? `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="${X().esc(d.range)}"><formula1>${d.src ? FX(String(d.src).replace(/^=/, '')) : '"' + X().esc((d.list || []).join(',').replace(/"/g, '""')) + '"'}</formula1></dataValidation>`
     : (lo => { const hi = d.max !== '' && d.max != null, a = `<dataValidation type="${d.type || 'whole'}" operator="${lo && hi ? 'between' : hi ? 'lessThanOrEqual' : 'greaterThanOrEqual'}" allowBlank="1" sqref="${X().esc(d.range)}">`; return a + `<formula1>${X().esc(lo ? d.min : hi ? d.max : '-1E+300')}</formula1>` + (lo && hi ? `<formula2>${X().esc(d.max)}</formula2>` : '') + '</dataValidation>'; })(d.min !== '' && d.min != null)).join('') + '</dataValidations>';
   }
   const scenXml = sh.scen && sh.scen.length ? '<scenarios>' + sh.scen.map(s => { const k = Object.keys(s.cells).slice(0, 32); return `<scenario name="${X().esc(s.name)}" locked="1" count="${k.length}">${k.map(a => `<inputCells r="${a}" val="${X().esc(typeof s.cells[a] === 'boolean' ? String(s.cells[a]).toUpperCase() : s.cells[a])}"/>`).join('')}</scenario>`; }).join('') + '</scenarios>' : '';
   let afXml = '';
   if (sh.filter) { const a = FM().parseAddr(sh.filter.range.split(':')[0]); afXml = `<autoFilter ref="${sh.filter.range}">` + Object.keys(sh.filter.keep || {}).sort((x, y) => x - y).map(c => { const k = sh.filter.keep[c]; return `<filterColumn colId="${c - a.c}"><filters${k.includes('') ? ' blank="1"' : ''}>${k.filter(t => t !== '').map(t => `<filter val="${X().esc(t)}"/>`).join('')}</filters></filterColumn>`; }).join('') + '</autoFilter>'; }
   // print options + sheetPr (tabColor & fitToPage)
   const pr = sh.print || {};
   const sprInner = (sh.tabColor ? `<tabColor rgb="FF${String(sh.tabColor).replace('#', '').toUpperCase().slice(0, 6)}"/>` : '') + (sh.outline && (sh.outline.above || sh.outline.left) ? `<outlinePr${sh.outline.above ? ' summaryBelow="0"' : ''}${sh.outline.left ? ' summaryRight="0"' : ''}/>` : '') + ((pr.fitW || pr.fitH) ? '<pageSetUpPr fitToPage="1"/>' : '');
   const sheetPr = sprInner ? `<sheetPr>${sprInner}</sheetPr>` : '';
   const sheetProt = sh.protected ? '<sheetProtection sheet="1"/>' : '';
   const sparks = {};
   for (const a in sh.cells) if (sh.cells[a] && sh.cells[a].spark) sparks[a] = sh.cells[a].spark;
   const sparkComment = Object.keys(sparks).length ? `<!--ws-sparks:${JSON.stringify(sparks).replace(/-->/g, '--\\u003e')}-->` : '';
   const printOpts = pr.gridlines ? '<printOptions gridLines="1"/>' : '';
   const pageSetup = `<pageSetup orientation="${pr.orient === 'landscape' ? 'landscape' : 'portrait'}"${pr.fitW || pr.fitH ? ` fitToWidth="${pr.fitW || 0}" fitToHeight="${pr.fitH || 0}"` : ''}/>`;
   // sheet rels (charts, comments)
   const sRels = [];
   let drawingTag = '';
   if (sh.charts && sh.charts.length) {
    const di = ++drawingSeq;
    const dRels = [];
    const anchors = [];
    sh.charts.forEach((ch, ci) => {
     const cid = ++chartSeq;
     const chXml = root.WChartXml.xlsxChart(ch, book, si, fileNames);
     files.push({ name: `xl/charts/chart${cid}.xml`, data: chXml });
     extraCt.push(`<Override PartName="/xl/charts/chart${cid}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
     dRels.push(`<Relationship Id="rId${ci + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${cid}.xml"/>`);
     anchors.push(root.WChartXml.xlsxAnchor(ch, sh, ci));
    });
    const dXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${anchors.join('')}</xdr:wsDr>`;
    files.push({ name: `xl/drawings/drawing${di}.xml`, data: dXml });
    files.push({ name: `xl/drawings/_rels/drawing${di}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${dRels.join('')}</Relationships>` });
    extraCt.push(`<Override PartName="/xl/drawings/drawing${di}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
    const rid = 'rId' + (sRels.length + 1);
    sRels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${di}.xml"/>`);
    drawingTag = `<drawing r:id="${rid}"/>`;
   }
   if (notes.length) {
    const cmId = ++commentSeq;
    const cmXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>사용자</author></authors><commentList>${notes.map(([ref, txt]) => `<comment ref="${ref}" authorId="0"><text><t xml:space="preserve">${X().esc(txt)}</t></text></comment>`).join('')}</commentList></comments>`;
    files.push({ name: `xl/comments${cmId}.xml`, data: cmXml });
    extraCt.push(`<Override PartName="/xl/comments${cmId}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/>`);
    const rid = 'rId' + (sRels.length + 1);
    sRels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments${cmId}.xml"/>`);
    const vid = 'rId' + (sRels.length + 1); sRels.push(`<Relationship Id="${vid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing" Target="../drawings/vmlDrawing${cmId}.vml"/>`); files.push({ name: `xl/drawings/vmlDrawing${cmId}.vml`, data: XC.vml(notes, cmId) }); drawingTag += `<legacyDrawing r:id="${vid}"/>`;
   }
   if (sRels.length) files.push({ name: `xl/worksheets/_rels/sheet${si + 1}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sRels.join('')}</Relationships>` });
   const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${sheetPr}<dimension ref="${dim}"/><sheetViews><sheetView workbookViewId="0"${sh.noGrid ? ' showGridLines="0"' : ''}${si === (model.active || 0) ? ' tabSelected="1"' : ''}>${pane}</sheetView></sheetViews><sheetFormatPr defaultColWidth="${chars(usualW)}" defaultRowHeight="${usualH * .75}" customHeight="1"${OL.top(sh, 'row') ? ` outlineLevelRow="${OL.top(sh, 'row')}"` : ''}${OL.top(sh, 'col') ? ` outlineLevelCol="${OL.top(sh, 'col')}"` : ''}/>${colXml ? '<cols>' + colXml + '</cols>' : ''}<sheetData>${rowsXml.join('')}</sheetData>${sheetProt}${scenXml}${afXml}${merges}${cfXml}${dvXml}${printOpts}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>${pageSetup}${drawingTag}${XC.sparkXml(Object.entries(sparks), fileNames[si])}${sparkComment}</worksheet>`;
   files.push({ name: `xl/worksheets/sheet${si + 1}.xml`, data: xml });
   sheetEntries.push(sh);
  });
  const safeName = (n, i) => fileNames[i];
  const dnItems = [];
  if (model.names) for (const [k, v] of Object.entries(model.names)) dnItems.push(`<definedName name="${X().esc(k)}">${FX(String(v).replace(/^=/, ''))}</definedName>`);
  model.sheets.forEach((sh, i) => { if (sh.print && sh.print.area) dnItems.push(`<definedName name="_xlnm.Print_Area" localSheetId="${i}">${String(sh.print.area).split(',').map(q => q.trim()).filter(Boolean).map(q => `'${X().esc(fileNames[i].replace(/'/g, "''"))}'!${X().esc(q.replace(/\$/g, '').replace(/([A-Z]+)(\d+)/gi, '$$$1$$$2'))}`).join(',')}</definedName>`); });
  model.sheets.forEach((sh, i) => { if (sh.filter) dnItems.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${X().esc(safeName(sh.name, i).replace(/'/g, "''"))}'!${sh.filter.range.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>`); });
  const dnXml = dnItems.length ? `<definedNames>${dnItems.join('')}</definedNames>` : '';
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="${model.active || 0}"/></bookViews><sheets>${model.sheets.map((s, i) => `<sheet name="${X().esc(safeName(s.name, i))}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${dnXml}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
  const n = model.sheets.length;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${model.sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>${dynamic ? `<Relationship Id="rId${n + 3}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sheetMetadata" Target="metadata.xml"/>` : ''}</Relationships>`;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${styles.numFmts.length ? `<numFmts count="${styles.numFmts.length}">${styles.numFmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${X().esc(f)}"/>`).join('')}</numFmts>` : ''}<fonts count="${styles.fonts.length}">${styles.fonts.join('')}</fonts><fills count="${styles.fills.length}">${styles.fills.join('')}</fills><borders count="${styles.borders.length}">${styles.borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${styles.xfs.length}">${styles.xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${styles.dxfs.length ? `<dxfs count="${styles.dxfs.length}">${styles.dxfs.join('')}</dxfs>` : ''}</styleSheet>`;
  const sst = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${strings.map(s => `<si><t xml:space="preserve">${X().esc(s)}</t></si>`).join('')}</sst>`;
  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${commentSeq ? '<Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/>' : ''}${dynamic ? '<Override PartName="/xl/metadata.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml"/>' : ''}<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${model.sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>${extraCt.join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  if (dynamic) files.push({ name: 'xl/metadata.xml', data: XC.METADATA });
  files.unshift(
   { name: '[Content_Types].xml', data: ct },
   { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>' },
   { name: 'xl/workbook.xml', data: wb },
   { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
   { name: 'xl/styles.xml', data: stylesXml },
   { name: 'xl/sharedStrings.xml', data: sst },
   { name: 'docProps/core.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>` },
   { name: 'docProps/app.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Workspace</Application></Properties>' }
  );
  return root.WZip.writeZip(files);
 }

 root.WXlsx = { read, write, BUILTIN };
})(typeof window !== 'undefined' ? window : globalThis);
