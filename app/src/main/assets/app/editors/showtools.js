// Things to use in front of people while presenting: a countdown and drawing lots.
(function (root) {
 'use strict';
 const { h, button, iconButton } = root.WUI, rnd = n => { const u = new Uint32Array(1), top = Math.floor(4294967296 / n) * n; do crypto.getRandomValues(u); while (u[0] >= top); return u[0] % n; };
 // "1~30", "3-8, 10", or names split by lines and commas
 const names = s => [...new Set(String(s).split(/[\n,]/).flatMap(x => { x = x.trim(); const m = /^(\d{1,4})\s*[~\-–]\s*(\d{1,4})\s*(번|조|호)?$/.exec(x); if (!m || +m[2] < +m[1]) return x ? [x] : []; return Array.from({ length: Math.min(2000, m[2] - m[1] + 1) }, (_, i) => +m[1] + i + (m[3] || '')); }))].slice(0, 2000);
 function draw(pool, n) { const l = pool.slice(), out = []; while (out.length < n && l.length) out.push(l.splice(rnd(l.length), 1)[0]); return out; }
 const clock = s => { s = Math.max(0, Math.ceil(s)); return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + String(Math.floor(s % 3600 / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
 function attach(veil) {
  let kind = '', left = 0, until = 0, run = 0, spin = 0, audio = null, rang = false; const gone = new Set(), box = h('div.sl-kit', { hidden: true }), S = () => root.WStore.settings;
  for (const e of ['click', 'touchstart', 'touchend', 'pointerdown']) box.addEventListener(e, x => x.stopPropagation());
  const beep = () => { try { audio = audio || new AudioContext(); [0, .35, .7].forEach(t => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.0001, audio.currentTime + t); g.gain.exponentialRampToValueAtTime(.25, audio.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + t + .28); o.connect(g).connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + .3); }); } catch (_) { /* no sound */ } };
  const time = h('div.kt-time', { role: 'timer' }), go = button(WT('시작'), { kind: 'filled', onclick: () => toggle() }), chip = h('button.sl-kitchip', { type: 'button', hidden: true, title: WT('타이머 열기 (T)'), onclick: e => { e.stopPropagation(); open('time'); } });
  const now = () => until ? (until - performance.now()) / 1000 : left;
  const tick = () => { const s = now(), over = s <= 0 && (until || rang); time.textContent = clock(s); chip.textContent = clock(s); [time, chip].forEach(x => { x.classList.toggle('over', !!over); x.classList.toggle('soon', !over && !!until && s <= 10); }); go.lastChild.textContent = until ? WT('멈춤') : left > 0 && left < set ? WT('계속') : WT('시작'); chip.hidden = kind === 'time' || !until && !(left > 0 && left < set) && !rang; if (until && s <= 0) { until = 0; left = 0; rang = true; clearInterval(run); run = 0; beep(); tick(); } };
  let set = Math.min(5999, Math.max(1, S().showTimer || 180)); left = set;
  const load = s => { set = Math.min(5999, Math.max(1, s)); left = set; until = 0; rang = false; clearInterval(run); run = 0; root.WStore.setSetting('showTimer', set); tick(); };
  const toggle = () => { if (until) { left = Math.max(0, now()); until = 0; clearInterval(run); run = 0; } else { if (left <= 0) left = set; rang = false; audio = audio || (root.AudioContext ? new AudioContext() : null); until = performance.now() + left * 1000; run = setInterval(tick, 200); } tick(); };
  const list = h('textarea', { rows: '6', 'aria-label': WT('뽑을 이름이나 번호'), placeholder: WT('한 줄에 한 명씩, 또는 1~30') }), howMany = h('input', { type: 'number', min: '1', max: '50', value: '1', 'aria-label': WT('뽑을 수') }), again = h('input', { type: 'checkbox' }), res = h('div.kt-names', { 'aria-live': 'polite' }), rest = h('span.kt-note'); list.value = S().showNames || '1~30';
  const pool = () => names(list.value).filter(x => again.checked || !gone.has(x)), note = () => { rest.textContent = WT('남은 이름 {0}개', pool().length); };
  list.addEventListener('input', () => { root.WStore.setSetting('showNames', list.value.slice(0, 20000)); note(); }); again.addEventListener('change', note);
  const put = (l, on) => { res.replaceChildren(...l.map(x => h('b', { text: x }))); res.classList.toggle('on', !!on); res.classList.toggle('many', l.length > 4); };
  const pick = () => { if (spin) return; const p = pool(), n = Math.min(50, Math.max(1, Math.round(+howMany.value) || 1)); if (!p.length) { put([WT('남은 이름이 없습니다')]); return; } const l = draw(p, n), calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let k = calm ? 14 : 0; const turn = () => { if (k++ < 14) { put(draw(p, l.length)); spin = setTimeout(turn, 40 + k * 9); } else { spin = 0; l.forEach(x => gone.add(x)); put(l, true); note(); } }; turn(); };
  const views = {
   time: () => [h('div.kt-head', null, h('b', { text: WT('타이머') }), iconButton('close', WT('닫기'), () => open(''), 'sm')), time, h('div.kt-row', null, [[60, WT('1분')], [180, WT('3분')], [300, WT('5분')], [600, WT('10분')]].map(([s, t]) => button(t, { kind: 'tonal xs', onclick: () => load(s) }))), h('div.kt-row', null, button(WT('−30초'), { kind: 'text xs', onclick: () => shift(-30) }), button(WT('+30초'), { kind: 'text xs', onclick: () => shift(30) }), button(WT('처음으로'), { kind: 'text xs', onclick: () => load(set) }), go)],
   lots: () => [h('div.kt-head', null, h('b', { text: WT('뽑기') }), iconButton('close', WT('닫기'), () => open(''), 'sm')), res, list, h('div.kt-row', null, h('label', null, howMany, h('span', { text: WT('명씩') })), h('label', null, again, h('span', { text: WT('뽑힌 이름도 다시') })), rest), h('div.kt-row', null, button(WT('처음부터'), { kind: 'text xs', onclick: () => { gone.clear(); put([]); note(); } }), button(WT('뽑기'), { kind: 'filled', onclick: pick }))] };
  // while it runs only the time that is left changes
  const shift = d => { if (until) { until = Math.max(performance.now() + 1000, until + d * 1000); tick(); } else if (left > 0 && left < set) { left = Math.max(1, left + d); tick(); } else load(set + d); };
  function open(k) { kind = kind === k ? '' : k; box.hidden = !kind; if (kind) { box.replaceChildren(...views[kind]()); box.className = 'sl-kit ' + kind; if (kind === 'lots') note(); } else veil.focus(); tick(); }
  veil.append(box, chip); tick();
  // true: the key belongs here and not to the slides
  const key = e => { if (e.key === 'Escape' && kind) { e.preventDefault(); open(''); return true; } if (box.contains(e.target)) { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return true; if (/^(Enter| )$/.test(e.key) && e.target.tagName === 'BUTTON') return true; } if (e.ctrlKey || e.altKey || e.metaKey) return false; const k = e.key.toLowerCase(); if (k === 't') { open('time'); return true; } if (k === 'r') { open('lots'); return true; } return false; };
  return { key, open, busy: () => !!kind, end: () => { clearInterval(run); clearTimeout(spin); if (audio) audio.close().catch(() => {}); } };
 }
 root.WShowTools = { attach, names, draw, clock };
})(window);
