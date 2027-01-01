// A handwritten signature or a name stamp, placed as a picture in documents and slides.
(function (root) {
 'use strict';
 const { h, dialog, button, snackbar } = root.WUI, KEY = 'ws-sign';
 const INK = [['#111111', WT('검정')], ['#174EA6', WT('파랑')], ['#C5221F', WT('빨강')]], SHAPES = [['round', WT('동그라미')], ['oval', WT('타원')], ['square', WT('네모')]], FACES = [['"Batang","바탕","Noto Serif KR",serif', WT('바탕체')], ['"Gungsuh","궁서","Batang",serif', WT('궁서체')], ['"Malgun Gothic","맑은 고딕",sans-serif', WT('고딕')]];
 const canvas = (w, hh) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; };
 // the letters of a stamp: columns run from right to left
 function layout(name, shape) {
  const l = Array.from(String(name || '').replace(/\s+/g, '')).slice(0, 8), n = l.length; if (!n) return [];
  if (/^[\x21-\x7e]+$/.test(l.join(''))) return l.reverse().map(c => [c]); // Latin letters read across
  if (shape !== 'square') return n <= 4 ? [l] : [l.slice(0, Math.ceil(n / 2)), l.slice(Math.ceil(n / 2))];
  const cols = n <= 1 ? 1 : n <= 6 ? 2 : 3, per = Math.ceil(n / cols), out = []; for (let i = 0; i < n; i += per) out.push(l.slice(i, i + per)); return out;
 }
 function stamp({ name, shape, face, color }) {
  const cols = layout(name, shape); if (!cols.length) return null;
  const rows = Math.max(...cols.map(c => c.length)), H = 420, W = shape === 'oval' ? 290 : 420, c = canvas(W, H), x = c.getContext('2d'), line = 15, pad = line / 2 + 4; x.strokeStyle = x.fillStyle = color; x.lineWidth = line; x.beginPath();
  if (shape === 'square') x.roundRect(pad, pad, W - pad * 2, H - pad * 2, 26); else x.ellipse(W / 2, H / 2, W / 2 - pad, H / 2 - pad, 0, 0, 7); x.stroke();
  // the letters fill a box that fits inside the frame
  const k = shape === 'square' ? .84 : cols.length > 1 ? .68 : .8, bh = H * (rows === 1 ? .62 : k), bw = shape === 'square' ? W * .84 : cols.length > 1 ? W * .68 : Math.min(W * .62, bh / rows * 1.15); x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  cols.forEach((col, i) => { const cw = bw / cols.length, ch = bh / col.length, cx = W / 2 + bw / 2 - cw * (i + .5); col.forEach((t, j) => { const cy = H / 2 - bh / 2 + ch * (j + .5); x.save(); x.font = '700 200px ' + face; const m = x.measureText(t), tw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight || 1, th = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || 1, sx = cw * .9 / tw, sy = ch * .88 / th, lim = Math.min(sx, sy) * 1.5; x.translate(cx, cy); x.scale(Math.min(sx, lim), Math.min(sy, lim)); x.fillText(t, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2); x.restore(); }); });
  return { src: c.toDataURL('image/png'), w: W, h: H };
 }
 // strokes: [[ [x, y], … ], …] → a picture cut to the ink
 function sign(strokes, color, wide) {
  const pts = strokes.flat(); if (!pts.length) return null;
  const x0 = Math.min(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), x1 = Math.max(...pts.map(p => p[0])), y1 = Math.max(...pts.map(p => p[1])), k = 3, pad = wide * 2, c = canvas(Math.ceil((x1 - x0 + pad * 2) * k), Math.ceil((y1 - y0 + pad * 2) * k)), x = c.getContext('2d');
  x.scale(k, k); x.translate(pad - x0, pad - y0); draw(x, strokes, color, wide); return { src: c.toDataURL('image/png'), w: c.width, h: c.height };
 }
 function draw(x, strokes, color, wide) {
  x.strokeStyle = x.fillStyle = color; x.lineCap = x.lineJoin = 'round'; x.lineWidth = wide;
  for (const s of strokes) { x.beginPath(); if (s.length < 2) { x.arc(s[0][0], s[0][1], wide / 2, 0, 7); x.fill(); continue; } x.moveTo(...s[0]); for (let i = 1; i < s.length - 1; i++) x.quadraticCurveTo(...s[i], (s[i][0] + s[i + 1][0]) / 2, (s[i][1] + s[i + 1][1]) / 2); x.lineTo(...s[s.length - 1]); x.stroke(); }
 }
 const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; } };
 async function ask() {
  const kept = load(), F = (l, e) => h('div.field', null, h('label', { text: l }), e), sel = (k, l) => h('select', { 'data-k': k }, l.map(([v, t]) => h('option', { value: v, text: t })));
  let strokes = kept.strokes || [], cur = null;
  const kind = sel('kind', [['sign', WT('손으로 쓴 서명')], ['seal', WT('이름 도장')]]), ink = sel('ink', INK), wide = sel('wide', [['2', WT('가늘게')], ['3.2', WT('보통')], ['5', WT('굵게')]]); wide.value = kept.wide || '3.2'; ink.value = kept.ink || INK[0][0];
  const pad = h('canvas.sg-pad', { width: 960, height: 360, 'aria-label': WT('서명 쓰는 곳') }), name = h('input', { 'data-k': 'name', maxlength: '8', value: kept.name || '', placeholder: WT('예: 홍길동인') }), shape = sel('shape', SHAPES), face = sel('face', FACES), color = sel('color', [['#C5221F', WT('빨강')], ['#A50E0E', WT('진한 빨강')], ['#111111', WT('검정')], ['#174EA6', WT('파랑')]]), pic = h('img', { alt: WT('도장 미리보기') }), keep = h('input', { type: 'checkbox', checked: !!(kept.strokes || kept.name) || null });
  for (const [e, k] of [[shape, 'shape'], [face, 'face'], [color, 'color'], [kind, 'kind']]) if (kept[k]) e.value = kept[k];
  const paint = () => { const x = pad.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, pad.width, pad.height); x.strokeStyle = root.WPaper.INK.line; x.lineWidth = 2; x.setLineDash([8, 8]); x.beginPath(); x.moveTo(60, 270); x.lineTo(900, 270); x.stroke(); x.setLineDash([]); x.scale(2, 2); draw(x, strokes, ink.value, +wide.value); };
  const at = e => { const r = pad.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * 480 / r.width * 10) / 10, Math.round((e.clientY - r.top) * 180 / r.height * 10) / 10]; };
  pad.addEventListener('pointerdown', e => { e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch (_) { /* a pointer that is already gone */ } strokes.push(cur = [at(e)]); paint(); });
  pad.addEventListener('pointermove', e => { if (!cur) return; for (const q of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) { const p = at(q), l = cur[cur.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 1.2) cur.push(p); } paint(); });
  for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, () => { cur = null; });
  const s1 = h('div.stack', null, pad, h('div.row', { style: { gap: '8px' } }, button(WT('한 획 지우기'), { kind: 'text', onclick: () => { strokes.pop(); paint(); } }), button(WT('모두 지우기'), { kind: 'text', onclick: () => { strokes = []; paint(); } })), h('div.sg-two', null, F(WT('색'), ink), F(WT('굵기'), wide)));
  const s2 = h('div.sg-seal', null, h('div.stack', null, F(WT('도장에 넣을 글자'), name), F(WT('모양'), shape), h('div.sg-two', null, F(WT('글꼴'), face), F(WT('색'), color))), h('div.qr-view', null, pic));
  const seal = () => stamp({ name: name.value, shape: shape.value, face: face.value, color: color.value }), sync = () => { s1.hidden = kind.value !== 'sign'; s2.hidden = !s1.hidden; paint(); const p = seal(); pic.hidden = !p; if (p) pic.src = p.src; };
  [kind, ink, wide, name, shape, face, color].forEach(e => e.addEventListener('input', sync)); sync();
  const ok = await dialog({ title: WT('서명 · 도장'), body: h('div.stack', null, F(WT('종류'), kind), s1, s2, h('div.sh-checks', null, h('label', null, keep, h('span', { text: WT('이 기기에 저장해 다음에 다시 쓰기') }))), h('p.t-body-s.muted', { style: { margin: 0 }, text: WT('그림으로 들어갑니다. 인증서로 하는 전자서명은 아닙니다.') })), actions: [{ label: WT('취소'), value: false }, { label: WT('넣기'), value: true, default: true }] });
  if (!ok) return null;
  const isSign = kind.value === 'sign', x = isSign ? sign(strokes, ink.value, +wide.value) : seal();
  if (keep.checked) root.WStore.write(KEY, { kind: kind.value, strokes, ink: ink.value, wide: wide.value, name: name.value, shape: shape.value, face: face.value, color: color.value }); else localStorage.removeItem(KEY);
  if (!x) { snackbar(isSign ? WT('서명을 써 주세요.') : WT('도장에 넣을 글자를 적어 주세요.')); return null; }
  return Object.assign(x, { alt: isSign ? WT('서명') : WT('도장'), tall: isSign ? 48 : 64 });
 }
 async function docs(ed) {
  const r = ed.range() || ed.savedRange, x = await ask(); if (!x) return; const k = Math.min(x.tall / x.h, 220 / x.w);
  if (r) ed.restoreRange(r); ed.insertHtml('<img src="' + x.src + '" width="' + Math.round(x.w * k) + '" height="' + Math.round(x.h * k) + '" alt="' + x.alt + '">'); ed.snapshot();
 }
 async function slides(ed) {
  const x = await ask(); if (!x) return; const H = ed.size.h * (x.alt === WT('서명') ? .14 : .2), k = Math.min(H / x.h, ed.size.w * .4 / x.w), w = Math.round(x.w * k), hh = Math.round(x.h * k);
  ed.addItem({ id: root.WTemplates.uid(), type: 'image', x: Math.round(ed.size.w * .94 - w), y: Math.round(ed.size.h * .92 - hh), w, h: hh, src: x.src });
 }
 root.WSeal = { docs, slides, stamp, sign, layout };
})(window);
