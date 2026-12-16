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
  const borders = X().kids(X().kid(d, 'borders'), 'border').map(b => ['left', 'right', 'top', 'bottom'].some(s => { const e = X().kid(b, s); return e && X().attr(e, 'style'); }));
  for (const x of X().kids(X().kid(d, 'cellXfs'), 'xf')) {
   const s = Object.assign({}, fonts[+X().attr(x, 'fontId') || 0] || {});
   const fill = fills[+X().attr(x, 'fillId') || 0]; if (fill) s.bg = fill;
   const fmt = fmts[X().attr(x, 'numFmtId') || 0]; if (fmt && fmt !== 'General') s.fmt = fmt;
   if (borders[+X().attr(x, 'borderId') || 0]) s.border = 1;
   const al = X().kid(x, 'alignment');
   if (al) {
    const h = X().attr(al, 'horizontal'); if (h && h !== 'general') s.align = h === 'centerContinuous' ? 'center' : h;
    const v = X().attr(al, 'vertical'); if (v) s.valign = v === 'center' ? 'middle' : v;
    if (/^(1|true)$/.test(X().attr(al, 'wrapText') || '')) s.wrap = 1;
   }
   xf.push(Object.keys(s).length ? s : null);
  }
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
  const sheets = [];
  for (const s of X().kids(X().kid(wb, 'sheets'), 'sheet')) {
   const rel = rels[X().rid(s)];
   const name = X().attr(s, 'name') || ('시트' + (sheets.length + 1));
   const hidden = X().attr(s, 'state') && X().attr(s, 'state') !== 'visible';
   if (!rel || rel.type !== 'worksheet') { continue; }
   const xml = await zip.text(rel.target);
   if (!xml) continue;
   const sheet = readSheet(X().parse(xml).documentElement, shared, xf, date1904);
   sheet.name = name; if (hidden) sheet.hidden = true;
   sheets.push(sheet);
  }
  if (!sheets.length) sheets.push({ name: '시트1', cells: {} });
  let active = +(X().attr(X().path(wb, 'bookViews', 'workbookView'), 'activeTab') || 0);
  if (active >= sheets.length) active = 0;
  return { kind: 'sheets', sheets, active };
 }

 function readSheet(ws, shared, xf, date1904) {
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
  const pane = X().all(ws, 'pane')[0];
  if (pane && /frozen/.test(X().attr(pane, 'state') || '')) sheet.freeze = { r: +(X().attr(pane, 'ySplit') || 0), c: +(X().attr(pane, 'xSplit') || 0) };
  const gl = X().all(ws, 'sheetView')[0];
  if (gl && X().attr(gl, 'showGridLines') === '0') sheet.noGrid = true;
  return sheet;
 }

 // ================= WRITE =================
 async function write(model) {
  const book = new (FM().Book)(model.sheets);
  const strings = [], strIdx = new Map();
  const sstr = s => { s = String(s); if (!strIdx.has(s)) { strIdx.set(s, strings.length); strings.push(s); } return strIdx.get(s); };
  const styles = { fonts: ['<font><sz val="11"/><name val="Malgun Gothic"/><family val="2"/></font>'], fills: ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], numFmts: [], xfs: ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'], key: new Map([['', 0]]) };
  const fmtId = code => { const b = Object.keys(BUILTIN).find(k => BUILTIN[k] === code); if (b != null) return +b; let i = styles.numFmts.indexOf(code); if (i < 0) { styles.numFmts.push(code); i = styles.numFmts.length - 1; } return 164 + i; };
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
   const nf = s.fmt ? fmtId(s.fmt) : 0;
   const al = (s.align || s.valign || s.wrap) ? `<alignment${s.align ? ` horizontal="${s.align}"` : ''}${s.valign ? ` vertical="${s.valign === 'middle' ? 'center' : s.valign}"` : ''}${s.wrap ? ' wrapText="1"' : ''}/>` : '';
   styles.xfs.push(`<xf numFmtId="${nf}" fontId="${font}" fillId="${fill}" borderId="${s.border ? 1 : 0}" xfId="0"${nf ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''}${s.border ? ' applyBorder="1"' : ''}${al ? ' applyAlignment="1">' + al + '</xf>' : '/>'}`);
   const idx = styles.xfs.length - 1;
   styles.key.set(key, idx);
   return idx;
  };
  const files = [];
  const sheetEntries = [];
  model.sheets.forEach((sh, si) => {
   const byRow = new Map();
   for (const a in sh.cells) { const p = FM().parseAddr(a); if (!p) continue; if (!byRow.has(p.r)) byRow.set(p.r, []); byRow.get(p.r).push([p.c, a]); }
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
   const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="${dim}"/><sheetViews><sheetView workbookViewId="0"${sh.noGrid ? ' showGridLines="0"' : ''}${si === (model.active || 0) ? ' tabSelected="1"' : ''}>${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="16.5"/>${colXml ? '<cols>' + colXml + '</cols>' : ''}<sheetData>${rowsXml.join('')}</sheetData>${merges}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`;
   files.push({ name: `xl/worksheets/sheet${si + 1}.xml`, data: xml });
   sheetEntries.push(sh);
  });
  const safeName = (n, i) => String(n || ('시트' + (i + 1))).replace(/[\\/*?:[\]]/g, '_').slice(0, 31);
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="${model.active || 0}"/></bookViews><sheets>${model.sheets.map((s, i) => `<sheet name="${X().esc(safeName(s.name, i))}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
  const n = model.sheets.length;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${model.sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId${n + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`;
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${styles.numFmts.length ? `<numFmts count="${styles.numFmts.length}">${styles.numFmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${X().esc(f)}"/>`).join('')}</numFmts>` : ''}<fonts count="${styles.fonts.length}">${styles.fonts.join('')}</fonts><fills count="${styles.fills.length}">${styles.fills.join('')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${styles.xfs.length}">${styles.xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const sst = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${strings.map(s => `<si><t xml:space="preserve">${X().esc(s)}</t></si>`).join('')}</sst>`;
  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${model.sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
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
