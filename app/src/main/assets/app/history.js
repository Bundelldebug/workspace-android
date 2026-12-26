// Version history: earlier contents of a document, kept on this device, with preview and restore.
(function (root) {
 'use strict';
 const { h, icon, button, dialog, confirm, snackbar } = root.WUI;
 const Store = root.WStore;
 const QUIET_GAP = 5 * 60000; // automatic saves add at most one entry per five minutes
 const lastAuto = new Map();

 const keyOf = doc => doc.path || doc.id;
 async function keep(doc, model, reason) {
  if (!doc || !model || doc.password || Store.settings.history === false || !/^(docs|sheets|slides)$/.test(doc.kind)) return;
  const key = keyOf(doc);
  if (reason === 'auto') { if (Date.now() - (lastAuto.get(key) || 0) < QUIET_GAP) return; lastAuto.set(key, Date.now()); }
  await Store.putVersion({ doc: key, name: doc.name, kind: doc.kind, ext: doc.ext, reason, model });
 }
 const LABEL = { open: '열었을 때', save: '저장', auto: '자동 보관', before: '복원하기 전', now: '기록을 열었을 때' };

 async function open(App) {
  const doc = App.doc;
  if (!doc || !App.editor) return;
  App.editor.commit && App.editor.commit();
  await keep(doc, App.editor.getModel(), 'now');
  const list = await Store.versions(keyOf(doc));
  if (doc.password) { snackbar('암호를 건 문서는 버전 기록을 보관하지 않습니다.'); return; }
  if (!list.length) { snackbar('아직 보관된 버전이 없습니다. 저장하면 이 기기에 쌓입니다.'); return; }
  const rows = h('div.vh-list', { role: 'listbox', 'aria-label': '버전' }), view = h('div.thumb.vh-view'), info = h('p.t-body-s.muted');
  let cur = null, model = null;
  const pick = async (v, row) => {
   cur = v; model = null;
   rows.querySelectorAll('.vh-row').forEach(x => { x.classList.toggle('on', x === row); x.setAttribute('aria-selected', String(x === row)); });
   const m = await Store.versionModel(v.vid);
   if (cur !== v) return;
   model = m; view.innerHTML = '';
   if (m) root.WHome.previewFor(m, view); else view.append(h('div.cmd-empty', { text: '내용을 읽지 못했습니다.' }));
   info.textContent = root.WHome.when(v.time) + ' · ' + App.fmtSize(v.size);
  };
  list.forEach((v, i) => {
   const row = h('button.vh-row.sl', { type: 'button', role: 'option' }, h('span.vh-ic', { html: icon(v.reason === 'save' ? 'save' : v.reason === 'open' ? 'folder_open' : 'history', 20) }), h('span', null, h('b', { text: root.WHome.when(v.time) }), h('span.muted', { text: LABEL[v.reason] || '' })));
   row.addEventListener('click', () => pick(v, row));
   rows.append(row);
   if (i === 0) pick(v, row);
  });
  const act = await dialog({
   title: '버전 기록', size: 'wide', body: h('div.vh', null, rows, h('div.vh-right', null, view, info)),
   actions: [{ label: '기록 모두 삭제', value: 'clear', kind: 'text danger' }, { label: '닫기', value: null }, { label: '새 문서로 열기', value: 'copy', validate: () => !!model }, { label: '이 버전으로 복원', value: 'restore', kind: 'filled', default: true, validate: () => !!model }]
  });
  if (act === 'clear') { if (await confirm('버전 기록 삭제', '‘' + doc.name + '’의 버전 기록을 모두 지웁니다. 되돌릴 수 없습니다. 문서 파일은 그대로 둡니다.', '삭제', { danger: true })) { await Store.dropVersions(keyOf(doc)); snackbar('버전 기록을 지웠습니다.'); } }
  else if (act === 'copy') App.newDocument({ kind: doc.kind, name: doc.name + ' (' + root.WHome.when(cur.time) + ')', make: () => model });
  else if (act === 'restore') {
   await keep(doc, App.editor.getModel(), 'before');
   App.replaceModel(model);
   snackbar(root.WHome.when(cur.time) + ' 버전으로 되돌렸습니다.');
  }
 }
 root.WHistory = { keep, open, keyOf };
})(window);
