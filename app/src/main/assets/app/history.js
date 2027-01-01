// Version history: earlier contents of a document, kept on this device, with preview and restore.
(function (root) {
 'use strict';
 const { h, icon, button, dialog, confirm, snackbar } = root.WUI;
 const Store = root.WStore;
 const QUIET_GAP = 5 * 60000; // automatic saves add at most one entry per five minutes
 const lastAuto = new Map();

 const keyOf = doc => doc.path || doc.id;
 // false when this device could not keep it
 async function keep(doc, model, reason) {
  if (!doc || !model || doc.password || Store.settings.history === false || !root.WFormats.isEditable(doc.kind)) return true;
  const key = keyOf(doc);
  if (reason === 'auto') { if (Date.now() - (lastAuto.get(key) || 0) < QUIET_GAP) return true; lastAuto.set(key, Date.now()); }
  try { await Store.putVersion({ doc: key, name: doc.name, kind: doc.kind, ext: doc.ext, reason, model }); return true; }
  catch (e) { console.warn('version', e); return false; }
 }
 const LABEL = { open: WT('열었을 때'), save: WT('저장'), auto: WT('자동 보관'), before: WT('복원하기 전'), now: WT('기록을 열었을 때') };

 async function open(App) {
  const doc = App.doc;
  if (!doc || !App.editor) return;
  App.editor.commit && App.editor.commit();
  const kept = await keep(doc, App.editor.getModel(), 'now');
  let list; try { list = await Store.versions(keyOf(doc)); } catch (e) { App.errorDialog(WT('버전 기록을 읽지 못했습니다'), e); return; }
  if (doc.password) { snackbar(WT('암호를 건 문서는 버전 기록을 보관하지 않습니다.')); return; }
  if (!kept) snackbar(WT('지금 내용을 버전 기록에 보관하지 못했습니다. 이 기기의 저장 공간을 확인해 주세요.'));
  if (!list.length) { if (kept) snackbar(WT('아직 보관된 버전이 없습니다. 저장하면 이 기기에 쌓입니다.')); return; }
  const rows = h('div.vh-list', { role: 'listbox', 'aria-label': WT('버전') }), view = h('div.thumb.vh-view'), info = h('p.t-body-s.muted');
  let cur = null, model = null;
  const pick = async (v, row) => {
   cur = v; model = null;
   rows.querySelectorAll('.vh-row').forEach(x => { x.classList.toggle('on', x === row); x.setAttribute('aria-selected', String(x === row)); });
   const m = await Store.versionModel(v.vid).catch(e => { console.warn('version', e); return null; });
   if (cur !== v) return;
   model = m; view.innerHTML = '';
   if (m) root.WHome.previewFor(m, view); else view.append(h('div.cmd-empty', { text: WT('내용을 읽지 못했습니다.') }));
   info.textContent = root.WHome.when(v.time) + ' · ' + App.fmtSize(v.size);
  };
  list.forEach((v, i) => {
   const row = h('button.vh-row.sl', { type: 'button', role: 'option' }, h('span.vh-ic', { html: icon(v.reason === 'save' ? 'save' : v.reason === 'open' ? 'folder_open' : 'history', 20) }), h('span', null, h('b', { text: root.WHome.when(v.time) }), h('span.muted', { text: LABEL[v.reason] || '' })));
   row.addEventListener('click', () => pick(v, row));
   rows.append(row);
   if (i === 0) pick(v, row);
  });
  const act = await dialog({
   title: WT('버전 기록'), size: 'wide', body: h('div.vh', null, rows, h('div.vh-right', null, view, info)),
   actions: [{ label: WT('기록 모두 삭제'), value: 'clear', kind: 'text danger' }, { label: WT('닫기'), value: null }, { label: WT('새 문서로 열기'), value: 'copy', validate: () => !!model }, { label: WT('이 버전으로 복원'), value: 'restore', kind: 'filled', default: true, validate: () => !!model }]
  });
  if (act === 'clear') { if (await confirm(WT('버전 기록 삭제'), WT('‘{0}’의 버전 기록을 모두 지웁니다. 되돌릴 수 없습니다. 문서 파일은 그대로 둡니다.', doc.name), WT('삭제'), { danger: true })) { try { await Store.dropVersions(keyOf(doc)); snackbar(WT('버전 기록을 지웠습니다.')); } catch (e) { App.errorDialog(WT('버전 기록을 지우지 못했습니다'), e); } } }
  else if (act === 'copy') App.newDocument({ kind: doc.kind, name: doc.name + ' (' + root.WHome.when(cur.time) + ')', make: () => model });
  else if (act === 'restore') {
   if (!(await keep(doc, App.editor.getModel(), 'before')) && !(await confirm(WT('지금 내용을 보관하지 못했습니다'), WT('복원하면 지금 내용은 되돌릴 수 없습니다. 그래도 복원할까요?'), WT('복원'), { danger: true }))) return;
   App.replaceModel(model);
   snackbar(WT('{0} 버전으로 되돌렸습니다.', root.WHome.when(cur.time)));
  }
 }
 root.WHistory = { keep, open, keyOf };
})(window);
