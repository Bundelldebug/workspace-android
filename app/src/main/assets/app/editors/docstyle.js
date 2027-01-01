// Writing check: sentence lengths, mixed endings, wordy phrases, repeated words and the words used most, with a jump to each place.
(function (root) {
 'use strict';
 const { h, iconButton, button } = root.WUI;
 const SKIP = 'pre, code, .ws-del, .ws-eq, sup.ws-fn, nav.ws-toc, h1, h2, h3, h4, h5, h6', LONG = 80;
 const WORDY = [[/되어(?:지|진|졌|져)/g, WT('‘되다’에 ‘지다’가 겹쳤습니다. ‘되’만 써 보세요.')], [/(?:보여|쓰여|짜여|불리워|모아|나뉘어|잊혀)(?:지|진|졌|져)[가-힣]*/g, WT('피동이 겹쳤습니다. ‘보인다’, ‘쓰인다’처럼 줄여 보세요.')], [/에 (?:의해|의하여|의한)/g, WT('행동한 쪽을 주어로 바꾸면 또렷합니다.')], [/에 있어서?(?=[ ,는])/g, WT('‘에서’나 ‘에’로 줄일 수 있습니다.')], [/(?:으로|로) (?:인하여|인해)/g, WT('‘때문에’나 ‘(으)로’로 줄일 수 있습니다.')], [/[을를] (?:가지고 있|갖고 있|필요로 하)[가-힣]*/g, WT('‘있다’, ‘필요하다’로 줄일 수 있습니다.')], [/(?:함|됨|음)에도 불구하고/g, WT('‘지만’, ‘는데도’로 줄일 수 있습니다.')], [/하는 (?:것이 가능하|것이 필요하)[가-힣]*/g, WT('‘할 수 있다’, ‘해야 한다’로 줄일 수 있습니다.')], [/(?:라고|다고) (?:할 수 있다|할 수 있습니다|볼 수 있다|볼 수 있습니다|생각된다|생각됩니다)/g, WT('단정해도 되면 바로 말해 보세요.')]];
 const JOSA = /(으로서|으로써|에서는|에게서|이라는|까지|부터|에서|에게|으로|처럼|보다|이나|이라|라는|은|는|이|가|을|를|의|에|와|과|도|로|만)$/, VERB = /(니다|니까|이다|한다|된다|했다|됐다|있다|없다|같다|어요|아요|해요|하고|하며|하면|하여|해서|하는|되는|있는|없는|같은|하지|되지|있고|없고|위한|위해|대한|대해|통해|통한|따라|때문|이런|그런|저런|모든|다른)$/, COMMON = new Set('그리고 그러나 하지만 그래서 따라서 또한 또는 우리 이것 그것 여기 거기 정도 경우 지금 다시 매우 아주 가장 많이 모두 함께 the and for that this with are was from'.split(' '));
 function stem(w) { if (/^[A-Za-z]/.test(w)) return w.length > 2 ? w.toLowerCase() : ''; if (!/^[가-힣]+$/.test(w) || VERB.test(w)) return ''; const s = w.replace(JOSA, ''); const q = s.length >= 2 ? s : w; return q.length >= 2 ? q : ''; }
 const words = t => t.match(/[가-힣]+|[A-Za-z][A-Za-z'-]*/g) || [];
 // a sentence ends at . ! ? … when a space or the end follows, so 3.5 and a.com stay whole
 function sentences(text) { const out = [], re = /[.!?。…]+["'”’)\]]*(?=\s|$)/g; let at = 0, m; const put = (a, b, end) => { while (a < b && /\s/.test(text[a])) a++; while (b > a && /\s/.test(text[b - 1])) b--; if (b > a) out.push({ a, b, end, text: text.slice(a, b) }); }; while ((m = re.exec(text))) { if (/^\s*(?:\d+|[가-힣A-Za-z])\.$/.test(text.slice(at, m.index + m[0].length))) continue; put(at, m.index + m[0].length, true); at = m.index + m[0].length; } put(at, text.length, false); return out; }
 function ending(t) { if (/^["'“‘]/.test(t)) return ''; const s = t.replace(/[.!?。…"'”’)\]\s]+$/, ''); return /(니다|니까|십시오)$/.test(s) ? WT('합니다체') : /요$/.test(s) ? WT('해요체') : /[가-힣]다$/.test(s) ? WT('한다체') : ''; }
 function check(node) {
  const found = [], tally = new Map(), ends = new Map(), all = []; let chars = 0;
  for (const run of root.WSearch.runs(node)) {
   if (run.parts[0].node.parentElement.closest(SKIP)) continue; const text = run.text, add = (kind, why, a, b) => found.push({ kind, why, text: text.slice(a, b), range: root.WSearch.rangeOf(run, a, b) }); chars += text.replace(/\s/g, '').length;
   for (const w of words(text)) { const s = stem(w); if (s && !COMMON.has(s)) tally.set(s, (tally.get(s) || 0) + 1); }
   for (const [re, why] of WORDY) { re.lastIndex = 0; let m; while ((m = re.exec(text))) add(WT('군더더기'), why, m.index, m.index + m[0].length); }
   for (const s of sentences(text)) {
    const len = s.text.replace(/\s/g, '').length, end = ending(s.text); if (!s.end && !end) continue; const one = { len, end, add: (k, w) => add(k, w, s.a, s.b) }; all.push(one); if (end) ends.set(end, (ends.get(end) || 0) + 1);
    if (len > LONG) one.add(WT('긴 문장'), WT('공백을 빼고 {0}자입니다. 두 문장으로 나누어 보세요.', len));
    const seen = new Map(); for (const w of words(s.text)) { const q = stem(w); if (q && !COMMON.has(q)) seen.set(q, (seen.get(q) || 0) + 1); } for (const [w, n] of seen) if (n >= 3) one.add(WT('되풀이'), WT('한 문장에 ‘{0}’이(가) {1}번 나옵니다.', w, n));
   }
  }
  const main = Array.from(ends).sort((a, b) => b[1] - a[1]), total = main.reduce((n, x) => n + x[1], 0);
  if (main.length > 1) for (const s of all) if (s.end && s.end !== main[0][0]) s.add(WT('말끝'), WT('대부분 {0}인데 이 문장은 {1}입니다.', main[0][0], s.end));
  const order = new Map(found.map((x, i) => [x, i])); found.sort((a, b) => a.range.compareBoundaryPoints(Range.START_TO_START, b.range) || order.get(a) - order.get(b));
  return { found, chars, sentences: all.length, average: all.length ? Math.round(all.reduce((n, s) => n + s.len, 0) / all.length) : 0, longest: all.reduce((n, s) => Math.max(n, s.len), 0), minutes: chars / 500, ends: main.map(([k, n]) => [k, Math.round(n / total * 100)]), top: Array.from(tally).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 14) };
 }
 const time = m => m < 1 ? WT('{0}초', Math.max(1, Math.round(m * 60))) : WT('{0}분{1}', Math.floor(m), Math.round(m % 1 * 60) ? WT(' {0}초', Math.round(m % 1 * 60)) : '');
 function open(ed) {
  const panel = ed.rightPanel; let only = '', q = null; root.WProofPanel.clear();
  const close = () => { panel.hidden = true; root.WProofPanel.clear(); if (ed.zoom === 'fit') ed.applyZoom(); ed.focus(); };
  const mark = (ranges, i) => { if (root.CSS && CSS.highlights) { CSS.highlights.delete('ws-proof'); if (ranges.length) CSS.highlights.set('ws-proof-on', new Highlight(...ranges)); else CSS.highlights.delete('ws-proof-on'); } const g = ranges[i || 0]; if (!g) return; const r = g.getBoundingClientRect(), c = ed.canvas.getBoundingClientRect(); if (r.top < c.top + 40 || r.bottom > c.bottom - 40) ed.canvas.scrollBy({ top: r.top - c.top - c.height / 3, behavior: 'smooth' }); };
  const render = () => {
   q = check(ed.ed); mark([]); panel.hidden = false; panel.innerHTML = ''; const box = h('div.dc-proof'), kinds = Array.from(new Set(q.found.map(x => x.kind))); if (!kinds.includes(only)) only = '';
   const facts = [[WT('문장'), WT('{0}개', q.sentences)], [WT('평균 길이'), WT('{0}자', q.average)], [WT('가장 긴 문장'), WT('{0}자', q.longest)], [WT('읽는 시간'), WT('약 {0}', time(q.minutes))]]; if (q.ends.length) facts.push([WT('말끝'), q.ends.map(x => x[0] + ' ' + x[1] + '%').join(', ')]);
   if (!q.sentences && !q.chars) { box.append(h('p.t-body-m.muted', { text: WT('살펴볼 글이 없습니다.') })); }
   else {
    box.append(h('dl.ds-facts', null, facts.map(([k, v]) => [h('dt', { text: k }), h('dd.tabular', { text: v })])));
    if (q.top.length) { const at = {}; box.append(h('h4.ds-head', { text: WT('자주 쓴 말') }), h('div.ds-words', null, q.top.map(([w, n]) => button(w + ' ' + n, { kind: 'tonal xs', onclick: () => { const l = root.WSearch.find(ed.ed, w); at[w] = l.length ? ((at[w] == null ? -1 : at[w]) + 1) % l.length : 0; mark(l, at[w]); } })))); }
    box.append(h('h4.ds-head', { text: q.found.length ? WT('다시 볼 곳 {0}', q.found.length) : WT('다시 볼 곳') })); if (!q.found.length) box.append(h('p.t-body-m.muted', { text: WT('걸리는 곳이 없습니다.') }));
    if (kinds.length > 1) box.append(h('div.ds-words', null, [''].concat(kinds).map(k => { const b = button(k ? k + ' ' + q.found.filter(x => x.kind === k).length : WT('모두'), { kind: (k === only ? 'filled' : 'tonal') + ' xs', onclick: () => { only = k; render(); } }); b.setAttribute('aria-pressed', String(k === only)); return b; })));
    q.found.filter(x => !only || x.kind === only).slice(0, 200).forEach(x => { const go = () => { panel.querySelectorAll('.pf-card').forEach(c => c.classList.toggle('on', c === card)); mark([x.range]); }, card = h('div.pf-card', { tabindex: '0', role: 'button', onclick: go, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); go(); } } }, h('div.pf-ctx', { text: x.text.length > 90 ? x.text.slice(0, 88) + '…' : x.text }), h('div.pf-why', { text: x.kind + ' · ' + x.why })); box.append(card); });
   }
   box.append(h('p.t-body-s.muted', { text: WT('정해진 규칙으로 셉니다. 고칠지는 글의 성격에 맞춰 정하세요. 제목과 코드는 뺐습니다.') }));
   panel.append(h('header', null, h('h3', { text: WT('글 분석') }), iconButton('rotate', WT('다시 분석'), render), iconButton('close', WT('닫기'), close)), h('div.scroll', null, box));
  };
  render(); root.WMotion.animate(panel, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
 }
 root.WDocStyle = { open, check, sentences, stem, COMMON };
})(window);
