// Recent files and settings (localStorage) and autosaved drafts (IndexedDB).
(function (root) {
 'use strict';
 const KEY_RECENT = 'ws.recent.v2', KEY_SET = root.WLang.SETTINGS;
 const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } };
 // the app says so on screen when this device cannot keep something (storage full or switched off)
 let onProblem = e => console.warn('store', e);
 const write = (k, v) => { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); return true; } catch (e) { onProblem(e); return false; } };

 const settings = Object.assign({ theme: 'system', homeView: 'grid', homeSort: 'time', history: true, spell: true, autoUpdate: true, autosave: true, ruler: true, showMarks: false, keymap: 'standard', gridlines: true, zoom: 100 }, read(KEY_SET, {}));
 function setSetting(k, v) { settings[k] = v; return write(KEY_SET, settings); }

 function recent() { return read(KEY_RECENT, []); }
 function touch(entry) {
  const list = recent().filter(r => !(entry.path ? r.path === entry.path : r.id === entry.id));
  const prev = recent().find(r => entry.path ? r.path === entry.path : r.id === entry.id);
  list.unshift(Object.assign({}, prev || {}, entry, { time: Date.now() }));
  write(KEY_RECENT, list.slice(0, 80));
 }
 function forget(entry) { write(KEY_RECENT, recent().filter(r => !(entry.path ? r.path === entry.path : r.id === entry.id))); }
 function pin(entry, on) { write(KEY_RECENT, recent().map(r => (entry.path ? r.path === entry.path : r.id === entry.id) ? Object.assign(r, { pinned: !!on }) : r)); }

 // ---- drafts ----
 let dbp = null;
 function db() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
   const r = indexedDB.open('workspace', 2);
   r.onupgradeneeded = () => {
    const d = r.result;
    if (!d.objectStoreNames.contains('drafts')) d.createObjectStore('drafts', { keyPath: 'id' });
    if (!d.objectStoreNames.contains('vmeta')) { d.createObjectStore('vmeta', { keyPath: 'vid' }).createIndex('doc', 'doc'); d.createObjectStore('vmodel', { keyPath: 'vid' }); }
   };
   r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; resolve(r.result); };
   r.onerror = () => reject(r.error);
  });
  return dbp;
 }
 async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
   const t = d.transaction('drafts', mode); const s = t.objectStore('drafts');
   const req = fn(s);
   t.oncomplete = () => resolve(req && req.result);
   t.onerror = t.onabort = () => reject(t.error); // a full disk only aborts
  });
 }
 // these reject when the device refuses: the caller must not tell the user that something was kept
 const putDraft = draft => tx('readwrite', s => s.put(Object.assign({}, draft, { time: Date.now() })));
 const getDraft = id => tx('readonly', s => s.get(id));
 const drafts = () => tx('readonly', s => s.getAll());
 // a draft that stays behind is only offered again, so this one just notes it
 const dropDraft = id => id ? tx('readwrite', s => s.delete(id)).catch(e => console.warn('draft', e)) : Promise.resolve();

 // ---- version history: small records for the list, contents in a second store ----
 const KEEP_PER_DOC = 30, KEEP_DAYS = 60, KEEP_BYTES = 400 * 1048576;
 async function vtx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
   const t = d.transaction(['vmeta', 'vmodel'], mode); let out;
   fn(t.objectStore('vmeta'), t.objectStore('vmodel'), v => { out = v; });
   t.oncomplete = () => resolve(out); t.onerror = t.onabort = () => reject(t.error);
  });
 }
 function hash(s) { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }
 const versions = doc => vtx('readonly', (m, _, done) => { const q = m.index('doc').getAll(doc); q.onsuccess = () => done(q.result.sort((a, b) => b.time - a.time)); }).then(v => v || []);
 const versionModel = vid => vtx('readonly', (_, s, done) => { const q = s.get(vid); q.onsuccess = () => done(q.result && q.result.model); });
 async function putVersion(v) {
  const model = v.model;
  const text = JSON.stringify(model.kind === 'docs' ? [model.html, model.page, model.footnotes, model.comments] : model.kind === 'sheets' ? [model.sheets, model.names] : [model.slides, model.size]);
  const sig = hash(text), list = await versions(v.doc);
  if (list[0] && list[0].sig === sig) return;
  const time = Date.now(), vid = v.doc + '|' + time;
  await vtx('readwrite', (m, s) => {
   m.put({ vid, doc: v.doc, time, reason: v.reason, name: v.name, kind: v.kind, ext: v.ext, size: text.length, sig });
   s.put({ vid, model });
   list.slice(KEEP_PER_DOC - 1).forEach(x => { m.delete(x.vid); s.delete(x.vid); });
  });
 }
 const dropVersions = doc => versions(doc).then(list => vtx('readwrite', (m, s) => list.forEach(x => { m.delete(x.vid); s.delete(x.vid); })));
 // a new document keeps its history when it first gets a file
 const moveVersions = (from, to) => versions(from).then(list => vtx('readwrite', (m, s) => list.forEach(x => {
  const q = s.get(x.vid), vid = to + '|' + x.time;
  q.onsuccess = () => { if (q.result) s.put({ vid, model: q.result.model }); s.delete(x.vid); m.delete(x.vid); m.put(Object.assign({}, x, { vid, doc: to })); };
 }))).catch(e => console.warn('version', e));
 // old entries go first when the history grows too large
 const pruneVersions = () => vtx('readwrite', (m, s) => {
  const q = m.getAll(), old = Date.now() - KEEP_DAYS * 86400000;
  q.onsuccess = () => { let sum = 0; q.result.sort((a, b) => b.time - a.time).forEach(x => { sum += (x.size || 0) * 2; if (x.time < old || sum > KEEP_BYTES) { m.delete(x.vid); s.delete(x.vid); } }); };
 }).catch(e => console.warn('version', e));

 root.WStore = { settings, KEEP_DAYS, write, set onProblem(fn) { onProblem = fn; }, setSetting, recent, touch, forget, pin, putDraft, getDraft, dropDraft, drafts, putVersion, versions, versionModel, dropVersions, moveVersions, pruneVersions };
})(typeof window !== 'undefined' ? window : globalThis);
