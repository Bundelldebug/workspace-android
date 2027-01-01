// Chart dialog shared by documents and slides: a small table to type or paste numbers into, with a live picture of the chart.
(function (root) {
 'use strict';
 const { h, button, dialog, snackbar } = root.WUI, FM = root.WFormula, MAXR = 60, MAXC = 9;
 const START = [[WT('항목'), WT('1분기'), WT('2분기')], [WT('매출'), '120', '145'], [WT('비용'), '80', '92'], [WT('이익'), '40', '53']];
 const numeric = v => { const s = String(v).trim().replace(/[,\s₩$€¥원%]/g, ''); return s !== '' && !isNaN(Number(s)) ? Number(s) : null; };
 // text rows → a book the chart renderer can read
 function book(rows) { const cells = {}; rows.forEach((r, i) => r.forEach((v, j) => { const n = i && j ? numeric(v) : null; cells[FM.addr(i, j)] = n == null ? v : n; })); return { value: (si, a) => cells[a] == null ? null : cells[a] }; }
 function svg(chart, w, hh) { const d = chart.data && chart.data.length ? chart.data : [['', WT('값')]]; return root.WCharts.renderSvg(Object.assign({ type: 'col', title: '', legend: true }, chart, { range: 'A1:' + FM.addr(d.length - 1, d[0].length - 1), w, h: hh }), book(d), 0, false); }
 function png(chart, w, hh) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => { const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = hh * 2; const g = cv.getContext('2d'); g.drawImage(im, 0, 0, w * 2, hh * 2); res(cv.toDataURL('image/png')); }; im.onerror = () => rej(new Error(WT('차트를 그림으로 만들지 못했습니다.'))); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(chart, w, hh)); }); }
 // drop empty rows and columns at the end
 function trim(rows) { let r = rows.length, c = Math.max(0, ...rows.map(x => x.length)); while (r > 1 && !rows[r - 1].some(v => String(v).trim())) r--; while (c > 1 && !rows.slice(0, r).some(x => String(x[c - 1] || '').trim())) c--; return rows.slice(0, r).map(x => Array.from({ length: c }, (_, i) => String(x[i] == null ? '' : x[i]).trim())); }
 async function ask(old, rows, title) {
  let data = trim((old && old.data || rows || START).slice(0, MAXR).map(r => r.slice(0, MAXC))); const type = h('select', null, root.WCharts.TYPES.map(([v, l]) => h('option', { value: v, text: l, selected: old && old.type === v || null }))), name = h('input', { value: old ? old.title || '' : rows ? '' : WT('분기별 실적'), placeholder: WT('비워 두면 제목 없이') }), swap = h('input', { type: 'checkbox' }), legend = h('input', { type: 'checkbox' }), grid = h('div.cb-grid'), view = h('div.cb-view'); swap.checked = !!(old && old.switchRC); legend.checked = !old || old.legend !== false; const more = root.WCharts.options(old || {}, type);
  const read = () => trim(data), made = () => { const c = { type: type.value, title: name.value.trim(), legend: legend.checked, data: read() }; if (swap.checked) c.switchRC = true; return more.write(c); }, draw = () => { view.innerHTML = svg(made(), 420, 260); };
  const focus = (r, c) => { const i = grid.querySelector('[data-r="' + r + '"][data-c="' + c + '"]'); if (i) { i.focus(); i.select(); } };
  const build = () => {
   const R = Math.min(MAXR, Math.max(4, data.length + 1)), C = Math.min(MAXC, Math.max(3, ...data.map(r => r.length + 1))); grid.style.gridTemplateColumns = 'minmax(88px, 1.3fr) repeat(' + (C - 1) + ', minmax(68px, 1fr))';
   grid.replaceChildren(...Array.from({ length: R * C }, (_, k) => { const r = Math.floor(k / C), c = k % C, i = h('input', { value: data[r] && data[r][c] || '', 'data-r': r, 'data-c': c, 'aria-label': WT('{0}행 {1}열', r + 1, c + 1), class: !r || !c ? 'hd' : '', autocomplete: 'off' });
    i.addEventListener('input', () => { while (data.length <= r) data.push([]); while (data[r].length <= c) data[r].push(''); data[r][c] = i.value; draw(); if (i.value && (r === R - 1 && R < MAXR || c === C - 1 && C < MAXC)) { const at = i.selectionStart; build(); const n = grid.querySelector('[data-r="' + r + '"][data-c="' + c + '"]'); n.focus(); n.setSelectionRange(at, at); } });
    i.addEventListener('keydown', e => { if (e.isComposing) return; const go = { Enter: [1, 0], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key]; if (go) { e.preventDefault(); e.stopPropagation(); focus(r + go[0], c); } });
    i.addEventListener('paste', e => { const t = e.clipboardData && e.clipboardData.getData('text/plain'); if (!t || !/[\t\n]/.test(t.trim())) return; e.preventDefault(); const got = root.WCsv.parseRows(t.replace(/\r?\n$/, ''), t.includes('\t') ? '\t' : ','); got.forEach((row, y) => row.forEach((v, x) => { if (r + y >= MAXR || c + x >= MAXC) return; while (data.length <= r + y) data.push([]); while (data[r + y].length <= c + x) data[r + y].push(''); data[r + y][c + x] = v; })); build(); draw(); if (r + got.length > MAXR || c + Math.max(...got.map(q => q.length)) > MAXC) snackbar(WT('{0}행 {1}열까지만 넣었습니다.', MAXR, MAXC)); }); return i; }));
  };
  [type, name, swap, legend].concat(more.inputs).forEach(x => x.addEventListener('input', draw)); build(); draw(); const F = (l, e) => h('div.field', null, h('label', { text: l }), e), T = (e, t) => h('label', null, e, h('span', { text: t }));
  const ok = await dialog({ title: title || (old ? WT('차트 고치기') : WT('차트 넣기')), size: 'wide', body: h('div.cb-body', null, h('div.stack', null, h('div.al-opts', null, F(WT('종류'), type), F(WT('제목'), name)), h('div.cb-wrap', null, grid), h('div.row', null, h('span.t-body-s.muted', { text: WT('첫 줄과 첫 열은 이름입니다. 스프레드시트에서 복사해 붙여도 됩니다.') }), button(WT('모두 비우기'), { kind: 'text xs', onclick: () => { data = [['']]; build(); draw(); focus(0, 0); } }))), h('div.stack', null, view, h('div.sh-checks', null, T(legend, WT('범례 보이기')), T(swap, WT('행과 열 바꾸기')), more.checks), more.field)), actions: [{ label: WT('취소'), value: false }, { label: old ? WT('바꾸기') : WT('넣기'), value: true, default: true }] });
  if (!ok) return null; const c = made(); if (c.data.length < 2 || !c.data.slice(1).some(r => r.slice(1).some(v => numeric(v) != null))) { snackbar(WT('차트로 그릴 숫자가 없습니다.')); return null; } return c;
 }
 // the table under the caret gives the first numbers
 const tableRows = t => Array.from(t.rows).map(r => Array.from(r.cells).flatMap(c => [c.textContent.replace(/\s+/g, ' ').trim()].concat(Array(Math.max(0, c.colSpan - 1)).fill(''))));
 async function docs(ed, img) {
  const r = ed.range(), cell = !img && ed.cellAt(), t = cell && cell.closest('table'); let old = null; if (img) try { old = JSON.parse(img.dataset.chart); } catch (_) { snackbar(WT('차트 자료를 읽지 못했습니다.')); return; }
  const c = await ask(old, t ? tableRows(t) : null); if (!c) return; const alt = WT('차트{0}', c.title ? ': ' + c.title : ''), W = Math.min(ed.page.w - ed.page.margin.left - ed.page.margin.right, 560), w = img ? +img.getAttribute('width') || 560 : W, hh = img && +img.getAttribute('height') || Math.round(w * .6);
  const src = await png(c, Math.max(220, Math.round(w)), Math.max(160, Math.round(hh))); if (img && img.isConnected) { img.src = src; img.alt = alt; img.dataset.chart = JSON.stringify(c); ed.hideImageTools(); ed.dirty(); ed.snapshot(); return; }
  const html = '<img src="' + src + '" width="' + Math.round(w) + '" height="' + hh + '" alt="' + root.WXml.escHtml(alt) + '" data-chart="' + root.WXml.escHtml(JSON.stringify(c)) + '">'; ed.restoreRange(r); if (t) { const p = document.createElement('p'); p.innerHTML = html; t.after(p); ed.dirty(); } else ed.insertHtml(html); ed.snapshot();
 }
 root.WChartBox = { ask, docs, png, svg, trim, numeric };
})(window);
