// Bridge to the native host: Windows (WebView2), Android (WebView) or a plain browser (tests / fallback).
(function (root) {
 'use strict';
 const pending = new Map();
 const listeners = {};
 let seq = 0;
 const pc = root.chrome && root.chrome.webview;
 const android = root.WorkspaceAndroid;
 const platform = pc ? 'windows' : android ? 'android' : 'web';

 function deliver(msg) {
  if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch (_) { return; } }
  if (!msg) return;
  if (msg.id && pending.has(msg.id)) {
   const p = pending.get(msg.id); pending.delete(msg.id);
   if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg.result);
  } else if (msg.event) (listeners[msg.event] || []).slice().forEach(fn => { try { fn(msg.data); } catch (e) { console.error(e); } });
 }
 if (pc) pc.addEventListener('message', e => deliver(e.data));
 root.__wsHost = deliver;

 function call(method, args) {
  if (platform === 'web') return web(method, args || {});
  return new Promise((resolve, reject) => {
   const id = 'c' + (++seq);
   pending.set(id, { resolve, reject });
   const msg = { id, method, args: args || {} };
   if (pc) pc.postMessage(msg); else android.postMessage(JSON.stringify(msg));
  });
 }
 function on(event, fn) { (listeners[event] = listeners[event] || []).push(fn); }

 // bytes from a host file result: inline base64 or a URL the host serves
 async function bytesOf(file) {
  if (!file) return null;
  if (file.data != null) return root.WZip.b64decode(file.data);
  if (file.url) { const r = await fetch(file.url); if (!r.ok) throw new Error('파일을 읽지 못했습니다.'); return new Uint8Array(await r.arrayBuffer()); }
  if (file.blob) return new Uint8Array(await file.blob.arrayBuffer());
  return null;
 }

 // ---- browser fallback: file input for opening, download for saving ----
 function pickFiles(accept, multiple) {
  return new Promise(resolve => {
   const inp = document.createElement('input');
   inp.type = 'file'; inp.accept = accept || ''; inp.multiple = !!multiple;
   inp.style.display = 'none';
   inp.onchange = () => { resolve(Array.from(inp.files || []).map(f => ({ name: f.name, path: '', blob: f }))); inp.remove(); };
   inp.oncancel = () => { resolve(null); inp.remove(); };
   document.body.append(inp); inp.click();
  });
 }
 async function web(method, a) {
  switch (method) {
   case 'bootstrap': {
    const k = new URLSearchParams(location.search).get('kind') || 'workspace';
    const meta = { workspace: ['워크스페이스', 'assets/workspace.png'], docs: ['타이핑', 'assets/typing.png'], sheets: ['그래프즈', 'assets/graphs.png'], slides: ['프레젠트', 'assets/present.png'] }[k] || ['워크스페이스', 'assets/workspace.png'];
    return { app: { name: meta[0], kind: k, version: 'dev', icon: meta[1] }, platform: 'web', theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', openFiles: [] };
   }
   case 'openDialog': return pickFiles(a.accept, a.multiple);
   case 'pickImage': { const f = await pickFiles('image/*'); return f && f[0] ? { name: f[0].name, data: root.WZip.b64encode(new Uint8Array(await f[0].blob.arrayBuffer())) } : null; }
   case 'saveFile': {
    const bytes = root.WZip.b64decode(a.data);
    if (root.__wsTestSaves) { root.__wsTestSaves.push({ name: a.name, bytes }); return { path: 'test://' + a.name, name: a.name }; }
    const url = URL.createObjectURL(new Blob([bytes]));
    const link = document.createElement('a'); link.href = url; link.download = a.name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { path: '', name: a.name };
   }
   case 'print': case 'exportPdf': root.print(); return {};
   case 'readFile': throw new Error('브라우저에서는 최근 파일을 다시 열 수 없습니다.');
   default: return null;
  }
 }
 root.WHost = { platform, call, on, bytesOf };
})(typeof window !== 'undefined' ? window : globalThis);
