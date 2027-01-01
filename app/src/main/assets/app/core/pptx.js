// PPTX ⇄ slide model { size:{w,h}, slides:[{ id, bg, notes, transition, items:[{ id,type,x,y,w,h,rot,html,shape,fill,stroke,src }] }] }
(function (root) {
 'use strict';
 const X = () => root.WXml;
 const guid = () => { const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; return '{' + Array.from(b, (x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join('').toUpperCase() + '}'; };
 function sectionXml(slides) {
  if (!slides.some(s => typeof s.section === 'string')) return ''; const list = []; slides.forEach((s, i) => { if (typeof s.section === 'string' || !list.length) list.push({ n: typeof s.section === 'string' ? s.section : WT('기본 구역'), ids: [] }); list[list.length - 1].ids.push(256 + i); });
  return '<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">' + list.map(g => '<p14:section name="' + root.WXml.esc(g.n) + '" id="' + guid() + '"><p14:sldIdLst>' + g.ids.map(x => '<p14:sldId id="' + x + '"/>').join('') + '</p14:sldIdLst></p14:section>').join('') + '</p14:sectionLst></p:ext></p:extLst>';
 }
 const EMU = 9525;
 const uid = () => 'i' + Math.random().toString(36).slice(2, 9);
 const DEFAULT_SCHEME = { dk1: '000000', lt1: 'FFFFFF', dk2: '1F1F1F', lt2: 'EEEEEE', accent1: '4472C4', accent2: 'ED7D31', accent3: 'A5A5A5', accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47', hlink: '0563C1', folHlink: '954F72' };
 const SHAPE_READ_MAP = {
  rect: 'rect', roundRect: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', rtTriangle: 'triangle',
  diamond: 'diamond', rightArrow: 'arrow', leftArrow: 'arrowLeft', upArrow: 'arrowUp', downArrow: 'arrowDown',
  star5: 'star', line: 'line', hexagon: 'hexagon', pentagon: 'pentagon', homePlate: 'pentagon',
  chevron: 'chevron', cloud: 'cloud', heart: 'heart', plus: 'plus', mathPlus: 'plus',
  wedgeRectCallout: 'callout', wedgeRoundRectCallout: 'roundCallout', bentConnector3: 'connector', straightConnector1: 'connector'
 };
 const PRST = {
  rect: 'rect', roundRect: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', diamond: 'diamond',
  arrow: 'rightArrow', arrowLeft: 'leftArrow', arrowUp: 'upArrow', arrowDown: 'downArrow',
  star: 'star5', line: 'line', hexagon: 'hexagon', pentagon: 'homePlate', chevron: 'chevron',
  cloud: 'cloud', heart: 'heart', plus: 'plus', callout: 'wedgeRectCallout', roundCallout: 'wedgeRoundRectCallout', connector: 'bentConnector3'
 };

 const LEVEL = Math.round(root.WPaper.SLIDE.size * root.WPaper.SLIDE.step * 12700); // a list level in EMU
 // PowerPoint counts depths in 1/100000 of the shorter side
 function adjust(it) {
  const D = root.WPaper.SHAPE, s = Math.min(it.w, it.h) || 1, a = (part, side) => Math.round(part * side / s * 1e5), arrow = side => [['adj1', a(D.shaft, s)], ['adj2', a(D.head, side)]];
  const list = { roundRect: [['adj', a(D.corner, s)]], pentagon: [['adj', a(D.pentagon, it.w)]], hexagon: [['adj', a(D.hexagon, it.w)], ['vf', 115470]], chevron: [['adj', a(D.chevron, it.w)]], arrow: arrow(it.w), arrowLeft: arrow(it.w), arrowUp: arrow(it.h), arrowDown: arrow(it.h) }[it.shape] || [];
  return list.length ? `<a:avLst>${list.map(([k, v]) => `<a:gd name="${k}" fmla="val ${v}"/>`).join('')}</a:avLst>` : '<a:avLst/>';
 }
 const animOf = f => /wipe\((?:left|right)\)/i.test(f) ? 'slideLeft' : /wipe|fly|slide/i.test(f) ? 'slideUp' : /barn|zoom|box/i.test(f) ? 'zoom' : 'fade';

 // ================= READ =================
 async function read(bytes) {
  const zip = root.WZip.readZip(bytes);
  const presPath = 'ppt/presentation.xml';
  const pres = X().parse(await zip.text(presPath)).documentElement;
  const rels = X().relsMap(await zip.text('ppt/_rels/presentation.xml.rels'), 'ppt');
  const sz = X().kid(pres, 'sldSz');
  const size = { w: Math.round((+X().attr(sz, 'cx') || 12192000) / EMU), h: Math.round((+X().attr(sz, 'cy') || 6858000) / EMU) };
  const cache = {};
  const loadPart = async path => {
   if (cache[path]) return cache[path];
   const xml = await zip.text(path);
   if (!xml) return null;
   const p = { doc: X().parse(xml).documentElement, rels: X().relsMap(await zip.text(path.replace(/([^/]*)$/, '_rels/$1.rels')), path.replace(/\/[^/]*$/, '')), path };
   cache[path] = p; return p;
  };
  const slides = [], ids = {};
  let loadedTheme = null;
  // section names go to the first slide of each; empty sections have no slide and are left out
  const secOf = {}; for (const sec of X().all(pres, 'section')) { const f = X().all(sec, 'sldId')[0]; if (f) secOf[X().attr(f, 'id')] = X().attr(sec, 'name') || WT('제목 없는 구역'); }
  for (const id of X().kids(X().kid(pres, 'sldIdLst'), 'sldId')) {
   const rel = rels[X().rid(id)];
   if (!rel) continue;
   const slide = await loadPart(rel.target);
   if (!slide) continue;
   const layoutRel = Object.values(slide.rels).find(r => r.type === 'slideLayout');
   const layout = layoutRel ? await loadPart(layoutRel.target) : null;
   const masterRel = layout && Object.values(layout.rels).find(r => r.type === 'slideMaster');
   const master = masterRel ? await loadPart(masterRel.target) : null;
   const themeRel = master && Object.values(master.rels).find(r => r.type === 'theme');
   const theme = themeRel ? await loadPart(themeRel.target) : null;
   const scheme = Object.assign({}, DEFAULT_SCHEME);
   if (theme) {
    const cs = X().all(theme.doc, 'clrScheme')[0];
    if (cs) for (const c of X().kids(cs)) { const v = X().kid(c, 'srgbClr') || X().kid(c, 'sysClr'); if (v) scheme[X().ln(c)] = (X().attr(v, 'val') === 'windowText' ? '000000' : X().attr(v, 'val') === 'window' ? 'FFFFFF' : (X().attr(v, 'lastClr') || X().attr(v, 'val'))).toUpperCase(); }
    if (!loadedTheme) loadedTheme = { name: X().attr(theme.doc, 'name') || 'Workspace', bg: scheme.lt1, fg: scheme.dk1, accent: scheme.accent1, scheme: Object.assign({}, scheme) };
   }
   const ctx = { zip, scheme, size, slide, layout, master, media: {} };
   const s = { id: uid(), bg: null, notes: '', transition: '', items: [] }; ids[slide.path] = s.id;
   if (X().attr(slide.doc, 'show') === '0') s.skip = true;
   if (secOf[X().attr(id, 'id')] != null) s.section = secOf[X().attr(id, 'id')];
   s.bg = bgOf(slide.doc, Object.assign({}, ctx, { part: slide })) || (layout && bgOf(layout.doc, Object.assign({}, ctx, { part: layout }))) || (master && bgOf(master.doc, Object.assign({}, ctx, { part: master }))) || 'FFFFFF';
   if (s.bg && typeof s.bg === 'object') {
    if (s.bg.blipTarget) {
     const b = await zip.bytes(s.bg.blipTarget);
     if (b) s.bgImage = X().dataUrl(b, s.bg.blipTarget);
    } else if (s.bg.src) {
     s.bgImage = s.bg.src;
    }
    s.bg = 'FFFFFF';
   }
   if (s.bgImage && !s.bg) s.bg = 'FFFFFF';
   // master/layout decorative shapes that are not placeholders
   for (const part of [master, layout]) {
    if (!part || X().attr(slide.doc, 'showMasterSp') === '0') continue;
    const tree = X().path(part.doc, 'cSld', 'spTree');
    const deco = [];
    await shapes(tree, Object.assign({}, ctx, { part }), deco, null, true);
    deco.forEach(d => { d.locked = true; s.items.push(d); });
   }
   const spIdMap = {}, dias = {};
   await shapes(X().path(slide.doc, 'cSld', 'spTree'), Object.assign({}, ctx, { part: slide, spIdMap, dias }), s.items, null, false);
   for (const it of s.items) if (it.groupId && dias[it.groupId]) it.dia = dias[it.groupId];
   const tr = X().all(slide.doc, 'transition')[0];
   if (tr) {
    const adv = +X().attr(tr, 'advTm'); if (adv > 0) s.advance = Math.max(1, Math.round(adv / 1000));
    const xmlStr = tr.outerHTML || '';
    if (/morph/i.test(xmlStr)) s.transition = 'morph';
    else { const k = X().kids(tr)[0]; s.transition = !k && s.advance ? '' : k ? ({ fade: 'fade', push: 'slide', wipe: 'slide', cover: 'slide', zoom: 'zoom' }[X().ln(k)] || 'fade') : ''; /* an empty transition changes nothing */ }
   }
   // Read basic object animations from <p:timing>
   const timing = X().kid(slide.doc, 'timing');
   if (timing) {
    for (const spTgt of X().all(timing, 'spTgt')) {
     const spid = X().attr(spTgt, 'spid');
     const it = spIdMap[spid];
     if (it && !it.anim) {
      let node = spTgt;
      let anim = 'fade';
      while (node && node !== timing) {
       const ln = X().ln(node);
       if (ln === 'animEffect') { const f = X().attr(node, 'filter') || ''; anim = animOf(f); break; }
       if (ln === 'set') { const box = node.parentNode, next = box && X().kids(box, 'animEffect')[0]; anim = next ? animOf(X().attr(next, 'filter') || '') : 'fade'; }
       node = node.parentNode;
      }
      it.anim = anim;
     }
    }
   }
   const notesRel = Object.values(slide.rels).find(r => r.type === 'notesSlide');
   if (notesRel) {
    const notes = await loadPart(notesRel.target);
    if (notes) for (const sp of X().all(notes.doc, 'sp')) { const ph = X().all(sp, 'ph')[0]; if (ph && /^(body|obj)?$/.test(X().attr(ph, 'type') || '')) /* a box without a type is one for words */ s.notes = X().all(sp, 'p').map(p => X().all(p, 't').map(t => t.textContent).join('')).join('\n').trim(); }
   }
   slides.push(s);
  }
  for (const s of slides) for (const it of s.items) if (/^#slide:/.test(it.link || '')) { const id = ids[it.link.slice(7)]; if (id) it.link = '#slide:' + id; else delete it.link; }
  if (!slides.length) slides.push({ id: uid(), bg: 'FFFFFF', items: [], notes: '' });
  const model = { kind: 'slides', size, slides, active: 0 };
  if (loadedTheme) model.theme = loadedTheme;
  return model;
 }

 function colorFrom(el, ctx) {
  if (!el) return null;
  const c = X().kid(el, 'srgbClr') || X().kid(el, 'schemeClr') || X().kid(el, 'sysClr') || X().kid(el, 'prstClr');
  if (!c) return null;
  let hex;
  const ln = X().ln(c);
  if (ln === 'srgbClr') hex = X().attr(c, 'val');
  else if (ln === 'sysClr') hex = X().attr(c, 'lastClr') || '000000';
  else if (ln === 'prstClr') hex = { black: '000000', white: 'FFFFFF', red: 'FF0000', blue: '0000FF', green: '00FF00' }[X().attr(c, 'val')] || '000000';
  else { const v = X().attr(c, 'val'); hex = ctx.scheme[{ tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' }[v] || v] || '000000'; }
  hex = String(hex).toUpperCase();
  const lumMod = X().kid(c, 'lumMod'), lumOff = X().kid(c, 'lumOff'), shade = X().kid(c, 'shade'), tint = X().kid(c, 'tint');
  if (lumMod || lumOff) hex = lum(hex, lumMod ? +X().attr(lumMod, 'val') / 100000 : 1, lumOff ? +X().attr(lumOff, 'val') / 100000 : 0);
  if (shade) hex = mix(hex, '000000', 1 - +X().attr(shade, 'val') / 100000);
  if (tint) hex = mix(hex, 'FFFFFF', 1 - +X().attr(tint, 'val') / 100000);
  const alpha = X().kid(c, 'alpha');
  if (alpha && +X().attr(alpha, 'val') < 20000) return null;
  return hex;
 }
 function mix(a, b, t) { return [0, 2, 4].map(i => Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t).toString(16).padStart(2, '0')).join('').toUpperCase(); }
 // dashes by name, or as pairs of a stroke and a gap in 1/100000 of the line width
 function dashOf(ln) {
  const name = X().attr(X().kid(ln, 'prstDash'), 'val'), ds = X().kid(X().kid(ln, 'custDash'), 'ds');
  if (ds) return parseFloat(X().attr(ds, 'd')) > 150000 ? 'dash' : 'dot';
  return name && name !== 'solid' ? (/dash/i.test(name) ? 'dash' : 'dot') : '';
 }
 // LibreOffice writes ready-made shapes as drawn outlines: corners in halves of the box, D for a depth that can vary
 const OUTLINES = { chevron: '0,0 D,0 1,.5 D,1 0,1 D,.5', pentagon: '0,0 D,0 1,.5 D,1 0,1', triangle: '.5,0 1,1 0,1', diamond: '.5,0 1,.5 .5,1 0,.5', hexagon: 'D,0 D,0 1,.5 D,1 D,1 0,.5' };
 function outlineOf(geom) {
  if (!geom) return null;
  const paths = X().all(geom, 'path'), path = paths[0], w = +X().attr(path, 'w'), h = +X().attr(path, 'h'), steps = X().kids(path);
  if (paths.length !== 1 || !w || !h || steps.some(s => !/^(moveTo|lnTo|close)$/.test(X().ln(s)))) return 'rect';
  let pts = X().all(path, 'pt').map(p => [+X().attr(p, 'x') / w, +X().attr(p, 'y') / h]); if (pts.length > 1 && String(pts[0]) === String(pts[pts.length - 1])) pts = pts.slice(0, -1);
  const fits = want => { const q = want.split(' ').map(s => s.split(',')); return q.length === pts.length && pts.some((_, from) => q.every((c, i) => { const p = pts[(from + i) % pts.length]; return c.every((v, k) => v === 'D' ? p[k] > .02 && p[k] < .98 : Math.abs(p[k] - v) < .02); })); };
  return Object.keys(OUTLINES).find(k => fits(OUTLINES[k])) || 'rect';
 }
 function lum(hex, mod, off) {
  let [r, g, b] = [0, 2, 4].map(i => parseInt(hex.substr(i, 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b); let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) { const d = max - min; s = l > .5 ? d / (2 - max - min) : d / (max + min); h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
  l = Math.max(0, Math.min(1, l * mod + off));
  const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  if (!s) r = g = b = l; else { const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; r = f(p, q, h + 1 / 3); g = f(p, q, h); b = f(p, q, h - 1 / 3); }
  return [r, g, b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
 }
 function bgOf(doc, ctx) {
  const bg = X().path(doc, 'cSld', 'bg');
  if (!bg) return null;
  const pr = X().kid(bg, 'bgPr');
  if (pr) {
   const blip = X().all(pr, 'blip')[0];
   if (blip && ctx.part) {
    const rel = ctx.part.rels[X().attr(blip, 'embed')];
    if (rel && rel.target) return { blipTarget: rel.target };
   }
   const solid = X().kid(pr, 'solidFill'); if (solid) return colorFrom(solid, ctx);
   const grad = X().kid(pr, 'gradFill'); if (grad) { const gs = X().all(grad, 'gs')[0]; if (gs) return colorFrom(gs, ctx); }
  }
  const ref = X().kid(bg, 'bgRef'); if (ref) return colorFrom(ref, ctx);
  return null;
 }

 function xfrmOf(sp) {
  const x = X().all(sp, 'xfrm')[0];
  if (!x) return null;
  const off = X().kid(x, 'off'), ext = X().kid(x, 'ext');
  if (!off || !ext) return null;
  return { x: +X().attr(off, 'x') / EMU, y: +X().attr(off, 'y') / EMU, w: +X().attr(ext, 'cx') / EMU, h: +X().attr(ext, 'cy') / EMU, rot: (+X().attr(x, 'rot') || 0) / 60000, flipH: X().attr(x, 'flipH') === '1' };
 }
 function phOf(sp) { const ph = X().all(X().kid(sp, 'nvSpPr') || X().kid(sp, 'nvPicPr') || X().kid(sp, 'nvGraphicFramePr') || sp, 'ph')[0]; return ph ? { type: X().attr(ph, 'type') || 'body', idx: X().attr(ph, 'idx') } : null; }
 function findPh(part, ph) {
  if (!part) return null;
  const all = X().all(part.doc, 'sp');
  return all.find(s => { const p = phOf(s); return p && ph.idx != null && p.idx === ph.idx; }) || all.find(s => { const p = phOf(s); return p && (p.type === ph.type || (ph.type === 'ctrTitle' && p.type === 'title') || (ph.type === 'subTitle' && p.type === 'body')); });
 }
 function phDefaultSize(ph) { if (!ph) return 18; if (/title|ctrTitle/.test(ph.type)) return 40; if (ph.type === 'subTitle') return 24; if (ph.type === 'body' || ph.type === 'obj') return 24; return 14; }

 async function shapes(tree, ctx, out, group, decorative) {
  if (!tree) return;
  for (const sp of X().kids(tree)) {
   const n = X().ln(sp);
   if (n === 'grpSp') {
    const gx = X().kid(X().kid(sp, 'grpSpPr'), 'xfrm');
    let g = group;
    if (gx) {
     const off = X().kid(gx, 'off'), ext = X().kid(gx, 'ext'), choff = X().kid(gx, 'chOff'), chext = X().kid(gx, 'chExt');
     if (off && ext && choff && chext) {
      const sx = (+X().attr(ext, 'cx') || 1) / (+X().attr(chext, 'cx') || 1), sy = (+X().attr(ext, 'cy') || 1) / (+X().attr(chext, 'cy') || 1);
      g = { ox: +X().attr(off, 'x') / EMU, oy: +X().attr(off, 'y') / EMU, cx: +X().attr(choff, 'x') / EMU, cy: +X().attr(choff, 'y') / EMU, sx, sy, parent: group, gid: uid() };
     }
    }
    await shapes(sp, ctx, out, g, decorative);
    continue;
   }
   if (n === 'AlternateContent') { const ch = X().kid(sp, 'Choice') || X().kid(sp, 'Fallback'); if (ch) await shapes(ch, ctx, out, group, decorative); continue; }
   if (n !== 'sp' && n !== 'pic' && n !== 'graphicFrame' && n !== 'cxnSp') continue;
   const ph = phOf(sp);
   if (decorative && ph) continue;
   let geo = xfrmOf(n === 'graphicFrame' ? sp : (X().kid(sp, 'spPr') || sp));
   let inherited = null;
   if (ph) inherited = findPh(ctx.layout, ph) || findPh(ctx.master, ph);
   if (!geo && inherited) geo = xfrmOf(X().kid(inherited, 'spPr')) || (findPh(ctx.master, ph) && xfrmOf(X().kid(findPh(ctx.master, ph), 'spPr')));
   if (!geo) continue;
   for (let g = group; g; g = g.parent) { geo.x = g.ox + (geo.x - g.cx) * g.sx; geo.y = g.oy + (geo.y - g.cy) * g.sy; geo.w *= g.sx; geo.h *= g.sy; }
   const item = { id: uid(), x: geo.x, y: geo.y, w: geo.w, h: geo.h };
   if (geo.rot) item.rot = geo.rot;
   if (group && group.gid) item.groupId = group.gid;
   const cNvPr = X().all(sp, 'cNvPr')[0];
   let descrChart = null, hold = '';
   if (cNvPr) {
    const link = linkOf(X().kid(cNvPr, 'hlinkClick'), ctx); if (link) item.link = link;
    const spid = X().attr(cNvPr, 'id');
    if (spid && ctx.spIdMap) ctx.spIdMap[spid] = item;
    const nm = X().attr(cNvPr, 'name') || '';
    const gm = /^grp:([\w-]+)\|/.exec(nm), role = /^(?:grp:[\w-]+\|)?role:(slideNumber|stamp|masterFooter)\|/.exec(nm);
    if (role) item.role = role[1];
    if (gm) item.groupId = gm[1];
    if (/^(1|true)$/.test(X().attr(cNvPr, 'hidden') || '')) item.hidden = true;
    const lk = X().all(sp, n === 'pic' ? 'picLocks' : 'spLocks')[0]; if (lk && X().attr(lk, 'noMove') === '1') item.locked = true;
    const dsc = X().attr(cNvPr, 'descr') || '';
    if (dsc.startsWith('ws-chart:')) {
     try { descrChart = JSON.parse(dsc.slice(9)); } catch (_) {}
    } else if (dsc.startsWith('ws-ph:')) {
     try { const a = JSON.parse(dsc.slice(6)); if (Array.isArray(a)) { item.placeholder = String(a[0]); hold = String(a[1] || ''); } } catch (_) {}
    } else if (dsc.startsWith('ws-dia:') && item.groupId && ctx.dias) {
     try { ctx.dias[item.groupId] = JSON.parse(dsc.slice(7)); } catch (_) {}
    }
   }
   if (descrChart) {
    let fallbackSrc = null;
    if (n === 'pic') {
     const blip = X().all(sp, 'blip')[0];
     const rel = blip && ctx.part.rels[X().attr(blip, 'embed')];
     if (rel) { const b = await ctx.zip.bytes(rel.target); if (b) fallbackSrc = X().dataUrl(b, rel.target); }
    }
    const chItem = Object.assign(item, { type: 'chart', chart: descrChart });
    if (fallbackSrc) chItem.src = fallbackSrc;
    out.push(chItem);
    continue;
   }
   if (n === 'pic') {
    const blip = X().all(sp, 'blip')[0];
    const rel = blip && ctx.part.rels[X().attr(blip, 'embed')];
    if (!rel) continue;
    let src = ctx.media[rel.target];
    if (src === undefined) { const b = await ctx.zip.bytes(rel.target); src = b && !/\.(emf|wmf)$/i.test(rel.target) ? X().dataUrl(b, rel.target) : null; ctx.media[rel.target] = src; }
    if (!src) continue;
    const picSpPr = X().kid(sp, 'spPr');
    const picGeom = picSpPr && X().kid(picSpPr, 'prstGeom');
    if (picGeom && X().attr(picGeom, 'prst') === 'roundRect') {
     const gd = X().all(picGeom, 'gd')[0];
     const fm = gd && X().attr(gd, 'fmla');
     const adj = fm && /val\s+(\d+)/.exec(fm);
     const pct = adj ? +adj[1] / 100000 : 0.12;
     item.radius = Math.round(Math.min(item.w, item.h) * pct);
    }
    const picLn = picSpPr && X().kid(picSpPr, 'ln');
    if (picLn && !X().kid(picLn, 'noFill')) {
     const sc = colorFrom(X().kid(picLn, 'solidFill'), ctx);
     if (sc) item.stroke = sc;
     const pd = dashOf(picLn); if (pd) item.strokeDash = pd;
     const lw = +X().attr(picLn, 'w'); if (lw) item.strokeW = Math.round(lw / 1270) / 10;
    }
    const amt = X().all(blip, 'alphaModFix')[0], op = amt ? Math.round(+X().attr(amt, 'amt') / 1000) / 100 : 1; if (op > 0 && op < 1) item.opacity = op;
    if (X().kid(X().kid(picSpPr, 'effectLst'), 'outerShdw')) item.shadow = true;
    out.push(Object.assign(item, { type: 'image', src }));
    continue;
   }
   if (n === 'graphicFrame') {
    const tbl = X().all(sp, 'tbl')[0];
    if (tbl) {
     const gridCols = X().kids(X().kid(tbl, 'tblGrid'), 'gridCol').map(gc => Math.round((+X().attr(gc, 'w') || 0) / EMU));
     const rows = X().kids(tbl, 'tr').map(tr => X().kids(tr, 'tc').map(tc => {
      if (X().attr(tc, 'hMerge') === '1' || X().attr(tc, 'vMerge') === '1') return { skip: true };
      const span = +(X().attr(tc, 'gridSpan') || 1), rs = +(X().attr(tc, 'rowSpan') || 1);
      const fill = colorFrom(X().kid(X().kid(tc, 'tcPr'), 'solidFill'), ctx);
      const cell = { html: textBody(X().kid(tc, 'txBody'), ctx, null, root.WPaper.SLIDE.table) || '<p><br></p>' };
      if (fill) cell.bg = fill;
      if (span > 1) cell.colspan = span;
      if (rs > 1) cell.rowspan = rs;
      return cell;
     }));
     out.push(Object.assign(item, { type: 'table', rows, colW: gridCols.length ? gridCols : null }));
    }
    continue;
   }
   const spPr = X().kid(sp, 'spPr');
   const prst = X().attr(X().kid(spPr, 'prstGeom'), 'prst') || outlineOf(X().kid(spPr, 'custGeom'));
   let fill = null;
   const fillEl = X().kid(spPr, 'solidFill') || (X().kid(spPr, 'gradFill') && X().all(X().kid(spPr, 'gradFill'), 'gs')[0]);
   if (fillEl) {
    fill = colorFrom(fillEl, ctx);
    const alphaEl = X().all(fillEl, 'alpha')[0];
    if (alphaEl) { const op = Math.round(+X().attr(alphaEl, 'val') / 1000) / 100; if (op > 0 && op < 1) item.opacity = op; }
   } else if (!X().kid(spPr, 'noFill')) { const style = X().kid(sp, 'style'); const fr = style && X().kid(style, 'fillRef'); if (fr && +X().attr(fr, 'idx') > 0 && !ph) fill = colorFrom(fr, ctx); }
   let stroke = null;
   const ln = X().kid(spPr, 'ln');
   if (ln && !X().kid(ln, 'noFill')) {
    stroke = colorFrom(X().kid(ln, 'solidFill'), ctx);
    const lw = +X().attr(ln, 'w'); if (lw) item.strokeW = Math.round(lw / 1270) / 10;
    const dash = dashOf(ln); if (dash) item.strokeDash = dash;
   } else if (!ln && !ph) { const style = X().kid(sp, 'style'); const lr = style && X().kid(style, 'lnRef'); if (lr && +X().attr(lr, 'idx') > 0) stroke = colorFrom(lr, ctx); }
   const eff = X().kid(spPr, 'effectLst');
   if (eff && X().kid(eff, 'outerShdw')) item.shadow = true;
   const tb = X().kid(sp, 'txBody');
   let html = tb ? textBody(tb, ctx, ph, phDefaultSize(ph), inherited) : '';
   if (item.placeholder && !html.replace(/<[^>]+>/g, '').trim()) { // an empty title or body box stays, ready to type in
    out.push(Object.assign(item, { type: 'text', html: /<(?!\/?(p|span|ul|ol|li|br)\b)|\son/i.test(hold) ? '<p></p>' : hold })); continue;
   }
   if (n === 'cxnSp') { out.push(Object.assign(item, { type: 'shape', shape: prst === 'bentConnector3' ? 'connector' : 'line', stroke: stroke || '000000' })); continue; }
   const isShape = (prst && prst !== 'rect') || fill || stroke;
   if (!html.replace(/<[^>]+>/g, '').trim() && !isShape) continue;
   if (!isShape && item.opacity == null) { const al = X().all(tb, 'rPr').map(r => X().all(r, 'alpha')[0]).filter(Boolean)[0], op = al ? Math.round(+X().attr(al, 'val') / 1000) / 100 : 1; if (op > 0 && op < 1) item.opacity = op; }
   const boxed = X().attr(X().all(sp, 'cNvSpPr')[0], 'txBox') === '1' && (!prst || prst === 'rect') && html.replace(/<[^>]+>/g, '').trim(); // a text box with a colour or a line is still a text box
   if (isShape && !boxed) html = html.replace(/<(p|li)>/g, '<$1 style="text-align:left">'); // files begin on the left when nothing is said, our shapes in the middle
   if (boxed && isShape) out.push(Object.assign(item, { type: 'text', html }, fill ? { fill } : null, stroke ? { stroke } : null));
   else if (isShape) out.push(Object.assign(item, { type: 'shape', shape: mapShape(prst), fill: fill || '', stroke: stroke || '', html }));
   else out.push(Object.assign(item, { type: 'text', html }));
   const anchor = X().attr(X().kid(tb, 'bodyPr'), 'anchor');
   if (anchor) item.valign = anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top';
   else if (ph && /title|ctrTitle/.test(ph.type)) item.valign = ph.type === 'ctrTitle' ? 'bottom' : 'middle';
   if (ph) item.ph = ph.type;
  }
 }
 const mapShape = p => SHAPE_READ_MAP[p] || 'rect';

 function textBody(tb, ctx, ph, defSize, inherited) {
  if (!tb) return '';
  // inherited level styles from placeholder on layout/master
  let lvlDef = {};
  const masterStyles = ctx.master && X().kid(ctx.master.doc, 'txStyles');
  if (masterStyles) {
   const key = ph && /title|ctrTitle/.test(ph.type) ? 'titleStyle' : ph ? 'bodyStyle' : 'otherStyle';
   const ls = X().kid(masterStyles, key);
   const l1 = ls && X().kid(ls, 'lvl1pPr');
   if (l1) { const dr = X().kid(l1, 'defRPr'); if (dr && X().attr(dr, 'sz')) defSize = +X().attr(dr, 'sz') / 100; if (dr) { const c = colorFrom(X().kid(dr, 'solidFill'), ctx); if (c) lvlDef.color = c; } }
  }
  const inhSz = inherited && X().all(inherited, 'defRPr').map(e => X().attr(e, 'sz')).find(Boolean);
  if (inhSz) defSize = +inhSz / 100;
  const lst = X().kid(tb, 'lstStyle');
  const lstSz = lst && X().all(lst, 'defRPr').map(e => X().attr(e, 'sz')).find(Boolean);
  if (lstSz) defSize = +lstSz / 100;
  const autofit = X().kid(X().kid(tb, 'bodyPr'), 'normAutofit');
  const scale = autofit && X().attr(autofit, 'fontScale') ? +X().attr(autofit, 'fontScale') / 100000 : 1;
  const out = [];
  const open = []; // open lists, outermost first; each has an open <li>
  const closeTo = d => { while (open.length > d) out.push(`</li></${open.pop().tag}>`); };
  for (const p of X().kids(tb, 'p')) {
   const ppr = X().kid(p, 'pPr');
   const algn = X().attr(ppr, 'algn');
   const align = algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'just' ? 'justify' : '';
   const bullet = ppr && (X().kid(ppr, 'buChar') || X().kid(ppr, 'buAutoNum'));
   const noBullet = ppr && X().kid(ppr, 'buNone');
   const isBody = ph && (ph.type === 'body' || ph.type === 'obj') && !noBullet;
   const listTag = bullet ? (X().ln(bullet) === 'buAutoNum' ? 'ol' : 'ul') : (isBody ? 'ul' : null);
   const runs = [];
   for (const r of X().kids(p)) {
    const n = X().ln(r);
    if (n === 'br') { runs.push('<br>'); continue; }
    if (n !== 'r' && n !== 'fld') continue;
    const t = X().kid(r, 't');
    let s = X().escHtml(t ? t.textContent : '');
    if (!s) continue;
    const rpr = X().kid(r, 'rPr');
    const css = [];
    const sz = X().attr(rpr, 'sz');
    css.push('font-size:' + Math.round((sz ? +sz / 100 : defSize) * scale * 10) / 10 + 'pt');
    const col = colorFrom(X().kid(rpr, 'solidFill'), ctx) || lvlDef.color;
    if (col && '#' + col !== root.WPaper.INK.text) css.push('color:#' + col);
    const latin = X().attr(X().kid(rpr, 'ea'), 'typeface') || X().attr(X().kid(rpr, 'latin'), 'typeface');
    if (latin && !/^\+/.test(latin)) css.push("font-family:'" + latin + "'");
    const spc = +X().attr(rpr, 'spc') || 0;
    if (Math.abs(spc) >= 15) css.push('letter-spacing:' + (Math.round(spc / 10) / 10) + 'pt');
    const mark = colorFrom(X().kid(rpr, 'highlight'), ctx); if (mark) css.push('background-color:#' + mark);
    const up = +X().attr(rpr, 'baseline') || 0; if (up) s = up > 0 ? '<sup>' + s + '</sup>' : '<sub>' + s + '</sub>';
    if (X().attr(rpr, 'b') === '1') s = '<b>' + s + '</b>';
    if (X().attr(rpr, 'i') === '1') s = '<i>' + s + '</i>';
    if (X().attr(rpr, 'u') && X().attr(rpr, 'u') !== 'none') s = '<u>' + s + '</u>';
    if (X().attr(rpr, 'strike') && X().attr(rpr, 'strike') !== 'noStrike') s = '<s>' + s + '</s>';
    const link = linkOf(X().kid(rpr, 'hlinkClick'), ctx), run = `<span style="${css.join(';')}">${s}</span>`;
    runs.push(link && link[0] !== '#' ? `<a href="${X().escHtml(link).replace(/"/g, '&quot;')}">${run}</a>` : run);
   }
   const inner = runs.join('') || '<br>';
   const pcss = align ? ['text-align:' + align] : [], gap = k => { const g = X().kid(X().kid(ppr, k), 'spcPts'); return g ? +X().attr(g, 'val') / 100 : null; }, ls = X().kid(X().kid(ppr, 'lnSpc'), 'spcPct'), lh = ls ? parseFloat(X().attr(ls, 'val')) / (/%/.test(X().attr(ls, 'val')) ? 100 : 100000) : 0, up = gap('spcBef'), dn = gap('spcAft');
   if (lh && Math.abs(lh - 1) > .005) pcss.push('line-height:' + Math.round(lh * 1000) / 1000);
   if (up) pcss.push('margin-top:' + up + 'pt'); if (dn) pcss.push('margin-bottom:' + dn + 'pt');
   if (!listTag && ppr) { const ml = Math.round((+X().attr(ppr, 'marL') || 0) / 1270) / 10, ti = Math.round((+X().attr(ppr, 'indent') || 0) / 1270) / 10; if (ml) pcss.push('margin-left:' + ml + 'pt'); if (ti) pcss.push('text-indent:' + ti + 'pt'); }
   const st = pcss.length ? ` style="${pcss.join(';')}"` : '';
   if (listTag && runs.length) {
    const lvl = Math.min(open.length, Math.max(0, +X().attr(ppr, 'lvl') || 0)), at = +X().attr(bullet, 'startAt') || 1;
    closeTo(lvl + 1);
    if (open.length === lvl + 1 && (open[lvl].tag !== listTag || open[lvl].at !== at)) closeTo(lvl);
    if (open.length === lvl + 1) out.push('</li>'); else { out.push(`<${listTag}${listTag === 'ol' && at > 1 ? ` start="${at}"` : ''}>`); open.push({ tag: listTag, at }); }
    out.push(`<li${st}>${inner}`);
   } else {
    closeTo(0);
    out.push(`<p${st}>${inner}</p>`);
   }
  }
  closeTo(0);
  return out.join('');
 }

 // ================= WRITE =================
 const e = s => X().esc(s);
 const emu = v => Math.round((+v || 0) * EMU);
 // a list item holding another list is split: its own words first, then the inner list
 function flat(li) { const own = li.cloneNode(false), kids = []; for (const c of Array.from(li.childNodes)) { if (c.nodeType === 1 && /^(UL|OL)$/.test(c.tagName)) kids.push(c); else if (c.nodeType === 1 && /^(P|DIV)$/.test(c.tagName) && !c.querySelector('p,div,ul,ol')) { if (own.childNodes.length) own.append(li.ownerDocument.createElement('br')); own.append(...Array.from(c.childNodes)); } else own.append(c); } return { own, kids }; }
 const SHADOW = it => it.shadow ? '<a:effectLst><a:outerShdw blurRad="63500" dist="25400" dir="5400000" algn="ctr"><a:srgbClr val="000000"><a:alpha val="25000"/></a:srgbClr></a:outerShdw></a:effectLst>' : '';
 function paragraphsXml(html, defaultSize, alpha, defAlign) {
  const doc = new DOMParser().parseFromString('<body>' + (html || '') + '</body>', 'text/html');
  const paras = []; let from = 1;
  const walk = (el, list, lvl) => {
   for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 3) { if (n.nodeValue.trim()) paras.push({ el: { childNodes: [n] , style: {} }, node: n, list, lvl, single: true }); continue; }
    if (n.nodeType !== 1) continue;
    if (n.tagName === 'UL' || n.tagName === 'OL') { const was = from; from = n.tagName === 'OL' ? +n.getAttribute('start') || 1 : 1; walk(n, n.tagName, list ? (lvl || 0) + 1 : 0); from = was; continue; }
    if (n.tagName === 'LI' && n.querySelector('ul,ol') && !n.querySelector('table')) { const f = flat(n); if (f.own.childNodes.length) paras.push({ node: f.own, list, lvl: lvl || 0, from }); for (const k of f.kids) { const was = from; from = k.tagName === 'OL' ? +k.getAttribute('start') || 1 : 1; walk(k, k.tagName, (lvl || 0) + 1); from = was; } continue; }
    if (n.tagName === 'TABLE') { n.querySelectorAll('tr').forEach(tr => paras.push({ text: Array.from(tr.cells).map(c => c.textContent.trim()).join('    '), list: null })); continue; }
    if (/^(P|DIV|LI|H[1-6])$/.test(n.tagName)) { if (n.querySelector('p,div,ul,ol')) walk(n, list, lvl); else paras.push({ node: n, list: n.tagName === 'LI' ? list : null, lvl: lvl || 0, from }); continue; }
    paras.push({ node: n, list, lvl: lvl || 0, inline: true });
   }
  };
  walk(doc.body, null, 0);
  // merge consecutive inline nodes into one paragraph
  const merged = [];
  for (const p of paras) { if ((p.inline || p.single) && merged.length && merged[merged.length - 1].inlineGroup) merged[merged.length - 1].nodes.push(p.node); else if (p.inline || p.single) merged.push({ inlineGroup: true, nodes: [p.node], list: p.list, lvl: p.lvl }); else merged.push(p); }
  if (!merged.length) return `<a:p><a:endParaRPr lang="ko-KR" sz="${Math.round(defaultSize * 100)}"/></a:p>`;
  return merged.map(p => {
   if (p.text != null) return `<a:p><a:r><a:rPr lang="ko-KR" sz="${Math.round(defaultSize * 100)}"/><a:t>${e(p.text)}</a:t></a:r></a:p>`;
   const node = p.node || null;
   const align = node && node.style ? node.style.textAlign : '';
   const algn = align === 'center' ? 'ctr' : align === 'right' ? 'r' : align === 'justify' ? 'just' : '';
   const css = node && node.style || {}, pt = v => X().toPt(v) || 0, ml = p.list ? 0 : pt(css.marginLeft), ti = p.list ? 0 : pt(css.textIndent), lh = parseFloat(css.lineHeight), room = (ml ? ` marL="${Math.round(ml * 12700)}"` : '') + (ti ? ` indent="${Math.round(ti * 12700)}"` : '');
   const spc = (lh > 0 && !/[a-z%]/i.test(css.lineHeight) ? `<a:lnSpc><a:spcPct val="${Math.round(lh * 100000)}"/></a:lnSpc>` : '') + (pt(css.marginTop) ? `<a:spcBef><a:spcPts val="${Math.round(pt(css.marginTop) * 100)}"/></a:spcBef>` : '') + (pt(css.marginBottom) ? `<a:spcAft><a:spcPts val="${Math.round(pt(css.marginBottom) * 100)}"/></a:spcAft>` : '');
   let ppr = '';
   const attrs = ((algn || defAlign) ? ` algn="${algn || defAlign}"` : '') + (p.list ? ` marL="${LEVEL * (1 + (p.lvl || 0))}" indent="${-LEVEL}"${p.lvl ? ` lvl="${Math.min(8, p.lvl)}"` : ''}` : room);
   const bu = p.list === 'OL' ? '<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"' + (p.from > 1 ? ' startAt="' + p.from + '"' : '') + '/>' : p.list === 'UL' ? '<a:buFont typeface="Arial"/><a:buChar char="•"/>' : '<a:buNone/>';
   ppr = `<a:pPr${attrs}>${spc}${bu}</a:pPr>`;
   const runs = [];
   const visit = (n, st) => {
    if (n.nodeType === 3) { const t = n.nodeValue.replace(/[ \t\r\n\f]+/g, ' '); if (t) runs.push(runXml(t, st, defaultSize)); return; }
    if (n.nodeType !== 1) return;
    if (n.tagName === 'BR') { runs.push(`<a:br><a:rPr lang="ko-KR" sz="${Math.round((st.size || defaultSize) * 100)}"/></a:br>`); return; }
    const s = Object.assign({}, st);
    const tg = n.tagName;
    if (tg === 'B' || tg === 'STRONG') s.b = 1;
    if (tg === 'I' || tg === 'EM') s.i = 1;
    if (tg === 'A' && /^(https?:|mailto:)/i.test(n.getAttribute('href') || '')) s.href = n.getAttribute('href');
    if (tg === 'U') s.u = 1;
    if (tg === 'SUP') s.up = 30000; if (tg === 'SUB') s.up = -25000;
    if (tg === 'S' || tg === 'STRIKE' || tg === 'DEL') s.s = 1;
    if (n.style) {
     if (n.style.fontSize) { const pt = X().toPt(n.style.fontSize); if (pt) s.size = pt; }
     if (n.style.color) { const c = X().toHex(n.style.color); if (c) s.color = c; }
     if (n.style.backgroundColor && n !== node) { const c = X().toHex(n.style.backgroundColor); if (c) s.bg = c; }
     if (n.style.fontWeight && (n.style.fontWeight === 'bold' || +n.style.fontWeight >= 600)) s.b = 1;
     if (n.style.fontStyle === 'italic') s.i = 1;
     if (n.style.fontFamily) s.font = n.style.fontFamily.split(',')[0].replace(/["']/g, '').trim();
     if (n.style.letterSpacing) { const ls = X().toPt(n.style.letterSpacing); if (ls && Math.abs(ls) >= 0.15) s.ls = Math.round(ls * 10) / 10; }
     if (/underline/.test(n.style.textDecoration || '')) s.u = 1;
    }
    if (tg === 'FONT' && n.getAttribute('color')) s.color = X().toHex(n.getAttribute('color'));
    for (let c = n.firstChild; c; c = c.nextSibling) visit(c, s);
   };
   const startStyle = alpha < 1 ? { alpha } : {};
   if (p.inlineGroup) p.nodes.forEach(n => visit(n, startStyle)); else { if (/^H[1-6]$/.test(node.tagName)) startStyle.b = 1; for (let c = node.firstChild; c; c = c.nextSibling) visit(c, startStyle); }
   return `<a:p>${ppr}${runs.join('')}<a:endParaRPr lang="ko-KR" sz="${Math.round(defaultSize * 100)}"/></a:p>`;
  }).join('');
 }
 function runXml(t, s, def) {
  const a = [`lang="ko-KR"`, `sz="${Math.round((s.size || def) * 100)}"`];
  if (s.b) a.push('b="1"'); if (s.i) a.push('i="1"'); if (s.u) a.push('u="sng"'); if (s.s) a.push('strike="sngStrike"'); if (s.up) a.push(`baseline="${s.up}"`); if (s.ls && Math.abs(s.ls) >= 0.15) a.push(`spc="${Math.round(s.ls * 100)}"`);
  const see = s.alpha ? `<a:alpha val="${Math.round(s.alpha * 100000)}"/>` : '', fill = (s.color ? `<a:solidFill><a:srgbClr val="${s.color}">${see}</a:srgbClr></a:solidFill>` : s.href ? '' : `<a:solidFill><a:srgbClr val="${root.WPaper.INK.text.slice(1)}">${see}</a:srgbClr></a:solidFill>`) /* said aloud: LibreOffice turns unsaid colours white on dark shapes */ + (s.bg ? `<a:highlight><a:srgbClr val="${s.bg}"/></a:highlight>` : '');
  const font = s.font ? `<a:latin typeface="${e(s.font)}"/><a:ea typeface="${e(s.font)}"/>` : '';
  return `<a:r><a:rPr ${a.join(' ')} dirty="0">${fill}${font}${s.href && outRels ? `<a:hlinkClick r:id="${relFor(s.href)}"/>` : ''}</a:rPr><a:t>${e(t)}</a:t></a:r>`;
 }
 function tableXml(it, nid) {
  const rows = it.rows || [[{ html: '<p><br></p>' }]];
  const nCols = Math.max(1, ...rows.map(r => r.length));
  const rowH = Math.max(24, Math.round(it.h / Math.max(1, rows.length)));
  const colWs = (it.colW && it.colW.length === nCols) ? it.colW : Array(nCols).fill(Math.round(it.w / nCols));
  const grid = colWs.map(w => `<a:gridCol w="${emu(w)}"/>`).join('');
  const occ = rows.map(() => Array(nCols).fill(null));
  rows.forEach((r, ri) => {
   for (let c = 0; c < nCols; c++) {
    const cell = r[c];
    if (!cell || cell.skip) continue;
    const cs = cell.colspan || 1, rs = cell.rowspan || 1;
    for (let dr = 0; dr < rs; dr++) for (let dc = 0; dc < cs; dc++) {
     if (!dr && !dc) continue;
     if (occ[ri + dr]) {
      const prev = occ[ri + dr][c + dc] || { h: false, v: false };
      occ[ri + dr][c + dc] = { h: prev.h || dc > 0, v: prev.v || dr > 0 };
     }
    }
   }
  });
  const trs = rows.map((r, ri) => {
   const tcs = [];
   for (let c = 0; c < nCols; c++) {
    const cell = r[c];
    if (!cell || cell.skip) {
     const m = occ[ri][c] || { h: true, v: false };
     tcs.push(`<a:tc${m.h ? ' hMerge="1"' : ''}${m.v ? ' vMerge="1"' : ''}><a:txBody><a:bodyPr/><a:lstStyle/><a:p/></a:txBody><a:tcPr/></a:tc>`);
     continue;
    }
    const cs = cell.colspan > 1 ? ` gridSpan="${cell.colspan}"` : '';
    const rs = cell.rowspan > 1 ? ` rowSpan="${cell.rowspan}"` : '';
    const fill = cell.bg ? `<a:solidFill><a:srgbClr val="${cell.bg}"/></a:solidFill>` : '';
    const bd = '<a:lnL w="12700"><a:solidFill><a:srgbClr val="C4C7C5"/></a:solidFill></a:lnL><a:lnR w="12700"><a:solidFill><a:srgbClr val="C4C7C5"/></a:solidFill></a:lnR><a:lnT w="12700"><a:solidFill><a:srgbClr val="C4C7C5"/></a:solidFill></a:lnT><a:lnB w="12700"><a:solidFill><a:srgbClr val="C4C7C5"/></a:solidFill></a:lnB>';
    tcs.push(`<a:tc${cs}${rs}><a:txBody><a:bodyPr wrap="square" lIns="76200" rIns="76200" tIns="38100" bIns="38100"/><a:lstStyle/>${paragraphsXml(cell.html || '', root.WPaper.SLIDE.table)}</a:txBody><a:tcPr>${bd}${fill}</a:tcPr></a:tc>`);
   }
   return `<a:tr h="${emu(rowH)}">${tcs.join('')}</a:tr>`;
  }).join('');
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${nid}" name="Table ${nid}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${emu(it.x)}" y="${emu(it.y)}"/><a:ext cx="${emu(Math.max(1, it.w))}" cy="${emu(Math.max(1, it.h))}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${grid}</a:tblGrid>${trs}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
 }

 // the relationships of the slide being written; one per address
 let outRels = null;
 const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
 function relFor(href, slide) {
  const have = outRels.find(r => slide ? r.includes('Target="' + href + '"') : r.includes('Target="' + e(href) + '" TargetMode')); if (have) return /Id="(\w+)"/.exec(have)[1];
  const id = 'rId' + (outRels.length + 2); outRels.push(`<Relationship Id="${id}" Type="${REL}${slide ? 'slide' : 'hyperlink'}" Target="${e(href)}"${slide ? '' : ' TargetMode="External"'}/>`); return id;
 }
 const JUMP = { '#next': 'nextslide', '#prev': 'previousslide', '#first': 'firstslide', '#last': 'lastslide', '#back': 'lastslideviewed', '#end': 'endshow' };
 function linkXml(link, st) {
  const id = (/^#slide:(.+)$/.exec(link) || [])[1], n = id ? st.ids.indexOf(id) : -1;
  if (id) return n < 0 ? '' : `<a:hlinkClick r:id="${relFor('slide' + (n + 1) + '.xml', true)}" action="ppaction://hlinksldjump"/>`;
  return JUMP[link] ? `<a:hlinkClick r:id="" action="ppaction://hlinkshowjump?jump=${JUMP[link]}"/>` : /^(https?:|mailto:)/i.test(link) ? `<a:hlinkClick r:id="${relFor(link)}"/>` : '';
 }
 // read: an address, or '#slide:' with the part name until every slide has its id
 function linkOf(el, ctx) {
  if (!el) return ''; const act = X().attr(el, 'action') || '', jump = (/jump=(\w+)/.exec(act) || [])[1], rel = ctx.part && ctx.part.rels[X().rid(el)];
  if (jump) return (Object.entries(JUMP).find(j => j[1] === jump) || [''])[0];
  if (!rel) return ''; if (rel.external) return /^(https?:|mailto:)/i.test(rel.target) ? rel.target : ''; return rel.type === 'slide' ? '#slide:' + rel.target : '';
 }
 function slideXml(s, st, si, size) {
  outRels = st.slideRels[si]; const links = {};
  let id = 2;
  // the first shape of a diagram carries the text it was made from
  const dias = new Set(), diaXml = it => { if (!it.dia || !it.groupId || dias.has(it.groupId)) return ''; dias.add(it.groupId); return ` descr="${e('ws-dia:' + JSON.stringify(it.dia))}"`; };
  const parts = [];
  const animItems = [];
  for (const it of s.items || []) {
   const nid = id++;
   if (it.anim) animItems.push({ nid, anim: it.anim });
   if (it.link) links[nid] = linkXml(it.link, st);
   const rot = it.rot ? ` rot="${Math.round(it.rot * 60000)}"` : '';
   const xfrm = `<a:xfrm${rot}><a:off x="${emu(it.x)}" y="${emu(it.y)}"/><a:ext cx="${emu(Math.max(1, it.w))}" cy="${emu(Math.max(1, it.h))}"/></a:xfrm>`;
   const nmPrefix = (it.groupId ? `grp:${it.groupId}|` : '') + (/^(slideNumber|stamp|masterFooter)$/.test(it.role || '') ? `role:${it.role}|` : ''), hid = it.hidden ? ' hidden="1"' : '';
   if (it.type === 'table') {
    parts.push(tableXml(it, nid));
    continue;
   }
   if (it.type === 'chart') {
    const descr = 'ws-chart:' + JSON.stringify(it.chart || {});
    const parsed = it.src ? X().parseDataUrl(it.src) : null;
    if (parsed && parsed.ext !== 'svg') {
     const name = `image${st.media.length + 1}.${parsed.ext}`;
     st.media.push({ name, bytes: parsed.bytes, ext: parsed.ext });
     const rid = 'rId' + (st.slideRels[si].length + 2);
     st.slideRels[si].push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${name}"/>`);
     parts.push(`<p:pic><p:nvPicPr><p:cNvPr id="${nid}" name="${nmPrefix}차트 ${nid}" descr="${e(descr)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
    } else {
     parts.push(`<p:sp><p:nvSpPr><p:cNvPr id="${nid}" name="${nmPrefix}차트 ${nid}" descr="${e(descr)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="F8F9FA"/></a:solidFill><a:ln w="12700"><a:solidFill><a:srgbClr val="C4C7C5"/></a:solidFill></a:ln></p:spPr><p:txBody><a:bodyPr anchor="ctr"/><a:lstStyle/><a:p><a:r><a:rPr lang="ko-KR" sz="1400"/><a:t>${e((it.chart && it.chart.title) || WT('차트'))}</a:t></a:r></a:p></p:txBody></p:sp>`);
    }
    continue;
   }
   if (it.type === 'image') {
    const parsed = X().parseDataUrl(it.src);
    if (!parsed || parsed.ext === 'svg') continue;
    const name = `image${st.media.length + 1}.${parsed.ext}`;
    st.media.push({ name, bytes: parsed.bytes, ext: parsed.ext });
    const rid = 'rId' + (st.slideRels[si].length + 2);
    st.slideRels[si].push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${name}"/>`);
    const adjVal = it.radius > 0 ? Math.min(50000, Math.round((it.radius / Math.max(1, Math.min(it.w, it.h))) * 100000)) : 0;
    const geom = it.radius > 0 ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${adjVal}"/></a:avLst></a:prstGeom>` : '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
    const picLn = it.stroke ? `<a:ln w="${Math.round((it.strokeW || root.WPaper.SLIDE.line) * 12700)}"><a:solidFill><a:srgbClr val="${it.stroke}"/></a:solidFill>${it.strokeDash && it.strokeDash !== 'solid' ? `<a:prstDash val="${it.strokeDash}"/>` : ''}</a:ln>` : '';
    parts.push(`<p:pic><p:nvPicPr><p:cNvPr id="${nid}" name="${nmPrefix}그림 ${nid}"${hid}/><p:cNvPicPr><a:picLocks noChangeAspect="1"${it.locked ? ' noMove="1" noResize="1"' : ''}/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}">${it.opacity != null && it.opacity < 1 ? `<a:alphaModFix amt="${Math.round(it.opacity * 100000)}"/>` : ''}</a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm}${geom}${picLn}${SHADOW(it)}</p:spPr></p:pic>`);
    continue;
   }
   const shape = it.type === 'shape' ? (PRST[it.shape] || 'rect') : 'rect';
   const alphaXml = it.opacity != null && it.opacity < 1 ? `<a:alpha val="${Math.round(Math.max(0, Math.min(1, it.opacity)) * 100000)}"/>` : '';
   const fill = it.type === 'shape' && it.fill ? `<a:solidFill><a:srgbClr val="${it.fill}">${alphaXml}</a:srgbClr></a:solidFill>` : (it.type === 'text' && it.fill ? `<a:solidFill><a:srgbClr val="${it.fill}">${alphaXml}</a:srgbClr></a:solidFill>` : '<a:noFill/>');
   const lw = (it.strokeW || root.WPaper.SLIDE.line) * 12700;
   const dashXml = it.strokeDash && it.strokeDash !== 'solid' ? `<a:prstDash val="${it.strokeDash}"/>` : '';
   const ln = it.stroke ? `<a:ln w="${Math.round(lw)}"><a:solidFill><a:srgbClr val="${it.stroke}"/></a:solidFill>${dashXml}</a:ln>` : (it.type === 'shape' && (shape === 'line' || shape === 'bentConnector3') ? `<a:ln w="${Math.round(lw)}"><a:solidFill><a:srgbClr val="000000"/></a:solidFill>${dashXml}</a:ln>` : '<a:ln><a:noFill/></a:ln>');
   const eff = SHADOW(it);
   const anchor = it.valign === 'middle' ? 'ctr' : it.valign === 'bottom' ? 'b' : it.valign === 'top' ? 't' : (it.type === 'shape' ? 'ctr' : 't');
   const body = `<p:txBody><a:bodyPr wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0" anchor="${anchor}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paragraphsXml(it.html || '', it.fontSize || 18, it.type === 'text' && !it.fill && it.opacity != null ? it.opacity : 1, it.type === 'shape' ? 'ctr' : '')}</p:txBody>`;
   const isText = it.type !== 'shape';
   parts.push(`<p:sp><p:nvSpPr><p:cNvPr id="${nid}" name="${nmPrefix}${isText ? 'TextBox' : 'Shape'} ${nid}"${diaXml(it) || (isText && it.placeholder ? ` descr="${e('ws-ph:' + JSON.stringify([it.placeholder, String(it.html || '').replace(/<[^>]+>|&nbsp;/g, '').trim() ? '' : it.html || '']))}"` : '')}${hid}/><p:cNvSpPr${isText ? ' txBox="1"' : ''}>${it.locked ? '<a:spLocks noMove="1" noResize="1"/>' : ''}</p:cNvSpPr><p:nvPr/></p:nvSpPr><p:spPr>${xfrm}<a:prstGeom prst="${shape}">${it.type === 'shape' ? adjust(it) : '<a:avLst/>'}</a:prstGeom>${fill}${ln}${eff}</p:spPr>${body}</p:sp>`);
  }
  for (let i = 0; i < parts.length; i++) parts[i] = parts[i].replace(/<p:cNvPr id="(\d+)"((?:[^">]|"[^"]*")*?)\/>/, (m, id, rest) => links[id] ? `<p:cNvPr id="${id}"${rest}>${links[id]}</p:cNvPr>` : m);
  let bg = '';
  if (s.bgImage) {
   const parsedBg = X().parseDataUrl(s.bgImage);
   if (parsedBg && parsedBg.ext !== 'svg') {
    const bname = `image${st.media.length + 1}.${parsedBg.ext}`;
    st.media.push({ name: bname, bytes: parsedBg.bytes, ext: parsedBg.ext });
    const brid = 'rId' + (st.slideRels[si].length + 2);
    st.slideRels[si].push(`<Relationship Id="${brid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${bname}"/>`);
    bg = `<p:bg><p:bgPr><a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${brid}"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg>`;
   }
  }
  if (!bg && s.bg && s.bg !== 'FFFFFF') bg = `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${s.bg}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>`;
  let trans = s.transition === 'fade' ? '<p:transition spd="med"><p:fade/></p:transition>' : s.transition === 'slide' ? '<p:transition spd="med"><p:push dir="l"/></p:transition>' : s.transition === 'zoom' ? '<p:transition spd="med"><p:zoom/></p:transition>' : s.transition === 'morph' ? '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159"><p:transition spd="med"><p159:morph option="byObject"/></p:transition></mc:Choice><mc:Fallback><p:transition spd="med"><p:fade/></p:transition></mc:Fallback></mc:AlternateContent>' : '';
  if (s.advance) trans = trans ? trans.replace(/<p:transition /g, '<p:transition advTm="' + s.advance * 1000 + '" ') : '<p:transition advTm="' + s.advance * 1000 + '"/>';
  let timing = '';
  if (animItems.length) {
   let tid = 3;
   const pars = animItems.map(ai => {
    const eff = ai.anim === 'slideUp' ? 'wipe(down)' : ai.anim === 'slideLeft' ? 'wipe(left)' : ai.anim === 'zoom' ? 'barn(inVertical)' : 'fade';
    const p1 = tid++, p2 = tid++, p3 = tid++, s1 = tid++, a1 = tid++;
    return `<p:par><p:cTn id="${p1}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${p2}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${p3}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" nodeType="clickEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:set><p:cBhvr><p:cTn id="${s1}" dur="1" fill="hold"/><p:tgtEl><p:spTgt spid="${ai.nid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set><p:animEffect transition="in" filter="${eff}"><p:cBhvr><p:cTn id="${a1}" dur="500"/><p:tgtEl><p:spTgt spid="${ai.nid}"/></p:tgtEl></p:cBhvr></p:animEffect></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
   }).join('');
   timing = `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${pars}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"${s.skip ? ' show="0"' : ''}><p:cSld>${bg}<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${parts.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${trans}${timing}</p:sld>`;
 }

 function buildThemeXml(theme) {
  const s = Object.assign({}, DEFAULT_SCHEME, theme && theme.scheme ? theme.scheme : {});
  if (theme && theme.bg) s.lt1 = theme.bg.replace('#', '').toUpperCase();
  if (theme && theme.fg) s.dk1 = theme.fg.replace('#', '').toUpperCase();
  if (theme && theme.accent) s.accent1 = theme.accent.replace('#', '').toUpperCase();
  const nm = e((theme && theme.name) || 'Workspace');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${nm}"><a:themeElements><a:clrScheme name="${nm}"><a:dk1><a:srgbClr val="${s.dk1}"/></a:dk1><a:lt1><a:srgbClr val="${s.lt1}"/></a:lt1><a:dk2><a:srgbClr val="${s.dk2}"/></a:dk2><a:lt2><a:srgbClr val="${s.lt2}"/></a:lt2><a:accent1><a:srgbClr val="${s.accent1}"/></a:accent1><a:accent2><a:srgbClr val="${s.accent2}"/></a:accent2><a:accent3><a:srgbClr val="${s.accent3}"/></a:accent3><a:accent4><a:srgbClr val="${s.accent4}"/></a:accent4><a:accent5><a:srgbClr val="${s.accent5}"/></a:accent5><a:accent6><a:srgbClr val="${s.accent6}"/></a:accent6><a:hlink><a:srgbClr val="${s.hlink}"/></a:hlink><a:folHlink><a:srgbClr val="${s.folHlink}"/></a:folHlink></a:clrScheme><a:fontScheme name="${nm}"><a:majorFont><a:latin typeface="${root.WPaper.BODY.font}"/><a:ea typeface="${root.WPaper.BODY.font}"/><a:cs typeface=""/><a:font script="Hang" typeface="${root.WPaper.BODY.font}"/></a:majorFont><a:minorFont><a:latin typeface="${root.WPaper.BODY.font}"/><a:ea typeface="${root.WPaper.BODY.font}"/><a:cs typeface=""/><a:font script="Hang" typeface="${root.WPaper.BODY.font}"/></a:minorFont></a:fontScheme><a:fmtScheme name="${nm}"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
 }

 const THEME_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Workspace"><a:themeElements><a:clrScheme name="Workspace"><a:dk1><a:srgbClr val="1F1F1F"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="041E49"/></a:dk2><a:lt2><a:srgbClr val="F0F4F9"/></a:lt2><a:accent1><a:srgbClr val="0B57D0"/></a:accent1><a:accent2><a:srgbClr val="EA4335"/></a:accent2><a:accent3><a:srgbClr val="FBBC04"/></a:accent3><a:accent4><a:srgbClr val="34A853"/></a:accent4><a:accent5><a:srgbClr val="9334E6"/></a:accent5><a:accent6><a:srgbClr val="00897B"/></a:accent6><a:hlink><a:srgbClr val="0B57D0"/></a:hlink><a:folHlink><a:srgbClr val="681DA8"/></a:folHlink></a:clrScheme><a:fontScheme name="Workspace"><a:majorFont><a:latin typeface="${root.WPaper.BODY.font}"/><a:ea typeface="${root.WPaper.BODY.font}"/><a:cs typeface=""/><a:font script="Hang" typeface="${root.WPaper.BODY.font}"/></a:majorFont><a:minorFont><a:latin typeface="${root.WPaper.BODY.font}"/><a:ea typeface="${root.WPaper.BODY.font}"/><a:cs typeface=""/><a:font script="Hang" typeface="${root.WPaper.BODY.font}"/></a:minorFont></a:fontScheme><a:fmtScheme name="Workspace"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
 const NSP = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
 const EMPTY_TREE = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>';
 const CLRMAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';

 async function write(model) {
  const size = model.size || root.WPaper.DECK;
  const slides = model.slides && model.slides.length ? model.slides : [{ items: [] }];
  const st = { media: [], slideRels: slides.map(() => []), ids: slides.map(s => s.id) };
  const files = [];
  slides.forEach((s, i) => {
   files.push({ name: `ppt/slides/slide${i + 1}.xml`, data: slideXml(s, st, i, size) });
  });
  slides.forEach((s, i) => {
   const notesRel = s.notes ? `<Relationship Id="rId${st.slideRels[i].length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${i + 1}.xml"/>` : '';
   files.push({ name: `ppt/slides/_rels/slide${i + 1}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>${st.slideRels[i].join('')}${notesRel}</Relationships>` });
   if (s.notes) {
    files.push({ name: `ppt/notesSlides/notesSlide${i + 1}.xml`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:notes ${NSP}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${String(s.notes).split('\n').map(l => `<a:p><a:r><a:rPr lang="ko-KR"/><a:t>${e(l)}</a:t></a:r></a:p>`).join('')}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>` });
    files.push({ name: `ppt/notesSlides/_rels/notesSlide${i + 1}.xml.rels`, data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${i + 1}.xml"/></Relationships>` });
   }
  });
  const hasNotes = slides.some(s => s.notes);
  const n = slides.length;
  const presRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>${slides.map((s, i) => `<Relationship Id="rId${i + 10}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join('')}<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>${hasNotes ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>' : ''}<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/><Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/></Relationships>`;
  const pres = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation ${NSP} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${hasNotes ? '<p:notesMasterIdLst><p:notesMasterId r:id="rId3"/></p:notesMasterIdLst>' : ''}<p:sldIdLst>${slides.map((s, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${emu(size.w)}" cy="${emu(size.h)}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle><a:lvl1pPr><a:defRPr sz="1800"><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/></a:defRPr></a:lvl1pPr></p:defaultTextStyle>${sectionXml(slides)}</p:presentation>`;
  const master = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldMaster ${NSP}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>${EMPTY_TREE}</p:cSld>${CLRMAP}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="4000"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2400"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/></a:defRPr></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/></a:defRPr></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;
  const layout = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sldLayout ${NSP} type="blank" preserve="1"><p:cSld name="Blank">${EMPTY_TREE}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  const notesMaster = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:notesMaster ${NSP}><p:cSld>${EMPTY_TREE}</p:cSld>${CLRMAP}</p:notesMaster>`;
  const exts = new Set(st.media.map(m => m.ext));
  const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${Array.from(exts).map(x => `<Default Extension="${x}" ContentType="${X().mimeOf('a.' + x)}"/>`).join('')}<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${hasNotes ? '<Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>' : ''}${slides.map((s, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>${s.notes ? `<Override PartName="/ppt/notesSlides/notesSlide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>` : ''}`).join('')}<Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/><Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/><Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  files.unshift(
   { name: '[Content_Types].xml', data: ct },
   { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>' },
   { name: 'ppt/presentation.xml', data: pres },
   { name: 'ppt/_rels/presentation.xml.rels', data: presRels },
   { name: 'ppt/slideMasters/slideMaster1.xml', data: master },
   { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>' },
   { name: 'ppt/slideLayouts/slideLayout1.xml', data: layout },
   { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>' },
   { name: 'ppt/theme/theme1.xml', data: buildThemeXml(model.theme) },
   { name: 'ppt/presProps.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentationPr ${NSP}/>` },
   { name: 'ppt/viewProps.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:viewPr ${NSP}><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>` },
   { name: 'ppt/tableStyles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>' },
   { name: 'docProps/core.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>` },
   { name: 'docProps/app.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Workspace</Application><Slides>${n}</Slides></Properties>` }
  );
  if (hasNotes) {
   files.push({ name: 'ppt/notesMasters/notesMaster1.xml', data: notesMaster });
   files.push({ name: 'ppt/notesMasters/_rels/notesMaster1.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme2.xml"/></Relationships>' });
   files.push({ name: 'ppt/theme/theme2.xml', data: THEME_XML });
  }
  for (const m of st.media) files.push({ name: 'ppt/media/' + m.name, data: m.bytes, store: true });
  return root.WZip.writeZip(files);
 }

 root.WPptx = { read, write, paragraphsXml };
})(typeof window !== 'undefined' ? window : globalThis);
