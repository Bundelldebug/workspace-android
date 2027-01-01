// Reads the document aloud with a voice installed on this computer, marking the sentence being read.
(function (root) {
 'use strict';
 const { h, iconButton, snackbar } = root.WUI;
 const SKIP = 'pre, .ws-del, .ws-eq, sup.ws-fn, nav.ws-toc', synth = root.speechSynthesis;
 let now = null;
 const available = () => !!(synth && root.SpeechSynthesisUtterance);
 // only voices that work on the device itself: the text never leaves it
 const voices = () => synth.getVoices().filter(v => v.localService);
 const ready = () => new Promise(done => { if (voices().length) return done(true); const end = () => { synth.removeEventListener('voiceschanged', end); clearTimeout(t); done(voices().length > 0); }; const t = setTimeout(end, 1500); synth.addEventListener('voiceschanged', end); });

 function sentences(node, sel) {
  const out = [];
  for (const run of root.WSearch.runs(node)) {
   if (run.parts[0].node.parentElement.closest(SKIP)) continue;
   const re = /(?:[^.!?。…]|[.!?。…](?=[^\s"'”’)]))+[.!?。…]*["'”’)]*/g; // a point inside a number or name does not end a sentence
   let m;
   while ((m = re.exec(run.text))) {
    let a = m.index, text = m[0];
    // very long sentences stop some voices half way, so read them in pieces
    while (text.length) {
     let n = text.length; if (n > 180) { const cut = Math.max(text.lastIndexOf(',', 180), text.lastIndexOf(' ', 180)); n = cut > 40 ? cut + 1 : 180; }
     const part = text.slice(0, n);
     if (/[\p{L}\p{N}]/u.test(part)) { const range = root.WSearch.rangeOf(run, a, a + n); if (!sel || (range.compareBoundaryPoints(Range.END_TO_START, sel) < 0 && range.compareBoundaryPoints(Range.START_TO_END, sel) > 0)) out.push({ text: part.trim(), range }); }
     a += n; text = text.slice(n);
    }
   }
  }
  return out;
 }
 function stop() {
  if (!now) return;
  const s = now; now = null; synth.cancel(); s.bar.remove();
  if (root.CSS && CSS.highlights) CSS.highlights.delete('ws-read');
 }
 async function open(ed) {
  if (!available()) { snackbar(WT('이 기기에서는 소리 내어 읽기를 쓸 수 없습니다.')); return; }
  stop();
  const r = ed.range() || ed.savedRange, picked = r && !r.collapsed ? r.cloneRange() : null;
  if (!(await ready())) { snackbar(WT('설치된 음성이 없습니다. Windows 설정 → 시간 및 언어 → 음성에서 추가할 수 있습니다.')); return; }
  const list = sentences(ed.ed, picked);
  if (!list.length) { snackbar(WT('읽을 글이 없습니다.')); return; }
  let i = 0, turn = 0;
  if (!picked && r) { const k = list.findIndex(x => x.range.comparePoint(r.startContainer, r.startOffset) <= 0); if (k > 0) i = k; }
  const set = root.WStore.settings, vs = voices();
  const count = h('span.ra-no'), play = iconButton('pause', WT('일시정지'), () => (playing ? pause() : say()));
  const speed = h('select', { 'aria-label': WT('읽는 속도') }, [.7, .85, 1, 1.25, 1.5, 2].map(v => h('option', { value: v, text: WT('{0}배', v), selected: v === (set.readRate || 1) || null })));
  const voice = h('select', { 'aria-label': WT('목소리') }, h('option', { value: '', text: WT('자동') }), vs.map(v => h('option', { value: v.name, text: v.name.replace(/^Microsoft | - .*$| Desktop/g, ''), selected: v.name === set.readVoice || null })));
  const bar = h('div.dc-read', { role: 'toolbar', 'aria-label': WT('소리 내어 읽기') }, iconButton('back', WT('이전 문장'), () => go(-1)), play, iconButton('forward', WT('다음 문장'), () => go(1)), count, speed, vs.length > 1 ? voice : null, iconButton('close', WT('읽기 끝내기'), stop));
  let playing = false;
  const face = () => { play.innerHTML = root.WUI.icon(playing ? 'pause' : 'play'); const t = playing ? WT('일시정지') : WT('계속 읽기'); play.setAttribute('aria-label', t); if (play.title) play.title = t; count.textContent = i + 1 + ' / ' + list.length; };
  const mark = () => {
   const x = list[i].range;
   if (root.CSS && CSS.highlights) CSS.highlights.set('ws-read', new Highlight(x));
   const b = x.getBoundingClientRect(), c = ed.canvas.getBoundingClientRect();
   if (b.height && (b.top < c.top + 40 || b.bottom > c.bottom - 110)) ed.canvas.scrollBy({ top: b.top - c.top - c.height / 3, behavior: 'smooth' });
  };
  const pause = () => { turn++; playing = false; synth.cancel(); face(); };
  const say = () => {
   const my = ++turn; synth.cancel(); playing = true; mark(); face();
   const u = new SpeechSynthesisUtterance(list[i].text), lang = /[가-힣]/.test(u.text) ? 'ko' : /[ぁ-ヿ]/.test(u.text) ? 'ja' : 'en';
   const v = vs.find(x => x.name === voice.value) || vs.find(x => x.lang.toLowerCase().startsWith(lang)) || vs.find(x => x.lang.toLowerCase().startsWith('ko')) || vs[0];
   u.voice = v; u.lang = v.lang; u.rate = +speed.value;
   const next = () => { if (my !== turn || !now) return; if (i + 1 < list.length) { i++; say(); } else { playing = false; i = 0; if (CSS.highlights) CSS.highlights.delete('ws-read'); face(); snackbar(WT('끝까지 읽었습니다.')); } };
   u.onend = next;
   u.onerror = e => { if (my !== turn || /cancel|interrupt/.test(e.error)) return; pause(); snackbar(WT('이 목소리로 읽지 못했습니다. 다른 목소리를 골라 보세요.')); };
   now.said = u; synth.speak(u);
  };
  const go = d => { i = Math.max(0, Math.min(list.length - 1, i + d)); if (playing) say(); else { mark(); face(); } };
  speed.onchange = () => { root.WStore.setSetting('readRate', +speed.value); if (playing) say(); };
  voice.onchange = () => { root.WStore.setSetting('readVoice', voice.value); if (playing) say(); };
  bar.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); stop(); ed.focus(); } });
  now = { bar, ed, state: () => ({ i, n: list.length, playing, text: list[i].text }) };
  ed.canvas.parentElement.append(bar);
  root.WMotion.animate(bar, [{ opacity: 0, transform: 'translate(-50%, 32px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], 'default-spatial');
  say(); play.focus({ preventScroll: true });
 }
 root.WReadAloud = { open, stop, available, sentences, state: () => now && now.state() };
})(window);
