// QR codes (ISO 18004): byte mode, correction level M, versions 1 to 20 (666 bytes, about 220 Korean letters).
(function (root) {
 'use strict';
 const EC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26], BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16], MAX = 20;
 const total = v => { let n = (16 * v + 128) * v + 64; if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; } return n >> 3; };
 const room = v => total(v) - EC[v - 1] * BLOCKS[v - 1], head = v => 4 + (v < 10 ? 8 : 16);
 const align = v => { if (v < 2) return []; const n = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, out = [6]; for (let k = 0, at = 4 * v + 10; k < n - 1; k++, at -= step) out.splice(1, 0, at); return out; };
 const mul = (a, b) => { let r = 0; for (let i = 7; i >= 0; i--) { r = (r << 1) ^ ((r >> 7) * 0x11D); r ^= ((b >> i) & 1) * a; } return r; };
 function correction(data, ec) {
  const gen = Array(ec).fill(0); gen[ec - 1] = 1;
  for (let i = 0, x = 1; i < ec; i++, x = mul(x, 2)) for (let j = 0; j < ec; j++) gen[j] = mul(gen[j], x) ^ (j + 1 < ec ? gen[j + 1] : 0);
  const rem = Array(ec).fill(0);
  for (const d of data) { const f = d ^ rem.shift(); rem.push(0); for (let j = 0; j < ec; j++) rem[j] ^= mul(gen[j], f); }
  return rem;
 }
 function words(v, bytes) {
  const out = new Uint8Array(room(v)); let at = 0;
  const put = (val, bits) => { for (let i = bits - 1; i >= 0; i--, at++) if ((val >> i) & 1) out[at >> 3] |= 128 >> (at & 7); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
  at = Math.min(out.length * 8, at + 4); for (let i = (at + 7) >> 3, p = 0; i < out.length; i++, p++) out[i] = p % 2 ? 0x11 : 0xEC;
  const n = BLOCKS[v - 1], ec = EC[v - 1], short = Math.floor(out.length / n), long = out.length % n, d = [], e = []; let pos = 0;
  for (let b = 0; b < n; b++) { const part = Array.from(out.slice(pos, pos += short + (b < n - long ? 0 : 1))); d.push(part); e.push(correction(part, ec)); }
  const all = []; for (let i = 0; i <= short; i++) d.forEach(x => i < x.length && all.push(x[i])); for (let i = 0; i < ec; i++) e.forEach(x => all.push(x[i]));
  return all;
 }
 const MASK = [(y, x) => (x + y) % 2, y => y % 2, (y, x) => x % 3, (y, x) => (x + y) % 3, (y, x) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (y, x) => x * y % 2 + x * y % 3, (y, x) => (x * y % 2 + x * y % 3) % 2, (y, x) => ((x + y) % 2 + x * y % 3) % 2];
 function draw(v, data, mask) {
  const n = 17 + 4 * v, m = Array.from({ length: n }, () => Array(n).fill(false)), fixed = Array.from({ length: n }, () => Array(n).fill(false));
  const set = (y, x, on) => { if (y < 0 || x < 0 || y >= n || x >= n) return; m[y][x] = !!on; fixed[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cy, cx] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const r = Math.max(Math.abs(x), Math.abs(y)); set(cy + y, cx + x, r !== 2 && r !== 4); }
  const al = align(v), z = al.length - 1;
  al.forEach((cy, i) => al.forEach((cx, j) => { if (i === 0 && (j === 0 || j === z) || i === z && j === 0) return; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cy + y, cx + x, Math.max(Math.abs(x), Math.abs(y)) !== 1); }));
  let rem = mask; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
  const bits = ((mask << 10) | rem) ^ 0x5412;
  for (let j = 0; j < 15; j++) { const b = (bits >> j) & 1; if (j < 6) set(j, 8, b); else if (j < 8) set(j + 1, 8, b); else if (j === 8) set(8, 7, b); else set(8, 14 - j, b); if (j < 8) set(8, n - 1 - j, b); else set(n - 15 + j, 8, b); }
  set(n - 8, 8, true);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >> 11) * 0x1F25); const q = (v << 12) | r; for (let j = 0; j < 18; j++) { const b = (q >> j) & 1, a = n - 11 + j % 3, c = Math.floor(j / 3); set(c, a, b); set(a, c, b); } }
  let at = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
   if (right === 6) right = 5;
   for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - k : k; if (fixed[y][x]) continue; const dark = at < data.length * 8 && ((data[at >> 3] >> (7 - (at & 7))) & 1); at++; m[y][x] = !!dark !== (MASK[mask](y, x) === 0); }
  }
  return m;
 }
 function penalty(m) {
  const n = m.length; let score = 0, dark = 0;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) for (let j = 0, run = 0, hist = 0, last = null; j < n; j++) {
   const d = pass ? m[j][i] : m[i][j]; run = d === last ? run + 1 : 1; last = d; if (run === 5) score += 3; else if (run > 5) score++;
   hist = ((hist << 1) | (d ? 1 : 0)) & 0x7FF; if (j >= 10 && (hist === 0x05D || hist === 0x5D0)) score += 40;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (m[y][x]) dark++; if (y && x && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) score += 3; }
  return score + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
 }
 // rows of true (dark) and false; null when the text does not fit
 function matrix(text) {
  const bytes = new TextEncoder().encode(String(text)); let v = 1; while (v <= MAX && room(v) * 8 < head(v) + bytes.length * 8) v++;
  if (v > MAX) return null;
  const data = words(v, bytes); let best = null, low = Infinity;
  for (let k = 0; k < 8; k++) { const m = draw(v, data, k), s = penalty(m); if (s < low) { low = s; best = m; } }
  return best;
 }
 function dataUrl(text, color) {
  const m = matrix(text); if (!m) return null;
  const n = m.length + 8, k = Math.max(4, Math.ceil(600 / n)), c = document.createElement('canvas'); c.width = c.height = n * k; // four light modules around it, as scanners need
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = color || '#000';
  m.forEach((row, y) => row.forEach((on, x) => { if (on) g.fillRect((x + 4) * k, (y + 4) * k, k, k); }));
  return c.toDataURL('image/png');
 }
 root.WQr = { matrix, dataUrl, maxBytes: Math.floor((room(MAX) * 8 - head(MAX)) / 8) };
})(typeof window !== 'undefined' ? window : globalThis);
