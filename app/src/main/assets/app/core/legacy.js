// Readers for the pre-2007 Office binary formats: Excel 97–2003 (.xls, BIFF8) and Word 97–2003 (.doc).
// Values and text only — formulas come in as their last computed values, Word formatting is not kept.
(function (root) {
 'use strict';
 const le16 = (b, o) => b[o] | (b[o + 1] << 8);
 const le32 = (b, o) => ((b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0);
 const FM = () => root.WFormula;
 const cp1252 = new TextDecoder('windows-1252');
 const utf16 = new TextDecoder('utf-16le');

 // ---------------- XLS ----------------
 function biffRecords(s) {
  const out = [];
  let p = 0;
  while (p + 4 <= s.length) {
   const type = le16(s, p), len = le16(s, p + 2);
   if (p + 4 + len > s.length) break;
   out.push({ type, pos: p, data: s.subarray(p + 4, p + 4 + len) });
   p += 4 + len;
  }
  return out;
 }
 // string reader that understands CONTINUE records (each continuation restarts with a flags byte)
 class Cursor {
  constructor(parts) { this.parts = parts; this.i = 0; this.p = 0; }
  get cur() { return this.parts[this.i]; }
  left() { return this.cur ? this.cur.length - this.p : 0; }
  next() { this.i++; this.p = 0; }
  u8() { if (this.left() < 1) this.next(); return this.cur ? this.cur[this.p++] : 0; }
  u16() { if (this.left() < 2) this.next(); const v = le16(this.cur, this.p); this.p += 2; return v; }
  u32() { if (this.left() < 4) this.next(); const v = le32(this.cur, this.p); this.p += 4; return v; }
  skip(n) { while (n > 0 && this.cur) { const k = Math.min(n, this.left()); this.p += k; n -= k; if (n > 0) this.next(); } }
  str(cch, wide) {
   let s = '';
   while (cch > 0 && this.cur) {
    if (this.left() <= 0) { this.next(); if (!this.cur) break; wide = !!(this.cur[this.p++] & 1); }
    const can = wide ? Math.min(cch, this.left() >> 1) : Math.min(cch, this.left());
    if (can <= 0) { this.next(); if (!this.cur) break; wide = !!(this.cur[this.p++] & 1); continue; }
    const bytes = this.cur.subarray(this.p, this.p + (wide ? can * 2 : can));
    s += wide ? utf16.decode(bytes) : cp1252.decode(bytes);
    this.p += bytes.length; cch -= can;
   }
   return s;
  }
  unicodeString() { // XLUnicodeRichExtendedString
   const cch = this.u16(), flags = this.u8();
   const rich = flags & 8 ? this.u16() : 0, ext = flags & 4 ? this.u32() : 0;
   const s = this.str(cch, flags & 1);
   this.skip(rich * 4 + ext);
   return s;
  }
 }
 const shortStr = (d, o) => { const cch = d[o], f = d[o + 1]; return f & 1 ? utf16.decode(d.subarray(o + 2, o + 2 + cch * 2)) : cp1252.decode(d.subarray(o + 2, o + 2 + cch)); };
 const longStr = (d, o) => { const cch = le16(d, o), f = d[o + 2]; return f & 1 ? utf16.decode(d.subarray(o + 3, o + 3 + cch * 2)) : cp1252.decode(d.subarray(o + 3, o + 3 + cch)); };
 function rk(v) {
  let n;
  if (v & 2) n = (v | 0) >> 2;
  else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, v & 0xFFFFFFFC, true); b.setUint32(0, 0, true); n = b.getFloat64(0, true); }
  return v & 1 ? n / 100 : n;
 }
 const ERR = { 0: '#NULL!', 7: '#DIV/0!', 15: '#VALUE!', 23: '#REF!', 29: '#NAME?', 36: '#NUM!', 42: '#N/A' };
 const PALETTE = ['000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF', '800000', '008000', '000080', '808000', '800080', '008080', 'C0C0C0', '808080', '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF', '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF', '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99', '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99', '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696', '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333'];
 const icv = i => (i >= 8 && i < 64 ? PALETTE[i - 8] : null);

 async function readXls(bytes) {
  const cf = root.WCfb.open(bytes);
  const s = cf.read('Workbook') || cf.read('Book');
  if (!s) throw new Error(WT('Excel 통합 문서 스트림을 찾을 수 없습니다.'));
  if (!cf.read('Workbook')) throw new Error(WT('Excel 5.0/95 이전 형식은 열 수 없습니다. .xlsx로 저장한 뒤 열어 주세요.'));
  const recs = biffRecords(s);
  const sheets = [], sst = [], fonts = [], xfs = [], fmts = Object.assign({}, root.WXlsx.BUILTIN);
  let date1904 = false;
  const cont = i => { const parts = [recs[i].data]; let j = i + 1; while (j < recs.length && recs[j].type === 0x3C) parts.push(recs[j++].data); return parts; };
  for (let i = 0; i < recs.length; i++) {
   const r = recs[i], d = r.data;
   if (r.type === 0x2F) throw new Error(WT('암호가 설정된 Excel 파일은 열 수 없습니다.'));
   if (r.type === 0x85) sheets.push({ pos: le32(d, 0), hidden: d[4] !== 0, kind: d[5], name: shortStr(d, 6) });
   else if (r.type === 0x22) date1904 = le16(d, 0) === 1;
   else if (r.type === 0x31) { const o = {}; const h = le16(d, 0) / 20; if (h && h !== 10 && h !== 11) o.size = h; const g = le16(d, 2); if (g & 2) o.i = 1; if (g & 8) o.s = 1; if (le16(d, 6) >= 700) o.b = 1; if (d[10]) o.u = 1; const c = icv(le16(d, 4)); if (c && c !== '000000') o.color = c; fonts.push(o); if (fonts.length === 4) fonts.push({}); }
   else if (r.type === 0x41E) fmts[le16(d, 0)] = longStr(d, 2);
   else if (r.type === 0xE0) {
    const s2 = Object.assign({}, fonts[le16(d, 0)] || {});
    const f = fmts[le16(d, 2)]; if (f && f !== 'General') s2.fmt = f;
    const al = d[6] & 7; if (al === 1) s2.align = 'left'; else if (al === 2) s2.align = 'center'; else if (al === 3) s2.align = 'right';
    if (d[6] & 8) s2.wrap = 1;
    const va = (d[6] >> 4) & 7; if (va === 1) s2.valign = 'middle'; else if (va === 0) s2.valign = 'top';
    if (va === 2) delete s2.valign;
    if (d.length >= 20) { const fls = le16(d, 18); const fill = icv(fls & 0x7F); const patt = (le32(d, 14) >>> 26) & 0x3F; if (patt === 1 && fill && fill !== 'FFFFFF') s2.bg = fill; if (le32(d, 10) & 0xFFFF) s2.border = 1; }
    xfs.push(Object.keys(s2).length ? s2 : null);
   } else if (r.type === 0xFC) {
    const c = new Cursor(cont(i));
    c.u32(); const n = c.u32();
    for (let k = 0; k < n && c.cur; k++) sst.push(c.unicodeString());
   }
  }
  const byPos = new Map(recs.map((r, i) => [r.pos, i]));
  const out = [];
  for (const sh of sheets) {
   if (sh.kind !== 0) continue; // chart/macro sheets
   let i = byPos.get(sh.pos);
   if (i == null) continue;
   const cells = {}, cols = {}, rows = {}, merges = [];
   let freeze = null, lastFormula = null;
   const put = (row, col, xf, v) => {
    const ref = FM().colName(col) + (row + 1);
    const cell = {};
    const st = xfs[xf];
    if (typeof v === 'number' && date1904 && st && st.fmt && /[ymd]/i.test(st.fmt)) v += 1462;
    if (v !== null && v !== '') cell.v = v;
    if (st) cell.s = Object.assign({}, st);
    if (cell.v != null || cell.s) cells[ref] = cell;
    return cell;
   };
   for (i = i + 1; i < recs.length; i++) {
    const r = recs[i], d = r.data;
    if (r.type === 0x0A) break;
    if (r.type === 0xFD) put(le16(d, 0), le16(d, 2), le16(d, 4), sst[le32(d, 6)] != null ? sst[le32(d, 6)] : '');
    else if (r.type === 0x203) put(le16(d, 0), le16(d, 2), le16(d, 4), new DataView(d.buffer, d.byteOffset + 6, 8).getFloat64(0, true));
    else if (r.type === 0x27E) put(le16(d, 0), le16(d, 2), le16(d, 4), rk(le32(d, 6)));
    else if (r.type === 0xBD) { const row = le16(d, 0); let col = le16(d, 2); for (let p = 4; p + 6 <= d.length - 2; p += 6) put(row, col++, le16(d, p), rk(le32(d, p + 2))); }
    else if (r.type === 0x204) put(le16(d, 0), le16(d, 2), le16(d, 4), longStr(d, 6));
    else if (r.type === 0x205) put(le16(d, 0), le16(d, 2), le16(d, 4), d[7] ? (ERR[d[6]] || '#N/A') : !!d[6]);
    else if (r.type === 0x201 || r.type === 0xBE) { if (r.type === 0x201) put(le16(d, 0), le16(d, 2), le16(d, 4), null); }
    else if (r.type === 0x06) {
     const row = le16(d, 0), col = le16(d, 2), xf = le16(d, 4);
     let v;
     if (le16(d, 12) === 0xFFFF) { const t = d[6]; v = t === 1 ? !!d[8] : t === 2 ? (ERR[d[8]] || '#N/A') : t === 0 ? '' : null; }
     else v = new DataView(d.buffer, d.byteOffset + 6, 8).getFloat64(0, true);
     lastFormula = put(row, col, xf, v);
     if (le16(d, 12) !== 0xFFFF || d[6] !== 0) lastFormula = null;
    } else if (r.type === 0x207 && lastFormula) { lastFormula.v = longStr(d, 0); lastFormula = null; }
    else if (r.type === 0xE5) { const n = le16(d, 0); for (let k = 0; k < n; k++) { const o = 2 + k * 8; const a = FM().colName(le16(d, o + 4)) + (le16(d, o) + 1), b = FM().colName(le16(d, o + 6)) + (le16(d, o + 2) + 1); if (a !== b) merges.push(a + ':' + b); } }
    else if (r.type === 0x7D) { const w = le16(d, 4) / 256; const hidden = le16(d, 8) & 1; for (let c = le16(d, 0); c <= Math.min(le16(d, 2), 300); c++) cols[FM().colName(c)] = hidden ? 0 : Math.round(w * 7 + 5); }
    else if (r.type === 0x208) { const h = le16(d, 6); if (!(h & 0x8000) && (le32(d, 12) & 0x40)) rows[le16(d, 0) + 1] = Math.round(h / 20 / 0.75); }
    else if (r.type === 0x41) { const x = le16(d, 0), y = le16(d, 2); if (x || y) freeze = { r: y, c: x }; }
   }
   const sheet = { name: sh.name || ('Sheet' + (out.length + 1)), cells, cols, rows, merges };
   if (freeze) sheet.freeze = freeze;
   if (sh.hidden) sheet.hidden = true;
   out.push(sheet);
  }
  if (!out.length) out.push({ name: 'Sheet1', cells: {}, cols: {}, rows: {}, merges: [] });
  return { kind: 'sheets', sheets: out, active: 0, notice: WT('예전 Excel 형식이라 수식은 마지막 계산 값으로 열렸습니다.') };
 }

 // ---------------- DOC ----------------
 async function readDoc(bytes) {
  const cf = root.WCfb.open(bytes);
  const wd = cf.read('WordDocument');
  if (!wd || le16(wd, 0) !== 0xA5EC) throw new Error(WT('Word 문서가 아닙니다.'));
  const flags = le16(wd, 0x0A);
  if (flags & 0x0100) throw new Error(WT('암호가 설정된 Word 문서는 열 수 없습니다.'));
  const table = cf.read(flags & 0x0200 ? '1Table' : '0Table');
  const ccpText = le32(wd, 0x4C);
  const fcClx = le32(wd, 0x01A2), lcbClx = le32(wd, 0x01A6);
  let text = '';
  if (table && lcbClx && fcClx + lcbClx <= table.length) {
   let p = fcClx;
   while (p < fcClx + lcbClx && table[p] === 0x01) p += 3 + le16(table, p + 1);
   if (table[p] === 0x02) {
    const lcb = le32(table, p + 1), base = p + 5;
    const n = Math.floor((lcb - 4) / 12);
    for (let k = 0; k < n && text.length < ccpText + 64; k++) {
     const cp0 = le32(table, base + k * 4), cp1 = le32(table, base + (k + 1) * 4);
     const pcd = base + (n + 1) * 4 + k * 8;
     const fc = le32(table, pcd + 2);
     const count = cp1 - cp0;
     if (fc & 0x40000000) { const o = (fc & 0x3FFFFFFF) >>> 1; text += cp1252.decode(wd.subarray(o, o + count)); }
     else text += utf16.decode(wd.subarray(fc, fc + count * 2));
    }
   }
  }
  if (!text) { // non-complex file without a piece table
   const fcMin = le32(wd, 0x18), fcMac = le32(wd, 0x1C);
   text = cp1252.decode(wd.subarray(fcMin, Math.min(fcMac, wd.length)));
  }
  text = text.slice(0, ccpText || text.length);
  // fields: keep the shown result, drop the instruction
  let clean = '', depth = 0, inCode = [];
  for (const ch of text) {
   const c = ch.charCodeAt(0);
   if (c === 0x13) { depth++; inCode.push(true); continue; }
   if (c === 0x14) { if (inCode.length) inCode[inCode.length - 1] = false; continue; }
   if (c === 0x15) { depth = Math.max(0, depth - 1); inCode.pop(); continue; }
   if (inCode.length && inCode[inCode.length - 1]) continue;
   clean += ch;
  }
  const blocks = [];
  let runs = [], buf = '';
  const flush = () => { if (buf) { runs.push({ text: buf }); buf = ''; } };
  const endPara = () => { flush(); blocks.push({ type: 'p', ps: {}, runs }); runs = []; };
  for (const ch of clean) {
   const c = ch.charCodeAt(0);
   if (c === 13 || c === 7) endPara();
   else if (c === 11) { flush(); runs.push({ br: true }); }
   else if (c === 12) { endPara(); blocks.push({ type: 'pagebreak' }); }
   else if (c === 9) { flush(); runs.push({ tab: true }); }
   else if (c === 0x1E) buf += '-';
   else if (c === 0x1F || c === 1 || c === 8 || c === 2 || c === 5) { /* hidden marks, pictures, footnote refs */ }
   else if (c === 0xA0) buf += ' ';
   else if (c >= 32) buf += ch;
  }
  if (buf || runs.length) endPara();
  return { kind: 'docs', html: root.WFlow.blocksToHtml(blocks), notice: WT('예전 Word 형식이라 글자 서식과 그림 없이 글자만 열렸습니다.') };
 }

 root.WLegacy = { readXls, readDoc };
})(typeof window !== 'undefined' ? window : globalThis);
