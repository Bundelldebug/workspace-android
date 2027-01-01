// HWP 5.0 (binary, OLE compound file) reader → neutral rich-text blocks.
(function (root) {
 'use strict';
 const F = () => root.WFlow;
 const le16 = (b, o) => b[o] | (b[o + 1] << 8);
 const le32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) | 0;
 const u32 = (b, o) => le32(b, o) >>> 0;
 const utf16 = (b, o, n) => { let s = ''; for (let i = 0; i < n && o + i * 2 + 1 < b.length; i++) s += String.fromCharCode(le16(b, o + i * 2)); return s; };

 async function inflateSafe(data) {
  try { return await root.WZip.inflateRaw(data); }
  catch (_) {
   // trailing bytes after the deflate stream make the platform decoder throw — retry with a streaming reader
   const ds = new DecompressionStream('deflate-raw');
   const writer = ds.writable.getWriter();
   writer.write(data).catch(() => {}); writer.close().catch(() => {}); // the reader below meets the same error
   const reader = ds.readable.getReader(); const parts = []; let total = 0;
   while (true) { let r; try { r = await reader.read(); } catch (e) { break; } if (r.done) break; parts.push(r.value); total += r.value.length; }
   if (!total && data.length) throw new Error(WT('문서의 압축된 부분을 풀지 못했습니다. 파일이 손상된 것 같습니다.'));
   const out = new Uint8Array(total); let p = 0; for (const x of parts) { out.set(x, p); p += x.length; }
   return out;
  }
 }

 function records(raw) {
  const out = [];
  let p = 0;
  while (p + 4 <= raw.length) {
   const h = u32(raw, p); p += 4;
   const tag = h & 0x3FF, level = (h >>> 10) & 0x3FF;
   let size = h >>> 20;
   if (size === 0xFFF) { if (p + 4 > raw.length) break; size = u32(raw, p); p += 4; }
   if (p + size > raw.length) break;
   out.push({ tag, level, data: raw.subarray(p, p + size) });
   p += size;
  }
  return out;
 }

 const colorRef = (c, skipWhite, skipBlack) => {
  if (c === -1) return null;
  const r = c & 0xFF, g = (c >>> 8) & 0xFF, b = (c >>> 16) & 0xFF;
  if (skipWhite && r >= 252 && g >= 252 && b >= 252) return null;
  if (skipBlack && r <= 8 && g <= 8 && b <= 8) return null;
  return [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
 };
 function mime(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0xFF && b[1] === 0xD8) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
  if (b[0] === 0x42 && b[1] === 0x4D) return 'image/bmp';
  return null;
 }

 function docInfo(recs) {
  const info = { bins: [], borderFills: [], chars: [], paras: [], styles: [], fonts: [], counts: [] };
  for (const r of recs) {
   const d = r.data;
   if (r.tag === 0x11) { for (let i = 0; i + 4 <= d.length; i += 4) info.counts.push(le32(d, i)); }
   else if (r.tag === 0x12 && d.length >= 6) {
    const type = le16(d, 0) & 0x0F;
    if (type === 1 || type === 2) { const id = le16(d, 2); const el = le16(d, 4); const ext = el > 0 && 6 + el * 2 <= d.length ? utf16(d, 6, el).toLowerCase() : ''; info.bins.push('BinData/BIN' + id.toString(16).toUpperCase().padStart(4, '0') + (ext ? '.' + ext : '')); }
    else info.bins.push('');
   } else if (r.tag === 0x13 && d.length >= 3) {
    const n = le16(d, 1); info.fonts.push(utf16(d, 3, n));
   } else if (r.tag === 0x14 && d.length >= 26) {
    let vis = 0, bc = null;
    for (let i = 0; i < 4; i++) if (d[2 + i]) { vis++; if (!bc && 10 + i * 4 + 4 <= d.length) bc = colorRef(le32(d, 10 + i * 4)); }
    const bf = { border: vis > 0 };
    if (d.length >= 44 && (le32(d, 32) & 1)) bf.bg = colorRef(le32(d, 36), true, true);
    info.borderFills.push(bf);
   } else if (r.tag === 0x15 && d.length >= 56) {
    const attr = le32(d, 46);
    const cs = { size: Math.max(6, Math.min(96, le32(d, 42) / 100)), i: !!(attr & 1), b: !!(attr & 2), u: ((attr >>> 2) & 3) !== 0, s: ((attr >>> 18) & 7) !== 0, color: colorRef(le32(d, 52), false, true), face: le16(d, 0) };
    if ((attr >>> 15) & 1) cs.sup = true; else if ((attr >>> 16) & 1) cs.sub = true;
    if (d.length >= 64) { const sh = le32(d, 60); if (sh !== -1 && sh !== 0 && (sh & 0xFFFFFF) !== 0xFFFFFF) cs.bg = colorRef(sh, true, true); }
    info.chars.push(cs);
   } else if (r.tag === 0x19 && d.length >= 4) {
    const al = (le32(d, 0) >>> 2) & 7;
    const ps = { align: al === 1 ? 'left' : al === 2 ? 'right' : al === 3 ? 'center' : 'justify' };
    if (d.length >= 24) { const ml = le32(d, 4) / 200; if (ml > 0) ps.indent = ml; const ind = le32(d, 12) / 200; if (ind) ps.first = ind; }
    info.paras.push(ps);
   } else if (r.tag === 0x1A && d.length >= 2) {
    const n = le16(d, 0); const name = utf16(d, 2, n);
    const m = /개요\s*(\d)|heading\s*(\d)|제목\s*(\d)/i.exec(name);
    info.styles.push({ name, heading: m ? Math.min(6, +(m[1] || m[2] || m[3])) : 0 });
   }
  }
  const hangulFonts = info.counts.length > 1 ? info.counts[1] : 0;
  info.hangul = info.fonts.slice(0, hangulFonts || info.fonts.length);
  return info;
 }

 // ---- AES-128 decrypt (distribution documents only) ----
 const AES = (() => {
  const S = new Uint8Array(256), Si = new Uint8Array(256);
  let p = 1, q = 1;
  do { p = p ^ ((p << 1) & 0xFF) ^ (p & 0x80 ? 0x1B : 0); q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xFF; if (q & 0x80) q ^= 0x09; const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4)); S[p] = (x ^ 0x63) & 0xFF; Si[S[p]] = p; } while (p !== 1);
  S[0] = 0x63; Si[0x63] = 0;
  const mul = (a, b) => { let r = 0; while (b) { if (b & 1) r ^= a; a = (a << 1) ^ (a & 0x80 ? 0x11B : 0); b >>= 1; } return r & 0xFF; };
  function expand(key) {
   const w = new Uint8Array(176); w.set(key); let rcon = 1;
   for (let i = 16; i < 176; i += 4) {
    let t = w.slice(i - 4, i);
    if (i % 16 === 0) { t = new Uint8Array([S[t[1]] ^ rcon, S[t[2]], S[t[3]], S[t[0]]]); rcon = mul(rcon, 2); }
    for (let k = 0; k < 4; k++) w[i + k] = w[i - 16 + k] ^ t[k];
   }
   return w;
  }
  function decryptBlock(b, w) {
   const s = new Uint8Array(16);
   for (let i = 0; i < 16; i++) s[i] = b[i] ^ w[160 + i];
   for (let round = 9; round >= 0; round--) {
    const t = new Uint8Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) t[((c + r) % 4) * 4 + r] = Si[s[c * 4 + r]];
    for (let i = 0; i < 16; i++) t[i] ^= w[round * 16 + i];
    if (round > 0) for (let c = 0; c < 4; c++) { const a = t.slice(c * 4, c * 4 + 4); for (let r = 0; r < 4; r++) t[c * 4 + r] = mul(a[r], 14) ^ mul(a[(r + 1) % 4], 11) ^ mul(a[(r + 2) % 4], 13) ^ mul(a[(r + 3) % 4], 9); }
    s.set(t);
   }
   return s;
  }
  return { decrypt(data, key) { const w = expand(key); const out = new Uint8Array(data.length); for (let i = 0; i + 16 <= data.length; i += 16) out.set(decryptBlock(data.subarray(i, i + 16), w), i); return out; } };
 })();

 async function decryptViewText(raw, compressed) {
  if (!raw || raw.length < 260) return null;
  const h = u32(raw, 0); const tag = h & 0x3FF; let size = h >>> 20, off = 4;
  if (size === 0xFFF) { size = u32(raw, 4); off = 8; }
  if (tag !== 0x1C || size < 256 || off + size > raw.length) return null;
  const block = raw.slice(off, off + 256);
  let seed = le32(block, 0);
  const rand = () => { seed = (Math.imul(seed, 214013) + 2531011) | 0; return (seed >>> 16) & 0x7FFF; };
  const idx = (seed & 0x0F) + 4;
  let c = 0, val = 0;
  for (let i = 0; i < 256; i++) { if (c === 0) { val = rand() & 0xFF; c = (rand() & 0x0F) + 1; } if (i >= 4) block[i] ^= val; c--; }
  const key = block.slice(idx, idx + 16);
  const start = off + size, len = Math.floor((raw.length - start) / 16) * 16;
  if (len <= 0) return null;
  const dec = AES.decrypt(raw.subarray(start, start + len), key);
  return compressed ? inflateSafe(dec) : dec;
 }

 // ---------- body ----------
 function paraRuns(text, cs, info) {
  const runs = [];
  if (!text || text.length < 2) return runs;
  const shapes = [];
  if (cs) for (let p = 0; p + 8 <= cs.length; p += 8) shapes.push([u32(cs, p), u32(cs, p + 4)]);
  let si = 0, pos = 0, buf = '', cur = null;
  const flush = () => { if (!buf) return; const r = { text: buf }; if (cur) { for (const k of ['b', 'i', 'u', 's', 'color', 'bg', 'sup', 'sub']) if (cur[k]) r[k] = cur[k]; if (cur.size && Math.abs(cur.size - 10) > 0.1) r.size = cur.size; const face = info.hangul[cur.face]; if (face && !/^(함초롬바탕|함초롬돋움|바탕|굴림)$/.test(face)) r.font = face; } runs.push(r); buf = ''; };
  for (let p = 0; p + 1 < text.length;) {
   while (si + 1 < shapes.length && shapes[si + 1][0] <= pos) si++;
   const want = shapes.length && shapes[si] ? info.chars[shapes[si][1]] || null : null;
   if (want !== cur) { flush(); cur = want; }
   const ch = le16(text, p);
   if (ch >= 32) { buf += String.fromCharCode(ch); p += 2; pos++; }
   else if (ch === 9) { flush(); runs.push({ tab: true }); p += 16; pos += 8; }
   else if (ch === 10) { flush(); runs.push({ br: true }); p += 2; pos++; }
   else if (ch === 13 || ch === 0) { p += 2; pos++; }
   else if (ch === 24) { buf += '-'; p += 2; pos++; }
   else if (ch === 30 || ch === 31) { buf += ' '; p += 2; pos++; }
   else if (ch < 24) { p += 16; pos += 8; }
   else { p += 2; pos++; }
  }
  flush();
  return runs;
 }

 function renderRange(recs, start, end, base, info, out) {
  end = Math.min(end, recs.length);
  let i = start;
  while (i < end) {
   const r = recs[i];
   if (r.level < base) break;
   if (r.tag === 0x42 && r.level === base) {
    const psId = r.data.length >= 10 ? le16(r.data, 8) : -1;
    const styleId = r.data.length >= 11 ? r.data[10] : -1;
    if (r.data.length >= 13 && (r.data[12] & 4) && out.length) out.push({ type: 'pagebreak' });
    let next = i + 1;
    while (next < end && recs[next].level > base) next++;
    let text = null, cs = null;
    const children = [];
    let j = i + 1;
    while (j < next) {
     const c = recs[j];
     if (c.level === base + 1) {
      if (c.tag === 0x43) { text = c.data; j++; }
      else if (c.tag === 0x44) { cs = c.data; j++; }
      else if (c.tag === 0x47 && c.data.length >= 4) {
       let ce = j + 1;
       while (ce < next && recs[ce].level > c.level) ce++;
       const id = String.fromCharCode(c.data[3], c.data[2], c.data[1], c.data[0]);
       if (id === 'tbl ') table(recs, j, ce, c.level, info, children);
       else if (id === 'gso ') gso(recs, j, ce, info, children);
       j = ce;
      } else j++;
     } else j++;
    }
    const ps = Object.assign({}, info.paras[psId] || {});
    if (ps.align === 'justify' || ps.align === 'left') delete ps.align;
    const st = info.styles[styleId];
    if (st && st.heading) ps.heading = st.heading;
    const runs = paraRuns(text, cs, info);
    if (runs.length || !children.length) out.push({ type: 'p', ps, runs });
    out.push(...children);
    i = next;
   } else i++;
  }
  return i;
 }

 function cellOffset(d, rows, cols) {
  if (!d || d.length < 32) return -1;
  const mr = rows || 500, mc = cols || 200;
  for (const c of [8, 6]) {
   if (c + 26 > d.length) continue;
   const col = le16(d, c), row = le16(d, c + 2), cs = le16(d, c + 4), rs = le16(d, c + 6), w = u32(d, c + 8);
   if (col < mc && row < mr && cs >= 1 && cs <= mc && rs >= 1 && rs <= mr && w > 0 && w < 200000) return c;
  }
  return d.length >= 34 ? 8 : 6;
 }
 function table(recs, start, end, ctrlLevel, info, out) {
  let rows = 0, cols = 0;
  const cells = [];
  const lvl = ctrlLevel + 1;
  let i = start + 1;
  while (i < end) {
   const r = recs[i];
   if (r.tag === 0x4D && r.level === lvl && r.data.length >= 8) { rows = le16(r.data, 4); cols = le16(r.data, 6); i++; }
   else if (r.tag === 0x48 && r.level === lvl) {
    const off = cellOffset(r.data, rows, cols);
    const cell = { col: 0, row: 0, colspan: 1, rowspan: 1, w: 0, bf: 0 };
    if (off > 0) { cell.col = le16(r.data, off); cell.row = le16(r.data, off + 2); cell.colspan = Math.max(1, le16(r.data, off + 4)); cell.rowspan = Math.max(1, le16(r.data, off + 6)); cell.w = u32(r.data, off + 8); if (off + 26 <= r.data.length) cell.bf = le16(r.data, off + 24); }
    // a cell's paragraphs sit at the same level as its LIST_HEADER, up to the next cell
    let ce = i + 1;
    while (ce < end && recs[ce].level >= lvl && !(recs[ce].level === lvl && recs[ce].tag === 0x48)) ce++;
    const blocks = [];
    renderRange(recs, i + 1, ce, lvl, info, blocks);
    cell.blocks = blocks.length ? blocks : [{ type: 'p', ps: {}, runs: [] }];
    cells.push(cell);
    i = ce;
   } else i++;
  }
  if (!cells.length) return;
  const byRow = new Map();
  let borderless = true;
  for (const c of cells) { if (!byRow.has(c.row)) byRow.set(c.row, []); byRow.get(c.row).push(c); const bf = info.borderFills[c.bf - 1]; if (!bf || bf.border) borderless = false; }
  const outRows = Array.from(byRow.keys()).sort((a, b) => a - b).map(rr => byRow.get(rr).sort((a, b) => a.col - b.col).map(c => {
   const bf = info.borderFills[c.bf - 1];
   return { colspan: c.colspan, rowspan: c.rowspan, bg: bf && bf.bg || null, w: c.w ? c.w / 100 : null, blocks: c.blocks };
  }));
  out.push({ type: 'table', rows: outRows, bordered: !borderless });
 }
 function gso(recs, start, end, info, out) {
  let i = start + 1;
  while (i < end) {
   const r = recs[i];
   if (r.tag === 0x55) {
    const id = picBin(r.data, info);
    if (id > 0) out.push({ type: 'p', ps: { align: 'center' }, runs: [{ image: imgOf(id, info) }] });
    i++;
   } else if (r.tag === 0x48) {
    let be = i + 1;
    while (be < end && recs[be].level >= r.level && !(recs[be].level === r.level && recs[be].tag !== 0x42 && recs[be].tag !== 0x43 && recs[be].tag !== 0x44 && recs[be].tag !== 0x45 && recs[be].tag !== 0x47)) be++;
    const inner = [];
    renderRange(recs, i + 1, be, r.level, info, inner);
    if (inner.length) out.push({ type: 'table', bordered: true, rows: [[{ colspan: 1, rowspan: 1, blocks: inner }]] });
    i = be;
   } else i++;
  }
 }
 function picBin(d, info) {
  if (!d || d.length < 73) return -1;
  for (const off of [71, 67, 73, 69]) if (off + 2 <= d.length) { const id = le16(d, off); if (id >= 1 && info.images[id]) return id; }
  for (let off = 64; off + 2 <= Math.min(d.length, 84); off++) { const id = le16(d, off); if (id >= 1 && info.images[id]) return id; }
  return -1;
 }
 function imgOf(id, info) { info.used.add(id); return { src: info.images[id], w: 0, h: 0 }; }

 async function read(bytes) {
  const d = root.WZip.toU8(bytes);
  const cf = root.WCfb.open(d);
  const fh = cf.read('FileHeader');
  if (!fh || fh.length < 40) throw new Error(WT('HWP 헤더를 읽을 수 없습니다.'));
  const sig = String.fromCharCode.apply(null, fh.subarray(0, 17));
  if (!/HWP Document File/.test(sig)) throw new Error(WT('HWP 5.0 문서가 아닙니다. (HWP 3.x 이전 형식은 지원하지 않습니다)'));
  const flags = u32(fh, 36);
  const compressed = !!(flags & 1);
  if (flags & 2) throw new Error(WT('암호가 설정된 HWP 문서는 열 수 없습니다.'));
  const distribution = !!(flags & 4);
  const di = cf.read('DocInfo');
  // what could not be read is told to the user (notice), never passed over
  let broken = null; const lostPics = new Set(), part = async (raw, zipped) => { try { return zipped ? await inflateSafe(raw) : raw; } catch (e) { broken = e; return null; } };
  const head = di && await part(di, compressed), info = docInfo(head ? records(head) : []);
  info.images = {}; info.used = new Set();
  let budget = 48 * 1024 * 1024;
  const loadImg = async (id, name) => {
   if (info.images[id]) return;
   let raw = cf.read(name);
   if (!raw || !raw.length) return;
   if (!mime(raw) && compressed) raw = await inflateSafe(raw).catch(() => raw);
   const m = mime(raw);
   if (!m || raw.length > budget) { lostPics.add(id); return; }
   budget -= raw.length;
   info.images[id] = 'data:' + m + ';base64,' + root.WZip.b64encode(raw);
  };
  for (let k = 0; k < info.bins.length; k++) if (info.bins[k]) await loadImg(k + 1, info.bins[k]);
  for (const n of cf.names()) { const m = /^bindata\/bin([0-9a-f]{4})/i.exec(n); if (m) await loadImg(parseInt(m[1], 16), n); }
  const blocks = [];
  for (let s = 0; s < 512; s++) {
   const raw = cf.read((distribution ? 'ViewText/Section' : 'BodyText/Section') + s);
   if (!raw) break;
   if (s > 0 && blocks.length) blocks.push({ type: 'pagebreak' });
   const sec = distribution ? await decryptViewText(raw, compressed) : await part(raw, compressed);
   if (sec && sec.length) renderRange(records(sec), 0, Infinity, 0, info, blocks);
  }
  const hasText = F().blocksToText(blocks).trim().length > 0;
  let previewOnly = false;
  if (!hasText && !blocks.some(b => b.type === 'table')) {
   const prv = cf.read('PrvText');
   if (prv && prv.length >= 2) { const lines = new TextDecoder('utf-16le').decode(prv).split(/\r?\n/); previewOnly = lines.some(l => l.trim()); lines.forEach(l => blocks.push({ type: 'p', ps: {}, runs: [{ text: l }] })); }
   if (broken && !previewOnly) throw broken;
  }
  for (const id in info.images) if (!info.used.has(+id)) blocks.push({ type: 'p', ps: { align: 'center' }, runs: [{ image: { src: info.images[id] } }] });
  const notice = [previewOnly ? WT('본문을 읽지 못해 파일에 든 미리 보기 글자만 열었습니다.') : broken ? WT('파일의 일부가 손상되어 읽을 수 있는 부분만 열었습니다.') : '', lostPics.size ? WT('그림이나 개체 {0}개를 가져오지 못했습니다.', lostPics.size) : ''].filter(Boolean).join(' ');
  return Object.assign({ kind: 'docs', html: F().blocksToHtml(blocks), readOnlyHint: distribution ? WT('배포용 문서') : '' }, notice ? { notice } : null);
 }

 root.WHwp = { read, cfb: b => root.WCfb.open(b), records };
})(typeof window !== 'undefined' ? window : globalThis);
