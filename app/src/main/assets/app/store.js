// Recent files and settings (localStorage) and autosaved drafts (IndexedDB).
(function (root) {
 'use strict';
 const KEY_RECENT = 'ws.recent.v2', KEY_SET = 'ws.settings.v2';
 const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } };
 const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* quota: drop silently */ } };

 const settings = Object.assign({ theme: 'system', homeView: 'grid', homeSort: 'time', spell: true, autoUpdate: true, autosave: true, ruler: true, showMarks: false, keymap: 'standard', gridlines: true, zoom: 100 }, read(KEY_SET, {}));
 function setSetting(k, v) { settings[k] = v; write(KEY_SET, settings); }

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
   const r = indexedDB.open('workspace', 1);
   r.onupgradeneeded = () => r.result.createObjectStore('drafts', { keyPath: 'id' });
   r.onsuccess = () => resolve(r.result);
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
   t.onerror = () => reject(t.error);
  });
 }
 const putDraft = draft => tx('readwrite', s => s.put(Object.assign({}, draft, { time: Date.now() }))).catch(() => {});
 const getDraft = id => tx('readonly', s => s.get(id)).catch(() => null);
 const dropDraft = id => tx('readwrite', s => s.delete(id)).catch(() => {});
 const drafts = () => tx('readonly', s => s.getAll()).catch(() => []);

 root.WStore = { settings, setSetting, recent, touch, forget, pin, putDraft, getDraft, dropDraft, drafts };
})(typeof window !== 'undefined' ? window : globalThis);
