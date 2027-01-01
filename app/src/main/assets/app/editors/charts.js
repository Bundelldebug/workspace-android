// Pure SVG chart renderer for Graphs (col, bar, line, area, pie, doughnut, scatter).
// M3E palette, zero external libraries, CSP-safe.
(function (root) {
 'use strict';
 const PALETTE = ['#0B57D0', '#188038', '#E37400', '#9334E6', '#D93025', '#00897B', '#3949AB', '#F9AB00'];
 const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

 // labels, series and, when the first column holds numbers, their x positions
 function extractData(chart, book, activeSi) { const d = book && root.WChartXml.parts(chart, book, activeSi); return d ? { labels: d.labels, series: d.series, xs: d.xs } : { labels: [], series: [] }; }

 // a round step for the scale, a little under or over the given one
 function niceStep(v) { const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; }
 const STACK = new Set(['col', 'bar', 'area']), TREND = new Set(['col', 'line', 'scatter']);
 const value = v => Number((Math.abs(v) >= 100 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100)).toLocaleString('en-US');
 // straight line of least squares: its two ends
 function fit(x, y) { const n = Math.min(x.length, y.length); if (n < 2) return null; let mx = 0, my = 0, a = 0, b = 0; for (let i = 0; i < n; i++) { mx += x[i] / n; my += y[i] / n; } for (let i = 0; i < n; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; } if (!b) return null; const k = a / b, lo = Math.min(...x), hi = Math.max(...x); return { x: [lo, hi], ends: [my + k * (lo - mx), my + k * (hi - mx)], slope: k }; }
 function fmtTick(n) {
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return Number.isInteger(n) ? String(n) : (Math.round(n * 100) / 100).toString();
 }

 function renderSvg(chart, book, activeSi, dark) {
  const W = Math.max(220, chart.w || 420), H = Math.max(160, chart.h || 260);
  const fg = dark ? '#E3E3E3' : root.WPaper.INK.text;
  const sub = dark ? root.WPaper.INK.axis : root.WPaper.INK.sub;
  const grid = dark ? '#3C4043' : root.WPaper.INK.grid;
  const bg = dark ? '#1E1F22' : root.WPaper.INK.white;
  const data = extractData(chart, book, activeSi);
  const type = chart.type || 'col';
  const titleH = chart.title ? 28 : 8;
  const legendH = chart.legend !== false && data.series.length > 0 ? 24 : 8;

  let body = `<rect width="${W}" height="${H}" rx="12" fill="${bg}"/>`;
  if (chart.title) body += `<text x="${W / 2}" y="20" text-anchor="middle" font-size="13" font-weight="600" fill="${fg}">${esc(chart.title)}</text>`;

  if (!data.series.length || !data.labels.length) {
   body += WT('<text x="{0}" y="{1}" text-anchor="middle" font-size="12" fill="{2}">표시할 데이터가 없습니다 ({3})</text>', W / 2, H / 2, sub, esc(chart.range || ''));
   return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`;
  }

  const padL = 44, padR = 16, padT = titleH + 8, padB = legendH + 24;
  const pw = Math.max(40, W - padL - padR), ph = Math.max(40, H - padT - padB);
  const stack = STACK.has(type) && chart.stack || '', at = [], pct = stack === 'pct';
  if (stack) data.labels.forEach((_, i) => { let up = 0, down = 0; const all = pct ? data.series.reduce((t, s) => t + Math.abs(s.values[i] || 0), 0) || 1 : 1; data.series.forEach((s, k) => { const v = (s.values[i] || 0) / all, a = v < 0 ? down : up; (at[k] = at[k] || [])[i] = [a, a + v]; if (v < 0) down += v; else up += v; }); });
  const trends = chart.trend && !stack && TREND.has(type) ? data.series.map(s => fit(type === 'scatter' && data.xs ? data.xs : s.values.map((_, i) => i), s.values)) : [];
  const allVals = stack ? at.flat(2) : data.series.flatMap((s, k) => s.values.concat(trends[k] ? trends[k].ends : []));
  const many = data.labels.length * data.series.length > 60, tag = (x, y, t, anchor, col) => chart.labels && !many ? `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor || 'middle'}" font-size="9.5" font-weight="600" fill="${col || fg}">${esc(t)}</text>` : '', say = v => pct ? Math.round(v * 100) + '%' : value(v), tick = v => pct ? Math.round(v * 100) + '%' : fmtTick(v);
  const hi = Math.max(0, ...allVals), lo = Math.min(0, ...allVals), gapV = pct ? (lo < 0 ? .5 : .25) : niceStep((hi - lo || 10) / 4);
  const maxV = pct ? 1 : Math.max(Math.ceil(hi / gapV - 1e-9) * gapV, hi ? gapV : 0) || (lo < 0 ? 0 : 4 * gapV), minV = pct ? (lo < 0 ? -1 : 0) : Math.floor(lo / gapV + 1e-9) * gapV, T = Math.max(1, Math.round((maxV - minV) / gapV));
  const span = Math.max(1e-9, maxV - minV);
  const xs = type === 'scatter' && data.xs, x0 = xs ? Math.min(...xs) : 0, xw = xs ? Math.max(1e-9, Math.max(...xs) - x0) : 1, xAt = v => padL + ((v - x0) / xw) * (W - padL - padR);
  const yOf = v => padT + ph - ((v - minV) / span) * ph;

  if (type === 'pie' || type === 'doughnut') {
   const vals = data.series[0].values.map(v => Math.max(0, v));
   const sum = vals.reduce((a, b) => a + b, 0) || 1;
   const cx = W / 2, cy = titleH + (H - titleH - legendH) / 2;
   const r = Math.max(24, Math.min(W, H - titleH - legendH) * 0.36);
   const ri = type === 'doughnut' ? r * 0.56 : 0;
   let ang = -Math.PI / 2, tags = '';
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
    if (slice > .17) { const m = ang + slice / 2, q = ri ? (r + ri) / 2 : r * .68; tags += tag(cx + q * Math.cos(m), cy + q * Math.sin(m) + 3, Math.round(v / sum * 100) + '%', 'middle', root.WPaper.INK.white); }
    ang += slice;
   });
   if (ri > 0) body += `<circle cx="${cx}" cy="${cy}" r="${ri.toFixed(1)}" fill="${bg}"/>`;
   body += tags;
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
   for (let t = 0; t <= T; t++) {
    const v = minV + (span * t) / T;
    const x = padL + ((v - minV) / span) * pw;
    body += `<line x1="${x}" y1="${padT}" x2="${x}" y2="${padT + ph}" stroke="${grid}" stroke-width="1"/>`;
    body += `<text x="${x}" y="${padT + ph + 13}" text-anchor="middle" font-size="9.5" fill="${sub}">${tick(v)}</text>`;
   }
   const n = data.labels.length, ns = stack ? 1 : data.series.length, xOf = v => padL + ((v - minV) / span) * pw;
   const groupH = ph / n, barH = Math.max(4, (groupH * 0.72) / ns);
   data.labels.forEach((lb, i) => {
    const y0 = padT + i * groupH;
    body += `<text x="${padL - 6}" y="${y0 + groupH / 2 + 3}" text-anchor="end" font-size="10" fill="${sub}">${esc(lb.slice(0, 7))}</text>`;
    data.series.forEach((s, si) => {
     const v = s.values[i] || 0;
     const q = stack ? at[si][i] : [0, v], bx = Math.min(xOf(q[0]), xOf(q[1])), bw = Math.max(1, Math.abs(xOf(q[1]) - xOf(q[0])));
     const by = y0 + groupH * 0.14 + (stack ? 0 : si) * barH;
     body += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${(barH - 1).toFixed(1)}" rx="${stack ? 0 : 3}" fill="${PALETTE[si % PALETTE.length]}"/>`;
     if (v) body += stack ? bw > 22 ? tag(bx + bw / 2, by + barH / 2 + 3, say(q[1] - q[0]), 'middle', root.WPaper.INK.white) : '' : barH > 8 ? xOf(v) > W - 34 && v > 0 ? tag(xOf(v) - 4, by + barH / 2 + 3, say(v), 'end', root.WPaper.INK.white) : tag(xOf(v) + (v < 0 ? -4 : 4), by + barH / 2 + 3, say(v), v < 0 ? 'end' : 'start') : '';
    });
   });
  } else {
   // Axes + gridlines (col, line, area, scatter)
   for (let t = 0; t <= T; t++) {
    const v = minV + (span * t) / T;
    const y = yOf(v);
    body += `<line x1="${padL}" y1="${y}" x2="${padL + pw}" y2="${y}" stroke="${grid}" stroke-width="1"/>`;
    body += `<text x="${padL - 6}" y="${y + 3}" text-anchor="end" font-size="9.5" fill="${sub}">${tick(v)}</text>`;
   }
   const n = data.labels.length, ns = stack ? 1 : data.series.length;
   const xStep = pw / Math.max(1, type === 'col' ? n : n - 1);
   if (xs) for (let t = 0; t <= 4; t++) body += `<text x="${xAt(x0 + xw * t / 4).toFixed(1)}" y="${padT + ph + 14}" text-anchor="middle" font-size="9.5" fill="${sub}">${fmtTick(x0 + xw * t / 4)}</text>`;
   else data.labels.forEach((lb, i) => {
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
      const bx = padL + i * xStep + xStep * 0.16 + (stack ? 0 : si) * bw, q = stack ? at[si][i] : [0, v];
      const y = yOf(q[1]), base = stack ? yOf(q[0]) : yZero, h = Math.abs(base - y);
      body += `<rect x="${bx.toFixed(1)}" y="${Math.min(y, base).toFixed(1)}" width="${Math.max(2, bw - 1).toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="${stack ? 0 : 3}" fill="${col}"/>`;
      if (v) body += stack ? h > 12 && bw > 20 ? tag(bx + bw / 2, (y + base) / 2 + 3, say(q[1] - q[0]), 'middle', root.WPaper.INK.white) : '' : bw > 9 ? tag(bx + bw / 2, v < 0 ? y + 11 : y - 4, say(v)) : '';
     });
    });
   } else if (type === 'line' || type === 'area') {
    data.series.forEach((s, si) => {
     const col = PALETTE[si % PALETTE.length];
     const px = i => padL + (n === 1 ? pw / 2 : i * xStep), pts = s.values.map((v, i) => [px(i), yOf(stack ? at[si][i][1] : v)]);
     const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
     if (type === 'area' && pts.length) {
      const ad = d + (stack ? at[si].map((q, i) => ` L ${px(i).toFixed(1)} ${yOf(q[0]).toFixed(1)}`).reverse().join('') + ' Z' : ` L ${pts[pts.length - 1][0].toFixed(1)} ${yOf(0).toFixed(1)} L ${pts[0][0].toFixed(1)} ${yOf(0).toFixed(1)} Z`);
      body += `<path d="${ad}" fill="${col}" fill-opacity="${stack ? 0.55 : 0.18}"/>`;
     }
     body += `<path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
     pts.forEach(p => { body += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2" fill="${col}" stroke="${bg}" stroke-width="1"/>`; });
     pts.forEach((p, i) => { body += tag(p[0], p[1] - 7, say(stack ? at[si][i][1] - at[si][i][0] : s.values[i])); });
    });
   } else if (type === 'scatter') {
    data.series.forEach((s, si) => {
     const col = PALETTE[si % PALETTE.length];
     s.values.forEach((v, i) => {
      const px = xs ? xAt(xs[i]) : padL + (n === 1 ? pw / 2 : i * xStep), py = yOf(v);
      body += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="${col}" fill-opacity="0.85"/>` + tag(px, py - 7, say(v));
     });
    });
   }
   trends.forEach((t, k) => { if (!t) return; const x = i => type === 'scatter' && xs ? xAt(i) : type === 'col' ? padL + (i + .5) * xStep : padL + i * xStep; body += `<path d="M${x(t.x[0]).toFixed(1)} ${yOf(t.ends[0]).toFixed(1)} L${x(t.x[1]).toFixed(1)} ${yOf(t.ends[1]).toFixed(1)}" fill="none" stroke="${PALETTE[k % PALETTE.length]}" stroke-width="2" stroke-dasharray="6 4" stroke-linecap="round"/>`; });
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

 const TYPES = [['col', WT('세로 막대')], ['bar', WT('가로 막대')], ['line', WT('꺾은선')], ['area', WT('영역')], ['pie', WT('원형')], ['doughnut', WT('도넛')], ['scatter', WT('분산형')]];
 // the choices shared by every chart dialog: stacking, values on the chart, trend line
 function options(ch, type) {
  const { h } = root.WUI, stack = h('select', null, [['', WT('나란히')], ['sum', WT('쌓아서')], ['pct', WT('쌓아서 100%로')]].map(([v, t]) => h('option', { value: v, text: t, selected: (ch.stack || '') === v || null }))), box = (on, t) => { const x = h('input', { type: 'checkbox' }); x.checked = !!on; return [x, h('label', null, x, h('span', { text: t }))]; }, [labels, l1] = box(ch.labels, WT('값 표시')), [trend, l2] = box(ch.trend, WT('추세선 넣기')), field = h('div.field', null, h('label', { text: WT('여러 항목을 그리는 방법') }), stack);
  const sync = () => { field.style.display = STACK.has(type.value) ? '' : 'none'; l2.style.display = TREND.has(type.value) && !(STACK.has(type.value) && stack.value) ? '' : 'none'; }; type.addEventListener('change', sync); stack.addEventListener('change', sync); sync();
  return { field, checks: [l1, l2], inputs: [stack, labels, trend], write(c) { for (const [k, v] of [['stack', STACK.has(type.value) && stack.value], ['labels', labels.checked], ['trend', trend.checked && l2.style.display !== 'none']]) if (v) c[k] = v; else delete c[k]; return c; } };
 }
 root.WCharts = { renderSvg, extractData, TYPES, PALETTE, options, STACK, TREND, fit };
})(typeof window !== 'undefined' ? window : globalThis);
