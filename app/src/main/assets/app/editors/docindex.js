// Index of words at the end of a document: where each word appears, by page, grouped by first letter.
(function (root) {
 'use strict';
 const { h, button, dialog, snackbar } = root.WUI, esc = s => root.WXml.escHtml(s), ID = 'ws_index', GAP = '\u2003', CHO = 'ㄱㄱㄴㄷㄷㄹㅁㅂㅂㅅㅅㅇㅈㅈㅊㅋㅌㅍㅎ';
 const SKIP = 'nav, pre, code, .ws-del, .ws-eq, sup.ws-fn', LINE = new RegExp('^(.+?)' + GAP + '\\d+(?:~\\d+)?(?:, \\d+(?:~\\d+)?)*$');
 const OTHER = new RegExp('^([ㄱ-ㅎA-Z]|' + root.WLang.pattern('0~9 · 기호') + ')$');
 const letter = w => { const c = w.trim()[0] || '', n = c.charCodeAt(0) - 0xAC00; return n >= 0 && n < 11172 ? CHO[Math.floor(n / 588)] : /[a-z]/i.test(c) ? c.toUpperCase() : /[ㄱ-ㅎ]/.test(c) ? c : WT('0~9 · 기호'); };
 const rank = g => /[ㄱ-ㅎ]/.test(g) ? 0 : /^[A-Z]$/.test(g) ? 1 : 2;
 // the index already in the document: its heading and the lines this tool wrote
 function own(ed) {
  const a = ed.ed.querySelector('a.ws-bm[data-bm="' + ID + '"]'), head = a && a.closest('h1, h2, h3, h4, h5, h6, p'); if (!head) return null; const els = [], terms = []; let el = head.nextElementSibling;
  for (; el && el.tagName === 'P'; el = el.nextElementSibling) { const t = el.textContent.trim(), m = LINE.exec(t); if (m) terms.push(m[1]); else if (!OTHER.test(t)) break; els.push(el); }
  return { head, els, terms };
 }
 // a word counts where it starts: 예산 is found in 예산을 but not in 재예산; Latin words must match whole
 function places(text, term) { const out = [], t = text.toLowerCase(), q = term.toLowerCase(), first = q[0], last = q[q.length - 1], word = c => /[가-힣a-z0-9]/i.test(c || ''); let i = t.indexOf(q); for (; i >= 0; i = t.indexOf(q, i + q.length)) { if (word(first) && word(t[i - 1]) && !(/[가-힣]/.test(first) && /[a-z0-9]/i.test(t[i - 1]))) continue; if (/[a-z0-9]/i.test(last) && /[a-z0-9]/i.test(t[i + q.length] || '')) continue; out.push([i, i + q.length]); } return out; }
 function pages(ed, terms) {
  const mine = own(ed), base = ed.ed.getBoundingClientRect().top, step = ed.pageStep(), z = ed.zoomFactor(), got = new Map(terms.map(t => [t, new Set()]));
  for (const run of root.WSearch.runs(ed.ed)) { const el = run.parts[0].node.parentElement; if (el.closest(SKIP) || mine && (mine.head.contains(el) || mine.els.some(x => x.contains(el)))) continue; for (const t of terms) for (const [a, b] of places(run.text, t)) { const g = root.WSearch.rangeOf(run, a, b), r = g && (g.getClientRects()[0] || el.getBoundingClientRect()); if (r) got.get(t).add(Math.max(0, Math.floor((r.top + r.height / 2 - base) / z / step)) + 1); } }
  return got;
 }
 const list = set => { const n = Array.from(set).sort((a, b) => a - b), out = []; for (let i = 0; i < n.length; i++) { let j = i; while (n[j + 1] === n[j] + 1) j++; out.push(j - i > 1 ? n[i] + '~' + n[j] : n.slice(i, j + 1).join(', ')); i = j; } return out.join(', '); };
 function html(got) { const by = new Map(); for (const [t, s] of got) if (s.size) { const g = letter(t); if (!by.has(g)) by.set(g, []); by.get(g).push(t); } return Array.from(by).sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], 'ko')).map(([g, ts]) => '<p><b>' + esc(g) + '</b></p>' + ts.sort((a, b) => a.localeCompare(b, 'ko')).map(t => '<p>' + esc(t) + GAP + list(got.get(t)) + '</p>').join('')).join(''); }
 const clean = s => { const seen = new Set(); return String(s).split(/[\n,]/).map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())).slice(0, 500); };
 function build(ed, terms) {
  const put = () => { const mine = own(ed), body = html(pages(ed, terms)); if (!body) return false; mine.els.forEach(x => x.remove()); mine.head.insertAdjacentHTML('afterend', body); return true; };
  if (!Array.from(pages(ed, terms).values()).some(s => s.size)) return null;
  if (!own(ed)) { const last = ed.ed.lastElementChild; if (last && last.tagName === 'P' && !last.textContent.trim() && !last.querySelector('img, a, .ws-eq')) last.remove(); ed.ed.insertAdjacentHTML('beforeend', WT('<hr class="page-break"><h1><a class="ws-bm" id="bm-{0}" data-bm="{1}"></a>찾아보기</h1><p><br></p>', ID, ID)); }
  put(); ed.paginate(); if (own(ed).head.nextElementSibling) { put(); ed.paginate(); } // an index in the middle moves the pages after it
  ed.dirty(); ed.snapshot(); return Array.from(pages(ed, terms)).filter(x => !x[1].size).map(x => x[0]);
 }
 // words worth listing: the ones used most, and the ones in headings
 function suggest(ed) { const n = new Map(), mine = own(ed); for (const run of root.WSearch.runs(ed.ed)) { const el = run.parts[0].node.parentElement; if (el.closest(SKIP) || mine && (mine.head.contains(el) || mine.els.some(x => x.contains(el)))) continue; const k = el.closest('h1, h2, h3, h4') ? 3 : 1; for (const w of run.text.match(/[가-힣]+|[A-Za-z][A-Za-z'-]*/g) || []) { const s = root.WDocStyle.stem(w); if (s && !root.WDocStyle.COMMON.has(s)) n.set(s, (n.get(s) || 0) + k); } } return Array.from(n).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).slice(0, 24).map(x => x[0]); }
 async function open(ed) {
  if (!ed.paged) { snackbar(WT('쪽 번호가 필요합니다. 보기 메뉴에서 페이지로 나누어 보기를 켜 주세요.')); return; } if (ed.page.cols > 1) { snackbar(WT('다단 문서는 쪽 번호를 셀 수 없어 찾아보기를 만들 수 없습니다.')); return; }
  const mine = own(ed), words = suggest(ed); if (!words.length && !mine && !ed.ed.textContent.trim()) { snackbar(WT('먼저 문서에 내용을 써 주세요.')); return; }
  const box = h('textarea', { rows: '9', 'aria-label': WT('찾아보기에 넣을 말'), placeholder: WT('한 줄에 하나씩 적어 주세요') }); box.value = mine ? mine.terms.join('\n') : ''; const chips = h('div.ds-words');
  const draw = () => { const have = new Set(clean(box.value).map(x => x.toLowerCase())); chips.replaceChildren(...words.map(w => { const on = have.has(w.toLowerCase()), b = button(w, { kind: (on ? 'filled' : 'tonal') + ' xs', onclick: () => { const l = clean(box.value); box.value = (on ? l.filter(x => x.toLowerCase() !== w.toLowerCase()) : l.concat(w)).join('\n'); draw(); } }); b.setAttribute('aria-pressed', String(on)); return b; })); }; box.addEventListener('input', draw); draw();
  const ok = await dialog({ title: mine ? WT('찾아보기 다시 만들기') : WT('찾아보기 만들기'), body: h('div.stack', null, h('p.t-body-m', { text: WT('적은 말이 나오는 쪽을 모아 문서 끝에 넣습니다. 글을 고친 뒤에는 이 메뉴를 다시 열어 새로 만드세요.'), style: { margin: 0 } }), words.length ? h('div.t-label-l', { text: WT('자주 나온 말') }) : null, chips, h('div.field', null, h('label', { text: WT('넣을 말') }), box)), actions: [{ label: WT('취소'), value: false }, { label: mine ? WT('다시 만들기') : WT('만들기'), value: true, default: true }] });
  if (!ok) return; const terms = clean(box.value); if (!terms.length) { snackbar(WT('찾아보기에 넣을 말을 적어 주세요.')); return; } ed.snapshot(); const miss = build(ed, terms); if (!miss) { snackbar(WT('문서에 나오는 말이 없습니다.')); return; } own(ed).head.scrollIntoView({ block: 'center' }); snackbar(WT('{0}개 말을 넣었습니다.{1}', terms.length - miss.length, miss.length ? WT(' 문서에 없는 말: {0}{1}', miss.slice(0, 3).join(', '), miss.length > 3 ? WT(' 외 {0}개', miss.length - 3) : '') : ''));
 }
 root.WDocIndex = { open, build, places, own, list };
})(window);
