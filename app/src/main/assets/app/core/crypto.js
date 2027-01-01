// Pure JS ECMA-376 OOXML Agile Encryption (AES-256-CBC + SHA-256/SHA-512/SHA-1) reader & writer.
// Zero external dependencies; runs identically in WebView2, Android WebView, and Node.js.
(function (root) {
 'use strict';

 const enc = new TextEncoder();
 const dec = new TextDecoder('utf-8');
 const b64e = u8 => root.WZip.b64encode(u8);
 const b64d = s => root.WZip.b64decode(s);

 // ---------- block keys (ECMA-376 2.3.4.10~13) ----------
 const BK_VERIF_INPUT = new Uint8Array([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79]);
 const BK_VERIF_VALUE = new Uint8Array([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e]);
 const BK_ENC_KEY     = new Uint8Array([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6]);
 const BK_HMAC_KEY    = new Uint8Array([0x5f, 0xb2, 0xad, 0x01, 0x0c, 0xb9, 0xe1, 0xf6]);
 const BK_HMAC_VAL    = new Uint8Array([0xa0, 0x67, 0x7f, 0x02, 0xb2, 0x2c, 0x84, 0x33]);

 function concat(a, b) {
  const o = new Uint8Array(a.length + b.length);
  o.set(a, 0); o.set(b, a.length);
  return o;
 }
 function le32(n) {
  return new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
 }
 function utf16le(s) {
  const o = new Uint8Array(s.length * 2);
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); o[i * 2] = c & 255; o[i * 2 + 1] = c >>> 8; }
  return o;
 }
 function fitBytes(u8, len, pad) {
  if (u8.length === len) return u8;
  const o = new Uint8Array(len);
  o.fill(pad == null ? 0x36 : pad);
  o.set(u8.subarray(0, Math.min(len, u8.length)), 0);
  return o;
 }
 function eqBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
 }
 function randBytes(n) {
  const o = new Uint8Array(n);
  crypto.getRandomValues(o);
  return o;
 }

 // ---------- AES-128/192/256 raw CBC (no PKCS#7 padding) ----------
 const AES = (() => {
  const S = new Uint8Array(256), Si = new Uint8Array(256), RCON = new Uint8Array(15);
  let p = 1, q = 1;
  do {
   p = p ^ ((p << 1) & 0xFF) ^ (p & 0x80 ? 0x1B : 0);
   q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xFF;
   if (q & 0x80) q ^= 0x09;
   const x = q ^ ((q << 1) | (q >>> 7)) ^ ((q << 2) | (q >>> 6)) ^ ((q << 3) | (q >>> 5)) ^ ((q << 4) | (q >>> 4));
   S[p] = (x ^ 0x63) & 0xFF; Si[S[p]] = p;
  } while (p !== 1);
  S[0] = 0x63; Si[0x63] = 0;
  let rc = 1; for (let i = 1; i < 15; i++) { RCON[i] = rc; rc = ((rc << 1) ^ (rc & 0x80 ? 0x11B : 0)) & 0xFF; }
  const xt = a => ((a << 1) ^ (a & 0x80 ? 0x11B : 0)) & 0xFF;
  const mul = (a, b) => { let r = 0; while (b) { if (b & 1) r ^= a; a = xt(a); b >>>= 1; } return r; };

  function expand(key) {
   const nk = key.length >>> 2, nr = nk + 6, nwords = 4 * (nr + 1);
   const w = new Uint8Array(nwords * 4);
   w.set(key);
   for (let i = nk; i < nwords; i++) {
    let t0 = w[i * 4 - 4], t1 = w[i * 4 - 3], t2 = w[i * 4 - 2], t3 = w[i * 4 - 1];
    if (i % nk === 0) {
     const u0 = S[t1] ^ RCON[(i / nk) | 0], u1 = S[t2], u2 = S[t3], u3 = S[t0];
     t0 = u0; t1 = u1; t2 = u2; t3 = u3;
    } else if (nk > 6 && i % nk === 4) {
     t0 = S[t0]; t1 = S[t1]; t2 = S[t2]; t3 = S[t3];
    }
    const j = (i - nk) * 4;
    w[i * 4] = w[j] ^ t0; w[i * 4 + 1] = w[j + 1] ^ t1; w[i * 4 + 2] = w[j + 2] ^ t2; w[i * 4 + 3] = w[j + 3] ^ t3;
   }
   return { w, nr };
  }

  function encBlock(inp, off, out, ooff, rk) {
   const { w, nr } = rk;
   const s = new Uint8Array(16);
   for (let i = 0; i < 16; i++) s[i] = inp[off + i] ^ w[i];
   const t = new Uint8Array(16);
   for (let r = 1; r <= nr; r++) {
    // SubBytes + ShiftRows
    t[0] = S[s[0]];  t[1] = S[s[5]];  t[2] = S[s[10]]; t[3] = S[s[15]];
    t[4] = S[s[4]];  t[5] = S[s[9]];  t[6] = S[s[14]]; t[7] = S[s[3]];
    t[8] = S[s[8]];  t[9] = S[s[13]]; t[10] = S[s[2]]; t[11] = S[s[7]];
    t[12] = S[s[12]]; t[13] = S[s[1]]; t[14] = S[s[6]]; t[15] = S[s[11]];
    if (r < nr) {
     for (let c = 0; c < 16; c += 4) {
      const a0 = t[c], a1 = t[c + 1], a2 = t[c + 2], a3 = t[c + 3];
      const x = a0 ^ a1 ^ a2 ^ a3;
      s[c]     = a0 ^ x ^ xt(a0 ^ a1);
      s[c + 1] = a1 ^ x ^ xt(a1 ^ a2);
      s[c + 2] = a2 ^ x ^ xt(a2 ^ a3);
      s[c + 3] = a3 ^ x ^ xt(a3 ^ a0);
     }
    } else s.set(t);
    const wo = r * 16;
    for (let i = 0; i < 16; i++) s[i] ^= w[wo + i];
   }
   for (let i = 0; i < 16; i++) out[ooff + i] = s[i];
  }

  function decBlock(inp, off, out, ooff, rk) {
   const { w, nr } = rk;
   const s = new Uint8Array(16);
   const wo0 = nr * 16;
   for (let i = 0; i < 16; i++) s[i] = inp[off + i] ^ w[wo0 + i];
   const t = new Uint8Array(16);
   for (let r = nr - 1; r >= 0; r--) {
    t[0] = Si[s[0]];  t[1] = Si[s[13]]; t[2] = Si[s[10]]; t[3] = Si[s[7]];
    t[4] = Si[s[4]];  t[5] = Si[s[1]];  t[6] = Si[s[14]]; t[7] = Si[s[11]];
    t[8] = Si[s[8]];  t[9] = Si[s[5]];  t[10] = Si[s[2]]; t[11] = Si[s[15]];
    t[12] = Si[s[12]]; t[13] = Si[s[9]]; t[14] = Si[s[6]]; t[15] = Si[s[3]];
    const wo = r * 16;
    for (let i = 0; i < 16; i++) t[i] ^= w[wo + i];
    if (r > 0) {
     for (let c = 0; c < 16; c += 4) {
      const a0 = t[c], a1 = t[c + 1], a2 = t[c + 2], a3 = t[c + 3];
      s[c]     = mul(a0, 14) ^ mul(a1, 11) ^ mul(a2, 13) ^ mul(a3, 9);
      s[c + 1] = mul(a0, 9)  ^ mul(a1, 14) ^ mul(a2, 11) ^ mul(a3, 13);
      s[c + 2] = mul(a0, 13) ^ mul(a1, 9)  ^ mul(a2, 14) ^ mul(a3, 11);
      s[c + 3] = mul(a0, 11) ^ mul(a1, 13) ^ mul(a2, 9)  ^ mul(a3, 14);
     }
    } else s.set(t);
   }
   for (let i = 0; i < 16; i++) out[ooff + i] = s[i];
  }

  function cbcEncrypt(data, key, iv) {
   const n = Math.ceil(data.length / 16) * 16;
   const src = n === data.length ? data : fitBytes(data, n, 0);
   const out = new Uint8Array(n);
   const rk = expand(key);
   const blk = new Uint8Array(16);
   let prev = iv;
   for (let i = 0; i < n; i += 16) {
    for (let j = 0; j < 16; j++) blk[j] = src[i + j] ^ prev[j];
    encBlock(blk, 0, out, i, rk);
    prev = out.subarray(i, i + 16);
   }
   return out;
  }

  function cbcDecrypt(data, key, iv) {
   const n = Math.floor(data.length / 16) * 16;
   const out = new Uint8Array(n);
   const rk = expand(key);
   let prev = iv;
   for (let i = 0; i < n; i += 16) {
    decBlock(data, i, out, i, rk);
    for (let j = 0; j < 16; j++) out[i + j] ^= prev[j];
    prev = data.subarray(i, i + 16);
   }
   return out;
  }

  return { cbcEncrypt, cbcDecrypt };
 })();

 // ---------- Pure JS SHA-256 (fast synchronous 100k spins) ----------
 const SHA256_K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
 ]);
 const SHA256_W = new Uint32Array(64);
 function sha256(msg) {
  const len = msg.length;
  const bitLen = len * 8;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(paddedLen - 4, bitLen >>> 0, false);
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  const w = SHA256_W, k = SHA256_K;
  for (let off = 0; off < paddedLen; off += 64) {
   for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
   for (let i = 16; i < 64; i++) {
    const x = w[i - 15], y = w[i - 2];
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
   }
   let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
   for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + S1 + ch + k[i] + w[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) | 0;
    h=g; g=f; f=e; e=(d + t1) | 0; d=c; c=b; b=a; a=(t1 + t2) | 0;
   }
   h0=(h0+a)|0; h1=(h1+b)|0; h2=(h2+c)|0; h3=(h3+d)|0;
   h4=(h4+e)|0; h5=(h5+f)|0; h6=(h6+g)|0; h7=(h7+h)|0;
  }
  const out = new Uint8Array(32), ov = new DataView(out.buffer);
  ov.setUint32(0,h0>>>0,false); ov.setUint32(4,h1>>>0,false); ov.setUint32(8,h2>>>0,false); ov.setUint32(12,h3>>>0,false);
  ov.setUint32(16,h4>>>0,false); ov.setUint32(20,h5>>>0,false); ov.setUint32(24,h6>>>0,false); ov.setUint32(28,h7>>>0,false);
  return out;
 }

 // Fast pure-JS SHA-512 (64-bit via BigInt avoided for speed — split hi/lo Uint32)
 const SHA512_K = [
  0x428a2f98,0xd728ae22,0x71374491,0x23ef65cd,0xb5c0fbcf,0xec4d3b2f,0xe9b5dba5,0x8189dbbc,
  0x3956c25b,0xf348b538,0x59f111f1,0xb605d019,0x923f82a4,0xaf194f9b,0xab1c5ed5,0xda6d8118,
  0xd807aa98,0xa3030242,0x12835b01,0x45706fbe,0x243185be,0x4ee4b28c,0x550c7dc3,0xd5ffb4e2,
  0x72be5d74,0xf27b896f,0x80deb1fe,0x3b1696b1,0x9bdc06a7,0x25c71235,0xc19bf174,0xcf692694,
  0xe49b69c1,0x9ef14ad2,0xefbe4786,0x384f25e3,0x0fc19dc6,0x8b8cd5b5,0x240ca1cc,0x77ac9c65,
  0x2de92c6f,0x592b0275,0x4a7484aa,0x6ea6e483,0x5cb0a9dc,0xbd41fbd4,0x76f988da,0x831153b5,
  0x983e5152,0xee66dfab,0xa831c66d,0x2db43210,0xb00327c8,0x98fb213f,0xbf597fc7,0xbeef0ee4,
  0xc6e00bf3,0x3da88fc2,0xd5a79147,0x930aa725,0x06ca6351,0xe003826f,0x14292967,0x0a0e6e70,
  0x27b70a85,0x46d22ffc,0x2e1b2138,0x5c26c926,0x4d2c6dfc,0x5ac42aed,0x53380d13,0x9d95b3df,
  0x650a7354,0x8baf63de,0x766a0abb,0x3c77b2a8,0x81c2c92e,0x47edaee6,0x92722c85,0x1482353b,
  0xa2bfe8a1,0x4cf10364,0xa81a664b,0xbc423001,0xc24b8b70,0xd0f89791,0xc76c51a3,0x0654be30,
  0xd192e819,0xd6ef5218,0xd6990624,0x5565a910,0xf40e3585,0x5771202a,0x106aa070,0x32bbd1b8,
  0x19a4c116,0xb8d2d0c8,0x1e376c08,0x5141ab53,0x2748774c,0xdf8eeb99,0x34b0bcb5,0xe19b48a8,
  0x391c0cb3,0xc5c95a63,0x4ed8aa4a,0xe3418acb,0x5b9cca4f,0x7763e373,0x682e6ff3,0xd6b2b8a3,
  0x748f82ee,0x5defb2fc,0x78a5636f,0x43172f60,0x84c87814,0xa1f0ab72,0x8cc70208,0x1a6439ec,
  0x90befffa,0x23631e28,0xa4506ceb,0xde82bde9,0xbef9a3f7,0xb2c67915,0xc67178f2,0xe372532b,
  0xca273ece,0xea26619c,0xd186b8c7,0x21c0c207,0xeada7dd6,0xcde0eb1e,0xf57d4f7f,0xee6ed178,
  0x06f067aa,0x72176fba,0x0a637dc5,0xa2c898a6,0x113f9804,0xbef90dae,0x1b710b35,0x131c471b,
  0x28db77f5,0x23047d84,0x32caab7b,0x40c72493,0x3c9ebe0a,0x15c9bebc,0x431d67c4,0x9c100d4c,
  0x4cc5d4be,0xcb3e42b6,0x597f299c,0xfc657e2a,0x5fcb6fab,0x3ad6faec,0x6c44198c,0x4a475817
 ];
 const IV384 = [0xcbbb9d5d,0xc1059ed8,0x629a292a,0x367cd507,0x9159015a,0x3070dd17,0x152fecd8,0xf70e5939,0x67332667,0xffc00b31,0x8eb44a87,0x68581511,0xdb0c2e0d,0x64f98fa7,0x47b5481d,0xbefa4fa4];
 const sha384 = msg => sha512(msg, IV384).slice(0, 48);
 function sha512(msg, iv) {
  const len = msg.length, bitLen = len * 8;
  const plen = Math.ceil((len + 17) / 128) * 128;
  const buf = new Uint8Array(plen); buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(plen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(plen - 4, bitLen >>> 0, false);
  const H = new Uint32Array(iv || [
   0x6a09e667,0xf3bcc908,0xbb67ae85,0x84caa73b,0x3c6ef372,0xfe94f82b,0xa54ff53a,0x5f1d36f1,
   0x510e527f,0xade682d1,0x9b05688c,0x2b3e6c1f,0x1f83d9ab,0xfb41bd6b,0x5be0cd19,0x137e2179
  ]);
  const wh = new Uint32Array(80), wl = new Uint32Array(80);
  const add = (ah, al, bh, bl) => { const l = (al >>> 0) + (bl >>> 0); return [(ah + bh + (l > 0xFFFFFFFF ? 1 : 0)) | 0, l | 0]; };
  for (let off = 0; off < plen; off += 128) {
   for (let i = 0; i < 16; i++) { wh[i] = dv.getUint32(off + i * 8, false); wl[i] = dv.getUint32(off + i * 8 + 4, false); }
   for (let i = 16; i < 80; i++) {
    const xh = wh[i-15], xl = wl[i-15];
    const s0h = ((xh>>>1)|(xl<<31)) ^ ((xh>>>8)|(xl<<24)) ^ (xh>>>7);
    const s0l = ((xl>>>1)|(xh<<31)) ^ ((xl>>>8)|(xh<<24)) ^ ((xl>>>7)|(xh<<25));
    const yh = wh[i-2], yl = wl[i-2];
    const s1h = ((yh>>>19)|(yl<<13)) ^ ((yl>>>29)|(yh<<3)) ^ (yh>>>6);
    const s1l = ((yl>>>19)|(yh<<13)) ^ ((yh>>>29)|(yl<<3)) ^ ((yl>>>6)|(yh<<26));
    let r = add(wh[i-16], wl[i-16], s0h, s0l);
    r = add(r[0], r[1], wh[i-7], wl[i-7]);
    r = add(r[0], r[1], s1h, s1l);
    wh[i] = r[0]; wl[i] = r[1];
   }
   let ah=H[0],al=H[1],bh=H[2],bl=H[3],ch=H[4],cl=H[5],dh=H[6],dl=H[7];
   let eh=H[8],el=H[9],fh=H[10],fl=H[11],gh=H[12],gl=H[13],hh=H[14],hl=H[15];
   for (let i = 0; i < 80; i++) {
    const S1h = ((eh>>>14)|(el<<18)) ^ ((eh>>>18)|(el<<14)) ^ ((el>>>9)|(eh<<23));
    const S1l = ((el>>>14)|(eh<<18)) ^ ((el>>>18)|(eh<<14)) ^ ((eh>>>9)|(el<<23));
    const chh = (eh & fh) ^ (~eh & gh), chl = (el & fl) ^ (~el & gl);
    let t1 = add(hh, hl, S1h, S1l);
    t1 = add(t1[0], t1[1], chh, chl);
    t1 = add(t1[0], t1[1], SHA512_K[i*2], SHA512_K[i*2+1]);
    t1 = add(t1[0], t1[1], wh[i], wl[i]);
    const S0h = ((ah>>>28)|(al<<4)) ^ ((al>>>2)|(ah<<30)) ^ ((al>>>7)|(ah<<25));
    const S0l = ((al>>>28)|(ah<<4)) ^ ((ah>>>2)|(al<<30)) ^ ((ah>>>7)|(al<<25));
    const majh = (ah & bh) ^ (ah & ch) ^ (bh & ch), majl = (al & bl) ^ (al & cl) ^ (bl & cl);
    const t2 = add(S0h, S0l, majh, majl);
    hh=gh; hl=gl; gh=fh; gl=fl; fh=eh; fl=el;
    const ne = add(dh, dl, t1[0], t1[1]); eh=ne[0]; el=ne[1];
    dh=ch; dl=cl; ch=bh; cl=bl; bh=ah; bl=al;
    const na = add(t1[0], t1[1], t2[0], t2[1]); ah=na[0]; al=na[1];
   }
   let r;
   r=add(H[0],H[1],ah,al); H[0]=r[0]; H[1]=r[1]; r=add(H[2],H[3],bh,bl); H[2]=r[0]; H[3]=r[1];
   r=add(H[4],H[5],ch,cl); H[4]=r[0]; H[5]=r[1]; r=add(H[6],H[7],dh,dl); H[6]=r[0]; H[7]=r[1];
   r=add(H[8],H[9],eh,el); H[8]=r[0]; H[9]=r[1]; r=add(H[10],H[11],fh,fl); H[10]=r[0]; H[11]=r[1];
   r=add(H[12],H[13],gh,gl); H[12]=r[0]; H[13]=r[1]; r=add(H[14],H[15],hh,hl); H[14]=r[0]; H[15]=r[1];
  }
  const out = new Uint8Array(64), ov = new DataView(out.buffer);
  for (let i = 0; i < 16; i++) ov.setUint32(i * 4, H[i] >>> 0, false);
  return out;
 }

 function hashFn(alg) {
  const a = String(alg || 'SHA512').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (a === 'SHA256') return sha256;
  if (a === 'SHA384') return sha384;
  if (a === 'SHA512') return sha512;
  throw new Error(WT('지원하지 않는 암호 해시 알고리즘입니다: {0}', alg));
 }

 // RFC 2104; the block is 64 bytes for SHA-256 and 128 for SHA-384/512
 function hmac(alg, key, msg) {
  const H = hashFn(alg), block = H === sha256 ? 64 : 128, k = new Uint8Array(block);
  k.set(key.length > block ? H(key) : key);
  return H(concat(k.map(x => x ^ 0x5c), H(concat(k.map(x => x ^ 0x36), msg))));
 }

 function deriveKey(password, salt, spinCount, alg, blockKey, keyBytes) {
  const H = hashFn(alg);
  let h = H(concat(salt, utf16le(password)));
  const iter = new Uint8Array(4 + h.length);
  const iv = new DataView(iter.buffer);
  for (let i = 0; i < spinCount; i++) {
   iv.setUint32(0, i >>> 0, true);
   iter.set(h, 4);
   h = H(iter);
  }
  const final = H(concat(h, blockKey));
  return fitBytes(final, keyBytes, 0x36);
 }

 function isEncryptedOoxml(bytes) {
  const u = root.WZip.toU8(bytes);
  if (u.length < 512 || u[0] !== 0xD0 || u[1] !== 0xCF) return false;
  try {
   const cfb = root.WCfb.open(u);
   const names = cfb.names();
   return names.includes('encryptioninfo') && names.includes('encryptedpackage');
  } catch (_) { return false; }
 }

 // report (optional) gets intact: true, false (the contents do not match what was locked) or null (the file has nothing to compare with)
 async function decryptOoxml(bytes, password, report) {
  const cfb = root.WCfb.open(bytes);
  const info = cfb.read('EncryptionInfo');
  const pkg = cfb.read('EncryptedPackage');
  if (!info || !pkg) throw new Error(WT('암호화 정보가 손상되었습니다.'));
  const iv = new DataView(info.buffer, info.byteOffset, info.byteLength);
  const vMaj = iv.getUint16(0, true), vMin = iv.getUint16(2, true);
  if (vMaj !== 4 || vMin !== 4) throw new Error(WT('지원하지 않는 구형 Office 암호화 형식입니다 (Agile 4.4 지원).'));
  const xmlStr = dec.decode(info.subarray(8)).replace(/\0+$/, '');
  const doc = root.WXml.parse(xmlStr).documentElement;
  const X = root.WXml;
  const kd = X.kid(doc, 'keyData');
  const ke = X.all(doc, 'encryptedKey')[0];
  if (!kd || !ke) throw new Error(WT('EncryptionInfo XML이 올바르지 않습니다.'));

  const keyAlg = X.attr(ke, 'hashAlgorithm') || 'SHA512';
  const keySalt = b64d(X.attr(ke, 'saltValue'));
  const spin = +X.attr(ke, 'spinCount') || 100000;
  const keyBits = +X.attr(ke, 'keyBits') || 256;
  const keyBytes = keyBits >>> 3;
  const encVerInput = b64d(X.attr(ke, 'encryptedVerifierHashInput'));
  const encVerValue = b64d(X.attr(ke, 'encryptedVerifierHashValue'));
  const encKeyValue = b64d(X.attr(ke, 'encryptedKeyValue'));

  const k1 = deriveKey(password, keySalt, spin, keyAlg, BK_VERIF_INPUT, keyBytes);
  const k2 = deriveKey(password, keySalt, spin, keyAlg, BK_VERIF_VALUE, keyBytes);
  const k3 = deriveKey(password, keySalt, spin, keyAlg, BK_ENC_KEY, keyBytes);
  const Hke = hashFn(keyAlg);

  const verInput = AES.cbcDecrypt(encVerInput, k1, fitBytes(keySalt, 16, 0));
  const verExpected = Hke(verInput);
  const verActual = AES.cbcDecrypt(encVerValue, k2, fitBytes(keySalt, 16, 0)).subarray(0, verExpected.length);
  if (!eqBytes(verExpected, verActual)) {
   const err = new Error(WT('비밀번호가 올바르지 않습니다.'));
   err.code = 'WRONG_PASSWORD';
   throw err;
  }

  const dataAlg = X.attr(kd, 'hashAlgorithm') || 'SHA512';
  const dataSalt = b64d(X.attr(kd, 'saltValue'));
  const dataBlockSize = +X.attr(kd, 'blockSize') || 16;
  const dataKeyBits = +X.attr(kd, 'keyBits') || 256;
  const secretKey = AES.cbcDecrypt(encKeyValue, k3, fitBytes(keySalt, 16, 0)).subarray(0, dataKeyBits >>> 3);
  const Hdata = hashFn(dataAlg);

  if (report) report.intact = isIntact(X.kid(doc, 'dataIntegrity'), pkg, secretKey, dataSalt, dataAlg, dataBlockSize);
  const pdv = new DataView(pkg.buffer, pkg.byteOffset, pkg.byteLength);
  const origLen = pdv.getUint32(0, true) + pdv.getUint32(4, true) * 0x100000000;
  const encBody = pkg.subarray(8);
  const out = new Uint8Array(encBody.length);
  const SEG = 4096;
  for (let off = 0, seg = 0; off < encBody.length; off += SEG, seg++) {
   const segData = encBody.subarray(off, Math.min(encBody.length, off + SEG));
   const segIv = fitBytes(Hdata(concat(dataSalt, le32(seg))), dataBlockSize, 0);
   const decSeg = AES.cbcDecrypt(segData, secretKey, segIv);
   out.set(decSeg, off);
  }
  return out.subarray(0, Math.min(origLen, out.length));
 }

 function isIntact(el, pkg, secretKey, salt, alg, blockSize) {
  const H = hashFn(alg), size = H(salt).length, X = root.WXml, encKey = el && X.attr(el, 'encryptedHmacKey'), encVal = el && X.attr(el, 'encryptedHmacValue');
  if (!encKey || !encVal) return null;
  const open = (s, bk) => AES.cbcDecrypt(b64d(s), secretKey, fitBytes(H(concat(salt, bk)), blockSize, 0)).subarray(0, size);
  const value = open(encVal, BK_HMAC_VAL);
  // up to 9.5 B1E5 this app wrote the plain hash of the package here instead of its HMAC; it still tells whether the contents changed
  return eqBytes(hmac(alg, open(encKey, BK_HMAC_KEY), pkg), value) || eqBytes(H(pkg), value);
 }

 async function encryptOoxml(zipBytes, password) {
  const plain = root.WZip.toU8(zipBytes);
  const alg = 'SHA256', hashSize = 32, spin = 100000, keyBits = 256, keyBytes = 32, blockSize = 16;
  const H = hashFn(alg);
  const dataSalt = randBytes(16);
  const keySalt = randBytes(16);
  const secretKey = randBytes(keyBytes);
  const verInput = randBytes(16);
  const verHash = H(verInput);

  const k1 = deriveKey(password, keySalt, spin, alg, BK_VERIF_INPUT, keyBytes);
  const k2 = deriveKey(password, keySalt, spin, alg, BK_VERIF_VALUE, keyBytes);
  const k3 = deriveKey(password, keySalt, spin, alg, BK_ENC_KEY, keyBytes);

  const encVerInput = AES.cbcEncrypt(verInput, k1, keySalt);
  const encVerValue = AES.cbcEncrypt(verHash, k2, keySalt);
  const encKeyValue = AES.cbcEncrypt(secretKey, k3, keySalt);

  // Encrypt package in 4096-byte segments
  const SEG = 4096;
  const encLen = Math.ceil(plain.length / 16) * 16;
  const pkg = new Uint8Array(8 + encLen);
  const pdv = new DataView(pkg.buffer);
  pdv.setUint32(0, plain.length >>> 0, true);
  pdv.setUint32(4, Math.floor(plain.length / 0x100000000) >>> 0, true);
  for (let off = 0, seg = 0; off < plain.length; off += SEG, seg++) {
   const segData = plain.subarray(off, Math.min(plain.length, off + SEG));
   const segIv = fitBytes(H(concat(dataSalt, le32(seg))), blockSize, 0);
   const encSeg = AES.cbcEncrypt(segData, secretKey, segIv);
   pkg.set(encSeg, 8 + off);
  }

  // data integrity (2.3.4.14): HMAC over the whole EncryptedPackage stream, its length field included
  const hmacKey = randBytes(hashSize);
  const hmacKeyEnc = AES.cbcEncrypt(hmacKey, secretKey, fitBytes(H(concat(dataSalt, BK_HMAC_KEY)), blockSize, 0));
  const hmacValEnc = AES.cbcEncrypt(hmac(alg, hmacKey, pkg), secretKey, fitBytes(H(concat(dataSalt, BK_HMAC_VAL)), blockSize, 0));

  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
   '<encryption xmlns="http://schemas.microsoft.com/office/2006/encryption" xmlns:p="http://schemas.microsoft.com/office/2006/keyEncryptor/password">' +
   `<keyData saltSize="16" blockSize="${blockSize}" keyBits="${keyBits}" hashSize="${hashSize}" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="${alg}" saltValue="${b64e(dataSalt)}"/>` +
   `<dataIntegrity encryptedHmacKey="${b64e(hmacKeyEnc)}" encryptedHmacValue="${b64e(hmacValEnc)}"/>` +
   `<keyEncryptors><keyEncryptor uri="http://schemas.microsoft.com/office/2006/keyEncryptor/password">` +
   `<p:encryptedKey spinCount="${spin}" saltSize="16" blockSize="${blockSize}" keyBits="${keyBits}" hashSize="${hashSize}" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="${alg}" saltValue="${b64e(keySalt)}" encryptedVerifierHashInput="${b64e(encVerInput)}" encryptedVerifierHashValue="${b64e(encVerValue)}" encryptedKeyValue="${b64e(encKeyValue)}"/>` +
   `</keyEncryptor></keyEncryptors></encryption>`;
  const xmlBytes = enc.encode(xml);
  const info = new Uint8Array(8 + xmlBytes.length);
  const iv = new DataView(info.buffer);
  iv.setUint16(0, 4, true); iv.setUint16(2, 4, true); iv.setUint32(4, 0x40, true);
  info.set(xmlBytes, 8);

  return root.WCfb.write([
   { name: 'EncryptionInfo', data: info },
   { name: 'EncryptedPackage', data: pkg }
  ]);
 }

 root.WCrypto = { isEncryptedOoxml, decryptOoxml, encryptOoxml, hmac, sha256, sha384, sha512, aes: AES };
})(typeof window !== 'undefined' ? window : globalThis);
