// Plain text, Markdown, HTML and RTF codecs for the document editor.
(function (root) {
 'use strict';
 const F = () => root.WFlow;
 const escH = s => root.WXml.escHtml(s);
 const enc = new TextEncoder();
 const docModel = html => ({ kind: 'docs', html: html || '<p><br></p>' });

 function decode(bytes) {
  const b = root.WZip.toU8(bytes);
  if ((b[0] === 0xFF && b[1] === 0xFE) || (b[0] === 0xFE && b[1] === 0xFF) || (b[0] === 0xEF && b[1] === 0xBB)) return root.WZip.decodeText(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (_) {}
  try { return new TextDecoder('euc-kr').decode(b); } catch (_) {}
  return new TextDecoder('windows-1252').decode(b);
 }

 // ---------- plain ----------
 function readPlain(bytes) {
  const t = decode(bytes).replace(/\r\n?/g, '\n');
  return docModel(t.split('\n').map(l => '<p>' + (escH(l).replace(/\t/g, ' ').replace(/ {2}/g, '  ') || '<br>') + '</p>').join(''));
 }
 function writePlain(model) { return enc.encode('﻿' + F().blocksToText(F().htmlToBlocks(model.html)).replace(/\f/g, '').replace(/\n/g, '\r\n')); }

 // ---------- HTML ----------
 function readHtml(bytes) {
  const t = decode(bytes);
  const doc = new DOMParser().parseFromString(t, 'text/html');
  // keep only content; the shared walker drops scripts/styles
  if (doc.body) doc.body.querySelectorAll('.ws-notes').forEach(n => n.remove());
  const m = docModel(F().blocksToHtml(F().htmlToBlocks(doc.body ? doc.body.innerHTML : t))), kept = doc.querySelector('meta[name="workspace-page"]');
  if (kept) try {
   const k = JSON.parse(kept.content), clean = h => F().blocksToHtml(F().htmlToBlocks(String(h))), p = k.page;
   if (p && p.w > 0 && p.h > 0 && p.margin) { m.page = { w: +p.w, h: +p.h, margin: { t: +p.margin.t || 0, r: +p.margin.r || 0, b: +p.margin.b || 0, l: +p.margin.l || 0 } }; for (const q of ['header', 'footer', 'headerFirst', 'footerFirst']) if (p[q]) m.page[q] = clean(p[q]); if (p.diffFirst) m.page.diffFirst = true; if (+p.cols > 1) m.page.cols = +p.cols; if (p.watermark && typeof p.watermark === 'object') m.page.watermark = p.watermark; }
   if (Array.isArray(k.footnotes)) m.footnotes = k.footnotes.map(f => ({ id: String(f.id), html: clean(f.html || '') }));
  } catch (_) {}
  return m;
 }
 function writeHtml(model) {
  const title = escH(String(model.title || WT('문서')).replace(/\.[^.]+$/, ''));
  const html = F().blocksToHtml(F().htmlToBlocks(model.html));
  const p = model.page, notes = (model.footnotes || []).filter(f => f && f.id), kept = {}; if (p) kept.page = p; if (notes.length) kept.footnotes = notes.map(f => ({ id: f.id, html: f.html || escH(f.text || '') }));
  const own = Object.keys(kept).length ? `<meta name="workspace-page" content="${escH(JSON.stringify(kept)).replace(/"/g, '&quot;')}">` : '', sheet = p && p.w && p.margin ? `@page{size:${p.w}pt ${p.h}pt;margin:${p.margin.t}pt ${p.margin.r}pt ${p.margin.b}pt ${p.margin.l}pt}` : '';
  const foot = notes.length ? '\n<section class="ws-notes"><hr>' + notes.map(f => `<div><sup>${escH(f.id)}</sup> ${F().blocksToHtml(F().htmlToBlocks(f.html || escH(f.text || '')))}</div>`).join('') + '</section>' : '';
  return enc.encode(`<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><title>${title}</title>${own}<style>${sheet}body{font-family:'Malgun Gothic',sans-serif;max-width:800px;margin:40px auto;line-height:1.6;color:${root.WPaper.INK.text}}table{border-collapse:collapse}td{border:1px solid ${root.WPaper.INK.line};padding:4px 8px}img{max-width:100%}</style></head><body>\n${html}${foot}\n</body></html>\n`);
 }

 // ---------- Markdown ----------
 function inlineMd(s) {
  // backslash escapes: hide the character while the marks are read, then put it back
  let t = escH(String(s).replace(/<!-- -->/g, '\uE080').replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, (m, c) => String.fromCharCode(0xE000 + c.charCodeAt(0))));
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, a, u) => /^(data:image|https?:)/.test(u) ? `<img src="${u}" alt="${a}">` : a);
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (m, a, b) => `<b>${a || b}</b>`);
  t = t.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  t = t.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  return t.replace(/\uE080/g, '').replace(/[\uE000-\uE07F]/g, c => escH(String.fromCharCode(c.charCodeAt(0) - 0xE000)));
 }
 function readMarkdown(bytes) {
  const lines = decode(bytes).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  const listStack = [];
  const closeLists = d => { while (listStack.length > d) out.push(`</li></${listStack.pop()}>`); };
  for (let i = 0; i < lines.length; i++) {
   const line = lines[i];
   if (/^```/.test(line)) {
    closeLists(0);
    const code = [];
    while (++i < lines.length && !/^```/.test(lines[i])) code.push(lines[i]);
    out.push('<pre>' + escH(code.join('\n')) + '</pre>');
    continue;
   }
   let m;
   if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) { closeLists(0); out.push(`<h${m[1].length}>${inlineMd(m[2])}</h${m[1].length}>`); continue; }
   if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) { closeLists(0); out.push('<hr>'); continue; }
   if ((m = /^(\s*)([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?(.*)$/.exec(line))) {
    const depth = Math.floor(m[1].replace(/\t/g, '    ').length / 2) + 1;
    const tag = /\d/.test(m[2]) ? 'ol' : 'ul';
    if (listStack.length < depth) { while (listStack.length < depth) { out.push(m[3] ? `<${tag} class="checklist">` : `<${tag}>`); listStack.push(tag); } }
    else { closeLists(depth); if (listStack[depth - 1] !== tag) { closeLists(depth - 1); out.push(`<${tag}>`); listStack.push(tag); } else out.push('</li>'); }
    const checked = m[3] ? ` data-checked="${/x/i.test(m[3])}"` : '';
    out.push(`<li${checked}>${inlineMd(m[4])}`);
    continue;
   }
   if (/^\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1])) {
    closeLists(0);
    const row = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim());
    const head = row(line); i++;
    const rows = [];
    while (i + 1 < lines.length && /^\|/.test(lines[i + 1])) rows.push(row(lines[++i]));
    out.push('<table><tbody><tr>' + head.map(h => `<td><b>${inlineMd(h)}</b></td>`).join('') + '</tr>' + rows.map(r => '<tr>' + r.map(c => `<td>${inlineMd(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
    continue;
   }
   closeLists(0);
   if ((m = /^>\s?(.*)$/.exec(line))) { out.push(`<blockquote><p>${inlineMd(m[1])}</p></blockquote>`); continue; }
   if (!line.trim() || line.trim() === APART) continue;
   out.push(`<p>${inlineMd(line)}</p>`);
  }
  closeLists(0);
  return docModel(out.join('').replace(/<\/blockquote><blockquote>/g, ''));
 }

 function runMd(r) {
  if (r.br) return '  \n';
  if (r.tab) return '\t';
  if (r.image) return r.image.src && r.image.src.length < 200000 ? `![${r.image.alt || ''}](${r.image.src})` : '';
  let t = String(r.text || '').replace(/([*_`\\[\]])/g, '\\$1');
  if (!t.trim()) return t;
  const lead = t.match(/^\s*/)[0], trail = t.match(/\s*$/)[0];
  t = t.trim();
  if (r.font === 'Consolas') t = '`' + t + '`';
  if (r.b) t = `**${t}**`;
  if (r.i) t = `*${t}*`;
  if (r.s) t = `~~${t}~~`;
  if (r.href) t = `[${t}](${r.href})`;
  return lead + t + trail;
 }
 // neighbours that look the same in Markdown are written as one, since *a**b* would not be read back
 function mdRuns(runs) {
  const out = [], same = (a, b) => a.text != null && b.text != null && ['b', 'i', 's', 'href'].every(k => (a[k] || null) === (b[k] || null)) && (a.font === 'Consolas') === (b.font === 'Consolas');
  for (const r of runs || []) { const p = out[out.length - 1]; if (p && same(p, r)) out[out.length - 1] = Object.assign({}, p, { text: p.text + r.text }); else out.push(r); }
  return out;
 }
 // Marks only count when they touch the right characters (CommonMark flanking), which Korean text often breaks: **100%**가. An empty comment between them settles it.
 function mdLine(runs) {
  const mark = /[*~`]/, odd = /[^\p{L}\p{N}\s]/u, bare = s => s.replace(/^[*~`]+|[*~`]+$/g, '');
  return mdRuns(runs).map(runMd).reduce((a, b) => {
   if (!a || !b) return a + b; const x = a[a.length - 1], y = b[0], ends = mark.test(x) && a[a.length - 2] !== '\\', starts = mark.test(y);
   return a + (ends && starts || ends && !/\s/.test(y) && odd.test(bare(a).slice(-1)) || starts && !/\s/.test(x) && odd.test(bare(b)[0] || '') ? '<!-- -->' : '') + b;
  }, '');
 }
 const APART = '<!-- -->'; // Markdown reads two lists in a row as one unless something stands between them
 function writeMarkdown(model) {
  const blocks = F().htmlToBlocks(model.html);
  const out = [];
  const counters = {}; let top = null; // the list that the last line belongs to
  for (const b of blocks) {
   if (!b.list) top = null; else if (!b.list.level) { if (top && top.id !== b.list.id && top.ordered === b.list.ordered) out.push(APART); top = b.list; }
   if (b.type === 'pagebreak' || b.type === 'hr') { out.push('---'); continue; }
   if (b.type === 'table') {
    const rows = b.rows.map(r => '| ' + r.map(c => F().blocksToText(c.blocks || []).replace(/\n/g, ' ').replace(/\|/g, '\\|')).join(' | ') + ' |');
    if (rows.length) { const n = b.rows[0].length; rows.splice(1, 0, '|' + ' --- |'.repeat(n)); }
    out.push(rows.join('\n'));
    continue;
   }
   const text = mdLine(b.runs);
   if (b.ps && b.ps.code) { out.push('```\n' + (b.runs || []).map(r => r.text || '').join('') + '\n```'); continue; }
   if (b.ps && b.ps.heading) { out.push('#'.repeat(b.ps.heading) + ' ' + text); continue; }
   if (b.ps && b.ps.title) { out.push('# ' + text); continue; }
   if (b.list) {
    const ind = '  '.repeat(b.list.level || 0);
    const key = b.list.id;
    counters[key] = (counters[key] || 0) + 1;
    const mark = b.list.ordered ? counters[key] + '.' : '-';
    const box = b.list.check ? (b.checked ? '[x] ' : '[ ] ') : '';
    out.push(ind + mark + ' ' + box + text);
    continue;
   }
   if (b.ps && b.ps.quote) { out.push('> ' + text.replace(/\n/g, '\n> ')); continue; }
   // plain text that only looks like a list, heading or quote ("2026. 12. 26.") must stay plain
   out.push(text.replace(/^(\s*\d+)([.)])(?=\s)/gm, '$1\\$2').replace(/^([ \t]*)([-+#>])/gm, '$1\\$2'));
  }
  // join: list items tight, others separated by blank line
  let md = '';
  out.forEach((l, i) => { const isList = /^\s*([-*]|\d+\.)\s/.test(l); const prevList = i && /^\s*([-*]|\d+\.)\s/.test(out[i - 1]); md += (i ? (isList && prevList ? '\n' : '\n\n') : '') + l; });
  return enc.encode(md + '\n');
 }

 // ---------- RTF ----------
 function readRtf(bytes) {
  const b = root.WZip.toU8(bytes);
  let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  const fonts = {}, colors = [null];
  let codepage = 'windows-1252';
  const cp = /\\ansicpg(\d+)/.exec(s); if (cp) codepage = { 949: 'euc-kr', 932: 'shift_jis', 936: 'gbk', 950: 'big5', 1252: 'windows-1252' }[cp[1]] || 'windows-1252';
  const ct = /\{\\colortbl;?([^}]*)\}/.exec(s);
  if (ct) ct[1].split(';').forEach(c => { const r = /\\red(\d+)\\green(\d+)\\blue(\d+)/.exec(c); if (r) colors.push([r[1], r[2], r[3]].map(v => (+v).toString(16).padStart(2, '0')).join('').toUpperCase()); });
  let blocks = [];
  let para = { type: 'p', ps: {}, runs: [] };
  const stack = [], page = { w: 0, h: 0, margin: { t: 72, r: 90, b: 72, l: 90 } }, footnotes = [], face = n => (fonts[n] || '').split(';')[0].replace(/["<>]/g, '').trim(); let deff = 0, own = {};
  let st = { b: false, i: false, u: false, s: false, size: null, color: null, skip: false, uc: 1 };
  let pendingBytes = [];
  // the lists the file defines: number given with \\ls -> what each level looks like
  const defs = {}, lists = {}, groupOf = word => { const at = s.search(new RegExp('\\{(\\\\\\*)?\\\\' + word + '\\b')); if (at < 0) return ''; let d = 0; for (let i = at; i < s.length; i++) { if (s[i] === '\\') { i++; continue; } if (s[i] === '{') d++; else if (s[i] === '}' && !--d) return s.slice(at, i); } return ''; };
  for (const one of groupOf('listtable').split(/\{\\list(?![a-z])/).slice(1)) { const id = /\\listid(-?\d+)/.exec(one); if (id) defs[id[1]] = one.split(/\{\\listlevel\b/).slice(1).map(l => ({ nfc: +(/\\levelnfcn?(\d+)/.exec(l) || [])[1] || 0, start: +(/\\levelstartat(\d+)/.exec(l) || [])[1] || 1 })); }
  for (const one of groupOf('listoverridetable').split(/\{\\listoverride\b/).slice(1)) { const id = /\\listid(-?\d+)/.exec(one), n = /\\ls(\d+)/.exec(one), from = /\\listoverridestartat[^]*?\\levelstartat(\d+)/.exec(one); if (id && n && defs[id[1]]) lists[n[1]] = from ? defs[id[1]].map((l, i) => i ? l : Object.assign({}, l, { start: +from[1] })) : defs[id[1]]; }
  const sheet = {}; for (const m of groupOf('stylesheet').matchAll(/\{\\s(\d+)\b[^{}]*? ([^\\{};]+);\}/g)) { const k = { title: 'title', subtitle: 'subtitle', quote: 'quote', quotations: 'quote', code: 'code', 'preformatted text': 'code', 'html preformatted': 'code' }[m[2].trim().toLowerCase()]; if (k) sheet[m[1]] = k; }
  const revAuthors = [...groupOf('revtbl').matchAll(/\{([^{}]*);\}/g)].map(m => rtfPlain(m[1], codepage)), comments = [];
  const minutes = v => { const n = v >>> 0, p = (x, w) => String(x).padStart(w || 2, '0'); return n ? `${1900 + (n >> 20 & 511)}-${p(n >> 16 & 15)}-${p(n >> 11 & 31)}T${p(n >> 6 & 31)}:${p(n & 63)}:00Z` : ''; };
  const flushBytes = () => { if (pendingBytes.length) { addText(new TextDecoder(codepage).decode(new Uint8Array(pendingBytes))); pendingBytes = []; } };
  const addText = t => {
   if (st.ftab) { fonts[st.fnum] = (fonts[st.fnum] || '') + t; return; }
   if (st.inst) { st.inst.t += t; return; }
   if (st.skip || !t) return;
   if (st.link && /^\s*(PAGE|NUMPAGES)\b/i.test(st.link.t) && st.part) { if (st.link.done) return; st.link.done = true; t = /^\s*PAGE/i.test(st.link.t) ? '{page}' : '{pages}'; }
   const r = { text: t }, to = st.link && /HYPERLINK\s+(\\l\s+)?"([^"]+)"/.exec(st.link.t), href = to && (to[1] ? '#' : '') + to[2];
   if (href && /^(https?:|mailto:|#)/i.test(href)) r.href = href;
   if (st.rev) r.ins = { author: revAuthors[st.rev] || '', date: minutes(st.revAt) }; if (st.gone) r.del = { author: revAuthors[st.goneBy] || '', date: minutes(st.goneAt) }; if (openCm) r.cm = openCm;
   if (st.sup) r.sup = true; if (st.sub) r.sub = true; if (st.bg) r.bg = st.bg;
   if (st.b) r.b = true; if (st.i) r.i = true; if (st.u) r.u = true; if (st.s) r.s = true;
   if (st.size) r.size = st.size; if (st.color) r.color = st.color; if (st.font) r.font = st.font; if (st.ls) r.ls = st.ls; if (st.sx) r.sx = st.sx;
   if (r.size === root.WPaper.BODY.size) delete r.size; const last = para.runs[para.runs.length - 1];
   if (last && last.text != null && !last.typed && !r.ins && !r.del && !last.ins && !last.del && ['cm', 'b', 'i', 'u', 's', 'size', 'color', 'sup', 'sub', 'bg', 'href', 'font', 'ls', 'sx'].every(k => (last[k] || null) === (r[k] || null))) last.text += t; else para.runs.push(r);
  };
  // a picture: PNG or JPEG bytes written as hexadecimal digits
  const addPict = p => {
   if (!p.mime || p.hex.length < 100) return;
   const bin = new Uint8Array(p.hex.length >> 1); for (let k = 0; k < bin.length; k++) bin[k] = parseInt(p.hex.substr(k * 2, 2), 16);
   const own = root.WImgSize && root.WImgSize(bin) || { w: 0, h: 0 }; const flow = st.wrap || (stack[stack.length - 1] || {}).wrap || (stack[stack.length - 2] || {}).wrap; para.runs.push({ image: { ...(/^(left|right|top-bottom|behind)$/.test(flow || '') ? { wrap: flow } : null), src: 'data:' + p.mime + ';base64,' + root.WZip.b64encode(bin), w: Math.round((p.w ? p.w / 15 : own.w) * p.sx / 100) || undefined, h: Math.round((p.h ? p.h / 15 : own.h) * p.sy / 100) || undefined } });
  };
  // a header, a footer or a note is read as a small document of its own
  const enter = k => { st.part = { k, para, blocks, inTable, row, cell }; blocks = []; para = { type: 'p', ps: {}, runs: [] }; inTable = false; row = null; cell = []; };
  const leave = q => { if (para.runs.length) blocks.push(para); const got = blocks; ({ para, blocks, inTable, row, cell } = q); const html = F().blocksToText(got).trim() || got.some(b => (b.runs || []).some(r => r.image)) ? F().blocksToHtml(got) : ''; if (q.k === 'comment') { const ref = q.ref || String(Object.keys(cmIds).length + 1), id = cmIds[ref] = cmIds[ref] || String(Object.keys(cmIds).length + 1); openCm = q.open === id ? null : q.open; for (const b of got) b.runs = (b.runs || []).filter(r => !r.typed); comments.push({ id, author: q.by || '', date: q.at ? minutes(q.at) : '', text: F().blocksToText(got).trim() }); return; } if (q.k === 'note') { const first = got[0] && got[0].runs && got[0].runs[0]; if (first && first.text) first.text = first.text.replace(/^\s+/, ''); const id = String(footnotes.length + 1); footnotes.push({ id, html: F().blocksToHtml(got) }); para.runs.push({ fn: id }); } else if (html && !page[q.k]) page[q.k] = html; };
  let look = {}, looks = [], openCm = null, cmBy = ''; const cmIds = {};
  let newTable = false, grid = 0, edges = [], row = null, cell = [], inTable = false;
  const endPara = () => { flushBytes(); (inTable ? cell : blocks).push(para); para = { type: 'p', ps: Object.assign({}, para.ps), runs: [] }; };
  let skipChars = 0;
  for (let i = 0; i < s.length; i++) {
   const c = s[i];
   if (st.pict && c !== '{' && c !== '}' && c !== '\\') { let e = i; while (e < s.length && s[e] !== '}' && s[e] !== '{' && s[e] !== '\\') e++; st.pict.hex += s.slice(i, e).replace(/[^0-9a-f]+/gi, ''); i = e - 1; continue; }
   if (c === '{') { flushBytes(); stack.push(Object.assign({}, st)); st.pict = null; continue; }
   if (c === '}') {
    flushBytes(); if (st.pict) addPict(st.pict); const was = st; st = stack.pop() || st;
    if (was.mark && was.mark !== st.mark) { const t = was.mark.t.trim(); if (was.mark.k === 'eq') para.runs.push({ eq: t }); else if (was.mark.k === 'bm') { if (t && !/^_/.test(t)) para.runs.push({ bm: t }); } else if (was.mark.k === 'own') { try { own = JSON.parse(t) || {}; } catch (_) {} } else if (was.mark.k === 'wrap') st.wrap = t; else if (was.mark.k === 'cmstart') { openCm = cmIds[t] = cmIds[t] || String(Object.keys(cmIds).length + 1); } else if (was.mark.k === 'cmend') openCm = null; else if (was.mark.k === 'cmauthor') cmBy = t; else if (was.mark.k === 'cmref') { if (st.part && st.part.k === 'comment') st.part.ref = t; } else if (was.mark.k === 'cmdate') { if (st.part && st.part.k === 'comment') st.part.at = +t; } else if (t) para.runs.push({ typed: true, text: /^[\d]+/.test(t) ? parseInt(t, 10) + '. ' : '• ' }); }
    if (was.part && was.part !== st.part) leave(was.part);
    continue;
   }
   if (c === '\\') {
    const n = s[i + 1];
    if (n === '\\' || n === '{' || n === '}') { flushBytes(); addText(n); i++; continue; }
    if (n === "'") { const h = parseInt(s.substr(i + 2, 2), 16); i += 3; if (skipChars > 0) { skipChars--; continue; } pendingBytes.push(h); continue; }
    if (n === '*') { st.skip = true; if (!/^\\\*\s*\\(shppict|shpinst|ws|bkmkstart|atrf|atnauthor|atnref|atndate|annotation)/.test(s.substr(i, 20))) { st.dead = true; st.ftab = false; } i++; continue; }
    if (n === '~') { flushBytes(); addText(' '); i++; continue; }
    if (n === '-' || n === '_') { i++; continue; }
    const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(s.slice(i, i + 40));
    if (!m) { i++; continue; }
    i += m[0].length - 1;
    const word = m[1], arg = m[2] != null ? +m[2] : null;
    flushBytes();
    switch (word) {
     case 'wsquote': para.ps.quote = true; break;
     case 'wscode': para.ps.code = true; break;
     case 'wseqshow': st.skip = st.dead = true; break;
     case 'wseq': case 'wsown': case 'wswrap': case 'bkmkstart': case 'atrfstart': case 'atrfend': case 'atnauthor': case 'atnref': case 'atndate': case 'listtext': case 'pntext': if (st.dead) break; st.mark = st.inst = { t: '', k: { wseq: 'eq', wsown: 'own', wswrap: 'wrap', bkmkstart: 'bm', atrfstart: 'cmstart', atrfend: 'cmend', atnauthor: 'cmauthor', atnref: 'cmref', atndate: 'cmdate' }[word] || 'list' }; break;
     case 'deff': deff = arg || 0; break;
     case 'f': if (st.ftab) { st.fnum = arg; fonts[arg] = ''; } else st.font = arg === deff ? null : face(arg) || null; break;
     case 'expndtw': st.ls = arg ? Math.round(arg / 2) / 10 : 0; break;
     case 'charscalex': st.sx = arg && arg !== 100 ? arg : 0; break;
     case 'sb': if (arg > 0) para.ps.before = arg / 20; else delete para.ps.before; break;
     case 'sa': if (arg > 0) para.ps.after = arg / 20; else delete para.ps.after; break;
     case 'fi': if (arg) para.ps.first = arg / 20; else delete para.ps.first; break;
     case 'sl': para.ps.sl = arg; break;
     case 'slmult': if (arg === 1 && para.ps.sl > 0) para.ps.line = Math.round(para.ps.sl / 2.4) / 100; delete para.ps.sl; break;
     case 'cbpat': if (colors[arg]) para.ps.shade = colors[arg]; break;
     case 'ilvl': para.ps.ilvl = arg || 0; break;
     case 'paperw': page.w = arg / 20; break; case 'paperh': page.h = arg / 20; break;
     case 'margl': page.margin.l = arg / 20; break; case 'margr': page.margin.r = arg / 20; break; case 'margt': page.margin.t = arg / 20; break; case 'margb': page.margin.b = arg / 20; break;
     case 'cols': if (arg > 1) page.cols = Math.min(arg, 6); break;
     case 'titlepg': page.diffFirst = true; break;
     case 'header': case 'footer': case 'headerf': case 'footerf': case 'headerr': case 'footerr': if (!st.dead) enter({ header: 'header', headerr: 'header', footer: 'footer', footerr: 'footer', headerf: 'headerFirst', footerf: 'footerFirst' }[word]); break;
     case 'footnote': if (!st.dead) enter('note'); break;
     case 'annotation': if (!st.dead) { st.skip = false; enter('comment'); st.part.by = cmBy; st.part.open = openCm; openCm = null; } break;
     case 'revised': st.rev = arg !== 0 ? st.rev || 1 : 0; break; case 'revauth': st.rev = arg; break; case 'revdttm': st.revAt = arg; break;
     case 'deleted': st.gone = arg !== 0; break; case 'revauthdel': st.goneBy = arg; break; case 'revdttmdel': st.goneAt = arg; break;
     case 'ls': para.ps.ls = arg; break;
     case 's': if (sheet[arg]) para.ps[sheet[arg]] = true; break;
     case 'chpgn': if (st.part) addText('{page}'); break;
     case 'clcbpat': look.bg = colors[arg] || null; break;
     case 'clvmgf': look.vm = 1; break; case 'clvmrg': look.vm = 2; break;
     case 'wslist': para.newList = true; break;
     case 'wstable': newTable = true; break;
     case 'wsgrid': grid = arg || 0; break;
     case 'pict': st.skip = true; if (!st.dead) st.pict = { hex: '', mime: '', w: 0, h: 0, sx: 100, sy: 100 }; break;
     case 'nonshppict': st.skip = st.dead = true; break;
     case 'pngblip': if (st.pict) st.pict.mime = 'image/png'; break;
     case 'jpegblip': if (st.pict) st.pict.mime = 'image/jpeg'; break;
     case 'picwgoal': if (st.pict) st.pict.w = arg; break;
     case 'pichgoal': if (st.pict) st.pict.h = arg; break;
     case 'picscalex': if (st.pict && arg) st.pict.sx = arg; break;
     case 'picscaley': if (st.pict && arg) st.pict.sy = arg; break;
     case 'field': st.field = { t: '' }; break;
     case 'fldinst': st.inst = st.field; break;
     case 'fldrslt': st.link = st.field; break;
     case 'super': st.sup = arg !== 0; st.sub = false; break;
     case 'sub': st.sub = arg !== 0; st.sup = false; break;
     case 'nosupersub': st.sup = st.sub = false; break;
     case 'chcbpat': case 'highlight': st.bg = colors[arg] || null; break;
     case 'par': case 'sect': endPara(); break;
     case 'line': para.runs.push({ br: true }); break;
     case 'tab': if (!st.inst) para.runs.push({ tab: true }); break;
     case 'page': flushBytes(); if (para.runs.length) endPara(); blocks.push({ type: 'pagebreak' }); break;
     case 'pard': para.ps = {}; inTable = false; break;
     case 'intbl': inTable = true; break;
     case 'trowd': if (!row) { row = []; cell = []; } edges = []; looks = []; look = {}; break; // Word writes the row's shape twice, before and after its cells
     case 'cellx': edges.push(arg || 0); looks.push(look); look = {}; break;
     case 'outlinelevel': if (!inTable && arg >= 0 && arg < 6) para.ps.heading = arg + 1; break;
     case 'brdrb': if (!inTable && !para.runs.length) para.line = true; break;
     case 'qc': para.ps.align = 'center'; break;
     case 'qr': para.ps.align = 'right'; break;
     case 'qj': para.ps.align = 'justify'; break;
     case 'ql': para.ps.align = 'left'; break;
     case 'li': if (arg) para.ps.indent = arg / 20; break;
     case 'b': st.b = arg !== 0; break;
     case 'i': st.i = arg !== 0; break;
     case 'ul': st.u = arg !== 0; break;
     case 'ulnone': st.u = false; break;
     case 'strike': st.s = arg !== 0; break;
     case 'fs': st.size = arg / 2; break;
     case 'cf': st.color = colors[arg] || null; break;
     case 'plain': st.b = st.i = st.u = st.s = st.sup = st.sub = st.gone = false; st.rev = 0; st.bg = null; st.size = null; st.color = null; st.font = null; st.ls = st.sx = 0; break;
     case 'uc': st.uc = arg; break;
     case 'u': { let code = arg < 0 ? arg + 65536 : arg; addText(String.fromCharCode(code)); skipChars = st.uc; break; }
     case 'fonttbl': st.ftab = true; break;
     case 'colortbl': case 'stylesheet': case 'info': case 'headerl': case 'footerl': case 'listtable': case 'listoverridetable': case 'rsidtbl': case 'generator': case 'xmlnstbl': case 'themedata': case 'colorschememapping': case 'datastore': case 'latentstyles': st.skip = st.dead = true; break;
     case 'cell': cell.push(para); (row = row || []).push({ colspan: 1, rowspan: 1, blocks: cell }); cell = []; para = { type: 'p', ps: {}, runs: [] }; break;
     case 'row': {
      if (row) { row.edges = edges.slice(); row.forEach((q, i) => { const k = looks[i]; if (k && k.bg) q.bg = k.bg; if (k && k.vm) q.vm = k.vm; }); }
      const last = blocks[blocks.length - 1];
      if (row && row.length) { if (last && last.type === 'table' && !newTable) last.rows.push(row); else { blocks.push({ type: 'table', rows: [row], bordered: true, grid }); grid = 0; } }
      newTable = false; row = null; cell = []; para = { type: 'p', ps: {}, runs: [] }; break;
     }
     case 'emdash': addText('—'); break;
     case 'endash': addText('–'); break;
     case 'bullet': addText('•'); break;
     case 'lquote': addText('‘'); break; case 'rquote': addText('’'); break;
     case 'ldblquote': addText('“'); break; case 'rdblquote': addText('”'); break;
    }
    continue;
   }
   if (c === '\r' || c === '\n') continue;
   if (skipChars > 0) { skipChars--; continue; }
   const code = c.charCodeAt(0);
   if (code > 127) pendingBytes.push(code); else { flushBytes(); addText(c); }
  }
  flushBytes();
  if (para.runs.length) blocks.push(para);
  while (stack.length) { const q = st; st = stack.shift(); if (q.part && q.part !== st.part) leave(q.part); }
  // no line said means one line; lines are counted by the font, as Word does
  const lines = bs => { for (const b of bs) { if (b.type === 'table') for (const row of b.rows) for (const c of row) lines(c.blocks || []); else if (b.ps) { const n = root.WPaper.lineIn(b.ps.line || 1, root.WPaper.fontOf(b)); if (n && !b.ps.code) b.ps.line = n; else delete b.ps.line; } } };
  lines(blocks);
  blocks.forEach((q, i) => { if (q.line && !q.runs.length) blocks[i] = { type: 'hr' }; else delete q.line; });
  // drop leading empties produced by header groups
  while (blocks.length && blocks[0].type === 'p' && !blocks[0].runs.length) blocks.shift();
  // columns: a cell that reaches over a border of another row spans both
  for (const t of blocks) if (t.type === 'table') { const all = []; for (const q of t.rows) for (const x of q.edges || []) if (!all.some(y => Math.abs(y - x) < 60)) all.push(x); if (t.grid > 0 && t.grid < 64) { const end = Math.max(...all); for (let k = 1; k < t.grid; k++) { const x = end * k / t.grid; if (!all.some(y => Math.abs(y - x) < 60)) all.push(x); } } delete t.grid; all.sort((a, b) => a - b); for (const q of t.rows) { let at = -1; if ((q.edges || []).length >= q.length) q.forEach((c, i) => { const k = all.findIndex(y => Math.abs(y - q.edges[i]) < 60); if (k > at) { c.colspan = k - at; at = k; } }); delete q.edges; }
   const above = {}; for (const q of t.rows) { let col = 0; const keep = []; for (const c of q) { const from = above[col]; if (c.vm === 2 && from) from.rowspan++; else { above[col] = c.vm ? c : null; keep.push(c); } col += c.colspan; delete c.vm; } q.length = 0; q.push(...keep); }
   t.rows = t.rows.filter(q => q.length); }
  for (const q of blocks) if (q.type === 'p' && q.ps.heading) { const H = root.WPaper.HEAD[q.ps.heading], z = [0, 32, 26, 22, 20, 18, 16][q.ps.heading]; for (const r of q.runs) if (r.b && (r.size === H.size || r.size === z)) { delete r.b; delete r.size; if (r.color === H.color) delete r.color; } if (q.ps.before === H.before) delete q.ps.before; if (q.ps.after === H.after) delete q.ps.after; } else if (q.type === 'p' && (q.ps.title || q.ps.subtitle)) for (const r of q.runs) { delete r.size; if (r.color === '666666') delete r.color; if (r.b && q.ps.title) delete r.b; } else if (q.type === 'p' && q.ps.quote) { if (q.ps.indent === root.WPaper.QUOTE) delete q.ps.indent; } else if (q.type === 'p' && q.ps.code) for (const r of q.runs) { delete r.font; delete r.size; }
  // an indented paragraph that starts with a typed bullet or number is a list item
  let group = 0;
  const markLists = blocks => { let open = []; for (const q of blocks) {
   if (q.type === 'table') { open = []; for (const w of q.rows) for (const c of w) markLists(c.blocks); continue; }
   if (q.type !== 'p') { open = []; continue; }
   const ls = q.ps.ls, at = q.ps.ilvl || 0, def = lists[ls], level = def && (def[at] || def[0]); delete q.ps.ls;
   if (level && level.nfc !== 255) { // 255: no number at all
    open = []; q.runs = q.runs.filter(r => !r.typed); q.list = { ordered: level.nfc !== 23, level: at, id: 'rtfls' + ls + '-' + at, start: level.start }; delete q.ps.indent; delete q.ps.first; continue;
   }
   const first = q.type === 'p' && q.ps.indent && q.runs[0], m = first && first.text != null && /^(?:([•·▪◦☑☐])|(\d{1,3})[.)])[\s\u00a0]+/.exec(q.runs.map(r => r.text || '').join(''));
   if (!m) { open = []; continue; }
   const box = /[☑☐]/.test(m[1] || ''), now = box ? 'check' : m[1] ? 'ul' : 'ol', lvl = Math.max(0, q.ps.ilvl != null ? q.ps.ilvl : Math.round(q.ps.indent / 18) - 1);
   open.length = Math.min(open.length, lvl + 1); if (!open[lvl] || q.newList || open[lvl].kind !== now || now === 'ol' && +m[2] === 1) { open.length = lvl; open[lvl] = { kind: now, id: 'rtf' + ++group, start: +m[2] || 1 }; }
   let cut = m[0].length; while (cut && q.runs.length) { const t = q.runs[0].text || ''; if (t.length <= cut) { cut -= t.length; q.runs.shift(); } else { q.runs[0].text = t.slice(cut); cut = 0; } }
   q.list = { ordered: now === 'ol', level: lvl, id: open[lvl].id, start: open[lvl].start }; if (box) { q.list.check = true; q.checked = m[1] === '☑'; } delete q.ps.indent; delete q.ps.first;
  }
  }; markLists(blocks);
  const model = docModel(F().blocksToHtml(blocks));
  if (page.w > 0 && page.h > 0) { model.page = page; if (own.watermark) page.watermark = own.watermark; } else if (page.header || page.footer || page.cols) model.page = Object.assign(page, root.WPaper.PT.A4);
  if (footnotes.length) model.footnotes = footnotes;
  if (comments.length) model.comments = comments;
  return model;
 }
 // text written with \\uN and \\'hh escapes, without any formatting
 function rtfPlain(t, codepage) {
  let out = '', bytes = []; const flush = () => { if (bytes.length) { out += new TextDecoder(codepage).decode(new Uint8Array(bytes)); bytes = []; } };
  t.replace(/\\u(-?\d+)\??|\\'([0-9a-f]{2})|\\([\\{}])|\\[a-z]+-?\d* ?|([^\\])/gi, (m, u, h, x, c) => { if (h) { bytes.push(parseInt(h, 16)); return ''; } flush(); out += u ? String.fromCharCode(+u & 65535) : x || c || ''; return ''; });
  flush(); return out;
 }

 function rtfText(t) {
  let out = '';
  for (const ch of String(t)) {
   const c = ch.codePointAt(0);
   if (ch === '\\' || ch === '{' || ch === '}') out += '\\' + ch;
   else if (c < 128) out += ch;
   else if (c < 0x10000) out += '\\u' + (c > 32767 ? c - 65536 : c) + '?';
   else { const s = ch; for (let k = 0; k < s.length; k++) { const u = s.charCodeAt(k); out += '\\u' + (u > 32767 ? u - 65536 : u) + '?'; } }
  }
  return out;
 }
 // RTF holds PNG and JPEG only; other pictures are drawn again as PNG
 async function rtfPict(im) {
  let p = root.WXml.parseDataUrl(im.src); if (!p) return '';
  if (!/png|jpe?g/.test(p.mime)) {
   if (typeof document === 'undefined') return '';
   const pic = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = im.src; }); if (!pic) return '';
   const cv = document.createElement('canvas'); cv.width = pic.naturalWidth || Math.round(im.w) || 300; cv.height = pic.naturalHeight || Math.round(im.h) || 200; cv.getContext('2d').drawImage(pic, 0, 0, cv.width, cv.height); p = root.WXml.parseDataUrl(cv.toDataURL('image/png'));
  }
  const own = root.WImgSize && root.WImgSize(p.bytes) || { w: 300, h: 200 }, w = im.w || (im.h ? im.h * own.w / own.h : own.w), h = im.h || w * own.h / own.w, hex = []; for (let i = 0; i < p.bytes.length; i++) hex.push((p.bytes[i] < 16 ? '0' : '') + p.bytes[i].toString(16) + (i % 64 === 63 ? '\n' : ''));
  return (/^(left|right|top-bottom|behind)$/.test(im.wrap || '') ? '{{\\*\\wswrap ' + im.wrap + '}' : '{') + '{\\*\\shppict{\\pict' + (/png/.test(p.mime) ? '\\pngblip' : '\\jpegblip') + '\\picw' + own.w + '\\pich' + own.h + '\\picwgoal' + Math.round(w * 15) + '\\pichgoal' + Math.round(h * 15) + '\n' + hex.join('') + '}}}';
 }
 async function writeRtf(model) {
  const blocks = F().htmlToBlocks(model.html), pics = new Map();
  const look = async bs => { for (const b of bs) { for (const r of b.runs || []) if (r.image && r.image.src) pics.set(r.image, await rtfPict(r.image)); for (const row of b.rows || []) for (const c of row) await look(c.blocks || []); } }; await look(blocks);
  let before = null; // the block written just before, to mark where a new list or table begins
  const colors = [], faces = [root.WPaper.BODY.font], notes = model.footnotes || [];
  const faceIdx = f => { let i = faces.indexOf(f); if (i < 0) i = faces.push(f) - 1; return i; };
  const colorIdx = hex => { if (!hex) return 0; let i = colors.indexOf(hex); if (i < 0) { colors.push(hex); i = colors.length - 1; } return i + 1; };
  const body = [];
  const para = (b, inTable) => {
   if (b.list && b.list.ordered) b.list.n = counters[b.list.id] = (counters[b.list.id] || (b.list.start || 1) - 1) + 1;
   const ps = b.ps || {}, fresh = b.list && !seen.has(b.list.id); if (b.list) seen.add(b.list.id);
   const H = ps.heading && root.WPaper.HEAD[ps.heading], style = ps.heading ? '\\s' + ps.heading : ps.title ? '\\s7' : ps.subtitle ? '\\s8' : ps.quote ? '\\s9' : ps.code ? '\\s10' : '', real = b.list && !b.list.check ? listNo(b.list) : 0, lvl = b.list ? b.list.level || 0 : 0;
   let p = '\\pard\\plain' + face(0) + '\\fs' + root.WPaper.BODY.size * 2 + (fresh ? '{\\*\\wslist}' : '') + (ps.quote ? '{\\*\\wsquote}' : '') + (ps.code ? '{\\*\\wscode}' : '') + style + (inTable ? '\\intbl' : '');
   if (ps.align === 'center') p += '\\qc'; else if (ps.align === 'right') p += '\\qr'; else if (ps.align === 'justify') p += '\\qj';
   const indent = (ps.indent || (ps.quote ? root.WPaper.QUOTE : 0)) + (b.list ? 360 / 20 * ((b.list.level || 0) + 1) : 0);
   if (indent) p += '\\li' + Math.round(indent * 20); if (real) p += '\\fi-360'; else if (ps.first) p += '\\fi' + Math.round(ps.first * 20); const up = ps.before != null ? ps.before : H ? H.before : 0, down = ps.after != null ? ps.after : H ? H.after : 0; if (up) p += '\\sb' + Math.round(up * 20); if (down) p += '\\sa' + Math.round(down * 20); const font = root.WPaper.fontOf(b); if (!ps.code) p += '\\sl' + Math.round(root.WPaper.lineOut(ps.line, font) * 240) + '\\slmult1'; if (/^[0-9A-F]{6}$/i.test(ps.shade || '')) p += '\\cbpat' + colorIdx(ps.shade); if (ps.heading && !inTable) p += '\\outlinelevel' + (ps.heading - 1);
   const hsize = H ? H.size : ps.title ? 26 : ps.subtitle ? 15 : 0; if (real) p += '\\ls' + real + '\\ilvl' + lvl;
   if (!/\}$/.test(p)) p += ' ';
   if (real) p += '{\\listtext ' + (b.list.ordered ? numeral(b.list.n || 1, lvl) + '.' : '\\u' + BULLETS[lvl % 3].charCodeAt(0) + '?') + '\\tab }';
   else if (b.list) p += (b.list.ordered ? (b.list.n || 1) + '. ' : b.list.check ? (b.checked ? '\\u9745? ' : '\\u9744? ') : '\\u8226? ');
   for (const r0 of b.runs || []) {
    const r = F().bare(r0), cmAt = r0.cm && ends.get(r0), cm = cmAt && (model.comments || []).find(c => String(c.id) === String(r0.cm));
    if (cm && cmAt.start) p += '{\\*\\atrfstart ' + rtfText(String(cm.id)) + '}';
    try {
    if (r.br) { p += '\\line '; continue; }
    if (r.tab) { p += '\\tab '; continue; }
    if (r.image) { p += pics.get(r.image) || ''; continue; }
    if (r.bm) { p += '{\\*\\bkmkstart ' + rtfText(r.bm) + '}{\\*\\bkmkend ' + rtfText(r.bm) + '}'; continue; }
    if (r.eq != null) { p += '{\\*\\wseq ' + rtfText(r.eq) + '}{\\wseqshow\\i ' + rtfText(F().formatHwpEq(r.eq)) + '}'; continue; }
    if (r.fn) { const note = notes.find(q => String(q.id) === String(r.fn)); if (note) p += '{\\super\\chftn}{\\footnote ' + F().htmlToBlocks(note.html || escH(note.text || '')).filter(q => q.type === 'p').map((q, i) => (i ? '' : '{\\super\\chftn}') + para(q)).join('\\par ') + '}'; continue; }
    if (r.text == null) continue;
    let f = '{';
    for (const [k, word, by, at] of [['ins', 'revised', 'revauth', 'revdttm'], ['del', 'deleted', 'revauthdel', 'revdttmdel']]) if (r[k]) f += '\\' + word + '\\' + by + revNo(r[k].author || WT('사용자')) + '\\' + at + dttm(r[k].date);
    if (r.b || H) f += '\\b'; if (r.i) f += '\\i'; if (r.u) f += '\\ul'; if (r.s) f += '\\strike';
    const size = r.size || hsize || 0; if (size) f += '\\fs' + Math.round(size * 2);
    const fc = r.font || (ps.code ? 'Consolas' : ''); if (fc) { const k = faceIdx(fc); if (k) f += face(k); } if (r.ls) f += '\\expndtw' + Math.round(r.ls * 20); if (r.sx && r.sx !== 100) f += '\\charscalex' + r.sx;
    if (r.sup) f += '\\super'; if (r.sub) f += '\\sub';
    const ink = r.color || H && H.color || ps.subtitle && '666666'; if (/^[0-9A-F]{6}$/i.test(ink || '')) f += '\\cf' + colorIdx(ink);
    if (/^[0-9A-F]{6}$/i.test(r.bg || '')) { const k = colorIdx(r.bg); f += '\\chshdng0\\chcbpat' + k + '\\cb' + k; }
    f += (f === '{' ? '' : ' ') + rtfText(r.text || '') + '}';
    p += r.href && /^(https?:|mailto:|#)/i.test(r.href) ? '{\\field{\\*\\fldinst HYPERLINK ' + (r.href[0] === '#' ? '\\\\l ' : '') + '"' + rtfText(r.href.replace(/^#/, '').replace(/"/g, '%22')) + '"}{\\fldrslt ' + f + '}}' : f;
    } finally { if (cm && cmAt.end) p += '{\\*\\atrfend ' + rtfText(String(cm.id)) + '}{\\*\\atnid ' + rtfText((cm.author || WT('사용자')).slice(0, 2)) + '}{\\*\\atnauthor ' + rtfText(cm.author || WT('사용자')) + '}\\chatn{\\*\\annotation{\\*\\atnref ' + rtfText(String(cm.id)) + '}{\\*\\atndate ' + dttm(cm.date) + '}\\pard\\plain ' + String(cm.text || '').split('\n').map(rtfText).join('\\par ') + '}'; }
   }
   return p;
  };
  const counters = {}, seen = new Set(), ends = F().commentEnds(blocks), revs = ['Unknown'], defs = [];
  const face = k => '\\loch\\f' + k + '\\hich\\af' + k + '\\dbch\\af' + k + '\\loch'; // one font for every script, or Korean keeps the last one named
  const revNo = who => { const i = revs.indexOf(who); return i > 0 ? i : revs.push(who) - 1; };
  const dttm = d => { const t = F().isoDate(d), n = k => +t.slice(k, k + 2); return ((new Date(t).getUTCDay() << 29 | (+t.slice(0, 4) - 1900) << 20 | n(5) << 16 | n(8) << 11 | n(11) << 6 | n(14)) >>> 0) | 0; }; // the packed date Word uses
  const BULLETS = ['•', '◦', '▪'], letter = n => String.fromCharCode(97 + (n - 1) % 26).repeat(1 + Math.floor((n - 1) / 26)), roman = n => [[100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((s, [v, t]) => { while (n >= v) { s += t; n -= v; } return s; }, ''), numeral = (n, lvl) => [String, letter, roman][lvl % 3](n);
  const listNo = l => { let i = defs.findIndex(d => d.id === l.id); if (i < 0) i = defs.push({ id: l.id, ordered: l.ordered, level: l.level || 0, start: l.start || 1 }) - 1; return i + 1; };
  const listTables = () => !defs.length ? '' : '{\\*\\listtable' + defs.map((d, k) => '{\\list\\listtemplateid' + (k + 1) + '\\listhybrid' + Array.from({ length: 9 }, (_, i) => { const nfc = d.ordered ? [0, 4, 2][i % 3] : 23; return '{\\listlevel\\levelnfc' + nfc + '\\levelnfcn' + nfc + '\\leveljc0\\leveljcn0\\levelfollow0\\levelstartat' + (i === d.level ? d.start : 1) + '\\levelspace0\\levelindent0{\\leveltext' + (d.ordered ? "\\'02\\'0" + i + '.' : "\\'01\\u" + BULLETS[i % 3].charCodeAt(0) + '?') + ';}{\\levelnumbers' + (d.ordered ? "\\'01" : '') + ';}\\fi-360\\li' + 360 * (i + 1) + '}'; }).join('') + '{\\listname ;}\\listid' + (k + 1) + '}').join('') + '}\n{\\*\\listoverridetable' + defs.map((d, k) => '{\\listoverride\\listid' + (k + 1) + '\\listoverridecount0\\ls' + (k + 1) + '}').join('') + '}\n';
  for (const b of blocks) {
   const prev = before; before = b;
   if (b.type === 'pagebreak') { body.push('\\page'); continue; }
   if (b.type === 'hr') { body.push('\\pard\\brdrb\\brdrs\\brdrw10\\brsp20 \\par'); continue; }
   if (b.type === 'table') {
    if (prev && prev.type === 'table') body.push('{\\*\\wstable}'); const down = {}, cols = Math.max(1, ...b.rows.map(q => q.reduce((n, c) => n + (c.colspan || 1), 0))); if (cols > 1) body.push('{\\*\\wsgrid' + cols + '}'); // columns no cell border shows
    for (const row of b.rows) {
     let r = '\\trowd\\trgaph108';
     const ri = b.rows.indexOf(row), cells = []; { let col = 0; const under = () => { while (down[ri] && down[ri][col]) { const q = down[ri][col]; cells.push({ colspan: q.span, bg: q.bg, under: true, blocks: [] }); col += q.span; } }; under(); for (const c of row) { const span = c.colspan || 1; cells.push(c); for (let k = 1; k < (c.rowspan || 1); k++) (down[ri + k] = down[ri + k] || {})[col] = { span, bg: c.bg }; col += span; under(); } }
     let x = 0; const w = Math.round(9000 / cols);
     for (const c of cells) { x += w * (c.colspan || 1); r += (c.under ? '\\clvmrg' : c.rowspan > 1 ? '\\clvmgf' : '') + (/^[0-9A-F]{6}$/i.test(c.bg || '') ? '\\clcbpat' + colorIdx(c.bg) : '') + '\\clbrdrt\\brdrs\\clbrdrl\\brdrs\\clbrdrb\\brdrs\\clbrdrr\\brdrs\\cellx' + x; }
     body.push(r);
     for (const c of cells) body.push((c.under ? '\\pard\\plain\\intbl ' : (c.blocks || []).map(cb => cb.type === 'p' ? para(cb, true) : '').join('\\par ')) + '\\cell');
     body.push('\\row');
    }
    continue;
   }
   body.push(para(b) + '\\par');
  }
  const pg = model.page, tw = v => Math.round((+v || 0) * 20); let head = '';
  if (pg && pg.w && pg.margin) {
   head = `\\paperw${tw(pg.w)}\\paperh${tw(pg.h)}\\margl${tw(pg.margin.l)}\\margr${tw(pg.margin.r)}\\margt${tw(pg.margin.t)}\\margb${tw(pg.margin.b)}${pg.w > pg.h ? '\\landscape' : ''}${pg.cols > 1 ? '\\cols' + pg.cols : ''}${pg.diffFirst ? '\\titlepg' : ''}` + (pg.watermark ? '{\\*\\wsown ' + rtfText(JSON.stringify({ watermark: pg.watermark })) + '}' : '') + '\n';
   const zone = async (word, html) => { if (!html) return; const bs = F().htmlToBlocks(html); await look(bs); head += '{\\' + word + ' ' + bs.filter(q => q.type === 'p').map(q => para(q)).join('\\par ').replace(/\\\{(page|pages)\\\}/g, (m, k) => '{\\field{\\*\\fldinst ' + (k === 'page' ? 'PAGE' : 'NUMPAGES') + '}{\\fldrslt 1}}') + '\\par}\n'; };
   await zone('header', pg.header); await zone('footer', pg.footer); if (pg.diffFirst) { await zone('headerf', pg.headerFirst); await zone('footerf', pg.footerFirst); }
  }
  const ctbl = '{\\colortbl;' + colors.map(h => `\\red${parseInt(h.slice(0, 2), 16)}\\green${parseInt(h.slice(2, 4), 16)}\\blue${parseInt(h.slice(4, 6), 16)};`).join('') + '}';
  const SHEET = '{\\stylesheet{\\s0' + face(0) + '\\fs' + root.WPaper.BODY.size * 2 + ' Normal;}' + [1, 2, 3, 4, 5, 6].map(n => '{\\s' + n + '\\outlinelevel' + (n - 1) + '\\b\\fs' + root.WPaper.HEAD[n].size * 2 + ' heading ' + n + ';}').join('') + '{\\s7\\fs52 Title;}{\\s8\\fs30 Subtitle;}{\\s9\\li' + root.WPaper.QUOTE * 20 + ' Quote;}{\\s10\\fs20 Code;}}';
  const rtf = `{\\rtf1\\ansi\\ansicpg949\\deff0{\\fonttbl${faces.map((f, i) => '{\\f' + i + '\\fnil\\fcharset129 ' + rtfText(f) + ';}').join('')}}${ctbl}\n${SHEET}\n${listTables()}${revs.length > 1 ? '{\\*\\revtbl' + revs.map(r => '{' + rtfText(r) + ';}').join('') + '}\n' : ''}\\viewkind4\\uc1\\f0\\fs${root.WPaper.BODY.size * 2}\n${head}${body.join('\n')}\n}`;
  return enc.encode(rtf);
 }

 root.WText = { readPlain, writePlain, readHtml, writeHtml, readMarkdown, writeMarkdown, readRtf, writeRtf, decode };
})(typeof window !== 'undefined' ? window : globalThis);
