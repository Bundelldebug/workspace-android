// Filter chips: a side panel with the values of chosen columns as buttons, counted live, and from–to boxes for numbers and dates.
(function (root) {
 'use strict';
 const { h, iconButton, button, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr;
 const isDate = f => !!f && /[yd]/i.test(f.replace(/"[^"]*"/g, '')) && !/[#0]/.test(f);
 function columns(ed, f) {
  const out = []; for (let c = f.c0; c <= f.c1; c++) {
   let nums = 0, all = 0, fmt = ''; const vals = new Map();
   for (let r = f.r0 + 1; r <= f.r1; r++) { const t = ed.book.display(ed.active, A(r, c)), v = ed.book.value(ed.active, A(r, c)); if (typeof v === 'number') { nums++; const x = ed.sh.cells[A(r, c)]; if (!fmt && x && x.s) fmt = x.s.fmt || ''; } if (t !== '') all++; if (!vals.has(t)) vals.set(t, v); }
   out.push({ c, name: ed.book.display(ed.active, A(f.r0, c)) || WT('{0}열', FM.colName(c)), vals, fmt, num: nums > 0 && nums >= all * .8, date: nums > 0 && nums >= all * .8 && isDate(fmt) });
  } return out;
 }
 // rows left by every column but one, so each group shows what a press would give
 function counts(ed, f, c) { const n = new Map(); for (let r = f.r0 + 1; r <= f.r1; r++) { let ok = true; for (const k in f.hiddenBy) if (+k !== c && f.hiddenBy[k].has(ed.book.display(ed.active, A(r, +k)))) { ok = false; break; } if (ok) { const t = ed.book.display(ed.active, A(r, c)); n.set(t, (n.get(t) || 0) + 1); } } return n; }
 const start = cols => { const good = cols.filter(q => !q.num && q.vals.size > 1 && q.vals.size <= 30), l = good.slice(0, 3), n = cols.find(q => q.num && q.vals.size > 1); if (n && l.length < 3) l.push(n); return new Set((l.length ? l : cols.slice(0, 1)).map(q => q.c)); };
 function open(ed) {
  if (ed.editing) ed.commit();
  if (!ed.filters[ed.active]) { const g = ed.dataRange(); if (g.r1 <= g.r0) { snackbar(WT('제목 줄이 있는 표 안의 셀을 먼저 골라 주세요.')); return; } ed.toggleFilter(); }
  const f = ed.filters[ed.active]; if (!f) return; ed.side.hidden = false; const cols = columns(ed, f); if (!f.chips) { f.chips = start(cols); for (const k in f.hiddenBy) if (f.hiddenBy[k].size) f.chips.add(+k); } render(ed, f);
 }
 function set(ed, f, c, hidden) { if (hidden && hidden.size) f.hiddenBy[c] = hidden; else delete f.hiddenBy[c]; ed.refilter(); ed.syncToolbar(); render(ed, f); }
 function press(ed, f, q, t, many) {
  const now = f.hiddenBy[q.c], keys = Array.from(q.vals.keys()); let on = now ? new Set(keys.filter(k => !now.has(k))) : new Set();
  if (many) { on.has(t) ? on.delete(t) : on.add(t); } else on = on.size === 1 && on.has(t) ? new Set() : new Set([t]);
  if (!on.size || on.size === keys.length) return set(ed, f, q.c, null); set(ed, f, q.c, new Set(keys.filter(k => !on.has(k))));
 }
 const readNum = (q, s) => { s = s.trim(); if (!s) return null; if (q.date) { const v = FM.parseDate(s); return typeof v === 'number' ? v : v && typeof v.v === 'number' ? v.v : null; } const n = Number(s.replace(/[,\s원%$₩]/g, '')); return isNaN(n) ? null : /%/.test(s) ? n / 100 : n; };
 function range(ed, f, q, a, b) {
  const lo = readNum(q, a), hi = readNum(q, b); f.span = f.span || {}; f.span[q.c] = [a, b]; if (a.trim() && lo == null || b.trim() && hi == null) { snackbar(q.date ? WT('날짜를 2026-01-31처럼 적어 주세요.') : WT('숫자를 적어 주세요.')); return; }
  if (lo == null && hi == null) return set(ed, f, q.c, null); const hid = new Set(); q.vals.forEach((v, t) => { if (typeof v !== 'number' || lo != null && v < lo || hi != null && (q.date && Number.isInteger(hi) ? v >= hi + 1 : v > hi)) hid.add(t); }); set(ed, f, q.c, hid);
 }
 function render(ed, f) {
  const p = ed.side, old = p.dataset.kind === 'slicer' && p.querySelector('.scroll'), top = old ? old.scrollTop : 0, cols = columns(ed, f), total = f.r1 - f.r0, left = total - f.hidden.size, live = Object.keys(f.hiddenBy).some(k => f.hiddenBy[k].size); p.innerHTML = ''; p.dataset.kind = 'slicer';
  const many = f.many !== false, body = h('div.stack', null, h('div.fc-sum', { 'aria-live': 'polite' }, h('b', { text: WT('{0}행', left.toLocaleString()) }), h('span', { text: WT(' / 전체 {0}행', total.toLocaleString()) }), live ? button(WT('모두 풀기'), { kind: 'text xs', onclick: () => { f.hiddenBy = {}; f.span = {}; ed.refilter(); ed.syncToolbar(); render(ed, f); } }) : null));
  for (const q of cols.filter(q => f.chips.has(q.c))) {
   const hid = f.hiddenBy[q.c], group = h('section.fc-group', { 'data-c': q.c }, h('div.fc-head', null, h('span.t-label-l', { text: q.name }), hid && hid.size ? iconButton('remove', WT('{0} 조건 풀기', q.name), () => { if (f.span) delete f.span[q.c]; set(ed, f, q.c, null); }, 'sm') : null, iconButton('close', WT('{0} 묶음 빼기', q.name), () => { f.chips.delete(q.c); render(ed, f); }, 'sm')));
   if (q.num && q.vals.size > 8) { const sp = f.span && f.span[q.c] || ['', ''], nums = Array.from(q.vals.values()).filter(v => typeof v === 'number'), lo = nums.reduce((a, b) => Math.min(a, b)), hi = nums.reduce((a, b) => Math.max(a, b)), F = v => q.fmt ? FM.formatValue(v, q.fmt) : String(v), a = h('input', { value: sp[0], placeholder: F(lo), 'aria-label': WT('{0} 부터', q.name) }), b = h('input', { value: sp[1], placeholder: F(hi), 'aria-label': WT('{0} 까지', q.name) }), go = () => range(ed, f, q, a.value, b.value); [a, b].forEach(e => { e.addEventListener('change', go); }); group.append(h('div.fc-span', null, h('div.field.compact', null, a), h('span', { text: '~' }), h('div.field.compact', null, b))); }
   else { const n = counts(ed, f, q.c), keys = Array.from(q.vals.keys()).sort((a, b) => { const x = q.vals.get(a), y = q.vals.get(b); return typeof x === 'number' && typeof y === 'number' ? x - y : a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'ko', { numeric: true }); }), more = f.more && f.more[q.c];
    group.append(h('div.fc-chips', null, keys.slice(0, more ? 200 : 24).map(t => { const on = hid && !hid.has(t), k = n.get(t) || 0; return h('button.fc-chip' + (on ? '.on' : '') + (k ? '' : '.none'), { type: 'button', 'aria-pressed': String(!!on), onclick: e => press(ed, f, q, t, many || e.ctrlKey) }, h('span', { text: t === '' ? WT('(빈칸)') : t }), h('i', { text: k.toLocaleString() })); })));
    if (keys.length > 24 && !more) group.append(button(WT('나머지 {0}개 보기', Math.min(200, keys.length) - 24), { kind: 'text xs', onclick: () => { (f.more = f.more || {})[q.c] = 1; render(ed, f); } })); if (more && keys.length > 200) group.append(h('p.t-body-s.muted', { style: { margin: 0 }, text: WT('값이 많아 200개만 보여 줍니다.') })); }
   body.append(group);
  }
  const rest = cols.filter(q => !f.chips.has(q.c)); if (rest.length) { const s = h('select', { 'aria-label': WT('묶음 더하기') }, h('option', { value: '', text: WT('열 고르기') }), rest.map(q => h('option', { value: q.c, text: q.name }))); s.addEventListener('change', () => { if (s.value !== '') { f.chips.add(+s.value); render(ed, f); } }); body.append(h('div.field', null, h('label', { text: WT('묶음 더하기') }), s)); }
  const sw = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(many), 'aria-label': WT('여러 개 고르기'), onclick: () => { f.many = !many; render(ed, f); } }); body.append(h('div.row', null, h('span', { text: WT('여러 개 고르기') }), sw));
  p.append(h('header', null, h('h3', { text: WT('필터 조각') }), iconButton('close', WT('닫기'), () => { p.hidden = true; delete p.dataset.kind; ed.focus(); })), h('div.scroll', null, body)); p.querySelector('.scroll').scrollTop = top;
 }
 let timer = 0;
 function follow(ed) { if (ed.side.hidden || ed.side.dataset.kind !== 'slicer' || !ed.side.querySelector('.fc-sum')) return; clearTimeout(timer); timer = setTimeout(() => { if (ed.side.hidden || !ed.side.isConnected || !ed.side.querySelector('.fc-sum') || ed.side.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return; const f = ed.filters[ed.active]; if (f) { if (!f.chips) f.chips = start(columns(ed, f)); render(ed, f); } else { ed.side.hidden = true; delete ed.side.dataset.kind; } }, 160); }
 root.WSlicer = { open, follow };
})(window);
