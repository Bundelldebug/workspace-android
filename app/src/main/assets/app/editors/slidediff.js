// Sets this presentation beside another file: which slides are new, gone, moved or changed, and takes over single ones.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, line = d => Array.from(d.querySelectorAll('p, li, h1, h2, h3, h4, div')).filter(e => !e.querySelector('p, li, h1, h2, h3, h4, div, ul, ol')).map(e => e.textContent.replace(/\s+/g, ' ').trim()), read = x => { const d = document.createElement('div'); d.innerHTML = String(x || ''); d.querySelectorAll('li > ul, li > ol').forEach(l => { const p = document.createElement('p'); while (l.previousSibling) p.prepend(l.previousSibling); l.before(p); }); const l = line(d); return (l.length ? l : [d.textContent.replace(/\s+/g, ' ').trim()]).filter(Boolean); };
 // what a slide says and how it looks
 function sum(s) {
  const text = [], look = [], R = n => Math.round((+n || 0) / 2); for (const it of s.items || []) { if (it.role === 'slideNumber') continue; if (it.html) text.push(...read(it.html)); if (it.rows) it.rows.forEach(r => r.forEach(c => { if (c && c.html) text.push(...read(c.html)); })); look.push([it.type, it.shape || '', R(it.x), R(it.y), R(it.w), R(it.h), Math.round(it.rot || 0), it.fill || '', it.src ? it.src.length + it.src.slice(-40) : ''].join()); }
  const notes = String(s.notes || '').trim(); return { text, look: look.sort().join('|') + '#' + (s.bg || 'FFFFFF') + (s.bgImage ? s.bgImage.length : ''), notes, words: new Set(text.join(' ').toLowerCase().split(/[\s,.·()]+/).filter(Boolean)) };
 }
 function near(a, b) { if (!a.words.size && !b.words.size) return a.look === b.look ? 1 : .35; let n = 0; for (const w of a.words) if (b.words.has(w)) n++; const j = n / (a.words.size + b.words.size - n || 1); return Math.min(1, j + (a.text[0] && a.text[0] === b.text[0] ? .3 : 0)); }
 // [{ a, b, kind }] in order; a: slide here, b: slide of the other file
 function match(A, B) {
  const n = A.length, m = B.length, S = A.map(a => B.map(b => { const s = near(a, b); return s >= .3 ? s : -1; })), T = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = Math.max(T[i + 1][j], T[i][j + 1], S[i][j] > 0 ? S[i][j] + T[i + 1][j + 1] : 0);
  const out = []; let i = 0, j = 0; while (i < n || j < m) { if (i < n && j < m && S[i][j] > 0 && Math.abs(T[i][j] - S[i][j] - T[i + 1][j + 1]) < 1e-9) out.push({ a: i++, b: j++ }); else if (j >= m || i < n && T[i + 1][j] >= T[i][j + 1]) out.push({ a: i++, b: -1 }); else out.push({ a: -1, b: j++ }); }
  for (const x of out.filter(q => q.b < 0)) { let best = null; for (const y of out) if (y.a < 0 && !y.gone && S[x.a][y.b] >= .6 && (!best || S[x.a][y.b] > S[x.a][best.b])) best = y; if (best) { x.b = best.b; x.moved = true; best.gone = true; } }
  return out.filter(q => !q.gone).map(q => { const a = A[q.a], b = B[q.b], text = a && b && a.text.join('\n') !== b.text.join('\n'), look = a && b && a.look !== b.look, notes = a && b && a.notes !== b.notes; return { a: q.a, b: q.b, moved: !!q.moved, text, look, notes, kind: !b ? 'here' : !a ? 'there' : q.moved || text || look || notes ? 'diff' : 'same' }; });
 }
 const gone = (x, y) => { const l = y.slice(); return x.filter(t => { const i = l.indexOf(t); if (i >= 0) { l.splice(i, 1); return false; } return true; }); };
 async function open(ed) {
  const got = await ed.ctx.host.call('openDialog', { kind: 'slides' }).catch(e => { ed.ctx.app.errorDialog(WT('파일을 열지 못했습니다'), e); return null; }), f = Array.isArray(got) ? got[0] : got; if (!f) return; let m; try { m = await root.WFormats.open(f.name, await ed.ctx.host.bytesOf(f)); } catch (e) { ed.ctx.app.errorDialog(WT('비교할 파일을 열지 못했습니다'), e); return; }
  if (!m || m.kind !== 'slides') { snackbar(WT('프레젠테이션 파일만 비교할 수 있습니다.')); return; } return show(ed, m, f.name);
 }
 async function show(ed, m, name) {
  ed.stopEdit(); const from = Object.assign({}, root.WPaper.DECK, m.size || {}), box = h('div.sd-list'), info = h('div.sr-info', { role: 'status' }), only = h('input', { type: 'checkbox', checked: true }), W = 208, other = m.slides || []; if (!other.length) { snackbar(WT('비교할 슬라이드가 없습니다.')); return; }
  // the same scale on both sides, so that only real moves show up
  const B = other.map(s => sum(root.WSlidePick.fit(s, from, ed.size, true)));
  const pic = (s, size, n, t) => { if (!s) return h('div.sd-none', { style: { width: W + 'px', height: Math.round(W * size.h / size.w) + 'px' }, text: t }); const k = root.WSlidesEditor.slideNode(Object.assign({ items: [] }, s), size, false); k.style.transform = 'scale(' + W / size.w + ')'; return h('div', null, h('span.sl-thumb', { style: { display: 'block', width: W + 'px', height: W * size.h / size.w + 'px' } }, k), h('small', { text: WT('{0}번', n + 1) })); };
  const take = x => { const s = root.WSlidePick.fit(other[x.b], from, ed.size); for (const it of s.items) if (/^#slide:/.test(it.link || '')) delete it.link; let at; if (x.kind === 'there') { const prev = rows.slice(0, rows.indexOf(x)).filter(q => q.a >= 0).pop(); at = prev ? prev.a + 1 : 0; ed.slides.splice(at, 0, s); } else { at = x.a; const old = ed.slides[at]; s.id = old.id; if (old.section) s.section = old.section; ed.slides[at] = s; } ed.cur = at; ed.selected.clear(); ed.renderStrip(); ed.renderSlide(); ed.changed(true); draw(); snackbar(WT('{0}번 슬라이드에 가져왔습니다.', at + 1), { action: WT('실행 취소'), onAction: () => { ed.undo(); draw(); } }); };
  let rows = [], A = []; const draw = () => {
   A = ed.slides.map(sum); rows = match(A, B); const c = k => rows.filter(x => x.kind === k).length; info.textContent = c('diff') + c('here') + c('there') ? WT('달라진 슬라이드 {0}장, 지금 문서에만 {1}장, 고른 파일에만 {2}장, 같은 슬라이드 {3}장', c('diff'), c('here'), c('there'), c('same')) : WT('두 파일의 슬라이드가 모두 같습니다.');
   box.replaceChildren(...rows.filter(x => !only.checked || x.kind !== 'same').slice(0, 150).map(x => {
    const a = A[x.a], b = B[x.b], tags = x.kind === 'here' ? [WT('지금 문서에만')] : x.kind === 'there' ? [WT('고른 파일에만')] : x.kind === 'same' ? [WT('같음')] : [x.moved && WT('자리 옮김'), x.text && WT('글 바뀜'), x.look && WT('모양 바뀜'), x.notes && WT('노트 바뀜')].filter(Boolean), del = x.text ? gone(b.text, a.text) : [], add = x.text ? gone(a.text, b.text) : [], cut = l => l.slice(0, 6);
    return h('div.sd-row', null, pic(ed.slides[x.a], ed.size, x.a, WT('없음')), pic(other[x.b], from, x.b, WT('없음')), h('div.sd-what', null, h('div.sd-tags', null, tags.map(t => h('span', { text: t }))), cut(add).map(t => h('div.sd-add', { text: t })), cut(del).map(t => h('div.sd-del', { text: t })), x.kind === 'same' || x.kind === 'here' ? null : h('button.btn.tonal', { type: 'button', text: x.kind === 'there' ? WT('이 슬라이드 가져오기') : WT('고른 파일 것으로 바꾸기'), onclick: () => take(x) })));
   }));
  }; only.addEventListener('change', draw); draw();
  await dialog({ title: WT('다른 파일과 비교'), size: 'wide', body: h('div.stack', null, info, h('div.sh-checks', null, h('label', null, only, h('span', { text: WT('달라진 것만 보기') }))), h('div.sd-row.sd-head', null, h('b', { style: { width: W + 'px' }, text: WT('지금 문서') }), h('b', { style: { width: W + 'px' }, text: name }), h('b', { text: WT('차이') })), box), actions: [{ label: WT('닫기'), value: true, default: true }] });
 }
 root.WSlideDiff = { open, show, match, sum };
})(window);
