// Material 3 Expressive shape library (subset), as CSS polygon() clip-paths.
// Every shape has the same point count and starts at the same angle, so a CSS
// transition between two of them is a smooth shape morph.
(function (root) {
 'use strict';
 const N = 96;
 // soft regular polygon: smooth max of the edge normals, p controls corner rounding
 function poly(k, p, rot, sx, sy) {
  return a => {
   let s = 0;
   for (let j = 0; j < k; j++) { const c = Math.cos(a - rot - (j + .5) * 2 * Math.PI / k); if (c > 0) s += Math.pow(c, p); }
   return Math.cos(Math.PI / k) / Math.pow(s, 1 / p);
  };
 }
 // lobed outline: n lobes between inner radius rin and 1; q < 1 fattens lobes (clover, cookie), q > 1 sharpens points (sunny, burst)
 function lobes(n, rin, q, rot) { return a => rin + (1 - rin) * Math.pow(Math.abs(Math.cos(n * (a - (rot || 0)) / 2)), q); }
 const DEF = {
  circle: () => 1,
  square: poly(4, 9, Math.PI / 4),
  pill: a => { const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return 1 / Math.pow(Math.pow(c, 6) + Math.pow(s * 1.9, 6), 1 / 6); },
  oval: a => 1 / Math.sqrt(Math.pow(Math.cos(a - Math.PI / 4), 2) + Math.pow(1.45 * Math.sin(a - Math.PI / 4), 2)),
  triangle: poly(3, 7, -Math.PI / 2 + Math.PI / 3),
  diamond: poly(4, 8, 0),
  pentagon: poly(5, 10, -Math.PI / 2 + Math.PI / 5),
  gem: poly(6, 9, 0),
  cookie4: lobes(4, .78, .55, Math.PI / 4),
  cookie6: lobes(6, .84, .55),
  cookie7: lobes(7, .86, .55, -Math.PI / 2),
  cookie9: lobes(9, .88, .6, -Math.PI / 2),
  cookie12: lobes(12, .9, .65, -Math.PI / 2),
  clover4: lobes(4, .42, .45, Math.PI / 4),
  clover8: lobes(8, .7, .5),
  sunny: lobes(8, .82, 1.4),
  verySunny: lobes(8, .66, 1.6),
  softBurst: lobes(10, .8, 1.1, -Math.PI / 2),
  flower: lobes(8, .62, .7),
  puffy: lobes(10, .9, .4)
 };
 const cache = {};
 function points(name) {
  if (cache[name]) return cache[name];
  const f = DEF[name] || DEF.circle, pts = [];
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (let i = 0; i < N; i++) {
   const a = -Math.PI / 2 + i * 2 * Math.PI / N, r = f(a);
   const x = Math.cos(a) * r, y = Math.sin(a) * r;
   pts.push([x, y]);
   minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  // fill the box, keeping the shape's own proportions centred
  const span = Math.max(maxX - minX, maxY - minY), cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  return (cache[name] = pts.map(([x, y]) => [50 + (x - cx) / span * 100, 50 + (y - cy) / span * 100]));
 }
 const clip = name => 'polygon(' + points(name).map(([x, y]) => x.toFixed(2) + '% ' + y.toFixed(2) + '%').join(',') + ')';
 const path = (name, size) => { const k = (size || 100) / 100; return 'M' + points(name).map(([x, y]) => (x * k).toFixed(2) + ' ' + (y * k).toFixed(2)).join('L') + 'Z'; };
 // a shaped container: the element keeps a normal box and is clipped to the shape
 function apply(el, name) { el.style.clipPath = clip(name); el.dataset.shape = name; return el; }
 // publish the shapes as CSS custom properties so stylesheets can morph with :hover/:active
 function install() {
  const css = Object.keys(DEF).map(n => '--shape-' + n + ':' + clip(n) + ';').join('');
  const st = document.createElement('style');
  st.textContent = ':root{' + css + '}';
  document.head.append(st);
 }
install();
 root.WShapes = { names: Object.keys(DEF), clip, path, apply, install };
})(window);
