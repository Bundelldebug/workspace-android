// Mail merge: {{field}} marks in a document are filled from the rows of a table (file or pasted text).
(function (root) {
 'use strict';
 const { h, iconButton, button, snackbar, dialog } = root.WUI;
 const FIELD = /\{\{\s*([^{}]+?)\s*\}\}/g;
 const MAX = 500;

 // first row = field names, the rest = records
 function toData(rows) {
  rows = rows.filter(r => r.some(v => String(v).trim() !== ''));
  if (rows.length < 2) throw new Error('머리글 한 줄과 자료가 한 줄 이상 필요합니다.');
  const seen = new Set();
  const fields = rows[0].map((v, i) => { let n = String(v).trim().replace(/[{}]/g, '') || '열' + (i + 1); while (seen.has(n)) n += '_2'; seen.add(n); return n; });
  const records = rows.slice(1, MAX + 1).map(r => Object.fromEntries(fields.map((f, i) => [f, r[i] == null ? '' : String(r[i])])));
  return { fields, records, cut: rows.length - 1 > MAX };
 }
 function fromSheets(model) {
  const FM = root.WFormula, si = model.active || 0, sh = model.sheets[si], book = new FM.Book(model.sheets, model.names);
  const rows = [];
  for (const a in sh.cells) { const p = FM.parseAddr(a); if (!p) continue; let v = ''; try { v = book.display(si, a); } catch (_) { v = sh.cells[a].v; } (rows[p.r] = rows[p.r] || [])[p.c] = v == null ? '' : v; }
  const width = rows.reduce((m, r) => Math.max(m, r ? r.length : 0), 0);
  return toData(rows.filter(Boolean).map(r => Array.from({ length: width }, (_, i) => r[i] == null ? '' : r[i])));
 }
 const fill = (html, rec) => root.WSearch.inHtml(html, t => root.WSearch.replaceAll(t, new RegExp(FIELD.source, 'g'), m => rec[m[1]] != null ? rec[m[1]] : m[0])).html;
 function usedFields(html) { const t = document.createElement('div'); t.innerHTML = html; return Array.from(new Set(Array.from(t.textContent.matchAll(FIELD), m => m[1]))); }
 function merged(model, records) {
  const out = JSON.parse(JSON.stringify(Object.assign({}, model, { source: undefined, comments: undefined })));
  out.html = records.map(r => fill(model.html, r)).join('<hr class="page-break">');
  if (records.length === 1) for (const k of ['header', 'footer', 'headerFirst', 'footerFirst']) if (out.page[k]) out.page[k] = fill(out.page[k], records[0]);
  return out;
 }

 function open(ed) {
  const panel = ed.rightPanel, st = ed.merge = ed.merge || { data: null, index: 0 };
  const close = () => { panel.hidden = true; if (root.CSS && CSS.highlights) CSS.highlights.delete('ws-field'); if (ed.zoom === 'fit') ed.applyZoom(); };
  const mark = () => { if (root.CSS && CSS.highlights) CSS.highlights.set('ws-field', new Highlight(...root.WSearch.find(ed.ed, new RegExp(FIELD.source, 'g')))); };
  const use = data => { st.data = data; st.index = 0; render(); if (data.cut) snackbar('자료가 많아 앞의 ' + MAX + '건만 씁니다.'); };
  const pickFile = async () => {
   const picked = await ed.ctx.host.call('openDialog', { kind: 'sheets' }).catch(() => null);
   const f = Array.isArray(picked) ? picked[0] : picked;
   if (!f) return;
   try {
    const m = await root.WFormats.open(f.name, await ed.ctx.host.bytesOf(f));
    if (m.kind !== 'sheets') throw new Error('스프레드시트나 CSV 파일을 골라 주세요.');
    st.name = f.name; use(fromSheets(m));
   } catch (e) { ed.ctx.app.errorDialog('자료를 읽지 못했습니다', e); }
  };
  const pasteTable = async () => {
   const ta = h('textarea', { rows: '8', placeholder: '이름\t회사\n김하늘\t한빛상사' });
   const text = await dialog({ title: '표 붙여넣기', body: h('div.stack', null, h('p.t-body-m', { text: '스프레드시트에서 복사한 표를 붙여넣으세요. 첫 줄은 필드 이름입니다.', style: { margin: 0 } }), h('div.field', { style: { height: '180px' } }, ta)), actions: [{ label: '취소', value: null }, { label: '사용', value: () => ta.value, default: true }] });
   if (!text) return;
   try { st.name = '붙여넣은 표'; use(toData(root.WCsv.parseRows(text.trim(), text.includes('\t') ? '\t' : ','))); } catch (e) { ed.ctx.app.errorDialog('자료를 읽지 못했습니다', e); }
  };
  const insert = f => { ed.restoreRange(); ed.insertHtml(root.WXml.escHtml('{{' + f + '}}')); mark(); render(); };
  const finish = records => {
   const doc = ed.ctx.doc, model = ed.getModel();
   ed.ctx.app.newDocument({ kind: 'docs', name: doc.name + (records.length > 1 ? ' - 병합' : ' - ' + (Object.values(records[0])[0] || '병합')), make: () => merged(model, records) });
  };
  const render = () => {
   panel.hidden = false; panel.innerHTML = '';
   const box = h('div.dc-merge');
   const d = st.data;
   box.append(h('div.mg-acts', null, button('자료 파일', { kind: (d ? 'tonal' : 'filled') + ' xs', icon: 'sheet', onclick: pickFile }), button('표 붙여넣기', { kind: 'tonal xs', icon: 'paste', onclick: pasteTable })));
   if (!d) box.append(h('p.t-body-m.muted', { text: '자료의 첫 줄을 필드 이름으로 쓰고, 나머지 줄마다 문서를 한 부씩 만듭니다.' }));
   else {
    box.append(h('p.t-body-s.muted', { text: (st.name || '자료') + ' · ' + d.records.length + '건' }), h('div.t-label-l', { text: '커서 위치에 필드 넣기' }));
    box.append(h('div.mg-fields', null, d.fields.map(f => { const b = h('button.btn.tonal.xs.sl', { type: 'button', text: f }); b.addEventListener('mousedown', e => { e.preventDefault(); ed.savedRange = ed.range() || ed.savedRange; }); b.addEventListener('click', () => insert(f)); return b; })));
    const used = usedFields(ed.serial()), missing = used.filter(f => !d.fields.includes(f));
    if (missing.length) box.append(h('p.t-body-s.mg-warn', { text: '자료에 없는 필드: ' + missing.join(', ') }));
    if (!used.length) box.append(h('p.t-body-s.muted', { text: '아직 문서에 넣은 필드가 없습니다.' }));
    const prev = h('div.thumb.mg-prev'), num = h('span.tabular', { text: (st.index + 1) + ' / ' + d.records.length });
    const step = k => { st.index = (st.index + k + d.records.length) % d.records.length; render(); };
    box.append(h('div.mg-nav', null, h('span.t-label-l', { text: '미리보기' }), iconButton('chevron_left', '이전', () => step(-1), 'sm'), num, iconButton('chevron_right', '다음', () => step(1), 'sm')), prev);
    root.WHome.previewFor(merged(ed.getModel(), [d.records[st.index]]), prev);
    box.append(h('div.mg-acts', null, button('이 한 건만', { kind: 'tonal xs', onclick: () => finish([d.records[st.index]]) }), button('모두 한 문서로 (' + d.records.length + ')', { kind: 'filled xs', onclick: () => { if (!used.length) { snackbar('먼저 문서에 필드를 넣어 주세요.'); return; } finish(d.records); } })));
   }
   panel.append(h('header', null, h('h3', { text: '메일 머지' }), iconButton('rotate', '미리보기 새로 고침', render), iconButton('close', '닫기', close)), h('div.scroll', null, box));
   mark();
  };
  render();
  root.WMotion.animate(panel, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
 }
 root.WMailMerge = { open, fill, toData, fromSheets, merged };
})(window);
