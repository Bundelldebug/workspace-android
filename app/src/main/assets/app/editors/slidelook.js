// Fonts and colours used across all slides, with one-step replacement everywhere.
(function (root) {
 'use strict';
 const { h, button, menu, snackbar } = root.WUI, FONTS = ['맑은 고딕', '나눔고딕', '바탕', '돋움', '굴림', '궁서', 'Arial', 'Calibri', 'Georgia', 'Times New Roman', 'Verdana'], BASE = '맑은 고딕';
 const hex = c => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || ''); return m ? [m[1], m[2], m[3]].map(v => (+v).toString(16).padStart(2, '0')).join('').toUpperCase() : ''; }, HEX = /^[0-9a-f]{6}$/i, first = f => String(f || '').split(',')[0].replace(/["']/g, '').trim();
 const holders = s => s.items.flatMap(it => it.type === 'table' ? (it.rows || []).flatMap(r => r.filter(c => c && c.html)) : it.html ? [it] : []);
 const dom = html => { const t = document.createElement('div'); t.innerHTML = html; return t; }, words = (t, fn) => { const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT), l = []; let n; while ((n = w.nextNode())) if (n.nodeValue.trim()) l.push(n); l.forEach(fn); };
 const own = (n, t, key) => { for (let e = n.parentElement; e && e !== t; e = e.parentElement) if (e.style[key]) return e; return null; };
 function collect(ed) {
  const fonts = new Map(), colors = new Map(), add = (m, k, n) => m.set(k, (m.get(k) || 0) + n), col = c => { if (HEX.test(c || '')) add(colors, c.toUpperCase(), 1); };
  for (const s of ed.slides) {
   if (!s.bgImage) col(s.bg || 'FFFFFF'); for (const it of s.items) { col(it.fill); if (it.stroke) col(it.stroke); for (const r of it.type === 'table' ? it.rows || [] : []) for (const c of r) if (c) col(c.bg); }
   for (const x of holders(s)) { const t = dom(x.html); words(t, n => { const f = own(n, t, 'fontFamily'); add(fonts, f ? first(f.style.fontFamily) : BASE, n.nodeValue.trim().length); }); t.querySelectorAll('[style]').forEach(e => { for (const k of ['color', 'backgroundColor']) { const c = hex(e.style[k]); if (c) add(colors, c, 1); } }); }
  }
  const down = m => Array.from(m).sort((a, b) => b[1] - a[1]); return { fonts: down(fonts), colors: down(colors) };
 }
 // from = null changes every font
 function setFont(ed, from, to) { let n = 0; const q = '"' + to + '"'; for (const s of ed.slides) for (const x of holders(s)) { const t = dom(x.html); let hit = 0; words(t, w => { const f = own(w, t, 'fontFamily'), cur = f ? first(f.style.fontFamily) : BASE; if (from != null && cur !== from || cur === to) return; hit++; const p = w.parentElement; if (p.tagName === 'SPAN' && p.childNodes.length === 1) p.style.fontFamily = q; else { const sp = document.createElement('span'); sp.style.fontFamily = q; w.replaceWith(sp); sp.append(w); } }); if (hit) { x.html = t.innerHTML; n += hit; } } return n; }
 function setColor(ed, from, to) {
  let n = 0; from = from.toUpperCase(); to = to.replace('#', '').toUpperCase(); const sw = (o, k, d) => { if (String(o[k] || d || '').toUpperCase() === from) { o[k] = to; n++; } };
  for (const s of ed.slides) { if (!s.bgImage) sw(s, 'bg', 'FFFFFF'); for (const it of s.items) { sw(it, 'fill'); sw(it, 'stroke'); for (const r of it.type === 'table' ? it.rows || [] : []) for (const c of r) if (c) sw(c, 'bg'); } for (const x of holders(s)) { const t = dom(x.html); let hit = 0; t.querySelectorAll('[style]').forEach(e => { for (const k of ['color', 'backgroundColor']) if (hex(e.style[k]) === from) { e.style[k] = '#' + to; hit++; } }); if (hit) { x.html = t.innerHTML; n += hit; } } } return n;
 }
 function open(ed) {
  ed.stopEdit(); const box = h('div.dc-proof'), done = (n, t) => { if (!n) { snackbar(WT('바꿀 곳이 없습니다.')); return; } ed.renderStrip(); ed.renderSlide(); ed.changed(true); render(); snackbar(WT('{0}곳의 {1} 바꿨습니다.', n, t), { action: WT('실행 취소'), onAction: () => { ed.undo(); render(); } }); };
  const pick = (e, from) => menu(e.currentTarget, FONTS.map(f => ({ label: f, style: 'font-family:"' + f + '"', check: f === from, run: () => { ed.stopEdit(); done(setFont(ed, from, f), WT('글꼴을')); } })));
  const render = () => {
   const q = collect(ed); box.innerHTML = ''; box.append(h('h4.ds-head', { text: WT('글꼴') })); if (!q.fonts.length) box.append(h('p.t-body-m.muted', { text: WT('글이 없습니다.') }));
   q.fonts.forEach(([f, n]) => box.append(h('div.sk-row', null, h('span.nm', { text: f, style: { fontFamily: '"' + f + '"' } }), h('span.t-body-s.muted', { text: WT('{0}자', n.toLocaleString()) }), button(WT('바꾸기'), { kind: 'tonal xs', onclick: e => pick(e, f) })))); if (q.fonts.length > 1) box.append(button(WT('모두 한 글꼴로'), { kind: 'filled xs', onclick: e => pick(e, null) }));
   box.append(h('h4.ds-head', { text: WT('색') })); q.colors.slice(0, 40).forEach(([c, n]) => { const i = h('input', { type: 'color', value: '#' + c.toLowerCase(), 'aria-label': WT('#{0} 바꾸기', c), onchange: () => { ed.stopEdit(); done(setColor(ed, c, i.value), WT('색을')); } }); box.append(h('label.sk-row', null, i, h('span.nm.tabular', { text: '#' + c }), h('span.t-body-s.muted', { text: WT('{0}곳', n) }))); });
   box.append(h('p.t-body-s.muted', { text: WT('색을 누르면 모든 슬라이드에서 그 색을 한꺼번에 바꿉니다. 차트와 그림 속 색은 바뀌지 않습니다.') }));
  };
  render(); ed.panel(WT('글꼴 · 색 바꾸기'), box);
 }
 root.WSlideLook = { open, collect, setFont, setColor };
})(window);
