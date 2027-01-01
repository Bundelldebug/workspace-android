// Small namespace-agnostic XML helpers used by every format codec.
(function (root) {
 'use strict';
 function parse(text) {
  const doc = new DOMParser().parseFromString(String(text || '').replace(/^﻿/, ''), 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err && !doc.documentElement) throw new Error(WT('XML을 읽지 못했습니다.'));
  return doc;
 }
 const ln = el => el && (el.localName || String(el.nodeName).replace(/^.*:/, ''));
 function kids(el, name) {
  const out = [];
  if (!el) return out;
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (!name || ln(c) === name) out.push(c);
  return out;
 }
 function kid(el, name) {
  if (!el) return null;
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (ln(c) === name) return c;
  return null;
 }
 function path(el, ...names) {
  let cur = el;
  for (const n of names) { cur = kid(cur, n); if (!cur) return null; }
  return cur;
 }
 // files that say one thing for the program that wrote them and another for everybody else: keep what everybody else reads
 function plain(el) {
  for (const a of all(el, 'AlternateContent')) { const f = kid(a, 'Fallback') || kid(a, 'Choice'); a.replaceWith(...(f ? Array.from(f.childNodes) : [])); }
  return el;
 }
 // all descendants with local name
 function all(el, name) {
  if (!el) return [];
  return Array.from(el.getElementsByTagNameNS('*', name));
 }
 function attr(el, name) {
  if (!el || !el.attributes) return null;
  if (el.hasAttribute(name)) return el.getAttribute(name);
  for (const a of el.attributes) if ((a.localName || a.name) === name || a.name.endsWith(':' + name)) return a.value;
  return null;
 }
 // relationship id (r:id) — never the plain id attribute that sits next to it
 function rid(el) {
  if (!el || !el.attributes) return null;
  for (const a of el.attributes) if ((a.localName === 'id') && a.namespaceURI && /relationships/.test(a.namespaceURI)) return a.value;
  for (const a of el.attributes) if (/^r:id$/i.test(a.name)) return a.value;
  return attr(el, 'id');
 }
 const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
 const escHtml = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
 function relsMap(text, base) {
  const map = {};
  if (!text) return map;
  const doc = parse(text);
  for (const r of all(doc, 'Relationship')) {
   const target = attr(r, 'Target') || '';
   const mode = attr(r, 'TargetMode');
   map[attr(r, 'Id')] = { type: (attr(r, 'Type') || '').replace(/^.*\//, ''), target: mode === 'External' ? target : resolve(base, target), external: mode === 'External' };
  }
  return map;
 }
 function resolve(base, target) {
  if (!target) return target;
  if (target.startsWith('/')) return target.slice(1);
  const parts = (base ? base.split('/') : []);
  for (const seg of target.split('/')) {
   if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
 }
 const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff', emf: 'image/emf', wmf: 'image/wmf' };
 const mimeOf = name => MIME[String(name).toLowerCase().replace(/^.*\./, '')] || 'application/octet-stream';
 function dataUrl(bytes, name) { return 'data:' + mimeOf(name) + ';base64,' + root.WZip.b64encode(bytes); }
 function parseDataUrl(url) {
  const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(url || '');
  if (!m) return null;
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/webp': 'png', 'image/svg+xml': 'svg' }[m[1]] || 'png';
  const bytes = m[2] ? root.WZip.b64decode(m[3]) : new TextEncoder().encode(decodeURIComponent(m[3]));
  return { mime: m[1], ext, bytes };
 }
 // CSS color helpers
 function toHex(c) {
  if (!c) return null;
  c = String(c).trim().toLowerCase();
  if (c === 'transparent' || c === 'inherit' || c === 'initial') return null;
  let m = /^#([0-9a-f]{3})$/.exec(c);
  if (m) return m[1].split('').map(x => x + x).join('').toUpperCase();
  m = /^#([0-9a-f]{6})/.exec(c);
  if (m) return m[1].toUpperCase();
  m = /^rgba?\(([^)]+)\)/.exec(c);
  if (m) {
   const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
   if (p.length >= 4 && p[3] === 0) return null;
   return p.slice(0, 3).map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  const named = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', grey: '808080', orange: 'FFA500', purple: '800080', navy: '000080', teal: '008080', maroon: '800000', silver: 'C0C0C0', lime: '00FF00', aqua: '00FFFF', cyan: '00FFFF', magenta: 'FF00FF', fuchsia: 'FF00FF', olive: '808000' };
  return named[c] || null;
 }
 // length → points
 function toPt(v, basePt) {
  if (v == null || v === '') return null;
  const m = /^(-?[\d.]+)\s*(pt|px|em|rem|%|cm|mm|in)?$/.exec(String(v).trim());
  if (!m) return null;
  const n = parseFloat(m[1]);
  switch (m[2]) {
   case 'px': return n * 0.75;
   case 'em': case 'rem': return n * (basePt || 11);
   case '%': return n / 100 * (basePt || 11);
   case 'cm': return n * 28.3465;
   case 'mm': return n * 2.83465;
   case 'in': return n * 72;
   default: return n;
  }
 }
 root.WXml = { plain, parse, ln, kids, kid, path, all, attr, rid, esc, escHtml, relsMap, resolve, mimeOf, dataUrl, parseDataUrl, toHex, toPt };
})(typeof window !== 'undefined' ? window : globalThis);
