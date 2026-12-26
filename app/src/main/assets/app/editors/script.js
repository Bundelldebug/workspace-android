// Speaker script: a document with each slide's picture, its words and the speaker notes, ready to read, edit or print.
(function (root) {
 'use strict';
 const { h, dialog, snackbar } = root.WUI, esc = s => root.WXml.escHtml(String(s)), plain = html => { const t = document.createElement('div'); t.innerHTML = String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|h\d)>/gi, '\n$&'); return t.textContent.split('\n').map(x => x.replace(/[\s\u200b]+/g, ' ').trim()).filter(Boolean); };
 const mins = n => { const s = Math.round(n / 300 * 60 / 10) * 10; return s < 60 ? Math.max(10, s) + '초' : Math.floor(s / 60) + '분' + (s % 60 ? ' ' + s % 60 + '초' : ''); }, size = s => String(s || '').replace(/\s/g, '').length;
 async function build(ed, o, tick) {
  const out = ['<h1>' + esc(o.name) + ' 대본</h1>'], all = ed.slides.reduce((n, s) => n + size(s.notes), 0), W = o.big ? 560 : 340, hh = Math.round(W * ed.size.h / ed.size.w); out.push('<p>슬라이드 ' + ed.slides.length + '장' + (all ? ', 노트를 읽으면 약 ' + mins(all) : '') + '</p>'); let part = '';
  for (let i = 0; i < ed.slides.length; i++) {
   const s = ed.slides[i], seen = s.items.filter(x => !x.hidden), t = seen.find(x => x.placeholder === 'title' && plain(x.html).length), name = t ? plain(t.html).join(' ') : ''; if (tick) tick(i + 1); if (o.page && i) out.push('<hr class="page-break">'); if (s.section && s.section !== part) { part = s.section; out.push('<h2>' + esc(part) + '</h2>'); }
   out.push('<h3>' + (i + 1) + '. ' + esc(name || '제목 없음') + '</h3>');
   if (o.pic) { const cv = await ed.slideCanvas(s, Math.min(2, W * 2 / ed.size.w)); out.push('<p><img src="' + cv.toDataURL('image/jpeg', .85) + '" width="' + W + '" height="' + hh + '" alt="슬라이드 ' + (i + 1) + (name ? ': ' + esc(name) : '') + '"></p>'); }
   if (o.words) { const l = seen.filter(x => x !== t).flatMap(x => x.type === 'table' ? (x.rows || []).map(r => r.filter(c => c && !c.skip).map(c => plain(c.html).join(' ')).join(' | ')) : plain(x.html)).filter(Boolean); if (l.length) out.push('<ul>' + l.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'); }
   const n = String(s.notes || '').split('\n').map(x => x.trim()).filter(Boolean); if (n.length) n.forEach(x => out.push('<p>' + esc(x) + '</p>')); else out.push('<p><br></p>');
  }
  return { kind: 'docs', html: out.join(''), page: { w: 595.3, h: 841.9, margin: { t: 56.7, r: 56.7, b: 56.7, l: 56.7 }, footer: '<p style="text-align:center">{page} / {pages}</p>' } };
 }
 async function open(ed) {
  ed.stopEdit(); const tick = (t, on) => { const i = h('input', { type: 'checkbox' }); i.checked = on; return { i, el: h('label', null, i, h('span', { text: t })) }; }, pic = tick('슬라이드 그림 넣기', true), big = tick('그림 크게', false), words = tick('슬라이드 속 글도 넣기', false), page = tick('슬라이드마다 새 쪽에서 시작', false), none = ed.slides.filter(s => !size(s.notes)).length; pic.i.addEventListener('change', () => { big.i.disabled = !pic.i.checked; });
  const ok = await dialog({ title: '대본 문서 만들기', body: h('div.stack', null, h('p.t-body-m', { text: '발표자 노트를 슬라이드 순서대로 모아 타이핑 문서로 만듭니다.' + (none ? ' 노트가 없는 슬라이드가 ' + none + '장 있습니다. 그 자리는 비워 둡니다.' : ''), style: { margin: 0 } }), h('div.sh-checks', { style: { display: 'grid', gap: '4px' } }, pic.el, big.el, words.el, page.el)), actions: [{ label: '취소', value: false }, { label: '만들기', value: true, default: true }] }); if (!ok) return;
  const name = ed.ctx.doc.name; if (ed.slides.length > 8 && pic.i.checked) snackbar('슬라이드 ' + ed.slides.length + '장을 옮기는 중입니다…'); let m; try { m = await build(ed, { name, pic: pic.i.checked, big: big.i.checked, words: words.i.checked, page: page.i.checked }); } catch (e) { ed.ctx.app.errorDialog('대본을 만들지 못했습니다', e); return; }
  ed.ctx.app.newDocument({ kind: 'docs', name: name + ' 대본', make: () => m }); return m;
 }
 root.WScriptDoc = { open, build };
})(window);
