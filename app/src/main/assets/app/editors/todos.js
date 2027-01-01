// Gathers what is still to be done: checklist lines and sentences with a deadline, as a table in the document or a new sheet.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, esc = s => root.WXml.escHtml(s), squash = s => String(s).replace(/[\s\u00a0]+/g, ' ').trim(), HEAD = [WT('할 일'), WT('담당'), WT('기한'), WT('상태')];
 const DAY = '(?:\\d{4}\\s*[.\\-/년]\\s*\\d{1,2}\\s*[.\\-/월]\\s*\\d{1,2}\\s*[.일]?|\\d{1,2}월\\s*\\d{1,2}일|\\d{1,2}/\\d{1,2}|\\d{1,2}일|(?:이번|다음)\\s?(?:주|달)(?:\\s?[월화수목금토일]요일)?|[월화수목금토일]요일|오늘|내일|모레|이달 말|월말|연말)(?:\\s*\\([월화수목금토일]\\))?(?:\\s*(?:오전|오후)?\\s*\\d{1,2}(?:시(?:\\s*\\d{1,2}분)?|:\\d{2}))?';
 const DUE = new RegExp('(' + DAY + ')\\s*(?:까지|마감|전까지|이내)'), ANY = new RegExp(DAY), LABEL = /^(?:할 일|할일|TODO|To-?do|액션 아이템)\s*[:：]\s*/i;
 function read(text, done) {
  let t = squash(text).replace(LABEL, ''), who = '', due = ''; const part = t.split(/\s*[·|]\s*/);
  if (part.length === 3) { const d = part.findIndex(p => ANY.test(p)); if (d === 2) return { task: part[1], who: part[0], due: part[2].replace(/\s*까지$/, ''), done }; }
  const o = /[\s(（,/-]*(?:담당(?:자)?\s*[:：]\s*|@)([가-힣]{2,5}|[A-Za-z][\w.-]{1,20})(?:\s*(?:님|팀장|대리|과장|부장|사원))?\s*[)）]?/.exec(t); if (o) { who = o[1]; t = squash(t.replace(o[0], ' ')); }
  else { const n = /^([가-힣]{2,4}) ?(?:대리|과장|차장|부장|팀장|실장|사원|주임|매니저|이사|대표|님|씨)(?: ?님)?(?:이|가|께서|은|는)\s+/.exec(t); if (n) { who = n[1]; t = t.slice(n[0].length); } }
  const l = /[\s(（,/-]*(?:기한|마감일?)\s*[:：]\s*([^,)）]+)[)）]?/.exec(t), d = l || DUE.exec(t); if (d) { due = squash(d[1]); t = squash(t.replace(d[0], ' ')); }
  return { task: t.replace(/^[\s,·-]+|[\s,·-]+$/g, ''), who, due, done };
 }
 function find(ed) {
  const out = [], seen = new Set(), own = li => { const c = li.cloneNode(true); c.querySelectorAll('ul, ol, .ws-del, sup.ws-fn').forEach(x => x.remove()); return squash(c.textContent); };
  const add = (text, done, box) => { const x = read(text, done); if (!x.task || seen.has(x.task)) return; seen.add(x.task); x.box = box; out.push(x); };
  for (const el of ed.ed.querySelectorAll('p, li, h1, h2, h3, h4')) {
   if (el.closest('nav, pre') || el.tagName !== 'LI' && el.closest('li')) continue; const table = el.closest('table'); if (table && HEAD.every((t, i) => table.rows[0].cells[i] && squash(table.rows[0].cells[i].textContent) === t)) continue;
   const list = el.tagName === 'LI' && el.parentElement; if (list && list.classList.contains('checklist')) { add(own(el), el.dataset.checked === 'true', true); continue; } if (/^H/.test(el.tagName)) continue;
   const text = own(el); if (LABEL.test(text)) { add(text, false, false); continue; } for (const s of text.split(/(?<=[^\d\s][.!?])\s+/)) if (DUE.test(s)) add(s.replace(/[.]$/, ''), false, false);
  }
  return out;
 }
 async function open(ed) {
  const spot = ed.range(), all = find(ed); if (!all.length) { snackbar(WT('할 일을 찾지 못했습니다. 체크리스트나 “6월 3일까지 …”처럼 기한이 있는 문장을 모읍니다.')); return; }
  const rows = all.map(x => { const on = h('input', { type: 'checkbox', 'aria-label': WT('넣기') }), f = (v, l) => h('input', { value: v, 'aria-label': l, placeholder: l, autocomplete: 'off' }), task = f(x.task, WT('할 일')), who = f(x.who, WT('담당')), due = f(x.due, WT('기한')); on.checked = !x.done; return { x, on, task, who, due, el: h('div.td-row' + (x.done ? '.done' : ''), null, on, task, who, due) }; });
  const where = h('select', { 'aria-label': WT('넣을 곳') }, [['cursor', WT('커서 아래')], ['end', WT('문서 맨 끝')], ['sheet', WT('새 스프레드시트')]].map(([v, l]) => h('option', { value: v, text: l }))), done = all.filter(x => x.done).length;
  const ok = await dialog({ title: WT('할 일 모으기'), size: 'wide', body: h('div.stack', null, h('p.t-body-m', { text: WT('체크리스트와 기한이 적힌 문장에서 {0}개를 찾았습니다.{1}', all.length, done ? WT(' 이미 끝낸 {0}개는 빼 두었습니다.', done) : ''), style: { margin: 0 } }), h('div.td-list', null, rows.map(r => r.el)), h('div.field', null, h('label', { text: WT('넣을 곳') }), where)), actions: [{ label: WT('취소'), value: false }, { label: WT('넣기'), value: true, default: true }] });
  if (!ok) return; const got = rows.filter(r => r.on.checked && r.task.value.trim()).map(r => [r.task.value.trim(), r.who.value.trim(), r.due.value.trim(), r.x.done ? WT('완료') : WT('예정')]); if (!got.length) { snackbar(WT('넣을 할 일을 골라 주세요.')); return; }
  if (where.value === 'sheet') { const cells = {}, S = { b: 1, bg: 'E8F0FE' }; [HEAD].concat(got).forEach((r, i) => r.forEach((v, c) => { if (v) cells[root.WFormula.addr(i, c)] = i ? { v: /^[=+\-@]/.test(v) ? "'" + v : v } : { v, s: S }; })); root.WApp.newDocument({ kind: 'sheets', name: WT('할 일'), make: () => ({ kind: 'sheets', active: 0, sheets: [{ name: WT('할 일'), cells, cols: { A: 320, B: 90, C: 130, D: 80 }, rows: {}, merges: [], freeze: { r: 1, c: 0 } }] }) }); return; }
  const td = (v, s) => '<td' + (s ? ' style="' + s + '"' : '') + '>' + (v ? esc(v) : '<br>') + '</td>', html = '<table><tbody><tr>' + HEAD.map(t => '<td style="background-color:' + root.WPaper.INK.head + '"><b>' + t + '</b></td>').join('') + '</tr>' + got.map(r => '<tr>' + r.map(v => td(v)).join('') + '</tr>').join('') + '</tbody></table><p><br></p>';
  let at = where.value === 'cursor' && spot && spot.startContainer; while (at && at !== ed.ed && at.parentNode !== ed.ed) at = at.parentNode; if (!at || at === ed.ed || !ed.ed.contains(at)) at = null; if (at && at.nodeType !== 1) at = null;
  ed.snapshot(); if (at) at.insertAdjacentHTML('afterend', html); else ed.ed.insertAdjacentHTML('beforeend', html); ed.dirty(); ed.snapshot(); snackbar(WT('할 일 {0}개를 표로 넣었습니다.', got.length), { action: WT('실행 취소'), onAction: () => ed.undo() });
 }
 root.WTodos = { open, find, read };
})(window);
