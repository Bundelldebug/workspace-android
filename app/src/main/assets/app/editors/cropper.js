// Crop dialog shared by documents and slides. Resolves to the new picture and the kept part as fractions, or null.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI;
 async function open(src) {
  const im = new Image(); im.src = src;
  try { await im.decode(); } catch (_) { snackbar(WT('이미지를 읽지 못했습니다.')); return null; }
  const W = im.naturalWidth, H = im.naturalHeight, k = Math.min(1.5, Math.min(innerWidth - 96, 640) / W, (innerHeight - 320) / H);
  const c = { x: 0, y: 0, w: 1, h: 1 }; let ratio = 0;
  const area = h('div.crop-area', null, ...['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(d => h('span.' + d, { 'data-d': d })));
  const stage = h('div.crop', { style: { width: Math.round(W * k) + 'px', height: Math.round(H * k) + 'px' } }, h('img', { src, alt: '', draggable: 'false' }), area);
  const info = h('span.t-body-s.muted');
  const draw = () => { Object.assign(area.style, { left: c.x * 100 + '%', top: c.y * 100 + '%', width: c.w * 100 + '%', height: c.h * 100 + '%' }); info.textContent = WT('{0} × {1} 픽셀', Math.round(c.w * W), Math.round(c.h * H)); };
  const min = Math.min(1, 16 / Math.min(W, H));
  area.addEventListener('pointerdown', e => {
   e.preventDefault(); area.setPointerCapture(e.pointerId);
   const d = e.target.dataset.d || '', s = Object.assign({}, c), bw = stage.clientWidth, bh = stage.clientHeight;
   const mv = ev => {
    const dx = (ev.clientX - e.clientX) / bw, dy = (ev.clientY - e.clientY) / bh, lim = (v, a, b) => Math.max(a, Math.min(b, v));
    if (!d) { c.x = lim(s.x + dx, 0, 1 - s.w); c.y = lim(s.y + dy, 0, 1 - s.h); return draw(); }
    let x0 = s.x, y0 = s.y, x1 = s.x + s.w, y1 = s.y + s.h;
    if (d.includes('w')) x0 = lim(x0 + dx, 0, x1 - min); if (d.includes('e')) x1 = lim(x1 + dx, x0 + min, 1);
    if (d.includes('n')) y0 = lim(y0 + dy, 0, y1 - min); if (d.includes('s')) y1 = lim(y1 + dy, y0 + min, 1);
    if (ratio) {
     const q = ratio * H / W; let w = x1 - x0, hh = y1 - y0; // q: width per height, both as fractions
     if (d === 'n' || d === 's') w = hh * q; else hh = w / q;
     const mw = d.includes('w') ? x1 : 1 - x0, mh = d.includes('n') ? y1 : 1 - y0, f = Math.min(1, mw / w, mh / hh); w *= f; hh *= f;
     if (d.includes('w')) x0 = x1 - w; else x1 = x0 + w; if (d.includes('n')) y0 = y1 - hh; else y1 = y0 + hh;
    }
    Object.assign(c, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); draw();
   };
   const up = () => { area.removeEventListener('pointermove', mv); area.removeEventListener('pointerup', up); area.removeEventListener('pointercancel', up); };
   area.addEventListener('pointermove', mv); area.addEventListener('pointerup', up); area.addEventListener('pointercancel', up);
  });
  const opts = [[WT('자유'), 0], [WT('원본'), W / H], ['1:1', 1], ['4:3', 4 / 3], ['16:9', 16 / 9], ['3:4', 3 / 4]];
  const seg = h('div.crop-seg', { role: 'group', 'aria-label': WT('비율') }, opts.map(([l, v], i) => h('button', { type: 'button', text: l, 'aria-pressed': String(!i), onclick: ev => {
   ratio = v; seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === ev.currentTarget)));
   if (v) { const q = v * H / W, w = Math.min(1, q), hh = w / q; Object.assign(c, { w, h: hh, x: (1 - w) / 2, y: (1 - hh) / 2 }); }
   draw();
  } })));
  draw();
  const ok = await dialog({ title: WT('이미지 자르기'), size: 'wide', body: h('div.crop-box', null, seg, stage, info), actions: [{ label: WT('취소'), value: false }, { label: WT('자르기'), value: true, default: true }] });
  if (!ok || (c.w > .999 && c.h > .999)) return null;
  const cv = document.createElement('canvas'), sx = Math.round(c.x * W), sy = Math.round(c.y * H);
  cv.width = Math.max(1, Math.round(c.w * W)); cv.height = Math.max(1, Math.round(c.h * H));
  cv.getContext('2d').drawImage(im, sx, sy, cv.width, cv.height, 0, 0, cv.width, cv.height);
  try { return Object.assign({ src: /^data:image\/jpe?g/i.test(src) ? cv.toDataURL('image/jpeg', .92) : cv.toDataURL('image/png') }, c); }
  catch (_) { snackbar(WT('인터넷에 있는 이미지는 자를 수 없습니다. 파일로 넣은 뒤 다시 해 주세요.')); return null; }
 }
 root.WCrop = { open };
})(window);
