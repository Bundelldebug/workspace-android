// Moves whole chapters of a document: every heading with the text under it, up, down or a level in or out.
(function (root) {
 'use strict';
 const { h, dialog, snackbar, iconButton } = root.WUI, lv = n => n.nodeType === 1 && /^H[1-4]$/.test(n.tagName) && !n.closest('.ws-toc') ? +n.tagName[1] : 0;
 // what stands before the first heading stays where it is
 function read(ed) { const list = []; let cur = null; for (const n of Array.from(ed.ed.childNodes)) { const l = lv(n); if (l) list.push(cur = { el: n, level: l, was: l, body: [], text: n.textContent.trim() }); else if (cur) cur.body.push(n); } return list; }
 const end = (list, i) => { let j = i + 1; while (j < list.length && list[j].level > list[i].level) j++; return j; };
 // the block at i changes places with its neighbour of the same level
 function step(list, i, d) {
  const e = end(list, i), b = list.slice(i, e);
  if (d > 0) { if (e >= list.length || list[e].level < list[i].level) return -1; const e2 = end(list, e); list.splice(i, e2 - i, ...list.slice(e, e2), ...b); return i + e2 - e; }
  let p = i - 1; while (p >= 0 && list[p].level > list[i].level) p--; if (p < 0 || list[p].level < list[i].level) return -1; list.splice(p, e - p, ...b, ...list.slice(p, i)); return p;
 }
 // the block at i goes in front of position to
 function drop(list, i, to) { const e = end(list, i); if (to >= i && to <= e) return i; const b = list.splice(i, e - i), at = to > i ? to - b.length : to; list.splice(at, 0, ...b); return at; }
 function shift(list, i, d) { const e = end(list, i), b = list.slice(i, e); if (b.some(x => x.level + d < 1 || x.level + d > 4)) return false; b.forEach(x => { x.level += d; }); return true; }
 function write(ed, list) {
  const box = ed.ed, first = read(ed)[0]; if (!first) return; const mark = document.createComment(''); box.insertBefore(mark, first.el); const f = document.createDocumentFragment();
  for (const x of list) { let el = x.el; if (x.level !== x.was) { const n = document.createElement('h' + x.level); for (const a of Array.from(el.attributes)) n.setAttribute(a.name, a.value); n.append(...el.childNodes); el.remove(); el = n; } f.append(el, ...x.body); }
  mark.replaceWith(f); ed.dirty(); ed.numberFootnotes && ed.numberFootnotes(); ed.renderFootnotes(); ed.snapshot();
  const toc = box.querySelector('nav.ws-toc:not(.ws-lof)'); if (toc) { toc.innerHTML = ed.tocHtml(); ed.dirty(); ed.snapshot(); } ed.renderOutline();
 }
 async function open(ed) {
  let list = read(ed); if (list.length < 2) { snackbar(WT('제목 1~4 스타일을 쓴 단락이 두 개 이상 있어야 합니다.')); return; }
  const start = list.map(x => x.el), box = h('div.ro-list', { role: 'listbox', 'aria-label': WT('제목 목록') }), info = h('div.sr-info', { role: 'status' }); let on = 0, from = -1;
  const act = (d, lvl) => { const r = lvl ? (shift(list, on, d) ? on : -1) : step(list, on, d); if (r < 0) { info.textContent = lvl ? WT('더 바꿀 수 없는 수준입니다.') : WT('같은 제목 아래에서는 더 옮길 곳이 없습니다. 끌어서 다른 제목 아래로 옮길 수 있습니다.'); return; } on = r; draw(true); };
  const tools = [['move_up', WT('위로'), -1, false], ['move_down', WT('아래로'), 1, false], ['indent_less', WT('한 수준 위로'), -1, true], ['indent_more', WT('한 수준 아래로'), 1, true]].map(([i, l, d, v]) => iconButton(i, l, () => act(d, v)));
  const draw = focus => {
   const e = end(list, on); box.replaceChildren(...list.map((x, i) => {
    const n = x.body.reduce((s, b) => s + b.textContent.replace(/\s+/g, '').length, 0), r = h('button', { type: 'button', role: 'option', draggable: 'true', 'aria-selected': String(i === on), class: 'ro-row' + (i === on ? ' on' : i > on && i < e ? ' with' : ''), style: { paddingLeft: 14 + (x.level - 1) * 20 + 'px' } }, h('span', { text: x.text || WT('(빈 제목)') }), h('small.tabular', { text: n ? WT('{0}자', n.toLocaleString()) : '' }));
    r.addEventListener('click', () => { on = i; draw(true); }); r.addEventListener('dragstart', ev => { from = on = i; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', x.text); });
    r.addEventListener('dragover', ev => { if (from < 0) return; ev.preventDefault(); const q = r.getBoundingClientRect(); r.classList.toggle('below', ev.clientY > q.top + q.height / 2); r.classList.toggle('above', ev.clientY <= q.top + q.height / 2); }); r.addEventListener('dragleave', () => r.classList.remove('above', 'below'));
    r.addEventListener('drop', ev => { if (from < 0) return; ev.preventDefault(); on = drop(list, from, i + (r.classList.contains('below') ? 1 : 0)); from = -1; draw(true); }); r.addEventListener('dragend', () => { from = -1; r.classList.remove('above', 'below'); }); return r;
   })); const k = e - on - 1; info.textContent = k ? WT('아래 제목 {0}개가 함께 움직입니다.', k) : WT('제목과 그 아래 글이 함께 움직입니다.'); if (focus) { const r = box.children[on]; r.focus({ preventScroll: true }); r.scrollIntoView({ block: 'nearest' }); }
  };
  box.addEventListener('keydown', ev => { const u = ev.key === 'ArrowUp', d = ev.key === 'ArrowDown'; if (ev.altKey && (u || d)) act(d ? 1 : -1, false); else if (ev.altKey && /^Arrow(Left|Right)$/.test(ev.key)) act(ev.key === 'ArrowRight' ? 1 : -1, true); else if (u || d) { on = Math.max(0, Math.min(list.length - 1, on + (d ? 1 : -1))); draw(true); } else return; ev.preventDefault(); ev.stopPropagation(); });
  draw(); const ok = await dialog({ title: WT('제목 순서 바꾸기'), body: h('div.stack', null, h('div.ro-bar', null, info, h('div', null, tools)), box), actions: [{ label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }] });
  if (!ok || list.every((x, i) => x.el === start[i] && x.level === x.was)) return; write(ed, list); snackbar(WT('제목 순서를 바꿨습니다.'), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WReorder = { open, read, step, drop, shift, write };
})(window);
