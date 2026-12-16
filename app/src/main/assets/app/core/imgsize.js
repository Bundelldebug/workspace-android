// Reads pixel dimensions from PNG/JPEG/GIF/BMP/WebP headers.
(function (root) {
 'use strict';
 function imageSize(b) {
  try {
   if (!b || b.length < 24) return null;
   const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
   if (b[0] === 0x89 && b[1] === 0x50) return { w: dv.getUint32(16), h: dv.getUint32(20) };
   if (b[0] === 0x47 && b[1] === 0x49) return { w: dv.getUint16(6, true), h: dv.getUint16(8, true) };
   if (b[0] === 0x42 && b[1] === 0x4D) return { w: Math.abs(dv.getInt32(18, true)), h: Math.abs(dv.getInt32(22, true)) };
   if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) {
    const tag = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (tag === 'VP8X') return { w: 1 + (b[24] | b[25] << 8 | b[26] << 16), h: 1 + (b[27] | b[28] << 8 | b[29] << 16) };
    if (tag === 'VP8 ') return { w: dv.getUint16(26, true) & 0x3FFF, h: dv.getUint16(28, true) & 0x3FFF };
    if (tag === 'VP8L') { const v = dv.getUint32(21, true); return { w: (v & 0x3FFF) + 1, h: ((v >> 14) & 0x3FFF) + 1 }; }
   }
   if (b[0] === 0xFF && b[1] === 0xD8) {
    let p = 2;
    while (p + 9 < b.length) {
     if (b[p] !== 0xFF) { p++; continue; }
     const m = b[p + 1];
     const len = dv.getUint16(p + 2);
     if ((m >= 0xC0 && m <= 0xC3) || (m >= 0xC5 && m <= 0xC7) || (m >= 0xC9 && m <= 0xCB) || (m >= 0xCD && m <= 0xCF)) return { w: dv.getUint16(p + 7), h: dv.getUint16(p + 5) };
     p += 2 + len;
    }
   }
  } catch (_) {}
  return null;
 }
 root.WImgSize = imageSize;
})(typeof window !== 'undefined' ? window : globalThis);
