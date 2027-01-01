// Changes the look of a whole document at once: title, headings, body and table headers.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI;
 // heads: [size, bold, colour is the accent?] for title, subtitle, h1 … h4
 const LOOKS = [
  { id: 'plain', label: WT('기본'), font: '맑은 고딕', size: 11, line: 1.5, color: '1F1F1F', heads: [[26, 0, 0], [15, 0, 0], [20, 0, 0], [16, 0, 0], [14, 0, 0], [12, 0, 0]] },
  { id: 'report', label: WT('보고서'), font: '맑은 고딕', size: 11, line: 1.6, color: '1F4E79', heads: [[24, 1, 1], [14, 0, 0], [17, 1, 1], [14, 1, 1], [12, 1, 0], [11, 1, 0]] },
  { id: 'office', label: WT('공문'), font: '바탕', size: 12, line: 1.6, color: '000000', heads: [[20, 1, 0], [14, 0, 0], [16, 1, 0], [14, 1, 0], [13, 1, 0], [12, 1, 0]] },
  { id: 'essay', label: WT('논문'), font: '바탕', size: 10, line: 1.8, color: '000000', heads: [[18, 1, 0], [12, 0, 0], [14, 1, 0], [12, 1, 0], [11, 1, 0], [10, 1, 0]] },
  { id: 'notice', label: WT('안내문'), font: '돋움', size: 12, line: 1.7, color: '146C43', heads: [[28, 1, 1], [16, 0, 0], [20, 1, 1], [16, 1, 1], [14, 1, 0], [12, 1, 0]] }
 ];
 const COLORS = ['1F1F1F', '1F4E79', '146C43', '7B2D26', '5B3E96', '8A5A00'], FONTS = ['맑은 고딕', '나눔고딕', '바탕', '돋움', '굴림'];
 const BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li', INNER = 'p, h1, h2, h3, h4, h5, h6, ul, ol, table, div, blockquote, nav, pre, hr';
 const role = el => el.matches('p.title') ? 0 : el.matches('p.subtitle') ? 1 : /^H[1-6]$/.test(el.tagName) ? Math.min(5, +el.tagName[1] + 1) : -1;
 const pt = v => { const m = /^([\d.]+)(pt|px)$/.exec(v || ''); return m ? m[2] === 'px' ? m[1] * .75 : +m[1] : 0; };
 function* texts(el) { const w = document.createTreeWalker(el, 4); while (w.nextNode()) yield w.currentNode; }
 const own = (n, box) => { for (let e = n.parentElement; e && e !== box; e = e.parentElement) if (e.style && pt(e.style.fontSize)) return pt(e.style.fontSize); return 0; };
 function targets(box) { return Array.from(box.querySelectorAll(BLOCKS)).filter(el => !el.closest('nav, pre') && el.textContent.trim()); }
 // the size most of the body text has now; sizes that differ from it keep their proportion
 function bodySize(box) {
  const n = {}; for (const el of targets(box)) if (role(el) < 0) for (const t of texts(el)) { if (t.parentElement.closest(BLOCKS) !== el) continue; const s = own(t, el) || 11; n[s] = (n[s] || 0) + t.data.trim().length; }
  const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0]; return best ? +best[0] : 11;
 }
 function bare(el) { if (!el.getAttribute('style')) el.removeAttribute('style'); if ((el.tagName === 'SPAN' || el.tagName === 'FONT') && !el.attributes.length) el.replaceWith(...el.childNodes); }
 function apply(box, o) {
  const was = bodySize(box), k = o.size / was;
  for (const el of targets(box)) {
   const r = role(el), hd = r >= 0 ? o.heads[r] : null, size = hd ? Math.round(hd[0] * o.size / o.base * 2) / 2 : o.size;
   // spans of this block only: a list item also holds the items below it
   for (const s of Array.from(el.querySelectorAll('span, font, b, strong')).filter(x => x.closest(BLOCKS) === el && !x.closest('.ws-eq'))) {
    if (hd && /^(B|STRONG)$/.test(s.tagName)) { s.replaceWith(...s.childNodes); continue; }
    if (s.style.fontFamily) s.style.removeProperty('font-family');
    if (pt(s.style.fontSize)) { const n = Math.round(pt(s.style.fontSize) * k * 2) / 2; if (hd || Math.abs(n - o.size) < .3) s.style.removeProperty('font-size'); else s.style.fontSize = n + 'pt'; }
    if (hd) { s.style.removeProperty('color'); s.style.removeProperty('font-weight'); }
    s.removeAttribute('face'); if (hd) s.removeAttribute('color'); bare(s);
   }
   let part = [];
   const wrap = () => { if (part.some(n => n.textContent.trim())) { const css = 'font-family:"' + o.font + '";font-size:' + size + 'pt' + (hd ? ';color:#' + (hd[2] ? o.color : r === 1 ? '5F6368' : '1F1F1F') : ''), w = h('span', { style: css }), top = hd && hd[1] ? h('b', null, w) : w; part[0].before(top); w.append(...part); } part = []; };
   for (const n of Array.from(el.childNodes)) if (n.nodeType === 1 && n.matches(INNER)) wrap(); else if (n.nodeType === 1 && n.matches('a.ws-bm') && !part.length) continue; else part.push(n);
   wrap();
   if (hd) { el.style.lineHeight = '1.3'; el.style.marginTop = [0, 0, 18, 14, 12, 10][r] + 'pt'; el.style.marginBottom = [6, 14, 6, 5, 4, 4][r] + 'pt'; }
   else if (!el.closest('td, th')) el.style.lineHeight = String(o.line);
  }
  if (o.tables) for (const t of box.querySelectorAll('table')) {
   if (t.closest('nav') || t.rows.length < 2 || t.rows[0].cells.length < 2) continue;
   for (const c of t.rows[0].cells) {
    c.style.backgroundColor = o.tint;
    for (const p of c.querySelectorAll('p').length ? c.querySelectorAll('p') : [c]) if (p.textContent.trim() && !p.querySelector('b, strong')) { const b = h('b'); b.append(...p.childNodes); p.append(b); }
   }
  }
 }
 const tint = c => '#' + [0, 2, 4].map(i => Math.round(255 - (255 - parseInt(c.substr(i, 2), 16)) * .14).toString(16).padStart(2, '0')).join('');
 async function open(ed) {
  if (!targets(ed.ed).length) { snackbar(WT('글을 먼저 쓴 다음 문서 모양을 골라 주세요.')); return; }
  let look = LOOKS[1], color = look.color;
  const font = h('select', null, FONTS.map(f => h('option', { value: f, text: f }))), size = h('select', null, [9, 10, 11, 12, 13, 14].map(n => h('option', { value: String(n), text: n + 'pt' }))), tables = h('input', { type: 'checkbox', checked: true });
  const page = h('div.dc-edit'), box = h('div.lk-view', { 'aria-label': WT('미리보기') }, page), first = Array.from(ed.stripped().children).filter(x => !x.matches('nav, hr') && x.textContent.trim());
  // the preview shows a stretch that has a heading, some text and a table if there is one
  const some = first.slice(0, 9), tb = first.find(x => x.matches('table')); if (tb && !some.includes(tb)) some.push(tb);
  const opts = () => ({ font: font.value, size: +size.value, base: look.size, line: look.line, color, heads: look.heads, tables: tables.checked, tint: tint(color) });
  const sets = LOOKS.map(l => h('button.lk-set', { type: 'button', text: l.label, onclick: () => { look = l; color = l.color; font.value = l.font; size.value = String(l.size); draw(); } }));
  const dots = COLORS.map(c => h('button.lk-dot', { type: 'button', 'aria-label': WT('강조 색 #{0}', c), style: { background: '#' + c }, onclick: () => { color = c; draw(); } }));
  const draw = () => {
   sets.forEach((b, i) => b.setAttribute('aria-pressed', String(LOOKS[i] === look))); dots.forEach((b, i) => b.setAttribute('aria-pressed', String(COLORS[i] === color || COLORS[i] === '1F1F1F' && color === '000000')));
   page.replaceChildren(...some.map(x => x.cloneNode(true))); apply(page, opts());
  };
  [font, size, tables].forEach(x => x.addEventListener('change', draw)); font.value = look.font; size.value = String(look.size); draw();
  const ok = await dialog({ title: WT('문서 모양'), size: 'wide', body: h('div.lk-body', null, h('div.stack', null, h('div.lk-sets', null, sets), h('div.field', null, h('label', { text: WT('글꼴') }), font), h('div.field', null, h('label', { text: WT('본문 크기') }), size), h('div', null, h('div.t-label-l', { text: WT('제목과 표 색'), style: { marginBottom: '8px' } }), h('div.lk-dots', null, dots)), h('div.sh-checks', null, h('label', null, tables, h('span', { text: WT('표 첫 줄 강조하기') })))), box),
   actions: [{ label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }] });
  if (!ok) return;
  const sel = ed.saveSel(); apply(ed.ed, opts()); ed.loadSel(sel); ed.dirty(); ed.snapshot(); ed.paginate(); ed.syncToolbar();
  snackbar(WT('문서 모양을 바꿨습니다.'));
 }
 root.WDocLook = { open, apply, LOOKS, tint };
})(window);
