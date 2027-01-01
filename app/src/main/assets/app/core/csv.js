// RFC 4180 CSV/TSV with delimiter and encoding detection.
(function (root) {
 'use strict';
 const colName = n => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
 function parseRows(text, delim) {
  const rows = []; let row = [], field = '', q = false, i = 0;
  while (i < text.length) {
   const c = text[i];
   if (q) {
    if (c === '"') { if (text[i + 1] === '"') { field += '"'; i += 2; continue; } q = false; i++; continue; }
    field += c; i++; continue;
   }
   if (c === '"' && field === '') { q = true; i++; continue; }
   if (c === delim) { row.push(field); field = ''; i++; continue; }
   if (c === '\r') { i++; continue; }
   if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
   field += c; i++;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
 }
 function detect(text) {
  const head = text.split('\n').slice(0, 5).join('\n');
  const score = d => head.split(d).length;
  return [',', '\t', ';', '|'].sort((a, b) => score(b) - score(a))[0];
 }
 const NUM = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;
 function read(bytes, delim) {
  const text = root.WText.decode(bytes).replace(/^﻿/, '');
  delim = delim || detect(text);
  const rows = parseRows(text, delim);
  const cells = {};
  rows.forEach((r, ri) => r.forEach((v, ci) => {
   if (v === '') return;
   cells[colName(ci) + (ri + 1)] = { v: NUM.test(v.trim()) && !/^0\d/.test(v.trim()) ? Number(v) : v };
  }));
  return { kind: 'sheets', active: 0, sheets: [{ name: WT('시트1'), cells }], delim };
 }
 // a date is a day count inside; other programs need to see the date itself
 const isDay = c => typeof c.v === 'number' && !!(c.s && c.s.fmt) && /[ymdhs]/i.test(String(c.s.fmt).replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '').replace(/general/i, ''));
 function write(model, delim, values) {
  const sh = model.sheets[model.active || 0] || model.sheets[0];
  const book = values || (root.WFormula ? new root.WFormula.Book(model.sheets) : null);
  let maxR = 0, maxC = 0;
  const pos = {};
  for (const a in sh.cells) { const m = /^([A-Z]+)(\d+)$/.exec(a); if (!m) continue; const c = root.WFormula ? root.WFormula.colIndex(m[1]) : 0; const r = +m[2] - 1; pos[a] = [r, c]; maxR = Math.max(maxR, r); maxC = Math.max(maxC, c); }
  const si = model.sheets.indexOf(sh); if (book && book.spilled) { book.spilled(si, 'A1'); for (const k of book.spills.keys()) { const m = k.startsWith(si + '!') && /^([A-Z]+)(\d+)$/.exec(k.slice(String(si).length + 1)); if (m) { maxR = Math.max(maxR, m[2] - 1); maxC = Math.max(maxC, root.WFormula.colIndex(m[1])); } } } // what arrays put into empty cells
  const lines = [];
  for (let r = 0; r <= maxR; r++) {
   const cols = [];
   for (let c = 0; c <= maxC; c++) {
    const a = colName(c) + (r + 1);
    const cell = sh.cells[a];
    let v = '';
    if ((!cell || cell.v == null || cell.v === '') && book && book.spilled && book.spilled(si, a)) v = book.display(si, a); else if (cell) v = book && (typeof cell.v === 'string' && cell.v[0] === '=' || isDay(cell)) ? book.display(model.sheets.indexOf(sh), a) : cell.v;
    v = v == null ? '' : String(v);
    if (v.includes(delim) || /["\r\n]/.test(v) || /^\s|\s$/.test(v)) v = '"' + v.replace(/"/g, '""') + '"';
    cols.push(v);
   }
   lines.push(cols.join(delim));
  }
  return new TextEncoder().encode('﻿' + lines.join('\r\n') + '\r\n');
 }
 root.WCsv = { read, write, parseRows, colName };
})(typeof window !== 'undefined' ? window : globalThis);
