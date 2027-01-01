// Slides from a list: {{field}} marks on a slide are filled from the rows of a table, one slide (or set of slides) per row.
(function (root) {
 'use strict';
 const { h, iconButton, button, snackbar, dialog } = root.WUI, FIELD = /\{\{\s*([^{}]+?)\s*\}\}/g, MOST = 500, clone = o => JSON.parse(JSON.stringify(o));
 const id = () => Math.random().toString(36).slice(2, 10);
 // every piece of text on a slide that can hold a mark
 const holders = s => s.items.flatMap(it => it.type === 'table' ? (it.rows || []).flatMap(r => r.filter(c => c && c.html)) : it.html ? [it] : []);
 const plain = html => { const t = document.createElement('div'); t.innerHTML = html; return t.textContent; };
 const used = slides => Array.from(new Set(slides.flatMap(s => holders(s).map(x => plain(x.html)).concat(s.notes || '')).flatMap(t => Array.from(t.matchAll(FIELD), m => m[1]))));
 const fillText = (t, rec) => t.replace(FIELD, (m, f) => rec[f] != null ? rec[f] : m);
 function filled(slides, rec) {
  return slides.map(s => { const c = clone(s); c.id = id(); delete c.section; delete c.skip; c.items.forEach(i => { i.id = id(); }); for (const x of holders(c)) if (/\{\{/.test(plain(x.html))) x.html = root.WMailMerge.fill(x.html, rec); if (c.notes) c.notes = fillText(c.notes, rec); return c; });
 }
 function award(ed, fields) {
  const W = ed.size.w, H = ed.size.h, t = (y, hh, pt, text, more) => ({ id: id(), type: 'text', x: Math.round(W * .15), y: Math.round(H * y), w: Math.round(W * .7), h: Math.round(H * hh), valign: 'middle', html: '<p style="text-align:center"><span style="font-size:' + pt + 'pt' + (more || '') + '">' + root.WXml.escHtml(text) + '</span></p>' });
  const m = Math.round(H * .05), box = (k, c) => ({ id: id(), type: 'shape', shape: 'rect', x: m * k, y: m * k, w: W - 2 * m * k, h: H - 2 * m * k, fill: '', stroke: c, html: '' }), name = fields.find(f => /이름|성명|name/i.test(f)) || fields[0], rest = fields.filter(f => f !== name).slice(0, 2);
  return { id: id(), bg: 'FFFFFF', notes: '', items: [box(1, 'B08D3C'), box(1.35, 'D9C48A'), t(.13, .18, 44, WT('상  장'), ';font-weight:700'), t(.34, .12, 30, '{{' + name + '}}', ';font-weight:700')].concat(rest.length ? [t(.46, .08, 18, rest.map(f => '{{' + f + '}}').join(' · '))] : [], [t(.57, .16, 18, WT('위 사람은 뛰어난 성과를 거두었기에 이 상장을 드립니다.')), t(.77, .09, 16, new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }))]) };
 }
 function open(ed) {
  const st = ed.smerge = ed.smerge || { data: null, index: 0, all: false, keep: true }, box = h('div.dc-merge.sm-box'); let timer = 0, turn = 0, sync = () => {};
  const base = () => st.all ? ed.slides.filter(s => !s.skip) : [ed.slide];
  const use = (d, name) => { st.data = d; st.name = name; st.index = 0; render(); if (d.cut) snackbar(WT('자료가 많아 앞의 {0}건만 씁니다.', MOST)); };
  const pickFile = async () => {
   const got = await ed.ctx.host.call('openDialog', { kind: 'sheets' }).catch(e => { ed.ctx.app.errorDialog(WT('파일을 열지 못했습니다'), e); return null; }), f = Array.isArray(got) ? got[0] : got; if (!f) return;
   try { const m = await root.WFormats.open(f.name, await ed.ctx.host.bytesOf(f)); if (m.kind !== 'sheets') throw new Error(WT('스프레드시트나 CSV 파일을 골라 주세요.')); use(root.WMailMerge.fromSheets(m), f.name); } catch (e) { ed.ctx.app.errorDialog(WT('자료를 읽지 못했습니다'), e); }
  };
  const paste = async () => {
   const ta = h('textarea', { rows: '8', placeholder: WT('이름\t소속\t상 이름\n김하늘\t영업부\t최우수상') });
   const text = await dialog({ title: WT('명단 붙여넣기'), body: h('div.stack', null, h('p.t-body-m', { text: WT('스프레드시트에서 복사한 표를 붙여넣으세요. 첫 줄은 항목 이름입니다.'), style: { margin: 0 } }), h('div.field', { style: { height: '180px' } }, ta)), actions: [{ label: WT('취소'), value: null }, { label: WT('사용'), value: () => ta.value, default: true }] });
   if (!text) return; try { use(root.WMailMerge.toData(root.WCsv.parseRows(text.trim(), text.includes('\t') ? '\t' : ',')), WT('붙여넣은 명단')); } catch (e) { ed.ctx.app.errorDialog(WT('자료를 읽지 못했습니다'), e); }
  };
  const insert = f => {
   if (ed.editingEl) { ed.editingEl.focus(); document.execCommand('insertText', false, '{{' + f + '}}'); return; }
   const W = ed.size.w, H = ed.size.h, k = ed.slide.items.length % 6; ed.addItem({ id: id(), type: 'text', x: Math.round(W * .2), y: Math.round(H * (.2 + k * .1)), w: Math.round(W * .6), h: Math.round(H * .1), html: '<p style="text-align:center"><span style="font-size:24pt">' + root.WXml.escHtml('{{' + f + '}}') + '</span></p>' });
  };
  const make = () => {
   ed.stopEdit(); const slides = base(), d = st.data, f = used(slides); if (!f.some(x => d.fields.includes(x))) { snackbar(WT('먼저 슬라이드에 항목을 넣어 주세요.')); return; }
   const most = Math.floor(MOST / slides.length), recs = d.records.slice(0, most), out = recs.flatMap(r => filled(slides, r)), last = ed.slides.indexOf(slides[slides.length - 1]);
   if (out.length + ed.slides.length > 2000) { snackbar(WT('슬라이드가 너무 많습니다.')); return; }
   let at = last + 1; ed.slides.splice(at, 0, ...out);
   if (st.keep) slides.forEach(s => { s.skip = true; }); else { ed.slides = ed.slides.filter(s => !slides.includes(s)); at -= slides.length; }
   ed.cur = Math.max(0, ed.slides.indexOf(out[0])); ed.selected.clear(); ed.renderStrip(); ed.renderSlide(); ed.changed(true); st.all = false; render();
   snackbar(WT('{0}명의 슬라이드 {1}장을 만들었습니다.{2}', recs.length, out.length, recs.length < d.records.length ? WT(' 한 번에 {0}장까지 만듭니다.', MOST) : ''), { action: WT('실행 취소'), onAction: () => ed.undo() });
  };
  const render = () => {
   const d = st.data; box.replaceChildren(h('div.mg-acts', null, button(WT('자료 파일'), { kind: (d ? 'tonal' : 'filled') + ' xs', icon: 'sheet', onclick: pickFile }), button(WT('명단 붙여넣기'), { kind: 'tonal xs', icon: 'paste', onclick: paste })));
   if (!d) { sync = () => {}; box.append(h('p.t-body-m.muted', { text: WT('슬라이드 한 장을 틀로 삼아 명단의 줄마다 한 장씩 만듭니다. 상장, 이름표, 좌석표, 상품 카드에 쓸 수 있습니다.') })); return; }
   const chips = h('div.mg-fields', null, d.fields.map(f => { const b = h('button.btn.tonal.xs.sl', { type: 'button', text: f }); b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', () => insert(f)); return b; }));
   const note = h('p.t-body-s', { role: 'status' }), prev = h('div.sm-prev'), num = h('span.tabular'), step = k => { st.index = (st.index + k + d.records.length) % d.records.length; sync(); };
   const all = h('input', { type: 'checkbox', checked: st.all, onchange: () => { st.all = all.checked; sync(); } }), keep = h('input', { type: 'checkbox', checked: st.keep, onchange: () => { st.keep = keep.checked; } }), go = button(WT('만들기'), { kind: 'filled', onclick: make });
   const sample = button(WT('상장 틀 넣기'), { kind: 'text xs', onclick: () => { ed.stopEdit(); ed.slides.splice(ed.cur + 1, 0, award(ed, d.fields)); ed.cur++; ed.selected.clear(); ed.renderStrip(); ed.renderSlide(); ed.changed(true); sync(); } });
   box.append(h('p.t-body-s.muted', { text: WT('{0} · {1}건', st.name || WT('명단'), d.records.length) }), h('div.t-label-l', { text: WT('슬라이드에 넣을 항목') }), chips, h('p.t-body-s.muted', { text: WT('글을 고치는 중이면 커서 자리에, 아니면 새 글상자로 들어갑니다.') }), sample, note, h('div.mg-nav', null, h('span.t-label-l', { text: WT('미리보기') }), iconButton('chevron_left', WT('이전'), () => step(-1), 'sm'), num, iconButton('chevron_right', WT('다음'), () => step(1), 'sm')), prev,
    h('div.sh-checks', null, h('label', null, all, h('span', { text: WT('모든 슬라이드를 한 벌로 쓰기') })), h('label', null, keep, h('span', { text: WT('틀은 남기고 발표에서 건너뛰기') }))), go);
   sync = async () => {
    const me = ++turn, slides = base(), f = used(slides), miss = f.filter(x => !d.fields.includes(x)); num.textContent = (st.index + 1) + ' / ' + d.records.length;
    note.className = 't-body-s ' + (miss.length ? 'mg-warn' : 'muted'); note.textContent = miss.length ? WT('명단에 없는 항목: {0}', miss.join(', ')) : f.length ? WT('넣은 항목: {0}', f.join(', ')) : WT('이 슬라이드에는 아직 넣은 항목이 없습니다.'); sample.style.display = f.length ? 'none' : '';
    go.lastChild.textContent = WT('슬라이드 {0}장 만들기', Math.min(d.records.length * slides.length, Math.floor(MOST / slides.length) * slides.length));
    const show = filled([st.all ? slides[Math.max(0, slides.indexOf(ed.slide))] || slides[0] : ed.slide], d.records[st.index])[0];
    try { const cv = await ed.slideCanvas(show, 640 / ed.size.w); if (me !== turn) return; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', WT('{0}번째 미리보기', st.index + 1)); prev.replaceChildren(cv); } catch (_) { if (me === turn) prev.replaceChildren(h('p.t-body-s.muted', { text: WT('미리보기를 그리지 못했습니다.') })); }
   };
   sync();
  };
  ed.onSlideDrawn = () => { if (!box.isConnected) { ed.onSlideDrawn = null; return; } clearTimeout(timer); timer = setTimeout(() => { if (box.isConnected && !ed.side.hidden) sync(); }, 250); };
  render(); ed.panel(WT('명단으로 슬라이드 만들기'), box);
 }
 root.WSlideMerge = { open, used, filled, award };
})(window);
