// A logo or a line of text in the same place on every slide; running it again replaces the old one.
(function (root) {
 'use strict';
 const { h, button, dialog, snackbar } = root.WUI, ROLE = 'stamp', esc = s => root.WXml.escHtml(s), uid = () => 'k' + Math.random().toString(36).slice(2, 10);
 const POS = [['tl', WT('왼쪽 위')], ['tc', WT('가운데 위')], ['tr', WT('오른쪽 위')], ['bl', WT('왼쪽 아래')], ['bc', WT('가운데 아래')], ['br', WT('오른쪽 아래')]], SIZE = [['.06', WT('작게')], ['.1', WT('보통')], ['.16', WT('크게')]];
 const dim = src => new Promise(res => { const i = new Image(); i.onload = () => res(i.naturalWidth && i.naturalHeight ? i.naturalWidth / i.naturalHeight : 1); i.onerror = () => res(0); i.src = src; });
 const place = (size, pos, w, hh) => { const m = Math.round(Math.min(size.w, size.h) * .035); return { x: pos[1] === 'l' ? m : pos[1] === 'r' ? size.w - m - w : Math.round((size.w - w) / 2), y: pos[0] === 't' ? m : size.h - m - hh, w, h: hh }; };
 const strip = s => { s.items = s.items.filter(i => i.role !== ROLE); };
 function apply(ed, o) {
  let n = 0; ed.slides.forEach((s, i) => { strip(s); if (o.skip && !i) return; const H = Math.round(ed.size.h * o.size), W = o.src ? Math.min(Math.round(H * o.ratio), Math.round(ed.size.w * .4)) : 0, hh = o.src ? Math.round(W / o.ratio) : 0, dark = lum(s.bg) < 110 && !s.bgImage, items = [];
   if (o.src) items.push(Object.assign({ id: uid(), type: 'image', role: ROLE, src: o.src }, place(ed.size, o.pos, W, hh)));
   if (o.text) { const pt = Math.max(9, Math.round(ed.size.h * o.size * .22)), th = Math.round(pt * 1.9 + 8), tw = Math.round(ed.size.w * (o.src ? .36 : .44)), p = place(ed.size, o.pos, tw, th); if (o.src) { const l = items[0]; if (o.pos[1] === 'c') p.y = o.pos[0] === 't' ? l.y + hh + 2 : l.y - th - 2; else { p.x = o.pos[1] === 'l' ? l.x + W + 6 : l.x - tw - 6; p.y = Math.round(l.y + (hh - th) / 2); } } items.push(Object.assign({ id: uid(), type: 'text', role: ROLE, html: '<p style="text-align:' + { l: 'left', c: 'center', r: 'right' }[o.pos[1]] + '"><span style="font-size:' + pt + 'pt;color:#' + (dark ? 'E3E3E3' : '5F6368') + '">' + esc(o.text) + '</span></p>' }, p)); }
   s.items.push(...items); n++; }); ed.renderStrip(); ed.renderSlide(); ed.changed(true); return n;
 }
 const lum = c => { const n = parseInt(String(c || 'FFFFFF').slice(0, 6), 16); return isNaN(n) ? 255 : .2126 * (n >> 16 & 255) + .7152 * (n >> 8 & 255) + .0722 * (n & 255); };
 async function open(ed) {
  ed.stopEdit(); const olds = ed.slides.flatMap(s => s.items.filter(i => i.role === ROLE)), oldPic = olds.find(i => i.type === 'image'), oldText = olds.find(i => i.type === 'text'); let src = oldPic ? oldPic.src : '';
  const text = h('input', { placeholder: WT('예: 회사 이름, 대외비') }), pos = h('select', null, POS.map(([v, l]) => h('option', { value: v, text: l }))), size = h('select', null, SIZE.map(([v, l]) => h('option', { value: v, text: l }))), skip = h('input', { type: 'checkbox' }), pic = h('div.st-pic'); skip.checked = ed.slides.length > 1; pos.value = 'tr'; size.value = '.1'; if (oldText) { const d = document.createElement('div'); d.innerHTML = oldText.html; text.value = d.textContent; }
  if (olds.length) { const o = oldPic || oldText, y = o.y + o.h / 2 < ed.size.h / 2 ? 't' : 'b', mid = o.x + o.w / 2, x = Math.abs(mid - ed.size.w / 2) < 4 ? 'c' : mid < ed.size.w / 2 ? 'l' : 'r'; pos.value = y + x; skip.checked = !ed.slides[0].items.some(i => i.role === ROLE); if (oldPic) size.value = SIZE.map(s => s[0]).sort((a, b) => Math.abs(a - oldPic.h / ed.size.h) - Math.abs(b - oldPic.h / ed.size.h))[0]; }
  const draw = () => pic.replaceChildren(src ? h('img', { src, alt: WT('넣을 그림') }) : h('span.t-body-s.muted', { text: WT('그림 없음') }), button(src ? WT('다른 그림') : WT('그림 고르기'), { kind: 'tonal xs', onclick: async () => { const g = await ed.ctx.host.call('pickImage', {}).catch(e => { ed.ctx.app.errorDialog(WT('이미지를 넣지 못했습니다'), e); return null; }); if (!g || !g.data) return; const mime = root.WFormats.mimeOf(root.WFormats.extOf(g.name)); src = 'data:' + mime + ';base64,' + g.data; draw(); } }), src ? button(WT('그림 빼기'), { kind: 'text xs', onclick: () => { src = ''; draw(); } }) : ''); draw();
  const F = (l, e) => h('div.field', null, h('label', { text: l }), e), acts = [{ label: WT('취소'), value: '' }]; if (olds.length) acts.push({ label: WT('모두 빼기'), value: 'off' }); acts.push({ label: olds.length ? WT('바꾸기') : WT('넣기'), value: 'on', default: true });
  const got = await dialog({ title: WT('모든 슬라이드에 로고 · 문구 넣기'), size: 'narrow', body: h('div.stack', null, pic, F(WT('문구'), text), h('div.al-opts', null, F(WT('위치'), pos), F(WT('크기'), size)), h('div.sh-checks', null, h('label', null, skip, h('span', { text: WT('첫 슬라이드는 빼기') })))), actions: acts }); if (!got) return;
  if (got === 'off') { ed.slides.forEach(strip); ed.renderStrip(); ed.renderSlide(); ed.changed(true); snackbar(WT('로고와 문구를 모두 뺐습니다.')); return; }
  const t = text.value.trim(); if (!src && !t) { snackbar(WT('넣을 그림이나 문구를 정해 주세요.')); return; } const ratio = src ? await dim(src) : 1; if (!ratio) { snackbar(WT('그림을 읽지 못했습니다.')); return; }
  snackbar(WT('{0}장에 넣었습니다.', apply(ed, { src, text: t, pos: pos.value, size: +size.value, skip: skip.checked, ratio })), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WSlideStamp = { open, apply };
})(window);
