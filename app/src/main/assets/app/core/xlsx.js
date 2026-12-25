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
 async function readStyles(zip, base) {
  const xml = await zip.text(base + '/styles.xml');
  const xf = [];
  if (!xml) return xf;
  const d = X().parse(xml).documentElement;
  const fmts = Object.assign({}, BUILTIN);
  for (const f of X().kids(X().kid(d, 'numFmts'), 'numFmt')) fmts[X().attr(f, 'numFmtId')] = X().attr(f, 'formatCode');
  const fonts = X().kids(X().kid(d, 'fonts'), 'font').map(f => {
   const o = {};
   const on = n => { const e = X().kid(f, n); return e && !/^(0|false)$/.test(X().attr(e, 'val') || ''); };
   if (on('b')) o.b = 1; if (on('i')) o.i = 1; if (on('strike')) o.s = 1;
   const u = X().kid(f, 'u'); if (u && X().attr(u, 'val') !== 'none') o.u = 1;
   const c = colorOf(X().kid(f, 'color')); if (c && c !== '000000') o.color = c;
   const sz = X().attr(X().kid(f, 'sz'), 'val'); if (sz && +sz !== 11) o.size = +sz;
   const nm = X().attr(X().kid(f, 'name'), 'val'); if (nm && !/^(Calibri|맑은 고딕|Malgun Gothic|Arial)$/.test(nm)) o.font = nm;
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
   if (nm === '_xlnm.Print_Area') { const ls = X().attr(dn, 'localSheetId'); if (ls != null) printAreas[+ls] = val.replace(/^.*!/, '').replace(/\$/g, ''); continue; }
   if (nm && !/^_xlnm\./.test(nm)) names[nm] = val;
  }
  const sheets = [];
  for (const s of X().kids(X().kid(wb, 'sheets'), 'sheet')) {
   const rel = rels[X().rid(s)];
   const name = X().attr(s, 'name') || ('시트' + (sheets.length + 1));
   const hidden = X().attr(s, 'state') && X().attr(s, 'state') !== 'visible';
   if (!rel || rel.type !== 'worksheet') { continue; }
   const xml = await zip.text(rel.target);
   if (!xml) continue;
   const wsDoc = X().parse(xml).documentElement;
   const sheet = readSheet(wsDoc, shared, xf, date1904, xml);
   sheet.name = name; if (hidden) sheet.hidden = true;
   if (printAreas[sheets.length]) sheet.print = Object.assign(sheet.print || {}, { area: printAreas[sheets.length] });
   // Sheet rels for comments and drawings (charts)
   const sRelPath = rel.target.replace(/([^/]*)$/, '_rels/$1.rels');
   const sRels = X().relsMap(await zip.text(sRelPath), rel.target.replace(/\/[^/]*$/, ''));
   for (const r of Object.values(sRels)) {
    if (/comments$/i.test(r.type)) {
     const cx = await zip.text(r.target);
     if (cx) for (const cm of X().all(X().parse(cx).documentElement, 'comment')) {
      const ref = X().attr(cm, 'ref');
      const txt = X().all(cm, 't').map(t => t.textContent).join('').trim();
      if (ref && txt) { sheet.cells[ref] = sheet.cells[ref] || {}; sheet.cells[ref].note = txt; }
     }
    } else if (/drawing$/i.test(r.type)) {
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
       const typeMap = { barChart: 'col', lineChart: 'line', areaChart: 'area', pieChart: 'pie', doughnutChart: 'doughnut', scatterChart: 'scatter' };
       let type = 'col', chartEl = null;
       for (const [k, v] of Object.entries(typeMap)) { const f = X().all(chDoc, k)[0]; if (f) { type = v; chartEl = f; break; } }
       if (chartEl && type === 'col' && X().attr(X().kid(chartEl, 'barDir'), 'val') === 'bar') type = 'bar';
       const titleEl = X().all(chDoc, 'title')[0];
       const title = titleEl ? X().all(titleEl, 't').map(t => t.textContent).join('') : '';
       const valEl = X().all(chartEl || chDoc, 'val')[0];
       const catEl = X().all(chartEl || chDoc, 'cat')[0];
       const valRef = valEl ? X().all(valEl, 'f')[0] : X().all(chartEl || chDoc, 'f')[0];
       const catRef = catEl ? X().all(catEl, 'f')[0] : null;
       let range = '';
       const cleanRef = f => f ? String(f.textContent || '').replace(/^.*!/, '').replace(/\$/g, '') : '';
       if (catRef && valRef) {
        const cPts = cleanRef(catRef).split(':');
        const vPts = cleanRef(valRef).split(':');
        const p = FM().parseAddr(cPts[0]);
        const q = FM().parseAddr(vPts[vPts.length - 1]);
        if (p && q) {
         const r0 = Math.max(0, Math.min(p.r, q.r) - (p.r > 0 && X().all(chartEl || chDoc, 'tx')[0] ? 1 : 0));
         range = FM().addr(r0, Math.min(p.c, q.c)) + ':' + FM().addr(Math.max(p.r, q.r), Math.max(p.c, q.c));
        }
       } else if (valRef) range = cleanRef(valRef);
       charts.push({ id: 'ch' + Math.random().toString(36).slice(2, 8), type, range: range || 'A1:B5', title, legend: !!X().all(chDoc, 'legend')[0], x: 24 + charts.length * 24, y: 24 + charts.length * 24, w: 420, h: 260 });
      }
      if (charts.length) sheet.charts = charts;
     }
    }
   }
   sheets.push(sheet);
  }
  if (!sheets.length) sheets.push({ name: '시트1', cells: {} });
  let active = +(X().attr(X().path(wb, 'bookViews', 'workbookView'), 'activeTab') || 0);
  if (active >= sheets.length) active = 0;
  const model = { kind: 'sheets', sheets, active };
  if (Object.keys(names).length) model.names = names;
  return model;
 }

 function readSheet(ws, shared, xf, date1904, rawXml) {
  const cells = {}, cols = {}, rows = {}, merges = [];
  const sharedF = {};
  for (const c of X().kids(X().kid(ws, 'cols'), 'col')) {
   const w = parseFloat(X().attr(c, 'width'));
   if (!w || /^(1|true)$/.test(X().attr(c, 'hidden') || '')) { if (/^(1|true)$/.test(X().attr(c, 'hidden') || '')) for (let k = +X().attr(c, 'min'); k <= Math.min(+X().attr(c, 'max'), 300); k++) cols[FM().colName(k - 1)] = 0; continue; }
   for (let k = +X().attr(c, 'min'); k <= Math.min(+X().attr(c, 'max'), 300); k++) cols[FM().colName(k - 1)] = Math.round(w * 7 + 5);
  }
  for (const r of X().kids(X().kid(ws, 'sheetData'), 'row')) {
   const ht = parseFloat(X().attr(r, 'ht'));
   const rn = X().attr(r, 'r');
   if (ht && /^(1|true)$/.test(X().attr(r, 'customHeight') || '')) rows[rn] = Math.round(ht / 0.75);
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
     if (f) { cell.v = '=' + f.replace(/_xlfn\./g, ''); if (v != null) cell.c = v; }
     else if (v != null) cell.v = v;
    } else if (v != null && v !== '') cell.v = v;
    if (s) cell.s = Object.assign({}, s);
    if (cell.v != null || cell.s) cells[ref] = cell;
   }
  }
  for (const m of X().kids(X().kid(ws, 'mergeCells'), 'mergeCell')) merges.push(X().attr(m, 'ref'));
  const sheet = { cells, cols, rows, merges };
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
  const pane = X().all(ws, 'pane')[0];
  if (pane && /frozen/.test(X().attr(pane, 'state') || '')) sheet.freeze = { r: +(X().attr(pane, 'ySplit') || 0), c: +(X().attr(pane, 'xSplit') || 0) };
  const gl = X().all(ws, 'sheetView')[0];
  if (gl && X().attr(gl, 'showGridLines') === '0') sheet.noGrid = true;
  // conditional formatting
  const cfList = [];
  for (const cf of X().kids(ws, 'conditionalFormatting')) {
   const range = X().attr(cf, 'sqref') || '';
   for (const rule of X().kids(cf, 'cfRule')) {
    const tp = X().attr(rule, 'type');
    const op = X().attr(rule, 'operator');
    const dxf = xf._dxfs && xf._dxfs[+(X().attr(rule, 'dxfId') || -1)];
    const fs = X().kids(rule, 'formula').map(f => f.textContent);
    if (tp === 'cellIs') {
     const mapOp = { greaterThan: 'gt', lessThan: 'lt', equal: 'eq', between: 'between' };
     cfList.push(Object.assign({ range, type: mapOp[op] || 'gt', val: fs[0] || '', val2: fs[1] || '' }, dxf || {}));
    } else if (tp === 'duplicateValues') cfList.push(Object.assign({ range, type: 'dup' }, dxf || {}));
    else if (tp === 'dataBar') {
     const col = colorOf(X().all(rule, 'color')[0]) || '0B57D0';
     cfList.push({ range, type: 'dataBar', barColor: col });
    } else if (tp === 'colorScale') {
     const cols = X().all(rule, 'color').map(c => colorOf(c)).filter(Boolean);
     cfList.push({ range, type: 'colorScale', colors: cols.length >= 2 ? cols : ['FCE8E6', 'E6F4EA'] });
    }
   }
  }
  if (cfList.length) sheet.cf = cfList;
  // data validations
  const dvList = [];
  for (const dv of X().kids(X().kid(ws, 'dataValidations'), 'dataValidation')) {
   const range = X().attr(dv, 'sqref') || '';
   const tp = X().attr(dv, 'type') || 'list';
   const f1 = (X().kid(dv, 'formula1') || {}).textContent || '';
   const f2 = (X().kid(dv, 'formula2') || {}).textContent || '';
   if (tp === 'list') dvList.push({ range, type: 'list', list: f1.replace(/^"|"$/g, '').split(',').map(s => s.trim()).filter(Boolean) });
   else dvList.push({ range, type: tp, min: f1, max: f2 });
  }
  if (dvList.length) sheet.dv = dvList;
  // print setup
  const ps = X().kid(ws, 'pageSetup');
  const po = X().kid(ws, 'printOptions');
  if (ps || po) {
   sheet.print = {
    orient: ps && X().attr(ps, 'orientation') === 'landscape' ? 'landscape' : 'portrait',
    fitW: ps ? +(X().attr(ps, 'fitToWidth') || 0) : 0,
    fitH: ps ? +(X().attr(ps, 'fitToHeight') || 0) : 0,
    gridlines: !!(po && X().attr(po, 'gridLines') === '1')
   };
  }
  return sheet;
 }

 // ================= WRITE =================
 async function write(model) {
  const book = new (FM().Book)(model.sheets, model.names);
  const strings = [], strIdx = new Map();
  const sstr = s => { s = String(s); if (!strIdx.has(s)) { strIdx.set(s, strings.length); strings.push(s); } return strIdx.get(s); };
  const borderXmlOf = (bd) => {
   const s = (tag, o) => !o || o.style === 'none' ? `<${tag}/>` : `<${tag} style="${o.style || 'thin'}"><color rgb="FF${o.color || '000000'}"/></${tag}>`;
   return `<border>${s('left', bd.l)}${s('right', bd.r)}${s('top', bd.t)}${s('bottom', bd.b)}<diagonal/></border>`;
  };
  const styles = { fonts: ['<font><sz val="11"/><name val="Malgun Gothic"/><family val="2"/></font>'], fills: ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], borders: ['<border><left/><right/><top/><bottom/><diagonal/></border>', '<border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border>'], borderKey: new Map(), dxfs: [], numFmts: [], xfs: ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'], key: new Map([['', 0]]) };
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
    styles.fonts.push(`<font>${s.b ? '<b/>' : ''}${s.i ? '<i/>' : ''}${s.s ? '<strike/>' : ''}${s.u ? '<u/>' : ''}<sz val="${s.size || 11}"/>${s.color ? `<color rgb="FF${s.color}"/>` : ''}<name val="${X().esc(s.font || 'Malgun Gothic')}"/><family val="2"/></font>`);
    font = styles.fonts.length - 1;
   }
   let fill = 0;
   if (s.bg) { styles.fills.push(`<fill><patternFill patternType="solid"><fgColor rgb="FF${s.bg}"/><bgColor indexed="64"/></patternFill></fill>`); fill = styles.fills.length - 1; }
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
  model.sheets.forEach((sh, si) => {
   const byRow = new Map();
   const notes = [];
   for (const a in sh.cells) { const p = FM().parseAddr(a); if (!p) continue; if (!byRow.has(p.r)) byRow.set(p.r, []); byRow.get(p.r).push([p.c, a]); if (sh.cells[a].note) notes.push([a, sh.cells[a].note]); }
   const rowsXml = [];
   let maxR = 0, maxC = 0;
   for (const r of Array.from(byRow.keys()).sort((a, b) => a - b)) {
    const cs = byRow.get(r).sort((a, b) => a[0] - b[0]);
    const ht = sh.rows && sh.rows[r + 1];
    let x = `<row r="${r + 1}"${ht ? ` ht="${(ht * 0.75).toFixed(2)}" customHeight="1"` : ''}>`;
    for (const [c, a] of cs) {
     maxR = Math.max(maxR, r); maxC = Math.max(maxC, c);
     const cell = sh.cells[a];
     const st = styleIdx(cell.s);
     const sAttr = st ? ` s="${st}"` : '';
     const v = cell.v;
     if (typeof v === 'string' && v[0] === '=' && v.length > 1) {
      const val = book.value(si, a);
      const f = X().esc(v.slice(1));
      if (typeof val === 'number') x += `<c r="${a}"${sAttr}><f>${f}</f><v>${val}</v></c>`;
      else if (typeof val === 'boolean') x += `<c r="${a}"${sAttr} t="b"><f>${f}</f><v>${val ? 1 : 0}</v></c>`;
      else if (FM().isErr(val)) x += `<c r="${a}"${sAttr} t="e"><f>${f}</f><v>${val === '#CIRC!' ? '#REF!' : val}</v></c>`;
      else x += `<c r="${a}"${sAttr} t="str"><f>${f}</f><v>${X().esc(val == null ? '' : val)}</v></c>`;
     } else if (typeof v === 'number') x += `<c r="${a}"${sAttr}><v>${v}</v></c>`;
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
   const colXml = Object.keys(sh.cols || {}).map(k => [FM().colIndex(k), sh.cols[k]]).sort((a, b) => a[0] - b[0]).map(([c, w]) => w === 0 ? `<col min="${c + 1}" max="${c + 1}" width="0" hidden="1" customWidth="1"/>` : `<col min="${c + 1}" max="${c + 1}" width="${Math.max(1, (w - 5) / 7).toFixed(2)}" customWidth="1"/>`).join('');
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
    sh.cf.forEach(rule => {
     if (rule.type === 'dataBar') {
      cfXml += `<conditionalFormatting sqref="${X().esc(rule.range)}"><cfRule type="dataBar" priority="1"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF${rule.barColor || '0B57D0'}"/></dataBar></cfRule></conditionalFormatting>`;
     } else if (rule.type === 'colorScale') {
      const cols = rule.colors || ['FCE8E6', 'E6F4EA'];
      cfXml += `<conditionalFormatting sqref="${X().esc(rule.range)}"><cfRule type="colorScale" priority="1"><colorScale>${cols.map((_, i) => `<cfvo type="${i === 0 ? 'min' : i === cols.length - 1 ? 'max' : 'percentile'}"${i > 0 && i < cols.length - 1 ? ' val="50"' : ''}/>`).join('')}${cols.map(c => `<color rgb="FF${c}"/>`).join('')}</colorScale></cfRule></conditionalFormatting>`;
     } else if (rule.type === 'dup') {
      const dxfId = styles.dxfs.length;
      styles.dxfs.push(`<dxf>${rule.color || rule.b ? `<font>${rule.b ? '<b/>' : ''}${rule.color ? `<color rgb="FF${rule.color}"/>` : ''}</font>` : ''}${rule.bg ? `<fill><patternFill><bgColor rgb="FF${rule.bg}"/></patternFill></fill>` : ''}</dxf>`);
      cfXml += `<conditionalFormatting sqref="${X().esc(rule.range)}"><cfRule type="duplicateValues" dxfId="${dxfId}" priority="1"/></conditionalFormatting>`;
     } else {
      const opMap = { gt: 'greaterThan', lt: 'lessThan', eq: 'equal', between: 'between' };
      const dxfId = styles.dxfs.length;
      styles.dxfs.push(`<dxf>${rule.color || rule.b ? `<font>${rule.b ? '<b/>' : ''}${rule.color ? `<color rgb="FF${rule.color}"/>` : ''}</font>` : ''}${rule.bg ? `<fill><patternFill><bgColor rgb="FF${rule.bg}"/></patternFill></fill>` : ''}</dxf>`);
      cfXml += `<conditionalFormatting sqref="${X().esc(rule.range)}"><cfRule type="cellIs" operator="${opMap[rule.type] || 'greaterThan'}" dxfId="${dxfId}" priority="1"><formula>${X().esc(rule.val)}</formula>${rule.type === 'between' ? `<formula>${X().esc(rule.val2)}</formula>` : ''}</cfRule></conditionalFormatting>`;
     }
    });
   }
   // dataValidations
   let dvXml = '';
   if (sh.dv && sh.dv.length) {
    dvXml = `<dataValidations count="${sh.dv.length}">` + sh.dv.map(d => d.type === 'list'
     ? `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="${X().esc(d.range)}"><formula1>"${X().esc((d.list || []).join(','))}"</formula1></dataValidation>`
     : `<dataValidation type="${d.type || 'whole'}" operator="between" allowBlank="1" sqref="${X().esc(d.range)}"><formula1>${X().esc(d.min || 0)}</formula1><formula2>${X().esc(d.max || 100)}</formula2></dataValidation>`).join('') + '</dataValidations>';
   }
   // print options + sheetPr (tabColor & fitToPage)
   const pr = sh.print || {};
   const sprInner = (sh.tabColor ? `<tabColor rgb="FF${String(sh.tabColor).replace('#', '').toUpperCase().slice(0, 6)}"/>` : '') + ((pr.fitW || pr.fitH) ? '<pageSetUpPr fitToPage="1"/>' : '');
   const sheetPr = sprInner ? `<sheetPr>${sprInner}</sheetPr>` : '';
   const sheetProt = sh.protected ? '<sheetProtection sheet="1"/>' : '';
   const sparks = {};
   for (const a in sh.cells) if (sh.cells[a] && sh.cells[a].spark) sparks[a] = sh.cells[a].spark;
   const sparkComment = Object.keys(sparks).length ? `<!--ws-sparks:${JSON.stringify(sparks).replace(/-->/g, '--\\u003e')}-->` : '';
   const printOpts = pr.gridlines ? '<printOptions gridLines="1"/>' : '';
   const pageSetup = `<pageSetup orientation="${pr.orient === 'landscape' ? 'landscape' : 'portrait'}"${pr.fitW ? ` fitToWidth="${pr.fitW}"` : ''}${pr.fitH ? ` fitToHeight="${pr.fitH}"` : ''}/>`;
   // sheet rels (charts, comments)
   const sRels = [];
   let drawingTag = '';
   if (sh.charts && sh.charts.length) {
    const di = ++drawingSeq;
    const dRels = [];
    const anchors = [];
    sh.charts.forEach((ch, ci) => {
     const cid = ++chartSeq;
     const ctMap = { col: 'barChart', bar: 'barChart', line: 'lineChart', area: 'areaChart', pie: 'pieChart', doughnut: 'doughnutChart', scatter: 'scatterChart' };
     const cTag = ctMap[ch.type] || 'barChart';
     const safeSn = String(sh.name || '시트1').replace(/'/g, "''");
     const rg = String(ch.range || 'A1:B5').split(':');
     const p0 = FM().parseAddr(rg[0]) || { r: 0, c: 0 }, p1 = FM().parseAddr(rg[1] || rg[0]) || { r: 4, c: 1 };
     const catRange = `'${safeSn}'!$${FM().colName(p0.c)}$${p0.r + 2}:$${FM().colName(p0.c)}$${Math.max(p0.r + 2, p1.r + 1)}`;
     const serXml = [];
     for (let col = Math.min(p0.c + 1, p1.c); col <= p1.c; col++) {
      const valRange = `'${safeSn}'!$${FM().colName(col)}$${p0.r + 2}:$${FM().colName(col)}$${Math.max(p0.r + 2, p1.r + 1)}`;
      serXml.push(`<c:ser><c:idx val="${serXml.length}"/><c:order val="${serXml.length}"/><c:tx><c:strRef><c:f>'${safeSn}'!$${FM().colName(col)}$${p0.r + 1}</c:f></c:strRef></c:tx><c:cat><c:strRef><c:f>${X().esc(catRange)}</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>${X().esc(valRange)}</c:f></c:numRef></c:val></c:ser>`);
     }
     const extra = cTag === 'barChart' ? `<c:barDir val="${ch.type === 'bar' ? 'bar' : 'col'}"/><c:grouping val="clustered"/>` : cTag === 'lineChart' ? '<c:grouping val="standard"/>' : '';
     const titleXml = ch.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${X().esc(ch.title)}</a:t></a:r></a:p></c:rich></c:tx></c:title>` : '';
     const chXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:chart>${titleXml}<c:plotArea><c:${cTag}>${extra}${serXml.join('')}${cTag === 'pieChart' || cTag === 'doughnutChart' ? '' : '<c:axId val="1"/><c:axId val="2"/>'}</c:${cTag}>${cTag === 'pieChart' || cTag === 'doughnutChart' ? '' : '<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:crossAx val="2"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:crossAx val="1"/></c:valAx>'}</c:plotArea>${ch.legend !== false ? '<c:legend><c:legendPos val="b"/></c:legend>' : ''}</c:chart></c:chartSpace>`;
     files.push({ name: `xl/charts/chart${cid}.xml`, data: chXml });
     extraCt.push(`<Override PartName="/xl/charts/chart${cid}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
     dRels.push(`<Relationship Id="rId${ci + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${cid}.xml"/>`);
     anchors.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>${Math.round((ch.x || 24) * 9525)}</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>${Math.round((ch.y || 24) * 9525)}</xdr:rowOff></xdr:from><xdr:ext cx="${Math.round((ch.w || 420) * 9525)}" cy="${Math.round((ch.h || 260) * 9525)}"/><xdr:graphicFrame><xdr:nvGraphicFramePr><xdr:cNvPr id="${ci + 2}" name="Chart ${ci + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId${ci + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`);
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
    const cmXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><authors><author>사용자</author></authors><commentList>${notes.map(([ref, txt]) => `<comment ref="${ref}" authorId="0"><text><t>${X().esc(txt)}</t></text></comment>`).join('')}</commentList></comments>`;
    files.push({ name: `xl/comments${cmId}.xml`, data: cmXml });
    extraCt.push(`<Override PartName="/xl/comments${cmId}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.comments+xml"/>`);
    const rid = 'rId' + (sRels.length + 1);
    sRels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments${cmId}.xml"/>`);
   }
   if (sRels.length) files.push({ name: `xl/worksheets/_rels/sheet${si + 1}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sRels.join('')}</Relationships>` });
   const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${sheetPr}<dimension ref="${dim}"/><sheetViews><sheetView workbookViewId="0"${sh.noGrid ? ' showGridLines="0"' : ''}${si === (model.active || 0) ? ' tabSelected="1"' : ''}>${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16.5"/>${colXml ? '<cols>' + colXml + '</cols>' : ''}<sheetData>${rowsXml.join('')}</sheetData>${sheetProt}${merges}${cfXml}${dvXml}${printOpts}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>${pageSetup}${drawingTag}${sparkComment}</worksheet>`;
   files.push({ name: `xl/worksheets/sheet${si + 1}.xml`, data: xml });
   sheetEntries.push(sh);
  });
  const safeName = (n, i) => String(n || ('시트' + (i + 1))).replace(/[\\/*?:[\]]/g, '_').slice(0, 31);
  const dnItems = [];
  if (model.names) for (const [k, v] of Object.entries(model.names)) dnItems.push(`<definedName name="${X().esc(k)}">${X().esc(v)}</definedName>`);
  model.sheets.forEach((sh, i) => { if (sh.print && sh.print.area) dnItems.push(`<definedName name="_xlnm.Print_Area" localSheetId="${i}">'${X().esc(safeName(sh.name, i))}'!${X().esc(sh.print.area)}</definedName>`); });
  const dnXml = dnItems.length ? `<definedNames>${dnItems.join('')}</definedNames>` : '';
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="${model.active || 0}"/></bookViews><sheets>${model.sheets.map((s, i) => `<sheet name="${X().esc(safeName(s.name, i))}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${dnXml}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
  const n = model.sheets.length;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${model.sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${styles.numFmts.length ? `<numFmts count="${styles.numFmts.length}">${styles.numFmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${X().esc(f)}"/>`).join('')}</numFmts>` : ''}<fonts count="${styles.fonts.length}">${styles.fonts.join('')}</fonts><fills count="${styles.fills.length}">${styles.fills.join('')}</fills><borders count="${styles.borders.length}">${styles.borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${styles.xfs.length}">${styles.xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${styles.dxfs.length ? `<dxfs count="${styles.dxfs.length}">${styles.dxfs.join('')}</dxfs>` : ''}</styleSheet>`;
  const sst = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${strings.map(s => `<si><t xml:space="preserve">${X().esc(s)}</t></si>`).join('')}</sst>`;
  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${model.sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>${extraCt.join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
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
