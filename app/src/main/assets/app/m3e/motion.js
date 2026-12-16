// Material 3 Expressive motion: spring tokens solved into CSS linear() easings.
// Spatial springs (position, size, shape) may overshoot; effects springs (color, opacity) never do.
(function (root) {
 'use strict';
 const TOKENS = {
  'fast-spatial': [0.6, 800], 'default-spatial': [0.8, 380], 'slow-spatial': [0.8, 200],
  'fast-effects': [1, 3800], 'default-effects': [1, 1600], 'slow-effects': [1, 800],
  'std-fast-spatial': [0.9, 1400], 'std-default-spatial': [0.9, 700], 'std-slow-spatial': [0.9, 300],
  'press': [0.9, 1400]
 };
 // closed-form damped harmonic oscillator from 0 → 1, mass 1
 function position(z, k, t) {
  const w0 = Math.sqrt(k);
  if (z < 1) { const wd = w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t)); }
  if (z === 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const r1 = -w0 * (z - Math.sqrt(z * z - 1)), r2 = -w0 * (z + Math.sqrt(z * z - 1));
  const c2 = r1 / (r1 - r2), c1 = 1 - c2;
  return 1 - (c1 * Math.exp(r1 * t) + c2 * Math.exp(r2 * t));
 }
 function settle(z, k) {
  // time after which the spring stays within 0.1% of its target
  let last = 0;
  for (let t = 0; t < 4; t += 0.004) if (Math.abs(1 - position(z, k, t)) > 0.001) last = t;
  return Math.max(0.08, last + 0.004);
 }
 const cache = {};
 function spring(name) {
  if (cache[name]) return cache[name];
  const [z, k] = TOKENS[name] || TOKENS['default-spatial'];
  const dur = settle(z, k);
  const n = Math.min(80, Math.max(24, Math.round(dur * 120)));
  const pts = [];
  for (let i = 0; i <= n; i++) {
   const t = dur * i / n;
   const v = i === n ? 1 : position(z, k, t);
   pts.push(+v.toFixed(4) + ' ' + +(100 * i / n).toFixed(2) + '%');
  }
  const easing = 'linear(' + pts.join(', ') + ')';
  return (cache[name] = { easing, duration: Math.round(dur * 1000), z, k });
 }
 const supportsLinear = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('transition-timing-function', 'linear(0, 1)');
 const FALLBACK = {
  'fast-spatial': 'cubic-bezier(0.42, 1.67, 0.21, 0.90)', 'default-spatial': 'cubic-bezier(0.38, 1.21, 0.22, 1.00)', 'slow-spatial': 'cubic-bezier(0.39, 1.29, 0.35, 0.98)',
  'fast-effects': 'cubic-bezier(0.31, 0.94, 0.34, 1.00)', 'default-effects': 'cubic-bezier(0.34, 0.80, 0.34, 1.00)', 'slow-effects': 'cubic-bezier(0.34, 0.88, 0.34, 1.00)'
 };
 const reduced = () => root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function install(doc) {
  const st = doc.documentElement.style;
  for (const name of Object.keys(TOKENS)) {
   const s = spring(name);
   st.setProperty('--m-' + name, supportsLinear ? s.easing : (FALLBACK[name] || FALLBACK['default-spatial']));
   st.setProperty('--m-' + name + '-d', (reduced() ? 1 : s.duration) + 'ms');
  }
 }
 // Web Animations helper: animate(el, keyframes, 'default-spatial')
 function animate(el, frames, name, extra) {
  if (!el || !el.animate) return { finished: Promise.resolve(), cancel() {} };
  const s = spring(name || 'default-spatial');
  return el.animate(frames, Object.assign({ duration: reduced() ? 1 : s.duration, easing: supportsLinear ? s.easing : (FALLBACK[name] || 'ease'), fill: 'both' }, extra || {}));
 }
 // FLIP-style container transform: grow `el` from the rectangle `from` (DOMRect) to its own box.
 function containerTransform(el, from, opts) {
  const to = el.getBoundingClientRect();
  if (!from || !to.width || !to.height) return animate(el, [{ opacity: 0 }, { opacity: 1 }], 'default-effects');
  const sx = from.width / to.width, sy = from.height / to.height;
  const dx = from.left - to.left, dy = from.top - to.top;
  const r = (opts && opts.radius) || 16;
  const fade = animate(el, [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 1 }], 'default-effects');
  const move = animate(el, [
   { transformOrigin: '0 0', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, borderRadius: r / Math.min(sx, sy) + 'px' },
   { transformOrigin: '0 0', transform: 'none', borderRadius: ((opts && opts.toRadius) || 0) + 'px' }
  ], (opts && opts.spring) || 'default-spatial');
  return { finished: Promise.all([fade.finished, move.finished]).catch(() => {}), cancel() { fade.cancel(); move.cancel(); } };
 }
 root.WMotion = { TOKENS, spring, install, animate, containerTransform, reduced, position };
 if (typeof document !== 'undefined') install(document);
})(typeof window !== 'undefined' ? window : globalThis);
