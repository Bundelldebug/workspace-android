// Photo album: many pictures at once, laid out one, two or four to a slide.
(function (root) {
 'use strict';
 const { h, dialog, button, iconButton, snackbar } = root.WUI, esc = s => root.WXml.escHtml(s), uid = () => 'p' + Math.random().toString(36).slice(2, 10), MAX = 2000;
 const readUrl = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); });
 // phone photos are far larger than a slide needs
 async function load(name, blob) {
  const src = await readUrl(blob), im = new Image(); im.src = src; await im.decode();
  const w = im.naturalWidth, hh = im.naturalHeight, k = Math.min(1, MAX / Math.max(w, hh)), base = name.replace(/\.[^.]+$/, '');
  if (k === 1 && /^image\/(png|jpeg|gif)$/.test(blob.type)) return { name: base, src, w, h: hh };
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(hh * k)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return { name: base, src: blob.type === 'image/jpeg' ? c.toDataURL('image/jpeg', .88) : c.toDataURL('image/png'), w: c.width, h: c.height };
 }
 async function pick() {
  if (root.WApp.platform === 'android') { // the phone host hands over one picture at a time
   const f = await root.WHost.call('pickImage', {}); if (!f || !f.data) return [];
   const ext = (/\.(\w+)$/.exec(f.name) || [])[1]; return [{ name: f.name, blob: new Blob([root.WZip.b64decode(f.data)], { type: 'image/' + (/^(png|gif|webp)$/i.test(ext) ? ext.toLowerCase() : /^svg$/i.test(ext) ? 'svg+xml' : 'jpeg') }) }];
  }
  return new Promise(ok => { const i = h('input', { type: 'file', accept: 'image/*', multiple: true, style: { display: 'none' } }); i.onchange = () => { ok(Array.from(i.files).map(f => ({ name: f.name, blob: f }))); i.remove(); }; i.oncancel = () => { ok([]); i.remove(); }; document.body.append(i); i.click(); });
 }
 // the part of the picture that fills the frame
 async function cover(p, r) {
  const im = new Image(); im.src = p.src; await im.decode();
  let w = p.w, hh = p.h; if (w / hh > r) w = hh * r; else hh = w / r;
  const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(hh); c.getContext('2d').drawImage(im, (p.w - w) / 2, (p.h - hh) / 2, w, hh, 0, 0, c.width, c.height);
  return /^data:image\/jpeg/.test(p.src) ? c.toDataURL('image/jpeg', .9) : c.toDataURL('image/png');
 }
 async function build(pics, size, o) {
  const W = size.w, H = size.h, out = [], n = o.per, bg = o.dark ? '202124' : 'FFFFFF', fg = o.dark ? 'F1F3F4' : '3C4043';
  const full = n === 1 && o.fill && !o.names, m = full ? 0 : Math.round(W * .04), gap = Math.round(W * .02), cap = o.names ? Math.round(H * .07) : 0;
  for (let i = 0; i < pics.length; i += n) {
   const part = pics.slice(i, i + n), cols = part.length > 1 ? 2 : 1, rows = part.length > 2 ? 2 : 1, cw = (W - m * 2 - gap * (cols - 1)) / cols, ch = (H - m * 2 - gap * (rows - 1)) / rows, items = [];
   for (let j = 0; j < part.length; j++) {
    const p = part[j], x = m + j % cols * (cw + gap), y = m + Math.floor(j / cols) * (ch + gap), ih = ch - cap;
    if (o.fill) items.push({ id: uid(), type: 'image', x, y, w: cw, h: ih, src: await cover(p, cw / ih) });
    else { const k = Math.min(cw / p.w, ih / p.h), w = p.w * k, hh = p.h * k; items.push({ id: uid(), type: 'image', x: x + (cw - w) / 2, y: y + (ih - hh) / 2, w, h: hh, src: p.src }); }
    if (o.names) items.push({ id: uid(), type: 'text', x, y: y + ih, w: cw, h: cap, valign: 'middle', html: '<p style="text-align:center"><span style="font-size:14pt;color:#' + fg + '">' + esc(p.name) + '</span></p>' });
   }
   out.push({ id: uid(), bg, notes: '', items });
  }
  return out;
 }
 async function open(ed, files) {
  const pics = [], grid = h('div.al-grid'), info = h('span.t-body-s.muted');
  const per = h('select', null, [[1, '한 장'], [2, '두 장'], [4, '네 장']].map(([v, l]) => h('option', { value: v, text: l })));
  const fit = h('select', null, h('option', { value: '', text: '사진 전체가 보이게' }), h('option', { value: '1', text: '칸을 꽉 채우게 (가장자리 잘림)' }));
  const bg = h('select', null, h('option', { value: '', text: '밝게' }), h('option', { value: '1', text: '어둡게' })), names = h('input', { type: 'checkbox' });
  const draw = () => {
   grid.replaceChildren(...pics.map((p, i) => h('div.al-pic', null, h('img', { src: p.src, alt: p.name }),
    h('div', null, iconButton('chevron_left', '앞으로', () => { if (i) { pics.splice(i - 1, 0, pics.splice(i, 1)[0]); draw(); } }, 'sm'), iconButton('close', '빼기', () => { pics.splice(i, 1); draw(); }, 'sm')))));
   grid.hidden = !pics.length; info.textContent = pics.length ? '사진 ' + pics.length + '장 · 슬라이드 ' + Math.ceil(pics.length / per.value) + '장' : '사진을 고르면 여기에 순서대로 보입니다.';
  };
  const add = async list => { let bad = 0; for (const f of list) { info.textContent = '사진을 읽는 중입니다…'; try { pics.push(await load(f.name, f.blob)); } catch (_) { bad++; } } draw(); if (bad) snackbar(bad + '장은 읽을 수 없는 형식이라 뺐습니다.'); };
  per.addEventListener('change', draw); draw();
  if (files) await add(files);
  const ok = await dialog({ title: '사진 앨범 만들기', size: 'wide', body: h('div.stack', null, h('div.al-top', null, button('사진 추가', { kind: 'tonal', icon: 'image', onclick: async () => add(await pick().catch(e => { snackbar('사진을 불러오지 못했습니다.'); return []; })) }), info), grid,
   h('div.al-opts', null, h('div.field', null, h('label', { text: '슬라이드마다' }), per), h('div.field', null, h('label', { text: '맞추기' }), fit), h('div.field', null, h('label', { text: '배경' }), bg)), h('div.sh-checks', null, h('label', null, names, h('span', { text: '사진 아래에 파일 이름 넣기' })))),
   actions: [{ label: '취소', value: false }, { label: '만들기', value: true, default: true }] });
  if (!ok) return;
  if (!pics.length) { snackbar('사진을 한 장 이상 골라 주세요.'); return; }
  const made = await build(pics, ed.size, { per: +per.value, fill: !!fit.value, dark: !!bg.value, names: names.checked });
  const only = ed.slides.length === 1 && !ed.slides[0].items.length && !ed.slides[0].notes && !ed.slides[0].bgImage;
  if (only) ed.slides = made; else ed.slides.splice(ed.cur + 1, 0, ...made);
  ed.cur = only ? 0 : ed.cur + 1; ed.selected.clear(); ed.renderStrip(); ed.renderSlide(); ed.changed(true);
  snackbar('슬라이드 ' + made.length + '장을 만들었습니다.');
 }
 root.WAlbum = { open, build, load };
})(window);
