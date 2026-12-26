// OpenDocument spreadsheets: number formats and conditional formats, both ways.
(function (root) {
 'use strict';
 const X = () => root.WXml, FM = () => root.WFormula, e = s => X().esc(String(s));
 const NUM = 'number-style currency-style percentage-style date-style time-style boolean-style text-style'.split(' ');
 // one section of an Excel number format → the inside of a data style, or null when it has no counterpart
 const INK = { black: '000000', blue: '0000FF', cyan: '00FFFF', green: '00FF00', magenta: 'FF00FF', red: 'FF0000', white: 'FFFFFF', yellow: 'FFFF00' };
 function section(f) {
  const ink = /\[([A-Za-z]+)\]/.exec(f.replace(/"[^"]*"/g, '')), c = ink && INK[ink[1].toLowerCase()], s = bodyOf(f); if (s && c) s.body = `<style:text-properties fo:color="#${c.toLowerCase()}"/>` + s.body; return s;
 }
 function bodyOf(f) {
  if (/\[[<>=]/.test(f)) return null; // own conditions have no simple counterpart
  f = f.replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, ''); const bare = f.replace(/"[^"]*"|\\./g, '');
  if (/^@$/.test(f)) return { tag: 'text-style', body: '<number:text-content/>' };
  if (/^general$/i.test(f)) return { tag: 'number-style', body: '<number:number number:min-integer-digits="1"/>' };
  const text = t => t ? `<number:text>${e(t)}</number:text>` : '';
  if (/[ymdhs]|aaa/i.test(bare) && !/[#0]/.test(bare)) {
   const toks = f.match(/"[^"]*"|\\.|\[h+\]|\[m+\]|\[s+\]|y+|m+|d+|a{3,4}|h+|s+|AM\/PM|[\s\S]/gi) || []; let out = '', lit = '', last = '', date = false, roll = false;
   const next = i => { for (let k = i + 1; k < toks.length; k++) if (/^\[?[ymdhs]/i.test(toks[k])) return toks[k][0].toLowerCase() === '[' ? toks[k][1].toLowerCase() : toks[k][0].toLowerCase(); return ''; };
   toks.forEach((t, i) => {
    const l = t.toLowerCase(), put = x => { out += text(lit) + x; lit = ''; };
    if (t[0] === '"') { lit += t.slice(1, -1); return; } if (t[0] === '\\') { lit += t[1]; return; }
    if (/^\[h+\]$/.test(l)) { roll = true; last = 'h'; return put('<number:hours/>'); } if (l[0] === '[') { roll = true; last = l[1]; return put(l[1] === 'm' ? '<number:minutes/>' : '<number:seconds/>'); }
    const long = l.length > 1 ? ' number:style="long"' : '';
    if (/^y+$/.test(l)) { date = true; last = 'y'; return put(`<number:year${l.length > 2 ? ' number:style="long"' : ''}/>`); }
    if (/^d+$/.test(l) || /^a{3,4}$/.test(l)) { date = true; last = 'd'; return put(l.length > 2 ? `<number:day-of-week${l.length > 3 ? ' number:style="long"' : ''}/>` : `<number:day${long}/>`); }
    if (/^m+$/.test(l)) { if (l.length < 3 && (last === 'h' || next(i) === 's')) { last = 'i'; return put(`<number:minutes${long}/>`); } date = true; last = 'm'; return put(l.length > 2 ? `<number:month number:textual="true"${l.length > 3 ? ' number:style="long"' : ''}/>` : `<number:month${long}/>`); }
    if (/^h+$/.test(l)) { last = 'h'; return put(`<number:hours${long}/>`); } if (/^s+$/.test(l)) { last = 's'; return put(`<number:seconds${long}/>`); } if (l === 'am/pm') return put('<number:am-pm/>');
    lit += t;
   });
   return { tag: date ? 'date-style' : 'time-style', attr: roll ? ' number:truncate-on-overflow="false"' : '', body: out + text(lit) };
  }
  const sci = /[0#]*(?:\.([0#]+))?[eE][+-](0+)/.exec(f), fr = !sci && /([#0]*) *([?#0]+)\/([?#0]+|\d+)/.exec(f), at = sci || fr;
  if (at) return { tag: 'number-style', body: text(plain(f.slice(0, at.index))) + (sci ? `<number:scientific-number number:decimal-places="${(sci[1] || '').length}" number:min-integer-digits="1" number:min-exponent-digits="${sci[2].length}"/>` : `<number:fraction${fr[1] ? ' number:min-integer-digits="0"' : ''} number:min-numerator-digits="${fr[2].length}" ${/[1-9]/.test(fr[3]) ? `number:denominator-value="${fr[3]}"` : `number:min-denominator-digits="${fr[3].length}"`}/>`) + text(plain(f.slice(at.index + at[0].length))) };
  if (/\?/.test(bare)) return null; const thousands = /[#0](,+)(?=[^#0,.]*$)/.exec(bare);
  const m = /[#0,]*[#0](?:\.[0#]+)?|\.[0#]+/.exec(f.replace(/"[^"]*"|\\./g, s => '\u0001'.repeat(s.length))); if (!m) return bare.trim() || /"/.test(f) ? { tag: 'number-style', body: text(plain(f)) } : null;
  const [i, d] = m[0].split('.'), must = d ? d.replace(/#+$/, '').length : 0, num = `<number:number number:decimal-places="${d ? d.length : 0}" number:min-decimal-places="${must}" number:min-integer-digits="${i.replace(/[^0]/g, '').length}"${/,(?=[#0])/.test(i) ? ' number:grouping="true"' : ''}${thousands ? ` number:display-factor="${1000 ** thousands[1].length}"` : ''}/>`;
  return { tag: /%/.test(bare) ? 'percentage-style' : 'number-style', body: text(plain(f.slice(0, m.index))) + num + text(plain(f.slice(m.index + m[0].length + (thousands ? thousands[1].length : 0)))) };
 }
 const plain = s => s.replace(/"([^"]*)"|\\(.)|_.|\*./g, (_, a, b) => a != null ? a : b != null ? b : '');
 // → the xml of a style called name (and its helpers), or '' when the format cannot be kept
 function styleXml(fmt, name) {
  const s = String(fmt || '').split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/).slice(0, 3); if (!s[0]) return '';
  const parts = s.map(p => p === '' ? { tag: 'number-style', body: '<number:text></number:text>' } : section(p)); if (parts.some(p => !p)) return '';
  const xml = (p, n, maps) => `<number:${p.tag} style:name="${n}"${p.attr || ''}${maps == null ? ' style:volatile="true"' : ''}>${p.body}${maps || ''}</number:${p.tag}>`, map = (c, n) => `<style:map style:condition="value()${e(c)}" style:apply-style-name="${n}"/>`;
  if (parts.length === 1) return xml(parts[0], name, '');
  if (parts.length === 2) return xml(parts[0], name + 'P0') + xml(parts[1], name, map('>=0', name + 'P0'));
  return xml(parts[0], name + 'P0') + xml(parts[1], name + 'P1') + xml(parts[2], name, map('>0', name + 'P0') + map('<0', name + 'P1'));
 }
 function dataStyles(...docs) { const out = {}; for (const d of docs) if (d) for (const c of [X().kid(d, 'styles'), X().kid(d, 'automatic-styles')]) for (const s of X().kids(c)) if (NUM.includes(X().ln(s))) out[X().attr(s, 'name')] = s; return out; }
 const quote = t => !t ? '' : /^[-./: ,()+]+$/.test(t) ? t : '"' + t.replace(/"/g, '') + '"';
 function oneFmt(el) {
  const tag = X().ln(el), roll = X().attr(el, 'truncate-on-overflow') === 'false'; let out = '', first = true; const ink = X().toHex(X().attr(X().kid(el, 'text-properties'), 'color') || ''), nm = ink && Object.keys(INK).find(k => INK[k] === ink.toUpperCase()); if (nm) out = '[' + nm[0].toUpperCase() + nm.slice(1) + ']';
  for (const c of X().kids(el)) {
   const n = X().ln(c), long = X().attr(c, 'style') === 'long', a = k => X().attr(c, k);
   if (n === 'text') out += tag === 'percentage-style' ? c.textContent.split('%').map(quote).join('%') : quote(c.textContent);
   else if (n === 'currency-symbol') out += quote(c.textContent);
   else if (n === 'text-content') return '@';
   else if (n === 'number') { const dec = +(a('decimal-places') || 0), min = a('min-decimal-places') == null || a('min-decimal-places') === '' ? dec : +a('min-decimal-places'), w = +(a('min-integer-digits') || 0), g = a('grouping') === 'true'; if (a('decimal-places') == null && !g && w <= 1 && X().kids(el).length === 1) return ''; out += (g ? (w > 3 ? '0'.repeat(w - 3) + ',' + '000' : '#,' + '0'.repeat(w).padStart(3, '#')) : '0'.repeat(w) || '#') + (dec ? '.' + '0'.repeat(min) + '#'.repeat(Math.max(0, dec - min)) : '') + ','.repeat(Math.round(Math.log10(+a('display-factor') || 1) / 3)); }
   else if (n === 'scientific-number') out += '0' + (+a('decimal-places') ? '.' + '0'.repeat(+a('decimal-places')) : '') + 'E+' + '0'.repeat(+a('min-exponent-digits') || 2);
   else if (n === 'fraction') out += (a('min-integer-digits') != null && a('min-integer-digits') !== '' ? '# ' : '') + '?'.repeat(+a('min-numerator-digits') || 1) + '/' + (a('denominator-value') || '?'.repeat(+a('min-denominator-digits') || 1));
   else if (n === 'year') out += long ? 'yyyy' : 'yy';
   else if (n === 'month') out += a('textual') === 'true' ? (long ? 'mmmm' : 'mmm') : long ? 'mm' : 'm';
   else if (n === 'day') out += long ? 'dd' : 'd';
   else if (n === 'day-of-week') out += long ? 'aaaa' : 'aaa';
   else if (n === 'hours') { out += roll && first ? '[h]' : long ? 'hh' : 'h'; first = false; }
   else if (n === 'minutes') { out += roll && first ? '[m]' : long ? 'mm' : 'm'; first = false; }
   else if (n === 'seconds') { out += roll && first ? '[s]' : long ? 'ss' : 's'; first = false; }
   else if (n === 'am-pm') out += 'AM/PM';
  }
  return out;
 }
 function readFmt(styles, name) {
  const el = styles[name]; if (!el) return ''; const maps = X().kids(el, 'map').map(m => [(X().attr(m, 'condition') || '').replace(/^value\(\)/, ''), styles[X().attr(m, 'apply-style-name')]]).filter(m => m[1]), at = re => { const m = maps.find(q => re.test(q[0])); return m && oneFmt(m[1]); };
  const pos = at(/^>=?0/), neg = at(/^<0/), own = oneFmt(el);
  return pos == null ? own : neg == null ? pos + ';' + own : pos + ';' + neg + ';' + own;
 }
 // ---- conditional formats (the calcext block other apps read)
 const NS = 'xmlns:calcext="urn:org:documentfoundation:names:experimental:calc:xmlns:calcext:1.0"', sheetQ = n => "'" + String(n).replace(/'/g, "''") + "'";
 const area = (sheet, range) => String(range).split(':').map(a => sheetQ(sheet) + '.' + a.replace(/\$/g, '')).join(':');
 // toOdf turns '=A1' into 'of:=[.A1]'; css gives the properties of a cell style
 function cfXml(list, sheet, toOdf, css, styles) {
  const F = f => toOdf('=' + String(f).replace(/^=/, '')).replace(/^of:=/, ''), val = v => { const t = String(v == null ? '' : v).trim(), n = t.replace(/,/g, ''); return n !== '' && !isNaN(n) ? n : /^=/.test(t) || /^\$?[A-Z]{1,3}\$?\d+$/.test(t) ? F(t) : '"' + t.replace(/"/g, '""') + '"'; };
  const out = (list || []).map(r => {
   const first = String(r.range).split(':')[0].replace(/\$/g, ''), wrap = x => `<calcext:conditional-format calcext:target-range-address="${e(area(sheet, r.range))}">${x}</calcext:conditional-format>`, entry = (tag, type, v, c) => `<calcext:${tag} calcext:value="${v}" calcext:type="${type}"${c ? ` calcext:color="#${c.toLowerCase()}"` : ''}/>`;
   if (r.type === 'dataBar') return wrap(`<calcext:data-bar calcext:positive-color="#${(r.barColor || '0B57D0').toLowerCase()}" calcext:negative-color="#${(r.barColor || '0B57D0').toLowerCase()}" calcext:gradient="false">${entry('formatting-entry', 'auto-minimum', 0)}${entry('formatting-entry', 'auto-maximum', 0)}</calcext:data-bar>`);
   if (r.type === 'colorScale') { const c = r.colors || ['F8B4AE', 'A8DAB5']; return wrap(`<calcext:color-scale>${c.map((x, i) => entry('color-scale-entry', i === 0 ? 'minimum' : i === c.length - 1 ? 'maximum' : 'percentile', i && i < c.length - 1 ? 50 : 0, x)).join('')}</calcext:color-scale>`); }
   if (r.type === 'icons') return wrap(`<calcext:icon-set calcext:icon-set-type="${{ lights: '3TrafficLights1', marks: '3Symbols2' }[r.set] || '3Arrows'}">${[0, 33, 67].map(v => entry('formatting-entry', 'percent', v)).join('')}</calcext:icon-set>`);
   const n = +r.val || 10, v = { gt: () => '>' + val(r.val), ge: () => '>=' + val(r.val), lt: () => '<' + val(r.val), le: () => '<=' + val(r.val), eq: () => '=' + val(r.val), ne: () => '!=' + val(r.val), between: () => 'between(' + val(r.val) + ',' + val(r.val2) + ')', dup: () => 'duplicate', uniq: () => 'unique', top: () => 'top-' + (r.percent ? 'percent' : 'elements') + '(' + n + ')', bottom: () => 'bottom-' + (r.percent ? 'percent' : 'elements') + '(' + n + ')', above: () => 'above-average', below: () => 'below-average', contains: () => 'contains-text("' + String(r.val).replace(/"/g, '""') + '")', blank: () => 'formula-is(' + F('LEN(TRIM(' + first + '))=0') + ')', formula: () => 'formula-is(' + F(r.formula) + ')' }[r.type];
   if (!v) return ''; const look = css({ bg: r.bg, color: r.color, b: r.b }); let st = styles.find(s => s[1] === look); if (!st) styles.push(st = ['서식' + (styles.length + 1), look]);
   return wrap(`<calcext:condition calcext:apply-style-name="${st[0]}" calcext:value="${e(v())}" calcext:base-cell-address="${e(sheetQ(sheet) + '.' + first)}"/>`);
  }).filter(Boolean);
  return out.length ? `<calcext:conditional-formats>${out.join('')}</calcext:conditional-formats>` : '';
 }
 // split at commas that are not inside quotes or brackets
 function args(s) { const out = ['']; let q = false, d = 0; for (const c of s) { if (c === '"') q = !q; if (!q) { if (/[([{]/.test(c)) d++; else if (/[)\]}]/.test(c)) d--; else if ((c === ',' || c === ';') && !d) { out.push(''); continue; } } out[out.length - 1] += c; } return out.map(x => x.trim()); }
 // toXl turns 'of:=[.A1]' into '=A1'; look gives what a named cell style looks like
 function readCf(table, toXl, look) {
  const out = [], hex = c => (X().toHex(c || '') || '').toUpperCase(), box = X().kid(table, 'conditional-formats');
  const V = s => { s = s.trim(); if (/^"[\s\S]*"$/.test(s)) return s.slice(1, -1).replace(/""/g, '"'); return s !== '' && !isNaN(s) ? s : toXl('of:=' + s); };
  for (const f of X().kids(box, 'conditional-format')) for (const range of (X().attr(f, 'target-range-address') || '').split(/\s+(?=(?:[^']*'[^']*')*[^']*$)/).map(r => r.split(/:(?=(?:[^']*'[^']*')*[^']*$)/).map(a => a.replace(/^.*\./, '').replace(/\$/g, '')).join(':')).filter(r => /^[A-Z]+\d+(:[A-Z]+\d+)?$/.test(r))) for (const c of X().kids(f)) {
   const n = X().ln(c), one = range.split(':'), rg = one[1] === one[0] ? one[0] : range;
   if (n === 'data-bar') out.push({ range: rg, type: 'dataBar', barColor: hex(X().attr(c, 'positive-color')) || '0B57D0' });
   else if (n === 'color-scale') { const cs = X().kids(c, 'color-scale-entry').map(x => hex(X().attr(x, 'color'))).filter(Boolean); if (cs.length > 1) out.push({ range: rg, type: 'colorScale', colors: cs }); }
   else if (n === 'icon-set') { const t = X().attr(c, 'icon-set-type') || ''; out.push({ range: rg, type: 'icons', set: /Arrow|Triangle/.test(t) ? 'arrows' : /Symbol/.test(t) ? 'marks' : 'lights' }); }
   else if (n === 'condition') {
    const s = (X().attr(c, 'value') || '').trim(), st = look(X().attr(c, 'apply-style-name')), put = o => out.push(Object.assign({ range: rg }, o, st)); let m;
    if (s === 'duplicate') put({ type: 'dup' }); else if (s === 'unique') put({ type: 'uniq' }); else if (/^above-/.test(s)) put({ type: 'above' }); else if (/^below-/.test(s)) put({ type: 'below' });
    else if ((m = /^(top|bottom)-(elements|percent)\((\d+)/.exec(s))) put(Object.assign({ type: m[1], val: m[3] }, m[2] === 'percent' ? { percent: 1 } : {}));
    else if ((m = /^contains-text\(([\s\S]*)\)$/.exec(s))) put({ type: 'contains', val: V(m[1]) });
    else if ((m = /^between\(([\s\S]*)\)$/.exec(s))) { const a = args(m[1]); put({ type: 'between', val: V(a[0]), val2: V(a[1] || '') }); }
    else if ((m = /^formula-is\(([\s\S]*)\)$/.exec(s))) { const x = toXl('of:=' + m[1]).slice(1); put(/^LEN\(TRIM\([A-Z]+\d+\)\)=0$/.test(x) ? { type: 'blank' } : { type: 'formula', formula: x }); }
    else if ((m = /^(>=|<=|!=|<>|=|>|<)([\s\S]+)$/.exec(s))) put({ type: { '>=': 'ge', '<=': 'le', '!=': 'ne', '<>': 'ne', '=': 'eq', '>': 'gt', '<': 'lt' }[m[1]], val: V(m[2]) });
   }
  }
  return out;
 }
 // filter arrows and the values they keep
 function filterXml(sheets) {
  const one = sheets.map((s, i) => { if (!s.filter) return ''; const a = FM().parseAddr(s.filter.range.split(':')[0]), keep = s.filter.keep || {}, cols = Object.keys(keep).sort((x, y) => x - y);
   return `<table:database-range table:name="__Anonymous_Sheet_DB__${i}" table:target-range-address="${e(area(s.name || '시트' + (i + 1), s.filter.range))}" table:display-filter-buttons="true">` + (cols.length ? '<table:filter><table:filter-and>' + cols.map(c => `<table:filter-condition table:field-number="${c - a.c}" table:value="${e(keep[c][0] || '')}" table:operator="=">${keep[c].map(v => `<table:filter-set-item table:value="${e(v)}"/>`).join('')}</table:filter-condition>`).join('') + '</table:filter-and></table:filter>' : '') + '</table:database-range>'; }).join('');
  return one && `<table:database-ranges>${one}</table:database-ranges>`;
 }
 function readFilter(ss, sheet) {
  const box = X().kid(ss, 'database-ranges'); for (const d of box ? X().kids(box, 'database-range') : []) {
   if (X().attr(d, 'display-filter-buttons') !== 'true') continue; const m = /^\$?('(?:[^']|'')+'|[^.]+)\.\$?([A-Z]+)\$?(\d+):(?:\$?(?:'(?:[^']|'')+'|[^.:]*))?\.\$?([A-Z]+)\$?(\d+)$/.exec(X().attr(d, 'target-range-address') || ''); if (!m || m[1].replace(/^'|'$/g, '').replace(/''/g, "'") !== sheet) continue;
   const f = X().kid(d, 'filter'), all = f ? X().all(f, 'filter-condition') : [], c0 = FM().colIndex(m[2]), keep = {}; let live = !(f && X().all(f, 'filter-or').length); for (const c of all) { const n = c0 + +X().attr(c, 'field-number'); if (X().attr(c, 'operator') !== '=' || keep[n]) { live = false; break; } const set = X().kids(c, 'filter-set-item'); keep[n] = set.length ? set.map(x => X().attr(x, 'value') || '') : [X().attr(c, 'value') || '']; }
   return { range: m[2] + m[3] + ':' + m[4] + m[5], live, keep: live ? keep : {} };
  } return null;
 }
 root.WOdfCalc = { filterXml, readFilter, NS, styleXml, dataStyles, readFmt, cfXml, readCf, sheetQ };
})(typeof window !== 'undefined' ? window : globalThis);
