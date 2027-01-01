// Sheet check: errors, formulas that break the pattern around them, totals that miss rows, numbers kept as text and stray blanks.
(function (root) {
 'use strict';
 const { h, iconButton, button, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr;
 const WHY = { '#DIV/0!': WT('0이나 빈 칸으로 나눴습니다.'), '#VALUE!': WT('숫자 자리에 글자가 들어 있습니다.'), '#REF!': WT('가리키던 칸이 지워졌습니다.'), '#NAME?': WT('함수나 이름을 잘못 적었습니다.'), '#N/A': WT('찾는 값이 없습니다.'), '#NUM!': WT('계산할 수 없는 숫자입니다.'), '#CIRC!': WT('수식이 자기 자신을 다시 가리킵니다.') };
 const isF = v => typeof v === 'string' && v.length > 1 && v[0] === '=', norm = f => String(f).replace(/"[^"]*"|\s+/g, m => m[0] === '"' ? m : '').toUpperCase(), NUM = /^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?$/;
 const num = s => { const t = s.trim().replace(/,/g, ''); return /%$/.test(t) ? +(parseFloat(t) / 100).toPrecision(15) : +t; };
 const span = l => { const parts = []; for (const p of l) { const q = parts[parts.length - 1]; if (q && q.c === p.c && q.r1 === p.r - 1) q.r1 = p.r; else parts.push({ c: p.c, r0: p.r, r1: p.r }); } return parts.map(q => A(q.r0, q.c) + (q.r1 > q.r0 ? ':' + A(q.r1, q.c) : '')).join(', '); };
 function check(ed) {
  const out = [], book = ed.book;
  ed.sheets.forEach((sh, si) => {
   const at = (r, c) => { const x = r >= 0 && c >= 0 && sh.cells[A(r, c)]; return x ? x.v : null; }, val = (r, c) => book.value(si, A(r, c)), filled = v => v != null && v !== '', cells = [];
   for (const a in sh.cells) { const x = sh.cells[a]; if (x && filled(x.v)) { const p = FM.parseAddr(a); if (p) cells.push({ r: p.r, c: p.c, v: x.v }); } } cells.sort((p, q) => p.c - q.c || p.r - q.r); if (!cells.length) return;
   const add = (kind, what, why, list, fix) => out.push({ si, kind, what, why, list, where: span(list), fix }), set = (r, c, v) => { sh.cells[A(r, c)] = Object.assign({}, sh.cells[A(r, c)], { v }); }, numeric = new Map(); for (const x of cells) if (typeof val(x.r, x.c) === 'number') numeric.set(x.c, (numeric.get(x.c) || 0) + 1);
   const texts = new Map(), blanks = new Map(), errs = new Map(), push = (m, k, x) => { if (!m.has(k)) m.set(k, []); m.get(k).push(x); };
   for (const x of cells) {
    const { r, c, v } = x;
    if (isF(v)) {
     const got = val(r, c); if (FM.isErr(got)) push(errs, c + got, Object.assign({ code: got }, x)); else if (!/""/.test(v)) { const empty = FM.extractRefs(v).filter(q => q.r0 === q.r1 && q.c0 === q.c1).filter(q => { const i = q.sheet == null ? si : book.sheetIndex(q.sheet); return i >= 0 && !filled(book.value(i, A(q.r0, q.c0))); }); if (empty.length && !/ISBLANK|COUNTBLANK/i.test(v)) add(WT('빈 칸 참조'), WT('수식이 빈 칸을 가리킵니다'), WT('{0}이(가) 비어 있어 0으로 계산됩니다.', empty.map(q => q.raw).join(', ')), [x]); }
     const m = /^=\s*(SUM|AVERAGE|COUNT|COUNTA|MAX|MIN)\s*\(\s*\$?([A-Z]{1,3})\$?(\d+)\s*:\s*\$?([A-Z]{1,3})\$?(\d+)\s*\)$/i.exec(v);
     if (m && m[2].toUpperCase() === m[4].toUpperCase() && FM.colIndex(m[2]) === c && +m[5] < r) { let ok = true, n = 0; for (let k = +m[5]; k < r; k++) { const q = at(k, c); if (!filled(q) || isF(q) && /^=\s*(SUM|SUBTOTAL)\b/i.test(q) || typeof val(k, c) !== 'number') ok = false; else n++; } if (ok && n) { const to = v.replace(/(\d+)(\s*\))$/, r + '$2'); add(WT('범위'), WT('바로 위 {0}행이 빠졌습니다', n), WT('{0}은(는) {1}{2}까지 넣어야 할 수 있습니다.', v, m[2].toUpperCase(), r), [x], [WT('범위 늘리기'), () => set(r, c, to)]); continue; } }
    }
    // the cells on both sides follow one pattern and this one does not
    for (const [dr, dc] of [[1, 0], [0, 1]]) { const p = at(r - dr, c - dc), n = at(r + dr, c + dc); if (!isF(p) || !isF(n)) continue; const want = FM.shift(p, dr, dc); if (norm(want) !== norm(FM.shift(n, -dr, -dc)) || norm(want) === norm(v)) continue; if (isF(v)) { const sp = at(r - dc, c - dr), sn = at(r + dc, c + dr); if (isF(sp) && norm(FM.shift(sp, dc, dr)) === norm(v) || isF(sn) && norm(FM.shift(sn, -dc, -dr)) === norm(v)) continue; } add(WT('수식'), isF(v) ? WT('이웃과 다른 수식입니다') : WT('수식 사이에 값이 들어 있습니다'), WT('이웃대로라면 {0} 입니다.', want), [x], [WT('이웃에 맞추기'), () => set(r, c, want)]); break; }
    if (typeof v === 'string' && !isF(v)) { const t = v.replace(/^'/, ''), s = t.trim(); if (NUM.test(s) && !/^[-+]?0\d/.test(s) && s.replace(/\D/g, '').length <= 15 && typeof val(r, c) === 'string' && numeric.get(c)) push(texts, c, x); else if (t !== t.trim() && t.trim()) push(blanks, c, x); }
   }
   for (const l of errs.values()) add(WT('오류'), l[0].code + (l.length > 1 ? WT(' {0}칸', l.length) : ''), WHY[l[0].code] || WT('계산하지 못했습니다.'), l);
   for (const l of texts.values()) add(WT('글자로 된 숫자'), WT('숫자 {0}칸이 글자로 들어 있습니다', l.length), WT('합계와 정렬에서 빠집니다.'), l, [WT('숫자로 바꾸기'), () => l.forEach(x => set(x.r, x.c, num(x.v.replace(/^'/, ''))))]);
   for (const l of blanks.values()) add(WT('공백'), WT('앞뒤에 빈칸이 붙은 글자 {0}칸', l.length), WT('찾기와 묶기에서 다른 값으로 봅니다.'), l, [WT('빈칸 떼기'), () => l.forEach(x => set(x.r, x.c, String(x.v).trim()))]);
   // a header row: only words, with data right below
   const top = cells.reduce((m, x) => Math.min(m, x.r), Infinity), head = cells.filter(x => x.r === top), names = new Map(); if (head.length > 1 && head.every(x => typeof x.v === 'string' && !isF(x.v)) && head.some(x => filled(at(top + 1, x.c)))) { for (const x of head) push(names, x.v.trim().toLowerCase(), x); for (const l of names.values()) if (l.length > 1) add(WT('머리글'), WT('‘{0}’ 열이 {1}개입니다', l[0].v.trim(), l.length), WT('필터와 요약표에서 헷갈립니다. 이름을 다르게 해 보세요.'), l); }
  });
  const rank = [WT('오류'), WT('범위'), WT('수식'), WT('글자로 된 숫자'), WT('빈 칸 참조'), WT('공백'), WT('머리글')]; return out.sort((a, b) => a.si - b.si || rank.indexOf(a.kind) - rank.indexOf(b.kind) || a.list[0].r - b.list[0].r || a.list[0].c - b.list[0].c);
 }
 function open(ed) {
  if (ed.editing) ed.commit(); const p = ed.side, box = h('div.dc-proof'); let list = [];
  const show = (x, card) => { if (x.si !== ed.active) ed.switchSheet(x.si); const a = x.list[0], one = x.list.every((q, i) => q.c === a.c && q.r === a.r + i), z = x.list[x.list.length - 1]; ed.select(a.r, a.c); if (one && z !== a) ed.select(z.r, z.c, true); box.querySelectorAll('.pf-card').forEach(c => c.classList.toggle('on', c === card)); };
  // the sheet may have changed since the list was made (typing, undo), so each fix is looked up again first
  const apply = xs => { if (ed.editing) ed.commit(); const key = x => [x.si, x.where, x.kind, x.why].join('|'), now = new Map(check(ed).map(x => [key(x), x])), live = xs.map(x => now.get(key(x))).filter(Boolean); if (!live.length) { render(); snackbar(WT('내용이 바뀌어 다시 점검했습니다.')); return 0; } ed.record('book'); live.forEach(x => x.fix[1]()); ed.after(); render(); return live.length; };
  const render = () => {
   if (ed.editing) ed.commit(); list = check(ed); box.innerHTML = ''; const safe = list.filter(x => x.fix && (x.kind === WT('공백') || x.kind === WT('글자로 된 숫자')));
   if (!list.length) box.append(h('p.t-body-m.muted', { text: WT('시트 {0}개를 살펴봤습니다. 걸리는 곳이 없습니다.', ed.sheets.length) }));
   else box.append(h('div.pf-top', null, h('span.t-label-l', { text: WT('{0}곳', list.length) }), safe.length ? button(WT('숫자·공백 한 번에 고치기'), { kind: 'filled xs', onclick: () => { const n = apply(safe); if (n) snackbar(WT('{0}곳을 고쳤습니다.', n), { action: WT('실행 취소'), onAction: () => { ed.undo(); render(); } }); } }) : null));
   list.slice(0, 200).forEach(x => { const card = h('div.pf-card', { tabindex: '0', onclick: () => show(x, card), onkeydown: e => { if (e.key === 'Enter' && e.target === card) show(x, card); } }, h('div.pf-why', { text: (ed.sheets.length > 1 ? ed.sheets[x.si].name + ' · ' : '') + x.where + ' · ' + x.kind }), h('div.pf-fix', null, h('strong', { text: x.what })), h('div.pf-why', { text: x.why }), x.fix ? h('div.pf-acts', null, button(x.fix[0], { kind: 'tonal xs', onclick: e => { e.stopPropagation(); if (x.si !== ed.active) ed.switchSheet(x.si); apply([x]); } })) : null); box.append(card); });
   if (list.length > 200) box.append(h('p.t-body-s.muted', { text: WT('앞의 200곳만 보여 줍니다.') }));
  };
  render(); p.hidden = false; p.replaceChildren(h('header', null, h('h3', { text: WT('시트 점검') }), iconButton('rotate', WT('다시 점검'), render), iconButton('close', WT('닫기'), () => { p.hidden = true; })), h('div.scroll', null, box)); root.WMotion.animate(p, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
 }
 root.WSheetCheck = { open, check };
})(window);
