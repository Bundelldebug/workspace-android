// Cuts the empty edges off a PDF, so the text is larger on a phone or in print. Every page is cut alike, or each on its own.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI;
 // empty space around what is on a picture of a page, as parts of it: [left, top, right, bottom], or null for an empty page
 function edges(cv) { const w = cv.width, hh = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, hh).data; let x0 = w, x1 = -1, y0 = hh, y1 = -1; for (let y = 0, i = 0; y < hh; y++) for (let x = 0; x < w; x++, i += 4) if (d[i] < 236 || d[i + 1] < 236 || d[i + 2] < 236) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } return x1 < 0 ? null : [x0 / w, y0 / hh, 1 - (x1 + 1) / w, 1 - (y1 + 1) / hh]; }
 const size = p => p.rot % 180 ? [p.h, p.w] : [p.w, p.h];
 // points to take off each page: { each, keep (points left around the text) }
 function cuts(pages, found, o) {
  const pt = pages.map((p, i) => { const [w, hh] = size(p), f = found[i]; return f && [f[0] * w, f[1] * hh, f[2] * w, f[3] * hh]; }), trim = v => Math.max(0, Math.floor(v - o.keep));
  if (o.each) return pt.map(q => q ? q.map(trim) : null); const same = new Map(); pages.forEach((p, i) => { if (!pt[i]) return; const k = size(p).map(Math.round).join(), z = same.get(k); same.set(k, z ? z.map((v, j) => Math.min(v, pt[i][j])) : pt[i]); }); return pages.map(p => { const q = same.get(size(p).map(Math.round).join()); return q ? q.map(trim) : null; });
 }
 async function look(st, tick) { const out = []; for (const p of st.pages) { out.push(edges(await st.render(p, 600))); if (tick) tick(out.length); } return out; }
 async function open(st, tools) {
  if (st.pages.length > 8) snackbar(WT('{0}쪽의 여백을 재는 중입니다…', st.pages.length), { duration: 60000 }); let found; try { found = await look(st); } catch (e) { snackbar(WT('여백을 재지 못했습니다: {0}', e && e.message || e)); return; } root.WUI.clearSnackbars && root.WUI.clearSnackbars(); if (!found.some(Boolean)) { snackbar(WT('빈 쪽만 있어 자를 수 없습니다.')); return; }
  const how = h('select', null, h('option', { value: 'all', text: WT('모든 쪽을 같은 크기로') }), h('option', { value: 'each', text: WT('쪽마다 따로') })), keep = h('select', null, [[6, WT('아주 좁게 (2mm)')], [14, WT('좁게 (5mm)')], [28, WT('보통 (10mm)')]].map(([v, t]) => h('option', { value: v, text: t, selected: v === 14 }))), info = h('p.t-body-m', { role: 'status', style: { margin: 0 } }), cv = h('canvas.pn-see', { width: 1, height: 1, role: 'img', 'aria-label': WT('미리보기') }), F = (t, x) => h('div.field', null, h('label', { text: t }), x), get = () => cuts(st.pages, found, { each: how.value === 'each', keep: +keep.value }); let base = null; const first = found.findIndex(Boolean);
  const draw = async () => { const l = get(), c = l[first], [w, hh] = size(st.pages[first]), any = l.some(q => q && q.some(v => v > 0)); info.textContent = any ? WT('{0}쪽 기준으로 글이 약 {1}% 크게 보입니다. 위 {2}, 아래 {3}, 왼쪽 {4}, 오른쪽 {5}mm를 자릅니다.', first + 1, Math.max(0, Math.round((Math.min(w / (w - c[0] - c[2]), hh / (hh - c[1] - c[3])) - 1) * 100)), mm(c[1]), mm(c[3]), mm(c[0]), mm(c[2])) : WT('자를 여백이 없습니다.'); base = base || await st.render(st.pages[first], 600); cv.width = base.width; cv.height = base.height; const g = cv.getContext('2d'), k = cv.width / w; g.drawImage(base, 0, 0); g.fillStyle = 'rgba(60,64,67,.45)'; const [a, b, r, d] = c.map(v => v * k), W = cv.width, H = cv.height; g.fillRect(0, 0, W, b); g.fillRect(0, H - d, W, d); g.fillRect(0, b, a, H - b - d); g.fillRect(W - r, b, r, H - b - d); }, mm = v => Math.round(v * .3528); how.addEventListener('input', draw); keep.addEventListener('input', draw); draw();
  const ok = await dialog({ title: WT('여백 자르기'), size: 'wide', body: h('div.pn-two', null, h('div.stack', null, F(WT('자르는 방법'), how), F(WT('글 둘레에 남길 여백'), keep), info, h('p.t-body-s.muted', { style: { margin: 0 }, text: WT('새 PDF로 저장하고 원본은 그대로 둡니다. 잘린 곳은 보이지 않을 뿐 파일 안에는 남으므로, 내용을 숨기는 데에는 쓰지 마세요.') })), cv), actions: [{ label: WT('취소'), value: false }, { label: WT('PDF로 저장'), value: true, default: true }] }); if (!ok) return; const l = get(); if (!l.some(q => q && q.some(v => v > 0))) { snackbar(WT('자를 여백이 없습니다.')); return; }
  return tools.savePdf(st.pages, WT('{0}_여백 자름.pdf', (st.ctx.doc && st.ctx.doc.name) || WT('문서')), l);
 }
 root.WPdfCrop = { open, edges, cuts, look };
})(window);
