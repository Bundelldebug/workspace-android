// Links on slide objects: a web address, another slide, or a move in the show. Also makes a contents slide.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, uid = () => root.WTemplates.uid();
 const MOVES = [['#next', WT('다음 슬라이드')], ['#prev', WT('이전 슬라이드')], ['#first', WT('첫 슬라이드')], ['#last', WT('마지막 슬라이드')], ['#back', WT('방금 본 슬라이드')], ['#end', WT('슬라이드쇼 끝내기')]];
 const words = html => { const d = document.createElement('div'); d.innerHTML = String(html || '').replace(/<\/(p|li|div|h\d)>|<br>/g, ' '); return d.textContent.replace(/\s+/g, ' ').trim(); };
 const title = s => { const t = s.items.filter(i => i.type === 'text' && i.role !== 'slideNumber' && words(i.html)), p = t.find(i => i.placeholder === 'title') || t.slice().sort((a, b) => a.y - b.y)[0]; return p ? words(p.html).slice(0, 60) : ''; };
 function address(v) {
  const s = String(v || '').trim(); if (!s || /\s/.test(s)) return '';
  const u = /^(https?:\/\/|mailto:)/i.test(s) ? s : /^[^@/:]+@[^@/]+\.[a-z]{2,}$/i.test(s) ? 'mailto:' + s : /^[a-z][a-z\d+.-]*:(?!\d)/i.test(s) ? '' : 'https://' + s;
  try { const q = new URL(u); return /^mailto:/i.test(u) || q.hostname.includes('.') || q.hostname === 'localhost' || /^http/i.test(s) ? u : ''; } catch (_) { return ''; }
 }
 const describe = (ed, l) => { const m = MOVES.find(x => x[0] === l), id = /^#slide:(.+)$/.exec(l); if (m) return m[1]; if (id) { const i = ed.slides.findIndex(s => s.id === id[1]); return i < 0 ? WT('없는 슬라이드') : WT('{0}번 슬라이드', i + 1); } return l; };
 async function open(ed) {
  if (ed.editingEl) ed.stopEdit();
  const items = ed.items(); if (!items.length) { snackbar(WT('링크를 걸 글상자나 그림, 도형을 먼저 골라 주세요.')); return; }
  const had = items[0].link || '', web = had && had[0] !== '#', to = (/^#slide:(.+)$/.exec(had) || [])[1];
  const kind = h('select', null, [['web', WT('웹 주소나 메일')], ['slide', WT('이 문서의 슬라이드')], ['move', WT('슬라이드쇼 이동')]].map(([v, l]) => h('option', { value: v, text: l, selected: v === (to ? 'slide' : had && !web ? 'move' : 'web') || null })));
  const url = h('input', { value: web ? had : '', placeholder: WT('예: www.example.com'), 'data-k': 'url' }), slide = h('select', null, ed.slides.map((s, i) => h('option', { value: s.id, text: i + 1 + '. ' + (title(s) || WT('제목 없음')) + (s.skip ? WT(' (건너뜀)') : ''), selected: s.id === to || null }))), move = h('select', null, MOVES.map(([v, l]) => h('option', { value: v, text: l, selected: v === had || null })));
  const F = (l, e) => h('div.field', null, h('label', { text: l }), e), fu = F(WT('주소'), url), fs = F(WT('슬라이드'), slide), fm = F(WT('동작'), move), sync = () => { fu.hidden = kind.value !== 'web'; fs.hidden = kind.value !== 'slide'; fm.hidden = kind.value !== 'move'; }; kind.addEventListener('change', sync); sync();
  const ok = await dialog({ title: WT('링크'), size: 'narrow', body: h('div.stack', null, F(WT('누르면 갈 곳'), kind), fu, fs, fm, h('p.t-body-s.muted', { style: { margin: 0 }, text: WT('슬라이드쇼에서 이 개체를 누르면 이동합니다.') })), actions: [items.some(i => i.link) ? { label: WT('링크 없애기'), value: 'none' } : null, { label: WT('취소'), value: false }, { label: WT('적용'), value: true, default: true }].filter(Boolean) });
  if (!ok) return;
  const link = ok === 'none' ? '' : kind.value === 'web' ? address(url.value) : kind.value === 'slide' ? '#slide:' + slide.value : move.value;
  if (ok !== 'none' && !link) { snackbar(WT('주소를 확인해 주세요. 웹 주소와 메일 주소만 쓸 수 있습니다.')); return; }
  items.forEach(i => { if (link) i.link = link; else delete i.link; }); ed.renderSlide(); ed.changed(true); snackbar(link ? WT('링크를 걸었습니다: {0}', describe(ed, link)) : WT('링크를 없앴습니다.'));
 }
 // one slide that lists the titles of the others, each a link
 function agenda(ed) {
  const old = ed.slides.findIndex(s => s.items.some(i => i.role === 'agenda')), W = ed.size.w, H = ed.size.h, list = ed.slides.filter((s, i) => i !== old && i > 0 && !s.skip && title(s));
  if (!list.length) { snackbar(WT('둘째 슬라이드부터 제목이 있어야 차례를 만들 수 있습니다.')); return; }
  const use = list.slice(0, 24), cols = use.length > 8 ? use.length > 16 ? 3 : 2 : 1, rows = Math.ceil(use.length / cols), top = H * .24, step = Math.min(H * .1, H * .68 / rows), cw = W * .84 / cols, pt = Math.round(Math.min(20, step * .42) * 2) / 2, first = ed.slides[0], fg = (ed.theme && ed.theme.fg) || '1F1F1F', accent = (ed.theme && ed.theme.accent) || '0B57D0', esc = root.WXml.escHtml;
  const slide = { id: old < 0 ? uid() : ed.slides[old].id, bg: old < 0 ? (ed.slides[1] || first).bg || 'FFFFFF' : ed.slides[old].bg, notes: old < 0 ? '' : ed.slides[old].notes, items: [{ id: uid(), type: 'text', role: 'agenda', placeholder: 'title', x: W * .08, y: H * .08, w: W * .84, h: H * .12, valign: 'middle', html: WT('<p><span style="font-size:30pt;color:#{0}"><b>차례</b></span></p>', fg) }] };
  const dark = c => { const n = parseInt(c, 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 < 110; }, ink = dark(slide.bg || 'FFFFFF') ? 'FFFFFF' : dark(fg) ? fg : '1F1F1F'; slide.items[0].html = slide.items[0].html.replace('#' + fg, '#' + ink);
  use.forEach((s, i) => slide.items.push({ id: uid(), type: 'text', x: W * .08 + Math.floor(i / rows) * cw, y: top + i % rows * step, w: cw - W * .02, h: step, valign: 'middle', link: '#slide:' + s.id, html: '<p><span style="font-size:' + pt + 'pt;color:#' + (ink === 'FFFFFF' ? ink : accent) + '"><b>' + (i + 1) + '</b></span><span style="font-size:' + pt + 'pt;color:#' + ink + '">  ' + esc(title(s)) + '</span></p>' }));
  if (old < 0) ed.slides.splice(1, 0, slide); else ed.slides[old] = slide;
  ed.cur = old < 0 ? 1 : old; ed.selected.clear(); ed.renderStrip(); ed.renderSlide(); ed.changed(true);
  snackbar((old < 0 ? WT('차례 슬라이드를 만들었습니다.') : WT('차례를 새로 고쳤습니다.')) + (list.length > use.length ? WT(' 앞의 24개만 넣었습니다.') : ''));
 }
 // a link inside a slide must not take the app itself to another page
 document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('.sl-slide a[href]'); if (a) e.preventDefault(); }, true);
 root.WSlideLink = { open, agenda, title, describe, address, MOVES };
})(window);
