// Takes a formula apart: the cells it reads, and what each inner piece gives, from the inside out.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, FM = root.WFormula, PART = /"(?:[^"]|"")*"?|'(?:[^']|'')*'!?|[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*!?|[<>]=|<>|[\s\S]/g, CELL = /^(?:(?:'(?:[^']|'')+'|[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*)!)?\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?$/i, FLAT = /^\s*(?:"(?:[^"]|"")*"|[-+]?[\d.]+%?|TRUE|FALSE)?\s*$/i;
 function show(v) {
  if (v && (v.spill || v.range)) v = v.spill || v.range; if (Array.isArray(v)) { const l = v.map(r => Array.isArray(r) ? r : [r]), n = l.reduce((s, r) => s + r.length, 0); if (n > 1) return { text: WT('{{0}{1}}  {2}칸', l.slice(0, 4).map(r => r.slice(0, 5).map(x => show(x).text).join(', ') + (r.length > 5 ? ', …' : '')).join('; '), l.length > 4 ? '; …' : '', n.toLocaleString()) }; v = l[0] && l[0][0]; }
  if (v == null || v === '') return { text: v === '' ? WT('"" (빈 글자)') : WT('빈 칸') }; if (FM.isErr(v)) return { text: String(v), bad: true }; if (typeof v === 'boolean') return { text: v ? WT('TRUE (참)') : WT('FALSE (거짓)') }; if (typeof v === 'number') return { text: Number.isInteger(v) ? v.toLocaleString() : String(+v.toPrecision(12)) }; return { text: '"' + (String(v).length > 80 ? String(v).slice(0, 80) + '…' : v) + '"' };
 }
 // f without '=': { refs: [{ text, … }], steps: [{ a, b, text, value, skip }] }
 function take(book, si, f) {
  const P = [], open = [], spans = []; let at = 0; for (const w of f.match(PART) || []) { P.push({ w, a: at, b: at + w.length }); at += w.length; }
  const run = t => { try { return show(book.evalFormula(si, t)); } catch (e) { return { text: e && e.code || '#VALUE!', bad: true }; } }, local = /\b(LET|LAMBDA)\s*\(/i.test(f.replace(/"(?:[^"]|"")*"/g, ''));
  P.forEach((p, i) => {
   if (p.w === '(') { const fn = i && /^[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*$/.test(P[i - 1].w) ? P[i - 1] : null; open.push({ a: fn ? fn.a : p.a, fn: fn && fn.w.toUpperCase(), args: [], s: p.b }); }
   else if ((p.w === ',' || p.w === ';') && open.length) { const o = open[open.length - 1]; o.args.push([o.s, p.a]); o.s = p.b; }
   else if (p.w === ')' && open.length) { const o = open.pop(); o.args.push([o.s, p.a]); if (o.fn) for (const [a, b] of o.args) spans.push({ a, b }); spans.push({ a: o.a, b: p.b, fn: o.fn, args: o.args }); }
  });
  spans.push({ a: 0, b: f.length }); const off = [], seen = new Set(), steps = [];
  for (const s of spans) if (s.fn === 'IF' && s.args.length > 1) { let c; try { c = book.evalFormula(si, f.slice(...s.args[0])); } catch (_) { continue; } if (c && typeof c === 'object' || FM.isErr(c)) continue; const no = s.args[c ? 2 : 1]; if (no) off.push(no); }
  for (const s of spans) { while (/\s/.test(f[s.a] || '') && s.a < s.b) s.a++; while (s.b > s.a && /\s/.test(f[s.b - 1])) s.b--; const t = f.slice(s.a, s.b), whole = s.b - s.a === f.length; if (!t || !whole && (FLAT.test(t) || CELL.test(t) || local || /^[\w.ㄱ-힝]+$/.test(t)) || seen.has(t)) continue; seen.add(t); steps.push({ a: s.a, b: s.b, text: t, value: run(t), skip: off.some(([a, b]) => s.a >= a && s.b <= b) }); }
  const refs = [], had = new Set(); let m; const re = /"(?:[^"]|"")*"|(?:(?:'(?:[^']|'')+'|[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*)!)?\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?(?![\w(.])|[A-Za-z_ㄱ-힝][\w.ㄱ-힝]*/gi;
  while ((m = re.exec(f))) { const t = m[0], k = t.replace(/\$/g, '').toUpperCase(); if (t[0] === '"' || had.has(k) || !CELL.test(t) && !(book.names && book.names[t] != null)) continue; had.add(k); refs.push({ a: m.index, b: m.index + t.length, text: t, value: run(t) }); }
  return { refs, steps };
 }
 async function open(ed) {
  if (ed.editing) ed.commit(); const a = FM.addr(ed.sel.r, ed.sel.c), c = ed.sh.cells[a], v = c && c.v; if (typeof v !== 'string' || v[0] !== '=' || v.length < 2) { snackbar(WT('수식이 든 칸을 고른 뒤 눌러 주세요.')); return; }
  const f = v.slice(1), t = take(ed.book, ed.active, f), top = h('code.fs-top'), paint = s => { top.replaceChildren('=', ...(s ? [f.slice(0, s.a), h('mark', { text: f.slice(s.a, s.b) }), f.slice(s.b)] : [f])); }, row = (s, n) => h('button.fs-row' + (s.value.bad ? '.bad' : '') + (s.skip ? '.skip' : ''), { type: 'button', onclick: () => paint(s), onmouseenter: () => paint(s), onfocus: () => paint(s) }, h('b', { text: n }), h('code', { text: s.text }), h('span', { text: s.skip ? WT('쓰이지 않음') : s.value.text })); paint(null);
  const bad = t.steps.find(s => s.value.bad && !s.skip) || null, res = t.steps[t.steps.length - 1];
  await dialog({ title: WT('{0} 수식 풀어 보기', a), body: h('div.stack', null, top, bad ? h('div.sr-info', { text: WT('오류는 {0} 에서 처음 나왔습니다.', bad.text) }) : null, t.refs.length ? h('div.t-label-l', { text: WT('읽어 온 값') }) : null, t.refs.length ? h('div.fs-list', null, t.refs.map(s => row(s, '·'))) : null, h('div.t-label-l', { text: WT('계산 순서') }), h('div.fs-list', null, t.steps.map((s, i) => row(s, s === res ? '=' : String(i + 1))))), actions: [{ label: WT('닫기'), value: true, default: true }] });
 }
 root.WFormulaSteps = { open, take, show };
})(window);
