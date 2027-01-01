// Takes chosen slides out of another presentation file and puts them after the current one.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, uid = () => root.WTemplates.uid(), copy = o => JSON.parse(JSON.stringify(o));
 const fonts = (html, k) => String(html || '').replace(/(font-size:\s*)([\d.]+)(pt|px)/gi, (_, a, n, u) => a + Math.round(n * k * 10) / 10 + u);
 // another slide size: everything keeps its proportions and the slide is centred
 function fit(slide, from, to, keep) {
  const s = copy(slide); if (!keep) delete s.section; const k = Math.min(to.w / from.w, to.h / from.h), dx = (to.w - from.w * k) / 2, dy = (to.h - from.h * k) / 2, r = v => Math.round(v * k * 100) / 100, groups = {};
  if (!keep) s.id = uid();
  s.items = (s.items || []).map(it => {
   if (!keep) { it.id = uid(); if (it.groupId) it.groupId = groups[it.groupId] = groups[it.groupId] || uid(); }
   if (Math.abs(k - 1) < .001 && !dx && !dy) return it;
   it.x = Math.round((it.x * k + dx) * 100) / 100; it.y = Math.round((it.y * k + dy) * 100) / 100; it.w = r(it.w); it.h = r(it.h);
   for (const p of ['strokeW', 'radius', 'fontSize']) if (typeof it[p] === 'number') it[p] = r(it[p]);
   if (it.colW) it.colW = it.colW.map(r); if (it.rowH) it.rowH = it.rowH.map(r);
   if (it.html) it.html = fonts(it.html, k);
   if (it.rows) it.rows.forEach(row => row.forEach(c => { if (c && c.html) c.html = fonts(c.html, k); }));
   return it;
  });
  return s;
 }
 async function pick(ed) {
  const got = await ed.ctx.host.call('openDialog', { kind: 'slides' }), f = Array.isArray(got) ? got[0] : got;
  if (!f) return;
  let m;
  try { m = await root.WFormats.open(f.name, await ed.ctx.host.bytesOf(f)); } catch (e) { ed.ctx.app.errorDialog(WT('파일을 열지 못했습니다'), e); return; }
  if (m.kind !== 'slides') { snackbar(WT('프레젠테이션 파일을 골라 주세요.')); return; }
  return choose(ed, m, f.name);
 }
 async function choose(ed, m, name) {
  const from = Object.assign({}, root.WPaper.DECK, m.size || {}), slides = m.slides || [], on = new Set(), W = 200;
  if (!slides.length) { snackbar(WT('가져올 슬라이드가 없습니다.')); return; }
  const info = h('span.t-body-m'), cards = slides.map((s, i) => {
   const mini = root.WSlidesEditor.slideNode(Object.assign({ items: [] }, s), from, false); mini.style.transform = 'scale(' + W / from.w + ')';
   const b = h('button.sp-card', { type: 'button', 'aria-pressed': 'false', 'aria-label': WT('슬라이드 {0}', i + 1) }, h('span.sl-thumb', { style: { width: W + 'px', height: W * from.h / from.w + 'px' } }, mini), h('span.t-label-l', { text: String(i + 1) }));
   b.onclick = e => { if (e.shiftKey && last >= 0) for (let j = Math.min(last, i); j <= Math.max(last, i); j++) on.add(j); else on.has(i) ? on.delete(i) : on.add(i); last = i; draw(); };
   return b;
  });
  let last = -1;
  const all = h('button.btn.tonal', { type: 'button', onclick: () => { if (on.size === slides.length) on.clear(); else slides.forEach((_, i) => on.add(i)); draw(); } });
  const draw = () => { cards.forEach((c, i) => c.setAttribute('aria-pressed', String(on.has(i)))); info.textContent = WT('{0}장 고름 · 전체 {1}장', on.size, slides.length); all.textContent = on.size === slides.length ? WT('모두 빼기') : WT('모두 고르기'); };
  draw();
  const ok = await dialog({ title: WT('슬라이드 가져오기'), size: 'wide', body: h('div.stack', null, h('div.al-top', null, all, info), h('div.sp-grid', null, cards), h('p.t-body-s.muted', { style: { margin: 0 }, text: WT('{0}에서 가져온 슬라이드는 지금 슬라이드 다음에 들어갑니다.', name) })),
   actions: [{ label: WT('취소'), value: false }, { label: WT('가져오기'), value: true, default: true }] });
  if (!ok) return;
  if (!on.size) { snackbar(WT('가져올 슬라이드를 골라 주세요.')); return; }
  const nums = [...on].sort((a, b) => a - b), made = nums.map(i => fit(slides[i], from, ed.size));
  // links between the chosen slides go on working; a link to a slide that stays behind is dropped
  for (const s of made) for (const it of s.items) { const m = /^#slide:(.+)$/.exec(it.link || ''); if (!m) continue; const k = nums.findIndex(i => slides[i].id === m[1]); if (k < 0) delete it.link; else it.link = '#slide:' + made[k].id; }
  const only = ed.slides.length === 1 && !ed.slides[0].notes && !ed.slides[0].bgImage && !ed.slides[0].items.some(it => it.type !== 'text' || String(it.html || '').replace(/<[^>]+>|&nbsp;|\s/g, ''));
  if (only) ed.slides = made; else ed.slides.splice(ed.cur + 1, 0, ...made);
  ed.cur = only ? 0 : ed.cur + 1; ed.selected.clear(); ed.renderStrip(); ed.renderSlide(); ed.changed(true);
  snackbar(WT('슬라이드 {0}장을 가져왔습니다.', made.length));
 }
 root.WSlidePick = { open: pick, choose, fit };
})(window);
