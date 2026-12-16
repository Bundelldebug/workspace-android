// OLE compound file (CFB) reader used by HWP 5, XLS and DOC.
(function (root) {
 'use strict';
 const le16 = (b, o) => b[o] | (b[o + 1] << 8);
 const le32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) | 0;
 const u32 = (b, o) => le32(b, o) >>> 0;
 const utf16 = (b, o, n) => { let s = ''; for (let i = 0; i < n && o + i * 2 + 1 < b.length; i++) s += String.fromCharCode(le16(b, o + i * 2)); return s; };
 function open(input) {
  const d = root.WZip.toU8(input);
  if (d.length < 512 || d[0] !== 0xD0 || d[1] !== 0xCF) throw new Error('OLE 복합 문서가 아닙니다.');
  const ss = 1 << le16(d, 30), mss = 1 << le16(d, 32);
  const nFat = le32(d, 44), dirStart = le32(d, 48), cutoff = le32(d, 56) >>> 0;
  const miniStart = le32(d, 60), nMini = le32(d, 64);
  let difStart = le32(d, 68); const nDif = le32(d, 72);
  const sec = s => (s + 1) * ss;
  const fatSecs = [];
  for (let i = 0; i < 109 && fatSecs.length < nFat; i++) { const v = le32(d, 76 + i * 4); if (v >= 0) fatSecs.push(v); }
  for (let i = 0; i < nDif && difStart >= 0 && fatSecs.length < nFat; i++) {
   const o = sec(difStart);
   for (let j = 0; j < ss / 4 - 1 && fatSecs.length < nFat; j++) { const v = le32(d, o + j * 4); if (v >= 0) fatSecs.push(v); }
   difStart = le32(d, o + ss - 4);
  }
  const fat = [];
  for (const fs of fatSecs) { const o = sec(fs); for (let j = 0; j < ss / 4 && o + j * 4 + 4 <= d.length; j++) fat.push(le32(d, o + j * 4)); }
  const chain = (start, size) => {
   const parts = []; let s = start, n = 0, total = 0;
   while (s >= 0 && s < fat.length && n++ < 400000) { const o = sec(s); if (o + ss > d.length) break; parts.push(d.subarray(o, o + ss)); total += ss; s = fat[s]; if (size >= 0 && total >= size) break; }
   const out = new Uint8Array(total); let p = 0; for (const x of parts) { out.set(x, p); p += x.length; }
   return size >= 0 && size < out.length ? out.subarray(0, size) : out;
  };
  const dir = chain(dirStart, -1);
  const mini = chain(le32(dir, 116), u32(dir, 120));
  const miniFat = [];
  if (nMini > 0 && miniStart >= 0) { const mf = chain(miniStart, -1); for (let i = 0; i + 4 <= mf.length; i += 4) miniFat.push(le32(mf, i)); }
  const entries = new Map();
  const walk = (id, prefix, guard) => {
   if (id < 0 || guard > 5000 || id * 128 + 128 > dir.length) return;
   const o = id * 128;
   const nl = le16(dir, o + 64);
   const name = utf16(dir, o, Math.max(0, nl / 2 - 1));
   const type = dir[o + 66];
   walk(le32(dir, o + 68), prefix, guard + 1);
   walk(le32(dir, o + 72), prefix, guard + 1);
   const full = (prefix + name).toLowerCase();
   if (type === 2) entries.set(full, [le32(dir, o + 116), u32(dir, o + 120)]);
   else if (type === 1) walk(le32(dir, o + 76), full + '/', guard + 1);
  };
  walk(le32(dir, 76), '', 0);
  const read = name => {
   const e = entries.get(name.toLowerCase());
   if (!e) return null;
   if (e[1] >= cutoff) return chain(e[0], e[1]);
   const parts = []; let s = e[0], n = 0, total = 0;
   while (s >= 0 && s < miniFat.length && n++ < 100000) { const o = s * mss; if (o + mss > mini.length) break; parts.push(mini.subarray(o, o + mss)); total += mss; s = miniFat[s]; if (total >= e[1]) break; }
   const out = new Uint8Array(total); let p = 0; for (const x of parts) { out.set(x, p); p += x.length; }
   return out.subarray(0, Math.min(e[1], out.length));
  };
  return { read, names: () => Array.from(entries.keys()) };
 }

 root.WCfb = { open };
})(typeof window !== 'undefined' ? window : globalThis);
