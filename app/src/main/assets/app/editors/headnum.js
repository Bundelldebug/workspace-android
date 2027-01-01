// Heading numbers: 1.1, 제1장 제1절, 1. 가. 1) … kept in order while the document changes. A heading without a number is left alone.
(function (root) {
 'use strict';
 const GA = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허', RO = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ', 'Ⅺ', 'Ⅻ'];
 const ga = n => GA[(n - 1) % GA.length], num = n => n + '.', par = n => n + ')';
 const SCHEMES = [
  ['dec', '1. / 1.1 / 1.1.1', null],
  ['office', '1. / 가. / 1) / 가)', [num, n => ga(n) + '.', par, n => ga(n) + ')']],
  ['book', '제1장 / 제1절 / 1. / 가.', [n => '제' + n + '장', n => '제' + n + '절', num, n => ga(n) + '.']],
  ['roman', 'Ⅰ. / 1. / 가. / 1)', [n => (RO[n - 1] || n) + '.', num, n => ga(n) + '.', par]]];
 const PRE = new RegExp('^\\s*(제\\s?\\d{1,3}[장절]\\.?|\\d{1,2}(?:\\.\\d{1,2})+\\.?|\\d{1,2}[.)]|[' + GA + '][.)]|(?:[Ⅰ-Ⅻ]|[IVX]{1,5})\\.)\\s+');
 const label = (id, lvl, c) => id === 'dec' ? (lvl ? c.slice(0, lvl + 1).map(n => n || 1).join('.') : c[0] + '.') : SCHEMES.find(s => s[0] === id)[2][Math.min(3, lvl)](c[lvl]);
 const heads = ed => Array.from(ed.ed.querySelectorAll('h1, h2, h3, h4')).filter(x => !x.closest('nav, td, th') && x.textContent.trim());
 const TOC = new RegExp('^\\s*((' + root.WLang.pattern('그림', '표', '수식') + ')\\s)?(' + root.WLang.pattern('목차') + ')\\s*$');
 const isToc = x => TOC.test(x.textContent);
 function read(x) { const run = root.WSearch.runs(x)[0], m = run && PRE.exec(run.text); return { x, run, lvl: +x.tagName[1] - 1, pre: m ? m[0] : '', tag: m ? m[1] : '' }; }
 // the numbers these headings should carry
 function plan(list, id) {
  const top = Math.min(...list.map(i => i.lvl)), c = [0, 0, 0, 0];
  return list.map(i => { const l = i.lvl - top; c[l]++; for (let k = l + 1; k < 4; k++) c[k] = 0; return label(id, l, c); });
 }
 function detect(list) {
  if (list.length < 2) return null;
  const s = SCHEMES.find(([id]) => plan(list, id).every((t, i) => t === list[i].tag)); return s ? s[0] : null;
 }
 function put(i, text) {
  if (i.pre === text) return 0;
  if (i.pre) root.WSearch.replaceRange(root.WSearch.rangeOf(i.run, 0, i.pre.length), text); else i.run.parts[0].node.insertData(0, text);
  return 1;
 }
 // runs before every undo step, so deleting or moving a heading renumbers the rest
 function renumber(ed) {
  const list = heads(ed).map(read).filter(i => i.pre);
  if (!list.length) { ed.headNum = null; return 0; }
  if (!ed.headNum) { ed.headNum = detect(list); return 0; }
  return plan(list, ed.headNum).reduce((n, t, k) => n + put(list[k], t + ' '), 0);
 }
 function apply(ed, id) {
  const list = heads(ed).filter(x => !isToc(x)).map(read).filter(i => i.run);
  if (!list.length) { root.WUI.snackbar(WT('제목 1~4 스타일을 쓴 단락이 없습니다.')); return; }
  if (id) { const p = plan(list, id); list.forEach((i, k) => put(i, p[k] + ' ')); } else list.forEach(i => i.pre && put(i, ''));
  ed.headNum = id; ed.dirty(); ed.snapshot(); ed.renderOutline();
 }
 // a paragraph that just became a heading joins the numbering
 function join(ed, x) {
  if (!x || !ed.headNum || !/^H[1-4]$/.test(x.tagName) || !x.textContent.trim() || isToc(x)) return;
  const i = read(x); if (i.run && !i.pre) { put(i, '0. '); renumber(ed); }
 }
 function toggleOne(ed) {
  const x = ed.closest('h1, h2, h3, h4'); if (!x || !x.textContent.trim()) { root.WUI.snackbar(WT('번호를 바꿀 제목 안에 커서를 놓아 주세요.')); return; }
  const i = read(x); if (i.pre) put(i, ''); else { ed.headNum = ed.headNum || 'dec'; put(i, '0. '); }
  ed.dirty(); ed.snapshot(); ed.renderOutline();
 }
 const menu = ed => SCHEMES.map(([id, l]) => ({ label: l, check: ed.headNum === id, run: () => apply(ed, id) })).concat(['-',
  { label: WT('이 제목만 번호 넣기 / 빼기'), run: () => toggleOne(ed) },
  { label: WT('번호 모두 지우기'), icon: 'format_clear', run: () => apply(ed, null) }]);
 root.WHeadNum = { menu, apply, renumber, join, toggleOne, detect };
})(window);
