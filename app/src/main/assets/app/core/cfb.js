// OLE compound file (CFB) reader used by HWP 5, XLS and DOC.
(function (root) {
 'use strict';
 const le16 = (b, o) => b[o] | (b[o + 1] << 8);
 const le32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) | 0;
 const u32 = (b, o) => le32(b, o) >>> 0;
 const utf16 = (b, o, n) => { let s = ''; for (let i = 0; i < n && o + i * 2 + 1 < b.length; i++) s += String.fromCharCode(le16(b, o + i * 2)); return s; };
 function open(input) {
  const d = root.WZip.toU8(input);
  if (d.length < 512 || d[0] !== 0xD0 || d[1] !== 0xCF) throw new Error(WT('OLE 복합 문서가 아닙니다.'));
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

 // OLE Compound File v3 writer (512-byte sectors + MiniStream for streams < 4096 bytes).
 // streams: [{ name: string, data: Uint8Array }]
 function write(streams) {
  const SS = 512, MSS = 64, CUTOFF = 4096;
  const FREE = 0xFFFFFFFF, EOC = 0xFFFFFFFE, FATSEC = 0xFFFFFFFD, DIFSEC = 0xFFFFFFFC, NOSTREAM = 0xFFFFFFFF;
  const dataSectors = [];
  const fat = [];
  const allocChain = (bytes, secSize) => {
   const n = Math.ceil(bytes.length / secSize);
   const start = dataSectors.length;
   for (let i = 0; i < n; i++) {
    const s = new Uint8Array(secSize);
    const slice = bytes.subarray(i * secSize, Math.min(bytes.length, (i + 1) * secSize));
    s.set(slice);
    dataSectors.push(s);
    fat.push(i + 1 < n ? start + i + 1 : EOC);
   }
   return n ? start : EOC;
  };

  // Separate mini streams (<4096) and regular streams (>=4096)
  const miniParts = [];
  const miniFat = [];
  const dirInfo = [];
  for (const st of streams) {
   const raw = root.WZip.toU8(st.data || new Uint8Array(0));
   if (raw.length < CUTOFF) {
    const nMini = Math.ceil(raw.length / MSS);
    const mStart = miniFat.length;
    for (let i = 0; i < nMini; i++) {
     const b = new Uint8Array(MSS);
     b.set(raw.subarray(i * MSS, Math.min(raw.length, (i + 1) * MSS)));
     miniParts.push(b);
     miniFat.push(i + 1 < nMini ? mStart + i + 1 : EOC);
    }
    dirInfo.push({ name: st.name, type: 2, start: nMini ? mStart : EOC, size: raw.length });
   } else {
    const start = allocChain(raw, SS);
    dirInfo.push({ name: st.name, type: 2, start, size: raw.length });
   }
  }

  // MiniStream container & MiniFAT in regular sectors
  let miniStreamStart = EOC, miniStreamSize = miniParts.length * MSS;
  if (miniParts.length) {
   const ms = new Uint8Array(miniStreamSize);
   for (let i = 0; i < miniParts.length; i++) ms.set(miniParts[i], i * MSS);
   miniStreamStart = allocChain(ms, SS);
  }
  let miniFatStart = EOC, miniFatSecs = 0;
  if (miniFat.length) {
   const mfBytes = new Uint8Array(Math.ceil(miniFat.length / 128) * SS);
   const mfv = new DataView(mfBytes.buffer);
   for (let i = 0; i < miniFat.length; i++) mfv.setUint32(i * 4, miniFat[i] >>> 0, true);
   for (let i = miniFat.length; i < mfBytes.length / 4; i++) mfv.setUint32(i * 4, FREE, true);
   miniFatStart = allocChain(mfBytes, SS);
   miniFatSecs = mfBytes.length / SS;
  }

  // Directory entries (Root + streams, balanced-ish binary tree via sorted indices)
  const dirEntries = [{ name: 'Root Entry', type: 5, start: miniStreamStart, size: miniStreamSize, child: dirInfo.length ? 1 : NOSTREAM, left: NOSTREAM, right: NOSTREAM }];
  const sorted = dirInfo.map((d, i) => ({ d, id: i + 1 })).sort((a, b) => a.d.name.length - b.d.name.length || (a.d.name.toUpperCase() < b.d.name.toUpperCase() ? -1 : a.d.name.toUpperCase() > b.d.name.toUpperCase() ? 1 : 0));
  const nodeMeta = new Map();
  const buildTree = (lo, hi) => {
   if (lo > hi) return NOSTREAM;
   const mid = (lo + hi) >> 1;
   const cur = sorted[mid];
   nodeMeta.set(cur.id, { left: buildTree(lo, mid - 1), right: buildTree(mid + 1, hi) });
   return cur.id;
  };
  dirEntries[0].child = sorted.length ? buildTree(0, sorted.length - 1) : NOSTREAM;
  dirInfo.forEach((d, i) => {
   const m = nodeMeta.get(i + 1) || { left: NOSTREAM, right: NOSTREAM };
   dirEntries.push({ name: d.name, type: 2, start: d.start, size: d.size, child: NOSTREAM, left: m.left, right: m.right });
  });
  const dirBytes = new Uint8Array(Math.ceil(dirEntries.length / 4) * SS);
  const dvDir = new DataView(dirBytes.buffer);
  dirEntries.forEach((e, idx) => {
   const o = idx * 128;
   for (let i = 0; i < Math.min(31, e.name.length); i++) dvDir.setUint16(o + i * 2, e.name.charCodeAt(i), true);
   dvDir.setUint16(o + 64, (Math.min(31, e.name.length) + 1) * 2, true);
   dirBytes[o + 66] = e.type;
   dirBytes[o + 67] = 1; // black node
   dvDir.setUint32(o + 68, e.left >>> 0, true);
   dvDir.setUint32(o + 72, e.right >>> 0, true);
   dvDir.setUint32(o + 76, e.child >>> 0, true);
   dvDir.setUint32(o + 116, e.start >>> 0, true);
   dvDir.setUint32(o + 120, e.size >>> 0, true);
  });
  const dirStart = allocChain(dirBytes, SS);

  // Allocate FAT sectors (iteratively until fixed point) and optional DIFAT sectors
  let nFat = Math.max(1, Math.ceil((fat.length + 1) / 128));
  let nDif = 0;
  for (let pass = 0; pass < 8; pass++) {
   const needDif = nFat > 109 ? Math.ceil((nFat - 109) / 127) : 0;
   const nextFat = Math.ceil((fat.length + nFat + needDif) / 128);
   if (nextFat === nFat && needDif === nDif) break;
   nFat = nextFat; nDif = needDif;
  }
  const fatSecIds = [];
  for (let i = 0; i < nFat; i++) { fatSecIds.push(dataSectors.length); dataSectors.push(new Uint8Array(SS)); fat.push(FATSEC); }
  const difSecIds = [];
  for (let i = 0; i < nDif; i++) { difSecIds.push(dataSectors.length); dataSectors.push(new Uint8Array(SS)); fat.push(DIFSEC); }

  // Write FAT tables
  const fatEntries = nFat * 128;
  for (let i = 0; i < nFat; i++) {
   const v = new DataView(dataSectors[fatSecIds[i]].buffer);
   for (let j = 0; j < 128; j++) {
    const idx = i * 128 + j;
    v.setUint32(j * 4, (idx < fat.length ? fat[idx] : FREE) >>> 0, true);
   }
  }
  // Write DIFAT chain
  let difFirst = EOC;
  if (nDif > 0) {
   difFirst = difSecIds[0];
   for (let i = 0; i < nDif; i++) {
    const v = new DataView(dataSectors[difSecIds[i]].buffer);
    for (let j = 0; j < 127; j++) {
     const fi = 109 + i * 127 + j;
     v.setUint32(j * 4, (fi < fatSecIds.length ? fatSecIds[fi] : FREE) >>> 0, true);
    }
    v.setUint32(508, (i + 1 < nDif ? difSecIds[i + 1] : EOC) >>> 0, true);
   }
  }

  // Build header
  const header = new Uint8Array(SS);
  header.set([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1], 0);
  const hv = new DataView(header.buffer);
  hv.setUint16(24, 0x003E, true); // minor version
  hv.setUint16(26, 0x0003, true); // major version 3
  hv.setUint16(28, 0xFFFE, true); // little-endian
  hv.setUint16(30, 9, true);      // 512 byte sectors
  hv.setUint16(32, 6, true);      // 64 byte mini sectors
  hv.setUint32(44, nFat, true);
  hv.setUint32(48, dirStart >>> 0, true);
  hv.setUint32(56, CUTOFF, true);
  hv.setUint32(60, miniFatStart >>> 0, true);
  hv.setUint32(64, miniFatSecs, true);
  hv.setUint32(68, difFirst >>> 0, true);
  hv.setUint32(72, nDif, true);
  for (let i = 0; i < 109; i++) hv.setUint32(76 + i * 4, (i < fatSecIds.length ? fatSecIds[i] : FREE) >>> 0, true);

  const out = new Uint8Array((1 + dataSectors.length) * SS);
  out.set(header, 0);
  for (let i = 0; i < dataSectors.length; i++) out.set(dataSectors[i], (i + 1) * SS);
  void fatEntries;
  return out;
 }

 root.WCfb = { open, write };
})(typeof window !== 'undefined' ? window : globalThis);
