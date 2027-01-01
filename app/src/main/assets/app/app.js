// Workspace app controller: screens, open/save lifecycle, drafts, menus, shortcuts.
(function (root) {
 'use strict';
 const { h, icon, iconButton, button, menu, dialog, confirm, snackbar, loadingIndicator } = root.WUI;
 const Host = root.WHost, Store = root.WStore, F = root.WFormats;
 const NAMES = f => Object.assign(Object.fromEntries(root.WSpec.apps.filter(a => a.about).map(a => [a.kind, a[f]])), root.WSpec.views);
 const KIND_NAME = NAMES('name'), KIND_DESC = NAMES('about');
 const KIND_ICON = { docs: 'doc', sheets: 'sheet', slides: 'slides', pdf: 'pdf', image: 'image', media: 'video' };
 const KIND_ASSET = Object.fromEntries(root.WSpec.apps.map(a => [a.kind, 'assets/' + a.id + '.png']));
 const SUITE = root.WSpec.apps[0]; // the app that holds the others
 // audio files are 'media' too, but should not show a camera
 const iconFor = r => r && r.kind === 'media' && F.isAudio(r.ext) ? 'audio' : (r && KIND_ICON[r.kind]) || 'file';
 const UNTITLED = Object.fromEntries(Object.keys(F.WRITABLE).map(k => [k, WT('제목 없는 {0}', KIND_DESC[k])]));
 const DEFAULT_EXT = Object.fromEntries(Object.entries(F.WRITABLE).map(([k, l]) => [k, l[0]]));
 const DRAFT_MS = 1500, UPDATE_AFTER_MS = 6000, PRUNE_AFTER_MS = 8000; // quiet work waits until typing stops, or until the window is up
 const EDITORS = { docs: () => root.WDocsEditor, sheets: () => root.WSheetsEditor, slides: () => root.WSlidesEditor, pdf: () => root.WViewer, image: () => root.WViewer, media: () => root.WViewer };

 const App = {
  info: null, platform: Host.platform, doc: null, editor: null, screen: null, home: null,
  KIND_NAME, KIND_DESC, KIND_ICON, iconFor, DEFAULT_EXT,
  compact: () => innerWidth < 720
 };

 // ---------- theme ----------
 function applyTheme() {
  const pref = Store.settings.theme;
  const dark = pref === 'dark' || (pref === 'system' && (App.hostTheme ? App.hostTheme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches));
  document.documentElement.classList.toggle('dark', dark);
  Host.call('setTheme', { dark }).catch(() => {});
 }
 matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

 // ---------- window chrome ----------
 function windowControls() {
  if (App.platform !== 'windows') return null;
  const max = iconButton('maximize', WT('최대화'), () => Host.call('maximize'));
  App.onMaximize = on => { max.innerHTML = icon(on ? 'restore' : 'maximize'); max.setAttribute('aria-label', on ? WT('이전 크기로') : WT('최대화')); max.dataset.tip = on ? WT('이전 크기로') : WT('최대화'); };
  return h('div.winctl', null, iconButton('minimize', WT('최소화'), () => Host.call('minimize')), max, iconButton('close', WT('닫기'), () => requestClose(), 'close'));
 }
 // empty parts of bars move the window (Windows) — buttons and inputs keep their own clicks
 document.addEventListener('pointerdown', e => {
  if (App.platform !== 'windows' || e.button !== 0) return;
  const bar = e.target.closest('[data-drag]');
  if (!bar || e.target.closest('button, input, select, textarea, a, [contenteditable], .search, .menubar, .nodrag')) return;
  if (e.detail === 2) { Host.call('maximize'); return; }
  Host.call('drag');
 });
 App.windowControls = windowControls;
 App.appMark = kind => {
  const key = kind || (App.info && App.info.app && App.info.app.kind) || 'workspace';
  if (KIND_ASSET[key]) return h('img.appmark', { src: KIND_ASSET[key], alt: KIND_NAME[key] || SUITE.name });
  if (App.info && App.info.app && App.info.app.icon && (!kind || kind === App.info.app.kind)) return h('img.appmark', { src: App.info.app.icon, alt: '' });
  const k = kind && KIND_ICON[kind] ? kind : 'docs';
  return h('span.ficon.appmark.' + k, { html: icon(KIND_ICON[k]), style: { width: '32px', height: '32px', borderRadius: '10px' } });
 };

 // ---------- screens ----------
 function show(screen, from) {
  const host = document.getElementById('app');
  const old = App.screen;
  host.append(screen);
  App.screen = screen;
  if (old) {
   if (from) root.WMotion.containerTransform(screen, from, { radius: 16 }).finished.then(() => old.remove());
   else root.WMotion.animate(screen, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], 'default-spatial').finished.then(() => old.remove(), () => old.remove());
  }
 }
 function goHome() {
  root.WUI.clearSnackbars();
  if (App.editor && App.editor.destroy) App.editor.destroy();
  App.editor = null; App.doc = null;
  Host.call('setTitle', { title: '' }).catch(() => {});
  App.home = root.WHome.create(App);
  show(App.home.el);
 }
 App.goHome = goHome;

 // ---------- opening ----------
 function newId() { return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
 App.newDocument = async (tpl, fromEl) => {
  if (!(await leaveCurrent())) return;
  const model = tpl.make();
  const doc = { id: newId(), name: tpl.blank ? UNTITLED[tpl.kind] : tpl.name, path: '', ext: DEFAULT_EXT[tpl.kind], kind: tpl.kind, model, isNew: true };
  openEditor(doc, fromEl && fromEl.getBoundingClientRect());
  if (tpl.blank) setTimeout(() => App.editor && App.editor.focus && App.editor.focus(), 450);
 };
 App.openDialog = async kindHint => {
  let files;
  try { files = await Host.call('openDialog', { kind: kindHint || '' }); } catch (e) { return errorDialog(WT('파일을 열 수 없습니다'), e); }
  const selected = Array.isArray(files) ? files[0] : files;
  if (selected) await App.openFile(selected);
 };
 App.openFile = async (file, fromEl) => {
  if (!(await leaveCurrent())) return;
  const name = file.name || (file.path || '').replace(/^.*[\\/]/, '') || WT('파일');
  const kind = F.kindOf(name);
  const veil = loadingVeil(WT('여는 중…'));
  try {
   // audio/video can be large: the host streams them from a URL instead of handing over the bytes
   const streamed = kind === 'media' && file.url && !file.data;
   const bytes = streamed ? new Uint8Array(0) : await Host.bytesOf(file);
   if (!bytes) throw new Error(WT('파일 내용을 받지 못했습니다.'));
   let model;
   if (kind === 'pdf' || kind === 'image' || kind === 'media') model = { kind, bytes, url: file.url || '' };
   else {
    let pw = file.password || '';
    for (let tries = 0; tries < 5; tries++) {
     try { model = await F.open(name, bytes, pw ? { password: pw } : undefined); break; }
     catch (oe) {
      if (oe && (oe.code === 'PASSWORD_REQUIRED' || oe.code === 'WRONG_PASSWORD')) {
       veil.remove();
       const entered = await askPassword(name, oe.code === 'WRONG_PASSWORD');
       if (entered == null) return;
       pw = entered;
       continue;
      }
      throw oe;
     }
    }
    if (!model) throw new Error(WT('암호를 확인하지 못했습니다.'));
   }
   const doc = { id: file.path || newId(), name: name.replace(/\.[^.]+$/, ''), fileName: name, path: file.path || '', ext: F.extOf(name), kind: model.kind, model, size: streamed ? (file.size || 0) : bytes.length, notice: model.notice, password: model.password || '' };
   if (model.source && model.source.lossy && model.source.lossy.length) doc.noAutosave = true;
   const draft = file.path ? await Store.getDraft(file.path).catch(e => { console.warn('draft', e); return null; }) : null;
   veil.remove();
   openEditor(doc, fromEl && fromEl.getBoundingClientRect());
   root.WHistory.keep(doc, model, 'open');
   if (doc.notice) snackbar(doc.notice, { closable: true, duration: 7000 });
   if (draft && draft.model && draft.time > (file.mtime || 0)) offerDraft(doc, draft);
   Store.touch(recentEntry(doc));
  } catch (e) {
   veil.remove();
   if (file.path) {
    const gone = e && e.code === 'NOT_FOUND';
    if (gone && (await confirm(WT('파일을 열 수 없습니다'), WT('파일이 옮겨졌거나 삭제된 것 같습니다. 최근 문서 목록에서 뺄까요?'), WT('목록에서 빼기')))) { Store.forget({ path: file.path }); if (App.home) App.home.refresh(); }
    else if (!gone) errorDialog(WT('파일을 열 수 없습니다'), e);
   } else errorDialog(WT('파일을 열 수 없습니다'), e);
  }
 };
 App.openRecent = async (entry, fromEl) => {
  if (entry.draftOnly) { let d; try { d = await Store.getDraft(entry.id); } catch (e) { return errorDialog(WT('임시 보관한 문서를 읽지 못했습니다'), e); } if (d) return openDraft(d, fromEl); Store.forget(entry); App.home && App.home.refresh(); return; }
  try { const f = await Host.call('readFile', { path: entry.path }); await App.openFile(f, fromEl); }
  catch (e) {
   const d = await Store.getDraft(entry.path || entry.id).catch(x => { console.warn('draft', x); return null; });
   if (d) return openDraft(d, fromEl);
   if (await confirm(WT('파일을 열 수 없습니다'), WT('{0}최근 문서 목록에서 뺄까요?', e && e.message ? e.message + ' ' : ''), WT('목록에서 빼기'))) { Store.forget(entry); App.home && App.home.refresh(); }
  }
 };
 function openDraft(d, fromEl) {
  const doc = { id: d.id, name: d.name, path: d.path || '', ext: d.ext, kind: d.kind, model: d.model, isNew: !d.path, dirty: true, relock: !!d.locked, noAutosave: !!d.locked };
  openEditor(doc, fromEl && fromEl.getBoundingClientRect());
  setStatus('unsaved');
  if (doc.relock) snackbar(WT('암호를 걸었던 문서입니다. 암호는 보관하지 않으므로 저장할 때 다시 정해 주세요.'), { closable: true, duration: 7000 });
 }
 App.openDraft = openDraft;
 App.replaceModel = model => { App.doc.model = model; openEditor(App.doc); changed(); };
 function offerDraft(doc, draft) {
  snackbar(WT('저장하지 않은 변경 사항이 남아 있습니다.'), { action: WT('복원'), duration: 10000, onAction: () => { doc.model = draft.model; doc.dirty = true; openEditor(doc); setStatus('unsaved'); } });
 }
 function loadingVeil(text) {
  const v = h('div.ed-loading', { style: { position: 'fixed', zIndex: 800, background: 'color-mix(in srgb, var(--surface) 70%, transparent)' } }, h('div', null, loadingIndicator({ contained: true }), h('span.t-body-m', { text })));
  setTimeout(() => { if (v.isConnected === false && !v._gone) document.body.append(v); }, 120);
  return { remove() { v._gone = true; v.remove(); } };
 }
 async function askPassword(fileName, wrong) {
  const inp = h('input', { type: 'password', placeholder: WT('비밀번호 입력'), 'aria-label': WT('비밀번호') });
  const body = h('div.stack', null, h('p.t-body-m', { text: wrong ? WT('비밀번호가 올바르지 않습니다. 다시 입력해 주세요.') : WT('‘{0}’ 문서는 암호로 보호되어 있습니다.', fileName) }), h('div.field', null, h('label', { text: WT('비밀번호') }), inp));
  setTimeout(() => inp.focus(), 60);
  const v = await dialog({ title: WT('암호 입력'), size: 'narrow', body, actions: [{ label: WT('취소'), value: null }, { label: WT('열기'), default: true, value: () => inp.value }] });
  return v == null ? null : v;
 }
 App.askPassword = askPassword;
 async function setDocPassword() {
  const doc = App.doc;
  if (!doc || !F.isEditable(doc.kind)) return;
  const p1 = h('input', { type: 'password', value: doc.password || '', placeholder: WT('비워 두면 암호 해제') });
  const p2 = h('input', { type: 'password', value: doc.password || '', placeholder: WT('비밀번호 확인') });
  const body = h('div.stack', null,
   h('p.t-body-s.muted', { text: WT('{0} 형식으로 저장할 때만 암호화(AES-256)됩니다.{1}', F.WRITABLE[doc.kind].filter(F.canLock).map(x => '.' + x).join(', '), F.canLock(doc.ext) ? '' : WT(' 지금 형식(.{0})에는 암호를 걸 수 없습니다.', doc.ext)) }),
   h('div.field', null, h('label', { text: WT('새 비밀번호') }), p1),
   h('div.field', null, h('label', { text: WT('비밀번호 확인') }), p2));
  const ok = await dialog({ title: WT('문서 암호 설정'), size: 'narrow', body, actions: doc.password ? [{ label: WT('암호 해제'), value: 'clear', kind: 'text danger' }, { label: WT('취소'), value: null }, { label: WT('적용'), value: 'ok', default: true }] : [{ label: WT('취소'), value: null }, { label: WT('적용'), value: 'ok', default: true }] });
  if (!ok) return;
  if (ok === 'clear') { doc.password = ''; doc.relock = false; if (doc.model) delete doc.model.password; changed(); snackbar(WT('문서 암호를 해제했습니다. 저장하면 반영됩니다.')); return; }
  if (p1.value !== p2.value) { snackbar(WT('비밀번호가 서로 다릅니다.')); return; }
  doc.password = p1.value; doc.relock = false; doc.plainFor = '';
  if (doc.model) { if (doc.password) doc.model.password = doc.password; else delete doc.model.password; }
  changed();
  snackbar(!doc.password ? WT('문서 암호를 해제했습니다. 저장하면 반영됩니다.') : F.canLock(doc.ext) ? WT('문서 암호를 설정했습니다. 저장하면 암호화되어 기록됩니다.') : WT('문서 암호를 정했습니다. ‘다른 이름으로 저장’에서 .{0} 형식을 골라야 적용됩니다.', DEFAULT_EXT[doc.kind]));
 }
 async function errorDialog(title, e) {
  console.error(e);
  await dialog({ icon: 'warning', title, body: String(e && e.message || e || WT('알 수 없는 오류')), size: 'narrow' });
 }
 App.errorDialog = errorDialog;

 // ---------- editor shell ----------
 function openEditor(doc, fromRect) {
  root.WUI.clearSnackbars();
  if (App.editor && App.editor.destroy) App.editor.destroy();
  App.doc = doc;
  const Ed = EDITORS[doc.kind]();
  const shell = h('section.screen.editor-shell.kind-' + doc.kind);
  const title = h('input.doc-title', { value: doc.name, 'aria-label': WT('파일 이름'), spellcheck: 'false' });
  title.addEventListener('change', () => { const v = title.value.trim(); if (v && v !== doc.name) { doc.name = v; doc.renamed = true; changed(); Host.call('setTitle', { title: v }).catch(() => {}); } else title.value = doc.name; });
  title.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') title.value = doc.name; title.blur(); App.editor && App.editor.focus && App.editor.focus(); } });
  const state = h('span.save-state', { 'aria-live': 'polite' });
  const badge = doc.ext && !F.canSaveInPlace(doc.model || {}) && doc.path && F.isEditable(doc.kind) ? h('span.badge', { text: '.' + doc.ext.toUpperCase(), 'data-tip': WT('이 형식으로는 저장할 수 없어 저장할 때 다른 형식을 고릅니다') }) : doc.ext && doc.path ? h('span.badge', { text: '.' + doc.ext.toUpperCase() }) : null;
  const menubar = h('nav.menubar', { role: 'menubar' });
  const actions = h('div.ed-actions');
  const mobile = h('div.ed-mobile');
  const editable = F.isEditable(doc.kind);
  const cmdBtn = iconButton('search', WT('빠른 명령 검색 (Ctrl+K)'), () => openCommandPalette(), 'sm');
  cmdBtn.classList.add('ed-cmd-btn');
  actions.append(cmdBtn);
  const saveBtn = editable ? button(WT('저장'), { kind: 'tonal xs ed-save-btn', icon: 'save', tip: WT('저장 (Ctrl+S)'), onclick: () => save() }) : null;
  if (saveBtn) actions.append(saveBtn);
  const kindPill = KIND_NAME[doc.kind] ? h('span.kind-pill.' + doc.kind, { text: KIND_NAME[doc.kind] }) : null;
  const top = h('header.ed-top', { 'data-drag': '' },
   h('button.ib.sl.ed-home', { 'aria-label': WT('홈으로'), 'data-tip': WT('{0}홈으로', KIND_NAME[doc.kind] ? KIND_NAME[doc.kind] + ' · ' : ''), onclick: () => closeDocument() }, App.appMark(doc.kind)),
   h('div.ed-titles', null, h('div.ed-title-row', null, h('button.ib.sm.sl.ed-back-m', { style: { display: 'none' }, html: icon('back'), 'aria-label': WT('뒤로'), onclick: () => closeDocument() }), kindPill, title, badge, state), menubar),
   mobile, actions, windowControls());
  const toolbar = h('div.ed-toolbar', { role: 'toolbar' });
  const body = h('div.ed-body');
  const lossyList = doc.model && doc.model.source && doc.model.source.lossy;
  let banner = null;
  if (lossyList && lossyList.length) {
   banner = h('div.ed-lossy-banner', { role: 'status' },
    h('span.ic-w', { html: icon('warning', 18) }),
    h('span.msg', { text: WT('이 파일에는 완전 호환되지 않는 요소({0})가 포함되어 있습니다. 원본 손실을 막으려면 사본으로 저장하세요.', lossyList.join(', ')) }),
    button(WT('사본으로 저장'), { kind: 'tonal xs', onclick: () => saveAs() }),
    iconButton('close', WT('닫기'), () => banner.remove(), 'sm'));
  }
  shell.append(top, toolbar);
  if (banner) shell.append(banner);
  shell.append(body);
  App.ui = { shell, title, state, saveBtn, menubar, toolbar, body, actions, mobile };
  let editor;
  try { editor = new Ed(ctx(), doc.model); }
  catch (e) { errorDialog(WT('문서를 표시하지 못했습니다'), e); return; }
  App.editor = editor;
  editor.mount({ toolbar, body, actions });
  buildMenubar();
  buildMobileBar();
  show(shell, fromRect);
  setStatus(!F.isEditable(doc.kind) ? 'readonly' : doc.dirty ? 'unsaved' : doc.isNew ? 'new' : 'saved');
  Host.call('setTitle', { title: doc.name }).catch(() => {});
  if (!toolbar.childElementCount) toolbar.hidden = true;
 }
 function ctx() {
  return {
   app: App, host: Host, store: Store, ui: root.WUI,
   changed, setStatus, snackbar,
   get doc() { return App.doc; },
   compact: App.compact
  };
 }

 // ---------- menus ----------
 function fileMenu() {
  const doc = App.doc, editable = F.isEditable(doc.kind);
  const recents = Store.recent().filter(r => r.path && r.path !== doc.path).slice(0, 8);
  const formats = editable ? (F.WRITABLE[doc.kind] || []) : [];
  return [
   { label: WT('새로 만들기'), icon: 'add', sub: () => [
    { label: WT('{0} · 빈 {1}', KIND_NAME.docs, KIND_DESC.docs), icon: 'doc', run: () => App.newDocument(root.WTemplates.byId('blank-doc')) },
    { label: WT('{0} · 빈 {1}', KIND_NAME.sheets, KIND_DESC.sheets), icon: 'sheet', run: () => App.newDocument(root.WTemplates.byId('blank-sheet')) },
    { label: WT('{0} · 빈 {1}', KIND_NAME.slides, KIND_DESC.slides), icon: 'slides', run: () => App.newDocument(root.WTemplates.byId('blank-slides')) },
    '-', { label: WT('템플릿에서…'), icon: 'grid_view', run: () => closeDocument().then(ok => ok && App.home && App.home.focusTemplates()) }] },
   { label: WT('열기…'), icon: 'folder_open', key: 'Ctrl+O', run: () => App.openDialog() },
   recents.length ? { label: WT('최근 문서'), icon: 'recent', sub: () => recents.map(r => ({ label: r.name + (r.ext ? '.' + r.ext : ''), icon: iconFor(r), run: () => App.openRecent(r) })) } : null,
   '-',
   editable ? { label: WT('저장'), icon: 'save', key: 'Ctrl+S', run: () => save() } : null,
   editable ? { label: WT('다른 이름으로 저장…'), icon: 'save', key: 'Ctrl+Shift+S', run: () => saveAs() } : null,
   editable ? { label: WT('사본으로 내려받기'), icon: 'download', sub: () => formats.map(x => ({ label: F.labelOf(x) + ' (.' + x + ')', run: () => saveCopy(x) })) } : null,
   editable ? { label: WT('PDF로 내보내기…'), icon: 'pdf', run: () => exportPdf() } : null,
   editable ? { label: doc.password ? WT('문서 암호 변경…') : WT('문서 암호 설정…'), icon: doc.password ? 'lock' : 'lock_open', run: () => setDocPassword() } : null,
   '-',
   editable ? { label: WT('이름 바꾸기'), icon: 'edit', run: () => { App.ui.title.focus(); App.ui.title.select(); } } : null,
   editable ? { label: WT('버전 기록…'), icon: 'history', run: () => root.WHistory.open(App) } : null,
   { label: WT('파일 정보'), icon: 'info', run: () => docInfo() },
   App.platform === 'android' && doc.path ? { label: WT('공유'), icon: 'share', run: () => share() } : null,
   '-',
   { label: WT('인쇄'), icon: 'print', key: 'Ctrl+P', run: () => print() },
   '-',
   { label: WT('닫기'), icon: 'close', key: App.platform === 'windows' ? 'Ctrl+W' : '', run: () => closeDocument() }
  ].filter(Boolean);
 }
 function allMenus() {
  const ed = App.editor && App.editor.menus ? App.editor.menus() : [];
  return [{ label: WT('파일'), items: fileMenu }].concat(ed);
 }
 function buildMenubar() {
  const bar = App.ui.menubar;
  bar.innerHTML = '';
  for (const m of allMenus()) {
   const b = h('button', { type: 'button', role: 'menuitem', text: m.label, 'aria-haspopup': 'true', 'aria-expanded': 'false' });
   const open = () => menu(b, typeof m.items === 'function' ? m.items() : m.items, { gap: 2 });
   b.addEventListener('click', open);
   b.addEventListener('pointerenter', () => { if (bar.querySelector('[aria-expanded="true"]') && b.getAttribute('aria-expanded') !== 'true') open(); });
   bar.append(b);
  }
 }
 App.refreshMenus = buildMenubar;
 function buildMobileBar() {
  const m = App.ui.mobile;
  m.innerHTML = '';
  const back = App.ui.shell.querySelector('.ed-back-m');
  const narrow = matchMedia('(max-width: 719px)');
  const sync = () => { back.style.display = narrow.matches ? '' : 'none'; };
  narrow.addEventListener('change', sync); sync();
  if (App.editor && App.editor.undo) m.append(iconButton('undo', WT('실행 취소'), () => App.editor.undo()), iconButton('redo', WT('다시 실행'), () => App.editor.redo()));
  const more = iconButton('more_vert', WT('메뉴'), () => menu(more, allMenus().map(x => ({ label: x.label, sub: typeof x.items === 'function' ? x.items : () => x.items }))));
  m.append(more);
 }

 // ---------- status / dirty ----------
 let draftTimer = 0;
 function setStatus(s) {
  const el = App.ui && App.ui.state;
  if (!el) return;
  const map = { saved: ['check', WT('저장됨')], unsaved: ['history', WT('저장 안 됨')], drafted: ['history', WT('변경 사항 임시 보관됨')], undrafted: ['warning', WT('임시 보관 실패')], saving: ['upload', WT('저장 중…')], new: [null, ''], readonly: ['eye', WT('보기 전용')], error: ['warning', WT('저장하지 못함')] };
  const [ic, txt] = map[s] || map.new;
  el.innerHTML = (ic ? icon(ic, 18) : '') + '<span class="txt"></span>';
  el.querySelector('.txt').textContent = txt;
  el.dataset.state = s;
  el.dataset.tip = s === 'drafted' ? WT('이 기기에만 임시로 보관했습니다. 파일에 쓰려면 저장하세요.') : s === 'undrafted' ? WT('이 기기에 임시로 보관하지 못했습니다. 지금 저장하지 않고 닫으면 변경 사항이 사라집니다.') : '';
  const sb = App.ui && App.ui.saveBtn;
  if (sb && App.doc && App.doc.kind !== 'slides') {
   const hot = s === 'unsaved' || s === 'drafted' || s === 'undrafted' || s === 'error';
   sb.classList.toggle('filled', hot);
   sb.classList.toggle('tonal', !hot);
  }
 }
 function changed() {
  if (!App.doc) return;
  App.doc.dirty = true;
  setStatus('unsaved');
  Host.call('setDirty', { dirty: true }).catch(() => {});
  clearTimeout(draftTimer);
  draftTimer = setTimeout(async () => {
   if (!App.doc || !App.editor || !App.doc.dirty) return;
   const d = App.doc;
   try {
    const model = App.editor.getModel();
    d.kept = await Store.putDraft({ id: d.path || d.id, name: d.name, path: d.path, ext: d.ext, kind: d.kind, locked: !!(d.password || d.relock), model }).then(() => true, e => { console.warn('draft', e); return false; });
    root.WHistory.keep(d, model, 'auto');
    if (!d.path && d.kept) Store.touch(Object.assign(recentEntry(d, model), { draftOnly: true }));
    if (App.doc === d && d.dirty) {
     if (Store.settings.autosave && d.path && !d.noAutosave && F.canSaveInPlace(model) && App.platform !== 'web') save({ quiet: true });
     else setStatus(d.kept ? 'drafted' : 'undrafted');
    }
   } catch (e) { console.warn('draft', e); d.kept = false; if (App.doc === d) setStatus('undrafted'); }
  }, DRAFT_MS);
 }
 App.changed = changed;

 // ---------- saving ----------
 // a document with a password is never written without it unless the user says so
 async function mayWrite(ext, quiet) {
  const doc = App.doc;
  if (doc.relock) {
   if (quiet) return false;
   const v = await dialog({ icon: 'lock', title: WT('암호를 다시 정해 주세요'), body: WT('이 문서에는 암호가 걸려 있었습니다. 암호는 임시 보관하지 않습니다.'), size: 'narrow', actions: [{ label: WT('취소'), value: null }, { label: WT('암호 없이 저장'), value: 'plain', kind: 'text danger' }, { label: WT('암호 정하기'), value: 'set', default: true }] });
   if (v === 'set') { await setDocPassword(); if (doc.relock) return false; } else if (v === 'plain') doc.relock = false; else return false;
  }
  if (!doc.password || F.canLock(ext) || doc.plainFor === ext) return true;
  if (quiet || !(await confirm(WT('암호 없이 저장할까요?'), WT('.{0} 형식에는 암호를 걸 수 없어 누구나 열 수 있는 파일로 저장됩니다.', ext), WT('암호 없이 저장'), { danger: true }))) return false;
  doc.plainFor = ext;
  return true;
 }
 async function bytesFor(ext) {
  App.editor.commit && App.editor.commit();
  const model = App.editor.getModel();
  model.source = Object.assign({}, model.source || {}, { name: App.doc.name + '.' + ext });
  const password = F.canLock(ext) ? App.doc.password : ''; // mayWrite has asked about the other formats
  if (password) model.password = password; else delete model.password;
  return F.save(model, ext, password ? { password } : undefined);
 }
 async function writeFile(opts) {
  const doc = App.doc;
  setStatus('saving');
  const data = await bytesFor(opts.ext);
  let res = await Host.call('saveFile', { path: opts.path || '', name: doc.name + '.' + opts.ext, ext: opts.ext, kind: doc.kind, saveAs: !!opts.saveAs, data: root.WZip.b64encode(data), formats: F.WRITABLE[doc.kind] });
  // the user picked another format in the system save dialog: encode again for that format
  if (res && res.needsData && res.ext && res.ext !== opts.ext) {
   if (!(await mayWrite(res.ext))) return { res: null, size: 0 };
   const again = await bytesFor(res.ext);
   res = await Host.call('saveFile', { path: res.path, name: res.name, ext: res.ext, kind: doc.kind, saveAs: false, data: root.WZip.b64encode(again), formats: F.WRITABLE[doc.kind] });
   return { res, size: again.length };
  }
  return { res, size: data.length };
 }
 async function save(opts) {
  opts = opts || {};
  const doc = App.doc;
  if (!doc || !App.editor || !F.isEditable(doc.kind)) return false;
  const inPlace = doc.path && F.canSaveInPlace(Object.assign({}, App.editor.getModel(), { source: { ext: doc.ext } })) && !doc.renamed;
  if (!inPlace) { if (opts.quiet) return false; return saveAs(); }
  if (!(await mayWrite(doc.ext, opts.quiet))) { if (opts.quiet) setStatus(doc.kept ? 'drafted' : 'undrafted'); return false; }
  try {
   const { size } = await writeFile({ path: doc.path, ext: doc.ext });
   if (App.doc !== doc) return true;
   doc.dirty = false; doc.size = size; doc.isNew = false;
   setStatus('saved');
   Host.call('setDirty', { dirty: false }).catch(() => {});
   Store.dropDraft(doc.path); Store.dropDraft(doc.id);
   if (!opts.quiet) root.WHistory.keep(doc, App.editor.getModel(), 'save');
   Store.touch(recentEntry(doc));
   return true;
  } catch (e) {
   // a background save that the file refuses (read-only share, moved file) keeps the local draft and says so quietly
   if (opts.quiet) { doc.noAutosave = true; setStatus(doc.kept ? 'drafted' : 'undrafted'); return false; }
   // the original can only be read (opened from another app): go straight to choosing a new place
   if (e && e.code === 'READ_ONLY') { snackbar(WT('원본은 읽기만 할 수 있어 새 위치에 저장합니다.')); return saveAs(); }
   setStatus('error'); errorDialog(WT('저장하지 못했습니다'), e); return false;
  }
 }
 const written = res => !!res && (!!res.path || App.platform === 'web'); // a browser download has no path; null means cancelled
 async function saveAs(ext) {
  const doc = App.doc;
  if (!doc || !App.editor) return false;
  const writable = F.WRITABLE[doc.kind] || [];
  ext = ext || (writable.includes(doc.ext) ? doc.ext : doc.ext === 'hwp' ? 'hwpx' : DEFAULT_EXT[doc.kind]);
  if (App.platform !== 'windows') ext = await pickFormat(ext) || null; // Windows picks the format in its own save dialog
  if (!ext || !(await mayWrite(ext))) return false;
  try {
   const { res, size } = await writeFile({ ext, saveAs: true, path: doc.path });
   if (!written(res)) { setStatus(doc.dirty ? 'unsaved' : 'saved'); return false; }
   const oldId = doc.path || doc.id;
   const name = (res.name || doc.name + '.' + ext);
   doc.path = res.path || ''; doc.noAutosave = false; doc.ext = F.extOf(name) || ext; doc.name = name.replace(/\.[^.]+$/, ''); doc.fileName = name;
   doc.dirty = false; doc.size = size; doc.isNew = false; doc.renamed = false;
   App.ui.title.value = doc.name;
   Host.call('setTitle', { title: doc.name }).catch(() => {});
   Host.call('setDirty', { dirty: false }).catch(() => {});
   setStatus('saved');
   Store.dropDraft(oldId); Store.forget({ id: oldId });
   if (doc.path && oldId === doc.id) await Store.moveVersions(oldId, doc.path);
   root.WHistory.keep(doc, App.editor.getModel(), 'save');
   if (doc.path) Store.touch(recentEntry(doc));
   const b = App.ui.shell.querySelector('.ed-title-row .badge'); if (b) b.textContent = '.' + doc.ext.toUpperCase(); else App.ui.title.after(h('span.badge', { text: '.' + doc.ext.toUpperCase() }));
   return true;
  } catch (e) { setStatus('error'); errorDialog(WT('저장하지 못했습니다'), e); return false; }
 }
 async function pickFormat(cur) {
  const list = F.WRITABLE[App.doc.kind] || [];
  const sel = h('select', null, list.map(x => h('option', { value: x, text: F.labelOf(x) + ' (.' + x + ')', selected: x === cur || null })));
  return dialog({ title: WT('형식 선택'), size: 'narrow', body: h('div.field', null, h('label', { text: WT('파일 형식') }), sel), actions: [{ label: WT('취소'), value: null }, { label: WT('저장'), default: true, value: () => sel.value }] });
 }
 async function saveCopy(ext) {
  if (!(await mayWrite(ext))) return;
  try { const { res } = await writeFile({ ext, saveAs: true }); if (written(res)) snackbar(WT('.{0} 사본을 저장했습니다.', res.ext || F.extOf(res.name) || ext)); setStatus(App.doc.dirty ? 'unsaved' : 'saved'); }
  catch (e) { setStatus('error'); errorDialog(WT('저장하지 못했습니다'), e); }
 }
 App.save = save; App.saveAs = saveAs;

 // ---------- print / pdf ----------
 function printable() {
  const html = App.editor && App.editor.printHtml ? App.editor.printHtml() : null;
  let pr = document.getElementById('print-root');
  if (!pr) { pr = h('div#print-root'); document.body.append(pr); }
  pr.innerHTML = '';
  if (html) pr.append(html.nodeType ? html : h('div', { html }));
  document.body.classList.add('printing');
  const page = App.editor && App.editor.pageSize ? App.editor.pageSize() : null;
  let st = document.getElementById('print-page');
  if (!st) { st = h('style#print-page'); document.head.append(st); }
  st.textContent = page ? '@page { size: ' + page.w + 'px ' + page.h + 'px; margin: 0; }' : '@page { margin: 12mm; }';
  const done = () => { document.body.classList.remove('printing'); pr.innerHTML = ''; };
  done.page = page;
  return done;
 }
 async function print() {
  const ed = App.editor;
  if (ed && ed.printSetup && !(await ed.printSetup())) return;
  const done = printable();
  try { await Host.call('print', { name: App.doc.name }); } catch (e) { errorDialog(WT('인쇄하지 못했습니다'), e); }
  finally { setTimeout(done, 300); if (ed) ed.handout = null; }
 }
 async function exportPdf() {
  const done = printable();
  try { const r = await Host.call('exportPdf', { name: App.doc.name + '.pdf', w: done.page ? done.page.w : 0, h: done.page ? done.page.h : 0 }); if (r && r.path) snackbar(WT('PDF로 저장했습니다.')); }
  catch (e) { errorDialog(WT('PDF로 내보내지 못했습니다'), e); }
  finally { setTimeout(done, 300); }
 }
 async function share() { try { await Host.call('share', { path: App.doc.path, name: App.doc.fileName || App.doc.name }); } catch (e) { errorDialog(WT('공유하지 못했습니다'), e); } }

 function docInfo() {
  const d = App.doc;
  const st = App.editor && App.editor.stats ? App.editor.stats() : [];
  const kindDesc = KIND_DESC[d.kind] && KIND_DESC[d.kind] !== KIND_NAME[d.kind] ? ' (' + KIND_DESC[d.kind] + ')' : '';
  const rows = [[WT('이름'), d.fileName || (d.name + (d.ext ? '.' + d.ext : ''))], [WT('종류'), KIND_NAME[d.kind] + kindDesc + (d.ext ? ' · ' + F.labelOf(d.ext) : '')], [WT('위치'), d.path || WT('아직 저장하지 않음')], d.size ? [WT('크기'), fmtSize(d.size)] : null].concat(st).filter(Boolean);
  const body = h('div', { style: { display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '10px 20px', fontSize: '14px' } }, rows.map(([k, v]) => [h('span.muted', { text: k }), h('span', { text: v, style: { color: 'var(--on-surface)', wordBreak: 'break-all' } })]));
  dialog({ title: WT('파일 정보'), body, size: 'narrow', actions: [{ label: WT('닫기'), value: true, default: true }] });
 }
 const fmtSize = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
 App.fmtSize = fmtSize;

 // ---------- recents ----------
 function recentEntry(doc, model) {
  const e = { id: doc.path || doc.id, path: doc.path, name: doc.name, ext: doc.ext, kind: doc.kind, size: doc.size || 0 };
  try { e.thumb = thumbOf(model || (App.editor && App.doc === doc ? App.editor.getModel() : doc.model)); } catch (_) { /* thumbnail is optional */ }
  return e;
 }
 function thumbOf(m) {
  if (!m) return null;
  if (m.kind === 'docs') return { html: String(m.html || '').replace(/<img[^>]*>/gi, '').slice(0, 2400), w: m.page && m.page.w ? root.WPaper.px(m.page.w) : root.WPaper.PX.A4.w };
  if (m.kind === 'sheets') {
   const sh = m.sheets[m.active || 0] || m.sheets[0];
   const book = new root.WFormula.Book(m.sheets);
   const out = [];
   for (let r = 1; r <= 14; r++) { const row = []; for (let c = 0; c < 7; c++) { const a = root.WFormula.colName(c) + r; const cell = sh.cells[a]; let v = ''; try { v = cell ? book.display(m.sheets.indexOf(sh), a) : ''; } catch (_) {} row.push(String(v == null ? '' : v).slice(0, 18)); } out.push(row); }
   return { cells: out };
  }
  if (m.kind === 'slides') {
   const s = m.slides[0];
   if (!s) return null;
   return { size: m.size, bg: s.bg, items: s.items.filter(i => i.type !== 'image').slice(0, 12).map(i => ({ x: i.x, y: i.y, w: i.w, h: i.h, type: i.type, shape: i.shape, fill: i.fill, html: String(i.html || '').slice(0, 600) })) };
  }
  return null;
 }
 App.thumbOf = thumbOf;

 // ---------- closing ----------
 async function leaveCurrent() {
  if (!App.doc || !App.doc.dirty) return true;
  const v = await dialog({ title: WT('변경 사항을 저장할까요?'), body: WT('‘{0}’에 저장하지 않은 변경 사항이 있습니다.', App.doc.name), size: 'narrow', actions: [{ label: WT('저장 안 함'), value: 'discard', kind: 'text danger' }, { label: WT('취소'), value: 'cancel' }, { label: WT('저장'), value: 'save', default: true, kind: 'filled' }] });
  if (v === 'save') return save();
  if (v === 'discard') { Store.dropDraft(App.doc.path || App.doc.id); if (!App.doc.path) Store.forget({ id: App.doc.id }); App.doc.dirty = false; return true; }
  return false;
 }
 async function closeDocument() {
  if (!(await leaveCurrent())) return false;
  Host.call('setDirty', { dirty: false }).catch(() => {});
  goHome();
  return true;
 }
 App.closeDocument = closeDocument;
 async function requestClose() {
  if (await leaveCurrent()) Host.call('closeWindow', { force: true });
 }

 // ---------- command palette (Ctrl+K / Alt+Q) ----------
 function collectCommands() {
  const out = [];
  const walk = (items, group) => {
   for (const it of items || []) {
    if (!it || it === '-' || it.header) continue;
    if (typeof it.sub === 'function') {
     try { walk(it.sub(), group ? group + ' › ' + it.label : it.label); } catch (_) {}
    } else if (typeof it.run === 'function' && !it.disabled) {
     out.push({ label: it.label, group, icon: it.icon || 'search', key: it.key || '', run: it.run });
    }
   }
  };
  for (const m of allMenus()) {
   const items = typeof m.items === 'function' ? m.items() : m.items;
   walk(items, m.label);
  }
  return out;
 }
 function openCommandPalette() {
  if (!App.doc) return;
  const existing = document.querySelector('.cmd-veil');
  if (existing) { existing.remove(); return; }
  const cmds = collectCommands();
  const idOf = c => c.group + '|' + c.label;
  const used = Store.settings.cmdRecent || [];
  cmds.forEach(c => { const i = used.indexOf(idOf(c)); c.recent = i < 0 ? 0 : used.length - i; });
  const veil = h('div.cmd-veil');
  const box = h('div.cmd-box', { role: 'dialog', 'aria-label': WT('빠른 명령 검색') });
  const inp = h('input.cmd-inp', { placeholder: WT('명령 검색 (초성도 됩니다: ㅁㅊ → 목차)'), 'aria-label': WT('명령 검색') });
  const list = h('div.cmd-list', { role: 'listbox' });
  let shown = [], idx = 0;
  const close = () => { veil.remove(); App.editor && App.editor.focus && App.editor.focus(); };
  const exec = c => { close(); Store.setSetting('cmdRecent', [idOf(c)].concat(used.filter(x => x !== idOf(c))).slice(0, 8)); setTimeout(() => { try { c.run(); } catch (e) { snackbar(WT('실행하지 못했습니다: {0}', e && e.message || e)); } }, 0); };
  const render = () => {
   const q = inp.value.trim();
   shown = q
    ? cmds.map(c => ({ c, s: Math.max(root.WSearch.score(c.label, q) * 2, root.WSearch.score(c.group + ' ' + c.label + ' ' + c.key, q)) })).filter(x => x.s).sort((a, b) => b.s - a.s || b.c.recent - a.c.recent).map(x => x.c)
    : cmds.filter(c => c.recent).sort((a, b) => b.recent - a.recent).concat(cmds.filter(c => !c.recent)).slice(0, 40);
   idx = Math.min(idx, Math.max(0, shown.length - 1));
   list.innerHTML = '';
   if (!shown.length) { list.append(h('div.cmd-empty', { text: WT('일치하는 명령이 없습니다.') })); return; }
   shown.slice(0, 50).forEach((c, i) => {
    const row = h('button.cmd-row' + (i === idx ? '.on' : ''), { type: 'button', role: 'option', 'aria-selected': String(i === idx) },
     h('span.cmd-ic', { html: icon(c.icon, 18) }),
     h('span.cmd-lbl', null, h('span', { text: c.label }), h('span.cmd-grp', { text: (!q && c.recent ? WT('최근 사용 · ') : '') + c.group })),
     c.key ? h('span.cmd-key', { text: c.key }) : null);
    row.addEventListener('click', () => exec(c));
    row.addEventListener('pointerenter', () => { idx = i; list.querySelectorAll('.cmd-row').forEach((x, k) => x.classList.toggle('on', k === i)); });
    list.append(row);
   });
   const active = list.querySelector('.cmd-row.on');
   if (active) active.scrollIntoView({ block: 'nearest' });
  };
  inp.addEventListener('input', () => { idx = 0; render(); });
  inp.addEventListener('keydown', e => {
   if (e.key === 'Escape') { e.preventDefault(); close(); }
   else if (e.key === 'ArrowDown') { e.preventDefault(); if (shown.length) { idx = (idx + 1) % Math.min(shown.length, 50); render(); } }
   else if (e.key === 'ArrowUp') { e.preventDefault(); if (shown.length) { idx = (idx - 1 + Math.min(shown.length, 50)) % Math.min(shown.length, 50); render(); } }
   else if (e.key === 'Enter' && shown[idx]) { e.preventDefault(); exec(shown[idx]); }
  });
  veil.addEventListener('pointerdown', e => { if (e.target === veil) close(); });
  const escBtn = h('button.cmd-esc', { type: 'button', text: 'ESC' });
  escBtn.onclick = close;
  box.append(h('div.cmd-head', null, h('span', { html: icon('search', 20) }), inp, escBtn), list);
  veil.append(box);
  document.body.append(veil);
  render();
  root.WMotion.animate(box, [{ opacity: 0, transform: 'translateY(-12px) scale(.97)' }, { opacity: 1, transform: 'none' }], 'fast-spatial');
  setTimeout(() => inp.focus(), 10);
 }
 App.openCommandPalette = openCommandPalette;

 // ---------- shortcuts ----------
 document.addEventListener('keydown', e => {
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'q' && App.doc) { e.preventDefault(); openCommandPalette(); return; }
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return;
  const k = e.key.toLowerCase();
  if (k === 'k' && !e.shiftKey && App.doc) { e.preventDefault(); openCommandPalette(); }
  else if (k === 's') { e.preventDefault(); if (App.doc) (e.shiftKey ? saveAs() : save()); }
  else if (k === 'o') { e.preventDefault(); App.openDialog(); }
  else if (k === 'p' && App.doc) { e.preventDefault(); print(); }
  else if (k === 'w' && App.doc && App.platform === 'windows') { e.preventDefault(); closeDocument(); }
  else if (k === 'n' && !e.shiftKey) { e.preventDefault(); const kind = App.doc ? App.doc.kind : (App.info.app.kind !== 'workspace' ? App.info.app.kind : 'docs'); const t = root.WTemplates.list.find(x => x.blank && x.kind === (DEFAULT_EXT[kind] ? kind : 'docs')); App.newDocument(t); }
 });

 // ---------- drag & drop ----------
 let dragDepth = 0, veil = null;
 const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
 document.addEventListener('dragenter', e => { if (!hasFiles(e)) return; dragDepth++; if (!veil) { veil = h('div.drop-veil', { text: WT('놓으면 파일을 엽니다') }); document.getElementById('app').append(veil); root.WMotion.animate(veil, [{ opacity: 0, transform: 'scale(.98)' }, { opacity: 1, transform: 'none' }], 'fast-spatial'); } });
 document.addEventListener('dragleave', e => { if (!hasFiles(e)) return; if (--dragDepth <= 0 && veil) { veil.remove(); veil = null; dragDepth = 0; } });
 document.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
 document.addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault(); dragDepth = 0; if (veil) { veil.remove(); veil = null; }
  if (App.editor && App.editor.acceptsDrop && App.editor.acceptsDrop(e)) return;
  const f = e.dataTransfer.files[0];
  if (f) App.openFile({ name: f.name, path: f.path || '', blob: f });
 });

 // ---------- host events ----------
 Host.on('open', files => { if (files && files[0]) App.openFile(files[0]); });
 Host.on('theme', t => { App.hostTheme = t; applyTheme(); });
 Host.on('maximized', on => App.onMaximize && App.onMaximize(on));
 Host.on('closing', () => requestClose());
 Host.on('openDialog', () => App.openDialog());
 Host.on('newDocument', kind => { const t = root.WTemplates.list.find(x => x.blank && x.kind === kind); if (t) App.newDocument(t); });
 Host.on('error', msg => errorDialog(WT('파일을 열 수 없습니다'), msg));
 Host.on('back', async () => {
  if (document.querySelector('.menu')) { root.WUI.closeMenus(0); return; }
  const d = document.querySelector('.dialog'); if (d) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return; }
  if (App.editor && App.editor.back && App.editor.back()) return;
  if (App.doc) { closeDocument(); return; }
  Host.call('exit');
 });

 function report(text) {
  App.updateStatus = text;
  if (App.showUpdate) App.showUpdate(text);
 }
 Host.on('update.progress', percent => report(WT('받는 중… {0}%', percent)));
 App.update = async automatic => {
  if (App.updating || App.doc || (automatic && !Store.settings.autoUpdate)) return;
  App.updating = true;
  report(WT('확인하는 중…'));
  try {
   const release = await Host.call('update.check');
   if (App.platform === 'android') return report(release ? WT('새 버전이 있어요') : WT('최신 버전이에요'));
   if (!release.newer) return report(WT('최신 버전이에요'));
   report(WT('새 버전 {0}', release.latest));
   if (release.otherWindows) return report(WT('다른 {0} 창을 닫고 다시 시도해 주세요', SUITE.name));
   if (!release.installable) return report(WT('설치 파일로 업데이트해 주세요'));
   if (App.doc || (automatic && (!Store.settings.autoUpdate || Store.settings.tried === release.latest))) return;
   if (automatic) Store.setSetting('tried', release.latest);
   report(WT('받는 중… 0%'));
   if (automatic) snackbar(WT('업데이트 후 다시 시작합니다'));
   await Host.call('update.install', { version: release.latest });
   report(WT('설치하고 다시 시작해요'));
  } catch (e) {
   report(e.code ? e.message : WT('업데이트를 확인하지 못했어요'));
  } finally { App.updating = false; report(App.updateStatus); }
 };
 // ---------- boot ----------
 async function boot() {
  root.WUI.install();
  let told = false;
  Store.onProblem = e => { console.warn('store', e); if (!told) snackbar(WT('이 기기의 저장 공간이 부족하거나 저장이 막혀 있어 설정과 최근 문서를 기억하지 못합니다.'), { closable: true, duration: 7000 }); told = true; };
  document.documentElement.classList.add('plat-' + App.platform);
  try { App.info = await Host.call('bootstrap', { lang: root.WLang.lang }); } catch (e) { App.info = { app: null, openError: e.message }; }
  App.info.app = App.info.app || { kind: SUITE.kind };
  App.info.app.name = (root.WSpec.apps.find(a => a.kind === App.info.app.kind) || SUITE).name; // in the language of the screen
  if (App.platform === 'android') Store.settings.autoUpdate = App.info.autoUpdate !== false;
  if (App.platform === 'windows') setTimeout(() => App.update(true), UPDATE_AFTER_MS);
  App.hostTheme = App.info.theme;
  applyTheme();
  document.title = App.info.app.name || SUITE.name;
  goHome();
  setTimeout(() => Store.pruneVersions(), PRUNE_AFTER_MS);
  if (App.info.openFiles && App.info.openFiles.length) App.openFile(App.info.openFiles[0]);
  else if (App.info.openError) errorDialog(WT('파일을 열 수 없습니다'), App.info.openError);
  else if (App.info.newKind) { const t = root.WTemplates.list.find(x => x.blank && x.kind === App.info.newKind); if (t) App.newDocument(t); }
  Host.call('ready').catch(() => {});
 }
 root.WApp = App;
 if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
