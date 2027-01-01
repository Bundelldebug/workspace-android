// Fits a document to a number of pages: spacing first, then margins, then the size of the letters. Nothing changes more than it has to.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, BL = 'p, h1, h2, h3, h4, h5, h6, li', r1 = v => Math.round(v * 10) / 10, half = v => Math.round(v * 2) / 2;
 function prepare(ed, o) {
  const box = ed.ed, blocks = [], text = [], seen = new Set();
  for (const el of box.querySelectorAll(BL)) { if (el.closest('nav, pre, .ws-eq')) continue; const s = getComputedStyle(el), f = parseFloat(s.fontSize), lh = parseFloat(s.lineHeight) / f, pushed = el.dataset.pg, top = pushed ? el.dataset.pgm || '' : el.style.marginTop; if (pushed) el.style.marginTop = top; blocks.push({ el, lh: lh || 1.5, style: { lineHeight: el.style.lineHeight, marginTop: top, marginBottom: el.style.marginBottom }, mt: parseFloat(getComputedStyle(el).marginTop) * .75, mb: parseFloat(s.marginBottom) * .75 }); }
  if (o.font) { const w = document.createTreeWalker(box, 4), all = []; while (w.nextNode()) all.push(w.currentNode); for (const t of all) { if (!t.data.trim() || t.parentElement.closest('nav, pre, .ws-eq, [contenteditable=false]') || !t.parentElement.closest(BL)) continue; let n = t; while (n.parentElement.matches('sup, sub')) n = n.parentElement; const p = n.parentElement; if (seen.has(p)) continue; const size = parseFloat(getComputedStyle(p).fontSize) * .75; if (p.tagName === 'SPAN' && p.style.fontSize) { seen.add(p); text.push({ el: p, size, was: p.style.fontSize }); } else { const s = h('span'); n.before(s); s.append(n); text.push({ el: s, size, made: true }); } } }
  return { blocks, text, margin: Object.assign({}, ed.page.margin) };
 }
 // t: 0 … 3 — one step each for spacing, margins and letters; dir -1 smaller, +1 bigger
 function set(ed, q, o, t, dir) {
  const part = i => Math.max(0, Math.min(1, t - i)), a = o.line ? part(0) : 0, b = o.margin ? part(1) : 0, c = o.font ? part(2) : 0;
  for (const x of q.blocks) { const to = dir < 0 ? Math.min(x.lh, 1.15) : Math.max(x.lh, 2.2), k = dir < 0 ? 1 - .7 * a : 1 + a, s = x.el.style; if (!a) { Object.assign(s, x.style); continue; } s.lineHeight = String(Math.round((x.lh + (to - x.lh) * a) * 100) / 100); s.marginTop = x.mt ? r1(x.mt * k) + 'pt' : x.style.marginTop; s.marginBottom = x.mb ? r1(x.mb * k) + 'pt' : x.style.marginBottom; }
  for (const m of ['top', 'bottom', 'left', 'right']) { const v = q.margin[m], to = dir < 0 ? Math.min(v, m === 'top' || m === 'bottom' ? 53 : 57) : Math.max(v, 132); ed.page.margin[m] = Math.round(v + (to - v) * b); }
  for (const x of q.text) { const n = dir < 0 ? Math.max(Math.min(8, x.size), half(x.size * (1 - .28 * c))) : half(x.size * (1 + .4 * c)); x.el.style.fontSize = c && Math.abs(n - x.size) > .2 ? n + 'pt' : x.made ? '' : x.was; }
  ed.applyPage(); ed.paginate(); return ed.pageCount;
 }
 function tidy(q) { for (const x of q.text) if (x.made && !x.el.style.fontSize) x.el.replaceWith(...x.el.childNodes); for (const x of q.blocks) if (!x.el.getAttribute('style')) x.el.removeAttribute('style'); }
 // returns { from, to, ok, best, font, line, margin }
 function fit(ed, want, o) {
  ed.paginate(); const from = ed.pageCount, dir = want < from ? -1 : 1, html = ed.serial(), page = JSON.parse(JSON.stringify(ed.page)); if (want === from) return { from, to: from, ok: true }; const q = prepare(ed, o), good = n => dir < 0 ? n <= want : n >= want, back = () => { ed.ed.innerHTML = html; ed.page = page; ed.applyPage(); ed.paginate(); }, steps = [];
  for (const [i, k] of ['line', 'margin', 'font'].entries()) if (o[k]) steps.push(i); let lo = 0, hi = 0, n = from; for (const i of steps) { n = set(ed, q, o, i + 1, dir); if (good(n)) { lo = i; hi = i + 1; break; } }
  if (!hi) { back(); return { from, to: from, ok: false, best: n }; }
  for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; if (good(set(ed, q, o, mid, dir))) hi = mid; else lo = mid; } n = set(ed, q, o, hi, dir); if (dir > 0 && n > want) { set(ed, q, o, lo, dir); if (ed.pageCount !== want) { back(); return { from, to: from, ok: false, best: n }; } n = ed.pageCount; }
  const main = l => { const m = new Map(); for (const [k, w] of l) m.set(k, (m.get(k) || 0) + w); const z = Array.from(m).sort((a, b) => b[1] - a[1])[0]; return z && z[0]; }, len = e => e.textContent.trim().length, out = { from, to: n, ok: true, font: q.text.length ? [main(q.text.map(x => [r1(x.size), len(x.el)])), main(q.text.map(x => [parseFloat(x.el.style.fontSize) || r1(x.size), len(x.el)]))] : null, line: [main(q.blocks.map(x => [Math.round(x.lh * 100) / 100, len(x.el)])), main(q.blocks.map(x => [parseFloat(x.el.style.lineHeight) || Math.round(x.lh * 100) / 100, len(x.el)]))], margin: [q.margin.left, ed.page.margin.left] };
  tidy(q); ed.paginate(); return out;
 }
 async function open(ed) {
  if (!ed.paged) { snackbar(WT('‘페이지로 나누어 보기’를 켠 뒤에 쓸 수 있습니다.')); return; } if (ed.page.cols > 1) { snackbar(WT('다단 문서의 쪽 수는 맞출 수 없습니다.')); return; } ed.paginate(); const now = ed.pageCount, goal = h('input', { type: 'number', min: 1, max: 999, value: Math.max(1, now - 1) }), T = (t, on) => { const i = h('input', { type: 'checkbox' }); i.checked = on; return { i, el: h('label', null, i, h('span', { text: t })) }; }, line = T(WT('줄과 문단 간격'), true), margin = T(WT('쪽 여백'), true), font = T(WT('글자 크기'), true);
  const ok = await dialog({ title: WT('쪽 수 맞추기'), size: 'narrow', body: h('div.stack', null, h('p.t-body-m', { style: { margin: 0 }, text: WT('지금 {0}쪽입니다. 간격, 여백, 글자 크기 순서로 필요한 만큼만 바꿉니다. 글자는 8pt보다 작아지지 않습니다.', now) }), h('div.field', null, h('label', { text: WT('맞출 쪽 수') }), goal), h('div.sh-checks', { style: { display: 'grid', gap: '4px' } }, line.el, margin.el, font.el)), actions: [{ label: WT('취소'), value: false }, { label: WT('맞추기'), value: true, default: true }] }); if (!ok) return;
  const want = Math.round(+goal.value); if (!(want >= 1 && want <= 999)) { snackbar(WT('맞출 쪽 수를 적어 주세요.')); return; } if (want === now) { snackbar(WT('이미 {0}쪽입니다.', now)); return; } const o = { line: line.i.checked, margin: margin.i.checked, font: font.i.checked }; if (!o.line && !o.margin && !o.font) { snackbar(WT('바꿀 것을 하나 이상 골라 주세요.')); return; }
  const r = fit(ed, want, o); if (!r.ok) { snackbar(want < now ? r.best < now ? WT('{0}쪽까지만 줄일 수 있습니다. 문서는 그대로 두었습니다.', r.best) : WT('이 방법으로는 줄어들지 않습니다. 문서는 그대로 두었습니다.') : WT('{0}쪽에 맞추지 못했습니다. 문서는 그대로 두었습니다.', want)); return r; }
  ed.ctx.changed(); ed.snapshot(); ed.renderOutline(); const say = [], add = (t, p, u) => { if (p && p[0] !== p[1]) say.push(t + ' ' + p[0] + '→' + p[1] + u); }; add(WT('줄 간격'), r.line, ''); add(WT('여백'), r.margin.map(v => r1(v * .2646)), 'mm'); add(WT('글자'), r.font, 'pt'); snackbar(WT('{0}쪽을 {1}쪽으로 맞췄습니다. {2}', r.from, r.to, say.join(', ')), { action: WT('실행 취소'), onAction: () => ed.undo() }); return r;
 }
 root.WFitPages = { open, fit };
})(window);
