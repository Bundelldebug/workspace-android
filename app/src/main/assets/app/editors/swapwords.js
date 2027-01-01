// Replace many words in one go from a list ("old → new" per line). All pairs are looked up together, so a swap of two words works.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI;
 function parse(text) { const out = new Map(); for (const l of String(text).split('\n')) { const m = /^(.*?)\s*(?:→|=>|->|\t)\s*(.*)$/.exec(l); if (m && m[1].trim()) out.set(m[1].trim(), m[2].trim()); } return out; }
 const finder = map => new RegExp(Array.from(map.keys()).sort((a, b) => b.length - a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
 function count(node, map) { const n = new Map(); if (map.size) for (const x of root.WSearch.find(node, finder(map))) n.set(x.match[0], (n.get(x.match[0]) || 0) + 1); return n; }
 async function open(ed) {
  const ta = h('textarea', { rows: '7', placeholder: WT('홈페이지 → 누리집\n담당자 → 맡은 이'), 'aria-label': WT('바꿀 말 목록') }), list = h('div.sw-list'); ta.value = root.WStore.settings.swapWords || '';
  const sync = () => { const map = parse(ta.value), n = count(ed.ed, map); list.replaceChildren(...(map.size ? Array.from(map).slice(0, 60).map(([a, b]) => h('div', null, h('span', { text: a + ' → ' + (b || WT('(지움)')) }), h('b.tabular', { text: WT('{0}곳', n.get(a) || 0) }))) : [h('span.muted', { text: WT('한 줄에 하나씩, 바꿀 말 → 새 말 꼴로 적어 주세요. 표에서 두 열을 복사해 붙여도 됩니다.') })])); }; ta.addEventListener('input', sync); sync();
  const ok = await dialog({ title: WT('여러 낱말 한꺼번에 바꾸기'), body: h('div.stack', null, h('div.field', null, h('label', { text: WT('바꿀 말 목록') }), ta), list), actions: [{ label: WT('취소'), value: false }, { label: WT('모두 바꾸기'), value: true, default: true }] }); if (!ok) return;
  root.WStore.setSetting('swapWords', ta.value); const map = parse(ta.value); if (!map.size) { snackbar(WT('바꿀 말을 적어 주세요.')); return; } ed.snapshot(); const n = root.WSearch.replaceAll(ed.ed, finder(map), m => map.get(m[0])); if (!n) { snackbar(WT('문서에 그 말이 없습니다.')); return; } ed.ed.normalize(); ed.dirty(); ed.snapshot(); snackbar(WT('{0}곳을 바꿨습니다.', n), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WSwapWords = { open, parse, count };
})(window);
