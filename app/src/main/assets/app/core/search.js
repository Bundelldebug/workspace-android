// Text search shared by the app: Hangul initial-consonant matching and finding/replacing text inside rich HTML.
(function (root) {
 'use strict';
 const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
 const initial = ch => { const n = ch.charCodeAt(0) - 0xAC00; return n >= 0 && n < 11172 ? CHO[Math.floor(n / 588)] : ch; };
 const initials = s => Array.from(String(s || '')).map(initial).join('');

 // 0 = no match; higher is better (start of the text, then start of a word, then anywhere; initials rank below real text)
 function score(text, query) {
  const t = String(text || '').toLowerCase(), q = String(query || '').trim().toLowerCase();
  if (!q) return 1;
  const rank = (hay, needle, base) => { const i = hay.indexOf(needle); return i < 0 ? 0 : i === 0 ? base + 3 : /[\s·›(]/.test(hay[i - 1]) ? base + 2 : base + 1; };
  const direct = rank(t, q, 10);
  if (direct) return direct;
  const words = q.split(/\s+/);
  if (words.length > 1 && words.every(w => t.includes(w))) return 8;
  if (/^[ㄱ-ㅎ\s]+$/.test(q)) return rank(initials(t).replace(/\s/g, ''), q.replace(/\s/g, ''), 4);
  return 0;
 }

 const BLOCK = 'p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, pre, div, figcaption, dt, dd';
 // text nodes grouped into runs that read as one line, so formatting inside a word does not hide it
 function runs(node) {
  const out = [];
  let cur = null, block = null;
  const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n;
  while ((n = w.nextNode())) {
   if (n.nodeType === 1) { if (n.tagName === 'BR') cur = null; continue; }
   const b = n.parentElement.closest(BLOCK) || node;
   if (!cur || b !== block) { cur = { text: '', parts: [] }; out.push(cur); block = b; }
   cur.parts.push({ node: n, start: cur.text.length });
   cur.text += n.nodeValue;
  }
  return out;
 }
 const at = (run, pos, end) => { for (let i = run.parts.length - 1; i >= 0; i--) { const p = run.parts[i]; if (end ? pos > p.start : pos >= p.start) { if (pos - p.start <= p.node.length) return [p.node, pos - p.start]; } } return [run.parts[0].node, 0]; };
 const isWord = ch => !!ch && /[\wㄱ-힝]/.test(ch);
 // needle: text or a global RegExp. Returns DOM ranges in document order.
 function find(node, needle, opts) {
  opts = opts || {};
  if (!needle) return [];
  const re = needle instanceof RegExp ? needle : new RegExp(String(needle).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), opts.matchCase ? 'g' : 'gi');
  const out = [];
  for (const run of runs(node)) {
   re.lastIndex = 0;
   let m;
   while ((m = re.exec(run.text))) {
    if (!m[0]) { re.lastIndex++; continue; }
    const a = m.index, b = a + m[0].length;
    if (opts.wholeWord && (isWord(run.text[a - 1]) || isWord(run.text[b]))) continue;
    const r = rangeOf(run, a, b);
    r.match = m;
    out.push(r);
   }
  }
  return out;
 }
 // the new text takes the formatting of the first replaced letter
 function replaceRange(r, text) {
  const a = r.startContainer, ao = r.startOffset, b = r.endContainer, bo = r.endOffset;
  if (a === b) { a.replaceData(ao, bo - ao, text); return; }
  const w = document.createTreeWalker(r.commonAncestorContainer, NodeFilter.SHOW_TEXT);
  const inside = []; let n, on = false;
  while ((n = w.nextNode())) { if (n === b) break; if (on) inside.push(n); if (n === a) on = true; }
  inside.forEach(x => { x.nodeValue = ''; });
  b.replaceData(0, bo, '');
  a.replaceData(ao, a.length - ao, text);
 }
 // last to first, so earlier ranges stay valid
 function replaceAll(node, needle, to, opts) {
  const hits = find(node, needle, opts);
  for (let i = hits.length - 1; i >= 0; i--) replaceRange(hits[i], typeof to === 'function' ? to(hits[i].match) : to);
  return hits.length;
 }
 function inHtml(html, fn) { const t = document.createElement('div'); t.innerHTML = html || ''; const n = fn(t); return { html: t.innerHTML, n }; }

 const rangeOf = (run, a, b) => { const r = document.createRange(), s = at(run, a, false), e = at(run, b, true); r.setStart(s[0], s[1]); r.setEnd(e[0], e[1]); return r; };
 root.WSearch = { score, initials, runs, rangeOf, find, replaceRange, replaceAll, inHtml };
})(typeof window !== 'undefined' ? window : globalThis);
