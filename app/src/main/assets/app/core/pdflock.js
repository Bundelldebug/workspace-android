// Passwords of PDF files: opens the kinds in use (RC4 40-128 bit, AES-128, AES-256) when the password is known, and locks new files with AES-256.
(function (root) {
 'use strict';
 const C = () => root.WCrypto, cat = (...l) => { const o = new Uint8Array(l.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of l) { o.set(x, p); p += x.length; } return o; }, bin = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }, str = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return s; };
 const PAD = bin('\x28\xBF\x4E\x5E\x4E\x75\x8A\x41\x64\x00\x4E\x56\xFF\xFA\x01\x08\x2E\x2E\x00\xB6\xD0\x68\x3E\x80\x2F\x0C\xA9\xFE\x64\x53\x69\x7A'), same = (a, b, n) => { for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false; return true; }, rand = n => crypto.getRandomValues(new Uint8Array(n));
 const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0), R = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
 function md5(m) {
  const n = (m.length + 8 >> 6) + 1 << 6, u = new Uint8Array(n); u.set(m); u[m.length] = 128; const v = new DataView(u.buffer); v.setUint32(n - 8, m.length * 8 >>> 0, true); v.setUint32(n - 4, Math.floor(m.length / 536870912), true); let A = 0x67452301, B = 0xefcdab89 | 0, D = 0x98badcfe | 0, E = 0x10325476;
  for (let o = 0; o < n; o += 64) { let a = A, b = B, c = D, d = E; for (let i = 0; i < 64; i++) { const k = i >> 4, f = k === 0 ? b & c | ~b & d : k === 1 ? d & b | ~d & c : k === 2 ? b ^ c ^ d : c ^ (b | ~d), g = k === 0 ? i : k === 1 ? (5 * i + 1) % 16 : k === 2 ? (3 * i + 5) % 16 : 7 * i % 16, t = a + f + K[i] + v.getInt32(o + g * 4, true) | 0, s = R[k * 4 + i % 4]; a = d; d = c; c = b; b = b + (t << s | t >>> 32 - s) | 0; } A = A + a | 0; B = B + b | 0; D = D + c | 0; E = E + d | 0; }
  const o = new Uint8Array(16), w = new DataView(o.buffer); [A, B, D, E].forEach((x, i) => w.setInt32(i * 4, x, true)); return o;
 }
 function rc4(key, data) { const s = new Uint8Array(256); for (let i = 0; i < 256; i++) s[i] = i; for (let i = 0, j = 0; i < 256; i++) { j = j + s[i] + key[i % key.length] & 255; const t = s[i]; s[i] = s[j]; s[j] = t; } const o = new Uint8Array(data.length); for (let k = 0, i = 0, j = 0; k < data.length; k++) { i = i + 1 & 255; j = j + s[i] & 255; const t = s[i]; s[i] = s[j]; s[j] = t; o[k] = data[k] ^ s[s[i] + s[j] & 255]; } return o; }
 const xor = (k, n) => k.map(b => b ^ n), Z = new Uint8Array(16), subtle = () => root.crypto && root.crypto.subtle;
 const unpad = u => { const n = u[u.length - 1]; return n > 0 && n <= 16 ? u.subarray(0, u.length - n) : u; }, pad = u => { const n = 16 - u.length % 16, o = new Uint8Array(u.length + n).fill(n); o.set(u); return o; };
 const decS = (k, u) => u.length < 32 ? new Uint8Array(0) : unpad(C().aes.cbcDecrypt(u.subarray(16), k, u.subarray(0, 16))), encS = (k, u) => { const iv = rand(16); return cat(iv, C().aes.cbcEncrypt(pad(u), k, iv)); };
 // big streams go through the browser's own AES when it is there
 async function dec(k, u) { if (u.length > 4096 && subtle()) try { const q = await crypto.subtle.importKey('raw', k, 'AES-CBC', false, ['decrypt']); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: u.slice(0, 16) }, q, u.slice(16, u.length - u.length % 16))); } catch (_) { /* damaged end: by hand */ } return decS(k, u); }
 async function encr(k, u) { if (u.length > 4096 && subtle()) try { const iv = rand(16), q = await crypto.subtle.importKey('raw', k, 'AES-CBC', false, ['encrypt']); return cat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, q, u))); } catch (_) { /* by hand */ } return encS(k, u); }
 // the slow hash of AES-256 files (revision 6); revision 5 is a plain SHA-256
 function hash(rev, pw, salt, u) { let k = C().sha256(cat(pw, salt, u)); if (rev < 6) return k; for (let i = 0; ; i++) { const one = cat(pw, k, u), all = new Uint8Array(one.length * 64); for (let j = 0; j < 64; j++) all.set(one, j * one.length); const e = C().aes.cbcEncrypt(all, k.subarray(0, 16), k.subarray(16, 32)); let m = 0; for (let j = 0; j < 16; j++) m += e[j]; k = m % 3 === 0 ? C().sha256(e) : m % 3 === 1 ? C().sha384(e) : C().sha512(e); if (i >= 63 && e[e.length - 1] <= i - 31) return k.subarray(0, 32); } }
 // d: the Encrypt dictionary with everything already looked up, id: first part of the file's ID. Gives { str(s, n, g), stream(bytes, n, g) } or null for a wrong password.
 function open(d, id, password) {
  d = d || {};
  const V = d.V || 0, rev = d.R || 2, get = k => bin((d[k] && d[k].s) || ''), kind = n => { if (V < 4) return 'V2'; const f = d.CF && d.CF[n && n.n]; return !n || n.n === 'Identity' || !f ? 'None' : (f.CFM || {}).n || 'None'; }; if (d.Filter && d.Filter.n !== 'Standard' || ![1, 2, 4, 5].includes(V)) { const e = new Error(WT('지원하지 않는 방식으로 잠긴 PDF입니다.')); e.locked = true; throw e; }
  let key = null; const O = get('O'), U = get('U'), tries = [password || ''].concat(password ? [''] : []);
  if (V === 5) { for (const t of tries) { const pw = new TextEncoder().encode(t.normalize('NFKC')).subarray(0, 127), u48 = U.subarray(0, 48), none = new Uint8Array(0); if (same(hash(rev, pw, U.subarray(32, 40), none), U, 32)) key = C().aes.cbcDecrypt(get('UE').subarray(0, 32), hash(rev, pw, U.subarray(40, 48), none), Z); else if (same(hash(rev, pw, O.subarray(32, 40), u48), O, 32)) key = C().aes.cbcDecrypt(get('OE').subarray(0, 32), hash(rev, pw, O.subarray(40, 48), u48), Z); if (key) break; } }
  else {
   const n = rev < 3 ? 5 : Math.max(5, Math.min(16, (d.Length || 40) / 8)), len = V === 4 ? 16 : n, P = d.P | 0, p4 = Uint8Array.of(P & 255, P >> 8 & 255, P >> 16 & 255, P >>> 24), fill = u => cat(u.subarray(0, 32), PAD).subarray(0, 32);
   const test = pw => { let k = md5(cat(fill(pw), O.subarray(0, 32), p4, id, rev >= 4 && d.EncryptMetadata === false ? Uint8Array.of(255, 255, 255, 255) : Z.subarray(0, 0))); if (rev >= 3) for (let i = 0; i < 50; i++) k = md5(k.subarray(0, len)); k = k.slice(0, len); if (rev < 3) return same(rc4(k, PAD), U, 32) ? k : null; let x = rc4(k, md5(cat(PAD, id))); for (let i = 1; i < 20; i++) x = rc4(xor(k, i), x); return same(x, U, 16) ? k : null; };
   for (const t of tries) { const pw = bin(Array.from(t, c => c.charCodeAt(0) < 256 ? c : '?').join('')); key = test(pw); if (!key) { let k = md5(fill(pw)); if (rev >= 3) for (let i = 0; i < 50; i++) k = md5(k); k = k.slice(0, len); let u = O.subarray(0, 32); if (rev < 3) u = rc4(k, u); else for (let i = 19; i >= 0; i--) u = rc4(xor(k, i), u); key = test(u); } if (key) break; }
  } if (!key) return null;
  const own = (n, g, aes) => md5(cat(key, Uint8Array.of(n & 255, n >> 8 & 255, n >> 16 & 255, g & 255, g >> 8 & 255), aes ? bin('sAlT') : Z.subarray(0, 0))).slice(0, Math.min(16, key.length + 5)), S = kind(d.StrF), T = kind(d.StmF);
  return { str: (s, n, g) => S === 'None' ? s : str(S === 'V2' ? rc4(own(n, g), bin(s)) : decS(S === 'AESV3' ? key : own(n, g, 1), bin(s))), stream: async (u, n, g) => T === 'None' ? u : T === 'V2' ? rc4(own(n, g), u) : dec(T === 'AESV3' ? key : own(n, g, 1), u) };
 }
 const HEX = u => '<' + Array.from(u, b => b.toString(16).padStart(2, '0')).join('') + '>';
 // a new lock: { head: the Encrypt dictionary, str, stream }
 function make(password) {
  const pw = new TextEncoder().encode(password.normalize('NFKC')).subarray(0, 127), key = rand(32), none = new Uint8Array(0), a = rand(8), b = rand(8), c = rand(8), d = rand(8), U = cat(hash(6, pw, a, none), a, b), UE = C().aes.cbcEncrypt(key, hash(6, pw, b, none), Z), O = cat(hash(6, pw, c, U), c, d), OE = C().aes.cbcEncrypt(key, hash(6, pw, d, U), Z), P = -4;
  const perms = C().aes.cbcEncrypt(cat(Uint8Array.of(P & 255, 255, 255, 255, 255, 255, 255, 255, 84, 97, 100, 98), rand(4)), key, Z);
  return { head: '<</Filter/Standard/V 5/R 6/Length 256/P ' + P + '/O ' + HEX(O) + '/U ' + HEX(U) + '/OE ' + HEX(OE) + '/UE ' + HEX(UE) + '/Perms ' + HEX(perms) + '/CF<</StdCF<</Type/CryptFilter/CFM/AESV3/AuthEvent/DocOpen/Length 32>>>>/StmF/StdCF/StrF/StdCF/EncryptMetadata true>>', str: s => HEX(encS(key, bin(s))), stream: u => encr(key, u), id: HEX(rand(16)) };
 }
 root.WPdfLock = { open, make, md5, rc4 };
})(typeof window !== 'undefined' ? window : globalThis);
