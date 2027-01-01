// Puts whole files after one another into the open document. Notes, comments and bookmarks keep pointing at their own text.
(function (root) {
 'use strict';
 const { h, dialog, button, iconButton, snackbar } = root.WUI, esc = s => root.WXml.escHtml(s), stem = n => String(n || '').replace(/\.[^.]+$/, '');
 const letters = html => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent.replace(/\s/g, '').length; };
 // the blocks of one file, with ids that do not meet those already in use
 function take(ed, m, seq, used) {
  const box = document.createElement('div'); box.innerHTML = ed.clean(m.html || ''); box.querySelectorAll('nav.ws-toc').forEach(n => n.remove());
  const names = new Map(); for (const a of box.querySelectorAll('a.ws-bm[data-bm]')) { const id = a.dataset.bm; let to = id; for (let k = 2; used.has(to); k++) to = id + '_' + k; used.add(to); if (to !== id) { names.set(id, to); a.dataset.bm = to; a.id = 'bm-' + to; if (a.title) a.title = WT('책갈피: {0}', to); } }
  if (names.size) for (const a of box.querySelectorAll('a[href^="#bm-"]')) { let id = a.getAttribute('href').slice(4); try { id = decodeURIComponent(id); } catch (_) { /* as written */ } if (names.has(id)) a.setAttribute('href', '#bm-' + names.get(id)); }
  const notes = [], comments = [];
  for (const f of m.footnotes || []) { const id = 'j' + seq + '_' + f.id, marks = Array.from(box.querySelectorAll('sup.ws-fn')).filter(x => x.dataset.fn === String(f.id) && !x.dataset.done); if (!marks.length) continue; marks.forEach(x => { x.dataset.fn = id; x.dataset.done = '1'; }); notes.push(Object.assign({}, f, { id })); }
  box.querySelectorAll('sup.ws-fn').forEach(x => { if (x.dataset.done) delete x.dataset.done; else x.remove(); });
  for (const c of m.comments || []) { const id = 'j' + seq + '_' + c.id, marks = Array.from(box.querySelectorAll('.ws-cm')).filter(x => x.dataset.cm === String(c.id)); marks.forEach(x => { x.dataset.cm = id; }); comments.push(Object.assign({}, c, { id })); }
  while (box.lastElementChild && box.children.length > 1 && box.lastElementChild.tagName === 'P' && !box.lastElementChild.textContent.trim() && !box.lastElementChild.querySelector('img, a.ws-bm')) box.lastElementChild.remove();
  return { box, notes, comments };
 }
 function join(ed, list, o) {
  ed.snapshot(); const used = new Set(Array.from(ed.ed.querySelectorAll('a.ws-bm[data-bm]')).map(a => a.dataset.bm)), frag = document.createDocumentFragment(), blank = !ed.ed.textContent.trim() && !ed.ed.querySelector('img, table, hr'), seq = Date.now().toString(36);
  let top = null; if (o.here && o.range) { let n = o.range.endContainer; while (n && n.parentNode !== ed.ed) n = n.parentNode; top = n && n.nodeType === 1 ? n : null; }
  list.forEach((f, i) => {
   const t = take(ed, f.m, seq + i, used); if (o.pages && (i || !blank)) frag.append(h('hr.page-break'));
   if (o.names) frag.append(h('h1', { text: stem(f.name) })); frag.append(...t.box.childNodes); ed.footnotes.push(...t.notes); ed.comments.push(...t.comments);
  });
  const first = frag.firstElementChild; if (!first) return; if (o.pages && top && top.nextElementSibling) frag.append(h('hr.page-break'));
  const last = frag.lastElementChild; if (blank) ed.ed.replaceChildren(frag); else if (top) top.after(frag); else ed.ed.append(frag);
  if (!last.nextElementSibling && /^(TABLE|HR)$/.test(last.tagName)) last.after(h('p', { html: '<br>' }));
  ed.tidy(); ed.numberFootnotes(); ed.renderFootnotes(); ed.snapshot(); ed.dirty(); return first;
 }
 async function read(ed, f) {
  const m = await root.WFormats.open(f.name, await ed.ctx.host.bytesOf(f)); if (m.kind !== 'docs') throw new Error(WT('글 문서가 아닙니다.')); return { name: f.name, m, n: letters(m.html) };
 }
 async function open(ed, files) {
  const range = ed.range() || ed.savedRange, list = [], rows = h('div.dj-list'), info = h('span.t-body-s.muted');
  const draw = () => {
   rows.replaceChildren(...list.map((f, i) => h('div.dj-row', null, h('b', { text: String(i + 1) }), h('div', null, h('span.t-label-l', { text: f.name }), h('span.t-body-s.muted', { text: WT('글자 {0}자', f.n.toLocaleString()) })),
    iconButton('move_up', WT('위로'), () => { if (i) { list.splice(i - 1, 0, list.splice(i, 1)[0]); draw(); } }, 'sm'), iconButton('move_down', WT('아래로'), () => { if (i < list.length - 1) { list.splice(i + 1, 0, list.splice(i, 1)[0]); draw(); } }, 'sm'), iconButton('close', WT('빼기'), () => { list.splice(i, 1); draw(); }, 'sm'))));
   rows.hidden = !list.length; info.textContent = list.length ? WT('파일 {0}개', list.length) : WT('붙일 파일을 고르면 여기에 순서대로 보입니다.');
  };
  const add = async got => { const bad = []; for (const f of (Array.isArray(got) ? got : got ? [got] : [])) { info.textContent = WT('파일을 읽는 중입니다…'); try { list.push(await read(ed, f)); } catch (e) { bad.push(f.name + ': ' + (e && e.message || WT('읽지 못했습니다.'))); } } draw(); if (bad.length) snackbar(bad.join(' / ')); };
  const where = h('select', null, h('option', { value: '', text: WT('문서 맨 끝') }), h('option', { value: '1', text: WT('커서가 있는 문단 다음') })), pages = h('input', { type: 'checkbox', checked: true }), names = h('input', { type: 'checkbox' });
  draw(); if (files) await add(files);
  const ok = await dialog({ title: WT('문서 합치기'), body: h('div.stack', null, h('div.al-top', null, button(WT('파일 더하기'), { kind: 'tonal', icon: 'folder_open', onclick: async () => add(await ed.ctx.host.call('openDialog', { kind: 'docs', multiple: true }).catch(e => { ed.ctx.app.errorDialog(WT('파일을 열지 못했습니다'), e); return null; })) }), info), rows,
   h('div.field', null, h('label', { text: WT('넣을 곳') }), where), h('div.sh-checks', null, h('label', null, pages, h('span', { text: WT('파일마다 새 쪽에서 시작') })), h('label', null, names, h('span', { text: WT('파일 이름을 제목 1로 넣기') }))),
   h('p.t-body-s.muted', { style: { margin: 0 }, text: WT('각주 번호는 이어서 다시 매깁니다. 쪽 크기와 머리글은 지금 문서를 따르고, 붙는 파일의 목차는 넣지 않습니다.') })),
   actions: [{ label: WT('취소'), value: false }, { label: WT('합치기'), value: true, default: true }] });
  if (!ok) return; if (!list.length) { snackbar(WT('붙일 파일을 하나 이상 골라 주세요.')); return; }
  const first = join(ed, list, { here: !!where.value, range, pages: pages.checked, names: names.checked }); if (first) first.scrollIntoView({ block: 'center' }); snackbar(WT('파일 {0}개를 합쳤습니다.', list.length));
 }
 // ---- text ↔ table
 const blocks = ed => { const r = ed.range() || ed.savedRange; return r ? Array.from(ed.ed.children).filter(b => r.intersectsNode(b) && (r.collapsed ? b.contains(r.startContainer) : !(r.endOffset === 0 && b.contains(r.endContainer) && !b.contains(r.startContainer)))) : []; };
 const SEP = [['\t', WT('탭'), /\t+/], ['|', WT('세로줄 |'), /\s*\|\s*/], [',', WT('쉼표'), /\s*,\s*/], [';', WT('쌍반점 ;'), /\s*;\s*/], ['  ', WT('빈칸 두 개 이상'), /[ \u00a0]{2,}/], [' ', WT('빈칸'), /\s+/]];
 function linesOf(list) { return list.flatMap(b => { if (/^(UL|OL)$/.test(b.tagName)) return Array.from(b.children); const t = b.cloneNode(true); t.querySelectorAll('br').forEach(x => x.replaceWith('\n')); return t.textContent.split('\n').map(s => ({ textContent: s })); }).map(x => x.textContent.replace(/\u200b/g, '')).filter(s => s.trim()); }
 const guess = lines => { let best = SEP[0], top = -1; SEP.forEach((s, i) => { const n = lines.map(l => l.trim().split(s[2]).length), min = Math.min(...n), same = n.filter(x => x === n[0]).length / n.length, p = (min > 1 ? 2 : 0) + same - i * .05; if (min > 1 && p > top) { top = p; best = s; } }); return best; };
 async function toTable(ed) {
  const list = blocks(ed).filter(b => /^(P|H\d|UL|OL|PRE|BLOCKQUOTE)$/.test(b.tagName)), lines = linesOf(list); if (!lines.length) { snackbar(WT('표로 바꿀 문단을 먼저 선택해 주세요.')); return; }
  const g = guess(lines), sep = h('select', null, SEP.map(s => h('option', { value: s[0], text: s[1], selected: s === g || null }))), head = h('input', { type: 'checkbox', checked: lines.length > 1 || null }), view = h('div.dj-view');
  const cut = () => { const re = SEP.find(s => s[0] === sep.value)[2], rows = lines.map(l => l.trim().replace(sep.value === '|' ? /^\||\|$/g : /^$/, '').split(re)); const n = Math.min(30, rows.reduce((m, r) => Math.max(m, r.length), 1)); return rows.map(r => Array.from({ length: n }, (_, i) => (i === n - 1 ? r.slice(i).join(' ') : r[i] || '').trim())); };
  const html = rows => '<table><tbody>' + rows.map((r, i) => '<tr>' + r.map(c => '<td' + (head.checked && !i ? ' style="background:' + root.WPaper.INK.head + '"' : '') + '><p>' + (c ? head.checked && !i ? '<b>' + esc(c) + '</b>' : esc(c) : '<br>') + '</p></td>').join('') + '</tr>').join('') + '</tbody></table>';
  const draw = () => { view.innerHTML = html(cut().slice(0, 5)); }; [sep, head].forEach(e => e.addEventListener('change', draw)); draw();
  const ok = await dialog({ title: WT('글을 표로 바꾸기'), body: h('div.stack', null, h('div.field', null, h('label', { text: WT('칸을 나누는 기준') }), sep), h('div.sh-checks', null, h('label', null, head, h('span', { text: WT('첫 줄을 제목 줄로') }))), view), actions: [{ label: WT('취소'), value: false }, { label: WT('바꾸기'), value: true, default: true }] });
  if (!ok) return; ed.snapshot(); const t = document.createElement('div'); t.innerHTML = html(cut()); const node = t.firstElementChild; list[0].before(node); list.forEach(b => b.remove()); if (!node.nextElementSibling || node.nextElementSibling.tagName === 'TABLE') node.after(h('p', { html: '<br>' })); ed.snapshot(); ed.dirty();
 }
 async function toText(ed) {
  const cell = ed.cellAt(), t = cell && cell.closest('table'); if (!t) { snackbar(WT('표 안에 커서를 두세요.')); return; }
  const sep = h('select', null, [['\t', WT('탭')], [', ', WT('쉼표')], [' | ', WT('세로줄 |')], ['p', WT('칸마다 새 문단')]].map(([v, l]) => h('option', { value: v, text: l })));
  const ok = await dialog({ title: WT('표를 글로 바꾸기'), size: 'narrow', body: h('div.field', null, h('label', { text: WT('칸 사이에 넣을 것') }), sep), actions: [{ label: WT('취소'), value: false }, { label: WT('바꾸기'), value: true, default: true }] }); if (!ok) return;
  ed.snapshot(); const out = [], kids = c => Array.from(c.childNodes).some(n => n.nodeType === 1 && /^(P|H\d|UL|OL|TABLE|BLOCKQUOTE|PRE|DIV)$/.test(n.tagName));
  for (const r of t.rows) { if (sep.value === 'p') { for (const c of r.cells) { if (kids(c)) out.push(...Array.from(c.childNodes).filter(n => n.nodeType === 1 || n.nodeValue.trim())); else { const p = h('p'); p.append(...c.childNodes); out.push(p); } } }
   else { const p = h('p'); Array.from(r.cells).forEach((c, i) => { if (i) p.append(sep.value); const bs = kids(c) ? Array.from(c.children) : [c]; bs.forEach((b, j) => { if (j) p.append(' '); if (/^(UL|OL|TABLE)$/.test(b.tagName)) p.append(b.textContent); else p.append(...Array.from(b.childNodes).filter(n => n.nodeName !== 'BR')); }); }); if (!p.textContent.trim() && !p.querySelector('img')) p.innerHTML = '<br>'; out.push(p); } }
  t.replaceWith(...out); const p = out[0]; if (p && p.nodeType === 1) { const r = document.createRange(); r.selectNodeContents(p); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } ed.tidy(); ed.snapshot(); ed.dirty();
 }
 root.WDocJoin = { open, join, toTable, toText };
})(window);
