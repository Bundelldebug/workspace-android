// Home: template gallery, recent files (grid/list, filters, sort, search), open button, restore drafts.
(function (root) {
 'use strict';
 const { h, icon, iconButton, button, menu, dialog } = root.WUI;
 const Store = root.WStore, SUITE = root.WSpec.apps[0], MEMBERS = root.WSpec.apps.filter(a => a.about), KINDS = MEMBERS.map(a => a.name).join(' · ');

 function when(t) {
  if (!t) return '';
  const d = new Date(t), now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yest = new Date(now - 86400000).toDateString() === d.toDateString();
  const hm = (d.getHours() < 12 ? WT('오전 ') : WT('오후 ')) + ((d.getHours() % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return hm;
  if (yest) return WT('어제 {0}', hm);
  if (d.getFullYear() === now.getFullYear()) return WT('{0}월 {1}일', d.getMonth() + 1, d.getDate());
  return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
 }

 // scaled previews ------------------------------------------------------
 function miniDoc(html, width) {
  const w = width || root.WPaper.PX.A4.w;
  const m = h('div.mini.doc', { html: html || '', style: { width: w + 'px', minHeight: Math.round(w * root.WPaper.PT.A4.h / root.WPaper.PT.A4.w) + 'px', padding: Math.round(w * 0.1) + 'px ' + Math.round(w * 0.11) + 'px' } });
  m.querySelectorAll('script, style, iframe, object').forEach(x => x.remove());
  m.dataset.w = w;
  return m;
 }
 function miniSheet(rows) {
  const m = h('div.mini.sheet', { style: { gridTemplateColumns: '36px repeat(7, 96px)' } });
  m.append(h('div.hd'));
  for (let c = 0; c < 7; c++) m.append(h('div.hd', { text: root.WFormula.colName(c) }));
  (rows || []).forEach((r, i) => { m.append(h('div.hd', { text: String(i + 1) })); for (let c = 0; c < 7; c++) m.append(h('div', { text: r[c] || '' })); });
  m.dataset.w = 36 + 7 * 96;
  return m;
 }
 function miniSlide(t) {
  const sz = t.size || root.WPaper.DECK;
  const m = h('div.mini.slide', { style: { width: sz.w + 'px', height: sz.h + 'px', background: '#' + (t.bg || 'FFFFFF') } });
  for (const it of t.items || []) {
   const el = h('div.it', { style: { left: it.x + 'px', top: it.y + 'px', width: it.w + 'px', height: it.h + 'px' } });
   if (it.type === 'shape') { el.style.background = it.fill ? '#' + it.fill : 'transparent'; if (it.shape === 'ellipse') el.style.borderRadius = '50%'; if (it.shape === 'roundRect') el.style.borderRadius = '16px'; }
   if (it.html) el.innerHTML = it.html;
   m.append(el);
  }
  m.dataset.w = sz.w;
  return m;
 }
 function fit(box, mini) {
  box.append(mini);
  const apply = () => {
   const w = box.clientWidth; if (!w) return;
   const k = w / +mini.dataset.w;
   // slides are wider than the card: center them vertically
   const top = mini.classList.contains('slide') ? Math.max(0, (box.clientHeight - mini.offsetHeight * k) / 2) : 0;
   mini.style.transform = 'translateY(' + top + 'px) scale(' + k + ')';
  };
  requestAnimationFrame(apply);
  if (root.ResizeObserver) new ResizeObserver(apply).observe(box);
 }
 function previewFor(model, box) {
  if (!model) return;
  if (model.kind === 'docs') fit(box, miniDoc(model.html, model.page && model.page.w ? root.WPaper.px(model.page.w) : root.WPaper.PX.A4.w));
  else if (model.kind === 'sheets') fit(box, miniSheet(root.WApp.thumbOf(model).cells));
  else if (model.kind === 'slides') fit(box, miniSlide(root.WApp.thumbOf(model)));
 }
 function previewThumb(entry, box) {
  const t = entry.thumb;
  if (!t) { const m = h('span.kmark.' + (entry.kind || 'docs'), { html: icon(root.WApp.iconFor(entry), 28), style: { width: '64px', height: '64px' } }); root.WShapes.apply(m, KIND_SHAPE[entry.kind] || 'circle'); box.append(h('div.blank-mark', null, m)); return; }
  if (entry.kind === 'docs') fit(box, miniDoc(t.html, t.w || 600));
  else if (entry.kind === 'sheets') fit(box, miniSheet(t.cells));
  else if (entry.kind === 'slides') fit(box, miniSlide(t));
 }

 // each kind keeps one expressive shape everywhere it appears
 const KIND_SHAPE = { docs: 'cookie9', sheets: 'clover4', slides: 'sunny', pdf: 'pentagon', image: 'flower', media: 'cookie6' };
 function kindMark(App, r, size) {
  const k = (r && r.kind) || 'docs';
  const m = h('span.kmark.' + k, { html: icon(App.iconFor(r || { kind: k }), Math.round(size * .5)), style: { width: size + 'px', height: size + 'px' } });
  root.WShapes.apply(m, KIND_SHAPE[k] || 'circle');
  return m;
 }

 function create(App) {
  const kindLock = App.info.app.kind !== SUITE.kind && App.info.app.kind ? App.info.app.kind : null;
  const state = { filter: kindLock || 'all', q: '', view: Store.settings.homeView, sort: Store.settings.homeSort };
  const el = h('section.screen.home');

  // search app bar
  const search = h('input', { type: 'search', placeholder: kindLock ? WT('{0} 검색', App.KIND_NAME[kindLock]) : WT('{0} 검색', KINDS), 'aria-label': WT('검색') });
  const clear = iconButton('close', WT('지우기'), () => { search.value = ''; state.q = ''; renderFiles(); search.focus(); });
  clear.hidden = true;
  search.addEventListener('input', () => { state.q = search.value.trim().toLowerCase(); clear.hidden = !state.q; renderFiles(); });
  const settingsBtn = iconButton('settings', WT('설정'), () => openSettings(App));
  settingsBtn.classList.add('home-settings');
  const bar = h('header.home-bar', { 'data-drag': '' },
   h('div.brand', null, App.appMark(kindLock), h('span.name', { text: App.info.app.name || SUITE.name })),
   h('label.search', null, h('span.lead', { html: icon('search') }), search, clear),
   settingsBtn, App.windowControls());
  const main = h('main.home-main');
  el.append(bar, main);

  // hero: create tiles, then templates, contained in one surface
  const tplList = root.WTemplates.list.filter(t => !kindLock || t.kind === kindLock);
  const blanks = tplList.filter(t => t.blank), others = tplList.filter(t => !t.blank);
  const hero = h('section.hero');
  const heroWrap = h('div.wrap');
  const createRow = h('div.create-row');
  const SUB = Object.fromEntries(MEMBERS.map(a => [a.kind, WT('빈 {0}', a.about)]));
  blanks.forEach(t => {
   const shape = h('span.cshape', { html: icon(App.KIND_ICON[t.kind], 30) });
   root.WShapes.apply(shape, KIND_SHAPE[t.kind]);
   const b = h('button.tpl.create.' + t.kind + '.sl', { type: 'button', 'aria-label': t.name }, shape, h('span.ctext', null, h('span.cname', { text: App.KIND_NAME[t.kind] }), h('span.csub', { text: SUB[t.kind] || t.name })), h('span.cplus', { html: icon('add', 24) }));
   b.addEventListener('click', () => App.newDocument(t, b));
   createRow.append(b);
  });
  const showAll = button(WT('모두 보기'), { kind: 'text', icon: 'grid_view' });
  const row = h('div.tpl-row.one-line');
  let expanded = false;
  showAll.addEventListener('click', () => { expanded = !expanded; row.classList.toggle('one-line', !expanded); showAll.querySelector('span').textContent = expanded ? WT('접기') : WT('모두 보기'); root.WMotion.animate(row, [{ opacity: .6, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], 'default-spatial'); });
  others.forEach(t => {
   const thumb = h('div.thumb');
   const b = h('button.tpl' + (t.kind === 'slides' ? '.wide' : ''), { type: 'button', 'aria-label': t.name }, thumb, h('span.label', { text: t.name }), h('span.sub', { text: App.KIND_NAME[t.kind] }));
   requestAnimationFrame(() => previewFor(t.make(), thumb));
   b.addEventListener('click', () => App.newDocument(t, thumb));
   row.append(b);
  });
  heroWrap.append(h('h1.hero-title', { text: WT('새로 만들기') }), createRow);
  if (others.length) heroWrap.append(h('div.band-head', null, h('h2', { text: WT('템플릿') }), others.length > 5 ? showAll : null), row);
  hero.append(heroWrap);
  main.append(hero);

  // recent
  const rec = h('section.recent.wrap');
  const kinds = kindLock ? [] : [['all', WT('전체')], ...MEMBERS.map(a => [a.kind, a.name]), ['pdf', root.WSpec.views.pdf]];
  const chips = h('div.cbg.filters', { role: 'group', 'aria-label': WT('종류') });
  const chipEls = kinds.map(([k, label]) => {
   const c = h('button.btn.sl', { type: 'button', 'data-k': k, 'aria-pressed': String(k === state.filter) });
   c.innerHTML = icon('check', 18) + '<span></span>';
   c.querySelector('span').textContent = label;
   c.addEventListener('click', () => { state.filter = k; syncChips(); renderFiles(); });
   return c;
  });
  const syncChips = () => chipEls.forEach(c => c.setAttribute('aria-pressed', String(c.dataset.k === state.filter)));
  chips.append(...chipEls);
  const sortBtn = iconButton('sort', WT('정렬'), () => menu(sortBtn, [{ header: WT('정렬') }, { label: WT('최근에 연 순서'), check: state.sort === 'time', value: 'time' }, { label: WT('이름순'), check: state.sort === 'name', value: 'name' }, { label: WT('종류별'), check: state.sort === 'kind', value: 'kind' }]).then(v => { if (v) { state.sort = v; Store.setSetting('homeSort', v); renderFiles(); } }), 'tonal');
  const viewGrid = h('button.ib.sl', { 'aria-label': WT('격자 보기'), 'data-tip': WT('격자 보기'), html: icon('grid_view'), 'aria-pressed': String(state.view === 'grid') });
  const viewList = h('button.ib.sl', { 'aria-label': WT('목록 보기'), 'data-tip': WT('목록 보기'), html: icon('list_view'), 'aria-pressed': String(state.view === 'list') });
  const setView = v => { state.view = v; Store.setSetting('homeView', v); viewGrid.setAttribute('aria-pressed', String(v === 'grid')); viewList.setAttribute('aria-pressed', String(v === 'list')); renderFiles(true); };
  viewGrid.onclick = () => setView('grid'); viewList.onclick = () => setView('list');
  const restore = h('div');
  const files = h('div.files');
  rec.append(h('div.sec-head', null, h('h2', { text: kindLock ? WT('최근 {0}', App.KIND_NAME[kindLock]) : WT('최근 문서') }), sortBtn, h('div.cbg.views', null, viewGrid, viewList)), kinds.length ? chips : null, restore, files);
  main.append(rec);

  // FAB menu: the FAB turns into a close button and the actions rise above it
  const fabWrap = h('div.fab-menu');
  const fab = h('button.fab.home-fab.sl', { type: 'button', 'aria-label': WT('열기'), 'aria-expanded': 'false' });
  fab.innerHTML = WT('<span class="ic-open">{0}</span><span class="label">열기</span><span class="ic-close">{1}</span>', icon('folder_open'), icon('close'));
  const items = h('div.fab-items', { role: 'menu' });
  const fabActions = [{ label: WT('파일 열기'), icon: 'folder_open', run: () => App.openDialog(kindLock) }]
   .concat(blanks.map(t => ({ label: App.KIND_NAME[t.kind] + ' · ' + (SUB[t.kind] || t.name), icon: App.KIND_ICON[t.kind], run: () => App.newDocument(t) })));
  fabActions.forEach((a, i) => {
   const b = h('button.fab-item.sl', { type: 'button', role: 'menuitem', style: { '--i': String(fabActions.length - 1 - i) } });
   b.innerHTML = icon(a.icon) + '<span></span>';
   b.querySelector('span').textContent = a.label;
   b.addEventListener('click', () => { setFab(false); a.run(); });
   items.append(b);
  });
  const setFab = open => { fabWrap.classList.toggle('open', open); fab.setAttribute('aria-expanded', String(open)); fab.setAttribute('aria-label', open ? WT('닫기') : WT('열기')); };
  fab.addEventListener('click', () => setFab(!fabWrap.classList.contains('open')));
  document.addEventListener('pointerdown', e => { if (!fabWrap.contains(e.target)) setFab(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setFab(false); });
  fabWrap.append(items, fab);
  el.append(fabWrap);
  let lastTop = 0;
  main.addEventListener('scroll', () => { const t = main.scrollTop; bar.classList.toggle('scrolled', t > 4); if (Math.abs(t - lastTop) > 8) { fab.classList.toggle('collapsed', t > lastTop && t > 80 && !fabWrap.classList.contains('open')); lastTop = t; } }, { passive: true });

  function entries() {
   let list = Store.recent();
   if (state.filter !== 'all') list = list.filter(r => r.kind === state.filter);
   if (state.q) list = list.filter(r => root.WSearch.score(r.name + '.' + (r.ext || '') + ' ' + (r.path || ''), state.q) || contentOf(r).includes(state.q));
   const cmp = { time: (a, b) => b.time - a.time, name: (a, b) => a.name.localeCompare(b.name, 'ko'), kind: (a, b) => (a.kind || '').localeCompare(b.kind || '') || b.time - a.time }[state.sort];
   return list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || cmp(a, b));
  }
  // the beginning of each document is kept with its thumbnail, so the search can look inside too
  function contentOf(r) {
   const t = r.thumb; if (!t) return '';
   const strip = s => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ');
   return (t.html ? strip(t.html) : t.cells ? t.cells.flat().join(' ') : (t.items || []).map(i => strip(i.html)).join(' ')).toLowerCase();
  }
  function itemMenu(btn, r) {
   menu(btn, [
    { label: WT('열기'), icon: 'open_new', run: () => App.openRecent(r) },
    { label: r.pinned ? WT('고정 해제') : WT('맨 위에 고정'), icon: 'pin', run: () => { Store.pin(r, !r.pinned); renderFiles(); } },
    r.path && App.platform === 'windows' ? { label: WT('폴더에서 보기'), icon: 'folder_open', run: () => root.WHost.call('reveal', { path: r.path }) } : null,
    '-',
    { label: WT('목록에서 빼기'), icon: 'remove', run: () => { Store.forget(r); if (r.draftOnly) Store.dropDraft(r.id); renderFiles(); } }
   ].filter(Boolean));
  }
  function renderFiles(animate) {
   const list = entries();
   files.className = 'files ' + state.view;
   files.innerHTML = '';
   if (!list.length) {
    files.className = 'files';
    const empty = state.q ? ['search', 'softBurst', WT('찾는 문서가 없습니다'), WT('다른 이름으로 찾아보세요.')] : ['recent', 'cookie12', WT('최근 문서가 없습니다'), WT('새로 만들거나 파일을 열면 여기에 표시됩니다.{0}', App.platform === 'windows' ? WT(' 창에 파일을 끌어다 놓아도 됩니다.') : '')];
    const art = h('div.art', { html: icon(empty[0]) });
    root.WShapes.apply(art, empty[1]);
    files.append(h('div.empty', null, art, h('h3', { text: empty[2] }), h('span', { text: empty[3] })));
    return;
   }
   list.forEach((r, i) => {
    const more = iconButton('more_vert', WT('더보기'), e => { e.stopPropagation(); itemMenu(more, r); });
    const nameText = r.name + (r.ext && !r.draftOnly ? '.' + r.ext : '');
    let node;
    if (state.view === 'grid') {
     const thumb = h('div.thumb');
     node = h('div.file-card.' + (r.kind || 'docs'), { role: 'button', tabindex: '0', title: r.path || r.name }, thumb, h('div.meta', null, kindMark(App, r, 32), h('span.name', { text: nameText }), more, h('span.when', { text: (r.draftOnly ? WT('임시 보관 · ') : '') + when(r.time) })));
     if (r.pinned) { const pm = h('span.pinmark', { html: icon('pin') }); root.WShapes.apply(pm, 'cookie4'); node.append(pm); }
     requestAnimationFrame(() => previewThumb(r, thumb));
    } else {
     node = h('div.file-row', { role: 'button', tabindex: '0' }, kindMark(App, r, 40), h('div', { style: { minWidth: 0 } }, h('div.name', { text: nameText }), h('div.path', { text: r.draftOnly ? WT('임시 보관된 새 문서') : (r.path || '') })), h('span.when', { text: when(r.time) }), h('span.size', { text: r.size ? App.fmtSize(r.size) : '' }), more);
     if (r.pinned) node.querySelector('.name').prepend(h('span', { html: icon('pin', 14), style: { display: 'inline-block', verticalAlign: '-2px', marginRight: '6px', color: 'var(--tertiary)' } }));
    }
    const open = () => App.openRecent(r, node.querySelector('.thumb') || node);
    node.addEventListener('click', open);
    node.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
    node.addEventListener('contextmenu', e => { e.preventDefault(); itemMenu({ x: e.clientX, y: e.clientY }, r); });
    files.append(node);
    if (animate !== false && i < 24) root.WMotion.animate(node, [{ opacity: 0, transform: 'translateY(16px) scale(.96)' }, { opacity: 1, transform: 'none' }], 'default-spatial', { delay: i * 24 });
   });
  }
  async function renderRestore() {
   restore.innerHTML = '';
   const drafts = (await Store.drafts().catch(e => { console.warn('draft', e); restore.append(h('p.t-body-s.muted', { text: WT('임시 보관한 문서를 읽지 못했습니다.') })); return []; })).filter(d => d && d.model && !Store.recent().some(r => (r.path && r.path === d.id) || (r.draftOnly && r.id === d.id)));
   if (!drafts.length) return;
   const card = h('div.restore-card', null, h('span.rs-ic', { html: icon('history') }), h('span', { text: WT('저장하지 않고 닫힌 문서 {0}개가 있습니다.', drafts.length) }),
    button(WT('살펴보기'), { kind: 'tonal', onclick: () => menu(card.querySelector('.btn'), drafts.map(d => ({ label: d.name, icon: App.KIND_ICON[d.kind], run: () => App.openDraft(d) })).concat(['-', { label: WT('모두 버리기'), icon: 'delete', danger: true, run: () => { drafts.forEach(d => Store.dropDraft(d.id)); restore.innerHTML = ''; } }])) }));
   root.WShapes.apply(card.querySelector('.rs-ic'), 'cookie6');
   restore.append(card);
  }
  renderFiles();
  renderRestore();
  return {
   el,
   refresh: () => renderFiles(false),
   focusTemplates: () => { main.scrollTo({ top: 0, behavior: 'smooth' }); if (!expanded && others.length > 5) showAll.click(); }
  };
 }

 // settings -------------------------------------------------------------
 function openSettings(App) {
  const s = Store.settings;
  const themeGroup = h('div.cbg');
  [['system', WT('시스템')], ['light', WT('밝게')], ['dark', WT('어둡게')]].forEach(([v, l]) => {
   const b = h('button.btn.xs.sl', { type: 'button', text: l, 'aria-pressed': String(s.theme === v) });
   b.addEventListener('click', () => { Store.setSetting('theme', v); themeGroup.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); document.dispatchEvent(new Event('ws-theme')); });
   themeGroup.append(b);
  });
  const sw = (key, label, desc) => {
   const t = h('button.switch', { type: 'button', role: 'switch', 'aria-checked': String(!!s[key]), 'aria-label': label });
   t.addEventListener('click', () => { const v = t.getAttribute('aria-checked') !== 'true'; t.setAttribute('aria-checked', String(v)); Store.setSetting(key, v);
    if (key === 'autoUpdate' && App.platform === 'android')
     root.WHost.call('update.auto', { enabled: v }).catch(() => {
      Store.setSetting(key, !v); t.setAttribute('aria-checked', String(!v));
      root.WUI.snackbar(WT('설정을 저장하지 못했어요'));
     }); });
   return h('div.row', null, h('span', null, h('div', { text: label }), desc ? h('div.t-body-s.muted', { text: desc }) : null), t);
  };
  const appSummary = (App.info.app.name || SUITE.name) + (!App.info.app.kind || App.info.app.kind === SUITE.kind ? ' · ' + KINDS : '') + (App.info.app.version ? ' · ' + App.info.app.version : '') + ' · ' + root.WSpec.company;
  const keymapGroup = h('div.cbg');
  [['standard', WT('표준')], ['hancom', WT('한컴오피스')]].forEach(([v, l]) => {
   const b = h('button.btn.xs.sl', { type: 'button', text: l, 'aria-pressed': String((s.keymap || 'standard') === v) });
   b.addEventListener('click', () => { Store.setSetting('keymap', v); keymapGroup.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
   keymapGroup.append(b);
  });
  const langGroup = h('div.cbg'); // every text is read when the page loads, so a change loads it again; the settings open only from the home screen, where no document is open
  [['system', WT('시스템')]].concat(root.WLang.LANGS).forEach(([v, l]) => {
   const on = (s.lang || 'system') === v, b = h('button.btn.xs.sl', { type: 'button', text: l, lang: v === 'system' ? null : v, 'aria-pressed': String(on) });
   b.addEventListener('click', () => { if (!on && Store.setSetting('lang', v) !== false) location.reload(); });
   langGroup.append(b);
  });
  const prefList = h('div.seg.settings-list', null,
   h('div.row', null, h('span', null, h('div.t-title-s', { text: WT('언어') })), langGroup),
   h('div.row', null, h('span', null, h('div.t-title-s', { text: WT('테마') })), themeGroup),
   h('div.row', null, h('span', null, h('div.t-title-s', { text: WT('단축키 프리셋') }), h('div.t-body-s.muted', { text: WT('한컴오피스 모드: Alt+L 글자 모양, Alt+T 문단 모양') })), keymapGroup),
   sw('ruler', WT('문서 눈금자 표시')),
   sw('autosave', WT('파일에 자동 저장'), WT('저장한 적 있는 파일은 고칠 때마다 같은 형식으로 다시 씁니다. 끄면 변경 사항은 저장할 때까지 이 기기에 임시 보관됩니다.')),
   sw('history', WT('버전 기록 보관'), WT('열거나 저장한 내용을 이 기기에 {0}일까지 보관해 되돌릴 수 있게 합니다. 암호를 건 문서는 보관하지 않습니다.', Store.KEEP_DAYS)),
   sw('spell', WT('브라우저 맞춤법 표시')));
  const body = h('div.settings-body', null, prefList);
  if (App.platform !== 'web') {
   const status = h('span.t-body-s.muted', { role: 'status', text: App.updateStatus || '' });
   const check = h('button.btn.tonal.xs.sl', { type: 'button', text: WT('업데이트 확인'), onclick: () => App.update(false) });
   App.showUpdate = text => { status.textContent = text; check.disabled = App.updating; };
   check.disabled = !!App.updating;
   body.append(h('div.seg.settings-list', null,
    sw('autoUpdate', App.platform === 'android' ? WT('자동 업데이트 확인') : WT('자동 업데이트'),
     App.platform === 'android' ? WT('하루 한 번 새 버전을 확인합니다.') : WT('문서를 열지 않은 상태에서 설치하고 다시 시작합니다.')),
    h('div.row', null, status, check)));
  }
  body.append(h('div.settings-foot.t-body-s.muted', { text: appSummary }));
  dialog({ title: WT('설정'), body, actions: [{ label: WT('닫기'), value: true, default: true }] });
 }
 document.addEventListener('ws-theme', () => { const pref = root.WStore.settings.theme; const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.classList.toggle('dark', dark); root.WHost.call('setTheme', { dark }).catch(() => {}); });

 root.WHome = { create, when, previewFor, KIND_SHAPE };
})(window);
