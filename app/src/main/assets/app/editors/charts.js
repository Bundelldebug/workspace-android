// Pure SVG chart renderer for Graphs (col, bar, line, area, pie, doughnut, scatter).
// M3E palette, zero external libraries, CSP-safe.
(function (root) {
 'use strict';
 const PALETTE = ['#0B57D0', '#188038', '#E37400', '#9334E6', '#D93025', '#00897B', '#3949AB', '#F9AB00'];
 const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

 function parseRange(s) {
  const FM = root.WFormula;
  const [a, b] = String(s || '').split(':');
  const p = FM.parseAddr(a), q = FM.parseAddr(b || a);
  return p && q ? { r0: Math.min(p.r, q.r), c0: Math.min(p.c, q.c), r1: Math.max(p.r, q.r), c1: Math.max(p.c, q.c) } : null;
 }

 function extractData(chart, book, activeSi) {
  const g = parseRange(chart.range);
  if (!g || !book) return { labels: [], series: [] };
  const rows = [];
  for (let r = g.r0; r <= Math.min(g.r1, g.r0 + 200); r++) {
   const row = [];
   for (let c = g.c0; c <= Math.min(g.c1, g.c0 + 24); c++) {
    let v = null;
    try { v = book.value(activeSi, root.WFormula.addr(r, c)); } catch (_) {}
    row.push(v);
   }
   rows.push(row);
  }
  if (!rows.length || !rows[0].length) return { labels: [], series: [] };
  // Transpose if switchRC is set
  const mat = chart.switchRC ? rows[0].map((_, ci) => rows.map(r => r[ci])) : rows;
  const hasHeader = mat.length > 1 && mat[0].slice(1).some(v => typeof v === 'string');
  const dataRows = hasHeader ? mat.slice(1) : mat;
  const labels = dataRows.map((r, i) => r[0] != null && r[0] !== '' ? String(r[0]) : String(i + 1));
  const series = [];
  const ncol = mat[0].length;
  if (ncol === 1) {
   series.push({ name: '계열 1', values: dataRows.map(r => num(r[0])) });
  } else {
   for (let c = 1; c < ncol; c++) {
    series.push({ name: hasHeader ? String(mat[0][c] || ('계열 ' + c)) : ('계열 ' + c), values: dataRows.map(r => num(r[c])) });
   }
  }
  return { labels, series };
 }
 const num = v => typeof v === 'number' && isFinite(v) ? v : (parseFloat(String(v || '').replace(/,/g, '')) || 0);

 function niceMax(v) {
  if (v <= 0) return 10;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
 }
 function fmtTick(n) {
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return Number.isInteger(n) ? String(n) : (Math.round(n * 100) / 100).toString();
 }

 function renderSvg(chart, book, activeSi, dark) {
  const W = Math.max(220, chart.w || 420), H = Math.max(160, chart.h || 260);
  const fg = dark ? '#E3E3E3' : '#1F1F1F';
  const sub = dark ? '#9AA0A6' : '#5F6368';
  const grid = dark ? '#3C4043' : '#E0E2E5';
  const bg = dark ? '#1E1F22' : '#FFFFFF';
  const data = extractData(chart, book, activeSi);
  const type = chart.type || 'col';
  const titleH = chart.title ? 28 : 8;
  const legendH = chart.legend !== false && data.series.length > 0 ? 24 : 8;

  let body = `<rect width="${W}" height="${H}" rx="12" fill="${bg}"/>`;
  if (chart.title) body += `<text x="${W / 2}" y="20" text-anchor="middle" font-size="13" font-weight="600" fill="${fg}">${esc(chart.title)}</text>`;

  if (!data.series.length || !data.labels.length) {
   body += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="12" fill="${sub}">표시할 데이터가 없습니다 (${esc(chart.range || '')})</text>`;
   return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
  }

  const padL = 44, padR = 16, padT = titleH + 8, padB = legendH + 24;
  const pw = Math.max(40, W - padL - padR), ph = Math.max(40, H - padT - padB);
  const allVals = data.series.flatMap(s => s.values);
  const maxV = niceMax(Math.max(0, ...allVals));
  const minV = Math.min(0, ...allVals);
  const span = Math.max(1e-9, maxV - minV);
  const yOf = v => padT + ph - ((v - minV) / span) * ph;

  if (type === 'pie' || type === 'doughnut') {
   const vals = data.series[0].values.map(v => Math.max(0, v));
   const sum = vals.reduce((a, b) => a + b, 0) || 1;
   const cx = W / 2, cy = titleH + (H - titleH - legendH) / 2;
   const r = Math.max(24, Math.min(W, H - titleH - legendH) * 0.36);
   const ri = type === 'doughnut' ? r * 0.56 : 0;
   let ang = -Math.PI / 2;
   vals.forEach((v, i) => {
    const slice = (v / sum) * Math.PI * 2;
    const x1 = cx + r * Math.cos(ang), y1 = cy + r * Math.sin(ang);
    const x2 = cx + r * Math.cos(ang + slice), y2 = cy + r * Math.sin(ang + slice);
    const large = slice > Math.PI ? 1 : 0;
    const col = PALETTE[i % PALETTE.length];
    if (vals.length === 1 || slice >= Math.PI * 1.999) {
     body += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}"/>`;
    } else {
     let d = `M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
     body += `<path d="${d}" fill="${col}" stroke="${bg}" stroke-width="1.5"/>`;
    }
    ang += slice;
   });
   if (ri > 0) body += `<circle cx="${cx}" cy="${cy}" r="${ri.toFixed(1)}" fill="${bg}"/>`;
   if (chart.legend !== false) {
    let lx = 14; const ly = H - 10;
    data.labels.slice(0, 6).forEach((lb, i) => {
     body += `<rect x="${lx}" y="${ly - 8}" width="8" height="8" rx="2" fill="${PALETTE[i % PALETTE.length]}"/>`;
     body += `<text x="${lx + 11}" y="${ly}" font-size="10" fill="${sub}">${esc(lb.slice(0, 8))}</text>`;
     lx += 16 + Math.min(8, lb.length) * 8 + 10;
    });
   }
  } else if (type === 'bar') {
   // Horizontal bar chart
   for (let t = 0; t <= 4; t++) {
    const v = minV + (span * t) / 4;
    const x = padL + ((v - minV) / span) * pw;
    body += `<line x1="${x}" y1="${padT}" x2="${x}" y2="${padT + ph}" stroke="${grid}" stroke-width="1"/>`;
    body += `<text x="${x}" y="${padT + ph + 13}" text-anchor="middle" font-size="9.5" fill="${sub}">${fmtTick(v)}</text>`;
   }
   const n = data.labels.length, ns = data.series.length;
   const groupH = ph / n, barH = Math.max(4, (groupH * 0.72) / ns);
   data.labels.forEach((lb, i) => {
    const y0 = padT + i * groupH;
    body += `<text x="${padL - 6}" y="${y0 + groupH / 2 + 3}" text-anchor="end" font-size="10" fill="${sub}">${esc(lb.slice(0, 7))}</text>`;
    data.series.forEach((s, si) => {
     const v = s.values[i] || 0;
     const bx = padL, bw = Math.max(1, (v / maxV) * pw);
     const by = y0 + groupH * 0.14 + si * barH;
     body += `<rect x="${bx}" y="${by}" width="${bw.toFixed(1)}" height="${(barH - 1).toFixed(1)}" rx="3" fill="${PALETTE[si % PALETTE.length]}"/>`;
    });
   });
  } else {
   // Axes + gridlines (col, line, area, scatter)
   for (let t = 0; t <= 4; t++) {
    const v = minV + (span * t) / 4;
    const y = yOf(v);
    body += `<line x1="${padL}" y1="${y}" x2="${padL + pw}" y2="${y}" stroke="${grid}" stroke-width="1"/>`;
    body += `<text x="${padL - 6}" y="${y + 3}" text-anchor="end" font-size="9.5" fill="${sub}">${fmtTick(v)}</text>`;
   }
   const n = data.labels.length, ns = data.series.length;
   const xStep = pw / Math.max(1, type === 'col' ? n : n - 1);
   data.labels.forEach((lb, i) => {
    if (n > 10 && i % Math.ceil(n / 8) !== 0 && i !== n - 1) return;
    const lx = type === 'col' ? padL + (i + 0.5) * xStep : padL + (n === 1 ? pw / 2 : i * xStep);
    body += `<text x="${lx.toFixed(1)}" y="${padT + ph + 14}" text-anchor="middle" font-size="9.5" fill="${sub}">${esc(lb.slice(0, 8))}</text>`;
   });
   if (type === 'col') {
    const bw = Math.max(4, (xStep * 0.68) / ns);
    const yZero = yOf(0);
    data.series.forEach((s, si) => {
     const col = PALETTE[si % PALETTE.length];
     s.values.forEach((v, i) => {
      const bx = padL + i * xStep + xStep * 0.16 + si * bw;
      const y = yOf(v), h = Math.abs(yZero - y);
      body += `<rect x="${bx.toFixed(1)}" y="${Math.min(y, yZero).toFixed(1)}" width="${Math.max(2, bw - 1).toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="3" fill="${col}"/>`;
     });
    });
   } else if (type === 'line' || type === 'area') {
    data.series.forEach((s, si) => {
     const col = PALETTE[si % PALETTE.length];
     const pts = s.values.map((v, i) => [padL + (n === 1 ? pw / 2 : i * xStep), yOf(v)]);
     const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
     if (type === 'area' && pts.length) {
      const ad = d + ` L ${pts[pts.length - 1][0].toFixed(1)} ${yOf(0).toFixed(1)} L ${pts[0][0].toFixed(1)} ${yOf(0).toFixed(1)} Z`;
      body += `<path d="${ad}" fill="${col}" fill-opacity="0.18"/>`;
     }
     body += `<path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
     pts.forEach(p => { body += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2" fill="${col}" stroke="${bg}" stroke-width="1"/>`; });
    });
   } else if (type === 'scatter') {
    data.series.forEach((s, si) => {
     const col = PALETTE[si % PALETTE.length];
     s.values.forEach((v, i) => {
      const px = padL + (n === 1 ? pw / 2 : i * xStep), py = yOf(v);
      body += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="${col}" fill-opacity="0.85"/>`;
     });
    });
   }
  }
  if (chart.legend !== false && type !== 'pie' && type !== 'doughnut') {
   let lx = padL; const ly = H - 8;
   data.series.slice(0, 6).forEach((s, i) => {
    body += `<rect x="${lx}" y="${ly - 8}" width="10" height="8" rx="2" fill="${PALETTE[i % PALETTE.length]}"/>`;
    body += `<text x="${lx + 14}" y="${ly}" font-size="10" fill="${sub}">${esc(s.name.slice(0, 12))}</text>`;
    lx += 20 + Math.min(12, s.name.length) * 8 + 12;
   });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
 }

 const TYPES = [['col', '세로 막대'], ['bar', '가로 막대'], ['line', '꺾은선'], ['area', '영역'], ['pie', '원형'], ['doughnut', '도넛'], ['scatter', '분산형']];
 root.WCharts = { renderSvg, extractData, TYPES, PALETTE };
})(typeof window !== 'undefined' ? window : globalThis);
