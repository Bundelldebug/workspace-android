// Compares the words of two PDFs: what was taken out, what was put in, and where. Line breaks and page breaks do not count as changes.
(function (root) {
 'use strict';
 const { h, button, iconButton, snackbar } = root.WUI, T = root.WPdfText, wide = s => Array.from(s).reduce((n, c) => n + (c.charCodeAt(0) > 0x1100 ? 1 : .56), 0);
 // words of a page with their places (parts of the page); page numbers at the edges are left out
 function words(l, pg, page) {
  const out = []; for (const q of l) { if ((q.y < pg.h * .1 || q.y > pg.h * .9) && /^[-–\s]*\d{1,4}(\s*\/\s*\d{1,4})?(쪽)?[-–\s]*$/.test(q.t)) continue; let n = 0; const at = k => { let s = 0; for (const p of q.parts) { if (k <= s + p.t.length) return p.x + (p.x1 - p.x) * wide(p.t.slice(0, k - s)) / (wide(p.t) || 1); s += p.t.length; } return q.x1; };
   for (const m of q.t.matchAll(/[\p{L}\p{N}]+(?:[.,:]\p{N}+)*|[^\p{L}\p{N}\s]/gu)) { const x = at(m.index), x1 = at(m.index + m[0].length); out.push({ t: m[0], k: m[0].normalize('NFC'), sp: n && m.index > n || !n, page, line: q, r: [x / pg.w, (q.y - q.size * .92) / pg.h, (x1 - x) / pg.w, q.size * 1.2 / pg.h] }); n = m.index + m[0].length; } } return out;
 }
 // [[i, j], …] of the words that stayed: words that occur once in both files are the anchors, the short parts between them are compared in full
 function same(a, b) {
  const out = [], work = [[0, a.length, 0, b.length]];
  while (work.length) {
   let [a0, a1, b0, b1] = work.pop(); while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) out.push([a0++, b0++]); while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) out.push([--a1, --b1]); const M = a1 - a0, N = b1 - b0; if (!M || !N) continue;
   if (M * N <= 1e6) { const W = N + 1, dp = new Uint16Array((M + 1) * W); for (let i = M - 1; i >= 0; i--) for (let j = N - 1; j >= 0; j--) dp[i * W + j] = a[a0 + i] === b[b0 + j] ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]); let i = 0, j = 0; while (i < M && j < N) if (a[a0 + i] === b[b0 + j]) out.push([a0 + i++, b0 + j++]); else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) i++; else j++; continue; }
   let chain = null; for (const g of [4, 2, 1]) { const idx = (x, s, e) => { const m = new Map(); for (let i = s; i + g <= e; i++) { const k = x.slice(i, i + g).join('\u0001'); m.set(k, m.has(k) ? -1 : i); } return m; }, ma = idx(a, a0, a1), mb = idx(b, b0, b1), p = []; for (const [k, i] of ma) if (i >= 0 && mb.get(k) >= 0) p.push([i, mb.get(k)]); if (!p.length) continue;
    const tail = [], prev = p.map(() => -1); p.forEach((q, i) => { let lo = 0, hi = tail.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (p[tail[mid]][1] < q[1]) lo = mid + 1; else hi = mid; } if (lo) prev[i] = tail[lo - 1]; tail[lo] = i; }); chain = []; for (let i = tail[tail.length - 1]; i >= 0; i = prev[i]) chain.push(p[i]); chain.reverse(); break; }
   if (!chain) continue; let x = a0, y = b0; for (const [i, j] of chain) { out.push([i, j]); work.push([x, i, y, j]); x = i + 1; y = j + 1; } work.push([x, a1, y, b1]);
  } return out.sort((p, q) => p[0] - q[0]);
 }
 const text = l => l.map((w, i) => (i && (w.sp || w.line !== l[i - 1].line) ? ' ' : '') + w.t).join('');
 const rects = l => { const o = []; let z = null; for (const w of l) { if (z && z.line === w.line && z.page === w.page) z.r[2] = w.r[0] + w.r[2] - z.r[0]; else o.push(z = { line: w.line, page: w.page, r: w.r.slice() }); } return o; };
 // [{ was, now, before, after, a (word before the change), at: words of b }]
 function diff(a, b) {
  const keep = same(a.map(w => w.k), b.map(w => w.k)); keep.push([a.length, b.length]); const raw = []; let i = 0, j = 0; for (const [x, y] of keep) { if (x > i || y > j) raw.push([i, x, j, y]); i = x + 1; j = y + 1; }
  // one unchanged word between two changes reads better as part of the change
  const g = []; for (const q of raw) { const z = g[g.length - 1]; if (z && q[2] - z[3] < 2 && q[0] - z[1] < 2 && q[0] > z[0]) { z[1] = q[1]; z[3] = q[3]; } else g.push(q); }
  const flat = l => l.map(w => w.k).join(''); return g.map(([a0, a1, b0, b1]) => ({ was: a.slice(a0, a1), now: b.slice(b0, b1), before: b.slice(Math.max(0, b0 - 5), b0), after: b.slice(b1, b1 + 5), near: b[b0 - 1] || b[b1] || null, tail: !b[b0 - 1] })).filter(d => flat(d.was) !== flat(d.now));
 }
 async function readAll(pages, read) { const out = []; for (let i = 0; i < pages.length; i++) { const { l, pg } = await read(pages[i]); if (pg) out.push(...words(l, pg, i)); if (i % 10 === 9) await new Promise(r => setTimeout(r)); } return out; }
 async function other(st, f) { let pw = ''; for (;;) try { const pdf = await root.WPdfDoc.open(root.WPdf.b64ToBytes(f.data), pw); return pdf; } catch (e) { if (!e || !e.locked) throw e; pw = await root.WApp.askPassword(f.name, !!pw); if (!pw) return null; } }
 // tools: what the PDF viewer offers (read, showHits, focusHit)
 async function run(st, tools, side, jump, file) {
  const f = file || await st.ctx.host.call('pickPdf', {}); if (!f || !f.data) return; let pdf; try { pdf = await other(st, f); if (!pdf) return; } catch (e) { snackbar(WT('고른 PDF를 읽지 못했습니다.')); return; } snackbar(WT('두 PDF를 비교하는 중입니다…'), { duration: 30000 });
  const now = await readAll(st.pages, tools.read), was = await readAll(pdf.pages.map((_, i) => i), async i => ({ l: await T.read(pdf, i), pg: pdf.pages[i] })); if (!now.length || !was.length) { snackbar(WT('{0}에 읽을 수 있는 글자가 없습니다. 스캔한 그림은 비교할 수 없습니다.', now.length ? WT('고른 PDF') : WT('지금 PDF'))); return; }
  const list = diff(was, now); show(st, tools, side, jump, list, f.name); snackbar(list.length ? WT('바뀐 곳이 {0}곳 있습니다.', list.length) : WT('두 PDF의 글이 같습니다.')); return list;
 }
 function show(st, tools, side, jump, list, name) {
  const pages = st.pages.slice(), hits = list.map(d => { const l = d.now.length ? rects(d.now) : d.near ? [{ page: d.near.page, r: [d.near.r[0] + (d.tail ? -.004 : d.near.r[2]), d.near.r[1], .004, d.near.r[3]] }] : []; return { p: pages[l.length ? l[0].page : 0], rects: l.filter(x => x.page === l[0].page).map(x => x.r) }; }), kind = d => !d.was.length ? WT('넣음') : !d.now.length ? WT('뺌') : WT('고침'), count = k => list.filter(d => kind(d) === k).length;
  const cut = s => s.length > 400 ? s.slice(0, 400) + '…' : s, results = h('div.stack', { style: { gap: '6px' } }), shut = () => { side.hidden = true; tools.showHits([]); }; let at = -1; const go = i => { if (!list.length) return; at = (i + list.length) % list.length; tools.focusHit(at, jump); Array.from(results.children).forEach((c, k) => { c.classList.toggle('on', k === at); if (k === at) c.scrollIntoView({ block: 'nearest' }); }); };
  list.slice(0, 500).forEach((d, i) => results.append(h('button.vw-hit', { type: 'button', onclick: () => go(i) }, h('b', { text: WT('{0}쪽 · {1}', pages.indexOf(hits[i].p) + 1, kind(d)) }), h('div.t-body-s.vd-line', null, text(d.before) + ' ', d.was.length ? h('del', { text: cut(text(d.was)) }) : null, d.was.length && d.now.length ? ' ' : null, d.now.length ? h('ins', { text: cut(text(d.now)) }) : null, ' ' + text(d.after)))));
  const report = async () => { const esc = root.WXml.escHtml, td = (s, w) => '<td style="width:' + w + 'pt"><p>' + (esc(s) || '<br>') + '</p></td>', me = (st.ctx.doc && st.ctx.doc.name) || WT('문서'); const html = WT('<h1>PDF 비교 결과</h1><p>이전 파일: {0}</p><p>지금 파일: {1}</p><p>바뀐 곳 {2}곳</p><table><tbody><tr>{3}</tr>{4}</tbody></table>', esc(name), esc(me), list.length, [WT('쪽'), WT('이전'), WT('지금')].map((t, i) => '<td style="width:' + [40, 205, 205][i] + 'pt;background-color:' + root.WPaper.INK.head + '"><p><b>' + t + '</b></p></td>').join(''), list.map((d, i) => '<tr>' + td(String(pages.indexOf(hits[i].p) + 1), 40) + td(text(d.was), 205) + td(text(d.now), 205) + '</tr>').join('')); await root.WApp.newDocument({ kind: 'docs', name: WT('{0} 비교 결과', me), make: () => ({ kind: 'docs', html }) }); };
  side.hidden = false; side.replaceChildren(h('header', null, h('h3', { text: WT('PDF 비교') }), iconButton('close', WT('닫기'), shut)), h('div.scroll', null, h('div.stack', { style: { gap: '10px' } }, h('div.t-body-m', { role: 'status', text: list.length ? WT('‘{0}’과 견주어 {1}. 노란 자리가 지금 파일에서 바뀐 곳입니다.', name, [WT('고침'), WT('넣음'), WT('뺌')].filter(count).map(k => k + ' ' + count(k)).join(', ')) : WT('‘{0}’과 글이 같습니다. 그림과 모양은 비교하지 않습니다.', name) }), list.length ? h('div.row', { style: { gap: '6px' } }, iconButton('chevron_up', WT('이전 바뀐 곳'), () => go(at - 1), 'sm'), iconButton('chevron_down', WT('다음 바뀐 곳'), () => go(at + 1), 'sm'), button(WT('결과를 문서로'), { kind: 'tonal xs', icon: 'doc', onclick: report })) : null, results, list.length > 500 ? h('div.t-body-s.muted', { text: WT('목록에는 앞의 500곳만 보입니다.') }) : null))); tools.showHits(hits); if (list.length) go(0);
 }
 root.WPdfDiff = { run, diff, words, same, text };
})(window);
