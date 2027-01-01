// Tables in a PDF → spreadsheet: ruled tables cell by cell, tables without lines by how their words line up.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, T = root.WPdfText, FM = root.WFormula, A = FM.addr, MAXROW = 20000;
 // [[text, …]] with joined cells kept as { t, w, h }; places covered by a joined cell are null
 function fromHtml(html) {
  const d = document.createElement('div'); d.innerHTML = html; return Array.from(d.querySelectorAll('table')).filter(t => t.querySelector('td[style*="width"]')).map(t => { const g = []; Array.from(t.rows).forEach((tr, r) => { g[r] = g[r] || []; let c = 0; for (const td of tr.cells) { while (g[r][c] !== undefined) c++; const w = td.colSpan, hh = td.rowSpan; for (let a = 0; a < hh; a++) for (let b = 0; b < w; b++) (g[r + a] = g[r + a] || [])[c + b] = null; g[r][c] = { t: Array.from(td.querySelectorAll('p, li'), p => p.textContent.trim()).filter(Boolean).join(' '), w, h: hh }; c += w; } }); const n = Math.max(...g.map(r => r.length)); return g.map(r => Array.from({ length: n }, (_, c) => r[c] === undefined ? { t: '', w: 1, h: 1 } : r[c])); });
 }
 // lines of a page that stand in columns
 function loose(lines) {
  const l = lines.slice().sort((a, b) => a.y - b.y || a.x - b.x), rows = []; for (const q of l) { const z = rows[rows.length - 1]; if (z && Math.abs(z[0].y - q.y) < Math.max(1.5, q.size * .3)) z.push(q); else rows.push([q]); } rows.forEach(r => r.sort((a, b) => a.x - b.x)); const out = []; let run = [];
  const flush = () => {
   while (run.length && run[0].length < 2) run.shift(); while (run.length && run[run.length - 1].length < 2) run.pop(); const many = run.filter(r => r.length > 1); if (many.length < 3) { run = []; return; }
   const col = []; for (const q of many.flat().sort((a, b) => a.x - b.x)) { const z = col[col.length - 1]; if (z && q.x < z.x1 - .5) z.x1 = Math.max(z.x1, q.x1); else col.push({ x: q.x, x1: q.x1 }); } if (col.length < 2 || col.length > 60) { run = []; return; }
   const at = q => { let b = 0, v = -1e9; col.forEach((c, i) => { const o = Math.min(c.x1, q.x1) - Math.max(c.x, q.x); if (o > v) { v = o; b = i; } }); return b; }, g = []; let last = 0;
   for (const r of run) { const one = r.length < 2, z = g[g.length - 1]; if (one && z && r[0].y - last < r[0].size * 1.6) { const c = z[at(r[0])]; c.t = c.t ? c.t + ' ' + r[0].t : r[0].t; } else { const row = col.map(() => ({ t: '', w: 1, h: 1 })); for (const q of r) { const c = row[at(q)]; c.t = c.t ? c.t + ' ' + q.t : q.t; } g.push(row); } last = r[0].y; }
   if (g.reduce((n, r) => n + r.filter(c => c.t).length, 0) / (g.length * col.length) >= .4) out.push(g); run = [];
  };
  const wide = l.length ? Math.max(...l.map(q => q.x1)) - Math.min(...l.map(q => q.x)) : 0;
  for (const r of rows) { const z = run[run.length - 1]; if (z && r[0].y - z[0].y > r[0].size * 3.4) flush(); if (r.length < 2) { if (!run.length) continue; if (r[0].x1 - r[0].x > wide * .55) { flush(); continue; } } run.push(r); } flush(); return out;
 }
 async function pageTables(pdf, i) { const ruled = fromHtml((await T.convert(pdf, { pages: [i], pics: false, heads: false })).html); if (ruled.length) return ruled; const g = await pdf.words(pdf.pages[i]); return loose(root.WPdfDoc.lines(g.words.filter(w => !w.ghost || !g.words.some(q => !q.ghost)))); }
 const rowText = r => r.map(c => c ? c.t : '').join('\u0001').replace(/\s+/g, '');
 // the same table going on over the next page; its heading is not repeated
 function join(list) { const out = []; for (const x of list) { const z = out[out.length - 1]; if (z && x.first && z.lastOnPage && x.page === z.to + 1 && x.g[0].length === z.g[0].length) { const same = rowText(x.g[0]) === rowText(z.g[0]) && rowText(x.g[0]); z.g = z.g.concat(same ? x.g.slice(1) : x.g); z.to = x.page; z.lastOnPage = x.lastOnPage; } else out.push(Object.assign({ to: x.page }, x, { g: x.g.slice() })); } return out; }
 function value(t) { const s = t.trim(), neg = /^([△▲−–-])\s?(₩?[\d,]*\.?\d+%?)$/.exec(s), p = /^['=]/.test(s) ? { v: "'" + s } : root.WSheetsEditor.parseInput(neg ? '-' + neg[2] : s); return p; }
 function sheet(name, g) { const cells = {}, merges = [], cols = {}, wide = []; g.slice(0, MAXROW).forEach((r, i) => r.forEach((c, j) => { if (!c) return; if (c.w > 1 || c.h > 1) merges.push(A(i, j) + ':' + A(i + c.h - 1, j + c.w - 1)); if (!c.t) return; const p = value(c.t), s = {}; if (p.fmt) s.fmt = p.fmt; if (i === 0) { s.b = 1; s.bg = 'E8F0FE'; } if (c.w > 1) s.align = 'center'; else wide[j] = Math.max(wide[j] || 0, Array.from(c.t).reduce((n, x) => n + (x.charCodeAt(0) > 0x1100 ? 13 : 7.5), 0)); cells[A(i, j)] = Object.keys(s).length ? { v: p.v, s } : { v: p.v }; })); wide.forEach((w, j) => { const q = Math.round(Math.max(60, Math.min(320, w + 18))); if (q !== 100) cols[FM.colName(j)] = q; }); return { name, cells, cols, rows: {}, merges, freeze: { r: 1, c: 0 } }; }
 // pages: [{ pid, idx }] as in the viewer, open(pid) → pdf
 async function collect(pages, open, tick) { const list = []; let n = 0; for (const p of pages) { n++; const pdf = await open(p.pid); if (!pdf || !pdf.pages[p.idx]) continue; const t = await pageTables(pdf, p.idx); t.forEach((g, i) => list.push({ g, page: n, first: !i, lastOnPage: i === t.length - 1 })); if (tick) tick(n); await new Promise(r => setTimeout(r)); } return list; }
 async function run(pages, open, name) {
  if (!(await open(pages[0].pid))) { snackbar(open.locked ? WT('암호를 풀 수 없어 표를 읽지 못했습니다.') : WT('이 PDF의 내용을 읽지 못했습니다.')); return; } snackbar(WT('표를 찾는 중입니다…')); let raw; try { raw = await collect(pages, open); } catch (e) { snackbar(WT('표를 읽지 못했습니다: {0}', e && e.message || e)); return; }
  if (!raw.length) { snackbar(WT('표를 찾지 못했습니다. 스캔한 그림 속의 표는 읽을 수 없습니다.')); return; }
  const cont = h('input', { type: 'checkbox', checked: true }), box = h('div.pt-list'), info = h('p.t-body-m', { role: 'status' }); let list = [], on = [];
  const draw = () => { list = cont.checked ? join(raw) : raw; on = list.map(() => h('input', { type: 'checkbox', checked: true })); info.textContent = WT('표 {0}개를 찾았습니다. 표마다 시트 하나로 옮깁니다.', list.length); box.replaceChildren(...list.map((x, i) => h('label.pt-row', null, on[i], h('div', null, h('b', { text: WT('{0}쪽 · {1}행 {2}열', x.to > x.page ? x.page + '~' + x.to : x.page, x.g.length, x.g[0].length) }), h('div.up-view', null, h('table', null, h('tbody', null, x.g.slice(0, 3).map(r => h('tr', null, r.slice(0, 8).map(c => c ? h('td', { text: c.t.slice(0, 24), colspan: c.w > 1 ? Math.min(c.w, 8) : null }) : null)))))))))); }; cont.addEventListener('change', draw); draw();
  const ok = await dialog({ title: WT('표를 {0}로', root.WApp.KIND_NAME.sheets), body: h('div.stack', null, info, raw.length > 1 ? h('div.sh-checks', null, h('label', null, cont, h('span', { text: WT('쪽이 바뀌며 이어지는 표는 하나로 잇기') }))) : null, box), actions: [{ label: WT('취소'), value: false }, { label: WT('옮기기'), value: true, default: true }] }); if (!ok) return; const take = list.filter((_, i) => on[i].checked); if (!take.length) { snackbar(WT('옮길 표를 골라 주세요.')); return; }
  const sheets = take.map((x, i) => sheet(WT('표 {0}', i + 1), x.g)); await root.WApp.newDocument({ kind: 'sheets', name: WT('{0} 표', name), make: () => ({ kind: 'sheets', sheets }) }); snackbar(WT('표 {0}개를 옮겼습니다. 숫자와 칸이 맞는지 살펴봐 주세요.', sheets.length)); return sheets;
 }
 root.WPdfTables = { run, collect, join, loose, fromHtml, value, sheet };
})(window);
