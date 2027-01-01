// Makes slides from a typed or pasted outline: a line is a title, the indented or bulleted lines under it are its points.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, uid = () => Math.random().toString(36).slice(2, 9), esc = s => root.WXml.escHtml(s), SIZE = [20, 18, 16];
 function parse(text) {
  const out = []; let cur = null, base = null;
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
   if (!raw.trim()) continue; const line = raw.replace(/\t/g, '    ').replace(/\u00a0/g, ' '), pad = /^ */.exec(line)[0].length, body = line.trim(), note = /^>\s*(.+)/.exec(body), md = /^(#{1,6})\s+(.+)/.exec(body), b = /^(?:[-*•·◦▪○●■□–]\s+)(.+)/.exec(body);
   if (note && cur) { cur.notes.push(note[1]); continue; } if (md && md[1].length <= 2 || !md && !b && !pad || !cur) { out.push(cur = { title: md ? md[2] : b ? b[1] : body, points: [], notes: [] }); base = null; continue; }
   if (base == null || pad < base) base = pad; const t = md ? md[2] : b ? b[1] : body; cur.points.push({ t, pad });
  }
  // indents of one slide become levels 0, 1, 2
  for (const s of out) { const stack = []; for (const p of s.points) { while (stack.length && stack[stack.length - 1] > p.pad) stack.pop(); if (!stack.length || stack[stack.length - 1] < p.pad) stack.push(p.pad); p.lv = Math.min(2, stack.length - 1); delete p.pad; } } return out;
 }
 function list(points) { let html = '', d = -1; for (const p of points) { const lv = Math.min(p.lv, d + 1); if (lv > d) { html += '<ul>'; d = lv; } else { while (d > lv) { html += '</li></ul>'; d--; } html += '</li>'; } html += '<li><span style="font-size:' + SIZE[lv] + 'pt">' + esc(p.t) + '</span>'; } while (d >= 0) { html += '</li></ul>'; d--; } return html; }
 function build(ed, data, o) {
  const out = [], src = ed.slide || {}, put = (html, t) => html.replace('></span>', '>' + esc(t) + '</span>'), mk = (items, notes) => { const s = { id: uid(), bg: src.bg || 'FFFFFF', notes: notes || '', items }; if (src.bgImage) s.bgImage = src.bgImage; return s; };
  data.forEach((d, i) => {
   if (i === 0 && o.cover) { const l = ed.layout('title'); l[0].html = put(l[0].html, d.title); if (d.points.length) l[1].html = d.points.map(p => put('<p style="text-align:center"><span style="font-size:20pt;color:' + root.WPaper.INK.sub + '"></span></p>', p.t)).join(''); out.push(mk(l, d.notes.join('\n'))); return; }
   const l = ed.layout(d.points.length ? 'body' : o.section ? 'section' : 'titleOnly'); l[0].html = put(l[0].html, d.title); if (!d.points.length) { out.push(mk(l.slice(0, 1), d.notes.join('\n'))); return; }
   l[1].html = list(d.points); const s = mk(l, d.notes.join('\n')), us = root.WSlideSplit.units(l[1].html); out.push(...(o.split ? root.WSlideSplit.split(s, l[1], root.WSlideSplit.fit(l[1], us), { mark: true }) : [s]));
  }); return out;
 }
 async function open(ed) {
  ed.stopEdit(); const tick = (l, on) => { const x = h('input', { type: 'checkbox', checked: on }); return [x, h('label', null, x, h('span', { text: l }))]; }, blank = ed.slides.length === 1 && !ed.slides[0].items.some(i => i.type !== 'text' || String(i.html || '').replace(/<[^>]+>|&nbsp;|\s/g, '')), ta = h('textarea', { rows: '11', placeholder: WT('올해 계획\n- 새 제품 내기\n  - 3월 시험판\n- 고객 만나기\n> 발표할 때 할 말\n\n예산\n- 인건비'), 'aria-label': WT('개요') }), [cover, coverL] = tick(WT('첫 줄은 표지로'), blank), [split, splitL] = tick(WT('넘치는 글은 다음 슬라이드로 나누기'), true), info = h('div.sr-info', { role: 'status' }), view = h('div.ol-view');
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.ctrlKey) { e.stopPropagation(); const v = ta.value, a = ta.selectionStart, m = /^(\s*(?:[-*•]\s+)?)(.*)$/.exec(v.slice(v.lastIndexOf('\n', a - 1) + 1, a)); if (m && m[1] && !e.isComposing) { e.preventDefault(); if (m[2]) ta.setRangeText('\n' + m[1], a, ta.selectionEnd, 'end'); else ta.setRangeText('\n', a - m[1].length, ta.selectionEnd, 'end'); sync(); } } else if (e.key === 'Tab' && ta.value) { const v = ta.value, s = v.lastIndexOf('\n', ta.selectionStart - 1) + 1; if (e.shiftKey ? /^ {1,2}/.test(v.slice(s)) : true) { e.preventDefault(); e.stopPropagation(); const a = ta.selectionStart; if (e.shiftKey) { const k = /^ {1,2}/.exec(v.slice(s))[0].length; ta.setRangeText('', s, s + k, 'preserve'); } else { ta.setRangeText('  ', s, s, 'preserve'); ta.selectionStart = ta.selectionEnd = a + 2; } sync(); } } });
  let made = []; const sync = () => { const d = parse(ta.value); made = d.length ? build(ed, d, { cover: cover.checked, split: split.checked, section: false }) : []; info.textContent = made.length ? WT('슬라이드 {0}장이 됩니다.', made.length) : WT('한 줄이 제목, 그 아래 - 로 시작하거나 들여 쓴 줄이 본문입니다. > 로 시작하면 발표자 노트입니다.'); view.replaceChildren(...made.slice(0, 24).map(s => { const n = root.WSlidesView.node(s, ed.size, false), k = 132 / ed.size.w; Object.assign(n.style, { transform: 'scale(' + k + ')', transformOrigin: '0 0' }); return h('div.ol-pic', { style: { width: '132px', height: Math.round(ed.size.h * k) + 'px' } }, n); })); };
  [ta, cover, split].forEach(x => x.addEventListener('input', sync)); sync();
  const ok = await dialog({ title: WT('개요로 슬라이드 만들기'), body: h('div.stack', null, h('div.field', null, h('label', { text: WT('개요') }), ta), h('div.sh-checks', null, coverL, splitL), info, view), actions: [{ label: WT('취소'), value: false }, { label: WT('만들기'), value: true, default: true }] });
  if (!ok) return; sync(); if (!made.length) { snackbar(WT('개요를 적어 주세요.')); return; } if (blank) { ed.slides.splice(0, 1, ...made); ed.cur = 0; } else { ed.slides.splice(ed.cur + 1, 0, ...made); ed.cur++; } ed.selected.clear(); ed.renderStrip(); ed.renderSlide(); ed.changed(true); snackbar(WT('슬라이드 {0}장을 만들었습니다.', made.length), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WOutliner = { open, parse, build };
})(window);
