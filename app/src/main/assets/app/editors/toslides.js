// Turns a document into slides: headings become slide titles, paragraphs and lists become points, tables and images get their own place.
(function (root) {
 'use strict';
 const { h, dialog } = root.WUI;
 const uid = () => 'i' + Math.random().toString(36).slice(2, 9);
 const esc = s => root.WXml.escHtml(s);
 const clean = s => s.replace(/[\s\u00a0]+/g, ' ').trim();
 const LINES = 9, PER_LINE = 38, ROWS = 8;

 // the first sentence of a long paragraph, for the slide; the whole text goes to the notes
 function brief(t) {
  if (t.length <= 90) return t;
  const m = /^.{12,110}?[.!?。](?=\s|$)/.exec(t);
  return m ? m[0] : t.slice(0, 86).replace(/\s\S*$/, '') + '…';
 }
 function parse(html) {
  const t = document.createElement('div'); t.innerHTML = html;
  t.querySelectorAll('.ws-del, sup.ws-fn, nav.ws-toc, a.ws-bm').forEach(x => x.remove());
  const out = [];
  const text = el => { const c = el.cloneNode(true); c.querySelectorAll('ul, ol, br').forEach(x => x.replaceWith(' ')); return clean(c.textContent); };
  const walk = el => {
   for (const n of el.childNodes) {
    if (n.nodeType === 3) { if (clean(n.nodeValue)) out.push({ k: 'p', t: clean(n.nodeValue) }); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.tagName;
    const imgs = () => { n.querySelectorAll('img').forEach(i => out.push({ k: 'img', src: i.getAttribute('src') })); };
    if (/^H[1-6]$/.test(tag)) { if (text(n)) out.push({ k: 'h', lv: +tag[1], t: text(n) }); imgs(); }
    else if (tag === 'P' || tag === 'PRE') { imgs(); const s = text(n); if (s) out.push({ k: n.classList.contains('title') ? 'title' : n.classList.contains('subtitle') ? 'sub' : 'p', t: s }); }
    else if (tag === 'UL' || tag === 'OL') { const li = (list, lv) => { for (const x of list.children) { if (x.tagName === 'LI') { const s = text(x); if (s) out.push({ k: 'li', lv, t: s }); x.querySelectorAll(':scope > ul, :scope > ol').forEach(u => li(u, lv + 1)); } else if (/^[UO]L$/.test(x.tagName)) li(x, lv + 1); } }; li(n, 0); }
    else if (tag === 'TABLE') out.push({ k: 'table', rows: Array.from(n.rows).map(r => Array.from(r.cells).map(c => text(c))) });
    else if (tag === 'IMG') out.push({ k: 'img', src: n.getAttribute('src') });
    else if (tag === 'HR') { if (n.classList.contains('page-break')) out.push({ k: 'break' }); }
    else if (n.querySelector('p, h1, h2, h3, h4, ul, ol, table, img, div')) walk(n);
    else if (text(n)) out.push({ k: 'p', t: text(n) });
   }
  };
  walk(t);
  return out;
 }
 // → [{ title, points:[{ t, lv, b }], notes:[], tables:[], images:[], cover }]
 function outline(html, name, opts) {
  const parts = parse(html), heads = parts.filter(x => x.k === 'h');
  const top = heads.length ? Math.min(...heads.map(x => x.lv)) : 0;
  // one heading at the highest level that opens the document is its title
  const lead = parts[0] && parts[0].k === 'h' && parts[0].lv === top && heads.filter(x => x.lv === top).length === 1 && heads.length > 1;
  const split = (lead ? Math.min(...heads.slice(1).map(x => x.lv)) : top) + (heads.filter(x => x.lv === top).length < 3 && !lead ? 1 : 0);
  const cover = { cover: true, title: name, sub: '', points: [], notes: [], tables: [], images: [] };
  const slides = [cover]; let cur = null;
  const start = title => { cur = { title, points: [], notes: [], tables: [], images: [] }; slides.push(cur); return cur; };
  parts.forEach((x, i) => {
   if (x.k === 'title') { cover.title = x.t; return; }
   if (x.k === 'sub' && !cur) { cover.sub = x.t; return; }
   if (x.k === 'h' && i === 0 && lead) { cover.title = x.t; return; }
   if (x.k === 'h' && x.lv <= split) { start(x.t); return; }
   if (x.k === 'break') { if (!heads.length) cur = null; return; }
   if (!cur) {
    if (x.k === 'p' && !cover.sub && x.t.length <= 60 && slides.length === 1 && heads.length) { cover.sub = x.t; return; }
    start(heads.length ? WT('개요') : cover.title);
   }
   if (x.k === 'h') cur.points.push({ t: x.t, lv: 0, b: true });
   else if (x.k === 'table') { if (x.rows.length) cur.tables.push(x.rows); }
   else if (x.k === 'img') { if (/^(data:|blob:)/.test(x.src || '')) cur.images.push(x.src); }
   else { const s = opts.brief ? brief(x.t) : x.t; cur.points.push({ t: s, lv: Math.min(2, x.lv || 0) }); if (s !== x.t) cur.notes.push(x.t); }
  });
  return slides;
 }
 const size = src => new Promise(res => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth || 4, h: im.naturalHeight || 3 }); im.onerror = () => res(null); im.src = src; });
 async function convert(model, name, opts) {
  opts = Object.assign({ brief: true, theme: null }, opts || {});
  const th = opts.theme || { bg: 'FFFFFF', fg: '1D1B20', accent: '6750A4', sub: '49454F' };
  const W = 960, H = 540, M = 64, slides = [];
  const text = (x, y, w, hh, html, more) => Object.assign({ id: uid(), type: 'text', x, y, w, h: hh, html }, more || {});
  const run = (t, pt, color, b) => '<span style="font-size:' + pt + 'pt;color:#' + color + '">' + (b ? '<b>' + esc(t) + '</b>' : esc(t)) + '</span>';
  const page = (title, items, notes) => slides.push({ id: uid(), bg: th.bg, notes: notes || '', transition: '', items: [text(M, 36, W - 2 * M, 70, '<p>' + run(title, title.length > 28 ? 24 : 30, th.fg, true) + '</p>', { valign: 'middle' }), { id: uid(), type: 'shape', shape: 'rect', x: M + 10, y: 108, w: 56, h: 5, fill: th.accent, stroke: '' }].concat(items) });
  const bullets = list => {
   let out = '', lv = -1;
   for (const p of list) {
    if (lv < 0 && p.lv > 0) p.lv = 0;
    const to = Math.min(p.lv, lv + 1);
    while (lv < to) { out += '<ul>'; lv++; } while (lv > to) { out += '</ul>'; lv--; }
    out += '<li>' + run(p.t, p.lv ? 16 : 19, p.lv ? th.sub : th.fg, p.b) + '</li>';
   }
   while (lv-- >= 0) out += '</ul>';
   return out;
  };
  const cost = (p, per) => Math.max(1, Math.ceil(p.t.length / per));
  for (const s of outline(model.html, name, opts)) {
   if (s.cover) {
    slides.push({ id: uid(), bg: th.bg, notes: '', transition: '', items: [{ id: uid(), type: 'shape', shape: 'rect', x: M + 10, y: 176, w: 72, h: 7, fill: th.accent, stroke: '' }, text(M, 196, W - 2 * M, 120, '<p>' + run(s.title, s.title.length > 24 ? 32 : 40, th.fg, true) + '</p>', { valign: 'middle' })].concat(s.sub ? [text(M, 322, W - 2 * M, 56, '<p>' + run(s.sub, 18, th.sub) + '</p>')] : []) });
    continue;
   }
   let first = true, notes = s.notes.join('\n');
   const title = () => { const t = first ? s.title : WT('{0} (계속)', s.title); first = false; return t; };
   const push = items => { page(title(), items, notes); notes = ''; };
   const pics = []; for (const src of s.images) { const d = await size(src); if (d) pics.push({ src, d }); }
   const place = (p, x, y, w, hh) => { const k = Math.min(w / p.d.w, hh / p.d.h, 2); const iw = Math.round(p.d.w * k), ih = Math.round(p.d.h * k); return { id: uid(), type: 'image', src: p.src, x: Math.round(x + (w - iw) / 2), y: Math.round(y + (hh - ih) / 2), w: iw, h: ih }; };
   // points, as many as fit; a picture shares the first page
   let rest = s.points.slice();
   while (rest.length) {
    const pic = pics.shift(), per = pic ? PER_LINE * .52 : PER_LINE, take = [];
    let used = 0;
    while (rest.length && (!take.length || used + cost(rest[0], per) <= LINES)) { used += cost(rest[0], per); take.push(rest.shift()); }
    // a sub-heading must not end a slide
    if (rest.length && take.length > 1 && take[take.length - 1].b) rest.unshift(take.pop());
    push([text(M, 132, pic ? 450 : W - 2 * M, 360, bullets(take))].concat(pic ? [place(pic, 540, 132, W - M - 540, 350)] : []));
   }
   pics.forEach(p => push([place(p, M, 130, W - 2 * M, 370)]));
   for (const rows of s.tables) {
    const head = rows[0], width = Math.max(...rows.map(r => r.length)), body = rows.slice(1);
    for (let i = 0; i === 0 || i < body.length; i += ROWS) {
     const part = [head].concat(body.slice(i, i + ROWS));
     push([{ id: uid(), type: 'table', x: M, y: 136, w: W - 2 * M, h: Math.min(370, part.length * 41), rows: part.map((r, ri) => Array.from({ length: width }, (_, c) => ({ html: '<p>' + (ri ? esc(r[c] || '') : '<b>' + esc(r[c] || '') + '</b>') + '</p>' }))) }]);
    }
   }
   if (first) push([]);
  }
  return { kind: 'slides', size: { w: W, h: H }, theme: opts.theme ? Object.assign({}, opts.theme) : undefined, slides };
 }
 async function open(ed) {
  if (!ed.ed.textContent.trim()) { root.WUI.snackbar(WT('먼저 문서에 내용을 써 주세요.')); return; }
  const themes = root.WSlidesEditor.THEMES; let pick = 0;
  const grid = h('div.sl-themes');
  const cards = themes.map((t, i) => { const c = h('button.sl-theme-card', { type: 'button', 'aria-pressed': String(!i), style: { background: '#' + t.bg, color: '#' + t.fg, borderColor: i ? 'transparent' : '#' + t.accent } }, h('span.dot', { style: { background: '#' + t.accent } }), h('span', { text: t.name })); c.onclick = () => { pick = i; cards.forEach((x, k) => { x.style.borderColor = k === i ? '#' + themes[k].accent : 'transparent'; x.setAttribute('aria-pressed', String(k === i)); }); }; grid.append(c); return c; });
  const sw = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': 'true', 'aria-label': WT('긴 문단은 첫 문장만') });
  sw.onclick = () => sw.setAttribute('aria-checked', String(sw.getAttribute('aria-checked') !== 'true'));
  const model = ed.getModel(), name = ed.ctx.doc.name;
  const count = outline(model.html, name, { brief: true }).length;
  const ok = await dialog({ title: WT('프레젠테이션으로 만들기'), body: h('div.stack', null, h('p.t-body-m', { text: WT('제목 스타일을 쓴 단락마다 슬라이드를 만듭니다. 이 문서는 표지를 포함해 {0}장 이상이 됩니다.', count), style: { margin: 0 } }), grid, h('div.row', null, h('span', { text: WT('긴 문단은 첫 문장만 넣고 전문은 노트에') }), sw)), actions: [{ label: WT('취소'), value: false }, { label: WT('만들기'), value: true, default: true }] });
  if (!ok) return;
  const out = await convert(model, name, { theme: themes[pick], brief: sw.getAttribute('aria-checked') === 'true' });
  ed.ctx.app.newDocument({ kind: 'slides', name, make: () => out });
 }
 root.WToSlides = { open, convert, outline };
})(window);
