// Several versions of one test paper: finds the numbered questions of a document, mixes their order and their choices, and adds a table of answers.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, CIRC = '①②③④⑤⑥⑦⑧⑨⑩', TYPES = 'ABCDEFGH', squash = s => String(s).replace(/[\s\u00a0]+/g, ' ').trim();
 // how a question may be numbered; the first kind found in the document is the one it uses
 const NUM = [/^\s*(\d{1,3})\s*\.(?!\d)\s*/, /^\s*(?:문제|문항|문|Q)\s*\.?\s*(\d{1,3})\s*(?:번|[.):])?\s*/i, /^\s*(\d{1,3})\s*번\s*[.)]?\s*/, /^\s*\[\s*(\d{1,3})\s*\]\s*/, /^\s*\(\s*(\d{1,3})\s*\)\s*/, /^\s*(\d{1,3})\s*\)\s*/];
 // choices: every mark in the order it must appear
 const MARKS = [[/[①-⑩]/g, m => CIRC.indexOf(m[0])], [/(?:^|(?<=[\s\u00a0]))\(\s*([1-9])\s*\)/g, m => m[1] - 1], [/(?:^|(?<=[\s\u00a0]))([1-9])\s*\)/g, m => m[1] - 1], [/(?:^|(?<=[\s\u00a0]))([가나다라마바사])\s*[.)]/g, m => '가나다라마바사'.indexOf(m[1])], [/(?:^|(?<=[\s\u00a0]))([A-Ha-h])\s*[.)]/g, m => m[1].toUpperCase().charCodeAt(0) - 65]];
 const ANSWER = /^\s*[\[<(【]?\s*(?:정\s*답|답)(?!\s*(?:표|지|안|란|률|자|및|하))\s*[\])>】]?\s*[:：]?\s*(.+)$/, NOTE = /^\s*[\[<(【]?\s*(?:해\s*설|풀\s*이)\s*[\])>】]?\s*[:：]/, SPAN = /^\s*[\[<(〈【※]*\s*(\d{1,3})\s*(?:번)?\s*[~∼～\-–]\s*(\d{1,3})/, KEYHEAD = /^\s*[\[<(【]?\s*(?:정\s*답(?:\s*(?:표|지|및\s*해설))?|답안?\s*지|빠른\s*정답)\s*[\])>】]?/, FIXED = /^(?:모두|위의?\s|위와|정답\s*없음|답\s*없음|없음|없다|해당\s*(?:사항\s*)?없음|전부|둘 다|all of|none of)/i;
 const idxOf = t => { const s = squash(t), c = Array.from(s.matchAll(/[①-⑩]/g), m => CIRC.indexOf(m[0])); if (c.length) return c; const m = /^[(]?\s*(\d)\s*[)번]?(?:\s*[,，、·과와및]\s*[(]?(\d)\s*[)번]?)*\s*$/.exec(s); return m ? Array.from(s.matchAll(/\d/g), q => +q[0] - 1) : []; };
 // top level blocks of the document; items of a numbered list count as blocks with a number of their own
 function blocksOf(box) { const out = []; let list = 0; for (const n of Array.from(box.childNodes)) { if (n.nodeType === 3 && !n.nodeValue.trim() || n.nodeType === 8) continue; if (n.nodeName === 'OL' && n.children.length > 0 && !/^[a-z]|roman|alpha/i.test(n.getAttribute('type') || n.style.listStyleType || '')) { list++; const from = +n.getAttribute('start') || 1; Array.from(n.children).forEach((li, i) => out.push({ el: li, list: n, no: from + i })); } else out.push({ el: n, text: n.textContent }); } return out; }
 function questions(box) {
  const all = blocksOf(box), numOf = (re, b) => { if (b.list || b.el.nodeType !== 1 || /^(TABLE|UL|HR|NAV)$/.test(b.el.tagName)) return 0; const m = re.exec(b.text); return m && squash(b.text.slice(m[0].length)) && !SPAN.test(b.text) ? +m[1] : 0; };
  let best = null; for (const re of [...NUM, 'list']) { let want = 0, n = 0, at = -1, late = 0; const marks = []; all.forEach((b, i) => { const v = re === 'list' ? b.list ? b.no : 0 : numOf(re, b); if (!v) return; if (!marks.length || v === want + 1) { marks.push(i); want = v; if (at < 0) at = i; } else if (v === 1) late++; }); n = marks.length; if (n >= 2 && late < n && (!best || at < best.at || at === best.at && n > best.n)) best = { re, marks, n, at }; }
  if (!best) return null; const start = new Set(best.marks), qs = [], parts = [{ items: [] }]; let cur = null, keys = null; const front = [], tail = [];
  all.forEach((b, i) => {
   if (keys) { keys.push(b); return; }
   if (start.has(i)) { const no = best.re === 'list' ? b.no : +best.re.exec(b.text)[1]; cur = { no, blocks: [b], order: qs.length }; qs.push(cur); parts[parts.length - 1].items.push(cur); return; }
   const t = b.el.textContent || ''; if (!cur && !qs.length) { front.push(b); return; }
   if (qs.length === best.n && KEYHEAD.test(t) && (!ANSWER.test(t) || (t.match(/\d+\s*[.):번]?\s*[-–]?\s*[①-⑩]/g) || []).length > 1)) { keys = [b]; cur = null; return; }
   // a heading or a shared passage ("[3~5] 다음 글을 읽고") starts a new part: questions stay inside theirs
   if (/^(H[1-6]|HR|NAV)$/.test(b.el.nodeName) || SPAN.test(t)) { if (parts[parts.length - 1].items.length || parts[parts.length - 1].lead) parts.push({ items: [], lead: [] }); const p = parts[parts.length - 1]; (p.lead = p.lead || []).push(b); cur = null; return; }
   if (cur) cur.blocks.push(b); else parts[parts.length - 1].lead.push(b);
  });
  // what follows the last question's choices and its answer does not belong to the question
  const sorted = { front, parts, qs, re: best.re, keys, tail }; for (const q of qs) study(q, best.re); if (keys) readKeys(qs, keys); return sorted;
 }
 function study(q, re) {
  q.answer = null; q.text = ''; const keep = []; let note = false; for (const b of q.blocks) { const t = b.el.textContent || '', m = b.el.nodeType === 1 && b.el.tagName !== 'TABLE' && b !== q.blocks[0] && ANSWER.exec(t); if (m && !note) { q.answer = squash(/^\s*[(（]/.test(t) ? m[1].replace(/[)）]\s*$/, '') : m[1]); note = true; continue; } if (NOTE.test(t)) { note = true; continue; } if (note) continue; keep.push(b); } q.blocks = keep; while (keep.length > 1 && !squash(keep[keep.length - 1].el.textContent) && !(keep[keep.length - 1].el.querySelector && keep[keep.length - 1].el.querySelector('img, table, svg'))) keep.pop();
  const el = document.createElement('div'); keep.forEach(b => el.append(b.list ? Object.assign(document.createElement('p'), { innerHTML: b.el.innerHTML }) : b.el.cloneNode(true))); q.el = el; q.from = q.blocks[0].list ? '' : null;
  // (정답: 3) at the end of the question itself
  const runs = root.WSearch.runs(el); if (q.answer == null) for (const r of runs) { const m = /\s*[\[(【]\s*(?:정\s*답|답)\s*[:：]?\s*([^\])】]{1,40})[\])】]\s*$/.exec(r.text); if (m) { q.answer = squash(m[1]); root.WSearch.rangeOf(r, m.index, r.text.length).deleteContents(); break; } }
  q.text = squash(el.textContent); q.choices = choices(el, re); q.right = q.answer != null && q.choices ? idxOf(q.answer).filter(i => i < q.choices.length) : [];
 }
 // [{ run, a, b }] of the contents of the choices, or null when they cannot be told apart for sure
 function choices(el, re) {
  const runs = root.WSearch.runs(el); for (const [mark, no] of MARKS) {
   const hit = []; let first = true; for (const r of runs) { let skip = 0; if (first) { const m = re !== 'list' && re.exec(r.text); if (m) skip = m[0].length; first = false; } mark.lastIndex = 0; let m; while ((m = mark.exec(r.text))) if (m.index >= skip) hit.push({ run: r, i: no(m), a: m.index, z: m.index + m[0].length }); }
   // ① ② ③ … each once, in order, and the first one of a line begins it
   let s = hit.findIndex(x => x.i === 0 && !squash(x.run.text.slice(0, x.a))); if (s < 0) continue; const list = hit.slice(s); if (hit.length !== list.length || list.length < 2 || list.some((x, i) => x.i !== i) || list.some((x, i) => (!i || list[i - 1].run !== x.run) && squash(x.run.text.slice(0, x.a)))) continue;
   const out = list.map((x, i) => { const n = list[i + 1], end = n && n.run === x.run ? n.a : x.run.text.length, t = x.run.text.slice(x.z, end), a = x.z + t.length - t.trimStart().length; return { run: x.run, a, b: Math.max(a, x.z + t.trimEnd().length) }; }); if (out.some(x => x.b <= x.a)) continue; return out;
  } return null;
 }
 // an answer sheet at the end: "1. ③  2. ①" or a table with numbers above the answers
 function readKeys(qs, keys) {
  const by = new Map(qs.map(q => [q.no, q])), put = (n, v) => { const q = by.get(n); if (q && q.answer == null && squash(v)) { q.answer = squash(v); q.right = q.choices ? idxOf(q.answer).filter(i => i < q.choices.length) : []; } };
  for (const k of keys) { if (k.el.nodeType !== 1) continue; const t = k.el.tagName === 'TABLE' ? k.el : k.el.querySelector('table'); if (t) { const rows = Array.from(t.rows, r => Array.from(r.cells, c => squash(c.textContent))), isNo = c => /^\d{1,3}\s*번?$/.test(c); for (let r = 0; r < rows.length; r++) { if (r + 1 < rows.length && rows[r].filter(isNo).length > 1 && rows[r].filter(isNo).length >= rows[r].length - 1) { rows[r].forEach((c, i) => isNo(c) && put(parseInt(c, 10), rows[r + 1][i] || '')); r++; } else if (isNo(rows[r][0] || '')) put(parseInt(rows[r][0], 10), rows[r][1] || ''); } continue; }
   if (k.list) { put(k.no, k.el.textContent); continue; } for (const m of (k.el.textContent || '').matchAll(/(\d{1,3})\s*[.):번\-–]?\s*([①-⑩](?:\s*[,，]\s*[①-⑩])*)/g)) put(+m[1], m[2]); }
 }
 function mix(n) { const o = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; }
 const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
 // may the choices of this question change places?
 const loose = q => q.choices && !(q.answer && !q.right.length) && !q.choices.some(c => /[①-⑩]/.test(c.run.text.slice(c.a, c.b)));
 // one question of one version: number, new order of choices → { nodes, right }
 function build(q, no, S, order) {
  const el = q.el.cloneNode(true); let right = q.right, moved = null;
  if (order) { const list = choices(el, S.re); if (list && list.length === order.length) { const got = list.map(c => { const r = root.WSearch.rangeOf(c.run, c.a, c.b); return { r, f: r.cloneContents() }; }); for (let i = got.length - 1; i >= 0; i--) { got[i].r.deleteContents(); got[i].r.insertNode(got[order[i]].f.cloneNode(true)); } right = q.right.map(i => order.indexOf(i)).sort((a, b) => a - b); moved = order; } }
  const first = root.WSearch.runs(el)[0]; if (S.re === 'list') { const p = el.firstElementChild; p.insertBefore(document.createTextNode(no + '. '), p.firstChild); } else if (first) { const m = S.re.exec(first.text), at = m && m.index + m[0].search(/\d/), len = m && m[1].length; if (m && no !== q.no) root.WSearch.replaceRange(root.WSearch.rangeOf(first, at, at + len), String(no)); }
  return { nodes: Array.from(el.childNodes), right, moved };
 }
 function make(S, o) {
  const box = document.createElement('div'), put = b => box.append(b.list ? Object.assign(document.createElement('p'), { innerHTML: b.no + '. ' + b.el.innerHTML }) : b.el.cloneNode(true)), P = (html, st) => Object.assign(document.createElement('p'), { innerHTML: html, style: st || '' }), sheets = [];
  for (let t = 0; t < o.count; t++) {
   if (t) box.append(Object.assign(document.createElement('hr'), { className: 'page-break' })); box.append(P(WT('<b>{0}형</b>', TYPES[t]), 'text-align: right')); S.front.forEach(put); const rows = []; let no = S.qs[0].no; const plain = !t && o.keep;
   for (const part of S.parts) { (part.lead || []).forEach(put); for (const i of o.order && !plain ? mix(part.items.length) : part.items.keys()) {
    const q = part.items[i]; let ord = null; if (o.choice && !plain && loose(q)) { const fix = q.choices.map(c => FIXED.test(squash(c.run.text.slice(c.a, c.b)))), free = fix.map((f, k) => f ? -1 : k).filter(k => k >= 0), m = mix(free.length); ord = fix.map((f, k) => k); free.forEach((k, j) => { ord[k] = free[m[j]]; }); }
    const b = build(q, no, S, ord); box.append(...b.nodes); rows.push({ no, was: q.no, answer: q.answer == null ? '' : q.right.length ? b.right.map(k => CIRC[k]).join(', ') : q.answer, order: b.moved }); no++; } }
   sheets.push(rows);
  }
  if (o.key) { const e = root.WXml.escHtml, td = (x, st) => '<td style="border:1px solid ' + root.WPaper.INK.axis + ';padding:4px 8px;text-align:center;' + (st || '') + '">' + x + '</td>', hd = 'background-color:' + root.WPaper.INK.gray + ''; box.append(Object.assign(document.createElement('hr'), { className: 'page-break' }), P(WT('<b>정답표</b>'), 'text-align: center')); const w = document.createElement('div'); w.innerHTML = '<table style="border-collapse:collapse;width:100%"><tbody><tr>' + td(WT('<b>번호</b>'), hd) + sheets.map((_, i) => td(WT('<b>{0}형</b>', TYPES[i]), hd)).join('') + '</tr>' + sheets[0].map((_, r) => '<tr>' + td(sheets[0][r].no) + sheets.map(s => td(WT('{0} <span style="color:{1};font-size:8pt">(원래 {2}번)</span>', s[r].answer ? e(s[r].answer) : '-', root.WPaper.INK.sub, s[r].was))).join('') + '</tr>').join('') + '</tbody></table>'; box.append(w.firstChild, P('<br>')); }
  return { nodes: Array.from(box.childNodes), sheets };
 }
 async function open(ed) {
  const base = ed.getModel(), src = document.createElement('div'); src.innerHTML = base.html; const S = questions(src); if (!S) { snackbar(WT('번호가 붙은 문제를 두 개 이상 찾지 못했습니다. "1. 문제"처럼 적어 주세요.')); return; }
  const n = S.qs.length, ch = S.qs.filter(loose).length, an = S.qs.filter(q => q.answer != null).length, groups = S.parts.filter(p => p.items.length).length, count = h('select', { 'aria-label': WT('유형 수') }, [2, 3, 4, 5, 6, 8].map(k => h('option', { value: k, text: WT('{0}~{1}형 · {2}가지', TYPES[0], TYPES[k - 1], k) }))), ck = (t, on) => { const i = h('input', { type: 'checkbox', checked: on || null }); i.row = h('label', null, i, h('span', { text: t })); return i; };
  const order = ck(WT('문제 순서 섞기'), true), choice = ck(WT('보기 순서 섞기'), ch > 0), keep = ck(WT('A형은 원래 순서 그대로 두기'), true), key = ck(WT('마지막 쪽에 유형별 정답표 넣기'), true); choice.disabled = !ch;
  const facts = [WT('문제 {0}개', n), WT('보기를 섞을 수 있는 문제 {0}개', ch), WT('정답이 적힌 문제 {0}개', an)], more = []; if (groups > 1) more.push(WT('제목이나 함께 읽는 글이 있어 {0}묶음 안에서만 순서를 섞습니다.', groups)); more.push(an < n ? WT('문제 아래에 "정답: ③"처럼 적어 두면 정답표가 채워집니다.') : WT('정답과 해설 줄은 시험지에서 빠집니다.'));
  const ok = await dialog({ title: WT('시험지 유형 만들기'), size: 'narrow', body: h('div.stack', null, h('p.t-body-m', { text: facts.join(' · ') }), h('div.field', null, h('label', { text: WT('만들 유형') }), count), h('div.sh-checks', null, order.row, choice.row, keep.row, key.row), h('p.t-body-s.muted', { text: more.join(' ') })), actions: [{ label: WT('취소'), value: false }, { label: WT('새 문서로 만들기'), value: true, default: true }] });
  if (!ok) return; if (!order.checked && !choice.checked) { snackbar(WT('문제나 보기 가운데 하나는 섞어야 합니다.')); return; }
  const o = { count: +count.value, order: order.checked, choice: choice.checked, keep: keep.checked, key: key.checked }, r = make(S, o), m = root.WDocSplit.model(base, { nodes: r.nodes }); await root.WApp.newDocument({ kind: 'docs', name: WT('{0} {1}~{2}형', ed.ctx.doc.name || WT('시험지'), TYPES[0], TYPES[o.count - 1]), make: () => m }); snackbar(WT('시험지 {0}가지를 새 문서로 만들었습니다.', o.count)); return r;
 }
 root.WExam = { open, questions, make, loose };
})(window);
