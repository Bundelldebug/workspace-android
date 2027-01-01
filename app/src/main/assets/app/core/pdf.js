// Pure-JS PDF helper: text extraction (for search/copy) and JPEG-backed PDF builder (for reorder/rotate/delete/merge/split/annotate save).
// Zero external dependencies, CSP-safe.
(function (root) {
 'use strict';
 const enc = new TextEncoder();
 const decLatin = new TextDecoder('latin1');

 function unescapePdfStr(s) {
  return s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, k) => {
   if (/^[0-7]{1,3}$/.test(k)) return String.fromCharCode(parseInt(k, 8));
   return { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' }[k] || k;
  });
 }

 async function inflateRawOrZlib(u8) {
  if (typeof DecompressionStream === 'undefined') return null;
  for (const fmt of ['deflate', 'deflate-raw']) {
   try {
    const ds = new DecompressionStream(fmt);
    const w = ds.writable.getWriter();
    w.write(u8); w.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
   } catch (_) { /* try next */ }
  }
  return null;
 }

 function extractTextFromStream(str) {
  const out = [];
  // Match (...) Tj
  const re1 = /\(([^\\()]*(?:\\.[^\\()]*)*)\)\s*Tj/g;
  let m;
  while ((m = re1.exec(str))) out.push(unescapePdfStr(m[1]));
  // Match [(...) -10 (...)] TJ
  const re2 = /\[([\s\S]*?)\]\s*TJ/g;
  while ((m = re2.exec(str))) {
   const parts = [];
   const inner = /\(([^\\()]*(?:\\.[^\\()]*)*)\)/g;
   let k;
   while ((k = inner.exec(m[1]))) parts.push(unescapePdfStr(k[1]));
   if (parts.length) out.push(parts.join(''));
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
 }

 async function extractPagesText(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const raw = decLatin.decode(u8);
  const texts = [];
  const re = /stream\r?\n/g;
  let m;
  while ((m = re.exec(raw))) {
   const start = m.index + m[0].length;
   const end = raw.indexOf('endstream', start);
   if (end < 0) break;
   let streamEnd = end;
   if (raw[streamEnd - 1] === '\n') streamEnd--;
   if (raw[streamEnd - 1] === '\r') streamEnd--;
   const hdr = raw.slice(Math.max(0, m.index - 220), m.index);
   const slice = u8.slice(start, streamEnd);
   let s = '';
   if (/\/FlateDecode\b/.test(hdr)) {
    const inf = await inflateRawOrZlib(slice);
    if (inf) s = decLatin.decode(inf);
   } else if (slice.length < 250000) {
    s = decLatin.decode(slice);
   }
   if (s && (s.includes('Tj') || s.includes('TJ'))) {
    const t = extractTextFromStream(s);
    if (t) texts.push(t);
   }
  }
  return texts;
 }

 function parseRange(spec, max) {
  const set = new Set();
  String(spec || '').split(',').forEach(part => {
   const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
   if (!m) return;
   const a = Math.max(1, Math.min(max, +m[1]));
   const b = m[2] ? Math.max(1, Math.min(max, +m[2])) : a;
   for (let i = Math.min(a, b); i <= Math.max(a, b); i++) set.add(i - 1);
  });
  return Array.from(set).sort((x, y) => x - y);
 }

 // Build a valid PDF 1.4 from [{ jpeg: Uint8Array, w: px, h: px, pw: pt, ph: pt }]
 function buildPdfFromPages(pages) {
  const chunks = [];
  let pos = 0;
  const push = data => {
   const u8 = typeof data === 'string' ? enc.encode(data) : data;
   chunks.push(u8); pos += u8.length;
  };
  const offsets = [0];
  const obj = (n, body, bin) => {
   offsets[n] = pos;
   push(n + ' 0 obj\n' + body);
   if (bin) { push(bin); push('\nendstream\nendobj\n'); }
   else push('\nendobj\n');
  };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  // 1: Catalog, 2: Pages
  const pageIds = [];
  let nextId = 3;
  const prepared = pages.map(p => {
   const imgId = nextId++, contentId = nextId++, pageId = nextId++;
   pageIds.push(pageId);
   return { p, imgId, contentId, pageId };
  });
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Count ' + pageIds.length + ' /Kids [' + pageIds.map(i => i + ' 0 R').join(' ') + '] >>');
  for (const x of prepared) {
   const pw = +(x.p.pw || root.WPaper.PT.A4.w).toFixed(2), ph = +(x.p.ph || root.WPaper.PT.A4.h).toFixed(2);
   const iw = Math.max(1, Math.round(x.p.w)), ih = Math.max(1, Math.round(x.p.h));
   const jpg = x.p.jpeg;
   obj(x.imgId, `<< /Type /XObject /Subtype /Image /Width ${iw} /Height ${ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg);
   const content = `q\n${pw} 0 0 ${ph} 0 0 cm\n/Im0 Do\nQ\n`;
   obj(x.contentId, `<< /Length ${content.length} >>\nstream\n${content}endstream`);
   obj(x.pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${x.imgId} 0 R >> >> /Contents ${x.contentId} 0 R >>`);
  }
  const xrefPos = pos;
  const count = nextId;
  let xref = 'xref\n0 ' + count + '\n0000000000 65535 f \n';
  for (let i = 1; i < count; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  push(xref);
  push('trailer\n<< /Size ' + count + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF');
  const out = new Uint8Array(pos);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
 }

 function b64ToBytes(b64) {
  const bin = atob(b64.replace(/^data:[^;]+;base64,/, ''));
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
 }

 root.WPdf = { extractPagesText, parseRange, buildPdfFromPages, b64ToBytes };
})(typeof window !== 'undefined' ? window : globalThis);
