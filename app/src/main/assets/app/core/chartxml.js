// Sheet charts in files: what a chart is made of, where it sits, and its XLSX and ODF parts. Shared by xlsx.js and odf.js.
(function (root) {
 'use strict';
 const X = () => root.WXml, FM = () => root.WFormula, HW = 46, HH = 24;
 const COLORS = ['0B57D0', '188038', 'E37400', '9334E6', 'D93025', '00897B', '3949AB', 'F9AB00'];
 const uid = () => 'ch' + Math.random().toString(36).slice(2, 9), e = s => X().esc(String(s == null ? '' : s));
 const unq = s => s && s[0] === "'" ? s.slice(1, -1).replace(/''/g, "'") : s || '', quote = s => /^[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*$/.test(s) ? s : "'" + s.replace(/'/g, "''") + "'";
 // "A1:C5" or "시트!A1:C5" → the sheet's number and the corners
 function area(range, sheets, si) {
  const m = /^(?:('(?:[^']|'')+'|[^!]+)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?$/i.exec(String(range || '').trim()); if (!m) return null;
  const p = FM().parseAddr((m[2] + m[3]).toUpperCase()), q = m[4] ? FM().parseAddr((m[4] + m[5]).toUpperCase()) : p; if (!p || !q) return null;
  if (m[1]) { const n = unq(m[1]).toLowerCase(); si = sheets.findIndex(s => String(s.name).toLowerCase() === n); if (si < 0) return null; }
  return { si, r0: Math.min(p.r, q.r), c0: Math.min(p.c, q.c), r1: Math.max(p.r, q.r), c1: Math.max(p.c, q.c) };
 }
 // labels and series, each with the cells it comes from
 function parts(ch, book, si) {
  const g = area(ch.range, book && book.sheets || [], si); if (!g) return null; const A = FM().addr, sw = !!ch.switchRC;
  const r1 = Math.min(g.r1, g.r0 + (sw ? 24 : 200)), c1 = Math.min(g.c1, g.c0 + (sw ? 200 : 24)), nP = sw ? c1 - g.c0 + 1 : r1 - g.r0 + 1, nK = sw ? r1 - g.r0 + 1 : c1 - g.c0 + 1;
  const at = (p, k) => sw ? A(g.r0 + k, g.c0 + p) : A(g.r0 + p, g.c0 + k), val = (p, k) => { try { return book.value(g.si, at(p, k)); } catch (_) { return null; } }, show = (p, k) => { try { const d = book.display ? book.display(g.si, at(p, k)) : book.value(g.si, at(p, k)); return d == null ? '' : String(d); } catch (_) { return ''; } };
  const num = v => typeof v === 'number' && isFinite(v) ? v : parseFloat(String(v == null ? '' : v).replace(/,/g, '')) || 0;
  let head = false; if (nP > 1) for (let k = 1; k < nK; k++) if (typeof val(0, k) === 'string' && val(0, k) !== '') head = true;
  const f = head ? 1 : 0, pts = Array.from({ length: nP - f }, (_, i) => i + f), ref = k => [at(f, k), at(nP - 1, k)], out = { si: g.si, sheet: String((book.sheets && book.sheets[g.si] || {}).name || WT('시트{0}', g.si + 1)), rows: sw, head, first: at(0, 0), labels: pts.map((p, i) => nK > 1 && show(p, 0) || String(i + 1)), cats: nK > 1 ? ref(0) : null, series: [] };
  if (nK > 1) { const xs = pts.map(p => val(p, 0)); if (xs.length > 1 && xs.every(v => typeof v === 'number' && isFinite(v))) out.xs = xs; }
  for (let k = nK > 1 ? 1 : 0; k < nK; k++) out.series.push({ name: head && show(0, k) || WT('계열 {0}', Math.max(1, k)), nameRef: head ? at(0, k) : null, ref: ref(k), values: pts.map(p => num(val(p, k))) });
  return out;
 }
 // ---------- place on the sheet ----------
 const colW = (sh, c) => { const w = sh.cols && sh.cols[FM().colName(c)]; return w == null ? sh.defW || root.WPaper.CELL.w : w; }, rowH = (sh, r) => { const v = sh.rows && sh.rows[r + 1]; return v == null ? sh.defH || root.WPaper.CELL.h : v; };
 function cellAt(sh, x, y) { let c = 0, r = 0; x = Math.max(0, x); y = Math.max(0, y); while (c < 16000 && x >= colW(sh, c)) x -= colW(sh, c++); while (r < 1e6 && y >= rowH(sh, r)) y -= rowH(sh, r++); return { c, r, x, y }; }
 function pxOf(sh, r, c) { let x = 0, y = 0; for (let i = 0; i < c; i++) x += colW(sh, i); for (let i = 0; i < r; i++) y += rowH(sh, i); return { x, y }; }
 // ---------- XLSX ----------
 const TAG = { col: 'barChart', bar: 'barChart', line: 'lineChart', area: 'areaChart', pie: 'pieChart', doughnut: 'doughnutChart', scatter: 'scatterChart' };
 const GROUP = { sum: 'stacked', pct: 'percentStacked' };
 const fill = c => `<a:solidFill><a:srgbClr val="${c}"/></a:solidFill>`;
 function xlsxChart(ch, book, si, fileNames) {
  const d = parts(ch, book, si) || { series: [], labels: [], sheet: '', si: si || 0 }, type = TAG[ch.type] ? ch.type : 'col', tag = TAG[type], round = type === 'pie' || type === 'doughnut', shName = (fileNames && fileNames[d.si]) || d.sheet, S = "'" + String(shName).replace(/'/g, "''") + "'!";
  const abs = a => a.replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2'), F = r => e(S + abs(r[0]) + (r[1] !== r[0] ? ':' + abs(r[1]) : '')), n = d.labels.length;
  const strs = (r, l) => `<c:strRef><c:f>${F(r)}</c:f><c:strCache><c:ptCount val="${l.length}"/>${l.map((v, i) => `<c:pt idx="${i}"><c:v>${e(v)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`, nums = (r, l) => `<c:numRef><c:f>${F(r)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${l.length}"/>${l.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef>`;
  const stack = /^(col|bar|area)$/.test(type) && ch.stack || '', more = c => (ch.labels ? `<c:dLbls><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:showLegendKey val="0"/><c:showVal val="${round ? 0 : 1}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${round ? 1 : 0}"/><c:showBubbleSize val="0"/></c:dLbls>` : '') + (ch.trend && !stack && /^(col|line|scatter)$/.test(type) ? `<c:trendline><c:spPr><a:ln w="19050" cap="rnd">${fill(c)}<a:prstDash val="dash"/></a:ln></c:spPr><c:trendlineType val="linear"/><c:dispRSqr val="0"/><c:dispEq val="0"/></c:trendline>` : '');
  const ser = d.series.map((s, i) => {
   const c = COLORS[i % COLORS.length], look = round ? '' : type === 'line' ? `<c:spPr><a:ln w="28575" cap="rnd">${fill(c)}</a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr>${fill(c)}</c:spPr></c:marker>` : type === 'scatter' ? `<c:spPr><a:ln w="19050"><a:noFill/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="8"/><c:spPr>${fill(c)}</c:spPr></c:marker>` : `<c:spPr>${fill(c)}</c:spPr>${tag === 'barChart' ? '<c:invertIfNegative val="0"/>' : ''}`;
   const pts = round ? d.labels.map((_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr>${fill(COLORS[k % COLORS.length])}</c:spPr></c:dPt>`).join('') : '';
   const cat = d.cats ? (type === 'scatter' ? `<c:xVal>${d.xs ? nums(d.cats, d.xs) : strs(d.cats, d.labels)}</c:xVal>` : `<c:cat>${strs(d.cats, d.labels)}</c:cat>`) : '', val = type === 'scatter' ? 'yVal' : 'val';
   return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${s.nameRef ? `<c:tx>${strs([s.nameRef, s.nameRef], [s.name])}</c:tx>` : ''}${look}${pts}${more(c)}${cat}<c:${val}>${nums(s.ref, s.values)}</c:${val}></c:ser>`;
  }).join('');
  const pre = tag === 'barChart' ? `<c:barDir val="${type === 'bar' ? 'bar' : 'col'}"/><c:grouping val="${GROUP[stack] || 'clustered'}"/><c:varyColors val="0"/>` : type === 'line' || type === 'area' ? `<c:grouping val="${GROUP[stack] || 'standard'}"/><c:varyColors val="0"/>` : round ? '<c:varyColors val="1"/>' : '<c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>';
  const post = tag === 'barChart' ? '<c:gapWidth val="60"/>' + (stack ? '<c:overlap val="100"/>' : '') : type === 'line' ? '<c:marker val="1"/>' : round ? '<c:firstSliceAng val="0"/>' + (type === 'doughnut' ? '<c:holeSize val="56"/>' : '') : '', axis = (tag2, id, other, pos, grid) => `<c:${tag2}><c:axId val="${id}"/><c:scaling><c:orientation val="${type === 'bar' && id === 1 ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${pos}"/>${grid ? `<c:majorGridlines><c:spPr><a:ln w="9525">${fill('E0E2E5')}</a:ln></c:spPr></c:majorGridlines>` : ''}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${other}"/>${type === 'bar' && id === 2 ? '<c:crosses val="max"/>' : '<c:crosses val="autoZero"/>'}</c:${tag2}>`;
  const flat = type === 'bar', axes = round ? '' : axis(type === 'scatter' ? 'valAx' : 'catAx', 1, 2, flat ? 'l' : 'b', false) + axis('valAx', 2, 1, flat ? 'b' : 'l', true);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${ch.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="ko-KR" sz="1300" b="1"/><a:t>${e(ch.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` : ''}<c:autoTitleDeleted val="${ch.title ? 0 : 1}"/><c:plotArea><c:layout/><c:${tag}>${pre}${ser}${post}${round ? '' : '<c:axId val="1"/><c:axId val="2"/>'}</c:${tag}>${axes}</c:plotArea>${ch.legend !== false ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
 }
 const EMU = 9525;
 function xlsxAnchor(ch, sh, i) {
  const p = cellAt(sh, (ch.x == null ? HW + 24 : ch.x) - HW, (ch.y == null ? HH + 24 : ch.y) - HH), E = v => Math.round(v * EMU);
  return `<xdr:oneCellAnchor><xdr:from><xdr:col>${p.c}</xdr:col><xdr:colOff>${E(p.x)}</xdr:colOff><xdr:row>${p.r}</xdr:row><xdr:rowOff>${E(p.y)}</xdr:rowOff></xdr:from><xdr:ext cx="${E(ch.w || root.WPaper.CHART.w)}" cy="${E(ch.h || root.WPaper.CHART.h)}"/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Chart ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId${i + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`;
 }
 // the smallest block of cells holding every part. refs: [{ sheet, r0, c0, r1, c1 }]
 function cover(cats, vals, names, own) {
  const all = cats.concat(vals, names).filter(Boolean); if (!vals.length) return null; const v = vals[0], t = names[0], sheet = v.sheet || own, use = all.filter(q => (q.sheet || own) === sheet), A = FM().addr;
  const rows = t ? t.r0 === v.r0 && t.c0 < v.c0 : cats[0] ? cats[0].r0 === cats[0].r1 && cats[0].c1 > cats[0].c0 : v.r0 === v.r1 && v.c1 > v.c0, b = f => k => f(...use.map(q => q[k]));
  return { range: (sheet !== own ? quote(sheet) + '!' : '') + A(b(Math.min)('r0'), b(Math.min)('c0')) + ':' + A(b(Math.max)('r1'), b(Math.max)('c1')), switchRC: rows };
 }
 function refX(f) { const m = /^\(?(?:('(?:[^']|'')+'|[^!(]+)!)?\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?/.exec(String(f || '').trim()); return m ? box(m[1], m[2] + m[3], m[4] ? m[4] + m[5] : '') : null; }
 function refO(f) { const m = /^\$?('(?:[^']|'')+'|[^.]*)\.\$?([A-Z]{1,3})\$?(\d+)(?::(?:\$?(?:'(?:[^']|'')+'|[^.]*))\.\$?([A-Z]{1,3})\$?(\d+))?/.exec(String(f || '').trim()); return m ? box(m[1], m[2] + m[3], m[4] ? m[4] + m[5] : '') : null; }
 function box(sheet, a, b) { const p = FM().parseAddr(a), q = b ? FM().parseAddr(b) : p; return p && q ? { sheet: unq(sheet), r0: Math.min(p.r, q.r), c0: Math.min(p.c, q.c), r1: Math.max(p.r, q.r), c1: Math.max(p.c, q.c) } : null; }
 function readXlsx(doc, own) {
  const K = (n, k) => X().kid(n, k), all = (n, k) => X().all(n, k), top = K(doc, 'chart') || doc, plot = K(top, 'plotArea') || doc; let el = null, type = 'col';
  for (const [t, tag] of [['col', 'barChart'], ['col', 'bar3DChart'], ['line', 'lineChart'], ['line', 'line3DChart'], ['area', 'areaChart'], ['area', 'area3DChart'], ['pie', 'pieChart'], ['pie', 'pie3DChart'], ['doughnut', 'doughnutChart'], ['scatter', 'scatterChart']]) { el = all(plot, tag)[0]; if (el) { type = t; break; } }
  if (!el) return null; if (type === 'col' && X().attr(K(el, 'barDir'), 'val') === 'bar') type = 'bar';
  const get = (s, k) => { const n = K(s, k), f = n && all(n, 'f')[0]; return f ? refX(f.textContent) : null; }, ser = all(plot, 'ser');
  const c = cover(ser.map(s => get(s, 'cat') || get(s, 'xVal')).filter(Boolean), ser.map(s => get(s, 'val') || get(s, 'yVal')).filter(Boolean), ser.map(s => get(s, 'tx')).filter(Boolean), own), t = K(top, 'title');
  const o = { id: uid(), type, range: c ? c.range : 'A1:B5', title: t ? all(t, 't').map(x => x.textContent).join('') || all(t, 'v').map(x => x.textContent).join('') : '', legend: !!K(top, 'legend') }; if (c && c.switchRC) o.switchRC = true;
  const gr = X().attr(K(el, 'grouping'), 'val'); if (/^(col|bar|area)$/.test(type)) for (const k in GROUP) if (GROUP[k] === gr) o.stack = k; const yes = k => all(el, k).some(n => !/^(0|false)$/.test(X().attr(n, 'val') || '')); if (yes('showVal') || yes('showPercent')) o.labels = true; if (!o.stack && /^(col|line|scatter)$/.test(type) && all(el, 'trendline').length) o.trend = true; return o;
 }
 function placeXlsx(an, sh) {
  const K = (n, k) => X().kid(n, k), T = (n, k) => +((K(n, k) || {}).textContent || 0), pt = n => { const p = pxOf(sh, T(n, 'row'), T(n, 'col')), wide = colW(sh, T(n, 'col')), high = rowH(sh, T(n, 'row')); return { x: p.x + Math.min(wide, T(n, 'colOff') / EMU), y: p.y + Math.min(high, T(n, 'rowOff') / EMU) }; };
  const from = K(an, 'from'), to = K(an, 'to'), ext = K(an, 'ext'), pos = K(an, 'pos'), a = from ? pt(from) : pos ? { x: X().attr(pos, 'x') / EMU, y: X().attr(pos, 'y') / EMU } : { x: 24, y: 24 }; let w = 420, h = 260;
  if (ext && +X().attr(ext, 'cx')) { w = X().attr(ext, 'cx') / EMU; h = X().attr(ext, 'cy') / EMU; } else if (to) { const b = pt(to); w = b.x - a.x; h = b.y - a.y; }
  return { x: Math.round(a.x) + HW, y: Math.round(a.y) + HH, w: Math.max(160, Math.round(w)), h: Math.max(120, Math.round(h)) };
 }
 // ---------- ODF ----------
 const CLS = { col: 'chart:bar', bar: 'chart:bar', line: 'chart:line', area: 'chart:area', pie: 'chart:circle', doughnut: 'chart:ring', scatter: 'chart:scatter' }, pt = v => (v * .75).toFixed(2) + 'pt';
 function odfChart(ch, book, si, NS) {
  const d = parts(ch, book, si) || { series: [], labels: [], sheet: '' }, type = CLS[ch.type] ? ch.type : 'col', round = type === 'pie' || type === 'doughnut', Q = d.sheet ? root.WOdfCalc.sheetQ(d.sheet) : '', R = r => e(Q + '.' + r[0] + (r[1] && r[1] !== r[0] ? ':' + Q + '.' + r[1] : '')), auto = [];
  const st = (n, chart, gr, tx) =>  { auto.push(`<style:style style:name="${n}" style:family="chart">${chart ? `<style:chart-properties ${chart}/>` : ''}${gr ? `<style:graphic-properties ${gr}/>` : ''}${tx ? `<style:text-properties ${tx}/>` : ''}</style:style>`); return n; };
  st('lg', '', 'draw:stroke="none" draw:fill="none"', 'fo:font-size="9pt"'); st('wl', '', 'draw:stroke="none" draw:fill="none"'); // LibreOffice paints the wall grey and frames the legend when nothing is said
  st('ch', '', 'draw:stroke="none" draw:fill="solid" draw:fill-color="' + root.WPaper.INK.white + '"'); st('tt', '', '', 'fo:font-size="13pt" fo:font-weight="bold"'); st('ax', 'chart:display-label="true"', 'svg:stroke-color="' + root.WPaper.INK.axis + '"', 'fo:font-size="9pt"'); st('gr', '', 'svg:stroke-color="' + root.WPaper.INK.grid + '"');
  const stack = /^(col|bar|area)$/.test(type) && ch.stack || '', named = ch.labels ? ` chart:data-label-number="${round ? 'percentage' : 'value'}"` : '', line = ch.trend && !stack && /^(col|line|scatter)$/.test(type);
  st('pl', `chart:vertical="${type === 'bar'}"${stack === 'sum' ? ' chart:stacked="true"' : stack ? ' chart:percentage="true"' : ''}${stack ? ' chart:overlap="100"' : ''} chart:gap-width="60" chart:symbol-type="${type === 'line' || type === 'scatter' ? 'automatic' : 'none'}"${type === 'scatter' ? ' chart:lines="false"' : ''} chart:series-source="${d.rows ? 'rows' : 'columns'}"`);
  const look = i => { const c = '#' + COLORS[i % COLORS.length].toLowerCase(); return type === 'line' ? `draw:stroke="solid" svg:stroke-width="2pt" svg:stroke-color="${c}" draw:fill-color="${c}"` : type === 'scatter' ? `draw:stroke="none" draw:fill-color="${c}"` : `draw:stroke="none" draw:fill="solid" draw:fill-color="${c}"`; };
  const series = d.series.map((s, i) => { const n = st('s' + i, type === 'line' || type === 'scatter' ? 'chart:symbol-type="named-symbol" chart:symbol-name="circle" chart:symbol-width="6pt" chart:symbol-height="6pt"' + named : named.trim(), look(i)); if (line) st('r' + i, 'chart:regression-type="linear"', `draw:stroke="solid" svg:stroke-width="1.5pt" svg:stroke-color="#${COLORS[i % COLORS.length].toLowerCase()}"`); return `<chart:series chart:style-name="${n}" chart:values-cell-range-address="${R(s.ref)}"${s.nameRef ? ` chart:label-cell-address="${R([s.nameRef])}"` : ''} chart:class="${CLS[type]}">${type === 'scatter' && d.cats ? `<chart:domain table:cell-range-address="${R(d.cats)}"/>` : ''}${line ? `<chart:regression-curve chart:style-name="r${i}"/>` : ''}${round ? d.labels.map((_, k) => `<chart:data-point chart:style-name="${i ? 'p' + k : st('p' + k, named.trim(), look(k))}"/>`).join('') : `<chart:data-point chart:repeated="${d.labels.length}"/>`}</chart:series>`; }).join('');
  const cell = v => typeof v === 'number' ? `<table:table-cell office:value-type="float" office:value="${v}"><text:p>${v}</text:p></table:table-cell>` : `<table:table-cell office:value-type="string"><text:p>${e(v)}</text:p></table:table-cell>`, row = l => `<table:table-row>${l.map(cell).join('')}</table:table-row>`;
  const local = `<table:table table:name="local-table"><table:table-header-columns><table:table-column/></table:table-header-columns><table:table-columns><table:table-column table:number-columns-repeated="${Math.max(1, d.series.length)}"/></table:table-columns><table:table-header-rows>${row([''].concat(d.series.map(s => s.name)))}</table:table-header-rows><table:table-rows>${d.labels.map((l, i) => row([l].concat(d.series.map(s => s.values[i])))).join('')}</table:table-rows></table:table>`;
  const whole = d.series.length ? R([d.first, d.series[d.series.length - 1].ref[1]]) : '';
  const axes = `<chart:axis chart:dimension="x" chart:name="primary-x" chart:style-name="ax">${d.cats && type !== 'scatter' ? `<chart:categories table:cell-range-address="${R(d.cats)}"/>` : ''}</chart:axis><chart:axis chart:dimension="y" chart:name="primary-y" chart:style-name="ax">${round ? '' : '<chart:grid chart:style-name="gr" chart:class="major"/>'}</chart:axis>`;
  return `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}${/xmlns:chart=/.test(NS) ? '' : ' xmlns:chart="urn:oasis:names:tc:opendocument:xmlns:chart:1.0"'}><office:automatic-styles>${auto.join('')}</office:automatic-styles><office:body><office:chart><chart:chart chart:class="${CLS[type]}" chart:style-name="ch" svg:width="${pt(ch.w || root.WPaper.CHART.w)}" svg:height="${pt(ch.h || root.WPaper.CHART.h)}">${ch.title ? `<chart:title chart:style-name="tt"><text:p>${e(ch.title)}</text:p></chart:title>` : ''}${ch.legend !== false ? '<chart:legend chart:legend-position="bottom" chart:style-name="lg"/>' : ''}<chart:plot-area chart:style-name="pl"${whole ? ` table:cell-range-address="${whole}"` : ''} chart:data-source-has-labels="${d.head ? d.cats ? 'both' : 'row' : d.cats ? 'column' : 'none'}">${axes}${series}<chart:wall chart:style-name="wl"/></chart:plot-area>${local}</chart:chart></office:chart></office:body></office:document-content>`;
 }
 function odfFrame(ch, book, si, no) {
  const d = parts(ch, book, si), Q = d && root.WOdfCalc.sheetQ(d.sheet), refs = d ? [d.cats].concat(d.series.map(s => s.ref)).filter(Boolean).map(r => Q + '.' + r[0] + ':' + Q + '.' + r[1]).join(' ') : '';
  return `<draw:frame draw:name="Chart ${no}" draw:z-index="${no}" svg:x="${pt(Math.max(0, (ch.x == null ? HW + 24 : ch.x) - HW))}" svg:y="${pt(Math.max(0, (ch.y == null ? HH + 24 : ch.y) - HH))}" svg:width="${pt(ch.w || root.WPaper.CHART.w)}" svg:height="${pt(ch.h || root.WPaper.CHART.h)}"><draw:object${refs ? ` draw:notify-on-update-of-ranges="${e(refs)}"` : ''} xlink:href="./Object ${no}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`;
 }
 function len(s) { const m = /^(-?[\d.]+)\s*(pt|cm|mm|in|px|pc)?$/.exec(String(s || '').trim()); return m ? +m[1] * ({ pt: 4 / 3, cm: 96 / 2.54, mm: 96 / 25.4, in: 96, pc: 16 }[m[2]] || 1) : 0; }
 // charts sit either on the sheet as a whole or in the cell they hang on
 function placeOdf(fr, sh) {
  let n = fr.parentElement, x = len(X().attr(fr, 'x')), y = len(X().attr(fr, 'y')); while (n && !/^(table-cell|covered-table-cell|shapes|table)$/.test(X().ln(n))) n = n.parentElement;
  if (n && /cell$/.test(X().ln(n))) { let c = 0, r = 0; for (let p = n.previousElementSibling; p; p = p.previousElementSibling) if (/cell$/.test(X().ln(p))) c += +X().attr(p, 'number-columns-repeated') || 1; let row = n.parentElement, t = row; while (t && X().ln(t) !== 'table') t = t.parentElement; for (const q of X().all(t, 'table-row')) { if (q === row) break; r += +X().attr(q, 'number-rows-repeated') || 1; } const o = pxOf(sh, r, c); x += o.x; y += o.y; }
  return { x: Math.round(x) + HW, y: Math.round(y) + HH, w: Math.max(160, Math.round(len(X().attr(fr, 'width'))) || root.WPaper.CHART.w), h: Math.max(120, Math.round(len(X().attr(fr, 'height'))) || root.WPaper.CHART.h) };
 }
 function readOdf(doc, own) {
  const all = (n, k) => X().all(n, k), el = X().ln(doc) === 'chart' ? doc : all(X().path(doc, 'body', 'chart') || doc, 'chart').find(n => X().attr(n, 'class')); if (!el) return null;
  const cls = String(X().attr(el, 'class')).replace(/^.*:/, ''), plot = all(el, 'plot-area')[0]; let type = { bar: 'col', line: 'line', area: 'area', circle: 'pie', ring: 'doughnut', scatter: 'scatter' }[cls]; if (!type || !plot) return null;
  const sn = X().attr(plot, 'style-name'), st = all(doc, 'style').find(s => X().attr(s, 'name') === sn), cp = st && all(st, 'chart-properties')[0]; if (type === 'col' && cp && X().attr(cp, 'vertical') === 'true') type = 'bar';
  const ser = all(plot, 'series'), cat = all(plot, 'categories').map(n => refO(X().attr(n, 'cell-range-address'))), dom = ser.map(s => X().kid(s, 'domain')).filter(Boolean).map(n => refO(X().attr(n, 'cell-range-address')));
  const c = cover(cat.concat(dom).filter(Boolean), ser.map(s => refO(X().attr(s, 'values-cell-range-address'))).filter(Boolean), ser.map(s => refO(X().attr(s, 'label-cell-address'))).filter(Boolean), own), t = X().kid(el, 'title'); if (!c) return null;
  const o = { id: uid(), type, range: c.range, title: t ? all(t, 'p').map(p => p.textContent).join(' ') : '', legend: !!X().kid(el, 'legend') }; if (c.switchRC) o.switchRC = true;
  const A = (n, k) => n && X().attr(n, k); if (/^(col|bar|area)$/.test(type)) { if (A(cp, 'percentage') === 'true') o.stack = 'pct'; else if (A(cp, 'stacked') === 'true') o.stack = 'sum'; }
  const props = n => { const q = X().attr(n, 'style-name'), s = q && all(doc, 'style').find(z => X().attr(z, 'name') === q); return s && all(s, 'chart-properties')[0]; }; if ([cp].concat(ser.map(props)).some(p => /^(value|percentage|value-and-percentage)$/.test(A(p, 'data-label-number') || ''))) o.labels = true; if (!o.stack && /^(col|line|scatter)$/.test(type) && all(plot, 'regression-curve').length) o.trend = true; return o;
 }
 root.WChartXml = { area, parts, xlsxChart, xlsxAnchor, readXlsx, placeXlsx, odfChart, odfFrame, readOdf, placeOdf };
})(typeof window !== 'undefined' ? window : globalThis);
