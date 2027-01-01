// Saved phrases: a short word expands to a longer text (space after the word, or F3).
(function (root) {
 'use strict';
 const { h, iconButton, button, dialog, snackbar } = root.WUI;
 const list = () => root.WStore.settings.autotext || [];
 const save = l => root.WStore.setSetting('autotext', l.slice(0, 300));
 const p2 = n => String(n).padStart(2, '0');
 const VARS = { 날짜: d => d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.', 요일: d => root.WLang.weekday(d.getDay(), 'long'), 시간: d => p2(d.getHours()) + ':' + p2(d.getMinutes()), 문서이름: (d, ed) => ed.ctx.doc.name };
 const fill = (t, ed) => t.replace(/\{([^{}\n]{1,20})\}/g, (all, w) => { const k = Object.keys(VARS).find(v => root.WLang.forms(v).includes(w)); return k ? VARS[k](new Date(), ed) : all; }) /* in the words of any language */;
 const toHtml = (e, ed) => e.html ? fill(e.html, ed) : root.WXml.escHtml(fill(e.text, ed)).replace(/\n/g, '<br>');
 const plain = e => e.text || (() => { const t = document.createElement('div'); t.innerHTML = e.html; return t.textContent; })();

 // the word in front of the caret; auto = a space was just typed after it
 function expand(ed, auto) {
  const s = getSelection();
  if (!s.rangeCount || !s.isCollapsed || !list().length) return false;
  const node = s.anchorNode, at = s.anchorOffset;
  if (!node || node.nodeType !== 3 || !ed.ed.contains(node) || ed.closest('pre', node)) return false;
  let end = at;
  if (auto) { if (!/[ \u00a0]/.test(node.nodeValue[at - 1] || '')) return false; end = at - 1; }
  const m = /(\S+)$/.exec(node.nodeValue.slice(0, end)); if (!m) return false;
  const hit = list().find(e => e.key === m[1]);
  if (!hit) return false;
  ed.snapshot();
  const r = document.createRange(); r.setStart(node, end - m[1].length); r.setEnd(node, at);
  const box = document.createElement('div'); box.innerHTML = toHtml(hit, ed) + (auto ? '&nbsp;' : '');
  if (box.querySelector('p, div, ul, ol, table, h1, h2, h3, h4, blockquote, hr')) { s.removeAllRanges(); s.addRange(r); document.execCommand('insertHTML', false, box.innerHTML); }
  else {
   // plain insertion keeps the surrounding style; insertHTML would write it out as extra spans
   const last = box.lastChild; r.deleteContents(); while (box.lastChild) r.insertNode(box.lastChild);
   const c = document.createRange(); if (last.nodeType === 3) c.setStart(last, last.length); else c.setStartAfter(last); c.collapse(true);
   s.removeAllRanges(); s.addRange(c);
  }
  ed.dirty(); ed.snapshot();
  return true;
 }
 async function edit(entry, html) {
  const key = h('input', { value: entry ? entry.key : '', placeholder: WT('예: 주소'), maxlength: '30' });
  const ta = h('textarea', { rows: '6', placeholder: WT('넣을 내용') }); ta.value = entry ? plain(entry) : html ? plain({ html }) : '';
  const before = ta.value, rich = entry ? entry.html : html;
  const vars = h('div.at-vars', null, Object.keys(VARS).map(k => WT(k)).map(k => button('{' + k + '}', { kind: 'tonal xs', onclick: () => { ta.setRangeText('{' + k + '}', ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); } })));
  const out = await dialog({ title: entry ? WT('상용구 수정') : WT('상용구 추가'), body: h('div.stack', null, h('div.field', null, h('label', { text: WT('줄임말 (빈칸 없이)') }), key), h('div.field', { style: { height: 'auto' } }, h('label', { text: WT('내용') }), ta), vars, rich ? h('p.t-body-s.muted', { text: WT('내용을 그대로 두면 글자 서식도 함께 저장됩니다.'), style: { margin: 0 } }) : null), actions: [{ label: WT('취소'), value: null }, { label: WT('저장'), value: () => ({ key: key.value.replace(/\s/g, ''), text: ta.value }), default: true }] });
  if (!out) return false;
  if (!out.key || !out.text.trim()) { snackbar(WT('줄임말과 내용을 모두 입력해 주세요.')); return false; }
  const e = rich && out.text === before ? { key: out.key, html: rich } : { key: out.key, text: out.text };
  save([e].concat(list().filter(x => x.key !== out.key && !(entry && x.key === entry.key))));
  return true;
 }
 function open(ed) {
  const panel = ed.rightPanel, r0 = ed.range() || ed.savedRange; ed.savedRange = r0;
  const close = () => { panel.hidden = true; if (ed.zoom === 'fit') ed.applyZoom(); ed.focus(); };
  const put = e => { ed.restoreRange(); ed.insertHtml(toHtml(e, ed)); ed.savedRange = ed.range(); };
  const render = () => {
   panel.hidden = false; panel.innerHTML = '';
   const sw = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(root.WStore.settings.autotextSpace !== false), 'aria-label': WT('빈칸을 누르면 바로 바꾸기') });
   sw.onclick = () => { const on = sw.getAttribute('aria-checked') !== 'true'; sw.setAttribute('aria-checked', String(on)); root.WStore.setSetting('autotextSpace', on); };
   const box = h('div.dc-proof', null,
    h('p.t-body-s.muted', { text: WT('줄임말을 쓰고 빈칸이나 F3을 누르면 저장한 내용으로 바뀝니다.') }),
    h('div.row', null, h('span', { text: WT('빈칸을 누르면 바로 바꾸기') }), sw),
    h('div.pf-top', null, button(WT('새로 추가'), { kind: 'filled xs', icon: 'add', onclick: async () => { if (await edit()) render(); } }),
     button(WT('선택한 글로 추가'), { kind: 'tonal xs', onclick: async () => { const r = ed.range() || ed.savedRange; if (!r || r.collapsed) { snackbar(WT('먼저 본문에서 글을 선택해 주세요.')); return; } const d = document.createElement('div'); d.append(r.cloneContents()); if (await edit(null, d.innerHTML)) render(); } })));
   if (!list().length) box.append(h('p.t-body-m.muted', { text: WT('저장한 상용구가 없습니다.') }));
   list().forEach(e => {
    const card = h('div.pf-card', { tabindex: '0' }, h('div.at-key', null, h('strong', { text: e.key }), iconButton('edit', WT('수정'), async ev => { ev.stopPropagation(); if (await edit(e)) render(); }, 'sm'), iconButton('delete', WT('삭제'), ev => { ev.stopPropagation(); const old = list(); save(old.filter(x => x !== e && x.key !== e.key)); render(); snackbar(WT('‘{0}’ 상용구를 지웠습니다.', e.key), { action: WT('실행 취소'), onAction: () => { save(old); render(); } }); }, 'sm')), h('div.pf-why.at-text', { text: plain(e).slice(0, 160) }));
    card.addEventListener('mousedown', ev => { if (!ev.target.closest('button')) { ev.preventDefault(); ed.savedRange = ed.range() || ed.savedRange; } });
    card.addEventListener('click', () => put(e));
    card.addEventListener('keydown', ev => { if (ev.target === card && ev.key === 'Enter') { ev.preventDefault(); put(e); } });
    box.append(card);
   });
   panel.append(h('header', null, h('h3', { text: WT('상용구') }), iconButton('close', WT('닫기'), close)), h('div.scroll', null, box));
  };
  render();
  root.WMotion.animate(panel, [{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
 }
 root.WAutotext = { expand, open, fill };
})(window);
