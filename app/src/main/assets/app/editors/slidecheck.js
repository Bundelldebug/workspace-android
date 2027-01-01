// Slide check: looks over every slide for text that spills, is too small or hard to see, things off the edge, empty boxes and missing titles.
(function (root) {
 'use strict';
 const { h, iconButton, button, snackbar } = root.WUI;
 const plain = html => { const d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent.replace(/[\s\u200b]+/g, ' ').trim(); };
 const rgb = c => { const m = /rgba?\(([\d.]+), ?([\d.]+), ?([\d.]+)(?:, ?([\d.]+))?/.exec(c || ''); return m ? [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]] : null; }, hex = c => [0, 2, 4].map(i => parseInt(c.substr(i, 2), 16)).concat(1);
 const lum = c => { const f = v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); }, ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
 const lined = it => it.shape === 'line' || it.shape === 'connector', solid = it => it.type === 'shape' && !lined(it) || it.type === 'text' && it.fill;
 // what lies under an item: a colour, or null when it is a picture or cannot be told
 function under(s, it) { if ((it.opacity == null || it.opacity >= .6) && it.fill && it.fill !== 'none') return hex(it.fill); const x = it.x + it.w / 2, y = it.y + it.h / 2; for (let i = s.items.indexOf(it) - 1; i >= 0; i--) { const o = s.items[i]; if (o.hidden || lined(o) || x < o.x || x > o.x + o.w || y < o.y || y > o.y + o.h) continue; if (['image', 'chart', 'table'].includes(o.type) || o.rot || o.fillGrad) return null; if (solid(o) && o.fill && o.fill !== 'none') return o.opacity != null && o.opacity < .9 ? null : hex(o.fill); } return s.bgImage ? null : hex(/^[0-9a-f]{6}$/i.test(s.bg || '') ? s.bg : 'FFFFFF'); }
 function letters(tx) { const out = [], w = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.nodeValue.trim()) { const c = getComputedStyle(n.parentElement); out.push({ el: n.parentElement, size: parseFloat(c.fontSize) * .75, color: rgb(c.color), font: c.fontFamily.split(',')[0].replace(/"/g, ''), n: n.nodeValue.trim().length }); } return out; }
 function check(ed) {
  const out = [], W = ed.size.w, H = ed.size.h, box = h('div.sl-measure'), titles = new Map(), fonts = new Map(); document.body.append(box);
  try {
   ed.slides.forEach((s, si) => {
    const el = root.WSlidesView.node(s, ed.size); box.replaceChildren(el); let chars = 0; const add = (kind, what, why, it, fix) => out.push({ si, kind, what, why, it, fix }), seen = s.items.filter(i => !i.hidden);
    const t = seen.find(i => i.placeholder === 'title' && plain(i.html)), name = t && plain(t.html); if (!t && seen.some(i => plain(i.html) || i.type !== 'text')) add(WT('제목'), WT('제목이 없습니다'), WT('차례 슬라이드와 화면 읽기에서 이 슬라이드를 구별하기 어렵습니다.')); else if (name) { if (titles.has(name)) add(WT('제목'), WT('같은 제목이 또 있습니다'), WT('‘{0}’ · {1}번 슬라이드와 같습니다.', name.slice(0, 24), titles.get(name) + 1), t); else titles.set(name, si); }
    for (const it of seen) {
     if (it.type === 'text' && !plain(it.html) && !it.fill && !it.stroke) { add(WT('빈 상자'), WT('빈 글 상자가 있습니다'), WT('발표 화면에는 보이지 않지만 편집할 때 거슬립니다.'), it, [WT('지우기'), () => { s.items.splice(s.items.indexOf(it), 1); }]); continue; }
     const a = (it.rot || 0) * Math.PI / 180, bw = Math.abs(it.w * Math.cos(a)) + Math.abs(it.h * Math.sin(a)), bh = Math.abs(it.w * Math.sin(a)) + Math.abs(it.h * Math.cos(a)), cx = it.x + it.w / 2, cy = it.y + it.h / 2, off = Math.max(-(cx - bw / 2), cx + bw / 2 - W, -(cy - bh / 2), cy + bh / 2 - H);
     const gone = cx + bw / 2 <= 0 || cy + bh / 2 <= 0 || cx - bw / 2 >= W || cy - bh / 2 >= H, back = it.type === 'image' && bw * bh >= W * H * .9; if (off > 2 && !back) add(WT('자리'), gone ? WT('슬라이드 밖에 있습니다') : WT('슬라이드 가장자리를 벗어났습니다'), gone ? WT('발표 화면에 보이지 않습니다.') : WT('벗어난 부분은 발표 화면에서 잘립니다.'), it, it.groupId || it.master ? null : [WT('안으로 옮기기'), () => { if (bw > W || bh > H) { const k = Math.min(W / bw, H / bh); it.w *= k; it.h *= k; const dx = bw * k / 2, dy = bh * k / 2; it.x = Math.max(dx, Math.min(W - dx, cx)) - it.w / 2; it.y = Math.max(dy, Math.min(H - dy, cy)) - it.h / 2; } else { it.x += Math.max(0, bw / 2 - cx) - Math.max(0, cx + bw / 2 - W); it.y += Math.max(0, bh / 2 - cy) - Math.max(0, cy + bh / 2 - H); } it.x = Math.round(it.x * 10) / 10; it.y = Math.round(it.y * 10) / 10; }]);
     const node = el.querySelector('[data-id="' + CSS.escape(it.id) + '"]'), tx = node && (node.querySelector('.tx') || node.querySelector('.sl-tbl')); if (!tx || !tx.textContent.trim()) continue; const list = letters(tx); chars += tx.textContent.replace(/\s/g, '').length; list.forEach(l => { fonts.set(l.font, (fonts.get(l.font) || 0) + l.n); });
     if (it.type !== 'table') { const over = spill(tx, it); if (over > 4) { const fit = shrink(s, it, W >= 900 ? 12 : 10, H); add(WT('넘침'), WT('글이 상자를 넘칩니다'), WT('아래로 {0}pt 넘칩니다.{1}', Math.round(over * .75), fit ? '' : WT(' 글을 줄이거나 두 장으로 나눠 주세요.')), it, fit && [fit.h > it.h ? WT('상자에 맞추기') : WT('글자 줄이기'), () => Object.assign(it, fit)]); } }
     else if (tx.offsetHeight > it.h + 4 && it.y + tx.offsetHeight > H + 2) add(WT('넘침'), WT('표가 슬라이드 아래로 넘칩니다'), WT('행을 줄이거나 표를 나눠 주세요.'), it);
     const min = list.reduce((m, l) => Math.min(m, l.size), 999), floor = W >= 900 ? 12 : 10; if (min < floor - .1) add(WT('작은 글자'), WT('{0}pt 글자가 있습니다', Math.round(min * 10) / 10), WT('뒷자리에서 읽기 어렵습니다. {0}pt 이상을 권합니다.', floor), it, it.type === 'table' ? null : [WT('{0}pt로 키우기', floor), () => rescale(it, p => Math.max(p, floor), floor)]);
     if (it.type !== 'table') { const base = under(s, it), bad = base && list.filter(l => l.color && l.color[3] > .5).sort((p, q) => ratio(p.color, base) - ratio(q.color, base))[0]; if (bad && ratio(bad.color, base) < (bad.size >= 18 ? 2.5 : 3.5)) { const to = lum(base) > .18 ? '1F1F1F' : 'FFFFFF'; add(WT('색'), WT('글자색이 바탕과 비슷합니다'), WT('밝기 차이 {0} : 1', ratio(bad.color, base).toFixed(1)), it, [to === 'FFFFFF' ? WT('흰색으로') : WT('검은색으로'), () => paint(it, base, to)]); } }
    }
    const tb = seen.filter(i => i.type === 'text' && plain(i.html) && !i.rot); for (let i = 0; i < tb.length; i++) for (let j = i + 1; j < tb.length; j++) { const a = area(el, tb[i]), b = area(el, tb[j]); if (!a || !b) continue; const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), q = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (w > 6 && q > 6 && w * q > .15 * Math.min((a.r - a.l) * (a.b - a.t), (b.r - b.l) * (b.b - b.t))) add(WT('자리'), WT('글끼리 겹칩니다'), WT('‘{0}’ 와 ‘{1}’', plain(tb[i].html).slice(0, 12), plain(tb[j].html).slice(0, 12)), tb[j]); }
    if (chars > 450) add(WT('글 양'), WT('글이 많습니다'), WT('글자 {0}자입니다. 두 장으로 나누면 읽기 쉽습니다.', chars));
   });
  } finally { box.remove(); }
  if (fonts.size > 3) out.push({ si: 0, all: true, kind: WT('글꼴'), what: WT('글꼴이 {0}가지입니다', fonts.size), why: Array.from(fonts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(q => q[0]).join(', ') }); return out;
 }
 const spill = (tx, it) => { let b = 0, t = Infinity; const o = tx.getBoundingClientRect(); for (const c of tx.children) { const r = c.getBoundingClientRect(); if (!it.rot) { b = Math.max(b, r.bottom); t = Math.min(t, r.top); } } if (it.rot) return tx.scrollHeight - tx.clientHeight; if (t === Infinity) return tx.scrollHeight - tx.clientHeight; return Math.max(0, b - o.bottom) + Math.max(0, o.top - t); };
 // slide-wide letter size and line height come from .sl-slide, so an item is measured inside one
 const put = (box, it) => { const d = root.WSlidesView.item(it), s = h('div.sl-slide', { style: { width: '4000px', height: '4000px' } }, d); box.append(s); document.body.append(box); return d; };
 // the box around the letters themselves
 const area = (el, it) => { const n = el.querySelector('[data-id="' + CSS.escape(it.id) + '"] .tx'); if (!n) return null; const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(); return q.width ? { l: q.left, r: q.right, t: q.top, b: q.bottom } : null; };
 // change every letter size of an item; letters without a size of their own get one
 function rescale(it, fn, need) {
  const box = h('div.sl-measure'), d = put(box, it); const tx = d.querySelector('.tx'), w = document.createTreeWalker(tx, NodeFilter.SHOW_TEXT), list = []; let n; while ((n = w.nextNode())) if (n.nodeValue.trim()) list.push([n, parseFloat(getComputedStyle(n.parentElement).fontSize) * .75]);
  for (const [t, pt] of list) { const to = Math.round(fn(pt) * 2) / 2; if (need && pt >= need) continue; const p = t.parentElement; if (p.tagName === 'SPAN' && p.childNodes.length === 1) p.style.fontSize = to + 'pt'; else { const s = document.createElement('span'); s.style.fontSize = to + 'pt'; t.replaceWith(s); s.append(t); } } it.html = tx.innerHTML; box.remove();
 }
 // smaller letters first, never under the readable size; then a taller box when the space below is free. null = neither is enough
 const spillOf = it => { const box = h('div.sl-measure'), d = put(box, it); const over = spill(d.querySelector('.tx'), it); box.remove(); return over; };
 function shrink(s, it, floor, H) {
  let t = null, over = 0; for (let k = .95; k > .35; k -= .05) { t = Object.assign({}, it); rescale(t, p => p <= floor ? p : Math.max(floor, Math.floor(p * k * 2) / 2)); over = spillOf(t); if (over <= 1) return { html: t.html, h: it.h }; }
  if (it.rot || it.type !== 'text') return null; const room = s.items.reduce((m, o) => o !== it && !o.hidden && o.y >= it.y + it.h - 2 && o.x < it.x + it.w && o.x + o.w > it.x ? Math.min(m, o.y - 6) : m, H - 10) - it.y; t.valign = 'top'; for (const h2 = it.h + 2 * over + 4, q = [it.h + over + 3, h2]; q.length;) { t.h = q.shift(); if (t.h <= room && spillOf(Object.assign({}, t, { valign: it.valign })) <= 1) return { html: t.html, h: Math.round(t.h) }; } return null;
 }
 function paint(it, base, to) { const box = h('div.sl-measure'), d = put(box, it); const tx = d.querySelector('.tx'); for (const l of letters(tx)) if (l.color && ratio(l.color, base) < 4.5) { if (l.el.tagName === 'SPAN' || l.el.tagName === 'FONT') { l.el.removeAttribute('color'); l.el.style.color = '#' + to; } else for (const c of Array.from(l.el.childNodes)) if (c.nodeType === 3 && c.nodeValue.trim()) { const s = document.createElement('span'); s.style.color = '#' + to; c.replaceWith(s); s.append(c); } } it.html = tx.innerHTML; box.remove(); }
 function open(ed) {
  ed.stopEdit(); let list = [];
  const show = x => { if (x.si !== ed.cur) ed.go(x.si); ed.selected = new Set(x.it ? [x.it.id] : []); ed.drawSelection(); ed.syncToolbar(); }, fix = xs => { for (const x of xs) x.fix[1](); ed.renderSlide(); ed.changed(true); render(); };
  const box = h('div.dc-proof'), render = () => {
   list = check(ed); box.innerHTML = ''; const can = list.filter(x => x.fix && !(x.kind === WT('빈 상자') && x.it.placeholder)); if (!list.length) { box.append(h('p.t-body-m.muted', { text: WT('슬라이드 {0}장을 살펴봤습니다. 걸리는 곳이 없습니다.', ed.slides.length) })); return; }
   box.append(h('div.pf-top', null, h('span.t-label-l', { text: WT('{0}곳', list.length) }), can.length ? button(WT('한 번에 고치기'), { kind: 'filled xs', onclick: () => { let n = 0; for (let k = 0; k < 4; k++) { const now = check(ed).filter(x => x.fix && !(x.kind === WT('빈 상자') && x.it.placeholder)); if (!now.length) break; const did = new Set(); for (const x of now) if (!did.has(x.it)) { did.add(x.it); x.fix[1](); n++; } } ed.renderSlide(); ed.changed(true); render(); snackbar(WT('{0}곳을 고쳤습니다.', n), { action: WT('실행 취소'), onAction: () => { ed.undo(); render(); } }); } }) : null));
   list.slice(0, 200).forEach(x => box.append(h('div.pf-card', { tabindex: '0', onclick: () => show(x), onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) show(x); } }, h('div.pf-why', { text: (x.all ? WT('전체') : WT('{0}번 슬라이드', x.si + 1)) + ' · ' + x.kind }), h('div.pf-fix', null, h('strong', { text: x.what })), h('div.pf-ctx', { text: x.why }), x.fix ? h('div.pf-acts', null, button(x.fix[0], { kind: 'tonal xs', onclick: e => { e.stopPropagation(); show(x); fix([x]); } })) : null)));
  };
  render(); ed.panel(WT('슬라이드 점검'), box); const head = ed.side.querySelector('header'); head.insertBefore(iconButton('rotate', WT('다시 점검'), () => { ed.stopEdit(); render(); }), head.lastElementChild);
 }
 root.WSlideCheck = { open, check };
})(window);
