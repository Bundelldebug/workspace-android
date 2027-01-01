// Compares two documents block by block and word by word. Formatting, tables and pictures stay as they are;
// what differs is marked as tracked insertions and deletions.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, WHO = WT('비교');
 const pic = im => 'i' + (im.src || '').length + (im.src || '').slice(-80);
 // a paragraph as comparable pieces: words, spaces, signs, pictures, formulas
 function pieces(b) {
  const out = [];
  for (const r of b.runs || []) {
   if (r.bm) out.push({ k: null, r }); else if (r.fn) out.push({ k: null, r, note: true });
   else if (r.image) out.push({ k: pic(r.image), r }); else if (r.eq != null) out.push({ k: 'e' + r.eq, r }); else if (r.br) out.push({ k: '\n', r }); else if (r.tab) out.push({ k: '\t', r });
   else for (const t of String(r.text || '').replace(/ /g, ' ').match(/ +|[\p{L}\p{N}]+|[^\p{L}\p{N} ]/gu) || []) out.push({ k: t, r, t });
  }
  return out;
 }
 const paraKey = b => pieces(b).map(x => x.k || '').join('').trim();
 const rowKey = r => r.map(c => c.hidden ? '' : c.blocks.map(key).join('\n')).join('\u0002');
 function key(b) { return b.type === 'table' ? 'T' + b.rows.map(rowKey).join('\u0003') : b.type === 'p' ? paraKey(b) : '\u0004' + b.type; }
 // longest common subsequence as steps: [i, j] same, [i, -1] only in a, [-1, j] only in b
 function steps(a, b, cap) {
  const out = []; let s = 0, e = 0; const m = a.length, n = b.length;
  while (s < m && s < n && a[s] === b[s]) { out.push([s, s]); s++; }
  while (e < m - s && e < n - s && a[m - 1 - e] === b[n - 1 - e]) e++;
  const M = m - s - e, N = n - s - e;
  if (M * N > cap) { for (let i = 0; i < M; i++) out.push([s + i, -1]); for (let j = 0; j < N; j++) out.push([-1, s + j]); }
  else {
   const W = N + 1, dp = new Uint16Array((M + 1) * W);
   for (let i = M - 1; i >= 0; i--) for (let j = N - 1; j >= 0; j--) dp[i * W + j] = a[s + i] === b[s + j] ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
   let i = 0, j = 0;
   while (i < M || j < N) if (i < M && j < N && a[s + i] === b[s + j]) out.push([s + i++, s + j++]); else if (j >= N || i < M && dp[(i + 1) * W + j] >= dp[i * W + j + 1]) out.push([s + i++, -1]); else out.push([-1, s + j++]);
  }
  for (let k = e; k > 0; k--) out.push([m - k, n - k]);
  return out;
 }
 function alike(a, b) {
  const wa = a.match(/[\p{L}\p{N}]+/gu) || [], wb = b.match(/[\p{L}\p{N}]+/gu) || []; if (!wa.length || !wb.length) return 0;
  // Korean endings change with every edit, so words count as alike when they start alike
  const head = w => w.length > 2 ? w.slice(0, 2) : w, n = {}; let same = 0;
  wa.forEach(w => { const k = head(w); n[k] = (n[k] || 0) + 1; }); wb.forEach(w => { const k = head(w); if (n[k] > 0) { n[k]--; same++; } });
  return 2 * same / (wa.length + wb.length);
 }
 // inside a stretch that differs, finds which old piece became which new one
 function pair(D, A, score) {
  if (D.length * A.length > 4e4) return [...D.map(d => [d, null]), ...A.map(a => [null, a])];
  const m = D.length, n = A.length, W = n + 1, sc = [], dp = new Float32Array((m + 1) * W);
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) { const v = score(D[i], A[j]); sc[i * W + j] = v > .4 ? v : 0; }
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) dp[i * W + j] = Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1], sc[i * W + j] ? sc[i * W + j] + dp[(i + 1) * W + j + 1] : 0);
  const out = []; let i = 0, j = 0;
  while (i < m || j < n) if (i < m && j < n && sc[i * W + j] && Math.abs(dp[i * W + j] - sc[i * W + j] - dp[(i + 1) * W + j + 1]) < 1e-4) out.push([D[i++], A[j++]]); else if (j >= n || i < m && dp[(i + 1) * W + j] >= dp[i * W + j + 1]) out.push([D[i++], null]); else out.push([null, A[j++]]);
  return out;
 }
 function* aligned(a, b, ka, kb, score) {
  let D = [], A = [];
  const go = function* () { if (D.length || A.length) yield* pair(D, A, score).map(p => ['diff', p[0], p[1]]); D = []; A = []; };
  for (const [i, j] of steps(ka, kb, 2.5e7)) if (i >= 0 && j >= 0) { yield* go(); yield ['same', a[i], b[j]]; } else if (i >= 0) D.push(a[i]); else A.push(b[j]);
  yield* go();
 }
 function merge(before, after, own, stat) { // own: which side is the document being edited ('before' | 'after')
  const mine = own === 'after', date = new Date().toISOString().slice(0, 19) + 'Z', tag = (r, kind) => r.bm || r.br || r.tab || r.fn ? r : Object.assign({}, r, { ins: undefined, del: undefined, [kind]: { author: WHO, date } });
  const ofMine = kind => (kind === 'ins') === mine, filled = b => b.type === 'table' || b.type === 'p' && !!paraKey(b);
  const whole = (b, kind) => {
   if (b.type === 'table') return Object.assign({}, b, { rows: b.rows.map(r => row(r, kind)) });
   if (b.type !== 'p') return b;
   return Object.assign({}, b, { runs: b.runs.filter(r => ofMine(kind) || !r.fn && !r.bm).map(r => tag(r, kind)) });
  };
  const row = (r, kind) => r.map(c => Object.assign({}, c, { blocks: c.blocks.map(b => whole(b, kind)) }));
  const para = (o, n) => {
   const a = pieces(o), b = pieces(n), fa = a.filter(x => x.k !== null), fb = b.filter(x => x.k !== null), base = mine ? n : o, runs = [];
   let st = steps(fa.map(x => x.k), fb.map(x => x.k), 4e6);
   // a lone space or sign between two changes reads better as part of the change
   for (let k = 1; k < st.length - 1; k++) if (st[k][0] >= 0 && st[k][1] >= 0 && !/[\p{L}\p{N}]/u.test(fa[st[k][0]].k) && fa[st[k][0]].t) { const p = st[k - 1], q = st[k + 1], lone = x => x[0] < 0 || x[1] < 0; if (lone(p) && lone(q)) { st.splice(k, 1, [st[k][0], -1], [-1, st[k][1]]); k++; } }
   const out = []; let D = [], A = []; const go = () => { out.push(...D, ...A); D = []; A = []; };
   for (const [i, j] of st) if (i >= 0 && j >= 0) { go(); out.push([mine ? fb[j] : fa[i], '']); } else if (i >= 0) D.push([fa[i], 'del']); else A.push([fb[j], 'ins']);
   go();
   // bookmarks and note marks of the edited document go back to where they were
   const list = mine ? b : a, next = new Map(); let wait = []; for (const x of list) if (x.k === null) wait.push(x); else { if (wait.length) next.set(x, wait); wait = []; }
   const put = (x, kind) => { const last = runs[runs.length - 1]; if (x.t != null && last && last.from === x.r && last.kind === kind) last.run.text += x.t; else runs.push({ from: x.r, kind, run: Object.assign({}, x.r, x.t != null ? { text: x.t } : {}) }); };
   for (const [x, kind] of out) { (next.get(x) || []).forEach(y => runs.push({ run: y.r, kind: '' })); put(x, kind); }
   wait.forEach(y => runs.push({ run: y.r, kind: '' }));
   return Object.assign({}, base, { runs: runs.map(x => x.kind ? tag(x.run, x.kind) : x.run) });
  };
  const table = (o, n) => {
   const base = mine ? n : o, plain = t => t.rows.every(r => r.length === t.rows[0].length && r.every(c => !c.hidden && c.colspan < 2 && c.rowspan < 2));
   const cells = (r, s) => (mine ? s : r).map((c, i) => Object.assign({}, c, { blocks: merge(r[i].blocks, s[i].blocks, own, null) }));
   if (plain(o) && plain(n) && o.rows[0].length === n.rows[0].length) {
    const rows = [], flat = r => rowKey(r).replace(/[\u0002\u0003]/g, ' ');
    for (const [k, r, s] of aligned(o.rows, n.rows, o.rows.map(rowKey), n.rows.map(rowKey), (r, s) => alike(flat(r), flat(s)))) rows.push(k === 'same' ? mine ? s : r : r && s ? cells(r, s) : r ? row(r, 'del') : row(s, 'ins'));
    return Object.assign({}, base, { rows });
   }
   if (o.rows.length === n.rows.length && o.rows.every((r, i) => r.length === n.rows[i].length)) return Object.assign({}, base, { rows: o.rows.map((r, i) => cells(r, n.rows[i])) });
   return null;
  };
  const out = [], note = k => { if (stat) stat[k]++; };
  for (const [k, o, n] of aligned(before, after, before.map(key), after.map(key), (x, y) => x.type !== y.type ? 0 : x.type === 'p' ? alike(paraKey(x), paraKey(y)) : x.type === 'table' ? Math.max(.41, alike(key(x), key(y))) : 0)) {
   if (k === 'same') { out.push(mine ? n : o); continue; }
   if (o && n) { const t = o.type === 'table' ? table(o, n) : para(o, n); if (t) { out.push(t); note('chg'); continue; } }
   if (o && (filled(o) || !mine)) { out.push(whole(o, 'del')); if (filled(o)) note('del'); }
   if (n && (filled(n) || mine)) { out.push(whole(n, 'ins')); if (filled(n)) note('add'); }
  }
  // the lists of both documents carry their own numbers; neighbours of one kind form one list again
  let last = null; const ids = [];
  return out.map(b => { if (b.type !== 'p' || !b.list) { last = null; return b; } const lv = b.list.level || 0, k = lv + (b.list.ordered ? 'o' : 'u') + (b.list.check ? 'c' : ''), id = last && ids[lv] && ids[lv].k === k ? ids[lv].id : b.list.id; ids[lv] = { k, id }; ids.length = lv + 1; last = b; return Object.assign({}, b, { list: Object.assign({}, b.list, { id }) }); });
 }
 function compare(mineHtml, otherHtml, otherIsOld) {
  const F = root.WFlow, a = F.htmlToBlocks(mineHtml), b = F.htmlToBlocks(otherHtml), stat = { add: 0, del: 0, chg: 0 };
  const blocks = otherIsOld ? merge(b, a, 'after', stat) : merge(a, b, 'before', stat);
  return { html: F.blocksToHtml(blocks), stat };
 }
 async function show(ed, other, name) {
  const mine = ed.stripped().innerHTML, order = h('select', null, h('option', { value: 'old', text: WT('고른 파일이 이전 문서') }), h('option', { value: 'new', text: WT('고른 파일이 고친 문서') })), only = h('input', { type: 'checkbox', checked: true });
  const page = h('div.dc-edit'), info = h('span.t-body-m'), hint = h('p.t-body-s.muted', { style: { margin: 0 } }); let res;
  const filter = () => { for (const x of page.children) x.hidden = only.checked && !x.querySelector('ins, del'); };
  const draw = () => {
   res = compare(mine, other, order.value === 'old'); page.innerHTML = res.html; filter();
   const s = res.stat, n = s.add + s.del + s.chg; info.textContent = n ? WT('바뀐 단락과 표 {0}개 · 추가 {1}개 · 삭제 {2}개', s.chg, s.add, s.del) : WT('두 문서의 내용이 같습니다.');
   hint.textContent = WT('글자와 표, 그림의 차이를 봅니다. 서식만 다른 곳은 표시하지 않습니다. 적용하면 지금 문서에 변경 내용으로 표시되고, 하나씩 수락하거나 거절할 수 있습니다.');
   return n;
  };
  if (!draw()) { snackbar(WT('두 문서의 내용이 같습니다.')); return; }
  order.addEventListener('change', draw); only.addEventListener('change', filter);
  const ok = await dialog({ title: WT('문서 비교: {0}', name), size: 'wide', body: h('div.stack', null, h('div.al-top', null, h('div.field', null, h('label', { text: WT('비교 방향') }), order), h('div.sh-checks', null, h('label', null, only, h('span', { text: WT('바뀐 곳만 보기') })))), info, h('div.lk-view.cmp', null, page), hint),
   actions: [{ label: WT('닫기'), value: false }, { label: WT('변경 내용으로 적용'), value: true, default: true }] });
  if (!ok) return;
  ed.ed.innerHTML = res.html || '<p><br></p>'; ed.renderFootnotes(); ed.dirty(); ed.snapshot(); ed.paginate(); ed.openReviewPanel();
 }
 async function open(ed) {
  const got = await ed.ctx.host.call('openDialog', { kind: 'docs' }).catch(e => { ed.ctx.app.errorDialog(WT('파일을 열지 못했습니다'), e); return null; }), f = Array.isArray(got) ? got[0] : got;
  if (!f) return;
  let m;
  try { m = await root.WFormats.open(f.name, await ed.ctx.host.bytesOf(f)); } catch (e) { ed.ctx.app.errorDialog(WT('비교할 문서를 열지 못했습니다'), e); return; }
  if (!m || m.kind !== 'docs') { snackbar(WT('문서({0}) 파일만 비교할 수 있습니다.', root.WApp.KIND_NAME.docs)); return; }
  return show(ed, m.html || '', f.name);
 }
 // accepts or refuses one marked change; lines and rows that existed only for the change go with it
 function settle(ed, el, accept) {
  if ((el.tagName === 'INS') === accept) { el.replaceWith(...el.childNodes); return; }
  const b = el.dataset.author === WHO && el.closest('p, h1, h2, h3, h4, h5, h6, li'), HAS = 'img, table, .ws-eq, ins, del, li'; el.remove();
  if (!b || !ed.contains(b) || b.textContent.trim() || b.querySelector(HAS)) return;
  const up = b.parentElement;
  if (/^T[DH]$/.test(up.tagName) && up.children.length === 1) { b.innerHTML = '<br>'; const tr = up.parentElement, t = tr.closest('table'); if (!tr.textContent.trim() && !tr.querySelector(HAS)) { tr.remove(); if (!t.rows.length) t.remove(); } }
  else { b.remove(); if (/^[OU]L$/.test(up.tagName) && !up.children.length) up.remove(); }
  if (!ed.firstChild) ed.innerHTML = '<p><br></p>';
 }
 root.WDocCompare = { open, show, compare, settle };
})(window);
