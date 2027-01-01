// Diagrams for slides: turns lines of text into a group of ordinary shapes, so they stay editable in any presentation app.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, esc = s => root.WXml.escHtml(s);
 const KINDS = [
  ['process', WT('단계'), WT('기획\n- 시장 조사\n설계\n- 화면 그리기\n개발\n출시')],
  ['cycle', WT('순환'), WT('계획\n실행\n점검\n개선')],
  ['tree', WT('조직도'), WT('대표\n- 기획팀\n-- 기획 1\n-- 기획 2\n- 개발팀\n-- 서버\n- 디자인팀')],
  ['pyramid', WT('피라미드'), WT('비전\n전략\n목표\n실행 과제')],
  ['timeline', WT('연표'), WT('1월\n- 착수\n3월\n- 설계 완료\n6월\n- 시험 운영\n9월\n- 정식 출시')],
  ['matrix', WT('카드'), WT('강점\n- 빠른 속도\n약점\n- 낮은 인지도\n기회\n- 새 시장\n위협\n- 경쟁 심화')]];
 const rgb = c => [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16)), hex = a => a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
 const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
 const dark = c => { const [r, g, b] = rgb(c); return r * .299 + g * .587 + b * .114 < 150; };
 function parse(text) {
  const top = [];
  const stack = [];
  for (const line of String(text).split(/\r?\n/)) {
   if (!line.trim()) continue;
   const m = /^([\t ]*)([-*•]*)\s*(.*)$/.exec(line), lvl = Math.min(stack.length, m[2].length || Math.floor(m[1].replace(/\t/g, '  ').length / 2));
   if (!m[3]) continue;
   const node = { text: m[3].trim(), kids: [] };
   stack.length = lvl; (lvl ? stack[lvl - 1].kids : top).push(node); stack.push(node);
  }
  return top;
 }
 // largest size at which the text still fits the box
 function fit(lines, w, hh, max) {
  for (const s of [28, 24, 20, 18, 16, 14, 12, 11, 10, 9]) {
   if (s > max) continue;
   const per = Math.max(1, (w - 16) / (s * 1.3)), rows = lines.reduce((n, l) => n + Math.max(1, Math.ceil(Array.from(l).reduce((a, ch) => a + (/[\u0000-\u00ff]/.test(ch) ? .58 : 1), 0) / per)), 0);
   if (rows * s * 1.75 <= hh - 8) return s;
  }
  return 8;
 }
 const para = (t, s, c, b, al) => '<p style="text-align:' + (al || 'center') + '"><span style="font-size:' + s + 'pt;color:#' + c + (b ? ';font-weight:bold' : '') + '">' + esc(t) + '</span></p>';
 const box = (shape, x, y, w, hh, fill, lines, o) => { const fg = dark(fill) ? 'FFFFFF' : '1F1F1F', s = lines.length ? fit(lines, w * ((o && o.k) || 1), hh, (o && o.max) || 20) : 0; return Object.assign({ type: 'shape', shape, x, y, w, h: hh, fill, stroke: '', valign: 'middle', html: lines.map((l, i) => para(l, s, fg, !i && !(o && o.thin))).join('') }, o && o.rot ? { rot: o.rot } : null); };
 const label = (x, y, w, hh, lines, fg, al, max) => { const s = fit(lines, w, hh, max || 14); return { type: 'text', x, y, w, h: hh, valign: 'top', html: lines.map(l => para(l, s, fg, false, al)).join('') }; };
 const line = (x0, y0, x1, y1, c) => ({ type: 'shape', shape: 'line', x: x0, y: y0, w: x1 - x0, h: y1 - y0, stroke: c, strokeW: 2 });
 function build(kind, text, a, col) {
  const n = parse(text), out = [], k = n.length; if (!k) return out;
  const tone = i => k < 2 ? col.accent : mix(col.accent, col.bg, i / k * .55), soft = mix(col.accent, col.bg, .82), rule = mix(col.fg, col.bg, .45);
  const deep = x => x.kids.flatMap(c => [c.text].concat(deep(c)));
  if (kind === 'process') {
   const per = k > 5 ? Math.ceil(k / 2) : k, rows = Math.ceil(k / per), gap = 6, w = (a.w - gap * (per - 1)) / per, rh = a.h / rows, bh = Math.min(110, rh * .42);
   n.forEach((x, i) => { const cx = a.x + (i % per) * (w + gap), cy = a.y + Math.floor(i / per) * rh, more = deep(x), row = Math.floor(i / per), y = n.slice(row * per, row * per + per).some(q => q.kids.length) ? cy + 8 : cy + (rh - bh) / 2; out.push(box('chevron', cx, y, w, bh, tone(i), [x.text], { k: .6 })); if (more.length) out.push(label(cx + w * .1, y + bh + 8, w * .8, rh - bh - 24, more.map(t => '• ' + t), col.fg, 'left')); });
  } else if (kind === 'cycle') {
   const d = Math.min(a.h * .3, a.w * .24, k > 5 ? 1.9 * a.h / k : 1e4), rx = Math.min(a.w / 2 - d / 2, a.h * .78), ry = a.h / 2 - d / 2, cx = a.x + a.w / 2, cy = a.y + a.h / 2;
   const at = t => [cx + rx * Math.sin(t), cy - ry * Math.cos(t)];
   if (k > 1) n.forEach((_, i) => { const t = (i + .5) * 2 * Math.PI / k, [x, y] = at(t), [x2, y2] = at(t + .02), s = Math.min(40, d * .4); out.push({ type: 'shape', shape: 'arrow', x: x - s / 2, y: y - s * .4, w: s, h: s * .8, fill: rule, stroke: '', html: '', rot: Math.round(Math.atan2(y2 - y, x2 - x) * 180 / Math.PI + 360) % 360 }); });
   n.forEach((x, i) => { const [px, py] = at(i * 2 * Math.PI / k); out.push(box('ellipse', px - d / 2, py - d / 2, d, d, tone(i), [x.text].concat(deep(x)), { k: .8 })); });
  } else if (kind === 'tree') {
   const depth = x => 1 + Math.max(0, ...x.kids.map(depth)), leaves = x => x.kids.length ? x.kids.reduce((s, c) => s + leaves(c), 0) : 1;
   const D = Math.max(...n.map(depth)), L = n.reduce((s, x) => s + leaves(x), 0), uw = a.w / L, rh = a.h / D, bh = Math.min(64, rh * .58), bw = Math.min(180, uw - 12), lines = [], boxes = [];
   const put = (x, left, lvl) => {
    const span = leaves(x) * uw, cx = left + span / 2, y = a.y + lvl * rh + (rh - bh) / 2, w = Math.min(180, Math.max(bw, Math.min(span - 12, 140))); let l = left; const mids = x.kids.map(c => { const m = put(c, l, lvl + 1); l += leaves(c) * uw; return m; });
    if (mids.length) { const y0 = y + bh, ym = y0 + (rh - bh) / 2; lines.push(line(cx, y0, cx, ym, rule)); if (mids.length > 1) lines.push(line(mids[0], ym, mids[mids.length - 1], ym, rule)); mids.forEach(m => lines.push(line(m, ym, m, y + rh, rule))); }
    boxes.push(box('roundRect', cx - w / 2, y, w, bh, lvl > 1 ? soft : mix(col.accent, col.bg, lvl * .35), [x.text], { max: 18 })); return cx;
   };
   let l = a.x; for (const x of n) { put(x, l, 0); l += leaves(x) * uw; }
   out.push(...lines, ...boxes);
  } else if (kind === 'pyramid') {
   const gap = 6, bh = (a.h - gap * (k - 1)) / k, some = n.some(x => x.kids.length), pw = some ? a.w * .6 : a.w * .8, x0 = some ? a.x : a.x + a.w * .1;
   n.forEach((x, i) => { const w = pw * (.28 + .72 * (k < 2 ? 1 : i / (k - 1))), y = a.y + i * (bh + gap); out.push(box('roundRect', x0 + (pw - w) / 2, y, w, bh, tone(i), [x.text])); if (x.kids.length) out.push(label(x0 + pw + 20, y, a.w - pw - 20, bh, deep(x), col.fg, 'left')); });
  } else if (kind === 'timeline') {
   const w = a.w / k, y = a.y + a.h * .42, d = 22; out.push(line(a.x, y, a.x + a.w, y, rule));
   n.forEach((x, i) => { const cx = a.x + (i + .5) * w, more = deep(x); out.push({ type: 'shape', shape: 'ellipse', x: cx - d / 2, y: y - d / 2, w: d, h: d, fill: col.accent, stroke: '', html: '' }, box('roundRect', cx - (w - 14) / 2, y - 84, w - 14, 50, tone(i), [x.text], { max: 18 })); if (more.length) out.push(label(cx - (w - 14) / 2, y + 24, w - 14, a.y + a.h - y - 24, more, col.fg, 'center')); });
  } else {
   const per = k < 4 ? k : k === 4 ? 2 : Math.ceil(k / 2), rows = Math.ceil(k / per), gap = 14, w = (a.w - gap * (per - 1)) / per, bh = (a.h - gap * (rows - 1)) / rows, hh = Math.min(48, bh * .34);
   n.forEach((x, i) => { const cx = a.x + (i % per) * (w + gap), y = a.y + Math.floor(i / per) * (bh + gap), more = deep(x); out.push(box('rect', cx, y, w, bh, soft, []), box('rect', cx, y, w, hh, tone(i), [x.text])); if (more.length) out.push(label(cx + 8, y + hh + 8, w - 16, bh - hh - 16, more.map(t => '• ' + t), dark(soft) ? 'FFFFFF' : '1F1F1F', 'left', 18)); });
  }
  return out;
 }
 async function open(ed) {
  const S = ed.size, sel = ed.items(), old = sel.length && sel[0].groupId ? ed.slide.items.filter(i => i.groupId === sel[0].groupId && i.dia) : [], prev = old.length ? old[0].dia : null;
  const th = ed.theme || {}, bg = /^[0-9a-f]{6}$/i.test(ed.slide.bg || '') ? ed.slide.bg : 'FFFFFF', col = { bg, fg: dark(bg) ? 'F1F3F4' : '1F1F1F', accent: th.accent || '1A73E8' };
  let area = { x: S.w * .08, y: S.h * .24, w: S.w * .84, h: S.h * .66 };
  if (old.length) { const x0 = Math.min(...old.map(i => i.x)), y0 = Math.min(...old.map(i => i.y)), b = prev.box; area = { x: b.x + x0 - prev.at.x, y: b.y + y0 - prev.at.y, w: b.w, h: b.h }; }
  let kind = prev ? prev.kind : 'process', touched = !!prev;
  const ta = h('textarea', { rows: '9', 'aria-label': WT('내용') }); ta.value = prev ? prev.text : KINDS[0][2];
  const view = h('div.dia-view'), K = 330 / S.w;
  const draw = () => { const el = root.WSlidesEditor.slideNode({ bg, items: build(kind, ta.value, area, col).map((i, n) => Object.assign({ id: 'd' + n }, i)) }, S, false); el.style.transform = 'scale(' + K + ')'; view.style.height = S.h * K + 'px'; view.replaceChildren(el); };
  const cards = KINDS.map(([v, name, sample]) => h('button', { type: 'button', text: name, 'aria-pressed': String(v === kind), onclick: () => { kind = v; if (!touched) ta.value = sample; cards.forEach((c, i) => c.setAttribute('aria-pressed', String(KINDS[i][0] === v))); draw(); } }));
  ta.addEventListener('input', () => { touched = true; draw(); });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter') e.stopPropagation(); });
  draw();
  const ok = await dialog({ title: prev ? WT('도해 고치기') : WT('도해 넣기'), size: 'wide', body: h('div.dia', null, h('div.crop-seg', { role: 'group', 'aria-label': WT('종류') }, cards), h('div.dia-two', null, h('div.stack', null, h('div.field', null, h('label', { text: WT('한 줄에 하나씩') }), ta), h('p.t-body-s.muted', { text: WT('줄 앞에 -를 붙이면 아래 항목이 됩니다. --는 한 단계 더 아래입니다.'), style: { margin: 0 } })), view)), actions: [{ label: WT('취소'), value: false }, { label: prev ? WT('바꾸기') : WT('넣기'), value: true, default: true }] });
  if (!ok) return;
  const items = build(kind, ta.value, area, col); if (!items.length) { snackbar(WT('내용을 한 줄 이상 적어 주세요.')); return; }
  const g = 'g' + Math.random().toString(36).slice(2, 9), dia = { kind, text: ta.value, box: area, at: { x: Math.min(...items.map(i => i.x)), y: Math.min(...items.map(i => i.y)) } };
  items.forEach((i, n) => { i.id = 'd' + Math.random().toString(36).slice(2, 10); i.groupId = g; i.dia = dia; });
  const all = ed.slide.items, pos = old.length ? all.indexOf(old[0]) : all.length;
  ed.slide.items = all.filter(i => !old.includes(i)); ed.slide.items.splice(pos, 0, ...items);
  ed.selected = new Set(items.map(i => i.id)); ed.renderSlide(); ed.drawSelection(); ed.changed();
 }
 root.WDiagrams = { open, build, parse, KINDS };
})(window);
