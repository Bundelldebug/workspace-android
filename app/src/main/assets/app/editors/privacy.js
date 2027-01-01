// Finds personal details (resident numbers, phones, e-mail, cards, accounts …) in any editor and covers the chosen ones.
(function (root) {
 'use strict';
 const { h, iconButton, button, snackbar } = root.WUI;
 const luhn = s => { let n = 0; for (let i = 0; i < s.length; i++) { let d = +s[s.length - 1 - i]; if (i % 2 && (d *= 2) > 9) d -= 9; n += d; } return n % 10 === 0; };
 const star = s => s.replace(/[\p{L}\p{N}]/gu, '*'), D = '[-–. ]?';
 // [key, name, pattern, partly hidden form, extra check]
 const KINDS = [
  ['rrn', WT('주민 · 외국인등록번호'), /(?<![\d-])\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]) ?[-–]? ?[1-8]\d{6}(?![\d-])/g, t => { const i = t.search(/[1-8]\d{6}$/); return t.slice(0, i + 1) + '******'; }],
  ['card', WT('카드 번호'), new RegExp('(?<![\\d-])[3-6]\\d{3}' + D + '\\d{4}' + D + '\\d{4}' + D + '\\d{4}(?![\\d-])', 'g'), t => { let k = 0; return t.replace(/\d/g, c => (k++, k > 4 && k < 13 ? '*' : c)); }, t => luhn(t.replace(/\D/g, ''))],
  ['license', WT('운전면허 번호'), /(?<![\d-])(?:1[1-9]|2[0-8])-\d{2}-\d{6}-\d{2}(?![\d-])/g, t => t.slice(0, 6) + '******' + t.slice(12)],
  ['phone', WT('전화번호'), new RegExp('(?<![\\d-])(?:\\+82[- ]?(?:10|[2-6]\\d?|70)|01[016-9]|0(?:2|[3-6][1-5]|70|50\\d))(?:\\) ?|' + D + ')\\d{3,4}' + D + '\\d{4}(?![\\d-])', 'g'), t => { const m = /^(.*?)(\d{3,4})([-–. ]?)(\d{4})$/.exec(t); return m[1] + '*'.repeat(m[2].length) + m[3] + m[4]; }],
  ['mail', WT('이메일'), /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, t => { const [a, b] = t.split('@'); return a.slice(0, a.length > 3 ? 2 : 1) + '*'.repeat(Math.max(2, a.length - 2)) + '@' + b; }],
  ['account', WT('계좌번호'), /(?:은행|뱅크|농협|수협|신협|새마을금고|우체국|계좌(?:번호)?|입금)[^\d\n]{0,12}(\d{2,6}(?:-\d{2,8}){1,3}|\d{10,14})(?![\d-])/g, t => { const n = t.replace(/\D/g, '').length; let k = 0; return t.replace(/\d/g, c => (k++, k > 3 && k <= n - 2 ? '*' : c)); }],
  ['passport', WT('여권 번호'), /여권[^A-Z\n]{0,10}([A-Z]\d{8}|[A-Z]\d{3}[A-Z]\d{4})(?![\dA-Z])/g, t => t.slice(0, 2) + '*'.repeat(t.length - 2)]
 ];
 const LABEL = Object.fromEntries(KINDS.map(k => [k[0], k[1]]).concat([['word', WT('직접 적은 말')]]));
 const midStar = t => { const l = Array.from(t); return l.length < 2 ? '*' : l.length === 2 ? l[0] + '*' : l[0] + star(l.slice(1, -1).join('')) + l[l.length - 1]; };
 // → [{ kind, start, end, text, soft }] in order, never overlapping; the first rule in the list wins
 function detect(text, words) {
  const out = [], put = (kind, start, t, soft) => { const end = start + t.length; if (t && !out.some(x => start < x.end && end > x.start)) out.push({ kind, start, end, text: t, soft }); };
  for (const [kind, , re, soft, ok] of KINDS) { re.lastIndex = 0; for (const m of text.matchAll(re)) { const t = m[1] || m[0], at = m.index + (m[1] ? m[0].length - m[1].length : 0); if (!ok || ok(t)) put(kind, at, t, soft(t)); } }
  for (const w of words || []) for (let i = text.indexOf(w); w && i >= 0; i = text.indexOf(w, i + w.length)) put('word', i, w, midStar(w));
  return out.sort((a, b) => a.start - b.start);
 }
 const cover = (x, style) => style === 'all' ? x.text.replace(/[^\s]/g, '●') : style === 'label' ? '[' + (x.kind === 'word' ? WT('가림') : LABEL[x.kind].replace(/ · .*?(?=등록)/, '·외국인').replace(/^주민·외국인등록번호$/, '주민등록번호')) + ']' : x.soft;
 // ---- where text lives in each editor: node() gives a tree to search, save(node) writes it back, go(range) shows it
 const boxOf = html => { const d = document.createElement('div'); d.innerHTML = html || ''; return d; }, textOf = t => { const d = document.createElement('div'); d.textContent = t; return d; };
 function places(ed, kind) {
  if (kind === 'docs') {
   const out = [{ where: WT('본문'), live: true, node: () => ed.ed, save: () => ed.ed.normalize() }], p = ed.page;
   ed.footnotes.forEach((f, i) => out.push({ where: WT('각주 {0}', i + 1), node: () => boxOf(f.html), save: n => { f.html = n.innerHTML; } }));
   ed.comments.forEach(c => out.push({ where: WT('메모'), node: () => textOf(c.text || ''), save: n => { c.text = n.textContent; } }));
   for (const [k, l] of [['header', WT('머리글')], ['footer', WT('바닥글')], ['headerFirst', WT('첫 쪽 머리글')], ['footerFirst', WT('첫 쪽 바닥글')]]) if (typeof p[k] === 'string' && p[k]) { const rich = /<\w/.test(p[k]); out.push({ where: l, node: () => (rich ? boxOf : textOf)(p[k]), save: n => { p[k] = rich ? n.innerHTML : n.textContent; } }); }
   return out;
  }
  if (kind === 'sheets') {
   const out = []; ed.sheets.forEach((s, si) => { for (const a in s.cells) { const c = s.cells[a], v = c.v, q = root.WFormula.parseAddr(a), go = () => { if (ed.active !== si) ed.switchSheet(si); ed.select(q.r, q.c); }, at = s.name + ' ' + a; if (!q) continue;
    if (typeof v === 'string' && v[0] !== '=' || typeof v === 'number' && Number.isInteger(v) && v >= 1e9) out.push({ where: at, go, order: si * 1e9 + q.r * 1e4 + q.c, node: () => textOf(String(v)), save: n => { s.cells[a] = Object.assign({}, s.cells[a], { v: n.textContent }); } });
    if (c.note) out.push({ where: WT('{0} 메모', at), go, order: si * 1e9 + q.r * 1e4 + q.c + .5, node: () => textOf(c.note), save: n => { s.cells[a] = Object.assign({}, s.cells[a], { note: n.textContent }); } }); } });
   return out.sort((a, b) => a.order - b.order);
  }
  return ed.slides.flatMap((s, si) => { const where = WT('{0}번 슬라이드', si + 1), go = it => () => { if (ed.cur !== si) ed.go(si); ed.selected = new Set(it ? [it.id] : []); ed.drawSelection(); ed.syncToolbar(); };
   return s.items.flatMap(it => it.type === 'table' ? (it.rows || []).flatMap(r => r.filter(c => c && !c.skip).map(c => ({ where, go: go(it), node: () => boxOf(c.html), save: n => { c.html = n.innerHTML; } }))) : it.html ? [{ where, go: go(it), node: () => boxOf(it.html), save: n => { it.html = n.innerHTML; } }] : [])
    .concat(s.notes ? [{ where: WT('{0} 노트', where), go: go(), node: () => textOf(s.notes), save: n => { s.notes = n.textContent; } }] : []); });
 }
 const SKIP = '.ws-eq, sup.ws-fn';
 function hitsIn(node, words) {
  const out = []; for (const run of root.WSearch.runs(node)) { if (run.parts[0].node.parentElement.closest(SKIP)) continue; for (const x of detect(run.text, words)) out.push(Object.assign(x, { range: root.WSearch.rangeOf(run, x.start, x.end), before: run.text.slice(Math.max(0, x.start - 12), x.start), after: run.text.slice(x.end, x.end + 12) })); }
  return out;
 }
 function scan(ed, kind, words) { const out = []; for (const p of places(ed, kind)) hitsIn(p.node(), words).forEach((x, i) => out.push(Object.assign(x, { place: p, i, id: p.where + '|' + i + '|' + x.text }))); return out; }
 // list: hits from scan(); every place is read again, so the order inside it still matches
 function apply(list, style, words) {
  const by = new Map(); for (const x of list) { if (!by.has(x.place)) by.set(x.place, new Set()); by.get(x.place).add(x.i); } let n = 0;
  for (const [p, want] of by) { const links = new Set(), node = p.node(), hits = hitsIn(node, words); for (let i = hits.length - 1; i >= 0; i--) { if (!want.has(i)) continue; const x = hits[i], a = x.range.startContainer.parentElement.closest('a[href]'); root.WSearch.replaceRange(x.range, cover(x, style)); if (a && node.contains(a)) { let to = a.getAttribute('href'); try { to = decodeURIComponent(to); } catch (_) { /* keep as written */ } if (/^(mailto|tel):/i.test(to) || detect(to, words).length) links.add(a); } n++; } links.forEach(a => a.replaceWith(...a.childNodes)); p.save(node); }
  return n;
 }
 function open(ed, kind) {
  if (kind === 'sheets' && ed.editing) ed.commit(); if (kind === 'slides') ed.stopEdit(); if (kind === 'docs') ed.snapshot();
  const panel = kind === 'docs' ? ed.rightPanel : ed.side, off = new Set(), offKind = new Set(); let list = [];
  const style = h('select', { 'aria-label': WT('가리는 방법') }, [['soft', WT('일부만 별표로 (010-****-5678)')], ['all', WT('모두 가리기 (●●●)')], ['label', WT('이름표로 바꾸기 ([전화번호])')]].map(([v, t]) => h('option', { value: v, text: t }))), word = h('input', { placeholder: WT('예: 홍길동, 새봄빌라'), 'aria-label': WT('함께 가릴 말') }), words = () => word.value.split(/[,\n]/).map(w => w.trim()).filter(Boolean);
  const box = h('div.dc-proof'), marks = () => { if (root.CSS && CSS.highlights) { if (kind === 'docs' && !panel.hidden) CSS.highlights.set('ws-proof-on', new Highlight(...list.filter(x => x.place.live && on(x)).map(x => x.range))); else CSS.highlights.delete('ws-proof-on'); } };
  const on = x => !off.has(x.id) && !offKind.has(x.kind);
  const close = () => { panel.hidden = true; marks(); if (kind === 'docs' && ed.zoom === 'fit') ed.applyZoom(); if (kind === 'slides') ed.fit(); ed.focus(); };
  const show = x => { if (x.place.live) { const r = x.range.getBoundingClientRect(), c = ed.canvas.getBoundingClientRect(); if (r.top < c.top + 40 || r.bottom > c.bottom - 40) ed.canvas.scrollBy({ top: r.top - c.top - c.height / 3, behavior: 'smooth' }); } else if (x.place.go) x.place.go(); };
  const run = () => {
   const pick = list.filter(on); if (!pick.length) return; if (kind === 'sheets') ed.record('book'); const n = apply(pick, style.value, words());
   if (kind === 'sheets') ed.after(); else if (kind === 'slides') { ed.renderSlide(); ed.changed(true); } else { ed.dirty(); ed.snapshot(); ed.renderFootnotes(); if (ed.applyPage) ed.applyPage(); }
   render(); snackbar(WT('{0}곳을 가렸습니다.', n), { action: WT('실행 취소'), onAction: () => { ed.undo(); if (!panel.hidden) render(); } });
  };
  const render = () => {
   list = scan(ed, kind, words()); box.innerHTML = ''; const kinds = Array.from(new Set(list.map(x => x.kind))), left = list.filter(on).length;
   if (!list.length) box.append(h('p.t-body-m.muted', { text: WT('찾은 개인정보가 없습니다.') }));
   else {
    box.append(h('div.pf-top', null, h('span.t-label-l', { text: WT('{0}곳 찾음', list.length) }), button(WT('{0}곳 가리기', left), { kind: 'filled xs', onclick: run, disabled: !left || null })));
    box.append(h('div.pv-kinds', null, kinds.map(k => h('button.pv-kind' + (offKind.has(k) ? '' : '.on'), { type: 'button', 'aria-pressed': String(!offKind.has(k)), text: LABEL[k] + ' ' + list.filter(x => x.kind === k).length, onclick: () => { offKind.has(k) ? offKind.delete(k) : offKind.add(k); render(); } }))));
    list.slice(0, 200).forEach(x => { const cb = h('input', { type: 'checkbox', checked: on(x) || null, 'aria-label': WT('{0} 가리기', x.text) }); cb.addEventListener('click', e => { e.stopPropagation(); offKind.delete(x.kind); if (cb.checked) off.delete(x.id); else off.add(x.id); render(); });
     box.append(h('div.pf-card.pv-card', { tabindex: '0', onclick: () => show(x), onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) show(x); } }, cb, h('div', null, h('div.pf-ctx', null, h('span', { text: x.before }), h('b', { text: x.text }), h('span', { text: x.after })), h('div.pf-why', { text: LABEL[x.kind] + ' · ' + x.place.where }), h('div.pf-fix', null, h('span', { text: '→' }), h('strong', { text: cover(x, style.value) }))))); });
    if (list.length > 200) box.append(h('p.t-body-s.muted', { text: WT('앞의 200곳만 보여 줍니다. 가리기는 전부에 적용됩니다.') }));
   }
   marks();
  };
  let timer = 0; word.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(render, 250); }); style.addEventListener('change', render);
  panel.hidden = false; panel.innerHTML = ''; delete panel.dataset.kind;
  panel.append(h('header', null, h('h3', { text: WT('개인정보 가리기') }), iconButton('rotate', WT('다시 찾기'), render), iconButton('close', WT('닫기'), close)), h('div.scroll', null, h('div.stack', null, h('div.field', null, h('label', { text: WT('가리는 방법') }), style), h('div.field', null, h('label', { text: WT('함께 가릴 말 (쉼표로 구분)') }), word), box, h('p.t-body-s.muted', { style: { margin: 0 }, text: WT('숫자 모양으로 찾으므로 빠지거나 잘못 찾을 수 있습니다. 사람 이름과 주소는 위 칸에 직접 적어 주세요. 그림 속 글자와 이 기기의 버전 기록에는 원래 내용이 남습니다.') }))));
  render(); root.WMotion.animate(panel, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial'); if (kind === 'slides') setTimeout(() => ed.fit(), 0);
 }
 root.WPrivacy = { open, detect, scan, apply, cover };
})(window);
