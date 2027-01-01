// Fill in the blanks: finds the places a form or template leaves open (○○○, ____, [이름], empty cells beside a heading …) and asks for them in one list.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, SKIP = 'nav, pre, code, .ws-del, .ws-eq, sup.ws-fn, .ws-cm', MAX = 80;
 const RULES = [ // [pattern, does the mark itself say what goes there]
  [/\{\{\s*([^{}]{1,30}?)\s*\}\}/g, 1], [/\[\s*([가-힣A-Za-z][^\[\]\d]{0,24}?)\s*\]/g, 1], [/[○◯]{2,}/g, 0], [/(?:^|(?<=[\s(]))(?:O{2,}|X{2,}|\d{2,4}-0{3,4}-0{4})(?![A-Za-z0-9])/g, 0], [/_{3,}/g, 0], [/\((?:[ \u00a0\u3000]{2,})\)/g, 2], [/[^.!?\n]{0,30}(?:입력하세요|입력해 주세요|적으세요|적어 주세요|적습니다|써 주세요)\.?/g, 1]
 ];
 const squash = s => String(s).replace(/[\s\u00a0]+/g, ' ').trim();
 function find(ed) {
  const out = [], by = new Map(), add = (label, key, spot) => { let f = key && by.get(key); if (!f) { f = { label, spots: [] }; if (key) by.set(key, f); out.push(f); } f.spots.push(spot); };
  for (const run of root.WSearch.runs(ed.ed)) {
   const el = run.parts[0].node.parentElement; if (el.closest(SKIP)) continue; const taken = [];
   for (const [re, own] of RULES) { re.lastIndex = 0; let m; while ((m = re.exec(run.text))) { let a = m.index, b = a + m[0].length; while (/\s/.test(run.text[a])) a++; if (taken.some(t => a < t[1] && b > t[0])) continue; taken.push([a, b]); const word = squash(m[1] || m[0]); let label = word, key = m[1] ? 'n:' + word : own === 1 ? '' : null;
     if (own !== 1) { const cut = /[.!?,\/|·{}]|[_○◯]{2,}|\d*-?0{3,4}-0{4}/, before = squash(squash(run.text.slice(0, a)).split(cut).pop()).slice(-14), after = squash(squash(run.text.slice(b)).split(cut)[0]).slice(0, 10), head = side(el); label = /[:：]$/.test(before) ? before.slice(0, -1).trim() : before || after ? (before + ' ○ ' + after).trim() : head || WT('빈칸'); key = ''; if (own === 2) { a++; b--; } }
     add(label, key, { at: out.length, range: root.WSearch.rangeOf(run, a, b), a, node: run.parts[0].node }); } }
  }
  // an empty cell right of a cell that looks like a heading
  for (const td of ed.ed.querySelectorAll('td')) { if (td.closest(SKIP) || squash(td.textContent) || td.querySelector('img, table, input')) continue; const t = side(td); if (t) add(t, '', { cell: td }); }
  const pos = f => { const s = f.spots[0], n = s.cell || s.range.startContainer; return { n, a: s.cell ? 0 : s.range.startOffset }; };
  return out.sort((x, y) => { const p = pos(x), q = pos(y); return p.n === q.n ? p.a - q.a : p.n.compareDocumentPosition(q.n) & 4 ? -1 : 1; });
 }
 const headish = td => { const t = squash(td.textContent); return t && t.length <= 20 && (td.style.backgroundColor && !/^(white|transparent|rgb\(255, 255, 255\))$/.test(td.style.backgroundColor) || td.tagName === 'TH' || td.querySelector('b, strong')) ? t.replace(/[:：]$/, '') : ''; };
 function side(el) { const td = el.closest('td'), p = td && td.previousElementSibling; return p ? headish(p) : ''; }
 // last place first, so that earlier ranges stay where they are
 function fill(ed, found, values) {
  let n = 0; const jobs = []; found.forEach((f, i) => { if (values[i]) f.spots.forEach(s => jobs.push([s, values[i]])); });
  const at = s => s.cell || s.range.startContainer; jobs.sort((x, y) => { const p = at(x[0]), q = at(y[0]); return p === q ? (y[0].range ? y[0].range.startOffset - x[0].range.startOffset : 0) : p.compareDocumentPosition(q) & 4 ? 1 : -1; });
  for (const [s, v] of jobs) { if (s.cell) { const p = s.cell.querySelector('p') || s.cell; let q = p; while (q.firstElementChild && q.firstElementChild.tagName !== 'BR') q = q.firstElementChild; q.textContent = v; } else root.WSearch.replaceRange(s.range, v); n++; }
  return n;
 }
 async function open(ed) {
  const all = find(ed), found = all.slice(0, MAX); if (!found.length) { snackbar(WT('채울 빈칸을 찾지 못했습니다. ○○○, ____, [이름]처럼 비워 둔 곳을 찾습니다.')); return; }
  const ins = found.map(f => h('input', { 'aria-label': f.label, autocomplete: 'off', placeholder: WT('비워 두면 그대로 둡니다') })), rows = found.map((f, i) => h('div.field', null, h('label', { text: f.label + (f.spots.length > 1 ? WT(' ({0}곳)', f.spots.length) : '') }), ins[i]));
  ins.forEach((x, i) => x.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && ins[i + 1]) { e.preventDefault(); e.stopPropagation(); ins[i + 1].focus(); } }));
  const ok = await dialog({ title: WT('빈칸 채우기'), body: h('div.stack', null, h('p.t-body-m', { text: WT('비워 둔 곳 {0}가지를 찾았습니다.{1} 적은 것만 문서에 들어갑니다.', all.length, all.length > MAX ? WT(' 앞의 {0}가지를 먼저 채웁니다.', MAX) : ''), style: { margin: 0 } }), h('div.fi-list', null, rows)), actions: [{ label: WT('취소'), value: false }, { label: WT('채우기'), value: true, default: true }] });
  if (!ok) return; const values = ins.map(x => x.value.trim()); if (!values.some(Boolean)) return; ed.snapshot(); const n = fill(ed, found, values); ed.ed.normalize(); ed.dirty(); ed.snapshot(); const left = all.length - values.filter(Boolean).length; snackbar(WT('{0}곳을 채웠습니다.{1}', n, left ? WT(' 남은 빈칸이 {0}가지 있습니다.', left) : ''), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WFillIn = { open, find, fill };
})(window);
