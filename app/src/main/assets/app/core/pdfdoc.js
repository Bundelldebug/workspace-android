// Reads PDF files (objects, pages, words with their places, pictures) and writes new ones out of their pages without turning them into pictures.
(function (root) {
 'use strict';
 // widths of the letters (32 …) in the fonts every PDF reader brings along, for files that leave them out
 const HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584], TIMES = [250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,921,722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541];
 const WS = /[\0\t\n\f\r ]/, END = /[\0\t\n\f\r ()<>[\]{}/%]/, enc = new TextEncoder();
 const latin = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return s; };
 const bytes = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
 // values: number, boolean, null, [array], {n: name}, {s: string}, {r: object number}, {d: dictionary}, {d, start | raw}: stream, {op}: anything else
 class Lex {
  constructor(s, p) { this.s = s; this.p = p || 0; }
  skip() { const s = this.s; for (;;) { const c = s[this.p]; if (c === undefined) return; if (WS.test(c)) this.p++; else if (c === '%') { while (this.p < s.length && s[this.p] !== '\n' && s[this.p] !== '\r') this.p++; } else return; } }
  next() {
   this.skip(); const s = this.s, c = s[this.p]; if (c === undefined) return undefined;
   if (c === '/') { const a = ++this.p; while (this.p < s.length && !END.test(s[this.p])) this.p++; return { n: s.slice(a, this.p) }; }
   if (c === '(') return this.text();
   if (c === '<') { if (s[this.p + 1] === '<') { this.p += 2; return this.dict(); } const e = s.indexOf('>', this.p), hex = s.slice(this.p + 1, e < 0 ? s.length : e).replace(/[^0-9a-f]/gi, ''); this.p = e < 0 ? s.length : e + 1; let o = ''; for (let i = 0; i < hex.length; i += 2) o += String.fromCharCode(parseInt((hex.substr(i, 2) + '0').slice(0, 2), 16)); return { s: o }; }
   if (c === '[') { this.p++; const a = []; for (;;) { const v = this.next(); if (v === undefined || v && v.op === ']') return a; if (v && v.op === 'R' && a.length > 1) { a.pop(); a.push({ r: a.pop() }); } else a.push(v); } }
   if (c === ']' || c === '{' || c === '}' || c === ')') { this.p++; return { op: c }; } if (c === '>') { this.p += s[this.p + 1] === '>' ? 2 : 1; return { op: '>>' }; }
   const a = this.p; while (this.p < s.length && !END.test(s[this.p])) this.p++; const w = s.slice(a, this.p);
   if (/^[+-]*\d*\.?\d*(-\d*)?$/.test(w) && /\d/.test(w)) { const v = parseFloat(w.replace(/^[+-]*(?=[+-])/, '')); return isFinite(v) ? v : 0; } return w === 'true' ? true : w === 'false' ? false : w === 'null' ? null : { op: w };
  }
  text() {
   const s = this.s; let o = '', deep = 1; this.p++;
   for (; this.p < s.length; this.p++) {
    let c = s[this.p]; if (c === '(') deep++; else if (c === ')') { if (!--deep) { this.p++; break; } }
    else if (c === '\\') { c = s[++this.p]; const k = 'nrtbf'.indexOf(c); if (k >= 0) c = '\n\r\t\b\f'[k]; else if (c >= '0' && c <= '7') { const m = /^[0-7]{1,3}/.exec(s.substr(this.p, 3))[0]; this.p += m.length - 1; c = String.fromCharCode(parseInt(m, 8) & 255); } else if (c === '\r') { if (s[this.p + 1] === '\n') this.p++; continue; } else if (c === '\n') continue; else if (c === undefined) break; }
    o += c;
   }
   return { s: o };
  }
  dict() {
   const d = {}, l = []; for (;;) { const v = this.next(); if (v === undefined || v && v.op === '>>') break; if (v && v.op === 'R' && l.length > 1) { l.pop(); l.push({ r: l.pop() }); } else l.push(v); }
   for (let i = 0; i + 1 < l.length; i += 2) if (l[i] && l[i].n != null) d[l[i].n] = l[i + 1]; else i--; return { d };
  }
 }
 // what can be unpacked is kept even when the end of the data is damaged
 async function inflate(u8) {
  for (const kind of ['deflate', 'deflate-raw']) {
   const out = []; let n = 0; try { const ds = new DecompressionStream(kind), w = ds.writable.getWriter(), r = ds.readable.getReader(); w.write(u8).catch(() => {}); w.close().catch(() => {}); for (;;) { const q = await r.read(); if (q.done) break; out.push(q.value); n += q.value.length; } } catch (_) { /* damaged or extra bytes at the end */ }
   if (n) { const o = new Uint8Array(n); let p = 0; for (const c of out) { o.set(c, p); p += c.length; } return o; }
  } return new Uint8Array(0);
 }
 async function deflate(u8) { const q = new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'))); return new Uint8Array(await q.arrayBuffer()); }
 function predict(u, o) {
  const k = o.Predictor || 1; if (k < 2) return u; const colors = o.Colors || 1, bits = o.BitsPerComponent || 8, bpp = Math.max(1, colors * bits >> 3), row = Math.ceil((o.Columns || 1) * colors * bits / 8);
  if (k === 2) { if (bits === 8) for (let y = 0; y + row <= u.length; y += row) for (let x = bpp; x < row; x++) u[y + x] += u[y + x - bpp]; return u; }
  const h = Math.ceil(u.length / (row + 1)), out = new Uint8Array(h * row);
  for (let y = 0; y < h; y++) { const t = u[y * (row + 1)], at = y * row; for (let x = 0; x < row; x++) { const v = u[y * (row + 1) + 1 + x] || 0, a = x >= bpp ? out[at + x - bpp] : 0, b = y ? out[at + x - row] : 0, c = y && x >= bpp ? out[at + x - row - bpp] : 0; let q = 0; if (t === 1) q = a; else if (t === 2) q = b; else if (t === 3) q = a + b >> 1; else if (t === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; } out[at + x] = v + q; } } return out;
 }
 function lzw(u, early) { const out = []; let bits = 0, n = 0, w = 9, tab = [], prev = null; const reset = () => { tab = Array.from({ length: 256 }, (_, i) => [i]); tab.push(null, null); w = 9; prev = null; }; reset(); for (const b of u) { bits = bits << 8 | b; n += 8; while (n >= w) { const c = bits >> n - w & (1 << w) - 1; n -= w; bits &= (1 << n) - 1; if (c === 256) { reset(); continue; } if (c === 257) return Uint8Array.from(out); const e = c < tab.length ? tab[c] : prev && prev.concat(prev[0]); if (!e) return Uint8Array.from(out); for (const x of e) out.push(x); if (prev) tab.push(prev.concat(e[0])); prev = e; const q = tab.length + early; w = q >= 2048 ? 12 : q >= 1024 ? 11 : q >= 512 ? 10 : 9; } } return Uint8Array.from(out); }
 const a85 = s => { const out = []; let g = []; for (const c of s) { if (c === '~') break; if (c === 'z' && !g.length) { out.push(0, 0, 0, 0); continue; } const v = c.charCodeAt(0) - 33; if (v < 0 || v > 84) continue; g.push(v); if (g.length === 5) { const n = g.reduce((a, b) => a * 85 + b, 0); out.push(n / 16777216 & 255, n >> 16 & 255, n >> 8 & 255, n & 255); g = []; } } if (g.length > 1) { const k = g.length; while (g.length < 5) g.push(84); const n = g.reduce((a, b) => a * 85 + b, 0); out.push(...[n / 16777216 & 255, n >> 16 & 255, n >> 8 & 255].slice(0, k - 1)); } return Uint8Array.from(out); };

 class Pdf {
  static async open(u8, password) {
   const p = new Pdf(); p.u8 = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8); p.s = latin(p.u8); p.at = new Map(); p.done = new Map(); p.packs = new Map(); p.trailer = {};
   p.password = password || ''; let ok = false; try { await p.chain(); await p.unlock(); ok = !!(p.dictOf(await p.get(p.trailer.Root)).Pages); } catch (_) { if (_ && _.locked) throw _; ok = false; }
   if (!ok) { await p.scan(); if (p.trailer.Encrypt && !p.key) { await p.unlock(); await p.scan(); } if (!p.trailer.Root) throw new Error(WT('PDF의 구조를 읽지 못했습니다.')); }
   p.pages = []; await p.walk(p.dictOf(await p.get(p.trailer.Root)).Pages, {}, new Set()); if (!p.pages.length) { await p.scan(); p.pages = []; await p.walk(p.dictOf(await p.get(p.trailer.Root)).Pages, {}, new Set()); } if (!p.pages.length) throw new Error(WT('PDF에서 쪽을 찾지 못했습니다.')); return p;
  }
  async unlock() {
   const e = this.trailer.Encrypt; if (!e || this.key) return; const all = async (v, n) => { v = await this.get(v); if (n < 5 && v && v.d && v.start == null) { const o = {}; for (const k in v.d) o[k] = await all(v.d[k], n + 1); return o; } return v; }, d = await all(e, 0), id = await this.deep(this.trailer.ID);
   this.key = root.WPdfLock.open(d, bytes(id && id[0] && id[0].s || ''), this.password); this.lockAt = e.r; if (!this.key) { const x = new Error(WT('암호로 보호된 PDF입니다.')); x.locked = true; throw x; } this.done.clear(); this.packs.clear();
  }
  dictOf(v) { return v && v.d || {}; }
  async chain() {
   const m = this.s.lastIndexOf('startxref'), seen = new Set(), todo = [parseInt(this.s.slice(m + 9, m + 40), 10)]; if (m < 0) throw 0;
   while (todo.length) {
    const at = todo.shift(); if (!(at >= 0) || seen.has(at)) continue; seen.add(at); const lx = new Lex(this.s, at); let d;
    if (/^\s*xref/.test(this.s.substr(at, 12))) {
     lx.p = this.s.indexOf('xref', at) + 4; for (;;) { const a = lx.next(); if (a && a.op === 'trailer') break; const n = lx.next(); if (typeof a !== 'number' || typeof n !== 'number') throw 0; for (let i = 0; i < n; i++) { const o = lx.next(); lx.next(); const k = lx.next(); if (k && k.op === 'n' && o > 0 && !this.at.has(a + i)) this.at.set(a + i, { p: o }); else if (k && k.op === 'f' && !this.at.has(a + i)) this.at.set(a + i, null); } } d = lx.next().d; if (d.XRefStm) todo.push(d.XRefStm);
    } else {
     const st = await this.object(at); if (!st.d || !st.d.W) throw 0; d = st.d; const u = await this.data(st), W = d.W, ix = d.Index || [0, d.Size]; let q = 0; const num = w => { let v = 0; for (let i = 0; i < w; i++) v = v * 256 + u[q++]; return v; };
     for (let k = 0; k < ix.length; k += 2) for (let i = 0; i < ix[k + 1] && q < u.length; i++) { const t = W[0] ? num(W[0]) : 1, a = num(W[1]), b = num(W[2]), id = ix[k] + i; if (this.at.has(id)) continue; this.at.set(id, t === 1 ? { p: a } : t === 2 ? { pack: a, i: b } : null); }
    }
    for (const k in d) if (this.trailer[k] === undefined) this.trailer[k] = d[k]; if (d.Prev != null) todo.push(d.Prev);
   }
  }
  // a damaged table: look for the objects themselves
  async scan() {
   this.at.clear(); this.done.clear(); this.packs.clear(); const re = /(?:^|[\0\t\n\f\r >])(\d{1,8})[\0\t\n\f\r ]+\d{1,5}[\0\t\n\f\r ]+obj\b/g; let m; while ((m = re.exec(this.s))) this.at.set(+m[1], { p: m.index + m[0].search(/\d/) });
   const tr = /trailer/g; while ((m = tr.exec(this.s))) { const v = new Lex(this.s, m.index + 7).next(); if (v && v.d) Object.assign(this.trailer, v.d); }
   for (const [id] of Array.from(this.at)) { let v; try { v = await this.get({ r: id }); } catch (_) { continue; } const t = v && v.d && v.d.Type && v.d.Type.n; if (t === 'Catalog') this.trailer.Root = { r: id }; if (t === 'XRef' && v.d.Encrypt) this.trailer.Encrypt = v.d.Encrypt; if (t === 'ObjStm') { const l = await this.pack(id); l.forEach((o, i) => { if (!this.at.has(o.id)) this.at.set(o.id, { pack: id, i }); if (o.v && o.v.d && o.v.d.Type && o.v.d.Type.n === 'Catalog') this.trailer.Root = { r: o.id }; }); } }
  }
  async object(p) {
   const lx = new Lex(this.s, p), id = lx.next(), gen = lx.next(), k = lx.next(); if (!k || k.op !== 'obj') throw new Error(WT('객체 없음')); const v = lx.next(); if (this.key && id !== this.lockAt) { const open = q => { if (Array.isArray(q)) q.forEach(open); else if (q && q.s != null) q.s = this.key.str(q.s, id, gen); else if (q && q.d) for (const z in q.d) open(q.d[z]); }; open(v); } if (!v || !v.d) return v; lx.skip(); if (this.s.substr(lx.p, 6) !== 'stream') return v;
   let a = lx.p + 6; if (this.s[a] === '\r') a++; if (this.s[a] === '\n') a++; let n = v.d.Length; if (n && n.r != null) n = await this.get(n); if (!(n >= 0) || !/^\s*endstream/.test(this.s.substr(a + n, 14))) { let e = this.s.indexOf('endstream', a); if (e < 0) e = this.s.length; n = e - a; if (this.s[a + n - 1] === '\n') n--; if (this.s[a + n - 1] === '\r') n--; } v.start = a; v.len = n; if (this.key && (v.d.Type || {}).n !== 'XRef') v.own = [id, gen]; return v;
  }
  async pack(id) { if (!this.packs.has(id)) { const st = await this.get({ r: id }), s = latin(await this.data(st)), lx = new Lex(s), l = []; for (let i = 0; i < st.d.N; i++) l.push([lx.next(), lx.next()]); this.packs.set(id, l.map(([n, o]) => ({ id: n, v: new Lex(s, st.d.First + o).next() }))); } return this.packs.get(id); }
  async get(v) {
   for (let hop = 0; v && v.r != null && hop < 20; hop++) { const id = v.r; if (!this.done.has(id)) { const w = this.at.get(id); let o = null; if (w) { if (w.pack != null) { const l = await this.pack(w.pack), q = l[w.i] && l[w.i].id === id ? l[w.i] : l.find(x => x.id === id); o = q ? q.v : null; } else { try { o = await this.object(w.p); } catch (_) { o = null; } } } this.done.set(id, o); } v = this.done.get(id); } return v === undefined ? null : v;
  }
  async deep(v) { v = await this.get(v); if (Array.isArray(v)) return Promise.all(v.map(x => this.get(x))); return v; }
  async raw(st) {
   if (st.raw) return st.raw; let u = this.u8.subarray(st.start, st.start + st.len); if (!st.own) return u; const f = await this.deep(st.d.Filter); if ((Array.isArray(f) ? f : [f]).some(x => x && x.n === 'Crypt')) return u; return st.raw = await this.key.stream(u, st.own[0], st.own[1]);
  }
  // unpacked bytes; stops in front of a picture format (left in st.last)
  async data(st) {
   let u = await this.raw(st), f = await this.deep(st.d.Filter), o = await this.deep(st.d.DecodeParms || st.d.DP); f = f == null ? [] : Array.isArray(f) ? f : [f]; o = Array.isArray(o) ? o : [o]; st.last = null;
   for (let i = 0; i < f.length; i++) { const n = f[i].n, opt = {}, src = this.dictOf(o[i]); for (const k in src) opt[k] = await this.get(src[k]); if (n === 'FlateDecode' || n === 'Fl') u = predict(await inflate(u), opt); else if (n === 'LZWDecode' || n === 'LZW') u = predict(lzw(u, opt.EarlyChange === 0 ? 0 : 1), opt); else if (n === 'ASCII85Decode' || n === 'A85') u = a85(latin(u).replace(/^\s*<~/, '')); else if (n === 'ASCIIHexDecode' || n === 'AHx') u = bytes(new Lex('<' + latin(u).replace(/>[\s\S]*/, '') + '>').next().s); else { st.last = n; break; } } return u;
  }
  async walk(ref, up, seen) {
   if (ref && ref.r != null) { if (seen.has(ref.r)) return; seen.add(ref.r); } const v = await this.get(ref), d = this.dictOf(v); if (!v || !v.d) return; const got = Object.assign({}, up); for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) if (d[k] != null) got[k] = d[k];
   const kids = await this.get(d.Kids); if (Array.isArray(kids)) { for (const k of kids) await this.walk(k, got, seen); return; }
   const four = async q => { const b = await this.deep(q); if (!Array.isArray(b) || b.length < 4 || b.some(x => typeof x !== 'number')) return null; return [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])]; };
   const media = await four(got.MediaBox) || [0, 0, 612, 792]; let box = await four(got.CropBox) || media; box = [Math.max(box[0], media[0]), Math.max(box[1], media[1]), Math.min(box[2], media[2]), Math.min(box[3], media[3])]; if (box[2] - box[0] < 1 || box[3] - box[1] < 1) box = media;
   const rot = ((Math.round((await this.get(got.Rotate) || 0) / 90) * 90) % 360 + 360) % 360, w = box[2] - box[0], hh = box[3] - box[1]; this.pages.push({ d, res: got.Resources, box, rot, w: rot % 180 ? hh : w, h: rot % 180 ? w : hh });
  }
  async content(pg) { const c = await this.get(pg.d.Contents), l = Array.isArray(c) ? c : c ? [c] : [], out = []; for (const x of l) { const st = await this.get(x); if (st && st.d && (st.start != null || st.raw)) out.push(latin(await this.data(st))); } return out.join('\n'); }
  async font(ref) {
   const key = ref && ref.r != null ? ref.r : ref; this.fonts = this.fonts || new Map(); if (this.fonts.has(key)) return this.fonts.get(key);
   const d = this.dictOf(await this.get(ref)), f = { w: new Map(), dw: 0, map: new Map(), two: false, name: '', dec: null }; this.fonts.set(key, f); let desc = this.dictOf(await this.get(d.FontDescriptor)), e = await this.get(d.Encoding);
   if (d.Subtype && d.Subtype.n === 'Type0') {
    f.two = true; const k = this.dictOf((await this.deep(d.DescendantFonts) || [])[0]); desc = this.dictOf(await this.get(k.FontDescriptor)); const dw = await this.get(k.DW); f.dw = typeof dw === 'number' ? dw : 1000; const W = await this.get(k.W); if (Array.isArray(W)) for (let i = 0; i < W.length;) { const a = await this.get(W[i]), b = await this.get(W[i + 1]); if (Array.isArray(b)) { for (let j = 0; j < b.length; j++) f.w.set(a + j, await this.get(b[j])); i += 2; } else { const w = await this.get(W[i + 2]); for (let c = a; c <= b && c - a < 70000; c++) f.w.set(c, w); i += 3; } }
    const cm = e && e.n || ''; if (cm && !/^Identity/.test(cm)) { f.dw = 1000; f.w.clear(); f.enc = /UTF16/.test(cm) || /UCS2/.test(cm) ? 'utf-16be' : /^KSC/.test(cm) ? 'euc-kr' : /RKSJ/.test(cm) ? 'shift_jis' : /^GB/.test(cm) ? 'gbk' : /B5|ETen|HKscs/.test(cm) ? 'big5' : ''; }
   } else {
    const a = await this.get(d.FirstChar) || 0, W = await this.deep(d.Widths); if (Array.isArray(W)) W.forEach((w, i) => { if (typeof w === 'number') f.w.set(a + i, w); }); f.dw = desc.MissingWidth || (Array.isArray(W) ? 0 : 500); if (!Array.isArray(W)) { const n = String(d.BaseFont && d.BaseFont.n || ''); if (/courier/i.test(n)) f.dw = 600; else { const l = /helvetica|arial/i.test(n) ? HELV : /times/i.test(n) ? TIMES : null; if (l) l.forEach((w, i) => f.w.set(32 + i, w)); } } if (d.Subtype && d.Subtype.n === 'Type3') { const m = await this.deep(d.FontMatrix); f.unit = Array.isArray(m) ? Math.abs(m[0]) || .001 : .001; }
    const base = e && e.n || this.dictOf(e).BaseEncoding && this.dictOf(e).BaseEncoding.n, t = new TextDecoder(base === 'MacRomanEncoding' ? 'macintosh' : 'windows-1252'); f.simple = Array.from({ length: 256 }, (_, i) => t.decode(Uint8Array.of(i))); const diff = await this.get(this.dictOf(e).Differences); if (Array.isArray(diff)) { let c = 0; for (const x of diff) if (typeof x === 'number') c = x; else if (x && x.n != null) f.simple[c++] = glyph(x.n); }
   }
   f.name = String(d.BaseFont && d.BaseFont.n || '').replace(/^[A-Z]{6}\+/, ''); f.bold = /bold|black|heavy|,b/i.test(f.name) || (desc.FontWeight || 0) >= 600; f.italic = /ital|obli/i.test(f.name) || !!((desc.Flags || 0) & 64);
   const tu = await this.get(d.ToUnicode); if (tu && tu.d && (tu.start != null || tu.raw)) cmap(latin(await this.data(tu)), f); return f;
  }
  // every piece of text on a page: { t, x, y, x1, size, bold, italic, ang } — places are counted from the top left of the page as it is shown
  async words(pg) {
   const out = [], pics = [], rules = [], dots = [], [x0, y0, x1, y1] = pg.box, turn = { 0: [1, 0, 0, -1, -x0, y1], 90: [0, 1, 1, 0, -y0, -x0], 180: [-1, 0, 0, 1, x1, -y0], 270: [0, -1, -1, 0, y1, x1] }[pg.rot], mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
   const run = async (src, resRef, base, deep) => {
    const res = this.dictOf(await this.get(resRef)), fonts = this.dictOf(await this.get(res.Font)), xo = this.dictOf(await this.get(res.XObject)), lx = new Lex(src); let g = { m: base, f: null, fs: 1, c: 0, w: 0, z: 1, l: 0, r: 0, k: 0 }, tm = [1, 0, 0, 1, 0, 0], lm = tm, a = []; const stack = [], marks = []; let path = [], sub1 = null, said = null; // said: the words a file gives for signs that cannot be read
    const pt = (x, y) => [g.m[0] * x + g.m[2] * y + g.m[4], g.m[1] * x + g.m[3] * y + g.m[5]], seg = (a, b, w) => { if (rules.length > 30000) return; const f = w / 2; if (Math.abs(a[1] - b[1]) < .6 || Math.abs(a[0] - b[0]) < .6) rules.push({ x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) }); };
    const paint = (fill, stroke) => { for (const s of path) { if (s.length < 2) continue; if (fill || s.curve) { const X = s.map(q => q[0]), Y = s.map(q => q[1]), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), d = Math.max(...Y); if (b - a > 1.4 && b - a < 9 && Math.abs(b - a - d + c) < .8 && dots.length < 5000) dots.push({ x: a, y: c, w: b - a, h: d - c, line: !fill }); } if (s.curve) continue; if (stroke) for (let i = 1; i < s.length; i++) seg(s[i - 1], s[i], 1); if (fill) { const xs = s.map(q => q[0]), ys = s.map(q => q[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys); if (b - a < 2.6 !== d - c < 2.6 && rules.length < 30000) rules.push(b - a < 2.6 ? { x0: (a + b) / 2, x1: (a + b) / 2, y0: c, y1: d } : { x0: a, x1: b, y0: (c + d) / 2, y1: (c + d) / 2 }); } } path = []; sub1 = null; };
    const show = q => {
     if (!g.f || !q || q.s == null) return; const f = g.f, u = f.unit || .001, T = mul([g.fs * g.z, 0, 0, g.fs, 0, g.r], mul(tm, g.m)); let t = '', adv = 0;
     for (const [code, len, ch] of codes(f, q.s)) { t += ch; adv += (f.w.has(code) ? f.w.get(code) : f.dw) * u * g.fs + g.c + (len === 1 && code === 32 ? g.w : 0); }
     if (said) { t = said.t; said.t = ''; }
     const step = adv * g.z; tm = mul([1, 0, 0, 1, step, 0], tm); const e = mul([1, 0, 0, 1, 0, g.r], mul(tm, g.m)), size = Math.hypot(T[2], T[3]), ang = Math.round(Math.atan2(T[1], T[0]) * 180 / Math.PI); if (t && size > .5 && out.length < 200000) out.push({ t, x: T[4], y: T[5], x1: e[4], size, bold: f.bold || g.k === 2, italic: f.italic, ang, ghost: g.k === 3 || g.k === 7 });
    };
    for (let v; (v = lx.next()) !== undefined;) {
     if (!v || v.op === undefined) { a.push(v); if (a.length > 200) a.shift(); continue; } const n = a, [p, q] = n;
     switch (v.op) {
      case 'q': stack.push(Object.assign({}, g)); break; case 'Q': if (stack.length) g = stack.pop(); break; case 'cm': if (n.length > 5) g.m = mul(n.slice(-6), g.m); break;
      case 'BT': tm = lm = [1, 0, 0, 1, 0, 0]; break; case 'Tf': if (p && p.n != null) { g.f = fonts[p.n] ? await this.font(fonts[p.n]) : null; g.fs = +q || 0; } break;
      case 'Td': tm = lm = mul([1, 0, 0, 1, +p || 0, +q || 0], lm); break; case 'TD': g.l = -q || 0; tm = lm = mul([1, 0, 0, 1, +p || 0, +q || 0], lm); break; case 'Tm': if (n.length > 5) tm = lm = n.slice(-6); break; case 'T*': tm = lm = mul([1, 0, 0, 1, 0, -g.l], lm); break;
      case 'Tc': g.c = +p || 0; break; case 'Tw': g.w = +p || 0; break; case 'Tz': g.z = (+p || 100) / 100; break; case 'TL': g.l = +p || 0; break; case 'Ts': g.r = +p || 0; break; case 'Tr': g.k = +p || 0; break;
      case 'Tj': show(p); break; case "'": tm = lm = mul([1, 0, 0, 1, 0, -g.l], lm); show(p); break; case '"': g.w = +p || 0; g.c = +q || 0; tm = lm = mul([1, 0, 0, 1, 0, -g.l], lm); show(n[2]); break;
      case 'TJ': if (Array.isArray(p)) for (const x of p) if (typeof x === 'number') tm = mul([1, 0, 0, 1, -x / 1000 * g.fs * g.z, 0], tm); else show(x); break;
      case 'm': path.push(sub1 = [pt(+p || 0, +q || 0)]); break; case 'l': if (sub1) sub1.push(pt(+p || 0, +q || 0)); break; case 'c': case 'v': case 'y': if (sub1) { sub1.curve = true; const k = n.slice(-2); sub1.push(pt(+k[0] || 0, +k[1] || 0)); } break; case 'h': if (sub1 && sub1.length) sub1.push(sub1[0]); break;
      case 're': { const [x, y, w, k] = n.map(Number); path.push([pt(x, y), pt(x + w, y), pt(x + w, y + k), pt(x, y + k), pt(x, y)]); sub1 = null; break; }
      case 'S': case 's': if (v.op === 's' && sub1) sub1.push(sub1[0]); paint(false, true); break; case 'f': case 'F': case 'f*': paint(true, false); break; case 'B': case 'B*': case 'b': case 'b*': paint(true, true); break; case 'n': path = []; sub1 = null; break;
      case 'BMC': marks.push(said); break; case 'BDC': { marks.push(said); let k = q; if (k && k.n != null) k = await this.get(this.dictOf(await this.get(res.Properties))[k.n]); const x = await this.get(this.dictOf(k).ActualText); if (x && x.s != null) said = { t: clean(/^\xfe\xff/.test(x.s) ? u16(x.s.slice(2)) : x.s) }; break; } case 'EMC': said = marks.length ? marks.pop() : null; break;
      case 'BI': { const at = src.indexOf('ID', lx.p), e = /[\0\t\n\f\r ]EI(?![^\0\t\n\f\r ])/g; e.lastIndex = at < 0 ? lx.p : at + 3; const m = e.exec(src); lx.p = m ? m.index + 3 : src.length; break; }
      case 'Do': { const o = p && await this.get(xo[p.n]); if (!o || !o.d) break; const kind = (o.d.Subtype || {}).n; if (kind === 'Image') pics.push({ st: o, m: g.m }); else if (kind === 'Form' && deep < 8) { const mx = await this.deep(o.d.Matrix); await run(latin(await this.data(o)), o.d.Resources || resRef, Array.isArray(mx) ? mul(mx, g.m) : g.m, deep + 1); } break; }
     } a = [];
    }
   };
   await run(await this.content(pg), pg.res, turn, 0); return { words: out, rules, dots, pics: pics.map(q => { const m = q.m, xs = [m[4], m[4] + m[0], m[4] + m[2], m[4] + m[0] + m[2]], ys = [m[5], m[5] + m[1], m[5] + m[3], m[5] + m[1] + m[3]]; return { st: q.st, x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), flat: Math.abs(m[1]) < .01 && Math.abs(m[2]) < .01 && m[0] > 0 && m[3] < 0 }; }) };
  }
  // web links on a page: { x, y, w, h, uri } from the top left
  async links(pg) {
   const an = await this.deep(pg.d.Annots), out = [], [x0, y0, x1, y1] = pg.box; if (!Array.isArray(an)) return out; for (const a of an) { const d = this.dictOf(a), act = this.dictOf(await this.get(d.A)), uri = await this.get(act.URI), r = await this.deep(d.Rect); if (!uri || !uri.s || !/^(https?:|mailto:)/i.test(uri.s) || !Array.isArray(r) || pg.rot) continue; out.push({ x: Math.min(r[0], r[2]) - x0, y: y1 - Math.max(r[1], r[3]), w: Math.abs(r[2] - r[0]), h: Math.abs(r[3] - r[1]), uri: uri.s }); } return out;
  }
  // a picture as { type: 'jpeg', data } or { type: 'rgba', w, h, data }; null for formats that are not known
  async picture(st) {
   const d = st.d, w = await this.get(d.Width), hh = await this.get(d.Height); if (!(w > 0 && hh > 0) || w * hh > 4e7 || d.ImageMask === true) return null; const u = await this.data(st); let cs = await this.get(d.ColorSpace), n = 0, pal = null; if (Array.isArray(cs)) { const k = (await this.get(cs[0]) || {}).n; if (k === 'ICCBased') n = await this.get(this.dictOf(await this.get(cs[1])).N); else if (k === 'CalRGB') n = 3; else if (k === 'CalGray') n = 1; else if (k === 'Indexed') { const b = await this.get(cs[1]), bn = Array.isArray(b) ? (await this.get(b[0]) || {}).n === 'ICCBased' ? await this.get(this.dictOf(await this.get(b[1])).N) : 3 : b && b.n === 'DeviceGray' ? 1 : b && b.n === 'DeviceCMYK' ? 4 : 3, t = await this.get(cs[3]); if (bn === 3 && t) { pal = t.s != null ? bytes(t.s) : await this.data(t); n = 1; } } } else if (cs) n = { DeviceRGB: 3, DeviceGray: 1, DeviceCMYK: 4 }[cs.n] || 0;
   const mask = await this.get(d.SMask), soft = mask && mask.d ? await this.data(mask) : null, mw = soft && await this.get(mask.d.Width), mh = soft && await this.get(mask.d.Height); if (st.last === 'DCTDecode' || st.last === 'DCT') return n === 4 ? null : { type: 'jpeg', data: u, w, h: hh }; if (st.last || await this.get(d.BitsPerComponent) !== 8 || !n || n === 4) return null;
   const out = new Uint8ClampedArray(w * hh * 4), clear = soft && !mask.last && soft.length >= mw * mh; for (let i = 0; i < w * hh; i++) { const k = i * n; if (pal) for (let c = 0; c < 3; c++) out[i * 4 + c] = pal[u[k] * 3 + c]; else for (let c = 0; c < 3; c++) out[i * 4 + c] = u[k + (n === 3 ? c : 0)]; out[i * 4 + 3] = clear ? soft[Math.floor(Math.floor(i / w) * mh / hh) * mw + Math.floor(i % w * mw / w)] : 255; } return { type: 'rgba', w, h: hh, data: out };
  }
 }
 const GLYPH = { space: ' ', exclam: '!', quotedbl: '"', numbersign: '#', dollar: '$', percent: '%', ampersand: '&', quotesingle: "'", parenleft: '(', parenright: ')', asterisk: '*', plus: '+', comma: ',', hyphen: '-', minus: '−', period: '.', slash: '/', zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', colon: ':', semicolon: ';', less: '<', equal: '=', greater: '>', question: '?', at: '@', bracketleft: '[', backslash: '\\', bracketright: ']', asciicircum: '^', underscore: '_', grave: '`', braceleft: '{', bar: '|', braceright: '}', asciitilde: '~', quoteleft: '‘', quoteright: '’', quotedblleft: '“', quotedblright: '”', bullet: '•', endash: '–', emdash: '—', ellipsis: '…', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', degree: '°', copyright: '©', registered: '®', trademark: '™', section: '§', paragraph: '¶', periodcentered: '·', multiply: '×', divide: '÷', plusminus: '±', germandbls: 'ß', Euro: '€', sterling: '£', yen: '¥', cent: '¢' };
 const glyph = n => { let m; n = n.replace(/\..*$/, ''); if (GLYPH[n]) return GLYPH[n]; if (/^[A-Za-z]$/.test(n)) return n; if ((m = /^uni([0-9A-F]{4})/i.exec(n)) || (m = /^u([0-9A-F]{4,6})$/i.exec(n))) return String.fromCodePoint(parseInt(m[1], 16)); return ''; };
 const u16 = s => { let o = ''; for (let i = 0; i + 1 < s.length; i += 2) o += String.fromCharCode(s.charCodeAt(i) << 8 | s.charCodeAt(i + 1)); return s.length === 1 ? s : o; }, val = s => { let v = 0; for (let i = 0; i < s.length; i++) v = v * 256 + s.charCodeAt(i); return v; };
 function cmap(src, f) {
  const lx = new Lex(src), l = []; for (let v; (v = lx.next()) !== undefined;) {
   if (!v || v.op === undefined) { l.push(v); continue; }
   if (v.op === 'endcodespacerange') f.spans = (f.spans || []).concat(l.filter(x => x && x.s != null).reduce((a, x, i) => { if (i % 2) a[a.length - 1].push(x.s); else a.push([x.s]); return a; }, []));
   else if (v.op === 'endbfchar') { for (let i = 0; i + 1 < l.length; i += 2) if (l[i] && l[i].s != null && l[i + 1] && l[i + 1].s != null) f.map.set(val(l[i].s), u16(l[i + 1].s)); }
   else if (v.op === 'endbfrange') for (let i = 0; i + 2 < l.length; i += 3) { if (!l[i] || l[i].s == null || !l[i + 1] || l[i + 1].s == null) continue; const a = val(l[i].s), b = Math.min(val(l[i + 1].s), a + 65535), t = l[i + 2]; if (Array.isArray(t)) t.forEach((x, k) => { if (x && x.s != null) f.map.set(a + k, u16(x.s)); }); else if (t && t.s != null) { const s = u16(t.s), head = s.slice(0, -1), last = s.charCodeAt(s.length - 1); for (let c = a; c <= b; c++) f.map.set(c, head + String.fromCharCode(last + c - a)); } }
   l.length = 0;
  }
 }
 // [code, bytes used, text] of a string in a font
 function codes(f, s) {
  const out = []; if (!f.two) { for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i), t = f.map.get(c); out.push([c, 1, clean(t !== undefined ? t : f.simple[c])]); } return out; }
  for (let i = 0; i < s.length;) { let n = 2; const b = s.charCodeAt(i); if (f.enc && f.enc !== 'utf-16be') n = b < 128 ? 1 : 2; else if (f.spans && f.spans.length && !f.spans.some(q => q[0].length === 2)) n = f.spans[0][0].length; const q = s.substr(i, n), c = val(q); let t = f.map.get(c); if (t === undefined) { t = ''; if (f.enc) try { t = new TextDecoder(f.enc).decode(bytes(q)); } catch (_) { t = ''; } } out.push([c, n, clean(t)]); i += n; } return out;
 }
 const SIGN = { '\uf0b7': '•', '\uf0a7': '▪', '\uf0d8': '➢', '\uf0fc': '✓', '\uf0fe': '☑', '\uf0a8': '□', '\uf06c': '●', '\uf06e': '■', '\uf071': '□', '\uf075': '◆', '\uf076': '◆', '\uf0e0': '→', '\ue4c4': '•', '\ue00c': '•' };
 const clean = t => (t || '').replace(/[\ue00c\ue4c4\uf0a7\uf0a8\uf0b7\uf0d8\uf0e0\uf0fc\uf0fe\uf06c\uf06e\uf071\uf075\uf076]/g, c => SIGN[c]).replace(/[\0-\x08\x0b-\x1f\ufffd\ue000-\uf8ff]/g, '').replace(/[\u00a0\t]/g, ' ').normalize('NFC');

 // text pieces → lines: { y, x, x1, size, bold, parts: [{ t, x, x1, bold, italic, size }] } from top to bottom
 function lines(words) {
  const l = words.filter(w => Math.abs(w.ang) < 3 && w.t).sort((a, b) => a.y - b.y || a.x - b.x), rows = [];
  for (const w of l) { let r = null; for (let k = rows.length - 1; k >= 0 && k > rows.length - 8; k--) if (Math.abs(rows[k].y - w.y) < Math.max(1.2, Math.min(rows[k].size, w.size) * .38)) { r = rows[k]; break; } if (!r) rows.push(r = { y: w.y, size: w.size, w: [] }); r.w.push(w); if (w.t.trim() && w.size > r.size) r.size = w.size; }
  const out = []; for (const r of rows) {
   r.w.sort((a, b) => a.x - b.x || a.x1 - b.x1); let cur = null; const flush = () => { if (!cur) return; while (cur.parts.length && !cur.parts[0].t.trim()) cur.parts.shift(); while (cur.parts.length && !cur.parts[cur.parts.length - 1].t.trim()) cur.parts.pop(); if (cur.parts.length) { cur.parts[0].t = cur.parts[0].t.trimStart(); const z = cur.parts[cur.parts.length - 1]; z.t = z.t.trimEnd(); cur.x = cur.parts[0].x; cur.x1 = Math.max(...cur.parts.map(p => p.x1)); cur.t = cur.parts.map(p => p.t).join(''); cur.size = main(cur.parts); cur.bold = cur.parts.every(p => p.bold || !p.t.trim()); out.push(cur); } cur = null; };
   for (const w of r.w) {
    const z = cur && cur.parts[cur.parts.length - 1]; if (z && w.t === z.t && Math.abs(w.x - z.x) < w.size * .12) { z.bold = true; continue; } // printed twice to look bold
    const gap = z ? w.x - z.x1 : 0; if (z && gap > w.size * 1.6 && w.t.trim()) { flush(); } if (!cur) cur = { y: r.y, parts: [] }; const last = cur.parts[cur.parts.length - 1];
    if (last && gap > w.size * .2 && !/\s$/.test(last.t) && !/^\s/.test(w.t)) last.t += ' '; if (last && last.href === w.href && last.bold === w.bold && last.italic === w.italic && Math.abs(last.size - w.size) < .3) { last.t += w.t; if (w.t.trim() || !last.t.trim()) last.x1 = Math.max(last.x1, w.x1); else last.x1 = w.x1; } else cur.parts.push({ t: w.t, x: w.x, x1: w.x1, bold: w.bold, italic: w.italic, size: w.size, href: w.href });
   } flush();
  } return out;
 }
 const main = p => { const m = new Map(); for (const x of p) m.set(x.size, (m.get(x.size) || 0) + x.t.trim().length); return Array.from(m).sort((a, b) => b[1] - a[1])[0][0]; };

 // ---------- writing ----------
 const F = n => String(+(+n).toFixed(6)), HEX = s => { let o = '<'; for (let i = 0; i < s.length; i++) o += (s.charCodeAt(i) & 255).toString(16).padStart(2, '0'); return o + '>'; };
 class Out {
  constructor(password) { this.lock = password ? root.WPdfLock.make(password) : null; this.o = []; this.kids = []; this.tree = this.add(''); this.from = new Map(); }
  add(head, data) { this.o.push({ head, data }); return this.o.length; }
  // copies a value out of another file, with everything it points to
  async copy(pdf, v) {
   if (!this.from.has(pdf)) this.from.set(pdf, new Map()); const map = this.from.get(pdf), todo = [];
   const say = q => q === null || q === undefined ? 'null' : q.as != null ? q.as : typeof q === 'number' ? F(q) : typeof q === 'boolean' ? String(q) : Array.isArray(q) ? '[' + q.map(say).join(' ') + ']' : q.n != null ? '/' + q.n : q.s != null ? this.lock ? this.lock.str(q.s) : HEX(q.s) : q.r != null ? ref(q.r) : q.d ? '<<' + Object.keys(q.d).map(k => '/' + k + ' ' + say(q.d[k])).join('') + '>>' : 'null';
   const ref = id => { if (!map.has(id)) { map.set(id, this.add('null')); todo.push(id); } return map.get(id) + ' 0 R'; }, text = say(v);
   while (todo.length) { const id = todo.shift(), o = await pdf.get({ r: id }), at = this.o[map.get(id) - 1]; if (o && o.d && /^Pages?$/.test((o.d.Type || {}).n || '')) continue; if (o && o.d && (o.start != null || o.raw)) { const d = Object.assign({}, o.d), u = await pdf.raw(o); d.Length = u.length; at.head = say({ d }); at.data = u; } else at.head = say(o); } return text;
  }
  // a page of a file as something that can be put anywhere: { ref, w, h, m } (m turns it the way it is shown)
  async piece(pdf, pg, turn) {
   const rot = (pg.rot + (turn || 0)) % 360, [x0, y0, x1, y1] = pg.box, m = { 0: [1, 0, 0, 1, -x0, -y0], 90: [0, -1, 1, 0, -y0, x1], 180: [-1, 0, 0, -1, x1, y1], 270: [0, 1, -1, 0, y1, -x0] }[rot], w = x1 - x0, hh = y1 - y0;
   const src = await deflate(bytes(await pdf.content(pg))), res = pg.res == null ? '<<>>' : await this.copy(pdf, pg.res), group = pg.d.Group ? '/Group ' + await this.copy(pdf, pg.d.Group) : '', id = this.add('<</Type/XObject/Subtype/Form/BBox[' + pg.box.map(F).join(' ') + ']/Resources ' + res + group + '/Filter/FlateDecode/Length ' + src.length + '>>', src); return { ref: id, m, w: rot % 180 ? hh : w, h: rot % 180 ? w : hh };
  }
  jpeg(u, px, py, w, hh) { return { ref: this.add('<</Type/XObject/Subtype/Image/Width ' + px + '/Height ' + py + '/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ' + u.length + '>>', u), m: [w, 0, 0, hh, 0, 0], w, h: hh }; }
  // see-through picture from canvas pixels
  async rgba(q, px, py, w, hh, at) { at = at || [0, 0, 1, 1]; // at: the part of the page it covers, from the bottom left
   const c = new Uint8Array(px * py * 3), a = new Uint8Array(px * py); for (let i = 0; i < px * py; i++) { c[i * 3] = q[i * 4]; c[i * 3 + 1] = q[i * 4 + 1]; c[i * 3 + 2] = q[i * 4 + 2]; a[i] = q[i * 4 + 3]; } const za = await deflate(a), zc = await deflate(c), base = '<</Type/XObject/Subtype/Image/Width ' + px + '/Height ' + py + '/BitsPerComponent 8/Filter/FlateDecode', s = this.add(base + '/ColorSpace/DeviceGray/Length ' + za.length + '>>', za); return { ref: this.add(base + '/ColorSpace/DeviceRGB/SMask ' + s + ' 0 R/Length ' + zc.length + '>>', zc), m: [w * at[2], 0, 0, hh * at[3], w * at[0], hh * at[1]], at, w, h: hh }; }
  // a new page. put: [{ p: piece, x, y, k }] from the bottom left, k is the scale; more: extra drawing commands
  page(w, hh, put, more) { const src = put.map((q, i) => 'q ' + [q.k, 0, 0, q.k, q.x, q.y].map(F).join(' ') + ' cm ' + q.p.m.map(F).join(' ') + ' cm /P' + i + ' Do Q').join('\n') + (more ? '\n' + more : ''), c = this.add('<</Length ' + src.length + '>>', bytes(src)); this.kids.push(this.add('<</Type/Page/Parent ' + this.tree + ' 0 R/MediaBox[0 0 ' + F(w) + ' ' + F(hh) + ']/Resources<</XObject<<' + put.map((q, i) => '/P' + i + ' ' + q.p.ref + ' 0 R').join('') + '>>>>/Contents ' + c + ' 0 R>>')); }
  // a page exactly as it is, with its web links and what is written on it
  // form: Map(place in Annots → { as } for a box whose own picture of that state is put on the page, or { drop } for one that is drawn in `over`)
  sub(pdf, v) { return v && v.d ? v.d : {}; }
  async same(pdf, pg, turn, over, form, cut) {
   const an = await pdf.deep(pg.d.Annots), keep = [], stamps = []; if (Array.isArray(an)) for (const [i, x] of an.entries()) { if (!x || !x.d) continue; const set = form && form.get(i); if (set) { if (!set.drop) { const nn = this.sub(pdf, await pdf.get(this.sub(pdf, await pdf.get(x.d.AP)).N)), ap = nn[set.as] && await pdf.get(nn[set.as]), r = await pdf.deep(x.d.Rect), b = ap && ap.d && await pdf.deep(ap.d.BBox), m = ap && ap.d && await pdf.deep(ap.d.Matrix) || [1, 0, 0, 1, 0, 0]; if (Array.isArray(b) && Array.isArray(r)) { const xs = [], ys = []; for (const [u, v] of [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]]) { xs.push(m[0] * u + m[2] * v + m[4]); ys.push(m[1] * u + m[3] * v + m[5]); } const bx = Math.min(...xs), by = Math.min(...ys), sx = Math.abs(r[2] - r[0]) / (Math.max(...xs) - bx || 1), sy = Math.abs(r[3] - r[1]) / (Math.max(...ys) - by || 1); stamps.push([await this.copy(pdf, nn[set.as]), [sx, 0, 0, sy, Math.min(r[0], r[2]) - bx * sx, Math.min(r[1], r[3]) - by * sy]]); } } continue; } const k = (x.d.Subtype || {}).n, act = pdf.dictOf(await pdf.get(x.d.A)); if (k === 'Popup' || k === 'Link' && (act.S || {}).n !== 'URI') continue; const d = {}; for (const q in x.d) if (!/^(P|Parent|Popup|Dest|StructParent|IRT|AA)$/.test(q) && !(q === 'A' && (act.S || {}).n !== 'URI')) d[q] = x.d[q]; if (k === 'Widget' && x.d.Parent) { const names = x.d.T ? [await pdf.get(x.d.T)] : []; for (let p = pdf.dictOf(await pdf.get(x.d.Parent)), n = 0; n < 12; n++, p = pdf.dictOf(await pdf.get(p.Parent))) { for (const q of ['FT', 'Ff', 'V', 'Opt', 'MaxLen', 'DA', 'Q', 'TU']) if (d[q] === undefined && p[q] !== undefined) d[q] = p[q]; if (p.T) names.unshift(await pdf.get(p.T)); if (!p.Parent) break; } const nm = names.filter(q => q && q.s != null); if (nm.length === 1) d.T = nm[0]; else if (nm.length && !nm.some(q => q.s.startsWith('\xFE\xFF'))) d.T = { s: nm.map(q => q.s).join('.') }; } keep.push(await this.copy(pdf, { d })); }
   // cut: points to take off the left, top, right and bottom of the page as it is seen
   const [L, U, R, B] = cut || [0, 0, 0, 0], [bx0, by0, bx1, by1] = pg.box, box = { 0: [bx0 + L, by0 + B, bx1 - R, by1 - U], 90: [bx0 + U, by0 + L, bx1 - B, by1 - R], 180: [bx0 + R, by0 + U, bx1 - L, by1 - B], 270: [bx0 + B, by0 + R, bx1 - U, by1 - L] }[(pg.rot + (turn || 0)) % 360].map(F).join(' '); let res = pg.res == null ? '<<>>' : null, con = pg.d.Contents == null ? '' : '/Contents ' + await this.copy(pdf, pg.d.Contents);
   if (over) { // what was drawn over the page, as a see-through picture
    const rot = (pg.rot + (turn || 0)) % 360, [x0, y0, x1, y1] = pg.box, W = over.w, H = over.h, m = { 0: [W, 0, 0, H, x0, y0], 90: [0, W, -H, 0, x1, y0], 180: [-W, 0, 0, -H, x1, y1], 270: [0, -W, H, 0, x0, y1] }[rot], [fx, fy, fw, fh] = over.at || [0, 0, 1, 1], mm = [fw * m[0], fw * m[1], fh * m[2], fh * m[3], fx * m[0] + fy * m[2] + m[4], fx * m[1] + fy * m[3] + m[5]], r = Object.assign({}, pdf.dictOf(await pdf.get(pg.res))), xo = Object.assign({}, pdf.dictOf(await pdf.get(r.XObject)), { WSover: { as: over.ref + ' 0 R' } }, Object.fromEntries(stamps.map((q, i) => ['WSf' + i, { as: q[0] }]))); r.XObject = { d: xo }; res = await this.copy(pdf, { d: r });
    const a = this.add('<</Length 2>>', bytes('q\n')), t = '\nQ q ' + mm.map(F).join(' ') + ' cm /WSover Do Q' + stamps.map((q, i) => '\nq ' + q[1].map(F).join(' ') + ' cm /WSf' + i + ' Do Q').join(''), b = this.add('<</Length ' + t.length + '>>', bytes(t)), c = await pdf.get(pg.d.Contents), mid = Array.isArray(c) ? (await this.copy(pdf, c)).slice(1, -1) : pg.d.Contents == null ? '' : await this.copy(pdf, pg.d.Contents); con = '/Contents[' + a + ' 0 R ' + mid + ' ' + b + ' 0 R]';
   }
   if (res == null) res = await this.copy(pdf, pg.res); const group = pg.d.Group ? '/Group ' + await this.copy(pdf, pg.d.Group) : ''; this.kids.push(this.add('<</Type/Page/Parent ' + this.tree + ' 0 R/MediaBox[' + box + ']/Rotate ' + (pg.rot + (turn || 0)) % 360 + '/Resources ' + res + con + group + (keep.length ? '/Annots[' + keep.join(' ') + ']' : '') + '>>'));
  }
  async bytes(layers) {
   this.o[this.tree - 1].head = '<</Type/Pages/Count ' + this.kids.length + '/Kids[' + this.kids.map(k => k + ' 0 R').join(' ') + ']>>'; let oc = ''; if (layers) { const c = layers.dictOf(await layers.get(layers.trailer.Root)); if (c.OCProperties) oc = '/OCProperties ' + await this.copy(layers, c.OCProperties); } const cat = this.add('<</Type/Catalog/Pages ' + this.tree + ' 0 R' + oc + '>>'); let lock = ''; if (this.lock) { for (const o of this.o) if (o.data) { o.data = await this.lock.stream(o.data); o.head = o.head.replace(/\/Length \d+/, '/Length ' + o.data.length); } lock = '/Encrypt ' + this.add(this.lock.head) + ' 0 R/ID[' + this.lock.id + this.lock.id + ']'; }
   const parts = [], at = []; let p = 0; const put = x => { const u = typeof x === 'string' ? bytes(x) : x; parts.push(u); p += u.length; }; put('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n'); this.o.forEach((o, i) => { at.push(p); put((i + 1) + ' 0 obj\n' + o.head); if (o.data) { put('\nstream\n'); put(o.data); put('\nendstream'); } put('\nendobj\n'); });
   const x = p; put('xref\n0 ' + (at.length + 1) + '\n0000000000 65535 f \n' + at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<</Size ' + (at.length + 1) + '/Root ' + cat + ' 0 R' + lock + '>>\nstartxref\n' + x + '\n%%EOF\n'); const out = new Uint8Array(p); let k = 0; for (const u of parts) { out.set(u, k); k += u.length; } return out;
  }
 }
 root.WPdfDoc = { open: Pdf.open, Out, lines, Lex, latin };
})(typeof window !== 'undefined' ? window : globalThis);
