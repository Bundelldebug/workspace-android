// After a rehearsal: how long each slide took, against a target, and the option to use those times for automatic advance.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI;
 const say = s => { s = Math.round(s); return s < 60 ? WT('{0}초', s) : WT('{0}분{1}', Math.floor(s / 60), s % 60 ? WT(' {0}초', s % 60) : ''); };
 const title = s => { const d = h('div'); for (const i of (s.items || [])) if (i.type !== 'image' && i.html) { d.innerHTML = String(i.html).replace(/<\/(p|li|h\d)>|<br\s*\/?>/gi, ' $&'); const t = d.textContent.replace(/\s+/g, ' ').trim(); if (t) return t; } return WT('제목 없음'); };
 // times: slide index → seconds
 async function result(ed, times) {
  const rows = Object.keys(times).map(Number).filter(i => ed.slides[i]).sort((a, b) => a - b).map(i => ({ i, s: times[i] })), sum = rows.reduce((t, r) => t + r.s, 0); if (!rows.length || sum < 1) return;
  const last = ed.rehearsed, max = Math.max(...rows.map(r => r.s)), goal = h('input', { type: 'number', min: '1', max: '600', step: '1', placeholder: WT('예: 10'), 'aria-label': WT('목표 시간 (분)') }); if (ed.rehearseGoal) goal.value = ed.rehearseGoal;
  const note = h('p.t-body-m', { style: { margin: 0 } }), list = h('div.rh-list', null, rows.map(r => h('div.rh-row', null, h('span.n', { text: String(r.i + 1) }), h('span.t', { text: title(ed.slides[r.i]) }), h('span.bar', null, h('i', { style: { width: Math.max(2, r.s / max * 100) + '%' } })), h('b', { text: say(r.s) }))));
  const sync = () => { const g = Math.min(600, Math.max(0, +goal.value || 0)); ed.rehearseGoal = g || null; const d = sum - g * 60; note.textContent = !g ? (last ? WT('지난 연습은 {0}였습니다.', say(last)) : WT('목표 시간을 적으면 얼마나 차이 나는지 알려 드립니다.')) : Math.abs(d) < 1 ? WT('목표 시간에 딱 맞습니다.') : WT('목표보다 {0}{1}', say(Math.abs(d)), d > 0 ? WT(' 깁니다.') : WT(' 짧습니다.')); };
  goal.addEventListener('input', sync); sync(); ed.rehearsed = sum;
  const v = await dialog({ title: WT('연습 결과: {0}', say(sum)), body: h('div.stack', null, h('div.field', null, h('label', { text: WT('목표 시간 (분)') }), goal), note, list), actions: [{ label: WT('자동 넘기기에 쓰기'), value: 'use' }, { label: WT('닫기'), value: null, default: true }] });
  if (v !== 'use') return;
  rows.forEach(r => { if (ed.slides[r.i]) ed.slides[r.i].advance = Math.min(3600, Math.max(1, Math.round(r.s))); });
  ed.changed(true); snackbar(WT('슬라이드 {0}장이 연습한 시간에 맞춰 저절로 넘어갑니다.', rows.length));
 }
 root.WRehearse = { result, say };
})(window);
