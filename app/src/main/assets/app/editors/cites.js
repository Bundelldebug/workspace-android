// Sources: a list at the end of the document and marks in the text that follow it.
// A source is a paragraph with a bookmark ref_…, a mark is a link to that bookmark, so both survive saving.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, esc = s => root.WXml.escHtml(s), BM = 'a.ws-bm[data-bm^="ref_"]';
 const YEAR = new RegExp('^(.+?)\\s*\\((\\d{4}[a-z]?|' + root.WLang.pattern('연도 없음') + ')\\)'), NUM = /^\[(\d+)\]\s*/;
 function list(ed) { return Array.from(ed.ed.querySelectorAll(BM)).map(a => { const p = a.closest('p, li'), text = p ? p.textContent.trim() : ''; return { a, p, id: a.dataset.bm, text, no: +(NUM.exec(text) || [])[1] || 0 }; }).filter(x => x.p && !x.p.closest('nav') && x.text); }
 const marks = ed => Array.from(ed.ed.querySelectorAll('a[href^="#bm-ref_"]'));
 const short = t => { const m = YEAR.exec(t.replace(NUM, '')); if (!m) return t.replace(NUM, '').slice(0, 12); const w = m[1].split(/\s*[,·;&]\s*|\s+(?:및|and)\s+/).filter(Boolean); return (w.length > 2 ? WT('{0} 외', w[0]) : w.join('·')) + ', ' + m[2]; };
 // numbers follow the order in which the text first mentions each source; the list is put in the same order
 function renumber(ed) {
  const all = marks(ed); if (!all.length && !ed.ed.querySelector(BM)) return 0;
  const refs = list(ed), numbered = refs.some(r => r.no), by = new Map(refs.map(r => [r.id, r])); let changed = 0;
  const set = (a, t) => { if (a.textContent !== t) { a.textContent = t; changed++; } };
  if (numbered) {
   const order = []; for (const a of all) { const r = by.get(a.getAttribute('href').slice(4)); if (r && !order.includes(r)) order.push(r); } for (const r of refs) if (!order.includes(r)) order.push(r);
   if (order.some((r, i) => r !== refs[i]) && refs.every(r => r.p.parentElement === refs[0].p.parentElement)) { const spots = refs.map(r => { const m = document.createComment(''); r.p.before(m); return m; }); spots.forEach((m, i) => m.replaceWith(order[i].p)); changed++; }
   order.forEach((r, i) => { if (r.no === i + 1) return; const run = root.WSearch.runs(r.p)[0], m = run && NUM.exec(run.text); if (m) root.WSearch.replaceRange(root.WSearch.rangeOf(run, 1, 1 + m[1].length), String(i + 1)); else if (r.no === 0) r.a.after('[' + (i + 1) + '] '); r.no = i + 1; changed++; });
  }
  for (const a of all) { const r = by.get(a.getAttribute('href').slice(4)); set(a, !r ? '[?]' : numbered ? '[' + r.no + ']' : '(' + short(r.text) + ')'); }
  return changed;
 }
 function compose(f) {
  const end = s => s && !/[.?!]$/.test(s) ? s + '.' : s, who = (f.who || WT('지은이 없음')).trim(), year = f.year.trim() || root.WLang.word('연도 없음'), url = f.url.trim();
  return [who + ' (' + year + ').', end(f.title.trim()), end(f.where.trim()), url].filter(Boolean).join(' ');
 }
 function add(ed, text, numbered) {
  const id = 'ref_' + Math.random().toString(36).slice(2, 9), refs = list(ed), p = h('p', { html: '<a class="ws-bm" id="bm-' + id + '" data-bm="' + id + '"></a>' + (numbered ? '[' + (refs.length + 1) + '] ' : '') + esc(text) });
  if (!refs.length) { const last = ed.ed.lastElementChild; if (last && last.tagName === 'P' && !last.textContent.trim() && !last.querySelector('img, table') && ed.ed.children.length > 1) last.remove(); ed.ed.append(h('h1', { text: WT('참고문헌') }), p); }
  else if (numbered) refs[refs.length - 1].p.after(p);
  else { const next = refs.find(r => r.text.localeCompare(text, 'ko') > 0); if (next) next.p.before(p); else refs[refs.length - 1].p.after(p); } // by name
  return id;
 }
 async function open(ed) {
  const r = ed.range() || ed.savedRange, refs = list(ed), inList = r && r.startContainer && refs.some(x => x.p.contains(r.startContainer));
  const src = h('select', { 'data-k': 'src' }, h('option', { value: '', text: WT('새 출처 쓰기') }), refs.map(x => h('option', { value: x.id, text: x.text.slice(0, 70) }))), style = h('select', { 'data-k': 'style' }, h('option', { value: 'num', text: WT('번호 [1]') }), h('option', { value: 'year', text: WT('이름과 연도 (김하늘, 2026)') }));
  const inp = (k, ph) => h('input', { 'data-k': k, placeholder: ph }), who = inp('who', WT('예: 김하늘, 이바다')), year = inp('year', WT('예: 2026')), title = inp('title', WT('예: 지역 축제의 경제 효과')), where = inp('where', WT('예: 한국관광연구, 12(3), 45-60')), url = inp('url', WT('예: https://…')), F = (l, e) => h('div.field', null, h('label', { text: l }), e);
  const fresh = h('div.stack', null, F(WT('지은이'), who), h('div.ct-two', null, F(WT('제목'), title), F(WT('연도'), year)), F(WT('출처 (책·학술지·기관)'), where), F(WT('웹 주소'), url)), look = F(WT('표시 방식'), style); if (refs.length) { look.hidden = true; style.value = refs.some(x => x.no) ? 'num' : 'year'; src.value = refs[refs.length - 1].id; }
  const out = h('p.t-body-s.muted', { style: { margin: 0 } }), fields = () => ({ who: who.value, year: year.value, title: title.value, where: where.value, url: url.value });
  const sync = () => { fresh.hidden = !!src.value; out.textContent = src.value ? WT('고른 출처를 글에 표시합니다. 번호는 글에 나온 차례대로 자동으로 바뀝니다.') : title.value.trim() ? compose(fields()) : WT('출처는 문서 끝의 참고문헌에 들어갑니다.'); }; [src, who, year, title, where, url].forEach(x => x.addEventListener('input', sync)); sync();
  const ok = await dialog({ title: WT('인용 넣기'), size: 'narrow', body: h('div.stack', null, F(WT('출처'), src), fresh, look, out), actions: [{ label: WT('취소'), value: false }, { label: WT('넣기'), value: true, default: true }] });
  if (!ok) return;
  if (!src.value && !title.value.trim()) { snackbar(WT('제목을 적어 주세요.')); return; }
  if (r && !inList) { ed.restoreRange(r); const s = getSelection(); if (s.rangeCount) s.collapseToEnd(); }
  const id = src.value || add(ed, compose(fields()), style.value === 'num');
  if (!inList) {
   ed.insertHtml('<a href="#bm-' + id + '">[0]</a>');
   const a = marks(ed).find(x => x.textContent === '[0]'); if (a) { const q = document.createRange(); q.setStartAfter(a); q.collapse(true); ed.restoreRange(q); }
  }
  renumber(ed); ed.dirty(); ed.snapshot();
 }
 function restyle(ed) {
  const refs = list(ed); if (!refs.length) { snackbar(WT('문서에 참고문헌이 없습니다.')); return; }
  const num = refs.some(r => r.no);
  if (num) { refs.forEach(r => { const run = root.WSearch.runs(r.p)[0], m = run && NUM.exec(run.text); if (m) root.WSearch.replaceRange(root.WSearch.rangeOf(run, 0, m[0].length), ''); }); const same = refs.every(r => r.p.parentElement === refs[0].p.parentElement); if (same) { const at = document.createComment(''); refs[0].p.before(at); refs.map(r => r.p).sort((a, b) => a.textContent.trim().localeCompare(b.textContent.trim(), 'ko')).forEach(p => at.before(p)); at.remove(); } }
  else refs.forEach((r, i) => r.a.after('[' + (i + 1) + '] '));
  renumber(ed); ed.dirty(); ed.snapshot(); snackbar(num ? WT('이름과 연도로 표시합니다.') : WT('번호로 표시합니다.'));
 }
 const menu = ed => [{ label: WT('인용 넣기…'), icon: 'bookmark', run: () => open(ed) }, { label: WT('번호 ↔ 이름과 연도 바꾸기'), icon: 'compare', disabled: !list(ed).length, run: () => restyle(ed) }];
 root.WCites = { open, menu, renumber, restyle, list, marks, compose, short };
})(window);
