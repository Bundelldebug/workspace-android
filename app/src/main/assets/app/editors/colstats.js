// Side panel: what is in the selected column (counts, middle values, spread, most common values), with a one-tap filter.
(function (root) {
 'use strict';
 const { h, iconButton, button } = root.WUI, FM = root.WFormula, A = FM.addr;
 const nice = n => (Math.abs(n) >= 1e15 ? n.toExponential(4) : (+n.toPrecision(12)).toLocaleString('ko-KR', { maximumFractionDigits: 4 }));
 function area(ed) {
  const s = ed.sel, one = s.r0 === s.r1, c = s.c, g = one || s.c0 === s.c1 && s.r1 >= ed.nRows - 1 ? ed.dataRange() : { r0: s.r0, r1: Math.min(s.r1, ed.used.r), c0: s.c0, c1: s.c1 };
  const head = g.r1 > g.r0 && ed.hasHeader(Object.assign({}, g)), in1 = c >= g.c0 && c <= g.c1; return { c, r0: g.r0 + (head && one ? 1 : 0), r1: g.r1, g, head: head && one, name: head && one && in1 ? ed.book.display(ed.active, A(g.r0, c)) : '', ok: in1 };
 }
 function compute(ed, q) {
  const nums = [], count = new Map(), o = { all: 0, empty: 0, text: 0, bool: 0, err: 0, hidden: 0 }; let fmt = '';
  for (let r = q.r0; r <= q.r1; r++) {
   if (ed.rowY[r + 1] === ed.rowY[r]) { o.hidden++; continue; }
   const a = A(r, q.c), v = ed.book.value(ed.active, a); o.all++; if (v == null || v === '') { o.empty++; continue; }
   if (typeof v === 'number') { nums.push(v); const x = ed.sh.cells[a]; if (!fmt && x && x.s && x.s.fmt) fmt = x.s.fmt; } else if (typeof v === 'boolean') o.bool++; else if (FM.isErr(v)) o.err++; else o.text++;
   const t = ed.book.display(ed.active, a); count.set(t, (count.get(t) || 0) + 1);
  }
  nums.sort((a, b) => a - b); const n = nums.length; o.nums = nums; o.fmt = fmt; o.count = count; o.uniq = count.size;
  if (n) { const sum = nums.reduce((a, b) => a + b, 0), at = p => { const i = (n - 1) * p, k = Math.floor(i); return nums[k] + (nums[Math.min(n - 1, k + 1)] - nums[k]) * (i - k); }; Object.assign(o, { sum, avg: sum / n, min: nums[0], max: nums[n - 1], mid: at(.5), q1: at(.25), q3: at(.75), sd: n > 1 ? Math.sqrt(nums.reduce((a, b) => a + (b - sum / n) ** 2, 0) / (n - 1)) : 0 }); }
  o.top = Array.from(count).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko', { numeric: true })).slice(0, 8); return o;
 }
 function bins(o) {
  if (o.nums.length < 5 || o.max === o.min || new Set(o.nums).size < 5) return null;
  const want = Math.min(12, Math.max(4, Math.ceil(Math.log2(o.nums.length) + 1))), raw = (o.max - o.min) / want, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= raw), from = Math.floor(o.min / step) * step, out = [];
  for (let i = 0; i < 40; i++) { const a = +(from + step * i).toPrecision(12), b = +(from + step * (i + 1)).toPrecision(12); out.push([a, b, 0]); if (b > o.max) break; }
  for (const v of o.nums) { let i = Math.min(out.length - 1, Math.floor((v - from) / step + 1e-9)); out[Math.max(0, i)][2]++; } return out;
 }
 function only(ed, q, t) {
  const old = ed.filters[ed.active]; let f = old && q.c >= old.c0 && q.c <= old.c1 && q.r0 > old.r0 - 1 ? old : null;
  if (!f) { const g = q.head ? q.g : ed.dataRange(); f = ed.filters[ed.active] = { r0: g.r0, r1: g.r1, c0: g.c0, c1: g.c1, hiddenBy: {}, hidden: new Set() }; }
  if (t == null) delete f.hiddenBy[q.c]; else { const all = new Set(); for (let r = f.r0 + 1; r <= f.r1; r++) all.add(ed.book.display(ed.active, A(r, q.c))); all.delete(t); f.hiddenBy[q.c] = all; }
  ed.refilter(); ed.syncToolbar(); render(ed);
 }
 function open(ed) { ed.side.hidden = false; ed.side.dataset.kind = 'stats'; render(ed); }
 function render(ed) {
  const p = ed.side, q = area(ed), key = [ed.active, q.c, q.r0, q.r1].join(); const o = compute(ed, q), L = WT('{0}열', FM.colName(q.c)), f = v => o.fmt ? FM.formatValue(v, o.fmt) : nice(v), top = p.querySelector('.scroll') ? p.querySelector('.scroll').scrollTop : 0, same = p.dataset.at === key;
  p.innerHTML = ''; p.dataset.kind = 'stats'; p.dataset.at = key;
  const line = (k, v) => h('div.cs-line', null, h('span', { text: k }), h('b', { text: v })), rows = [line(WT('채운 칸'), nice(o.all - o.empty)), line(WT('빈칸'), nice(o.empty)), line(WT('서로 다른 값'), nice(o.uniq))]; if (o.text && o.nums.length) rows.push(line(WT('숫자 / 글자'), nice(o.nums.length) + ' / ' + nice(o.text))); if (o.err) rows.push(line(WT('오류'), nice(o.err))); if (o.hidden) rows.push(line(WT('숨긴 행 (뺌)'), nice(o.hidden)));
  const date = o.fmt && /[yd]/i.test(o.fmt.replace(/"[^"]*"/g, '')) && !/[#0]/.test(o.fmt), body = h('div.stack', null, h('p.t-body-s.muted', { style: { margin: 0 }, text: WT('{0} · {1}~{2}행', L + (q.name ? ' · ' + q.name : ''), q.r0 + 1, q.r1 + 1) }), h('div.cs-box', null, rows));
  if (o.nums.length) body.append(h('div.cs-box', null, [date ? null : line(WT('합계'), f(o.sum)), date ? null : line(WT('평균'), f(o.avg)), line(WT('가운데 값'), f(o.mid)), line(WT('최소'), f(o.min)), line(WT('최대'), f(o.max)), line(WT('가운데 절반'), f(o.q1) + ' ~ ' + f(o.q3)), date ? null : line(WT('표준편차'), nice(o.sd))].filter(Boolean)));
  const bs = o.nums.length > o.text ? bins(o) : null; if (bs) { const m = Math.max(...bs.map(b => b[2])); body.append(h('div.t-label-l', { text: WT('값의 분포') }), h('div.cs-hist', { role: 'img', 'aria-label': bs.map(b => WT('{0}부터 {1}개', f(b[0]), b[2])).join(', ') }, bs.map(b => h('i', { style: { height: Math.max(b[2] ? 4 : 0, b[2] / m * 100) + '%' }, 'data-tip': WT('{0} ~ {1}: {2}개', f(b[0]), f(b[1]), b[2]) }))), h('div.cs-ends', null, h('span', { text: f(bs[0][0]) }), h('span', { text: f(bs[bs.length - 1][1]) }))); }
  const hid = ed.filters[ed.active] && ed.filters[ed.active].hiddenBy[q.c], m = o.top.length ? o.top[0][1] : 1;
  const each = o.uniq === o.all - o.empty && o.uniq > 8 && o.nums.length > o.text; // a column of different numbers has no common values
  if (o.top.length && !each) body.append(h('div.t-label-l', { text: o.uniq === o.all - o.empty && o.uniq > 1 ? WT('값 (모두 한 번씩)') : WT('많이 나온 값') }), h('div.cs-top', null, o.top.map(([t, n]) => h('button', { type: 'button', onclick: () => only(ed, q, t), 'aria-label': WT('{0} {1}개, 이 값만 보기', t, n) }, h('i', { style: { width: n / m * 100 + '%' } }), h('span', { text: t }), h('b', { text: nice(n) + ' · ' + Math.round(n / Math.max(1, o.all - o.empty) * 100) + '%' })))), h('p.t-body-s.muted', { style: { margin: 0 }, text: hid && hid.size ? WT('고른 값만 보이는 중입니다.') : WT('값을 누르면 그 값이 있는 행만 보입니다.') }));
  if (hid && hid.size) body.append(button(WT('모두 보기'), { kind: 'tonal', onclick: () => only(ed, q, null) }));
  p.append(h('header', null, h('h3', { text: WT('열 통계') }), iconButton('close', WT('닫기'), () => { p.hidden = true; delete p.dataset.kind; ed.focus(); })), h('div.scroll', null, body)); if (same) p.querySelector('.scroll').scrollTop = top;
 }
 let timer = 0;
 // called on every selection or value change; the panel follows after a short pause
 function follow(ed) { if (ed.side.hidden || ed.side.dataset.kind !== 'stats' || !ed.side.querySelector('.cs-box')) return; clearTimeout(timer); timer = setTimeout(() => { if (!ed.side.hidden && ed.side.isConnected && ed.side.querySelector('.cs-box')) render(ed); }, 120); }
 root.WColStats = { open, follow, compute, bins, area };
})(window);
