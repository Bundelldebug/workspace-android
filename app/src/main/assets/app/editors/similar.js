// Values written in different ways: puts look-alikes of a column together ("(주)한빛", "주식회사 한빛", "한빛 ") and writes them the same way.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FM = root.WFormula, A = FM.addr, L = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', MAX = 3000;
 const plain = s => String(s).normalize('NFKC').toLowerCase().replace(/\(주\)|\(유\)|\(사\)|\(재\)|주식회사|유한회사|사단법인|재단법인|\b(?:co|inc|corp|ltd|llc)\b\.?/g, ' ').replace(/[\s\p{P}\p{S}\p{Cf}]+/gu, '') || String(s).normalize('NFKC').toLowerCase().trim();
 // Hangul taken apart, so that one wrong vowel counts as one letter
 const apart = s => { let o = ''; for (const c of s) { const k = c.charCodeAt(0) - 0xAC00; o += k >= 0 && k < 11172 ? L[Math.floor(k / 588)] + String.fromCharCode(0x314F + Math.floor(k % 588 / 28)) + (k % 28 ? String.fromCharCode(0x11A7 + k % 28) : '') : c; } return o; };
 function far(a, b, max) { if (Math.abs(a.length - b.length) > max) return max + 1; let p = Array.from({ length: b.length + 1 }, (_, i) => i), pp = null; for (let i = 1; i <= a.length; i++) { const q = [i]; let low = i; for (let j = 1; j <= b.length; j++) { let v = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1); q.push(v); if (v < low) low = v; } if (low > max) return max + 1; pp = p; p = q; } return p[b.length]; }
 // numbers inside must be the same: "1공장" and "2공장" are not a slip of the finger
 const digits = s => s.replace(/\D+/g, ' ').trim();
 // list: [[text, count]] → [{ to, items: [[text, count]], n, sure }]
 function groups(list, loose) {
  const by = new Map(); for (const x of list) { const k = plain(x[0]); if (!by.has(k)) by.set(k, []); by.get(k).push(x); } let sets = Array.from(by, ([k, items]) => ({ k, j: apart(k), d: digits(k), items, n: items.reduce((s, x) => s + x[1], 0), sure: true })).sort((a, b) => b.n - a.n || a.k.length - b.k.length);
  // a rare spelling joins the more common one it is closest to
  if (loose) { const out = []; for (const s of sets) { let best = null, d = 99; if (s.j.length >= 5) for (const o of out) { if (o.d !== s.d || o.j.length < 5) continue; const max = Math.max(1, Math.floor(Math.min(o.j.length, s.j.length) / 6)), v = far(o.j, s.j, max); if (v <= max && v < d) { best = o; d = v; } } if (best && s.n <= best.n) { best.items.push(...s.items); best.n += s.n; best.sure = false; } else out.push(s); } sets = out; }
  return sets.filter(s => s.items.length > 1).map(s => { const items = s.items.sort((a, b) => b[1] - a[1] || clean(b[0]) - clean(a[0])); return { to: items[0][0].trim().replace(/\s+/g, ' '), items, n: s.n, sure: s.sure }; });
 }
 const clean = t => (t === t.trim() ? 1 : 0) + (/\s{2}/.test(t) ? 0 : 1);
 function collect(ed, c, r0, r1) { const m = new Map(); for (let r = r0; r <= r1; r++) { const x = ed.sh.cells[A(r, c)], v = x && x.v; if (typeof v !== 'string' || !v.trim() || v[0] === '=' || v[0] === "'") continue; m.set(v, (m.get(v) || 0) + 1); } return m; }
 function apply(ed, c, r0, r1, map) { let n = 0; ed.record('sheet'); for (let r = r0; r <= r1; r++) { const x = ed.sh.cells[A(r, c)]; if (x && typeof x.v === 'string' && map.has(x.v) && map.get(x.v) !== x.v) { x.v = map.get(x.v); n++; } } if (n) ed.after(); else ed.history.pop(); return n; }
 async function open(ed) {
  if (ed.readOnlyCell()) return; if (ed.editing) ed.commit(); const g = ed.dataRange(), s = ed.sel, many = s.r1 > s.r0 && s.r1 < ed.nRows - 1, c = s.c, r0 = many ? s.r0 : g.r0 + (g.r1 > g.r0 && ed.hasHeader(g) ? 1 : 0), r1 = many ? s.r1 : g.r1, all = Array.from(collect(ed, c, r0, r1));
  if (all.length < 2) { snackbar(WT('글자가 든 열의 셀을 고른 뒤 다시 눌러 주세요.')); return; } if (all.length > MAX) { snackbar(WT('서로 다른 값이 {0}가지를 넘어 비교할 수 없습니다.', MAX.toLocaleString())); return; }
  const loose = h('input', { type: 'checkbox', checked: true }), box = h('div.sm-list'), info = h('p.t-body-m', { role: 'status' }); let rows = [];
  const draw = () => { const list = groups(all, loose.checked); rows = list.slice(0, 200).map(q => { const on = h('input', { type: 'checkbox', checked: true, 'aria-label': WT('{0} 묶음 고치기', q.to) }), to = h('input', { value: q.to, 'aria-label': WT('고쳐 쓸 값') }), el = h('div.sm-row', null, on, h('div', null, to, h('div.sm-was', null, q.items.map(([t, n]) => h('button', { type: 'button', title: WT('이 값으로 쓰기'), onclick: () => { to.value = t.trim(); } }, h('span', { text: t.replace(/^\s+|\s+$/g, m => '␣'.repeat(m.length)) }), h('small', { text: WT('{0}칸', n) })))))); return { q, on, to, el }; }); box.replaceChildren(...rows.map(r => r.el)); info.textContent = list.length ? WT('{0}열에서 비슷한 값 {1}묶음을 찾았습니다.{2}', FM.colName(c), list.length, list.length > 200 ? WT(' 앞의 200묶음만 보입니다.') : WT(' 하나로 쓸 값을 확인하세요.')) : WT('다르게 적힌 비슷한 값이 없습니다.'); };
  loose.addEventListener('change', draw); draw(); if (!rows.length) { snackbar(WT('다르게 적힌 비슷한 값이 없습니다.')); return; }
  const ok = await dialog({ title: WT('비슷한 값 모으기'), body: h('div.stack', null, info, h('div.sh-checks', null, h('label', null, loose, h('span', { text: WT('한두 글자 틀린 값도 찾기') }))), box), actions: [{ label: WT('취소'), value: false }, { label: WT('하나로 고치기'), value: true, default: true }] }); if (!ok) return;
  const map = new Map(); for (const r of rows) if (r.on.checked && r.to.value.trim()) for (const [t] of r.q.items) map.set(t, (/^[=']/.test(r.to.value.trim()) ? "'" : '') + r.to.value.trim()); const n = apply(ed, c, r0, r1, map); snackbar(n ? WT('{0}칸을 고쳤습니다.', n) : WT('고칠 칸이 없습니다.'), n ? { action: WT('실행 취소'), onAction: () => ed.undo() } : undefined); return n;
 }
 root.WSimilar = { open, groups, plain, far };
})(window);
