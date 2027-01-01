// Captions for pictures, tables and formulas: numbered in reading order, with mentions that follow the number and lists of figures.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, esc = s => root.WXml.escHtml(s);
 const KINDS = ['그림', '표', '수식'], { word, wordOf } = root.WLang, RE = new RegExp('^\\s*(' + root.WLang.pattern(...KINDS) + ')\\s?(\\d+)'); // a kind goes by its Korean word, whatever language the caption is in
 const sees = (el, kind) => !!el && (kind === '표' ? el.tagName === 'TABLE' : !!el.querySelector && !!el.querySelector(kind === '그림' ? 'img' : '.ws-eq'));
 function list(ed) {
  const out = [];
  for (const p of ed.ed.querySelectorAll('p')) {
   const m = RE.exec(p.textContent); if (!m || p.closest('nav')) continue;
   const bm = p.querySelector('a.ws-bm[data-bm^="cap_"]');
   if (!bm && !p.classList.contains('ws-cap') && !sees(p.previousElementSibling, wordOf(m[1])) && !sees(p.nextElementSibling, wordOf(m[1]))) continue;
   out.push({ p, kind: wordOf(m[1]), word: m[1], no: +m[2], bm: bm && bm.dataset.bm, text: p.textContent.trim() });
  }
  return out;
 }
 // puts 1, 2, 3 … back in reading order and updates every mention; cheap when there is nothing to do
 function renumber(ed) {
  if (!ed.ed.querySelector('p.ws-cap, a.ws-bm[data-bm^="cap_"]')) return 0;
  const count = {}; let changed = 0;
  for (const c of list(ed)) {
   const n = count[c.kind] = (count[c.kind] || 0) + 1;
   if (n !== c.no) {
    const run = root.WSearch.runs(c.p)[0], m = run && RE.exec(run.text);
    if (m) { root.WSearch.replaceRange(root.WSearch.rangeOf(run, m[0].length - m[2].length, m[0].length), String(n)); changed++; }
   }
   if (c.bm) for (const a of ed.ed.querySelectorAll('a[href="#bm-' + c.bm + '"]')) if (!a.closest('nav') && a.textContent !== c.word + ' ' + n) { a.textContent = c.word + ' ' + n; changed++; }
  }
  return changed;
 }
 const anchor = id => '<a class="ws-bm" id="bm-' + id + '" data-bm="' + id + '"></a>';
 const newId = () => 'cap_' + Math.random().toString(36).slice(2, 9);
 function named(c) { if (!c.bm) { c.bm = newId(); c.p.insertAdjacentHTML('afterbegin', anchor(c.bm)); } return c.bm; }
 function target(ed, r) {
  if (ed.activeImg && ed.ed.contains(ed.activeImg)) return ['그림', ed.activeImg.closest('p, li, div:not(.dc-edit), h1, h2, h3, h4') || ed.activeImg];
  let n = r && r.startContainer; if (n && n.nodeType === 3) n = n.parentElement;
  if (!n || !ed.ed.contains(n)) return null;
  const table = n.closest('table'); if (table && ed.ed.contains(table)) return ['표', table];
  let b = n; while (b.parentElement && b.parentElement !== ed.ed && b !== ed.ed) b = b.parentElement;
  if (b === ed.ed) return null;
  for (const x of [b, b.previousElementSibling, b.nextElementSibling]) for (const k of KINDS) if (sees(x, k)) return [k, x];
  return null;
 }
 async function insert(ed) {
  const t = target(ed, ed.range() || ed.savedRange);
  if (!t) { snackbar(WT('캡션을 달 그림이나 표를 먼저 골라 주세요.')); return; }
  const [kind, el] = t;
  const text = h('input', { placeholder: WT('예: 월별 매출 추이') });
  const pos = h('select', null, [['below', WT('아래')], ['above', WT('위')]].map(([v, l]) => h('option', { value: v, text: l, selected: (kind === '표') === (v === 'above') || null })));
  const ok = await dialog({ title: WT('{0} 캡션 넣기', word(kind)), size: 'narrow', body: h('div.stack', null, h('div.field', null, h('label', { text: WT('설명') }), text), h('div.field', null, h('label', { text: WT('위치') }), pos), h('p.t-body-s.muted', { text: WT('번호는 문서에 나오는 순서대로 저절로 매겨집니다.'), style: { margin: 0 } })), actions: [{ label: WT('취소'), value: false }, { label: WT('넣기'), value: true, default: true }] });
  if (!ok || !el.isConnected) return;
  const p = h('p.ws-cap', { style: { textAlign: 'center' }, html: anchor(newId()) + '<span style="font-size:10pt">' + word(kind) + ' 0. ' + esc(text.value.trim()) + '</span>' });
  if (pos.value === 'above') el.before(p); else el.after(p);
  if (!p.nextElementSibling) p.after(h('p', { html: '<br>' }));
  ed.hideImageTools(); renumber(ed);
  const r = document.createRange(); r.selectNodeContents(p); r.collapse(false); ed.restoreRange(r);
  ed.dirty(); ed.snapshot();
 }
 async function mention(ed) {
  const r = ed.range() || ed.savedRange, all = list(ed);
  if (!all.length) { snackbar(WT('문서에 캡션이 없습니다. 먼저 그림이나 표에 캡션을 넣어 주세요.')); return; }
  const sel = h('select', null, all.map((c, i) => h('option', { value: i, text: c.text.slice(0, 60) })));
  const ok = await dialog({ title: WT('그림·표 언급 넣기'), size: 'narrow', body: h('div.stack', null, h('div.field', null, h('label', { text: WT('가리킬 캡션') }), sel), h('p.t-body-s.muted', { text: WT('“그림 1”처럼 들어가고, 번호가 바뀌면 함께 바뀝니다.'), style: { margin: 0 } })), actions: [{ label: WT('취소'), value: false }, { label: WT('넣기'), value: true, default: true }] });
  if (!ok) return;
  const c = all[+sel.value]; named(c);
  ed.restoreRange(r); ed.insertHtml('<a href="#bm-' + c.bm + '">' + c.word + ' ' + c.no + '</a>&nbsp;');
  renumber(ed); ed.snapshot();
 }
 const inside = (ed, kind) => WT('<div class="toc-head"><span>{0} 목차</span><button type="button" class="toc-refresh">목차 업데이트</button></div>{1}', word(kind), list(ed).filter(c => c.kind === kind).map(c => '<a href="#bm-' + named(c) + '">' + esc(c.p.textContent.trim()) + '</a>').join(''));
 function figures(ed, kind) {
  renumber(ed);
  if (!list(ed).some(c => c.kind === kind)) { snackbar(WT('{0} 캡션이 없습니다.', word(kind))); return; }
  const old = ed.ed.querySelector('nav.ws-lof[data-lof="' + kind + '"]');
  if (old) return refresh(ed, old);
  ed.insertHtml('<nav class="ws-toc ws-lof" data-lof="' + kind + '" contenteditable="false">' + inside(ed, kind) + '</nav><p><br></p>'); ed.snapshot();
 }
 function refresh(ed, nav) { renumber(ed); nav.innerHTML = inside(ed, nav.dataset.lof || '그림'); ed.dirty(); ed.snapshot(); snackbar(WT('목차를 업데이트했습니다.')); }
 const menu = ed => [
  { label: WT('캡션 넣기…'), icon: 'text_box', run: () => insert(ed) },
  { label: WT('그림·표 언급 넣기…'), icon: 'link', run: () => mention(ed) }, '-',
  { label: WT('그림 목차'), icon: 'toc', run: () => figures(ed, '그림') },
  { label: WT('표 목차'), icon: 'toc', run: () => figures(ed, '표') }];
 root.WCaptions = { insert, mention, figures, refresh, renumber, list, menu };
})(window);
