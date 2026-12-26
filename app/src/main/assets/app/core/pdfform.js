// Fields of a PDF form: what can be filled in on a page, and where. Values are drawn on the page when it is saved.
(function (root) {
 'use strict';
 const text = s => { s = String(s || ''); if (s.charCodeAt(0) === 254 && s.charCodeAt(1) === 255) { let o = ''; for (let i = 2; i + 1 < s.length; i += 2) o += String.fromCharCode(s.charCodeAt(i) << 8 | s.charCodeAt(i + 1)); return o; } if (s.startsWith('\xEF\xBB\xBF')) try { return new TextDecoder().decode(Uint8Array.from(s.slice(3), c => c.charCodeAt(0))); } catch (_) { /* as it is */ } return s; };
 const str = v => v == null ? '' : v.s != null ? text(v.s) : v.n != null ? v.n : typeof v === 'number' ? String(v) : '';
 // → [{ i (place in Annots), name, kind: text | check | radio | choice, x, y, w, h (0..1 of the page as shown), v, on, opts, multi, max, comb, align, size, tip }]
 async function read(pdf, pi) {
  const pg = pdf.pages[pi], out = [], an = pg && await pdf.deep(pg.d.Annots); if (!Array.isArray(an)) return out; const [x0, y0, x1, y1] = pg.box, W = x1 - x0, H = y1 - y0;
  for (let i = 0; i < an.length && out.length < 800; i++) {
   const a = an[i] && an[i].d; if (!a || (a.Subtype || {}).n !== 'Widget' || (await pdf.get(a.F) & 2)) continue;
   const up = {}, names = []; let p = a; for (let n = 0; p && n < 12; n++) { for (const k of ['FT', 'V', 'Ff', 'Opt', 'MaxLen', 'TU', 'Q', 'DA']) if (up[k] === undefined && p[k] !== undefined) up[k] = await pdf.deep(p[k]); const t = await pdf.get(p.T); if (t && t.s != null) names.unshift(text(t.s)); p = p.Parent ? (await pdf.get(p.Parent) || {}).d : null; }
   const ft = (up.FT || {}).n, ff = up.Ff || 0, r = await pdf.deep(a.Rect); if (ff & 1 || !Array.isArray(r) || r.length < 4 || r.some(q => typeof q !== 'number') || ft === 'Sig' || !ft) continue;
   const ax = Math.min(r[0], r[2]) - x0, bx = Math.max(r[0], r[2]) - x0, ay = Math.min(r[1], r[3]) - y0, by = Math.max(r[1], r[3]) - y0, [x, y, w, h] = { 0: [ax / W, 1 - by / H, (bx - ax) / W, (by - ay) / H], 90: [ay / H, ax / W, (by - ay) / H, (bx - ax) / W], 180: [1 - bx / W, ay / H, (bx - ax) / W, (by - ay) / H], 270: [1 - by / H, 1 - bx / W, (by - ay) / H, (bx - ax) / W] }[pg.rot]; if (w * pg.w < 3 || h * pg.h < 3 || x > 1 || y > 1 || x + w < 0 || y + h < 0) continue;
   const f = { i, name: names.join('.') || '#' + pi + '.' + i, tip: str(up.TU) || names[names.length - 1] || '', x, y, w, h, align: up.Q || 0, v: '' };
   if (ft === 'Btn') { if (ff & 65536) continue; const ap = pdf.dictOf(await pdf.get(a.AP)), nn = pdf.dictOf(await pdf.get(ap.N)); f.on = Object.keys(nn).find(k => k !== 'Off') || 'Yes'; f.drawn = !!nn[f.on]; f.kind = ff & 32768 ? 'radio' : 'check'; f.v = ((await pdf.get(a.AS)) || {}).n === f.on; }
   else if (ft === 'Tx') { f.kind = 'text'; f.multi = !!(ff & 4096); f.max = up.MaxLen > 0 ? up.MaxLen : 0; f.comb = !!(ff & 16777216) && f.max > 0 && !f.multi; f.v = str(up.V).replace(/\r\n?/g, '\n'); }
   else if (ft === 'Ch') { f.kind = 'choice'; f.free = !!(ff & 262144); f.opts = (Array.isArray(up.Opt) ? up.Opt : []).map(o => Array.isArray(o) ? [str(o[0]), str(o[1])] : [str(o), str(o)]); const v = str(Array.isArray(up.V) ? up.V[0] : up.V); f.v = (f.opts.find(o => o[0] === v) || [0, v])[1]; } else continue;
   const da = /([\d.]+)\s+Tf/.exec(up.DA && up.DA.s || ''); f.size = da && +da[1] > 0 ? +da[1] : 0; out.push(f);
  } return out;
 }
 const FONT = '"Malgun Gothic", "Noto Sans KR", sans-serif', sizeOf = (f, ph) => f.size || Math.min(f.multi ? 11 : 12, Math.max(5, f.h * ph * .72));
 // one value on a page drawn cw × ch pixels big; cover hides what the file itself shows there
 function paint(g, cw, ch, f, v, ph, cover) {
  const x = f.x * cw, y = f.y * ch, w = f.w * cw, h = f.h * ch, k = ch / ph; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); if (cover) { g.fillStyle = '#fff'; g.fillRect(x + k, y + k, w - 2 * k, h - 2 * k); } g.fillStyle = g.strokeStyle = '#111';
  if (f.kind === 'check' || f.kind === 'radio') { if (v) { const s = Math.min(w, h), cx = x + w / 2, cy = y + h / 2; g.beginPath(); if (f.kind === 'radio') { g.arc(cx, cy, s * .24, 0, 7); g.fill(); } else { g.lineWidth = s * .13; g.lineCap = g.lineJoin = 'round'; g.moveTo(cx - s * .27, cy + s * .02); g.lineTo(cx - s * .07, cy + s * .23); g.lineTo(cx + s * .29, cy - s * .23); g.stroke(); } } g.restore(); return; }
  let px = sizeOf(f, ph) * k; const set = () => { g.font = px + 'px ' + FONT; }; set(); const pad = 2 * k; v = String(v);
  if (f.comb) { g.textAlign = 'center'; g.textBaseline = 'middle'; Array.from(v).slice(0, f.max).forEach((c, i) => g.fillText(c, x + w * (i + .5) / f.max, y + h / 2)); g.restore(); return; }
  g.textAlign = ['left', 'center', 'right'][f.align] || 'left'; const at = f.align === 1 ? x + w / 2 : f.align === 2 ? x + w - pad : x + pad;
  if (!f.multi) { const t = v.replace(/\n/g, ' '), m = g.measureText(t).width; if (m > w - 2 * pad) { px = Math.max(4 * k, px * (w - 2 * pad) / m); set(); } g.textBaseline = 'middle'; g.fillText(t, at, y + h / 2); g.restore(); return; }
  let lines; for (;;) { lines = []; for (const para of v.split('\n')) { let cur = ''; for (const c of para.match(/[^\s\u3131-\uD79D]+\s*|\s+|./gu) || ['']) { if (cur && g.measureText((cur + c).trimEnd()).width > w - 2 * pad) { lines.push(cur); cur = ''; } let c2 = c; while (g.measureText(c2.trimEnd()).width > w - 2 * pad && c2.length > 1) { let n = c2.length - 1; while (n > 1 && g.measureText(c2.slice(0, n)).width > w - 2 * pad) n--; lines.push(c2.slice(0, n)); c2 = c2.slice(n); } cur += c2; } lines.push(cur); } if (lines.length * px * 1.25 <= h - pad || px <= 5 * k) break; px *= .93; set(); }
  g.textBaseline = 'top'; lines.forEach((l, i) => g.fillText(l, at, y + pad + i * px * 1.25)); g.restore();
 }
 root.WPdfForm = { read, paint, sizeOf, FONT };
})(typeof window !== 'undefined' ? window : globalThis);
