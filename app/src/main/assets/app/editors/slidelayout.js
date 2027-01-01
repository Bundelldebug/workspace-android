// Changes the layout of a slide that is already filled: its title, text and pictures move into the places of the new layout.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, uid = () => Math.random().toString(36).slice(2, 9);
 const KINDS = [['title', WT('제목')], ['section', WT('구역 제목')], ['body', WT('제목 및 본문')], ['two', WT('두 열')], ['compare', WT('비교')], ['picture', WT('글과 그림')], ['titleOnly', WT('제목만')], ['blank', WT('빈 슬라이드')]];
 const text = i => String(i.html || '').replace(/<[^>]+>|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim(), size = i => Math.max(0, ...Array.from(String(i.html || '').matchAll(/font-size:\s*([\d.]+)pt/g), m => +m[1]));
 // the layouts the first version did not have; the others come from the editor
 function boxes(ed, kind) {
  const W = ed.size.w, H = ed.size.h, m = Math.round(W * .07), cw = (W - 3 * m) / 2, t = (x, y, w, hh, pt, ph, list, more) => ({ id: uid(), type: 'text', x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh), html: (list ? '<ul><li>' : '<p>') + '<span style="font-size:' + pt + 'pt' + (more || '') + '"></span>' + (list ? '</li></ul>' : '</p>'), placeholder: ph }), head = () => t(m, H * .08, W - 2 * m, H * .16, 32, 'title');
  if (kind === 'section') return [t(m, H * .36, W - 2 * m, H * .2, 40, 'title'), t(m, H * .57, W - 2 * m, H * .14, 20, 'subtitle', false, ';color:' + root.WPaper.INK.sub + '')];
  if (kind === 'compare') return [head(), t(m, H * .26, cw, H * .1, 20, 'body', false, ';font-weight:bold'), t(m, H * .37, cw, H * .53, 18, 'body', true), t(m * 2 + cw, H * .26, cw, H * .1, 20, 'body', false, ';font-weight:bold'), t(m * 2 + cw, H * .37, cw, H * .53, 18, 'body', true)];
  if (kind === 'picture') return [head(), t(m, H * .28, cw, H * .62, 18, 'body', true)];
  return null;
 }
 const media = i => i.type === 'image' || i.type === 'table' || i.type === 'chart';
 function sort(s) {
  const free = s.items.filter(i => i.type === 'text' && !i.role && !i.groupId && !(i.fill || i.stroke) && !i.rot), full = free.filter(text);
  const title = free.find(i => i.placeholder === 'title') || full.filter(i => size(i) >= 26 || full.length > 1 && size(i) === Math.max(...full.map(size)) && size(i) > Math.min(...full.map(size))).sort((a, b) => size(b) - size(a) || a.y - b.y)[0] || null, rest = free.filter(i => i !== title), marked = rest.filter(i => i.placeholder);
  const body = (marked.length ? marked : rest.filter(i => i.w * i.h > 30000)).sort((a, b) => Math.abs(a.x - b.x) > 60 ? a.x - b.x : a.y - b.y); return { title, body };
 }
 const swapPt = (html, from, to) => from === to ? html : String(html).replace(/font-size:\s*([\d.]+)pt/g, (m, v) => +v === from ? 'font-size:' + to + 'pt' : m), centre = (html, on) => { const d = document.createElement('div'); d.innerHTML = html; for (const p of d.children) { if (on) p.style.textAlign = 'center'; else if (p.style.textAlign === 'center') { p.style.textAlign = ''; if (!p.getAttribute('style')) p.removeAttribute('style'); } } return d.innerHTML; };
 const move = (i, b) => { for (const k of ['x', 'y', 'w', 'h']) i[k] = b[k]; if (i.placeholder !== b.placeholder) i.placeholder = b.placeholder; };
 // a picture keeps its proportions, a table and a chart keep theirs too
 const fit = (i, b) => { const k = Math.min(b.w / i.w, b.h / i.h), w = Math.round(i.w * k), hh = Math.round(i.h * k); if (i.type === 'table' && k > 1) { i.x = b.x; i.y = b.y; return; } i.x = Math.round(b.x + (b.w - w) / 2); i.y = Math.round(b.y + (b.h - hh) / 2); i.w = w; i.h = hh; };
 function apply(ed, s, kind) {
  const slots = boxes(ed, kind) || ed.layout(kind), q = sort(s), had = q.title && Math.round(size(q.title)), tSlot = slots.find(b => b.placeholder === 'title'), bSlots = slots.filter(b => b !== tSlot), mid = kind === 'title', add = [], gone = new Set(), full = q.body.filter(text);
  q.body.filter(i => !text(i) && i.placeholder).forEach(i => gone.add(i)); if (q.title && !text(q.title)) { gone.add(q.title); q.title = null; }
  if (tSlot) { if (q.title) { const big = size(tSlot); move(q.title, tSlot); if ((had === 32 || had === 40) && had !== big) q.title.html = swapPt(q.title.html, had, big); q.title.html = centre(q.title.html, mid); q.title.valign = tSlot.valign; if (!tSlot.valign) delete q.title.valign; } else add.push(tSlot); }
  const pics = s.items.filter(i => media(i) && !i.role && !i.groupId && !i.rot), wide = b => ({ x: b.x, y: b.y, w: b.w, h: b.h });
  if (kind === 'picture') { const W = ed.size.w, m = Math.round(W * .07), cw = (W - 3 * m) / 2, area = { x: m * 2 + cw, y: Math.round(ed.size.h * .28), w: cw, h: Math.round(ed.size.h * .62) }; if (pics.length) { const n = pics.length; pics.forEach((p, i) => fit(p, { x: area.x, y: area.y + (area.h / n) * i + (i ? 6 : 0), w: area.w, h: area.h / n - (i ? 6 : 0) })); } }
  else if (kind === 'two' && full.length === 1 && pics.length === 1) { fit(pics[0], wide(bSlots[1])); bSlots.pop(); }
  if (bSlots.length) {
   const slot = kind === 'compare' && full.length <= 2 ? [bSlots[1], bSlots[3]] : bSlots;
   // more texts than places: the last place takes the rest, one after the other
   full.forEach((i, k) => { if (k < slot.length) { move(i, slot[k]); const now = size(slot[k]), was = Math.round(size(i)); if ((was === 18 || was === 20) && was !== now) i.html = swapPt(i.html, was, now); if (mid) i.html = centre(i.html, true); else if (/title/.test(slot[k].placeholder) === false) i.html = centre(i.html, false); } else { slot[slot.length - 1] && (full[slot.length - 1].html += i.html); gone.add(i); } });
   const used = new Set(slot.slice(0, full.length)); bSlots.forEach(b => { if (!used.has(b)) add.push(b); });
  }
  s.items = s.items.filter(i => !gone.has(i)); s.items.push(...add); return s;
 }
 // small drawing of a layout
 function mini(ed, kind) { const l = kind === 'blank' ? [] : boxes(ed, kind) || ed.layout(kind), W = ed.size.w, H = ed.size.h, p = (x, y, w, hh, c) => h('i', { class: c, style: { left: x / W * 100 + '%', top: y / H * 100 + '%', width: w / W * 100 + '%', height: hh / H * 100 + '%' } }), m = W * .07, cw = (W - 3 * m) / 2; return h('span.ly-pic', { style: { aspectRatio: W + '/' + H } }, l.map(b => p(b.x, b.y, b.w, b.h, b.placeholder === 'title' ? 'tt' : 'tx')), kind === 'picture' ? p(m * 2 + cw, H * .28, cw, H * .62, 'pc') : null); }
 async function open(ed) {
  ed.stopEdit(); let kind = 'body'; const box = h('div.ly-grid', { role: 'radiogroup', 'aria-label': WT('레이아웃') }), draw = () => box.replaceChildren(...KINDS.map(([k, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === kind), 'data-k': k, class: k === kind ? 'on' : '', onclick: () => { kind = k; draw(); box.querySelector('.on').focus(); } }, mini(ed, k), h('b', { text: l })))); draw();
  const ok = await dialog({ title: WT('레이아웃 바꾸기'), body: h('div.stack', null, box, h('p.t-body-s.muted', { text: WT('이 슬라이드의 제목 · 글 · 그림을 새 자리로 옮깁니다. 글은 지워지지 않고, 도형과 회전한 개체는 그대로 둡니다.'), style: { margin: 0 } })), actions: [{ label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }] });
  if (!ok) return; apply(ed, ed.slide, kind); ed.selected.clear(); ed.renderStrip(); ed.renderSlide(); ed.changed(true); snackbar(WT('레이아웃을 바꿨습니다.'), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WSlideLayout = { open, apply, boxes, KINDS };
})(window);
