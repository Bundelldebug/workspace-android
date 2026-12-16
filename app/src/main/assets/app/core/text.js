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
 function writePlain(model) { return enc.encode('﻿' + F().blocksToText(F().htmlToBlocks(model.html)).replace(/\f/g, '\n').replace(/\n/g, '\r\n')); }

 // ---------- HTML ----------
 function readHtml(bytes) {
  const t = decode(bytes);
  const doc = new DOMParser().parseFromString(t, 'text/html');
  // keep only content; the shared walker drops scripts/styles
  return docModel(F().blocksToHtml(F().htmlToBlocks(doc.body ? doc.body.innerHTML : t)));
 }
 function writeHtml(model) {
  const title = escH(String(model.title || '문서').replace(/\.[^.]+$/, ''));
  const html = F().blocksToHtml(F().htmlToBlocks(model.html));
  return enc.encode(`<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><title>${title}</title><style>body{font-family:'Malgun Gothic',sans-serif;max-width:800px;margin:40px auto;line-height:1.6;color:#1f1f1f}table{border-collapse:collapse}td{border:1px solid #c4c7c5;padding:4px 8px}img{max-width:100%}</style></head><body>\n${html}\n</body></html>\n`);
 }

 // ---------- Markdown ----------
 function inlineMd(s) {
  let t = escH(s);
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, a, u) => /^(data:image|https?:)/.test(u) ? `<img src="${u}" alt="${a}">` : a);
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (m, a, b) => `<b>${a || b}</b>`);
  t = t.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  t = t.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  return t;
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
    const row = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    const head = row(line); i++;
    const rows = [];
    while (i + 1 < lines.length && /^\|/.test(lines[i + 1])) rows.push(row(lines[++i]));
    out.push('<table><tbody><tr>' + head.map(h => `<td><b>${inlineMd(h)}</b></td>`).join('') + '</tr>' + rows.map(r => '<tr>' + r.map(c => `<td>${inlineMd(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
    continue;
   }
   closeLists(0);
   if ((m = /^>\s?(.*)$/.exec(line))) { out.push(`<blockquote><p>${inlineMd(m[1])}</p></blockquote>`); continue; }
   if (!line.trim()) continue;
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
 function writeMarkdown(model) {
  const blocks = F().htmlToBlocks(model.html);
  const out = [];
  const counters = {};
  for (const b of blocks) {
   if (b.type === 'pagebreak' || b.type === 'hr') { out.push('---'); continue; }
   if (b.type === 'table') {
    const rows = b.rows.map(r => '| ' + r.map(c => F().blocksToText(c.blocks || []).replace(/\n/g, ' ').replace(/\|/g, '\\|')).join(' | ') + ' |');
    if (rows.length) { const n = b.rows[0].length; rows.splice(1, 0, '|' + ' --- |'.repeat(n)); }
    out.push(rows.join('\n'));
    continue;
   }
   const text = (b.runs || []).map(runMd).join('');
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
   if (b.ps && b.ps.quote) { out.push('> ' + text); continue; }
   out.push(text);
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
  const blocks = [];
  let para = { type: 'p', ps: {}, runs: [] };
  const stack = [];
  let st = { b: false, i: false, u: false, s: false, size: null, color: null, skip: false, uc: 1 };
  let pendingBytes = [];
  const flushBytes = () => { if (pendingBytes.length) { addText(new TextDecoder(codepage).decode(new Uint8Array(pendingBytes))); pendingBytes = []; } };
  const addText = t => {
   if (st.skip || !t) return;
   const r = { text: t };
   if (st.b) r.b = true; if (st.i) r.i = true; if (st.u) r.u = true; if (st.s) r.s = true;
   if (st.size) r.size = st.size; if (st.color) r.color = st.color;
   const last = para.runs[para.runs.length - 1];
   if (last && last.text != null && ['b', 'i', 'u', 's', 'size', 'color'].every(k => (last[k] || null) === (r[k] || null))) last.text += t; else para.runs.push(r);
  };
  const endPara = () => { flushBytes(); blocks.push(para); para = { type: 'p', ps: Object.assign({}, para.ps), runs: [] }; };
  let skipChars = 0;
  for (let i = 0; i < s.length; i++) {
   const c = s[i];
   if (c === '{') { flushBytes(); stack.push(Object.assign({}, st)); continue; }
   if (c === '}') { flushBytes(); st = stack.pop() || st; continue; }
   if (c === '\\') {
    const n = s[i + 1];
    if (n === '\\' || n === '{' || n === '}') { flushBytes(); addText(n); i++; continue; }
    if (n === "'") { const h = parseInt(s.substr(i + 2, 2), 16); i += 3; if (skipChars > 0) { skipChars--; continue; } pendingBytes.push(h); continue; }
    if (n === '*') { st.skip = true; i++; continue; }
    if (n === '~') { flushBytes(); addText(' '); i++; continue; }
    if (n === '-' || n === '_') { i++; continue; }
    const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(s.slice(i, i + 40));
    if (!m) { i++; continue; }
    i += m[0].length - 1;
    const word = m[1], arg = m[2] != null ? +m[2] : null;
    flushBytes();
    switch (word) {
     case 'par': case 'sect': endPara(); break;
     case 'line': para.runs.push({ br: true }); break;
     case 'tab': para.runs.push({ tab: true }); break;
     case 'page': endPara(); blocks.push({ type: 'pagebreak' }); break;
     case 'pard': para.ps = {}; break;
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
     case 'plain': st.b = st.i = st.u = st.s = false; st.size = null; st.color = null; break;
     case 'uc': st.uc = arg; break;
     case 'u': { let code = arg < 0 ? arg + 65536 : arg; addText(String.fromCharCode(code)); skipChars = st.uc; break; }
     case 'fonttbl': case 'colortbl': case 'stylesheet': case 'info': case 'pict': case 'header': case 'footer': case 'headerl': case 'headerr': case 'footerl': case 'footerr': case 'listtable': case 'listoverridetable': case 'rsidtbl': case 'generator': case 'xmlnstbl': case 'themedata': case 'colorschememapping': case 'datastore': case 'latentstyles': st.skip = true; break;
     case 'cell': para.runs.push({ text: '\t' }); break;
     case 'row': endPara(); break;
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
  // drop leading empties produced by header groups
  while (blocks.length && blocks[0].type === 'p' && !blocks[0].runs.length) blocks.shift();
  return docModel(F().blocksToHtml(blocks));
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
 function writeRtf(model) {
  const blocks = F().htmlToBlocks(model.html);
  const colors = [];
  const colorIdx = hex => { if (!hex) return 0; let i = colors.indexOf(hex); if (i < 0) { colors.push(hex); i = colors.length - 1; } return i + 1; };
  const body = [];
  const para = (b, inTable) => {
   const ps = b.ps || {};
   let p = '\\pard\\plain' + (inTable ? '\\intbl' : '');
   if (ps.align === 'center') p += '\\qc'; else if (ps.align === 'right') p += '\\qr'; else if (ps.align === 'justify') p += '\\qj';
   const indent = (ps.indent || 0) + (b.list ? 360 / 20 * ((b.list.level || 0) + 1) : 0);
   if (indent) p += '\\li' + Math.round(indent * 20);
   const hsize = ps.heading ? [0, 32, 26, 22, 20, 18, 16][ps.heading] : ps.title ? 40 : 0;
   p += ' ';
   if (b.list) p += (b.list.ordered ? '' : '\\u8226? ');
   for (const r of b.runs || []) {
    if (r.br) { p += '\\line '; continue; }
    if (r.tab) { p += '\\tab '; continue; }
    if (r.image) continue;
    let f = '{';
    if (r.b || hsize) f += '\\b'; if (r.i) f += '\\i'; if (r.u) f += '\\ul'; if (r.s) f += '\\strike';
    const size = r.size || hsize || 0; if (size) f += '\\fs' + Math.round(size * 2);
    if (r.color) f += '\\cf' + colorIdx(r.color);
    f += ' ' + rtfText(r.text || '') + '}';
    p += f;
   }
   return p;
  };
  for (const b of blocks) {
   if (b.type === 'pagebreak') { body.push('\\page'); continue; }
   if (b.type === 'hr') { body.push('\\pard\\brdrb\\brdrs\\brdrw10\\brsp20 \\par'); continue; }
   if (b.type === 'table') {
    for (const row of b.rows) {
     let r = '\\trowd\\trgaph108';
     let x = 0; const w = Math.round(9000 / Math.max(1, row.length));
     for (const c of row) { x += w * (c.colspan || 1); r += '\\clbrdrt\\brdrs\\clbrdrl\\brdrs\\clbrdrb\\brdrs\\clbrdrr\\brdrs\\cellx' + x; }
     body.push(r);
     for (const c of row) body.push((c.blocks || []).map(cb => cb.type === 'p' ? para(cb, true) : '').join('\\par ') + '\\cell');
     body.push('\\row');
    }
    continue;
   }
   body.push(para(b) + '\\par');
  }
  const ctbl = '{\\colortbl;' + colors.map(h => `\\red${parseInt(h.slice(0, 2), 16)}\\green${parseInt(h.slice(2, 4), 16)}\\blue${parseInt(h.slice(4, 6), 16)};`).join('') + '}';
  const rtf = `{\\rtf1\\ansi\\ansicpg949\\deff0{\\fonttbl{\\f0\\fnil\\fcharset129 Malgun Gothic;}}${ctbl}\\viewkind4\\uc1\\f0\\fs22\n${body.join('\n')}\n}`;
  return enc.encode(rtf);
 }

 root.WText = { readPlain, writePlain, readHtml, writeHtml, readMarkdown, writeMarkdown, readRtf, writeRtf, decode };
})(typeof window !== 'undefined' ? window : globalThis);
