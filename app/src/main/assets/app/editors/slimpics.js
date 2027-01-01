// Makes pictures no larger than they are shown, so the file gets smaller. Used by documents and slides.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, KINDS = [['220', WT('인쇄용 (220ppi)')], ['150', WT('화면용 (150ppi)')], ['96', WT('가장 작게 (96ppi)')]];
 const bytes = src => Math.round((src.length - src.indexOf(',') - 1) * 3 / 4), size = n => n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)).toLocaleString() + 'KB', fit = s => /^data:image\/(png|jpe?g|webp|bmp);base64,/.test(s || '');
 // every picture once, with the largest size it is shown at
 function gather(ed) {
  const m = new Map(), add = (src, w, hh, set) => { if (!fit(src)) return; const o = m.get(src) || { src, w: 0, h: 0, sets: [] }; o.w = Math.max(o.w, w); o.h = Math.max(o.h, hh); o.sets.push(set); m.set(src, o); };
  if (ed.slides) for (const s of ed.slides) { if (s.bgImage) add(s.bgImage, ed.size.w, ed.size.h, v => { s.bgImage = v; }); for (const it of s.items) if (it.type === 'image') add(it.src, it.w, it.h, v => { it.src = v; }); }
  else for (const im of ed.ed.querySelectorAll('img')) { if (im.dataset.chart || im.dataset.qr) continue; const w = +im.getAttribute('width') || im.offsetWidth || im.naturalWidth, hh = +im.getAttribute('height') || im.offsetHeight || im.naturalHeight; add(im.getAttribute('src'), w, hh, v => { im.setAttribute('width', Math.round(w)); im.setAttribute('height', Math.round(hh)); im.setAttribute('src', v); }); }
  return Array.from(m.values());
 }
 const load = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
 async function shrink(p, ppi) {
  const im = await load(p.src); if (!im || !im.naturalWidth) return p.src; const k = Math.min(1, Math.max(p.w * ppi / 96 / im.naturalWidth, p.h * ppi / 96 / im.naturalHeight)), cv = document.createElement('canvas'), x = cv.getContext('2d', { willReadFrequently: true }); cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k)); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, cv.width, cv.height);
  let clear = false; if (!/^data:image\/jpe?g/.test(p.src)) { const d = x.getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { clear = true; break; } }
  const png = /^data:image\/jpe?g/.test(p.src) ? null : cv.toDataURL('image/png'), jpg = clear ? null : cv.toDataURL('image/jpeg', .85), best = [png, jpg].filter(Boolean).sort((a, b) => a.length - b.length)[0]; // drawings stay PNG when that is smaller
  return best.length < p.src.length * .95 ? best : p.src;
 }
 async function open(ed) {
  if (ed.stopEdit) ed.stopEdit(); const pics = gather(ed); if (!pics.length) { snackbar(WT('줄일 사진이 없습니다.')); return; } const before = pics.reduce((n, p) => n + bytes(p.src), 0), cache = {}, kind = h('select', null, KINDS.map(([v, l]) => h('option', { value: v, text: l }))), info = h('div.sr-info', { 'aria-live': 'polite' }); kind.value = '150'; let turn = 0;
  const work = async k => { if (!cache[k]) cache[k] = (async () => { const out = []; for (const p of pics) out.push(await shrink(p, +k)); return out; })(); return cache[k]; };
  const show = async () => { const me = ++turn; info.textContent = WT('계산하는 중…'); const got = await work(kind.value); if (me !== turn) return; const after = got.reduce((n, s) => n + bytes(s), 0), n = got.filter((s, i) => s !== pics[i].src).length; info.textContent = n ? WT('사진 {0}장 가운데 {1}장 · {2} → {3}', pics.length, n, size(before), size(after)) : WT('사진 {0}장 · {1} · 이미 충분히 작습니다.', pics.length, size(before)); }; kind.addEventListener('change', show); show();
  const ok = await dialog({ title: WT('사진 용량 줄이기'), size: 'narrow', body: h('div.stack', null, h('p.t-body-m', { text: WT('보이는 크기보다 큰 사진을 다시 저장해 파일을 가볍게 만듭니다. 보이는 크기는 그대로입니다.'), style: { margin: 0 } }), h('div.field', null, h('label', { text: WT('어디에 쓰나요') }), kind), info), actions: [{ label: WT('취소'), value: false }, { label: WT('줄이기'), value: true, default: true }] }); if (!ok) return;
  const got = await work(kind.value); let n = 0, after = 0; if (ed.snapshot && !ed.slides) ed.snapshot(); got.forEach((s, i) => { after += bytes(s); if (s !== pics[i].src) { pics[i].sets.forEach(f => f(s)); n++; } }); if (!n) { snackbar(WT('이미 충분히 작아서 바꾸지 않았습니다.')); return; }
  if (ed.slides) { ed.renderSlide(); ed.changed(true); } else { ed.dirty(); ed.snapshot(); } snackbar(WT('사진 {0}장을 줄였습니다. {1} → {2}', n, size(before), size(after)), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WSlimPics = { open, gather, shrink };
})(window);
