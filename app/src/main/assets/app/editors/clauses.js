// Contracts and rules: puts 제1조, 제2조 … (장·절·조·항) back in order and moves every "제5조제2항" in the text along with them.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, SKIP = 'pre, code, .ws-del, del, .ws-eq, sup.ws-fn, nav.ws-toc', S1 = '[ \\u00a0]';
 const HEAD = new RegExp('^\\s*제' + S1 + '?(\\d+)' + S1 + '?(장|절|조)(?:의' + S1 + '?(\\d+))?(?=' + S1 + '*[(（\\[【<〈]|' + S1 + '*$|\\.|' + S1 + '+(?!제' + S1 + '?\\d|및|또는|부터|내지|에|의|를|을|와|과|이|가|은|는)\\S)');
 const REF = new RegExp('(부칙' + S1 + '*)?제' + S1 + '?(\\d+)' + S1 + '?조(?:의' + S1 + '?(\\d+)(?!\\d))?(?:' + S1 + '?제' + S1 + '?(\\d+)' + S1 + '?항)?|제' + S1 + '?(\\d+)' + S1 + '?항|제' + S1 + '?(\\d+)' + S1 + '?(장|절)(?![가-힣]*[차점])', 'g');
 // another law: 「민법」 제3조, 상법 제5조, 같은 법 제2조 — but "이 법 제3조" is this document
 const OTHER = /(?:」|』|[가-힣]법|(?:^|\s)(?:같은|동)\s?법|법률|시행령|시행규칙|조례|훈령|예규|법령)(?:\s*\([^)]*\))?\s*$/, OWN = /(?:^|\s)(?:이|본)\s?(?:법|법률|규정|규칙|계약|계약서|조례|약관|회칙|정관)\s*$/, JOIN = /^(?:\s|,|·|ㆍ|및|또는|와|과|부터|까지|내지|~|제\d+[항호목]|각\s?호|본문|단서|전단|후단)*$/;
 const ROUND = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳', key = (n, sub) => n + (sub ? '의' + sub : ''), runs = node => root.WSearch.runs(node).filter(r => r.parts.length && !r.parts[0].node.parentElement.closest(SKIP));
 // keep: 제5조의2 stays a branch of its article instead of becoming a number of its own
 function plan(texts, keep) {
  const edits = [], heads = [], maps = [new Map(), new Map()], chap = new Map(), warn = []; let part = 0, ch = 0, sec = 0, art = 0, sub = 0, cur = null, para = 0; const put = (i, at, len, to) => edits.push({ i, at, len, to: String(to) }), at = (m, g) => { const p = m[0].indexOf(m[g], m[0].search(/\d/)); return m.index + p; };
  texts.forEach((t, i) => {
   if (/^\s*부\s{0,3}칙(?![가-힣])/.test(t) && t.trim().length < 40) { part = 1; maps[1] = new Map(); art = sub = 0; cur = null; return; }
   const m = HEAD.exec(t);
   if (m) {
    const n = +m[1], kind = m[2], p = at(m, 1); let to, was = key(n, m[3]);
    if (kind === '장') { to = ++ch; sec = 0; if (!chap.has('장' + n)) chap.set('장' + n, to); cur = null; } else if (kind === '절') { to = ++sec; const k = ch + '절' + n; if (!chap.has(k)) chap.set(k, to); cur = null; }
    else { if (m[3] && keep && art) { sub = (sub || 1) + 1; to = key(art, sub); } else { art++; sub = 0; to = key(art); } cur = { was, to, paras: new Map(), part }; para = 0; if (maps[part].has(was)) { cur.twin = true; warn.push({ i, text: WT('제{0}가 두 번 나옵니다. 본문의 제{1}는 먼저 나온 조항으로 봅니다.', show(was), show(was)) }); } else maps[part].set(was, cur); }
    const [a, b] = String(to).split('의'); put(i, p, m[1].length, a); if (m[3]) { const q = m.index + m[0].lastIndexOf(m[3]), gone = m[0].indexOf('의', m[0].indexOf(kind)); if (b) put(i, q, m[3].length, b); else put(i, m.index + gone, q + m[3].length - m.index - gone, ''); }
    heads.push({ i, kind, was, to: String(to), title: t.slice(m[0].length).trim().slice(0, 40), end: m.index + m[0].length, part, art: kind === '조' ? cur : null });
   }
   // ① ② … inside an article; the first one may follow the title on the same line
   if (cur) { const c = m ? new RegExp('^[^①-⑳]{0,60}?([①-⑳])').exec(t.slice(m[0].length)) : /^\s*([①-⑳])/.exec(t); if (c) { const old = ROUND.indexOf(c[1]) + 1, pos = (m ? m[0].length : 0) + c[0].length - 1; para++; if (!cur.paras.has(old)) cur.paras.set(old, para); if (para <= 20) put(i, pos, 1, ROUND[para - 1]); } }
  });
  // references
  let own = null, c2 = 0, hi = 0, refs = 0, outside = 0; const taken = new Set(edits.map(e => e.i + ':' + e.at));
  texts.forEach((t, i) => {
   while (hi < heads.length && heads[hi].i === i) { const q = heads[hi++]; if (q.kind === '조') own = q.art; else if (q.kind === '장') { c2 = +q.to; own = null; } }
   const start = heads.some(q => q.i === i) ? heads.find(q => q.i === i).end : 0; let last = null, m; REF.lastIndex = 0;
   while ((m = REF.exec(t))) {
    if (m.index < start) continue; const before = t.slice(0, m.index), gap = last && t.slice(last.end, m.index), ext = !m[1] && !OWN.test(before) && (OTHER.test(before) || !!(last && last.ext && JOIN.test(gap))), dig = (g, from) => m.index + m[0].indexOf(m[g], from || 0), prev = last; last = { end: m.index + m[0].length, ext, art: null };
    if (ext) { outside++; continue; } const lost = w => warn.push({ i, text: WT('‘{0}’ — 가리키는 조항이 없습니다.', w) }), edit = (p, len, to) => { if (taken.has(i + ':' + p)) return; refs++; put(i, p, len, to); };
    if (m[2]) {
     const was = key(+m[2], m[3]), p0 = m[1] ? 1 : own && own.part && !maps[0].has(was) ? 1 : 0, x = maps[p0].get(was); if (!x) { lost(m[0]); continue; } last.art = x; const [a, b] = x.to.split('의'), d = dig(2, m[1] ? m[1].length : 0); edit(d, m[2].length, a);
     if (m[3]) { const mark = m[0].indexOf('의', m[0].indexOf('조')), q = m.index + m[0].indexOf(m[3], mark); if (b) edit(q, m[3].length, b); else edit(m.index + mark, q + m[3].length - m.index - mark, ''); } else if (b) edit(m.index + m[0].indexOf('조') + 1, 0, '의' + b);
     if (m[4]) { const q = m[0].lastIndexOf(m[4]), to = x.paras.get(+m[4]); if (to) edit(m.index + q, m[4].length, to); else if (x.paras.size) lost(m[0]); }
    } else if (m[5]) { if (/(?:같은|동|전|위|해당)\s?조\s*$/.test(before) && !(prev && prev.art)) continue; const x = /(?:같은|동)\s?조\s*$/.test(before) || prev && prev.art && JOIN.test(gap) ? prev.art : own; if (!x || !x.paras.size) continue; if (prev && prev.art && JOIN.test(gap)) last.art = x; const to = x.paras.get(+m[5]); if (to) edit(dig(5), m[5].length, to); else lost(m[0]); }
    else { const to = chap.get(m[7] === '장' ? '장' + +m[6] : c2 + '절' + +m[6]); if (to) edit(dig(6), m[6].length, to); else if (chap.size) lost(m[0]); }
   }
  });
  const real = edits.filter(e => texts[e.i].substr(e.at, e.len) !== e.to), isHead = e => heads.some(q => q.i === e.i && e.at < q.end); return { edits: real, heads, warn, refs, outside, branches: heads.some(q => /의/.test(q.was)), headN: heads.filter(q => q.was !== q.to).length, refN: new Set(real.filter(e => !isHead(e) && !/[①-⑳]/.test(e.to)).map(e => e.i + ':' + e.at)).size, paraN: real.filter(e => /[①-⑳]/.test(e.to)).length };
 }
 const show = k => { const [a, b] = String(k).split('의'); return WT('{0}조', a) + (b ? '의' + b : ''); }, label = (q, k) => q.kind === '조' ? '제' + show(k) : '제' + k + q.kind;
 function apply(ed, list, edits) { for (const e of edits.slice().sort((a, b) => b.i - a.i || b.at - a.at)) { const run = list[e.i]; if (e.len) root.WSearch.replaceRange(root.WSearch.rangeOf(run, e.at, e.at + e.len), e.to); else { const r = root.WSearch.rangeOf(run, e.at - 1, e.at); r.endContainer.insertData(r.endOffset, e.to); } } return edits.length; }
 async function open(ed) {
  const list = runs(ed.ed), texts = list.map(r => r.text), test = plan(texts, true); if (!test.heads.some(q => q.kind === '조')) { snackbar(WT('‘제1조(목적)’처럼 시작하는 단락이 없습니다.')); return; }
  const keep = h('input', { type: 'checkbox', checked: true }), info = h('div.sr-info', { role: 'status' }), box = h('div.cl-list'), warn = h('div.cl-warn'); let p = test, close = null;
  const go = i => { if (close) close(); const n = list[i].parts[0].node.parentElement; n.scrollIntoView({ block: 'center' }); const r = document.createRange(); r.selectNodeContents(n); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
  const draw = () => { p = plan(texts, keep.checked); const arts = p.heads.filter(q => q.kind === '조').length, say = [p.headN && WT('번호 {0}개', p.headN), p.paraN && WT('항 번호 {0}개', p.paraN), p.refN && WT('본문에서 가리키는 곳 {0}곳', p.refN)].filter(Boolean); info.textContent = WT('조항 {0}개를 살폈습니다. {1}{2}', arts, say.length ? WT('{0} 고칩니다.', say.join(', ') + (p.refN ? WT('을') : WT('를'))) : WT('번호는 모두 차례대로입니다.'), p.outside ? WT(' 다른 법령의 조항 {0}곳은 그대로 둡니다.', p.outside) : '');
   box.replaceChildren(...p.heads.filter(q => q.was !== q.to).slice(0, 200).map(q => h('div.cl-row', null, h('span.was', { text: label(q, q.was) }), h('span', { text: '→' }), h('b', { text: label(q, q.to) }), h('span.t', { text: q.title })))); box.hidden = !box.children.length;
   warn.replaceChildren(...(p.warn.length ? [h('div.t-label-l', { text: WT('살펴볼 곳 {0}개', p.warn.length) }), ...p.warn.slice(0, 50).map(w => h('button', { type: 'button', title: WT('이 단락으로 가기'), onclick: () => go(w.i) }, h('span', { text: w.text }), h('small', { text: texts[w.i].trim().slice(0, 60) })))] : [])); warn.hidden = !p.warn.length; };
  keep.addEventListener('change', draw); draw(); const body = h('div.stack', null, info, test.branches ? h('div.sh-checks', null, h('label', null, keep, h('span', { text: WT('‘제5조의2’ 같은 가지 번호는 그대로 두기') }))) : null, box, warn), can = () => p.edits.length;
  const ok = await dialog({ title: WT('조항 번호 맞추기'), body, onOpen: (d, c) => { close = () => c(false); }, actions: can() || test.branches ? [{ label: WT('취소'), value: false }, { label: WT('맞추기'), value: true, default: true }] : [{ label: WT('닫기'), value: false, default: true }] }); if (!ok) return; if (!can()) { snackbar(WT('고칠 번호가 없습니다.')); return; }
  ed.snapshot(); apply(ed, list, p.edits); ed.dirty(); ed.snapshot(); ed.renderOutline(); snackbar(WT('조항 번호를 맞췄습니다.{0}', p.warn.length ? WT(' 살펴볼 곳이 {0}개 있습니다.', p.warn.length) : ''), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WClauses = { open, plan, apply, runs };
})(window);
