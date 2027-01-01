// One way of writing: finds words, dates, amounts and quotes that a document writes in more than one way, and settles on one.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, SKIP = 'pre, code, .ws-del, del, .ws-eq, sup.ws-fn, nav.ws-toc', esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), H = '가-힣';
 const JOSA = '으로부터|에게서|이라는|에서는|으로는|이라고|까지|부터|에서|에게|으로|이나|처럼|보다|라는|라고|이란|들이|들은|들을|들의|이며|이고|이다|마다|만|은|는|이|가|을|를|의|에|와|과|도|로|들|란|나|요', TAIL = new RegExp('^(.{2,}?)(?:' + JOSA + ')$'), END = '(?=(?:' + JOSA + ')?(?![' + H + 'A-Za-z0-9]))';
 // words too common to say anything about how they are spaced
 const PLAIN = /^(그|이|저|및|등|수|것|때|더|또|각|총|약|매|전|후|두|세|네|한|안|못|잘|다|왜|좀|곧|꼭)$/;
 const stems = w => { const m = TAIL.exec(w); return m ? [w, m[1]] : [w]; }, two = n => String(n).padStart(2, '0'), good = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(+y, +m, 0).getDate();
 const DATE = [['2026년 1월 2일', '(\\d{4})년 ?(\\d{1,2})월 ?(\\d{1,2})일', (y, m, d) => y + '년 ' + +m + '월 ' + +d + '일'], ['2026. 1. 2.', '(\\d{4})\\. ?(\\d{1,2})\\. ?(\\d{1,2})(?:\\.(?!\\d)|(?![\\d.]))', (y, m, d) => y + '. ' + +m + '. ' + +d + '.'], ['2026-01-02', '(\\d{4})-(\\d{1,2})-(\\d{1,2})(?![\\d-])', (y, m, d) => y + '-' + two(m) + '-' + two(d)], ['2026/01/02', '(\\d{4})/(\\d{1,2})/(\\d{1,2})(?![\\d/])', (y, m, d) => y + '/' + two(m) + '/' + two(d)]];
 const UNIT = 'km|cm|mm|kg|mg|ml|mL|GB|MB|TB|kB|KB|kWh|kW|Hz|m|g|L';
 // group: { title, ways: [{ label, n }], fix(k) → [[RegExp, match → text]] }
 function find(texts) {
  const out = [], all = texts.join('\n'), hits = re => (all.match(re) || []).length;
  // words: together or apart, with or without a hyphen, capital letters
  const single = new Map(), pairs = new Map(), latin = new Map();
  for (const t of texts) {
   const w = t.match(new RegExp('[' + H + ']+|[^' + H + ']+', 'g')) || [];
   for (let i = 0; i < w.length; i++) { if (!/[가-힣]/.test(w[i])) continue; if (/[A-Za-z0-9]$/.test(w[i - 1] || '')) continue; for (const s of stems(w[i])) if (s.length >= 3) single.set(s, 1); if (/^[ \u00a0]$/.test(w[i + 1] || '') && w[i + 2] && !PLAIN.test(w[i])) for (const s of stems(w[i + 2])) if (s.length >= 2 && !PLAIN.test(s)) pairs.set(w[i] + ' ' + s, 1); }
   const seen = /[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z][A-Za-z0-9]*)*/g; let m; while ((m = seen.exec(t))) { const first = !/\S/.test(t.slice(0, m.index).replace(/^.*[.!?…]["”’)]?\s/s, '')), k = m[0].toLowerCase().replace(/-/g, ''); if (k.length < 3) continue; if (!latin.has(k)) latin.set(k, new Map()); const g = latin.get(k); g.set(m[0], (g.get(m[0]) || { n: 0, mid: 0 })); g.get(m[0]).n++; if (!first) g.get(m[0]).mid++; }
  }
  const done = [], apart = [...pairs.keys()].filter(p => single.has(p.replace(' ', ''))).sort((a, b) => a.length - b.length);
  for (const p of apart) { const j = p.replace(' ', ''); if (done.some(d => j.startsWith(d) || p.startsWith(d))) continue; const A = new RegExp('(?<![' + H + 'A-Za-z0-9])' + esc(p).replace(' ', '[ \\u00a0]') + END, 'g'), B = new RegExp('(?<![' + H + 'A-Za-z0-9])' + esc(j) + END, 'g'), a = hits(A), b = hits(B); if (!a || !b) continue; done.push(j, p); out.push({ kind: WT('띄어쓰기'), ways: [{ label: p, n: a }, { label: j, n: b }], fix: k => [k ? [A, () => j] : [B, () => p]] }); }
  for (const g of latin.values()) { const list = [...g].filter(([w, c]) => c.mid || !(/^[A-Z][a-z0-9-]*$/.test(w) && g.has(w[0].toLowerCase() + w.slice(1)))); if (list.length < 2) continue; list.sort((a, b) => b[1].n - a[1].n); out.push({ kind: WT('영문 표기'), ways: list.map(([w, c]) => ({ label: w, n: c.n })), fix: k => list.filter((_, i) => i !== k).map(([w]) => [new RegExp('(?<![A-Za-z0-9-])' + esc(w) + '(?![A-Za-z0-9-])', 'g'), () => list[k][0]]) }); }
  // dates
  const D = DATE.map(d => new RegExp('(?<![\\d./-])' + d[1], 'g')), dn = D.map(re => [...all.matchAll(re)].filter(m => good(m[1], m[2], m[3])).length), put = (kind, ways, fix) => { const on = ways.map((w, i) => i).filter(i => ways[i].n); if (on.length > 1) out.push({ kind, ways: on.map(i => ways[i]), fix: k => fix(on[k]) }); };
  put(WT('날짜'), DATE.map((d, i) => ({ label: d[0], n: dn[i] })), k => D.map((re, i) => i === k ? null : [re, m => good(m[1], m[2], m[3]) ? DATE[k][2](m[1], m[2], m[3]) : m[0]]).filter(Boolean));
  const CU = '(?= ?(?:원|명|개|건|대|권|회|달러|점|부|장|km|kg|m|g)(?![A-Za-z]))', com = new RegExp('(?<![\\d.,])\\d{1,3}(?:,\\d{3})+' + CU, 'g'), bare = new RegExp('(?<![\\d.,])\\d{4,}' + CU, 'g'); put(WT('큰 수'), [{ label: WT('12,000원'), n: hits(com) }, { label: WT('12000원'), n: hits(bare) }], k => [k ? [com, m => m[0].replace(/,/g, '')] : [bare, m => m[0].replace(/\B(?=(\d{3})+$)/g, ',')]]);
  const us = new RegExp('(?<=\\d)[ \\u00a0](' + UNIT + ')(?![A-Za-z])', 'g'), un = new RegExp('(?<=\\d)(' + UNIT + ')(?![A-Za-z0-9])', 'g'); put(WT('단위 띄어쓰기'), [{ label: '10 kg', n: hits(us) }, { label: '10kg', n: hits(un) }], k => [k ? [us, m => m[1]] : [un, m => ' ' + m[1]]]);
  const pc = /(?<=\d) ?%/g, pw = /(?<=\d) ?퍼센트/g, pr = /(?<=\d) ?프로(?![가-힣]*(?:그램|젝트|필))(?=[\s.,로가를은이의]|$)/g; put(WT('백분율'), [{ label: '30%', n: hits(pc) }, { label: '30퍼센트', n: hits(pw) }, { label: '30프로', n: hits(pr) }], k => [pc, pw, pr].map((re, i) => i === k ? null : [re, () => ['%', '퍼센트', '프로'][k]]).filter(Boolean));
  const qc = /[“”]/g, qs = /"([^"\n]*)"/g, ss = /(?<![A-Za-z0-9])'([^'\n]*)'(?![A-Za-z])/g; put(WT('큰따옴표'), [{ label: '“말”', n: Math.ceil(hits(qc) / 2) }, { label: '"말"', n: hits(qs) }], k => [k ? [qc, () => '"'] : [qs, m => '“' + m[1] + '”']]); put(WT('작은따옴표'), [{ label: '‘말’', n: Math.ceil(hits(/[‘]/g)) }, { label: "'말'", n: hits(ss) }], k => [k ? [/‘([^’\n]*)’/g, m => "'" + m[1] + "'"] : [ss, m => '‘' + m[1] + '’']]);
  const el = /(?<!\.)\.{3}(?!\.)/g, ed = /…/g; put(WT('말줄임표'), [{ label: WT('… (한 글자)'), n: hits(ed) }, { label: WT('... (점 세 개)'), n: hits(el) }], k => [k ? [ed, () => '...'] : [el, () => '…']]);
  return out;
 }
 // how sentences end; only told, since changing it needs a person
 function tone(texts) { const n = { 합니다: 0, 해요: 0, 한다: 0 }; for (const t of texts) for (const s of t.split(/(?<=[.!?])\s+/)) { const e = s.trim().replace(/["”’)\s]+$/, ''); if (!/[.!?]$/.test(e)) continue; if (/(니다|니까|십시오)[.!?]+$/.test(e)) n.합니다++; else if (/[가-힣]요[.!?]+$/.test(e)) n.해요++; else if (/[가-힣]다[.!?]+$/.test(e)) n.한다++; } return n; }
 const runs = node => root.WSearch.runs(node).filter(r => r.parts.length && !r.parts[0].node.parentElement.closest(SKIP));
 // a fix goes through the text run by run, last to first; code and formulas are left alone
 function apply(node, rules) { let n = 0; for (const [re, to] of rules) for (const run of runs(node)) { re.lastIndex = 0; const l = [...run.text.matchAll(re)]; for (let i = l.length - 1; i >= 0; i--) { const v = to(l[i]); if (v === l[i][0]) continue; root.WSearch.replaceRange(root.WSearch.rangeOf(run, l[i].index, l[i].index + l[i][0].length), v); n++; } } return n; }
 async function open(ed) {
  const texts = runs(ed.ed).map(r => r.text), list = find(texts), t = tone(texts), used = Object.keys(t).filter(k => t[k]).sort((a, b) => t[b] - t[a]); if (!list.length && used.length < 2) { snackbar(WT('섞어 쓴 표기를 찾지 못했습니다.')); return; }
  const sel = list.map(g => { const top = g.ways.reduce((b, w, i) => w.n > g.ways[b].n ? i : b, 0); return h('select', { 'aria-label': g.kind }, g.ways.map((w, i) => h('option', { value: String(i), text: w.label, selected: i === top || null })), h('option', { value: '', text: WT('그대로 두기') })); });
  const rows = list.map((g, i) => h('div.un-row', null, h('span.un-kind', { text: g.kind }), h('span.un-ways', null, g.ways.map(w => h('span', null, w.label, h('b', { text: String(w.n) })))), sel[i]));
  const say = used.length > 1 ? h('p.sr-info', { style: { margin: 0 }, text: WT('문장 끝이 섞여 있습니다: {0}. 말투는 직접 고쳐 주세요.', used.map(k => WT('‘{0}’ {1}문장', k, t[k])).join(', ')) }) : null, keep = h('button.btn.text', { type: 'button', text: WT('모두 그대로 두기'), onclick: () => sel.forEach(s => { s.value = ''; }) });
  const ok = await dialog({ title: WT('표기 통일'), size: 'wide', body: h('div.stack', null, h('p.t-body-m', { style: { margin: 0 }, text: list.length ? WT('한 가지를 여러 방식으로 쓴 곳입니다. 오른쪽에서 고른 표기로 맞추며, 많이 쓴 쪽이 먼저 골라져 있습니다. 뜻이 다른 말이면 그대로 두세요.') : WT('낱말과 숫자 표기는 고르게 쓰였습니다.') }), list.length ? h('div.un-list', null, rows) : null, say, list.length ? h('div.row', null, keep) : null), actions: list.length ? [{ label: WT('취소'), value: false }, { label: WT('고른 대로 맞추기'), value: true, default: true }] : [{ label: WT('닫기'), value: false, default: true }] }); if (!ok) return;
  ed.snapshot(); let n = 0; list.forEach((g, i) => { if (sel[i].value !== '') n += apply(ed.ed, g.fix(+sel[i].value)); }); if (!n) { snackbar(WT('바꾼 곳이 없습니다.')); return; } ed.ed.normalize(); ed.dirty(); ed.snapshot(); snackbar(WT('{0}곳을 맞췄습니다.', n), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WUnify = { open, find, tone, apply, runs };
})(window);
