// QR code dialog shared by documents and slides: a link or text, Wi-Fi details, or a contact.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, bytes = s => new TextEncoder().encode(s).length;
 const KINDS = [['text', '링크 · 글'], ['wifi', '와이파이'], ['card', '연락처']], COLORS = [['#000000', '검정'], ['#174EA6', '파랑'], ['#0D652D', '초록'], ['#A50E0E', '빨강']];
 const q = s => s.replace(/([\\;,:"])/g, '\\$1'), v = s => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
 function payload(f) {
  const t = k => String(f[k] || '').trim();
  if (f.kind === 'wifi') return t('ssid') ? 'WIFI:T:' + (f.pass ? 'WPA' : 'nopass') + ';S:' + q(t('ssid')) + ';' + (f.pass ? 'P:' + q(f.pass) + ';' : '') + ';' : '';
  if (f.kind === 'card') return t('name') ? ['BEGIN:VCARD', 'VERSION:3.0', 'N:' + v(t('name')) + ';;;;', 'FN:' + v(t('name')), t('org') && 'ORG:' + v(t('org')), t('tel') && 'TEL:' + v(t('tel')), t('mail') && 'EMAIL:' + v(t('mail')), 'END:VCARD'].filter(Boolean).join('\r\n') : '';
  const s = t('text'); return /^www\.\S+$/i.test(s) ? 'https://' + s : s;
 }
 // → { src, info } or null
 async function ask(old) {
  const f = Object.assign({ kind: 'text', color: COLORS[0][0] }, old), img = h('img', { alt: 'QR 코드 미리보기' }), note = h('p.t-body-s.muted', { style: { margin: 0 } }), form = h('div.stack'), box = h('div.qr-view', null, img);
  const kind = h('select', null, KINDS.map(([k, l]) => h('option', { value: k, text: l, selected: k === f.kind || null }))), color = h('select', null, COLORS.map(([k, l]) => h('option', { value: k, text: l, selected: k === f.color || null })));
  let src = null;
  const draw = () => {
   const p = payload(f); src = p ? root.WQr.dataUrl(p, f.color) : null; img.hidden = !src; if (src) img.src = src;
   note.textContent = src ? (f.kind === 'text' && /^https?:\/\//i.test(p) ? p + '로 연결됩니다.' : f.kind === 'wifi' ? '찍으면 이 와이파이에 연결할 수 있습니다. 비밀번호가 코드에 그대로 들어갑니다.' : f.kind === 'card' ? '찍으면 연락처로 저장할 수 있습니다.' : '찍으면 이 글이 보입니다.')
    : p ? '내용이 너무 깁니다. ' + (bytes(p) - root.WQr.maxBytes) + '바이트를 줄여 주세요.' : f.kind === 'wifi' ? '와이파이 이름을 입력하세요.' : f.kind === 'card' ? '이름을 입력하세요.' : '링크나 글을 입력하세요.';
  };
  const field = (k, label, ph, tag) => { const i = h(tag || 'input', { placeholder: ph || '', rows: tag ? '4' : null, 'data-k': k }); i.value = f[k] || ''; i.addEventListener('input', () => { f[k] = i.value; draw(); }); return h('div.field', null, h('label', { text: label }), i); };
  const build = () => {
   form.replaceChildren(...(f.kind === 'wifi' ? [field('ssid', '와이파이 이름'), field('pass', '비밀번호', '없으면 비워 두세요')] : f.kind === 'card' ? [field('name', '이름'), field('org', '회사'), field('tel', '전화번호'), field('mail', '이메일')] : [field('text', '링크나 글', 'https://', 'textarea')]));
   draw();
  };
  kind.addEventListener('change', () => { f.kind = kind.value; build(); }); color.addEventListener('change', () => { f.color = color.value; draw(); }); build();
  const ok = await dialog({ title: old ? 'QR 코드 고치기' : 'QR 코드 넣기', body: h('div.qr-form', null, h('div.stack', null, h('div.field', null, h('label', { text: '종류' }), kind), form, h('div.field', null, h('label', { text: '색' }), color)), h('div.stack', null, box, note)),
   actions: [{ label: '취소', value: false }, { label: old ? '바꾸기' : '넣기', value: true, default: true }] });
  if (!ok) return null;
  if (!src) { snackbar(payload(f) ? '내용이 너무 길어 QR 코드를 만들지 못했습니다.' : 'QR 코드에 넣을 내용이 없습니다.'); return null; }
  return { src, info: f };
 }
 async function docs(ed, img) {
  const r = ed.range(); let old = null; if (img && img.dataset.qr) try { old = JSON.parse(img.dataset.qr); } catch (_) { /* made by something else */ }
  const x = await ask(old); if (!x) return;
  if (old) { img.src = x.src; img.dataset.qr = JSON.stringify(x.info); ed.dirty(); ed.snapshot(); return; }
  ed.restoreRange(r); ed.insertHtml('<img src="' + x.src + '" width="150" height="150" alt="QR 코드" data-qr="' + root.WXml.escHtml(JSON.stringify(x.info)) + '">'); ed.snapshot();
 }
 async function slides(ed, it) {
  const x = await ask(it && it.qr); if (!x) return;
  if (it) { it.src = x.src; it.qr = x.info; ed.refreshItem(it); ed.changed(true); return; }
  const s = Math.round(Math.min(ed.size.w, ed.size.h) * .37);
  ed.addItem({ id: 'q' + Math.random().toString(36).slice(2, 10), type: 'image', x: Math.round((ed.size.w - s) / 2), y: Math.round((ed.size.h - s) / 2), w: s, h: s, src: x.src, qr: x.info });
 }
 root.WQrCode = { docs, slides, payload };
})(window);
