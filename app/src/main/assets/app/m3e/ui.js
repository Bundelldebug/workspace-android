// Shared M3E components: element helper, menus, dialogs, snackbars, tooltips, ripple, loading indicator.
(function (root) {
 'use strict';
 const M = () => root.WMotion;
 const icon = (n, s) => root.WIcon.svg(n, s);

 function h(tag, attrs, ...kids) {
  const m = /^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i.exec(tag) || [];
  const el = document.createElement(m[1] || 'div');
  (m[2] || '').replace(/([.#])([\w-]+)/g, (_, k, v) => { if (k === '.') el.classList.add(v); else el.id = v; });
  if (attrs) for (const k in attrs) {
   const v = attrs[k];
   if (v == null || v === false) continue;
   if (k === 'html') el.innerHTML = v;
   else if (k === 'text') el.textContent = v;
   else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
   else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
   else if (k === 'class') el.className += ' ' + v;
   else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
 }
 const frag = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
 function iconButton(name, label, onclick, cls) {
  return h('button.ib.sl' + (cls ? '.' + cls.split(' ').join('.') : ''), { 'aria-label': label, 'data-tip': label, html: icon(name), onclick });
 }
 function button(label, opts) {
  opts = opts || {};
  const b = h('button.btn.sl' + (opts.kind ? '.' + opts.kind.split(' ').join('.') : ''), { onclick: opts.onclick, 'data-tip': opts.tip, type: 'button' });
  if (opts.icon) b.insertAdjacentHTML('beforeend', icon(opts.icon));
  if (label) b.append(h('span', { text: label }));
  return b;
 }

 // ripple: an expanding circle from the pointer, faded with an effects spring
 function attachRipple(doc) {
  doc.addEventListener('pointerdown', e => {
   const t = e.target.closest && e.target.closest('.btn, .ib, .mi, .chip, .fab, .ripplable');
   if (!t || t.disabled || e.button > 0) return;
   const r = t.getBoundingClientRect();
   const size = Math.hypot(r.width, r.height) * 2;
   const dot = h('span.ripple', { style: { width: size + 'px', height: size + 'px', left: (e.clientX - r.left - size / 2) + 'px', top: (e.clientY - r.top - size / 2) + 'px' } });
   if (getComputedStyle(t).position === 'static') t.style.position = 'relative';
   t.append(dot);
   const grow = M().animate(dot, [{ transform: 'scale(0)' }, { transform: 'scale(1)' }], 'slow-effects');
   const end = () => { M().animate(dot, [{ opacity: .12 }, { opacity: 0 }], 'default-effects').finished.then(() => dot.remove()).catch(() => dot.remove()); doc.removeEventListener('pointerup', end, true); doc.removeEventListener('pointercancel', end, true); };
   doc.addEventListener('pointerup', end, true); doc.addEventListener('pointercancel', end, true);
   grow.finished.catch(() => {});
  }, true);
 }

 // tooltips on [data-tip] after a short hover
 function attachTooltips(doc) {
  let tip = null, timer = 0, owner = null;
  const hide = () => { clearTimeout(timer); if (tip) { tip.remove(); tip = null; } owner = null; };
  doc.addEventListener('pointerover', e => {
   const t = e.target.closest && e.target.closest('[data-tip]');
   if (t === owner) return;
   hide();
   if (!t || e.pointerType === 'touch') return;
   owner = t;
   timer = setTimeout(() => {
    if (!owner || !owner.isConnected) return;
    tip = h('div.tip', { text: owner.getAttribute('data-tip') });
    doc.body.append(tip);
    const r = owner.getBoundingClientRect(), w = tip.offsetWidth;
    let top = r.bottom + 4; if (top + 28 > innerHeight) top = r.top - 28;
    tip.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left + r.width / 2 - w / 2)) + 'px';
    tip.style.top = top + 'px';
    M().animate(tip, [{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], 'fast-effects');
   }, 550);
  });
  doc.addEventListener('pointerdown', hide, true);
  doc.addEventListener('scroll', hide, true);
 }

 // ---------- menus ----------
 let openMenus = [];
 function closeMenus(level) {
  while (openMenus.length > (level || 0)) {
   const m = openMenus.pop();
   m.close(null, true);
  }
 }
 function placeMenu(el, anchor, opts) {
  const w = el.offsetWidth, hgt = el.offsetHeight;
  let x, y, originY = 'top', originX = 'left';
  if (anchor && anchor.getBoundingClientRect) {
   const r = anchor.getBoundingClientRect();
   if (opts.side === 'right') { x = r.right + 2; y = r.top - 4; if (x + w > innerWidth - 8) x = r.left - w - 2; }
   else { x = opts.alignRight ? r.right - w : r.left; y = r.bottom + (opts.gap != null ? opts.gap : 4); }
   if (y + hgt > innerHeight - 8) { const up = r.top - hgt - 4; if (up >= 8) { y = up; originY = 'bottom'; } else y = Math.max(8, innerHeight - 8 - hgt); }
  } else { x = anchor.x; y = anchor.y; if (y + hgt > innerHeight - 8) { y = Math.max(8, anchor.y - hgt); originY = 'bottom'; } }
  if (x + w > innerWidth - 8) { x = innerWidth - 8 - w; originX = 'right'; }
  x = Math.max(8, x);
  el.style.left = x + 'px'; el.style.top = y + 'px';
  el.style.transformOrigin = originX + ' ' + originY;
  return originY;
 }
 function menu(anchor, items, opts) {
  opts = opts || {};
  const level = opts.level || 0;
  closeMenus(level);
  return new Promise(resolve => {
   const el = h('div.menu', { role: 'menu', tabindex: '-1' });
   if (opts.className) el.classList.add(opts.className);
   const buttons = [];
   for (const it of items) {
    if (!it) continue;
    if (it === '-' || it.sep) { el.append(h('div.sep')); continue; }
    if (it.header) { el.append(h('div.mh', { text: it.header })); continue; }
    if (it.node) { el.append(it.node); continue; }
    const b = h('button.mi.sl', { role: 'menuitem', type: 'button', disabled: it.disabled || null });
    if (it.on) b.classList.add('on');
    if (it.danger) b.classList.add('danger');
    b.innerHTML = (it.icon ? icon(it.icon) : it.on === false || it.check != null ? '<span style="width:20px;display:inline-grid;place-items:center">' + (it.check ? icon('check', 20) : '') + '</span>' : '') + '<span class="lbl"></span>' + (it.key ? '<span class="key"></span>' : '') + (it.sub ? icon('chevron_right', 20).replace('class="ic"', 'class="ic sub"') : '');
    b.querySelector('.lbl').textContent = it.label;
    if (it.style) b.querySelector('.lbl').setAttribute('style', it.style);
    if (it.key) b.querySelector('.key').textContent = it.key;
    const open = () => {
     if (!it.sub) return;
     const sub = typeof it.sub === 'function' ? it.sub() : it.sub;
     menu(b, sub, { level: level + 1, side: 'right' }).then(v => { if (v !== undefined && v !== null) api.close(v); });
    };
    b.addEventListener('click', e => { e.stopPropagation(); if (it.sub) { open(); return; } if (it.run) setTimeout(() => it.run(), 0); api.close(it.value !== undefined ? it.value : it.label); });
    if (it.sub) b.addEventListener('pointerenter', () => { clearTimeout(el._t); el._t = setTimeout(open, 180); });
    else b.addEventListener('pointerenter', () => { clearTimeout(el._t); if (openMenus.length > level + 1) el._t = setTimeout(() => closeMenus(level + 1), 200); });
    el.append(b); buttons.push(b);
   }
   document.body.append(el);
   const originY = placeMenu(el, anchor, opts);
   const from = originY === 'top' ? 'inset(0 0 100% 0 round 16px)' : 'inset(100% 0 0 0 round 16px)';
   M().animate(el, [{ clipPath: from, opacity: .4 }, { clipPath: 'inset(0 0 0 0 round 16px)', opacity: 1 }], 'fast-spatial');
   buttons.forEach((b, i) => M().animate(b, [{ opacity: 0, transform: 'translateY(' + (originY === 'top' ? -6 : 6) + 'px)' }, { opacity: 1, transform: 'none' }], 'default-effects', { delay: Math.min(i, 10) * 14 }));
   if (anchor && anchor.setAttribute) anchor.setAttribute('aria-expanded', 'true');
   let done = false;
   const api = {
    close(v, quiet) {
     if (done) return; done = true;
     const i = openMenus.indexOf(api); if (i >= 0) openMenus.splice(i);
     if (!quiet) closeMenus(level);
     if (anchor && anchor.setAttribute) anchor.setAttribute('aria-expanded', 'false');
     document.removeEventListener('pointerdown', outside, true);
     document.removeEventListener('keydown', keys, true);
     M().animate(el, [{ opacity: 1 }, { opacity: 0 }], 'fast-effects').finished.then(() => el.remove(), () => el.remove());
     resolve(v === undefined ? null : v);
    }
   };
   openMenus.push(api);
   const outside = e => { if (!openMenus.some(m => m === api) || el.contains(e.target)) return; if (openMenus[openMenus.length - 1] !== api) return; if (anchor && anchor.contains && anchor.contains(e.target)) { e.stopPropagation(); e.preventDefault(); } api.close(null); };
   const keys = e => {
    if (openMenus[openMenus.length - 1] !== api) return;
    const list = buttons.filter(b => !b.disabled);
    const cur = list.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); api.close(null, true); if (anchor && anchor.focus) anchor.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); (list[cur + 1] || list[0]).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (list[cur - 1] || list[list.length - 1]).focus(); }
    else if (e.key === 'ArrowRight' && cur >= 0 && list[cur].querySelector('.sub')) { e.preventDefault(); list[cur].click(); }
    else if (e.key === 'ArrowLeft' && level > 0) { e.preventDefault(); api.close(null, true); }
   };
   setTimeout(() => { document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', keys, true); }, 0);
   if (opts.focus !== false) setTimeout(() => (el.querySelector('.mi.on') || buttons[0] || el).focus({ preventScroll: true }), 30);
  });
 }

 // ---------- dialogs ----------
 function dialog(opts) {
  return new Promise(resolve => {
   const scrim = h('div.scrim');
   const d = h('div.dialog' + (opts.size ? '.' + opts.size : ''), { role: 'dialog', 'aria-modal': 'true' });
   const head = h('header');
   if (opts.icon) head.insertAdjacentHTML('beforeend', icon(opts.icon));
   if (opts.title) head.append(h('h2', { text: opts.title, style: opts.icon ? { textAlign: 'center' } : null }));
   d.append(head);
   const body = h('div.body');
   if (typeof opts.body === 'string') body.append(h('p', { text: opts.body, style: { margin: 0 } })); else if (opts.body) body.append(opts.body);
   d.append(body);
   const foot = h('footer');
   let done = false;
   const close = v => {
    if (done) return; done = true;
    document.removeEventListener('keydown', keys, true);
    d.style.pointerEvents = 'none'; scrim.style.pointerEvents = 'none';
    const gone = () => { scrim.remove(); d.remove(); };
    M().animate(scrim, [{ opacity: 1 }, { opacity: 0 }], 'fast-effects');
    M().animate(d, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.94)' }], 'fast-effects').finished.then(gone, gone);
    setTimeout(gone, 450); // never leave a dead dialog behind if the animation is interrupted
    resolve(v);
   };
   for (const a of opts.actions || [{ label: WT('확인'), value: true, kind: 'text' }]) {
    const b = button(a.label, { kind: a.kind || 'text', onclick: async () => { if (a.validate && !(await a.validate())) return; close(typeof a.value === 'function' ? a.value() : a.value); } });
    if (a.default) b.dataset.default = '1';
    foot.append(b);
   }
   d.append(foot);
   scrim.addEventListener('pointerdown', () => { if (opts.dismissible !== false) close(opts.cancelValue != null ? opts.cancelValue : null); });
   const keys = e => {
    if (e.key === 'Escape' && opts.dismissible !== false) { e.preventDefault(); e.stopPropagation(); close(opts.cancelValue != null ? opts.cancelValue : null); }
    else if (e.key === 'Enter' && !e.shiftKey && !(e.target && e.target.tagName === 'TEXTAREA')) { const def = foot.querySelector('[data-default]'); if (def) { e.preventDefault(); def.click(); } }
   };
   document.addEventListener('keydown', keys, true);
   document.body.append(scrim, d);
   M().animate(scrim, [{ opacity: 0 }, { opacity: 1 }], 'default-effects');
   M().animate(d, [{ opacity: 0, transform: 'scale(.86)', clipPath: 'inset(0 0 40% 0 round 28px)' }, { opacity: 1, transform: 'none', clipPath: 'inset(0 0 0 0 round 28px)' }], 'default-spatial');
   setTimeout(() => { const f = d.querySelector('[autofocus], input, select, textarea') || foot.querySelector('[data-default]'); if (f) { f.focus(); if (f.select) f.select(); } }, 40);
   if (opts.onOpen) opts.onOpen(d, close);
  });
 }
 const confirm = (title, body, ok, opts) => dialog(Object.assign({ title, body, actions: [{ label: WT('취소'), value: false }, { label: ok || WT('확인'), value: true, kind: (opts && opts.danger) ? 'text danger' : 'text', default: true }] }, opts || {}));
 function prompt(title, value, opts) {
  opts = opts || {};
  const input = h('input', { value: value || '', placeholder: opts.placeholder || '', type: opts.type || 'text' });
  const f = h('div.field', null, opts.label ? h('label', { text: opts.label }) : null, input);
  return dialog({ title, body: h('div.stack', null, opts.text ? h('p', { text: opts.text, style: { margin: 0 } }) : null, f), size: 'narrow', actions: [{ label: WT('취소'), value: null }, { label: opts.ok || WT('확인'), default: true, value: () => input.value }] });
 }

 // ---------- snackbar ----------
 let snackHost = null;
 function snackbar(text, opts) {
  opts = opts || {};
  if (!snackHost) { snackHost = h('div.snack-host'); document.body.append(snackHost); }
  // M3: one snackbar at a time; a new one replaces the old
  clearSnackbars();
  const s = h('div.snack', { role: 'status' }, h('span', { text }));
  let timer;
  const close = () => { clearTimeout(timer); openSnacks.delete(close); M().animate(s, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(12px)' }], 'fast-effects').finished.then(() => s.remove(), () => s.remove()); setTimeout(() => s.remove(), 450); };
  if (opts.action) s.append(button(opts.action, { kind: 'text', onclick: () => { close(); opts.onAction && opts.onAction(); } }));
  if (opts.closable) s.append(iconButton('close', WT('닫기'), close, 'sm'));
  snackHost.append(s);
  M().animate(s, [{ opacity: 0, transform: 'translateY(24px) scale(.96)' }, { opacity: 1, transform: 'none' }], 'default-spatial');
  timer = setTimeout(close, opts.duration || (opts.action ? 6000 : 3500));
  openSnacks.add(close);
  return { close };
 }
 const openSnacks = new Set();
 function clearSnackbars() { Array.from(openSnacks).forEach(c => c()); }

 // ---------- loading indicator: polar shapes morphing while turning ----------
 const SHAPES = [[1, 0, 9], [1, .07, 9], [1, .1, 5], [1, .14, 4], [1, .05, 12], [1, .12, 7], [1, .02, 2]];
 function radius(shape, a) { const [r, amp, n] = shape; return r * (1 - amp + amp * Math.cos(n * a)); }
 function loadingIndicator(opts) {
  opts = opts || {};
  const wrap = h('span.loading' + (opts.contained ? '.contained' : ''), { role: 'progressbar', 'aria-label': WT('불러오는 중') });
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '-1.1 -1.1 2.2 2.2');
  const path = document.createElementNS(NS, 'path'); path.setAttribute('fill', 'currentColor');
  svg.append(path); wrap.append(svg);
  let i = 0, t0 = performance.now(), raf = 0;
  const step = now => {
   if (!wrap.isConnected && now - t0 > 1000) { cancelAnimationFrame(raf); return; }
   const per = 650;
   const k = ((now - t0) % per) / per;
   if (now - t0 >= per * (i + 1)) i++;
   const s = Math.min(1, root.WMotion.position(0.6, 200, k * 0.65));
   const A = SHAPES[i % SHAPES.length], B = SHAPES[(i + 1) % SHAPES.length];
   const rot = (now - t0) / 1000 * 2.4 + s * 1.2;
   let d = '';
   for (let j = 0; j <= 96; j++) {
    const a = j / 96 * Math.PI * 2;
    const r = (radius(A, a) * (1 - s) + radius(B, a) * s) * 0.92;
    d += (j ? 'L' : 'M') + (r * Math.cos(a + rot)).toFixed(4) + ' ' + (r * Math.sin(a + rot)).toFixed(4);
   }
   path.setAttribute('d', d + 'Z');
   raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return wrap;
 }
 // wavy linear progress (determinate when value is a number)
 function wavyProgress() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'wavy'); svg.setAttribute('preserveAspectRatio', 'none');
  const track = document.createElementNS(NS, 'line'), wave = document.createElementNS(NS, 'path');
  track.setAttribute('stroke', 'var(--secondary-container)'); track.setAttribute('stroke-width', '4'); track.setAttribute('stroke-linecap', 'round');
  wave.setAttribute('stroke', 'currentColor'); wave.setAttribute('stroke-width', '4'); wave.setAttribute('fill', 'none'); wave.setAttribute('stroke-linecap', 'round');
  svg.append(track, wave);
  let value = null, raf = 0;
  const draw = now => {
   const w = svg.clientWidth || 200;
   svg.setAttribute('viewBox', '0 0 ' + w + ' 10');
   const end = value == null ? w : Math.max(0, Math.min(1, value)) * w;
   const start = value == null ? ((now / 3) % (w * 1.6)) - w * 0.6 : 0;
   const s = Math.max(2, start), e = Math.min(w - 2, value == null ? start + w * 0.45 : end);
   let d = '';
   for (let x = s; x <= e; x += 2) d += (x === s ? 'M' : 'L') + x.toFixed(1) + ' ' + (5 + 2.4 * Math.sin((x - now / 18) / 6)).toFixed(2);
   wave.setAttribute('d', d);
   track.setAttribute('x1', Math.min(w - 2, e + 8)); track.setAttribute('x2', w - 2); track.setAttribute('y1', 5); track.setAttribute('y2', 5);
   if (svg.isConnected || now < 2000) raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
  svg.set = v => { value = v; };
  return svg;
 }

 // ---------- color picker (Google palette) ----------
 const PALETTE = [
  ['000000', '434343', '666666', '999999', 'B7B7B7', 'CCCCCC', 'D9D9D9', 'EFEFEF', 'F3F3F3', 'FFFFFF'],
  ['980000', 'FF0000', 'FF9900', 'FFFF00', '00FF00', '00FFFF', '4A86E8', '0000FF', '9900FF', 'FF00FF'],
  ['E6B8AF', 'F4CCCC', 'FCE5CD', 'FFF2CC', 'D9EAD3', 'D0E0E3', 'C9DAF8', 'CFE2F3', 'D9D2E9', 'EAD1DC'],
  ['DD7E6B', 'EA9999', 'F9CB9C', 'FFE599', 'B6D7A8', 'A2C4C9', 'A4C2F4', '9FC5E8', 'B4A7D6', 'D5A6BD'],
  ['CC4125', 'E06666', 'F6B26B', 'FFD966', '93C47D', '76A5AF', '6D9EEB', '6FA8DC', '8E7CC3', 'C27BA0'],
  ['A61C00', 'CC0000', 'E69138', 'F1C232', '6AA84F', '45818E', '3C78D8', '3D85C6', '674EA7', 'A64D79'],
  ['85200C', '990000', 'B45F06', 'BF9000', '38761D', '134F5C', '1155CC', '0B5394', '351C75', '741B47'],
  ['5B0F00', '660000', '783F04', '7F6000', '274E13', '0C343D', '1C4587', '073763', '20124D', '4C1130']
 ];
 function colorPicker(anchor, current, opts) {
  opts = opts || {};
  const grid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(10, 22px)', gap: '4px', padding: '8px' } });
  let pick;
  const result = new Promise(r => { pick = r; });
  for (const row of PALETTE) for (const c of row) {
   const sw = h('button.sl', { type: 'button', 'aria-label': '#' + c, style: { width: '22px', height: '22px', borderRadius: '50%', border: 0, padding: 0, cursor: 'pointer', background: '#' + c, boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.12)', outline: current && current.toUpperCase() === c ? '2px solid var(--primary)' : '' } });
   sw.addEventListener('click', () => { pick('#' + c); closeMenus(0); });
   grid.append(sw);
  }
  const custom = h('input', { type: 'color', value: current && /^#?[0-9a-f]{6}$/i.test(current) ? '#' + current.replace('#', '') : '#000000', style: { width: '36px', height: '28px', border: 0, background: 'none', padding: 0 } });
  custom.addEventListener('change', () => { pick(custom.value.toUpperCase()); closeMenus(0); });
  const extra = h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 8px 8px' } },
   opts.none ? button(opts.none, { kind: 'text xs', icon: 'format_clear', onclick: () => { pick(''); closeMenus(0); } }) : null,
   h('span', { style: { flex: 1 } }), h('span.t-body-s.muted', { text: WT('직접 선택') }), custom);
  menu(anchor, [{ node: grid }, { node: extra }], { focus: false }).then(v => pick(null));
  return result;
 }

 function setDisabled(el, on) { if (el) { el.disabled = !!on; } }
 function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
 function install() {
  attachRipple(document);
  attachTooltips(document);
 }
 root.WUI = { h, frag, icon, iconButton, button, menu, closeMenus, dialog, confirm, prompt, snackbar, clearSnackbars, loadingIndicator, wavyProgress, colorPicker, PALETTE, setDisabled, debounce, install };
})(typeof window !== 'undefined' ? window : globalThis);
