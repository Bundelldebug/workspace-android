// Viewer & PDF Studio for files that are opened: PDF (unified PC & Android), images, audio and video.
(function (root) {
 'use strict';
 const { h, icon, iconButton, button, menu, dialog, prompt, snackbar } = root.WUI;
 const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif', mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac' };
 const AUDIO = /^(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/;
 const EDITABLE = /^(png|jpe?g|webp|bmp|gif)$/;

 class Viewer {
  constructor(ctx, model) {
   this.ctx = ctx; this.model = model;
   this.ext = (ctx.doc && ctx.doc.ext) || '';
   this.kind = model.kind;
   this.pdfIds = [];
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

  // ---------- Unified PDF Studio (Windows & Android) ----------
  async mountPdf() {
   const wrap = h('div.vw-pdf');
   this.body.append(wrap);
   if (this.ctx.host.platform === 'windows' || this.ctx.host.platform === 'android') {
    const b64 = root.WZip.b64encode(this.model.bytes);
    let pw = '', info = null;
    for (let tries = 0; tries < 5; tries++) {
     try {
      info = await this.ctx.host.call('pdfOpen', { data: b64, password: pw });
      break;
     } catch (e) {
      const msg = String(e && e.message || e);
      if (/PASSWORD_REQUIRED|WRONG_PASSWORD/.test(msg)) {
       const entered = await prompt(msg === 'WRONG_PASSWORD' ? '암호가 올바르지 않습니다' : '암호가 필요한 PDF', '', { label: '암호', type: 'password' });
       if (entered == null) { wrap.append(h('div.empty', null, h('div.art', { html: icon('lock') }), h('h3', { text: '잠긴 PDF 문서' }), h('span', { text: '암호 입력이 취소되었습니다.' }))); return; }
       pw = entered;
       continue;
      }
      if (this.ctx.host.platform === 'windows' && /지원하지 않는/.test(msg)) break;
      wrap.append(h('div.empty', null, h('div.art', { html: icon('pdf') }), h('h3', { text: 'PDF를 열 수 없습니다' }), h('span', { text: msg })));
      return;
     }
    }
    if (info) {
     this.pdfIds.push(info.id);
     return this.mountPdfStudio(wrap, info);
    }
   }
   // Web fallback
   this.toolbar.hidden = true;
   const frame = h('iframe.vw-frame', { src: this.url + '#view=FitH', title: 'PDF' });
   wrap.append(frame);
   this.focusEl = frame;
  }

  annKey() {
   const doc = this.ctx.doc || {};
   return 'ws.pdfann.' + (doc.fileName || doc.name || 'doc') + '.' + (this.model.bytes ? this.model.bytes.length : 0);
  }
  loadAnn() {
   try { return JSON.parse(localStorage.getItem(this.annKey()) || '{}') || {}; } catch (_) { return {}; }
  }
  saveAnn() {
   try { localStorage.setItem(this.annKey(), JSON.stringify(this.ann)); } catch (_) { /* ignore quota */ }
  }

  mountPdfStudio(wrap, info) {
   this.toolbar.hidden = false;
   this.toolbar.innerHTML = '';
   wrap.innerHTML = '';
   this.ann = this.loadAnn();
   // Virtual page list supports reorder, rotate, delete, merge from multiple PDFs
   const pagesList = [];
   for (let i = 0; i < (info.pages || 0); i++) {
    const sz = info.sizes && info.sizes[i] ? info.sizes[i] : [595.28, 841.89];
    pagesList.push({ pid: info.id, idx: i, key: info.id + ':' + i, w: sz[0] || 595.28, h: sz[1] || 841.89, rot: 0 });
   }
   this.pdfPagesList = pagesList;
   let zoom = 1, activeTool = null, drawColor = '#F9AB00', curPage = 0, sigData = null;
   let textCache = null, searchHits = [], searchIdx = -1;

   const label = h('span.t-label-l.vw-cnt', { text: '1 / ' + pagesList.length });
   const thumbs = h('nav.vw-thumbs', { hidden: true, 'aria-label': '페이지 미리보기' });
   const pagesEl = h('div.vw-pages');
   const side = h('aside.side.vw-side', { hidden: true });
   wrap.append(thumbs, pagesEl, side);

   const toolBtns = {};
   const setTool = t => {
    activeTool = activeTool === t ? null : t;
    Object.keys(toolBtns).forEach(k => toolBtns[k].classList.toggle('on', k === activeTool));
    pagesEl.classList.toggle('annotating', activeTool === 'pen' || activeTool === 'hl' || activeTool === 'note' || activeTool === 'sig' || activeTool === 'text');
   };

   const targetW = () => Math.max(240, Math.min((pagesEl.clientWidth || 800) - 48, 960) * zoom);
   const setZoom = z => {
    zoom = Math.max(0.5, Math.min(3, z));
    renderPages();
   };

   const ensureText = async () => {
    if (textCache) return textCache;
    textCache = root.WPdf ? await root.WPdf.extractPagesText(this.model.bytes) : [];
    return textCache;
   };

   const openSearchPanel = () => {
    side.hidden = false; side.innerHTML = '';
    const q = h('input', { placeholder: 'PDF 내 텍스트 검색', 'aria-label': '검색어' });
    const status = h('div.t-body-s.muted');
    const results = h('div.stack', { style: { gap: '6px' } });
    const runSearch = async () => {
     const needle = q.value.trim().toLowerCase();
     results.innerHTML = ''; searchHits = []; searchIdx = -1;
     if (!needle) { status.textContent = ''; return; }
     const texts = await ensureText();
     if (!texts.length) { status.textContent = '추출할 수 있는 텍스트 스트림이 없습니다 (이미지 스캔 PDF).'; return; }
     texts.forEach((txt, pi) => {
      const pos = txt.toLowerCase().indexOf(needle);
      if (pos >= 0) {
       searchHits.push(pi);
       const snippet = txt.slice(Math.max(0, pos - 20), Math.min(txt.length, pos + needle.length + 40));
       const card = h('button.vw-hit.sl', { type: 'button' }, h('b', { text: (pi + 1) + '쪽' }), h('div.t-body-s', { text: '…' + snippet + '…' }));
       card.onclick = () => jumpToPage(pi);
       results.append(card);
      }
     });
     status.textContent = searchHits.length ? (searchHits.length + '개 영역에서 발견') : '일치하는 텍스트가 없습니다.';
    };
    const copyAll = async () => {
     const texts = await ensureText();
     if (!texts.length) return snackbar('추출할 텍스트가 없습니다.');
     try { await navigator.clipboard.writeText(texts.join('\n\n')); snackbar('추출한 텍스트를 복사했습니다.'); }
     catch (_) { snackbar('복사에 실패했습니다.'); }
    };
    q.addEventListener('keydown', e => { if (e.key === 'Enter') runSearch(); });
    side.append(
     h('header', null, h('h3', { text: '텍스트 검색·복사' }), iconButton('close', '닫기', () => { side.hidden = true; })),
     h('div.scroll', null, h('div.stack', { style: { gap: '10px' } },
      h('div.row', { style: { gap: '6px' } }, h('div.field.compact', { style: { flex: 1 } }, q), button('찾기', { kind: 'filled xs', onclick: runSearch })),
      status,
      button('전체 텍스트 복사', { kind: 'tonal xs', icon: 'copy', onclick: copyAll }),
      results)));
    setTimeout(() => q.focus(), 30);
   };

   const openOrganizerPanel = () => {
    side.hidden = false; side.innerHTML = '';
    const list = h('div.stack', { style: { gap: '6px' } });
    const drawList = () => {
     list.innerHTML = '';
     pagesList.forEach((p, i) => {
      const row = h('div.vw-org-row', { class: i === curPage ? 'on' : '' },
       h('span.vw-org-num', { text: (i + 1) + '쪽' + (p.rot ? ' · ' + p.rot + '°' : '') }),
       h('span', { style: { flex: 1 } }),
       iconButton('chevron_up', '위로', () => { if (i > 0) { const [x] = pagesList.splice(i, 1); pagesList.splice(i - 1, 0, x); renderPages(); drawList(); } }, 'sm'),
       iconButton('chevron_down', '아래로', () => { if (i < pagesList.length - 1) { const [x] = pagesList.splice(i, 1); pagesList.splice(i + 1, 0, x); renderPages(); drawList(); } }, 'sm'),
       iconButton('rotate', '90° 회전', () => { p.rot = (p.rot + 90) % 360; renderPages(); drawList(); }, 'sm'),
       iconButton('delete', '페이지 삭제', () => { if (pagesList.length <= 1) return snackbar('최소 1페이지는 남겨야 합니다.'); pagesList.splice(i, 1); renderPages(); drawList(); }, 'sm'));
      list.append(row);
     });
    };
    const mergePdf = async () => {
     try {
      const f = await this.ctx.host.call('pickPdf', {});
      if (!f || !f.data) return;
      const mInfo = await this.ctx.host.call('pdfOpen', { data: f.data, password: '' });
      this.pdfIds.push(mInfo.id);
      for (let i = 0; i < (mInfo.pages || 0); i++) {
       const sz = mInfo.sizes && mInfo.sizes[i] ? mInfo.sizes[i] : [595.28, 841.89];
       pagesList.push({ pid: mInfo.id, idx: i, key: mInfo.id + ':' + i, w: sz[0] || 595.28, h: sz[1] || 841.89, rot: 0 });
      }
      renderPages(); drawList();
      snackbar(f.name + ' (' + mInfo.pages + '쪽)을 뒤에 병합했습니다.');
     } catch (e) { snackbar('병합하지 못했습니다: ' + (e && e.message || e)); }
    };
    const splitPdf = async () => {
     const spec = await prompt('분할 저장할 페이지 범위', '1-' + Math.min(2, pagesList.length), { label: '예: 1-3, 5' });
     if (!spec) return;
     const idxs = root.WPdf.parseRange(spec, pagesList.length);
     if (!idxs.length) return snackbar('유효한 페이지 범위를 입력하세요.');
     await saveComposedPdf(idxs.map(i => pagesList[i]), (this.ctx.doc && this.ctx.doc.name || 'document') + '_split.pdf');
    };
    drawList();
    side.append(
     h('header', null, h('h3', { text: '페이지 구성' }), iconButton('close', '닫기', () => { side.hidden = true; })),
     h('div.scroll', null, h('div.stack', { style: { gap: '10px' } },
      h('div.row', { style: { gap: '6px' } },
       button('PDF 병합', { kind: 'tonal xs', icon: 'merge_pdf', onclick: mergePdf }),
       button('범위 분할 저장', { kind: 'tonal xs', icon: 'split_pdf', onclick: splitPdf })),
      list)));
   };

   const openSignaturePad = () => {
    const cv = h('canvas.vw-sig-canvas', { width: 420, height: 180 });
    const g = cv.getContext('2d');
    g.strokeStyle = '#111827'; g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round';
    let down = false, prev = null;
    cv.addEventListener('pointerdown', e => { down = true; const r = cv.getBoundingClientRect(); prev = [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => { if (!down) return; const r = cv.getBoundingClientRect(); const p = [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; g.beginPath(); g.moveTo(prev[0], prev[1]); g.lineTo(p[0], p[1]); g.stroke(); prev = p; });
    cv.addEventListener('pointerup', () => { down = false; prev = null; });
    dialog({
     title: '서명 만들기', size: 'narrow',
     body: h('div.stack', { style: { gap: '8px' } },
      cv,
      h('div.row', { style: { justifyContent: 'space-between' } },
       h('span.t-body-s.muted', { text: '서명을 그린 뒤 배치할 페이지를 클릭하세요.' }),
       button('지우기', { kind: 'text xs', onclick: () => g.clearRect(0, 0, cv.width, cv.height) }))),
     actions: [{ label: '취소', value: false }, { label: '사용', value: true, default: true }]
    }).then(ok => {
     if (ok) { sigData = cv.toDataURL('image/png'); setTool('sig'); snackbar('배치할 위치를 클릭하세요.'); }
    });
   };

   const renderPageToCanvas = async (p, width) => {
    const r = await this.ctx.host.call('pdfPage', { id: p.pid, index: p.idx, width: width || 1240 });
    const im = await loadImg('data:' + (r.type || 'image/jpeg') + ';base64,' + r.data);
    const rot = p.rot || 0;
    const cw = rot % 180 ? im.naturalHeight : im.naturalWidth;
    const ch = rot % 180 ? im.naturalWidth : im.naturalHeight;
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d');
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, cw, ch);
    g.save();
    g.translate(cw / 2, ch / 2); g.rotate(rot * Math.PI / 180);
    g.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2);
    g.restore();
    const pa = this.ann[p.key];
    if (pa) {
     (pa.stamps || []).forEach(stm => {
      g.save();
      g.translate(cw / 2, ch / 2); g.rotate(-28 * Math.PI / 180);
      g.globalAlpha = 0.22;
      g.font = 'bold ' + Math.round(cw * 0.14) + 'px "Malgun Gothic", sans-serif';
      g.fillStyle = stm.color || '#D93025';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(stm.text, 0, 0);
      g.restore();
     });
     (pa.strokes || []).forEach(st => {
      if (!st.pts || st.pts.length < 2) return;
      g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = st.color || '#F9AB00';
      g.globalAlpha = st.kind === 'hl' ? 0.36 : 1;
      g.lineWidth = (st.kind === 'hl' ? 0.028 : 0.0045) * cw;
      g.beginPath();
      st.pts.forEach((pt, idx) => idx ? g.lineTo(pt[0] * cw, pt[1] * ch) : g.moveTo(pt[0] * cw, pt[1] * ch));
      g.stroke(); g.restore();
     });
     for (const sig of (pa.sigs || [])) {
      const sim = await loadImg(sig.url);
      g.drawImage(sim, sig.x * cw, sig.y * ch, sig.w * cw, sig.h * ch);
     }
     (pa.texts || []).forEach(tx => {
      const nx = tx.x * cw, ny = tx.y * ch;
      g.fillStyle = tx.color || '#1F1F1F';
      g.font = 'bold ' + Math.round((tx.size || 16) * cw / 680) + 'px "Malgun Gothic", sans-serif';
      g.textBaseline = 'top';
      String(tx.text || '').split('\n').forEach((ln, li) => g.fillText(ln, nx, ny + li * Math.round((tx.size || 16) * 1.3 * cw / 680)));
     });
     (pa.notes || []).forEach(nt => {
      const nx = nt.x * cw, ny = nt.y * ch;
      g.fillStyle = '#FFF59D'; g.strokeStyle = '#E6B800'; g.lineWidth = 2;
      g.fillRect(nx, ny, 220, 44); g.strokeRect(nx, ny, 220, 44);
      g.fillStyle = '#1F1F1F'; g.font = '18px "Malgun Gothic", sans-serif';
      g.fillText(String(nt.text || '').slice(0, 18), nx + 8, ny + 28);
     });
    }
    return cv;
   };

   const saveComposedPdf = async (subset, outName) => {
    if (!root.WPdf) return snackbar('PDF 저장 모듈을 불러오지 못했습니다.');
    snackbar('PDF를 생성하는 중입니다…');
    try {
     const built = [];
     for (const p of subset) {
      const cv = await renderPageToCanvas(p, 1240);
      const dataUrl = cv.toDataURL('image/jpeg', 0.88);
      const rot = p.rot || 0;
      const pw = rot % 180 ? p.h : p.w, ph = rot % 180 ? p.w : p.h;
      built.push({ jpeg: root.WPdf.b64ToBytes(dataUrl), w: cv.width, h: cv.height, pw, ph });
     }
     const bytes = root.WPdf.buildPdfFromPages(built);
     const res = await this.ctx.host.call('saveFile', {
      path: '', name: outName || ((this.ctx.doc && this.ctx.doc.name || '문서') + '_studio.pdf'),
      ext: 'pdf', kind: 'pdf', saveAs: true, data: root.WZip.b64encode(bytes), formats: ['pdf']
     });
     if (res) snackbar('PDF를 저장했습니다.');
    } catch (e) { snackbar('PDF 저장 실패: ' + (e && e.message || e)); }
   };

   const exportPagePng = async () => {
    const p = pagesList[curPage]; if (!p) return;
    try {
     const cv = await renderPageToCanvas(p, 1440);
     const url = cv.toDataURL('image/png');
     const b64 = url.slice(url.indexOf(',') + 1);
     await this.ctx.host.call('saveFile', { path: '', name: ((this.ctx.doc && this.ctx.doc.name) || 'page') + '_' + (curPage + 1) + '.png', ext: 'png', kind: 'image', saveAs: true, data: b64, formats: ['png'] });
     snackbar((curPage + 1) + '쪽을 PNG로 저장했습니다.');
    } catch (e) { snackbar('PNG 저장 실패: ' + (e && e.message || e)); }
   };

   const openStampDialog = async () => {
    const presetSel = h('select', null, [['대외비', '대외비'], ['사본', '사본'], ['승인', '승인'], ['검토 완료', '검토 완료'], ['초안', '초안'], ['custom', '직접 입력']].map(([v, l]) => h('option', { value: v, text: l })));
    const customIn = h('input', { placeholder: '직접 입력 문구' });
    const colIn = h('input', { type: 'color', value: '#D93025', style: { width: '56px', height: '32px', border: '0', padding: '0' } });
    const scopeSel = h('select', null, h('option', { value: 'cur', text: '현재 페이지만' }), h('option', { value: 'all', text: '모든 페이지' }));
    const ok = await dialog({
     title: '워터마크 스탬프', size: 'narrow',
     body: h('div.stack', null,
      h('div.field', null, h('label', { text: '문구 선택' }), presetSel),
      h('div.field', null, h('label', { text: '직접 입력' }), customIn),
      h('div.field', null, h('label', { text: '적용 범위' }), scopeSel),
      h('div.row', null, h('span', { text: '색상' }), colIn)),
     actions: [{ label: '스탬프 제거', value: 'clear' }, { label: '취소', value: false }, { label: '적용', value: true, default: true }]
    });
    if (!ok) return;
    const targets = scopeSel.value === 'all' ? pagesList : [pagesList[curPage]];
    if (ok === 'clear') {
     targets.forEach(p => { if (this.ann[p.key]) delete this.ann[p.key].stamps; });
    } else {
     const text = presetSel.value === 'custom' ? customIn.value.trim() : presetSel.value;
     if (!text) return snackbar('스탬프 문구를 입력하세요.');
     targets.forEach(p => { this.ann[p.key] = this.ann[p.key] || { strokes: [], notes: [], sigs: [], texts: [] }; this.ann[p.key].stamps = [{ text, color: colIn.value }]; });
    }
    this.saveAnn(); renderPages();
   };

   let thumbIo = null;
   const renderThumbs = () => {
    if (thumbs.hidden) return;
    if (thumbIo) thumbIo.disconnect();
    thumbs.innerHTML = '';
    thumbIo = new IntersectionObserver(async ents => {
     for (const en of ents) {
      if (!en.isIntersecting) continue;
      const btn = en.target; if (btn.dataset.loaded) continue;
      btn.dataset.loaded = '1';
      const p = pagesList[+btn.dataset.vi];
      try {
       const r = await this.ctx.host.call('pdfPage', { id: p.pid, index: p.idx, width: 180 });
       const ph = btn.querySelector('.vw-thumb-ph');
       if (ph) ph.replaceWith(h('img', { src: 'data:' + (r.type || 'image/jpeg') + ';base64,' + r.data, alt: '' }));
      } catch (_) { btn.dataset.loaded = ''; }
     }
    }, { root: thumbs, threshold: 0.1 });
    pagesList.forEach((p, vi) => {
     const b = h('button.vw-thumb-btn' + (vi === curPage ? '.on' : ''), { type: 'button', 'data-vi': vi },
      h('div.vw-thumb-ph'), h('span', { text: (vi + 1) + '쪽' }));
     b.onclick = () => { jumpToPage(vi); curPage = vi; thumbs.querySelectorAll('.vw-thumb-btn').forEach((x, k) => x.classList.toggle('on', k === vi)); };
     thumbs.append(b);
     thumbIo.observe(b);
    });
   };
   const toggleThumbs = () => {
    thumbs.hidden = !thumbs.hidden;
    if (!thumbs.hidden) renderThumbs();
   };

   const drawOverlay = (cv, key) => {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    const pa = this.ann[key]; if (!pa) return;
    (pa.stamps || []).forEach(stm => {
     g.save();
     g.translate(cv.width / 2, cv.height / 2); g.rotate(-28 * Math.PI / 180);
     g.globalAlpha = 0.22;
     g.font = 'bold ' + Math.round(cv.width * 0.14) + 'px "Malgun Gothic", sans-serif';
     g.fillStyle = stm.color || '#D93025';
     g.textAlign = 'center'; g.textBaseline = 'middle';
     g.fillText(stm.text, 0, 0);
     g.restore();
    });
    (pa.strokes || []).forEach(st => {
     if (!st.pts || st.pts.length < 2) return;
     g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = st.color || '#F9AB00';
     g.globalAlpha = st.kind === 'hl' ? 0.36 : 1;
     g.lineWidth = (st.kind === 'hl' ? 0.028 : 0.0045) * cv.width;
     g.beginPath();
     st.pts.forEach((pt, i) => i ? g.lineTo(pt[0] * cv.width, pt[1] * cv.height) : g.moveTo(pt[0] * cv.width, pt[1] * cv.height));
     g.stroke(); g.restore();
    });
    (pa.sigs || []).forEach(sig => {
     const im = new Image(); im.onload = () => g.drawImage(im, sig.x * cv.width, sig.y * cv.height, sig.w * cv.width, sig.h * cv.height); im.src = sig.url;
    });
   };

   const renderNotes = (layer, key) => {
    layer.innerHTML = '';
    const pa = this.ann[key]; if (!pa) return;
    (pa.notes || []).forEach((nt, idx) => {
     const pin = h('button.vw-note-pin', { type: 'button', title: nt.text, style: { left: (nt.x * 100) + '%', top: (nt.y * 100) + '%' }, text: nt.text.slice(0, 24) });
     pin.onclick = async e => {
      e.stopPropagation();
      const val = await prompt('스티커 메모', nt.text, { label: '비우면 삭제' });
      if (val == null) return;
      if (!val.trim()) pa.notes.splice(idx, 1); else nt.text = val.trim();
      this.saveAnn(); renderNotes(layer, key);
     };
     layer.append(pin);
    });
    (pa.texts || []).forEach((tx, idx) => {
     const pin = h('button.vw-text-pin', { type: 'button', style: { left: (tx.x * 100) + '%', top: (tx.y * 100) + '%', color: tx.color || '#1F1F1F' }, text: tx.text });
     pin.onclick = async e => {
      e.stopPropagation();
      const val = await prompt('텍스트 상자 편집', tx.text, { label: '비우면 삭제' });
      if (val == null) return;
      if (!val.trim()) pa.texts.splice(idx, 1); else tx.text = val.trim();
      this.saveAnn(); renderNotes(layer, key);
     };
     layer.append(pin);
    });
   };

   let io = null;
   const jumpToPage = i => {
    const el = pagesEl.querySelector('[data-vi="' + i + '"]');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
   };
   const renderPages = () => {
    if (io) io.disconnect();
    pagesEl.innerHTML = '';
    const wPx = targetW();
    label.textContent = (Math.min(curPage, pagesList.length - 1) + 1) + ' / ' + pagesList.length;
    io = new IntersectionObserver(async ents => {
     for (const en of ents) {
      const card = en.target;
      const vi = +card.dataset.vi;
      const p = pagesList[vi];
      if (!p) continue;
      if (en.isIntersecting && !card.dataset.loaded) {
       card.dataset.loaded = '1';
       try {
        const r = await this.ctx.host.call('pdfPage', { id: p.pid, index: p.idx, width: Math.round(Math.max(480, wPx * (devicePixelRatio || 1))) });
        const img = h('img', { src: 'data:' + (r.type || 'image/jpeg') + ';base64,' + r.data, alt: (vi + 1) + '쪽', draggable: 'false' });
        if (p.rot) img.style.transform = 'rotate(' + p.rot + 'deg)';
        card.prepend(img);
       } catch (_) { card.dataset.loaded = ''; }
      }
      if (en.isIntersecting && en.intersectionRatio > 0.35) { curPage = vi; label.textContent = (vi + 1) + ' / ' + pagesList.length; }
     }
    }, { root: pagesEl, threshold: [0, 0.35] });
    this.io = io;

    pagesList.forEach((p, vi) => {
     const pw = p.rot % 180 ? p.h : p.w, ph = p.rot % 180 ? p.w : p.h;
     const hPx = Math.round(wPx * (ph / Math.max(1, pw)));
     const card = h('div.vw-page', { 'data-vi': vi, style: { width: wPx + 'px', height: hPx + 'px' } });
     const ov = h('canvas.vw-ov', { width: Math.round(wPx), height: hPx });
     const nLayer = h('div.vw-notes');
     drawOverlay(ov, p.key);
     renderNotes(nLayer, p.key);
     ov.addEventListener('pointerdown', async e => {
      if (!activeTool) return;
      const r = ov.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height;
      this.ann[p.key] = this.ann[p.key] || { strokes: [], notes: [], sigs: [], texts: [] };
      const pa = this.ann[p.key];
      pa.texts = pa.texts || [];
      if (activeTool === 'note') {
       const text = await prompt('스티커 메모 추가', '', { label: '메모 내용' });
       if (text && text.trim()) { pa.notes.push({ x: nx, y: ny, text: text.trim() }); this.saveAnn(); renderNotes(nLayer, p.key); }
       return;
      }
      if (activeTool === 'text') {
       const text = await prompt('텍스트 상자 추가', '', { label: '표시할 문구' });
       if (text && text.trim()) { pa.texts.push({ x: nx, y: ny, text: text.trim(), color: '#1F1F1F', size: 16 }); this.saveAnn(); renderNotes(nLayer, p.key); }
       return;
      }
      if (activeTool === 'sig' && sigData) {
       pa.sigs.push({ x: Math.max(0, nx - 0.12), y: Math.max(0, ny - 0.05), w: 0.24, h: 0.10, url: sigData });
       this.saveAnn(); drawOverlay(ov, p.key); setTool(null);
       return;
      }
      if (activeTool === 'pen' || activeTool === 'hl') {
       e.preventDefault(); ov.setPointerCapture(e.pointerId);
       const st = { kind: activeTool, color: activeTool === 'hl' ? '#F9AB00' : drawColor, pts: [[nx, ny]] };
       pa.strokes.push(st);
       const mv = ev => {
        const rr = ov.getBoundingClientRect();
        st.pts.push([(ev.clientX - rr.left) / rr.width, (ev.clientY - rr.top) / rr.height]);
        drawOverlay(ov, p.key);
       };
       const up = () => { this.saveAnn(); ov.removeEventListener('pointermove', mv); ov.removeEventListener('pointerup', up); };
       ov.addEventListener('pointermove', mv); ov.addEventListener('pointerup', up);
      }
     });
     card.append(ov, nLayer);
     pagesEl.append(card);
     io.observe(card);
    });
   };

   toolBtns.hl = iconButton('highlight', '형광펜', () => setTool('hl'));
   toolBtns.pen = iconButton('edit', '펜', () => { drawColor = '#D93025'; setTool('pen'); });
   toolBtns.text = iconButton('textbox_pdf', '텍스트 상자', () => setTool('text'));
   toolBtns.note = iconButton('comment', '스티커 메모', () => setTool('note'));
   toolBtns.sig = iconButton('signature', '서명', () => openSignaturePad());
   this.toolbar.append(
    iconButton('sorter', '페이지 미리보기', toggleThumbs),
    label, h('span.vsep'),
    iconButton('zoom_out', '축소', () => setZoom(zoom / 1.25)),
    iconButton('zoom_in', '확대', () => setZoom(zoom * 1.25)),
    h('span.vsep'),
    iconButton('search', '텍스트 검색·복사', openSearchPanel),
    iconButton('view_sidebar', '페이지 구성·병합·분할', openOrganizerPanel),
    h('span.vsep'),
    toolBtns.hl, toolBtns.pen, toolBtns.text, toolBtns.note, toolBtns.sig,
    iconButton('stamp', '워터마크 스탬프', openStampDialog),
    h('span.vsep'),
    button('PNG', { kind: 'text xs', icon: 'image', onclick: exportPagePng }),
    button('PDF 저장', { kind: 'tonal xs', icon: 'save', onclick: () => saveComposedPdf(pagesList) })
   );
   renderPages();
   this.focusEl = pagesEl;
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
    stage.setPointerCapture(e.pointerId);
    const sx = e.clientX - x, sy = e.clientY - y;
    const mv = ev => { x = ev.clientX - sx; y = ev.clientY - sy; fit = false; apply(); };
    const up = () => { stage.removeEventListener('pointermove', mv); stage.removeEventListener('pointerup', up); };
    stage.addEventListener('pointermove', mv); stage.addEventListener('pointerup', up);
   });
   stage.addEventListener('dblclick', e => { if (fit) setZ(1, e.clientX, e.clientY); else { fit = true; apply(); } });
   let pinch = null;
   stage.addEventListener('touchstart', e => { if (e.touches.length === 2) { const [a, b] = e.touches; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z }; } }, { passive: true });
   stage.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) { const [a, b] = e.touches; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); setZ(pinch.z * d / pinch.d, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); } }, { passive: true });
   stage.addEventListener('touchend', () => { pinch = null; });
   stage.addEventListener('keydown', e => { if (e.key === '+' || e.key === '=') setZ(z * 1.25); if (e.key === '-') setZ(z / 1.25); if (e.key === '0') { fit = true; apply(); } if (e.key.toLowerCase() === 'r') { rot = (rot + 90) % 360; apply(); } });
   zoomLabel.addEventListener('click', () => menu(zoomLabel, [{ label: '맞춤', check: fit, value: 'fit' }, { label: '실제 크기 (100%)', value: 1 }, { label: '200%', value: 2 }, { label: '50%', value: .5 }]).then(v => { if (v === 'fit') { fit = true; apply(); } else if (v) setZ(v); }));
   this.toolbar.append(iconButton('zoom_out', '축소', () => setZ(z / 1.25)), zoomLabel, iconButton('zoom_in', '확대', () => setZ(z * 1.25)), h('span.vsep'),
    iconButton('rotate', '회전 (R)', () => { rot = (rot + 90) % 360; apply(); }));
   if (EDITABLE.test(this.ext)) this.toolbar.append(h('span.vsep'), button('편집', { icon: 'edit', kind: 'tonal', onclick: () => this.editImage(img) }));
   if (root.ResizeObserver) { this.ro = new ResizeObserver(apply); this.ro.observe(stage); }
  }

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
   const copy = () => { const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; c.getContext('2d').drawImage(canvas, 0, 0); return c; };
   const transform = (w, hgt, fn) => { snap(); const c = document.createElement('canvas'); c.width = w; c.height = hgt; fn(c.getContext('2d')); canvas.width = w; canvas.height = hgt; g.drawImage(c, 0, 0); };
   const rotate = dir => { const src = copy(); transform(canvas.height, canvas.width, cg => { cg.translate(cg.canvas.width / 2, cg.canvas.height / 2); cg.rotate(dir * Math.PI / 2); cg.drawImage(src, -src.width / 2, -src.height / 2); }); };
   const flip = horiz => { const src = copy(); transform(canvas.width, canvas.height, cg => { if (horiz) { cg.translate(cg.canvas.width, 0); cg.scale(-1, 1); } else { cg.translate(0, cg.canvas.height); cg.scale(1, -1); } cg.drawImage(src, 0, 0); }); };
   const toImg = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height }; };
   const toolBtns = {};
   const setTool = t => { tool = tool === t ? null : t; Object.keys(toolBtns).forEach(k => toolBtns[k].classList.toggle('on', k === tool)); crop.hidden = tool !== 'crop'; cropBar.hidden = tool !== 'crop'; if (tool === 'crop') placeCrop(0, 0, canvas.width, canvas.height); };
   canvas.addEventListener('pointerdown', e => {
    if (tool !== 'pen' && tool !== 'marker') return;
    e.preventDefault(); canvas.setPointerCapture(e.pointerId); snap();
    const scale = canvas.width / canvas.getBoundingClientRect().width;
    g.save(); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = color;
    if (tool === 'marker') { g.globalAlpha = .35; g.globalCompositeOperation = 'multiply'; g.lineWidth = 22 * scale; } else g.lineWidth = 4 * scale;
    let p = toImg(e); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x + .01, p.y); g.stroke();
    const pts = [p], base = tool === 'marker' ? g.getImageData(0, 0, canvas.width, canvas.height) : null;
    const mv = ev => { p = toImg(ev); pts.push(p); if (base) { g.putImageData(base, 0, 0); g.beginPath(); g.moveTo(pts[0].x, pts[0].y); pts.forEach(q => g.lineTo(q.x, q.y)); g.stroke(); } else { g.lineTo(p.x, p.y); g.stroke(); } };
    const up = () => { g.restore(); canvas.removeEventListener('pointermove', mv); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up); };
    canvas.addEventListener('pointermove', mv); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
   });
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
   const cropBar = h('div.vw-cropbar', { hidden: true }, button('취소', { kind: 'text', onclick: () => setTool('crop') }), button('자르기', { kind: 'filled', icon: 'crop', onclick: () => { const src = copy(), c = Object.assign({}, cr); transform(Math.round(c.w), Math.round(c.h), cg => cg.drawImage(src, -Math.round(c.x), -Math.round(c.y))); setTool('crop'); } }));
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
    if (saveIt) img.src = canvas.toDataURL();
    this.editing = null;
   };
   this.toolbar.append(undoBtn, redoBtn, h('span.vsep'), iconButton('rotate_left', '왼쪽으로 회전', () => rotate(-1)), iconButton('rotate', '오른쪽으로 회전', () => rotate(1)),
    iconButton('flip_h', '좌우 뒤집기', () => flip(true)), iconButton('flip_v', '상하 뒤집기', () => flip(false)), h('span.vsep'),
    toolBtns.crop, toolBtns.pen, toolBtns.marker, swatch);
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
   const where = doc.path ? await root.WUI.dialog({ icon: 'image', title: '편집한 이미지 저장', body: '원본을 바꾸거나 사본으로 저장할 수 있습니다.', size: 'narrow', actions: [{ label: '취소', value: null }, { label: '사본으로 저장', value: 'copy' }, { label: '원본에 저장', value: 'over', kind: 'filled', default: true }] }) : 'copy';
   if (!where) return false;
   try {
    const res = await this.ctx.host.call('saveFile', { path: where === 'over' ? doc.path : '', name: (doc.name || '이미지') + (where === 'copy' && doc.path ? ' 편집' : '') + '.' + ext, ext, kind: 'image', saveAs: where === 'copy', data, formats: [ext] });
    if (!res) return false;
    snackbar(where === 'over' ? '저장했습니다.' : '사본을 저장했습니다.');
    return true;
   } catch (e) { root.WUI.dialog({ icon: 'warning', title: '저장하지 못했습니다', body: String(e && e.message || e), size: 'narrow' }); return false; }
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
   if (this.pdfPagesList) out.push(['페이지', this.pdfPagesList.length + '쪽']);
   return out;
  }
  getModel() { return this.model; }
  printHtml() {
   if (this.kind === 'image') return h('img', { src: this.url, style: { maxWidth: '100%' } });
   if (this.kind === 'pdf') { snackbar('PDF는 PDF 스튜디오의 PDF 저장 또는 인쇄 기능을 이용하세요.'); return null; }
   return null;
  }
  back() { if (this.editing) { this.editing.finish(false); return true; } return false; }
  destroy() {
   if (this.ro) this.ro.disconnect();
   if (this.io) this.io.disconnect();
   if (this.media) { this.media.pause(); this.media.removeAttribute('src'); this.media.load(); }
   for (const id of this.pdfIds) this.ctx.host.call('pdfClose', { id }).catch(() => {});
   if (this.url && this.url.startsWith('blob:')) URL.revokeObjectURL(this.url);
  }
 }
 function loadImg(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
 }
 root.WViewer = Viewer;
})(window);
