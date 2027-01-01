// Labels, business cards and name plates: every row of a table becomes one label on an A4 page (a slide file with exact millimetre positions).
(function (root) {
 'use strict';
 const { h, button, dialog, snackbar } = root.WUI, MM = 96 / 25.4, MAX = 1000, esc = s => root.WXml.escHtml(String(s)), FIELD = /\{\{\s*([^{}]+?)\s*\}\}/g;
 // columns, rows, label width and height, left and top margin, gaps (mm)
 const KINDS = [
  { id: 'l21', t: WT('주소 라벨 21칸 (63.5 × 38.1)'), c: 3, r: 7, w: 63.5, h: 38.1, x: 7.2, y: 15.1, gx: 2.5, gy: 0 }, { id: 'l24', t: WT('주소 라벨 24칸 (70 × 37)'), c: 3, r: 8, w: 70, h: 37, x: 0, y: .5, gx: 0, gy: 0 },
  { id: 'l16', t: WT('주소 라벨 16칸 (99.1 × 33.9)'), c: 2, r: 8, w: 99.1, h: 33.9, x: 4.65, y: 12.9, gx: 2.5, gy: 0 }, { id: 'l14', t: WT('주소 라벨 14칸 (99.1 × 38.1)'), c: 2, r: 7, w: 99.1, h: 38.1, x: 4.65, y: 15.15, gx: 2.5, gy: 0 },
  { id: 'l8', t: WT('택배 라벨 8칸 (99.1 × 67.7)'), c: 2, r: 4, w: 99.1, h: 67.7, x: 4.65, y: 13.1, gx: 2.5, gy: 0 }, { id: 'card', t: WT('명함 10칸 (90 × 50)'), c: 2, r: 5, w: 90, h: 50, x: 15, y: 23.5, gx: 0, gy: 0, align: 'center' },
  { id: 'badge', t: WT('이름표 8칸 (90 × 60)'), c: 2, r: 4, w: 90, h: 60, x: 15, y: 28.5, gx: 0, gy: 0, align: 'center', big: true }, { id: 'tent', t: WT('책상 명패 (한 장에 하나, 접어 세우기)'), c: 1, r: 1, w: 190, h: 99, x: 10, y: 49.5, gx: 0, gy: 0, align: 'center', big: true, tent: true }
 ];
 const ctx = document.createElement('canvas').getContext('2d');
 // lines a text takes at a size, in a width given in px (breaks anywhere, as Korean text does)
 const linesAt = (t, pt, w, bold) => { ctx.font = (bold ? 'bold ' : '') + pt * 4 / 3 + 'px "맑은 고딕", "Malgun Gothic", sans-serif'; return Math.max(1, Math.ceil(ctx.measureText(t).width * 1.04 / w)); };
 function sizeOf(lines, w, hh, k) {
  const iw = w - 20, ih = hh - 14, most = k.big ? k.tent ? 72 : 30 : Math.min(16, hh / 9); for (let pt = most; pt > 6; pt -= .5) { let y = 0, ok = true; lines.forEach((t, i) => { const p = i || lines.length === 1 && !k.big ? pt * (k.big ? .5 : .85) : pt, n = linesAt(t, p, iw, !i); if (!i && k.big && n > 1) ok = false; y += n * p * 4 / 3 * 1.25; }); if (ok && y <= ih) return pt; } return 6;
 }
 function build(t, form, k, o) {
  o = o || {}; const by = new Map(t.cols.map(c => [c.name, c.c])), per = k.c * k.r, slides = [], id = root.WTemplates.uid, texts = [], book = o.show || ((r, c) => String(t.val(r, c)));
  for (const r of t.rows) { const lines = form.split('\n').map(l => { const had = /\{\{/.test(l), s = l.replace(new RegExp(FIELD.source, 'g'), (m, n) => by.has(n) ? book(r, by.get(n)) : m).trim(); return s || !had ? s : null; }).filter(s => s != null); while (lines.length && !lines[lines.length - 1]) lines.pop(); if (lines.some(Boolean)) for (let i = 0; i < (o.copies || 1); i++) texts.push(lines); if (texts.length >= MAX) break; }
  let at = Math.min(per - 1, Math.max(0, (o.from || 1) - 1)), page = null;
  for (const lines of texts) {
   const n = at % per; if (!page || !n) { page = { id: id(), bg: 'FFFFFF', items: [], notes: '' }; slides.push(page); } at++;
   const x = (k.x + n % k.c * (k.w + k.gx)) * MM, y = (k.y + Math.floor(n / k.c) * (k.h + k.gy)) * MM, w = k.w * MM, hh = k.h * MM, pt = sizeOf(lines, w, hh, k), al = o.align || k.align || 'left';
   const html = lines.map((l, i) => { const p = i || lines.length === 1 && !k.big ? pt * (k.big ? .5 : .85) : pt; return `<p style="text-align:${al}"><span style="font-size:${Math.round(p * 2) / 2}pt${i ? '' : ';font-weight:bold'}">${l ? esc(l) : '<br>'}</span></p>`; }).join('');
   const one = (yy, rot) => page.items.push(Object.assign({ id: id(), type: 'text', x: Math.round(x * 10) / 10, y: Math.round(yy * 10) / 10, w: Math.round(w * 10) / 10, h: Math.round(hh * 10) / 10, valign: 'middle', html }, o.cut ? { stroke: 'BDC1C6', strokeW: 1 } : {}, rot ? { rot } : {}));
   if (k.tent) { one(y, 180); one(y + hh); } else one(y);
  }
  return { model: { kind: 'slides', size: Object.assign({}, root.WPaper.PX.A4), slides }, count: texts.length, pages: slides.length };
 }
 // the first guess: a name on top, then place and numbers
 function guess(t) { const at = re => t.cols.find(c => re.test(c.name)), all = [at(/이름|성명|성함|받는|name/i), at(/회사|소속|기관|업체|부서|직함|직책|company/i), at(/주소|address/i), at(/우편|zip/i), at(/전화|연락|휴대|핸드폰|phone|tel/i)].filter((c, i, l) => c && l.indexOf(c) === i); return (all.length ? all : t.cols.slice(0, 3)).map(c => '{{' + c.name + '}}').join('\n'); }
 async function open(ed) {
  if (ed.editing) ed.commit(); const t = root.WSheetMerge.table(ed, ed.active); if (!t || !t.rows.length) { snackbar(WT('첫 줄이 머리글인 표에서 열어 주세요.')); return; }
  const si = ed.active, show = (r, c) => String(ed.book.display(si, root.WFormula.addr(r, c))), kind = h('select', null, KINDS.map(k => h('option', { value: k.id, text: k.t }))), form = h('textarea', { rows: '4', 'aria-label': WT('라벨 내용') }), from = h('input', { type: 'number', min: '1', value: '1' }), copies = h('input', { type: 'number', min: '1', max: '100', value: '1' }), cut = h('input', { type: 'checkbox' }), note = h('p.t-body-s.muted', { style: { margin: 0 } }), view = h('div.lb-view');
  form.value = guess(t); const K = () => KINDS.find(k => k.id === kind.value), opts = () => ({ from: +from.value || 1, copies: Math.min(100, Math.max(1, +copies.value || 1)), cut: cut.checked, show });
  const sync = () => { const k = K(), made = build(t, form.value, k, opts()); from.max = String(k.c * k.r); from.disabled = k.c * k.r === 1; note.textContent = made.count ? WT('라벨 {0}개, {1}쪽입니다.{2}', made.count, made.pages, made.count >= MAX ? WT(' 한 번에 {0}개까지 만듭니다.', MAX) : '') : WT('넣을 내용이 없습니다.'); const s = made.model.slides[0]; view.replaceChildren(); if (s) { const n = root.WSlidesView.node(s, made.model.size); n.style.transform = 'scale(.3)'; view.append(n); } };
  const add = c => { const v = '{{' + c.name + '}}', a = form.selectionStart, b = form.selectionEnd; form.value = form.value.slice(0, a) + v + form.value.slice(b); form.focus(); form.setSelectionRange(a + v.length, a + v.length); sync(); };
  [kind, form, from, copies, cut].forEach(e => e.addEventListener('input', sync)); const F = (l, e) => h('div.field', null, h('label', { text: l }), e);
  const left = h('div.stack', null, F(WT('종류'), kind), F(WT('라벨 하나에 넣을 내용'), form), h('div.ds-words', null, t.cols.slice(0, 20).map(c => button(c.name, { kind: 'tonal xs', onclick: () => add(c) }))), h('div.al-opts', null, F(WT('시작 칸'), from), F(WT('같은 것 몇 장'), copies)), h('div.sh-checks', null, h('label', null, cut, h('span', { text: WT('자르는 선 넣기') }))), note);
  sync(); const ok = await dialog({ title: WT('라벨 · 이름표 만들기'), size: 'wide', body: h('div.lb-body', null, left, view), actions: [{ label: WT('취소'), value: false }, { label: WT('만들기'), value: true, default: true }] }); if (!ok) return;
  const k = K(), made = build(t, form.value, k, opts()); if (!made.count) { snackbar(WT('넣을 내용이 없습니다.')); return; }
  ed.ctx.app.newDocument({ kind: 'slides', name: t.name + ' ' + (k.tent ? WT('명패') : k.id === 'card' ? WT('명함') : k.id === 'badge' ? WT('이름표') : WT('라벨')), make: () => made.model }); return made;
 }
 root.WLabels = { open, build, guess, KINDS };
})(window);
