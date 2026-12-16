// Viewer for files that are opened, not edited: PDF, images, audio and video.
(function (root) {
 'use strict';
 const { h, icon, iconButton, button, menu, snackbar } = root.WUI;
 const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac' };
 const AUDIO = /^(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/;
 const EDITABLE = /^(png|jpe?g|webp|bmp|gif)$/;

 class Viewer {
  constructor(ctx, model) {
   this.ctx = ctx; this.model = model;
   this.ext = (ctx.doc && ctx.doc.ext) || '';
   this.kind = model.kind;
  }
  mount({ toolbar, body }) {
   this.body = body;
   this.toolbar = toolbar;
   this.ctx.setStatus('readonly');
   const bytes = this.model.bytes;
   this.url = this.model.url && !/^file:/i.test(this.model.url) ? this.model.url : URL.createObjectURL(new Blob([bytes], { type: MIME[this.ext] || 'application/octet-stream' }));
   if (this.kind === 'pdf') this.mountPdf();
   else if (this.kind === 'image') this.mountImage();
   else this.mountMedia();
  }
  focus() { (this.focusEl || this.body).focus && (this.focusEl || this.body).focus({ preventScroll: true }); }

  // ---------- PDF ----------
  async mountPdf() {
   const wrap = h('div.vw-pdf');
   this.body.append(wrap);
   this.toolbar.hidden = true;
   // Android has no built-in PDF viewer in WebView: pages come from the host as images
   if (this.ctx.host.platform === 'android') {
    try {
     const info = await this.ctx.host.call('pdfOpen', { data: root.WZip.b64encode(this.model.bytes) });
     return this.mountPdfPages(wrap, info);
    } catch (e) { wrap.append(h('div.empty', null, h('div.art', { html: icon('pdf') }), h('h3', { text: 'PDF를 열 수 없습니다' }), h('span', { text: String(e && e.message || e) }))); return; }
   }
   const frame = h('iframe.vw-frame', { src: this.url + '#view=FitH', title: 'PDF' });
   wrap.append(frame);
   this.focusEl = frame;
  }
  mountPdfPages(wrap, info) {
   this.toolbar.hidden = false;
   const count = info.pages || 0;
   const label = h('span.t-label-l', { text: '1 / ' + count });
   let zoom = 1;
   const pages = h('div.vw-pages');
   const zoomOut = iconButton('zoom_out', '축소', () => setZoom(zoom / 1.25)), zoomIn = iconButton('zoom_in', '확대', () => setZoom(zoom * 1.25));
   this.toolbar.append(label, h('span.vsep'), zoomOut, zoomIn);
   wrap.append(pages);
   const W = () => Math.min(pages.clientWidth - 24, 1000) * zoom;
   const setZoom = z => { zoom = Math.max(.5, Math.min(4, z)); pages.querySelectorAll('.vw-page').forEach(p => p.style.width = W() + 'px'); };
   const io = new IntersectionObserver(async ents => {
    for (const en of ents) {
     const p = en.target;
     if (en.isIntersecting && !p.dataset.loaded) {
      p.dataset.loaded = '1';
      try { const r = await this.ctx.host.call('pdfPage', { id: info.id, index: +p.dataset.i, width: Math.round(W() * (devicePixelRatio || 1)) }); p.append(h('img', { src: 'data:' + (r.type || 'image/png') + ';base64,' + r.data, alt: (+p.dataset.i + 1) + '쪽' })); }
      catch (e) { p.dataset.loaded = ''; }
     }
     if (en.isIntersecting && en.intersectionRatio > .4) label.textContent = (+p.dataset.i + 1) + ' / ' + count;
    }
   }, { root: pages, threshold: [0, .4] });
   for (let i = 0; i < count; i++) {
    const ratio = info.sizes && info.sizes[i] ? info.sizes[i][1] / info.sizes[i][0] : 1.414;
    const p = h('div.vw-page', { 'data-i': i, style: { width: W() + 'px', aspectRatio: String(1 / ratio) } });
    pages.append(p); io.observe(p);
   }
   this.pdfId = info.id; this.io = io;
  }

  // ---------- image ----------
  mountImage() {
   const img = h('img.vw-img', { src: this.url, alt: '', draggable: 'false' });
   const stage = h('div.vw-stage', { tabindex: '0' }, img);
   this.body.append(stage);
   this.focusEl = stage;
   let z = 1, fit = true, x = 0, y = 0, rot = 0;
   const zoomLabel = h('button.tsel', { type: 'button' }, h('span.v', { text: '맞춤' }), h('span', { html: icon('chevron_down') }));
   const apply = () => {
    const sw = stage.clientWidth, sh = stage.clientHeight, iw = img.naturalWidth || 1, ih = img.naturalHeight || 1;
    const rw = rot % 180 ? ih : iw, rh = rot % 180 ? iw : ih;
    const fz = Math.min(1, (sw - 48) / rw, (sh - 48) / rh);
    if (fit) { z = fz; x = 0; y = 0; }
    img.style.transform = 'translate(-50%, -50%) translate(' + x + 'px,' + y + 'px) rotate(' + rot + 'deg) scale(' + z + ')';
    zoomLabel.querySelector('.v').textContent = fit ? '맞춤' : Math.round(z * 100) + '%';
   };
   const setZ = (nz, cx, cy) => {
    nz = Math.max(.05, Math.min(16, nz));
    if (cx != null) { const r = stage.getBoundingClientRect(); const px = cx - r.left - r.width / 2 - x, py = cy - r.top - r.height / 2 - y; x -= px * (nz / z - 1); y -= py * (nz / z - 1); }
    z = nz; fit = false; apply();
   };
   img.addEventListener('load', () => { apply(); this.info = img.naturalWidth + ' × ' + img.naturalHeight; });
   img.addEventListener('error', () => { stage.innerHTML = ''; stage.append(h('div.empty', null, h('div.art', { html: icon('image') }), h('h3', { text: '이미지를 표시할 수 없습니다' }), h('span', { text: '이 형식은 이 기기에서 지원하지 않을 수 있습니다.' }))); });
   stage.addEventListener('wheel', e => { e.preventDefault(); setZ(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); }, { passive: false });
   stage.addEventListener('pointerdown', e => {
    if (fit && z >= Math.min(1, z)) { /* allow panning only when zoomed */ }
    stage.setPointerCapture(e.pointerId);
    const sx = e.clientX - x, sy = e.clientY - y;
    const mv = ev => { x = ev.clientX - sx; y = ev.clientY - sy; fit = false; apply(); };
    const up = () => { stage.removeEventListener('pointermove', mv); stage.removeEventListener('pointerup', up); };
    stage.addEventListener('pointermove', mv); stage.addEventListener('pointerup', up);
   });
   stage.addEventListener('dblclick', e => { if (fit) setZ(1, e.clientX, e.clientY); else { fit = true; apply(); } });
   // pinch zoom on touch screens
   const touches = new Map(); let pinch = null;
   stage.addEventListener('touchstart', e => { if (e.touches.length === 2) { const [a, b] = e.touches; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z }; } }, { passive: true });
   stage.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) { const [a, b] = e.touches; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); setZ(pinch.z * d / pinch.d, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); } }, { passive: true });
   stage.addEventListener('touchend', () => { pinch = null; touches.clear(); });
   stage.addEventListener('keydown', e => { if (e.key === '+' || e.key === '=') setZ(z * 1.25); if (e.key === '-') setZ(z / 1.25); if (e.key === '0') { fit = true; apply(); } if (e.key.toLowerCase() === 'r') { rot = (rot + 90) % 360; apply(); } });
   zoomLabel.addEventListener('click', () => menu(zoomLabel, [{ label: '맞춤', check: fit, value: 'fit' }, { label: '실제 크기 (100%)', value: 1 }, { label: '200%', value: 2 }, { label: '50%', value: .5 }]).then(v => { if (v === 'fit') { fit = true; apply(); } else if (v) setZ(v); }));
   this.toolbar.append(iconButton('zoom_out', '축소', () => setZ(z / 1.25)), zoomLabel, iconButton('zoom_in', '확대', () => setZ(z * 1.25)), h('span.vsep'),
    iconButton('rotate', '회전 (R)', () => { rot = (rot + 90) % 360; apply(); }));
   if (EDITABLE.test(this.ext)) this.toolbar.append(h('span.vsep'), button('편집', { icon: 'edit', kind: 'tonal', onclick: () => this.editImage(img) }));
   if (root.ResizeObserver) { this.ro = new ResizeObserver(apply); this.ro.observe(stage); }
  }

  // ---------- image editing: rotate, flip, crop, pen and highlighter; saved as a copy or over the original ----------
  editImage(img) {
   if (!img.naturalWidth) return;
   const canvas = h('canvas.vw-canvas');
   canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
   const g = canvas.getContext('2d');
   g.drawImage(img, 0, 0);
   const stage = h('div.vw-editstage', null, canvas);
   const crop = h('div.vw-crop', { hidden: true }, ...['nw', 'ne', 'sw', 'se'].map(k => h('span.hd.' + k, { 'data-h': k })));
   stage.append(crop);
   const old = [...this.body.childNodes];
   old.forEach(n => n.remove());
   this.body.append(stage);
   const oldTools = [...this.toolbar.childNodes];
   oldTools.forEach(n => n.remove());
   const history = [], future = [];
   let tool = null, color = '#d93025', dirty = false;
   const snap = () => { history.push(canvas.toDataURL()); if (history.length > 30) history.shift(); future.length = 0; dirty = true; syncUndo(); };
   const restore = (url, done) => { const im = new Image(); im.onload = () => { canvas.width = im.width; canvas.height = im.height; g.drawImage(im, 0, 0); done && done(); }; im.src = url; };
   const undoBtn = iconButton('undo', '실행 취소', () => { if (!history.length) return; future.push(canvas.toDataURL()); restore(history.pop(), syncUndo); });
   const redoBtn = iconButton('redo', '다시 실행', () => { if (!future.length) return; history.push(canvas.toDataURL()); restore(future.pop(), syncUndo); });
   const syncUndo = () => { undoBtn.disabled = !history.length; redoBtn.disabled = !future.length; };
   const transform = (w, hgt, fn) => { snap(); const c = document.createElement('canvas'); c.width = w; c.height = hgt; const cg = c.getContext('2d'); fn(cg); canvas.width = w; canvas.height = hgt; g.drawImage(c, 0, 0); };
   const rotate = dir => { const src = copy(); transform(canvas.height, canvas.width, cg => { cg.translate(cg.canvas.width / 2, cg.canvas.height / 2); cg.rotate(dir * Math.PI / 2); cg.drawImage(src, -src.width / 2, -src.height / 2); }); };
   const flip = horiz => { const src = copy(); transform(canvas.width, canvas.height, cg => { if (horiz) { cg.translate(cg.canvas.width, 0); cg.scale(-1, 1); } else { cg.translate(0, cg.canvas.height); cg.scale(1, -1); } cg.drawImage(src, 0, 0); }); };
   const copy = () => { const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; c.getContext('2d').drawImage(canvas, 0, 0); return c; };
   // screen ↔ image coordinates
   const toImg = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height }; };
   const toolBtns = {};
   const setTool = t => {
    tool = tool === t ? null : t;
    Object.keys(toolBtns).forEach(k => toolBtns[k].classList.toggle('on', k === tool));
    crop.hidden = tool !== 'crop';
    cropBar.hidden = tool !== 'crop';
    if (tool === 'crop') placeCrop(0, 0, canvas.width, canvas.height);
   };
   // freehand pen / highlighter
   canvas.addEventListener('pointerdown', e => {
    if (tool !== 'pen' && tool !== 'marker') return;
    e.preventDefault(); canvas.setPointerCapture(e.pointerId); snap();
    const scale = canvas.width / canvas.getBoundingClientRect().width;
    g.save(); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = color;
    if (tool === 'marker') { g.globalAlpha = .35; g.globalCompositeOperation = 'multiply'; g.lineWidth = 22 * scale; } else g.lineWidth = 4 * scale;
    let p = toImg(e); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + .01, p.y); g.stroke();
    // the highlighter is drawn as one path so overlapping parts do not darken
    const pts = [p], base = tool === 'marker' ? g.getImageData(0, 0, canvas.width, canvas.height) : null;
    const mv = ev => { p = toImg(ev); pts.push(p); if (base) { g.putImageData(base, 0, 0); g.beginPath(); g.moveTo(pts[0].x, pts[0].y); pts.forEach(q => g.lineTo(q.x, q.y)); g.stroke(); } else { g.lineTo(p.x, p.y); g.stroke(); } };
    const up = () => { g.restore(); canvas.removeEventListener('pointermove', mv); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up); };
    canvas.addEventListener('pointermove', mv); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
   });
   // crop frame in image pixels
   let cr = { x: 0, y: 0, w: 0, h: 0 };
   const placeCrop = (x, y, w, hh) => {
    cr = { x: Math.max(0, x), y: Math.max(0, y), w: Math.max(8, w), h: Math.max(8, hh) };
    cr.w = Math.min(cr.w, canvas.width - cr.x); cr.h = Math.min(cr.h, canvas.height - cr.y);
    const r = canvas.getBoundingClientRect(), sr = stage.getBoundingClientRect(), k = r.width / canvas.width;
    Object.assign(crop.style, { left: (r.left - sr.left + cr.x * k) + 'px', top: (r.top - sr.top + cr.y * k) + 'px', width: cr.w * k + 'px', height: cr.h * k + 'px' });
   };
   crop.addEventListener('pointerdown', e => {
    e.preventDefault(); crop.setPointerCapture(e.pointerId);
    const hd = e.target.dataset.h, start = toImg(e), c0 = Object.assign({}, cr);
    const mv = ev => {
     const p = toImg(ev), dx = p.x - start.x, dy = p.y - start.y;
     if (!hd) return placeCrop(Math.min(Math.max(0, c0.x + dx), canvas.width - c0.w), Math.min(Math.max(0, c0.y + dy), canvas.height - c0.h), c0.w, c0.h);
     let { x, y, w, h: hh } = c0;
     if (hd.includes('w')) { x = Math.min(c0.x + c0.w - 8, Math.max(0, c0.x + dx)); w = c0.x + c0.w - x; }
     if (hd.includes('e')) w = c0.w + dx;
     if (hd.includes('n')) { y = Math.min(c0.y + c0.h - 8, Math.max(0, c0.y + dy)); hh = c0.y + c0.h - y; }
     if (hd.includes('s')) hh = c0.h + dy;
     placeCrop(x, y, w, hh);
    };
    const up = () => { crop.removeEventListener('pointermove', mv); crop.removeEventListener('pointerup', up); };
    crop.addEventListener('pointermove', mv); crop.addEventListener('pointerup', up);
   });
   const applyCrop = () => {
    const src = copy(), c = Object.assign({}, cr);
    transform(Math.round(c.w), Math.round(c.h), cg => cg.drawImage(src, -Math.round(c.x), -Math.round(c.y)));
    setTool('crop');
   };
   const cropBar = h('div.vw-cropbar', { hidden: true }, button('취소', { kind: 'text', onclick: () => setTool('crop') }), button('자르기', { kind: 'filled', icon: 'crop', onclick: applyCrop }));
   stage.append(cropBar);
   if (root.ResizeObserver) { this.ero = new ResizeObserver(() => { if (tool === 'crop') placeCrop(cr.x, cr.y, cr.w, cr.h); }); this.ero.observe(stage); }
   const swatch = h('button.vw-swatch', { type: 'button', 'aria-label': '색', style: { background: color } });
   swatch.addEventListener('click', () => menu(swatch, [['빨강', '#d93025'], ['파랑', '#1a73e8'], ['초록', '#188038'], ['노랑', '#f9ab00'], ['검정', '#202124'], ['흰색', '#ffffff']].map(([label, v]) => ({ label, value: v, check: v === color }))).then(v => { if (v) { color = v; swatch.style.background = v; } }));
   toolBtns.crop = iconButton('crop', '자르기', () => setTool('crop'));
   toolBtns.pen = iconButton('edit', '펜', () => setTool('pen'));
   toolBtns.marker = iconButton('highlight', '형광펜', () => setTool('marker'));
   const finish = async saveIt => {
    if (saveIt) { if (!(await this.saveImage(canvas))) return; }
    else if (dirty && !(await root.WUI.confirm('편집을 취소할까요?', '저장하지 않은 편집 내용은 사라집니다.', '편집 취소'))) return;
    if (this.ero) this.ero.disconnect();
    stage.remove(); this.body.append(...old);
    [...this.toolbar.childNodes].forEach(n => n.remove()); this.toolbar.append(...oldTools);
    if (saveIt) { img.src = canvas.toDataURL(); }
    this.editing = null;
   };
   this.toolbar.append(undoBtn, redoBtn, h('span.vsep'), iconButton('rotate_left', '왼쪽으로 회전', () => rotate(-1)), iconButton('rotate', '오른쪽으로 회전', () => rotate(1)),
    iconButton('flip_h', '좌우 뒤집기', () => flip(true)), iconButton('flip_v', '상하 뒤집기', () => flip(false)), h('span.vsep'),
    toolBtns.crop, toolBtns.pen, toolBtns.marker, swatch);
   // done / cancel stay in sight on small screens, where the toolbar scrolls
   stage.append(h('div.vw-editactions', null, button('취소', { kind: 'text', onclick: () => finish(false) }), button('저장', { kind: 'filled', icon: 'check', onclick: () => finish(true) })));
   syncUndo();
   this.editing = { finish, dirty: () => dirty };
  }
  async saveImage(canvas) {
   const doc = this.ctx.doc || {};
   const ext = /^(jpe?g|webp)$/.test(this.ext) ? this.ext : 'png';
   const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
   const blob = await new Promise(r => canvas.toBlob(r, mime, .92));
   const data = root.WZip.b64encode(new Uint8Array(await blob.arrayBuffer()));
   const where = doc.path ? await menuChoice() : 'copy';
   if (!where) return false;
   try {
    const res = await this.ctx.host.call('saveFile', { path: where === 'over' ? doc.path : '', name: (doc.name || '이미지') + (where === 'copy' && doc.path ? ' 편집' : '') + '.' + ext, ext, kind: 'image', saveAs: where === 'copy', data, formats: [ext] });
    if (!res) return false;
    snackbar(where === 'over' ? '저장했습니다.' : '사본을 저장했습니다.');
    return true;
   } catch (e) { root.WUI.dialog({ icon: 'warning', title: '저장하지 못했습니다', body: String(e && e.message || e), size: 'narrow' }); return false; }
   async function menuChoice() {
    return root.WUI.dialog({ icon: 'image', title: '편집한 이미지 저장', body: '원본을 바꾸거나 사본으로 저장할 수 있습니다.', size: 'narrow', actions: [{ label: '취소', value: null }, { label: '사본으로 저장', value: 'copy' }, { label: '원본에 저장', value: 'over', kind: 'filled', default: true }] });
   }
  }

  // ---------- audio / video ----------
  mountMedia() {
   const audio = AUDIO.test(this.ext);
   const el = h(audio ? 'audio.vw-media' : 'video.vw-media', { src: this.url, controls: '', preload: 'metadata', playsinline: '' });
   const name = h('div.vw-medianame', null, h('span.ficon.media', { html: icon(audio ? 'audio' : 'video') }), h('span.t-title-m', { text: (this.ctx.doc && this.ctx.doc.fileName) || '' }));
   const stage = h('div.vw-mediastage' + (audio ? '.audio' : ''), null, audio ? name : null, el);
   this.body.append(stage);
   this.focusEl = el;
   el.addEventListener('error', () => { stage.innerHTML = ''; stage.append(h('div.empty', null, h('div.art', { html: icon(audio ? 'audio' : 'video') }), h('h3', { text: '재생할 수 없습니다' }), h('span', { text: '이 파일의 코덱은 이 기기에서 지원하지 않을 수 있습니다.' }))); });
   el.addEventListener('loadedmetadata', () => { if (!audio && el.videoWidth) this.info = el.videoWidth + ' × ' + el.videoHeight; this.duration = el.duration; });
   const rates = [0.5, 0.75, 1, 1.25, 1.5, 2];
   const rateBtn = h('button.tsel', { type: 'button' }, h('span.v', { text: '1배속' }), h('span', { html: icon('chevron_down') }));
   rateBtn.addEventListener('click', () => menu(rateBtn, rates.map(r => ({ label: r + '배속', check: el.playbackRate === r, value: r }))).then(r => { if (r) { el.playbackRate = r; rateBtn.querySelector('.v').textContent = r + '배속'; } }));
   this.toolbar.append(rateBtn);
   if (!audio) this.toolbar.append(iconButton('fullscreen', '전체 화면', () => el.requestFullscreen && el.requestFullscreen().catch(() => {})));
   this.media = el;
  }

  menus() { return [{ label: '보기', items: () => this.kind === 'image' || this.kind === 'pdf' ? [{ label: '전체 화면', icon: 'fullscreen', run: () => document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}) }] : [{ label: '재생/일시정지', icon: 'play', key: 'Space', run: () => this.media && (this.media.paused ? this.media.play() : this.media.pause()) }] }]; }
  stats() {
   const out = [];
   if (this.info) out.push([this.kind === 'image' ? '해상도' : '화면 크기', this.info]);
   if (this.duration && isFinite(this.duration)) { const s = Math.round(this.duration); out.push(['길이', Math.floor(s / 60) + '분 ' + (s % 60) + '초']); }
   return out;
  }
  getModel() { return this.model; }
  printHtml() {
   if (this.kind === 'image') return h('img', { src: this.url, style: { maxWidth: '100%' } });
   if (this.kind === 'pdf') { snackbar('PDF는 PDF 화면의 인쇄 버튼으로 인쇄하세요.'); return null; }
   return null;
  }
  back() { if (this.editing) { this.editing.finish(false); return true; } return false; }
  destroy() {
   if (this.ro) this.ro.disconnect();
   if (this.io) this.io.disconnect();
   if (this.media) { this.media.pause(); this.media.removeAttribute('src'); this.media.load(); }
   if (this.pdfId) this.ctx.host.call('pdfClose', { id: this.pdfId }).catch(() => {});
   if (this.url && this.url.startsWith('blob:')) URL.revokeObjectURL(this.url);
  }
 }
 root.WViewer = Viewer;
})(window);
