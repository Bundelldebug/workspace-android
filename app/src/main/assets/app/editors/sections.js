// Sections: named groups of slides. The first slide of a group carries the name (slide.section); the rest follow it.
(function (root) {
 'use strict';
 const { h, icon, menu, prompt, snackbar } = root.WUI, has = s => typeof s.section === 'string';
 const starts = slides => slides.map((s, i) => has(s) ? i : -1).filter(i => i >= 0), of = (slides, i) => { while (i >= 0 && !has(slides[i])) i--; return i; };
 const range = (slides, i) => { const a = of(slides, i); if (a < 0) return null; let b = a + 1; while (b < slides.length && !has(slides[b])) b++; return { a, b, name: slides[a].section }; };
 // slides before the first section always belong to one too
 const norm = slides => { if (slides.length && !has(slides[0]) && slides.some(has)) slides[0].section = WT('기본 구역'); };
 // before slide i goes away, its group's name passes to the next slide of the group
 function leave(slides, i) { const s = slides[i], n = slides[i + 1]; if (!has(s)) return; if (n && !has(n)) n.section = s.section; delete s.section; }
 // slide i becomes the first of the group that starts right after it
 function enter(slides, i) { const n = slides[i + 1]; if (n && has(n)) { slides[i].section = n.section; delete n.section; } }
 const closed = ed => ed.secClosed = ed.secClosed || new Set();
 function redraw(ed) { ed.renderStrip(); ed.renderSlide(); ed.changed(true); }
 async function add(ed, i) { const s = ed.slides[i], old = has(s), v = await prompt(old ? WT('구역 이름 바꾸기') : WT('새 구역'), old ? s.section : '', { label: WT('구역 이름'), placeholder: WT('예: 배경') }); if (v == null) return; s.section = v.trim() || WT('제목 없는 구역'); norm(ed.slides); redraw(ed); }
 function shift(ed, i, d) {
  const g = range(ed.slides, i), o = g && range(ed.slides, d < 0 ? g.a - 1 : g.b); if (!g || !o || o.a === g.a) return; const cur = ed.slides[ed.cur], part = ed.slides.splice(g.a, g.b - g.a); ed.slides.splice(d < 0 ? o.a : g.a + (o.b - o.a), 0, ...part); ed.cur = ed.slides.indexOf(cur); redraw(ed);
 }
 function clear(ed, i) { const g = range(ed.slides, i); if (!g) return; delete ed.slides[g.a].section; norm(ed.slides); redraw(ed); }
 function drop(ed, i) { const g = range(ed.slides, i); if (!g) return; if (g.b - g.a >= ed.slides.length) { snackbar(WT('슬라이드가 하나는 있어야 합니다.')); return; } ed.slides.splice(g.a, g.b - g.a); ed.cur = Math.min(g.a, ed.slides.length - 1); ed.selected.clear(); redraw(ed); snackbar(WT('‘{0}’ 구역의 슬라이드 {1}장을 지웠습니다.', g.name, g.b - g.a), { action: WT('실행 취소'), onAction: () => ed.undo() }); }
 function fold(ed, all) { const c = closed(ed); c.clear(); if (all) starts(ed.slides).forEach(i => c.add(ed.slides[i].id)); ed.renderStrip(); }
 function items(ed, i) {
  const g = range(ed.slides, i), n = starts(ed.slides).length; if (!g) return [{ label: WT('여기부터 새 구역…'), icon: 'add', run: () => add(ed, i) }];
  return [has(ed.slides[i]) ? null : { label: WT('여기부터 새 구역…'), icon: 'add', run: () => add(ed, i) }, { label: WT('구역 이름 바꾸기…'), icon: 'edit', run: () => add(ed, g.a) }, { label: WT('이 구역만 슬라이드쇼'), icon: 'play', run: () => ed.present(g.a, false, false, x => x >= g.a && x < g.b) }, '-',
   { label: WT('구역을 위로'), icon: 'move_up', disabled: g.a === 0, run: () => shift(ed, i, -1) }, { label: WT('구역을 아래로'), icon: 'move_down', disabled: g.b >= ed.slides.length, run: () => shift(ed, i, 1) }, { label: WT('모두 접기'), run: () => fold(ed, true) }, { label: WT('모두 펼치기'), run: () => fold(ed, false) }, '-',
   { label: WT('구역 표시만 지우기'), icon: 'clear', disabled: g.a === 0 && n > 1, run: () => clear(ed, i) }, { label: WT('구역과 슬라이드 지우기'), icon: 'delete', danger: true, disabled: g.b - g.a >= ed.slides.length, run: () => drop(ed, i) }, { label: WT('모든 구역 표시 지우기'), icon: 'clear', run: () => { ed.slides.forEach(s => delete s.section); redraw(ed); } }].filter(Boolean);
 }
 // the line above the first slide of a group in the slide list
 function head(ed, i) {
  const g = range(ed.slides, i), id = ed.slides[i].id, shut = closed(ed).has(id), b = h('button.sl-sec' + (shut ? '.shut' : ''), { type: 'button', 'aria-expanded': String(!shut), title: g.name }, h('span.chev', { html: icon('chevron_down', 16) }), h('b', { text: g.name }), h('i', { text: String(g.b - g.a) }));
  b.addEventListener('click', () => { const c = closed(ed); if (c.has(id)) c.delete(id); else c.add(id); const top = ed.strip.scrollTop; ed.renderStrip(); ed.strip.scrollTop = top; }); b.addEventListener('contextmenu', e => { e.preventDefault(); e.stopPropagation(); menu({ x: e.clientX, y: e.clientY }, items(ed, i)); }); b.addEventListener('keydown', e => { if (e.key === 'F2') { e.preventDefault(); e.stopPropagation(); add(ed, i); } });
  b.addEventListener('dragover', e => { if (ed.dragFrom != null) { e.preventDefault(); b.classList.add('into'); } }); b.addEventListener('dragleave', () => b.classList.remove('into')); b.addEventListener('drop', e => { e.preventDefault(); const from = ed.dragFrom; ed.dragFrom = null; if (from != null && from !== i) ed.moveSlide(from, from < i ? i - 1 : i, true); }); return b;
 }
 const hidden = (ed, i) => { const a = of(ed.slides, i); return a >= 0 && closed(ed).has(ed.slides[a].id); }, reveal = (ed, i) => { const a = of(ed.slides, i); if (a >= 0 && closed(ed).delete(ed.slides[a].id)) ed.renderStrip(); };
 root.WSections = { norm, leave, enter, range, items, head, hidden, reveal, starts, shift };
})(window);
