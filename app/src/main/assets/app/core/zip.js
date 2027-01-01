// ZIP reader/writer shared by the PC (WebView2) and Android (WebView) builds.
// Uses the platform's DecompressionStream/CompressionStream('deflate-raw').
(function (root) {
 'use strict';

 const MAX_ENTRIES = 6000;
 const MAX_TOTAL = 400 * 1024 * 1024; // uncompressed bytes we are willing to inflate
 const enc = new TextEncoder();
 const dec = new TextDecoder('utf-8');

 const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
   let c = n;
   for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
   t[n] = c >>> 0;
  }
  return t;
 })();

 function crc32(u8) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
 }

 async function pipe(u8, stream) {
  const out = new Response(new Blob([u8]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
 }
 const inflateRaw = u8 => pipe(u8, new DecompressionStream('deflate-raw'));
 const deflateRaw = u8 => pipe(u8, new CompressionStream('deflate-raw'));
 const inflate = u8 => pipe(u8, new DecompressionStream('deflate'));

 function toU8(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (typeof data === 'string') return enc.encode(data);
  throw new Error(WT('지원하지 않는 데이터 형식입니다.'));
 }

 function isZip(u8) {
  return u8 && u8.length > 4 && u8[0] === 0x50 && u8[1] === 0x4B && (u8[2] === 3 || u8[2] === 5) ;
 }

 // Returns { names:[], has(name), bytes(name), text(name) } — lookups are case-insensitive fallback.
 function readZip(input) {
  const u8 = toU8(input);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
   if (dv.getUint32(i, true) === 0x06054B50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error(WT('ZIP 구조가 손상되었습니다.'));
  let count = dv.getUint16(eocd + 10, true);
  let cdOffset = dv.getUint32(eocd + 16, true);
  // ZIP64 locator
  if ((count === 0xFFFF || cdOffset === 0xFFFFFFFF) && eocd >= 20 && dv.getUint32(eocd - 20, true) === 0x07064B50) {
   const z64 = Number(dv.getBigUint64(eocd - 12, true));
   if (dv.getUint32(z64, true) === 0x06064B50) {
    count = Number(dv.getBigUint64(z64 + 32, true));
    cdOffset = Number(dv.getBigUint64(z64 + 48, true));
   }
  }
  if (count > MAX_ENTRIES) throw new Error(WT('ZIP 항목이 너무 많습니다.'));
  const entries = new Map();
  const lower = new Map();
  let p = cdOffset, total = 0;
  for (let i = 0; i < count; i++) {
   if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014B50) break;
   const flags = dv.getUint16(p + 8, true);
   const method = dv.getUint16(p + 10, true);
   let csize = dv.getUint32(p + 20, true);
   let usize = dv.getUint32(p + 24, true);
   const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
   let local = dv.getUint32(p + 42, true);
   const nameBytes = u8.subarray(p + 46, p + 46 + nlen);
   const name = (flags & 0x800) ? dec.decode(nameBytes) : decodeName(nameBytes);
   // ZIP64 extra field
   let x = p + 46 + nlen; const xe = x + xlen;
   while (x + 4 <= xe) {
    const id = dv.getUint16(x, true), sz = dv.getUint16(x + 2, true);
    if (id === 1) {
     let q = x + 4;
     if (usize === 0xFFFFFFFF) { usize = Number(dv.getBigUint64(q, true)); q += 8; }
     if (csize === 0xFFFFFFFF) { csize = Number(dv.getBigUint64(q, true)); q += 8; }
     if (local === 0xFFFFFFFF) { local = Number(dv.getBigUint64(q, true)); }
    }
    x += 4 + sz;
   }
   total += usize;
   if (total > MAX_TOTAL) throw new Error(WT('압축 해제 크기가 너무 큽니다.'));
   if (!name.endsWith('/')) {
    const e = { name, method, csize, usize, local, encrypted: !!(flags & 1) };
    entries.set(name, e);
    lower.set(name.toLowerCase().replace(/\\/g, '/'), e);
   }
   p += 46 + nlen + xlen + clen;
  }
  const find = name => entries.get(name) || lower.get(String(name).toLowerCase().replace(/^\//, ''));
  async function bytes(name) {
   const e = find(name);
   if (!e) return null;
   if (e.encrypted) throw new Error(WT('암호가 걸린 파일은 열 수 없습니다.'));
   const lp = e.local;
   if (dv.getUint32(lp, true) !== 0x04034B50) throw new Error(WT('ZIP 항목이 손상되었습니다: {0}', e.name));
   const start = lp + 30 + dv.getUint16(lp + 26, true) + dv.getUint16(lp + 28, true);
   const raw = u8.subarray(start, start + e.csize);
   if (e.method === 0) return raw.slice();
   if (e.method === 8) {
    const out = await inflateRaw(raw);
    return out;
   }
   throw new Error(WT('지원하지 않는 압축 방식입니다 ({0}).', e.method));
  }
  async function text(name) {
   const b = await bytes(name);
   return b == null ? null : decodeText(b);
  }
  return { names: Array.from(entries.keys()), has: n => !!find(n), bytes, text, entry: find };
 }

 function decodeName(b) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (_) {}
  try { return new TextDecoder('euc-kr').decode(b); } catch (_) {}
  return String.fromCharCode.apply(null, b);
 }

 function decodeText(b) {
  if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
  if (b.length >= 3 && b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return dec.decode(b.subarray(3));
  return dec.decode(b);
 }

 function dosTime(d) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
 }

 // entries: [{ name, data: string|Uint8Array, store?: boolean }]
 async function writeZip(list) {
  const now = dosTime(new Date());
  const parts = [], central = [];
  let offset = 0;
  for (const item of list) {
   const name = enc.encode(item.name);
   const raw = toU8(item.data);
   const crc = crc32(raw);
   let method = 8, body;
   if (item.store || raw.length < 64) { method = 0; body = raw; }
   else {
    body = await deflateRaw(raw);
    if (body.length >= raw.length) { method = 0; body = raw; }
   }
   const lh = new Uint8Array(30 + name.length);
   const lv = new DataView(lh.buffer);
   lv.setUint32(0, 0x04034B50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x800, true);
   lv.setUint16(8, method, true); lv.setUint16(10, now.time, true); lv.setUint16(12, now.date, true);
   lv.setUint32(14, crc, true); lv.setUint32(18, body.length, true); lv.setUint32(22, raw.length, true);
   lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true);
   lh.set(name, 30);
   const ch = new Uint8Array(46 + name.length);
   const cv = new DataView(ch.buffer);
   cv.setUint32(0, 0x02014B50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x800, true);
   cv.setUint16(10, method, true); cv.setUint16(12, now.time, true); cv.setUint16(14, now.date, true);
   cv.setUint32(16, crc, true); cv.setUint32(20, body.length, true); cv.setUint32(24, raw.length, true);
   cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true);
   ch.set(name, 46);
   parts.push(lh, body); central.push(ch);
   offset += lh.length + body.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054B50, true); ev.setUint16(8, list.length, true); ev.setUint16(10, list.length, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let q = 0;
  for (const part of parts.concat(central, [end])) { out.set(part, q); q += part.length; }
  return out;
 }

 function b64encode(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
 }
 function b64decode(s) {
  const bin = atob(String(s || '').replace(/^data:[^,]*,/, ''));
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
 }

 root.WZip = { readZip, writeZip, isZip, crc32, inflateRaw, deflateRaw, inflate, decodeText, toU8, b64encode, b64decode };
})(typeof window !== 'undefined' ? window : globalThis);
