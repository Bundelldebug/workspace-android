// Saves one document as several files, cut at its headings or page breaks, and sets the column widths of a table in one go.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FORMATS = [['docx', WT('Word 문서 (.docx)')], ['hwpx', WT('한글 문서 (.hwpx)')], ['odt', 'OpenDocument (.odt)'], ['html', WT('웹 페이지 (.html)')], ['txt', WT('텍스트 (.txt)')]];
 const safe = s => String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 60).trim(), has = l => l.some(n => n.textContent.trim() || n.nodeType === 1 && (n.matches('img, table') || n.querySelector('img, table')));
 // how: 'h1' … 'h3' (that level and above) or 'page'
 function cut(box, how) {
  const parts = [{ name: '', nodes: [], front: true }], lv = +how[1] || 0;
  for (const n of Array.from(box.childNodes)) {
   const el = n.nodeType === 1 ? n : null; if (el && el.matches('nav.ws-toc')) continue; const brk = el && el.matches('hr.page-break'), head = el && /^H[1-4]$/.test(el.tagName) && +el.tagName[1] <= lv && el.textContent.trim();
   if (how === 'page') { if (brk) { parts.push({ name: '', nodes: [] }); continue; } } else if (head) { const p = parts[parts.length - 1].nodes; while (p.length && (p[p.length - 1].nodeType === 1 && p[p.length - 1].matches('hr.page-break') || p[p.length - 1].nodeType !== 1 && !p[p.length - 1].textContent.trim())) p.pop(); parts.push({ name: el.textContent.trim(), nodes: [] }); }
   parts[parts.length - 1].nodes.push(n);
  }
  const out = parts.filter(p => has(p.nodes)); for (const p of out) if (!p.name) { const f = p.nodes.find(n => n.nodeType === 1 && /^H[1-4]$/.test(n.tagName) && n.textContent.trim()) || p.nodes.find(n => n.textContent.trim()); p.name = p.front && how !== 'page' ? WT('앞부분') : f ? f.textContent.trim().slice(0, 40) : WT('그림'); } return out;
 }
 // a part takes only its own notes and comments; links to places in other parts become plain text
 function model(base, part) {
  const box = document.createElement('div'); part.nodes.forEach(n => box.append(n.cloneNode(true))); const m = Object.assign({}, base); delete m.footnotes; delete m.comments; delete m.source;
  const notes = [], to = new Map(); for (const x of box.querySelectorAll('sup.ws-fn')) { const f = (base.footnotes || []).find(q => String(q.id) === x.dataset.fn); if (!f) { x.remove(); continue; } if (!to.has(f)) { to.set(f, String(to.size + 1)); notes.push(Object.assign({}, f, { id: to.get(f) })); } x.dataset.fn = x.textContent = to.get(f); }
  const mine = new Set(Array.from(box.querySelectorAll('.ws-cm'), x => x.dataset.cm)), com = (base.comments || []).filter(c => mine.has(String(c.id))); if (notes.length) m.footnotes = notes; if (com.length) m.comments = com;
  for (const a of box.querySelectorAll('a[href^="#"]')) { let id = a.getAttribute('href').slice(1); try { id = decodeURIComponent(id); } catch (_) { /* as written */ } if (id && !Array.from(box.querySelectorAll('[id]')).some(e => e.id === id)) a.replaceWith(...a.childNodes); }
  m.html = box.innerHTML; return m;
 }
 function names(parts, number) { const seen = new Set(), w = Math.max(2, String(parts.length).length); return parts.map((p, i) => { let n = (number ? String(i + 1).padStart(w, '0') + '_' : '') + (safe(p.name) || WT('문서')), k = n; for (let q = 2; seen.has(k.toLowerCase()); q++) k = n + ' (' + q + ')'; seen.add(k.toLowerCase()); return k; }); }
 async function make(base, parts, ext, number) { const n = names(parts, number), files = []; for (let i = 0; i < parts.length; i++) { const b = await root.WFormats.save(model(base, parts[i]), ext), d = b.bytes || b; files.push({ name: n[i] + '.' + ext, data: typeof d === 'string' ? new TextEncoder().encode(d) : d }); } return files; }
 async function open(ed) {
  ed.snapshot(); const base = ed.getModel(), box = document.createElement('div'); box.innerHTML = base.html; const n = t => box.querySelectorAll(':scope > ' + t).length, start = n('h1') > 1 ? 'h1' : n('h2') > 1 ? 'h2' : n('hr.page-break') ? 'page' : 'h1';
  const pick = (a, v) => { const e = h('select', null, a.map(([k, l]) => h('option', { value: k, text: l }))); e.value = v; return e; }, F = (l, x) => h('div.field', null, h('label', { text: l }), x), how = pick([['h1', WT('제목 1마다')], ['h2', WT('제목 1 · 2마다')], ['h3', WT('제목 1 · 2 · 3마다')], ['page', WT('페이지 나누기마다')]], start), front = pick([['own', WT('따로 저장')], ['join', WT('첫 파일에 붙이기')], ['drop', WT('빼기')]], 'join'), ext = pick(FORMATS, FORMATS.some(f => f[0] === (base.source || {}).ext) ? base.source.ext : 'docx'), num = h('input', { type: 'checkbox', checked: true }), info = h('div.sr-info', { role: 'status' }), list = h('div.dj-list'), frontF = F(WT('첫 제목 앞의 글'), front); let parts = [];
  const calc = () => {
   parts = cut(box, how.value); const lead = parts[0] && parts[0].front && how.value !== 'page' && parts.length > 1; frontF.style.display = lead ? '' : 'none'; if (lead && front.value !== 'own') { const p = parts.shift(); if (front.value === 'join') parts[0] = { name: parts[0].name, nodes: p.nodes.concat(parts[0].nodes) }; }
   info.textContent = parts.length > 1 ? WT('파일 {0}개로 나누어 ZIP 하나에 담습니다.', parts.length) : WT('이 기준으로는 나눌 곳이 없습니다.'); const nm = names(parts, num.checked);
   list.replaceChildren(...(parts.length > 1 ? parts.slice(0, 100).map((p, i) => h('div.ds-row', null, h('span', { text: nm[i] + '.' + ext.value }), h('small.tabular', { text: WT('{0}자', p.nodes.reduce((s, q) => s + q.textContent.replace(/\s/g, '').length, 0).toLocaleString()) }))) : []));
  };
  [how, front, ext, num].forEach(x => x.addEventListener('change', calc)); calc();
  const ok = await dialog({ title: WT('문서 나누기'), body: h('div.stack', null, h('div.al-opts', null, F(WT('나눌 곳'), how), F(WT('파일 형식'), ext), frontF), h('div.sh-checks', null, h('label', null, num, h('span', { text: WT('파일 이름 앞에 번호 붙이기') }))), info, list), actions: [{ label: WT('취소'), value: false }, { label: WT('ZIP으로 저장'), value: true, default: true }] });
  if (!ok) return; if (parts.length < 2) { snackbar(WT('나눌 곳이 없어 저장하지 않았습니다.')); return; } if (parts.length > 300) { snackbar(WT('파일이 300개를 넘습니다. 더 큰 제목에서 나누어 주세요.')); return; }
  const name = ed.ctx.doc && ed.ctx.doc.name || WT('문서'); let zip; try { zip = await root.WZip.writeZip(await make(base, parts, ext.value, num.checked)); } catch (e) { ed.ctx.app.errorDialog(WT('문서를 나누지 못했습니다'), e); return; }
  const got = await ed.ctx.host.call('saveFile', { path: '', name: WT('{0}_나눈 문서.zip', name), ext: 'zip', kind: 'image', saveAs: true, data: root.WZip.b64encode(zip), formats: ['zip'] }); if (got) snackbar(WT('파일 {0}개를 ZIP으로 저장했습니다.', parts.length));
 }
 // ---------- table widths ----------
 function grid(table) { const g = [], cells = []; Array.from(table.rows).forEach((tr, r) => { g[r] = g[r] || []; let c = 0; for (const td of tr.cells) { while (g[r][c]) c++; const cs = td.colSpan || 1, rs = Math.min(td.rowSpan || 1, table.rows.length - r); for (let i = 0; i < rs; i++) for (let k = 0; k < cs; k++) (g[r + i] = g[r + i] || [])[c + k] = td; cells.push({ td, c, cs }); c += cs; } }); return { cells, n: Math.max(0, ...g.map(x => x.length)) }; }
 // mode: 'equal' (all columns the same), 'text' (as wide as the text), 'page' (the whole width, same proportions)
 function widths(ed, mode) {
  const at = ed.cellAt(), table = at && at.closest('table'); if (!table) return; const z = ed.zoomFactor(), g = grid(table), room = (() => { const p = table.parentElement, s = getComputedStyle(p); return p.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); })(), now = table.getBoundingClientRect().width / z; if (!g.n) return; let w;
  if (mode === 'equal') w = Array(g.n).fill(Math.min(room, now) / g.n);
  else {
   const all = [table].concat(g.cells.map(x => x.td)), old = all.map(n => n.getAttribute('style')); if (mode === 'text') { table.style.cssText += ';width:auto;max-width:none;table-layout:auto'; g.cells.forEach(x => { x.td.style.width = 'auto'; x.td.style.whiteSpace = 'nowrap'; }); }
   w = Array(g.n).fill(0); const px = x => x.td.getBoundingClientRect().width / z; g.cells.filter(x => x.cs === 1).forEach(x => { w[x.c] = Math.max(w[x.c], px(x)); }); g.cells.filter(x => x.cs > 1).forEach(x => { const part = w.slice(x.c, x.c + x.cs), miss = px(x) - part.reduce((a, b) => a + b, 0), zero = part.filter(v => !v).length; if (miss > 1) for (let k = 0; k < x.cs; k++) if (!zero || !w[x.c + k]) w[x.c + k] += miss / (zero || x.cs); });
   if (mode === 'text') { all.forEach((n, i) => { n.setAttribute('style', old[i] || ''); if (old[i] == null) n.removeAttribute('style'); }); w = w.map(v => Math.max(30, Math.ceil(v) + 1)); let over = w.reduce((a, b) => a + b, 0) - room; if (over > 0) { let lo = 0, hi = Math.max(...w); for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (w.reduce((a, b) => a + Math.min(b, m), 0) > room) hi = m; else lo = m; } w = w.map(v => Math.min(v, lo)); } }
   else { const s = w.reduce((a, b) => a + b, 0) || 1; w = w.map(v => v * room / s); }
  }
  const pt = v => Math.round(v * .75 * 10) / 10 + 'pt', sum = w.reduce((a, b) => a + b, 0); ed.snapshot(); table.style.width = sum >= room - 1.5 ? '100%' : pt(sum); g.cells.forEach(x => { x.td.style.width = pt(w.slice(x.c, x.c + x.cs).reduce((a, b) => a + b, 0)); }); ed.dirty(); ed.snapshot(); return w;
 }
 const items = (ed, off) => ({ label: WT('열 너비 맞춤'), icon: 'columns', disabled: off, sub: () => [{ label: WT('모든 열을 같은 너비로'), run: () => widths(ed, 'equal') }, { label: WT('글자 길이에 맞게'), run: () => widths(ed, 'text') }, { label: WT('본문 너비에 꽉 차게'), run: () => widths(ed, 'page') }] });
 root.WDocSplit = { open, cut, model, names, make, widths, items };
})(window);
