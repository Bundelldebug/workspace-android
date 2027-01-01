// Splits a slide whose text is too long into several slides, at places picked from its paragraphs and list items.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, copy = o => JSON.parse(JSON.stringify(o)), uid = () => Math.random().toString(36).slice(2, 9);
 const words = e => e.nodeType === 1 ? plain(e) : (e.textContent || '').replace(/\s+/g, ' ').trim();
 function plain(e) { const c = e.cloneNode(true); c.querySelectorAll('li,p,div,br').forEach(n => n.before(' ')); return c.textContent.replace(/\s+/g, ' ').trim(); }
 // the pieces a text can be cut between: paragraphs, and the first-level items of its lists
 function units(html) {
  const box = document.createElement('div'); box.innerHTML = html || ''; const out = [];
  for (const n of Array.from(box.childNodes)) { if (n.nodeType === 3 && !n.nodeValue.trim()) continue; if (n.nodeType === 1 && /^(UL|OL)$/.test(n.tagName)) { let k = (+n.getAttribute('start') || 1) - 1; for (const li of Array.from(n.children)) out.push({ node: li, list: n, no: ++k }); } else out.push({ node: n }); }
  return out;
 }
 function join(us) {
  const box = document.createElement('div'); let from = null, shell = null;
  for (const u of us) { if (!u.list) { from = null; box.append(u.node.cloneNode(true)); continue; } if (u.list !== from) { from = u.list; shell = from.cloneNode(false); if (shell.tagName === 'OL') { if (u.no > 1) shell.setAttribute('start', u.no); else shell.removeAttribute('start'); } box.append(shell); } shell.append(u.node.cloneNode(true)); }
  return box.innerHTML;
 }
 // where a new slide has to begin so that every part fits in the box
 function fit(it, us) {
  const d = root.WSlidesView.item(Object.assign({}, it, { rot: 0, anim: undefined, hidden: false, html: join(us), valign: 'top' })), box = h('div.sl-measure', null, h('div.sl-slide', { style: { width: '4000px', height: '4000px' } }, d)); document.body.append(box);
  try {
   const tx = d.querySelector('.tx'), room = it.h - 14, live = []; for (const n of tx.children) { if (/^(UL|OL)$/.test(n.tagName)) live.push(...n.children); else live.push(n); } if (live.length !== us.length) return [];
   const r = live.map(n => n.getBoundingClientRect()), cuts = []; let top = r[0].top; r.forEach((q, i) => { if (i && q.bottom - top > room + 1) { cuts.push(i); top = q.top; } }); return cuts;
  } finally { box.remove(); }
 }
 const long = (s, sel) => { const t = s.items.filter(i => (i.type === 'text' || i.type === 'shape') && !i.role && i.placeholder !== 'title' && units(i.html).length > 1), on = t.find(i => sel && sel.has(i.id)); return on || t.sort((a, b) => b.html.replace(/<[^>]+>/g, '').length - a.html.replace(/<[^>]+>/g, '').length)[0]; };
 const heading = (s, it) => s.items.find(i => i !== it && i.placeholder === 'title') || s.items.filter(i => i !== it && i.type === 'text' && !i.role && words({ textContent: i.html.replace(/<[^>]+>/g, ' ') }) && i.y + i.h <= it.y + 10).sort((a, b) => a.y - b.y)[0];
 // cuts: indexes of the units that begin a new slide. keep: objects of every kind go along, not only the title and the marks
 function split(s, it, cuts, o) {
  const us = units(it.html), at = [0, ...cuts, us.length], head = heading(s, it), out = [];
  for (let k = 0; k + 1 < at.length; k++) {
   const html = join(us.slice(at[k], at[k + 1])); if (!k) { it.html = html; if (it.valign !== 'bottom' && it.type === 'text') it.valign = it.valign || 'top'; out.push(s); continue; }
   const n = copy(s), body = n.items[s.items.indexOf(it)], hd = head && n.items[s.items.indexOf(head)]; n.id = uid(); delete n.section; n.notes = ''; body.html = html;
   n.items = n.items.filter(i => i === body || i === hd || i.role || o.keep); if (hd && o.mark) { const w = document.createElement('div'); w.innerHTML = hd.html; let last = w; while (last.lastElementChild && words(last.lastElementChild) && last.lastElementChild.tagName !== 'BR') last = last.lastElementChild; last.append(' (' + (k + 1) + ')'); hd.html = w.innerHTML; }
   const groups = {}; for (const i of n.items) { i.id = uid(); if (i.groupId) i.groupId = groups[i.groupId] = groups[i.groupId] || uid(); } out.push(n);
  }
  return out;
 }
 async function open(ed) {
  ed.stopEdit(); const s = ed.slide, it = long(s, ed.selected); if (!it) { snackbar(WT('나눌 만큼 긴 글이 이 슬라이드에 없습니다. 문단이나 목록이 두 줄 이상 있어야 합니다.')); return; }
  const us = units(it.html), auto = fit(it, us), first = auto.length ? auto : [Math.ceil(us.length / 2)], tick = (l, on) => { const x = h('input', { type: 'checkbox', checked: on }); return [x, h('label', null, x, h('span', { text: l }))]; };
  const [mark, markL] = tick(WT('제목 뒤에 (2), (3) 붙이기'), true), [keep, keepL] = tick(WT('그림 · 도형도 함께 옮기기'), false), info = h('div.sr-info', { role: 'status' }), boxes = us.map((u, i) => i ? h('input', { type: 'checkbox', checked: first.includes(i), 'aria-label': WT('여기서부터 다음 슬라이드'), onchange: () => count() }) : null), nums = us.map(() => h('b'));
  const count = () => { let n = 1; us.forEach((_, i) => { if (i && boxes[i].checked) n++; nums[i].textContent = n; nums[i].parentElement && nums[i].parentElement.classList.toggle('new', !!i && boxes[i].checked); }); info.textContent = n > 1 ? WT('슬라이드 {0}장이 됩니다.{1}', n, auto.length ? '' : WT(' 지금도 글이 상자 안에 들어갑니다.')) : WT('새 슬라이드가 시작될 줄을 골라 주세요.'); };
  const list = h('div.ss-list', null, us.map((u, i) => h('label', null, nums[i], h('span', { text: (u.list ? (u.list.tagName === 'OL' ? u.no + '. ' : '• ') : '') + (words(u.node) || WT('(빈 줄)')) }), boxes[i] || h('i')))); count(); setTimeout(() => { const b = boxes[first[0]]; if (b && b.isConnected) list.scrollTop = Math.max(0, b.parentElement.offsetTop - list.offsetTop - list.clientHeight / 2); }, 60);
  const ok = await dialog({ title: WT('긴 슬라이드 나누기'), body: h('div.stack', null, h('p.t-body-s.muted', { text: WT('새 슬라이드가 시작될 줄에 표시하세요.'), style: { margin: 0 } }), list, h('div.sh-checks', null, markL, keepL), info), actions: [{ label: WT('취소'), value: false }, { label: WT('나누기'), value: true, default: true }] });
  if (!ok) return; const cuts = us.map((_, i) => i).filter(i => i && boxes[i].checked); if (!cuts.length) { snackbar(WT('나눌 곳을 고르지 않아 그대로 두었습니다.')); return; }
  const at = ed.slides.indexOf(s), made = split(s, it, cuts, { mark: mark.checked, keep: keep.checked }); ed.slides.splice(at, 1, ...made); ed.cur = at; ed.selected.clear(); ed.renderStrip(); ed.renderSlide(); ed.changed(true);
  snackbar(WT('슬라이드 {0}장으로 나누었습니다.', made.length), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WSlideSplit = { open, split, units, fit };
})(window);
