// Spelling and spacing panel for documents: lists what the rules found, marks it in the text and applies the fixes.
(function (root) {
 'use strict';
 const { h, iconButton, button, snackbar } = root.WUI;
 const SKIP = 'pre, code, .ws-del, .ws-eq, sup.ws-fn, nav.ws-toc';
 const dict = () => new Set(root.WStore.settings.proofWords || []);
 const clear = () => { if (root.CSS && CSS.highlights) { CSS.highlights.delete('ws-proof'); CSS.highlights.delete('ws-proof-on'); } };

 function scan(node, ignored) {
  const words = dict(), skip = w => words.has(w) || !!(ignored && ignored.has(w));
  const out = [];
  for (const run of root.WSearch.runs(node)) {
   if (run.parts[0].node.parentElement.closest(SKIP)) continue;
   for (const x of root.WProof.check(run.text, skip)) out.push(Object.assign(x, { range: root.WSearch.rangeOf(run, x.start, x.end), before: run.text.slice(Math.max(0, x.start - 14), x.start), after: run.text.slice(x.end, x.end + 14) }));
  }
  return out;
 }
 function open(ed) {
  const panel = ed.rightPanel, ignored = ed.proofIgnored = ed.proofIgnored || new Set();
  let list = [], cur = -1;
  const close = () => { panel.hidden = true; clear(); if (ed.zoom === 'fit') ed.applyZoom(); ed.focus(); };
  const mark = () => {
   if (!root.CSS || !CSS.highlights) return;
   CSS.highlights.set('ws-proof', new Highlight(...list.map(x => x.range)));
   if (list[cur]) CSS.highlights.set('ws-proof-on', new Highlight(list[cur].range)); else CSS.highlights.delete('ws-proof-on');
  };
  const reveal = i => {
   cur = i; mark();
   panel.querySelectorAll('.pf-card').forEach((c, k) => c.classList.toggle('on', k === i));
   const r = list[i].range.getBoundingClientRect(), c = ed.canvas.getBoundingClientRect();
   if (r.top < c.top + 40 || r.bottom > c.bottom - 40) ed.canvas.scrollBy({ top: r.top - c.top - c.height / 3, behavior: 'smooth' });
  };
  const apply = (items, more) => {
   for (let i = items.length - 1; i >= 0; i--) root.WSearch.replaceRange(items[i].range, items[i].to);
   ed.ed.normalize(); if (!more) { ed.dirty(); ed.snapshot(); }
  };
  // a fix can uncover another one (되서 → 돼서 → 안 돼서), so repeat a few times
  const all = () => { let n = 0; ed.snapshot(); for (let k = 0; k < 3; k++) { const now = scan(ed.ed, ignored); if (!now.length) break; n += now.length; apply(now, true); } ed.dirty(); ed.snapshot(); render(); snackbar(WT('{0}곳을 고쳤습니다.', n), { action: WT('실행 취소'), onAction: () => { ed.undo(); render(); } }); };
  const render = () => {
   list = scan(ed.ed, ignored); cur = -1;
   panel.hidden = false; panel.innerHTML = '';
   const box = h('div.dc-proof');
   if (!list.length) box.append(h('p.t-body-m.muted', { text: WT('규칙에 걸리는 곳이 없습니다.') }));
   else box.append(h('div.pf-top', null, h('span.t-label-l', { text: WT('{0}곳', list.length) }), button(WT('모두 고치기'), { kind: 'filled xs', onclick: all })));
   list.slice(0, 300).forEach((x, i) => {
    const show = s => s.replace(/[ \u00a0]/g, '␣').replace(/^␣$/, '␣');
    const blank = !x.from.trim() || x.kind === WT('문장 부호');
    const card = h('div.pf-card', { tabindex: '0' },
     h('div.pf-ctx', null, h('span', { text: x.before }), h('b', { text: x.from }), h('span', { text: x.after })),
     h('div.pf-fix', null, h('del', { text: blank ? show(x.from) : x.from }), h('span', { text: '→' }), h('strong', { text: blank ? show(x.to) : x.to })),
     h('div.pf-why', { text: x.kind + ' · ' + x.why }),
     h('div.pf-acts', null,
      button(WT('무시'), { kind: 'text xs', onclick: e => { e.stopPropagation(); ignored.add(x.from); render(); } }),
      /[가-힣]/.test(x.from) ? button(WT('다시 묻지 않기'), { kind: 'text xs', onclick: e => { e.stopPropagation(); root.WStore.setSetting('proofWords', Array.from(dict().add(x.from))); render(); } }) : null,
      button(WT('고치기'), { kind: 'tonal xs', onclick: e => { e.stopPropagation(); apply([x]); render(); if (list.length) reveal(Math.min(i, list.length - 1)); } })));
    card.addEventListener('click', () => reveal(i));
    card.addEventListener('keydown', e => { if (e.target === card && e.key === 'Enter') { e.preventDefault(); reveal(i); } });
    box.append(card);
   });
   if (list.length > 300) box.append(h('p.t-body-s.muted', { text: WT('앞의 300곳만 보여 줍니다. 고치면 다음 항목이 나타납니다.') }));
   const saved = dict().size;
   box.append(h('p.t-body-s.muted', { text: WT('자주 틀리는 표기를 모아 둔 규칙으로 찾습니다. 문맥을 읽는 검사는 아니니 고치기 전에 확인하세요.') }));
   if (saved) box.append(button(WT('묻지 않는 말 {0}개 지우기', saved), { kind: 'text xs', onclick: () => { root.WStore.setSetting('proofWords', []); render(); } }));
   panel.append(h('header', null, h('h3', { text: WT('맞춤법 · 띄어쓰기') }), iconButton('rotate', WT('다시 검사'), render), iconButton('close', WT('닫기'), close)), h('div.scroll', null, box));
   mark();
  };
  render();
  root.WMotion.animate(panel, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
 }
 root.WProofPanel = { open, scan, clear };
})(window);
