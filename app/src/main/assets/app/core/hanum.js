// Amounts of money and other whole numbers written out in Korean.
(function (root) {
 'use strict';
 const BIG = ['', '만', '억', '조', '경'], HB = ['', '萬', '億', '兆', '京'], K = '영일이삼사오육칠팔구', H = '零壹貳參四五六七八九', KU = ['', '십', '백', '천'], HU = ['', '拾', '百', '千'];
 const digits = n => { const s = String(n).replace(/[,\s]/g, ''); return /^-?\d{1,20}$/.test(s) ? s.replace(/^(-?)0+(?=\d)/, '$1') : null; };
 const parts = s => { const out = []; for (let e = s.length, i = 0; e > 0; e -= 4, i++) out.unshift([s.slice(Math.max(0, e - 4), e), i]); return out.filter(([q]) => +q); };
 const spell = (q, D, U, one) => Array.from(q).map((c, i) => { const p = q.length - 1 - i; return +c ? (!one && c === '1' && p ? '' : D[+c]) + U[p] : ''; }).join('');
 // kind: 'full' 일백이십삼만, 'short' 백이십삼만, 'hanja' 壹百貳拾參萬, 'mix' 123만 4,567, 'each' 일이삼
 function write(n, kind, gap) {
  let s = digits(n); if (s == null) return null; const minus = s[0] === '-' ? '마이너스 ' : ''; s = s.replace('-', ''); if (kind === 'each') return minus + Array.from(s, c => K[+c]).join(''); if (!+s) return kind === 'mix' ? '0' : kind === 'hanja' ? '零' : '영';
  return minus + parts(s).map(([q, i]) => (kind === 'mix' ? (+q).toLocaleString('en-US') : kind === 'hanja' ? spell(q, H, HU, true) : kind === 'short' && i === 1 && +q === 1 && s.length === 5 ? '' : spell(q, K, KU, kind !== 'short')) + (kind === 'hanja' ? HB : BIG)[i]).join(kind === 'mix' || gap ? ' ' : '');
 }
 // the ways an amount is written in papers
 const FORMS = [['doc', WT('공문서'), n => '금' + (+digits(n) ? BigInt(digits(n)).toLocaleString('en-US') : '0') + '원(금' + write(n, 'full') + '원)'], ['bill', WT('영수증 · 계약서'), n => '일금 ' + write(n, 'full') + '원정 (₩' + BigInt(digits(n)).toLocaleString('en-US') + ')'], ['full', WT('한글'), n => write(n, 'full', true) + ' 원'], ['short', WT('한글, 읽는 대로'), n => write(n, 'short', true) + ' 원'], ['mix', WT('숫자와 한글'), n => write(n, 'mix') + (/\d$/.test(write(n, 'mix')) ? '원' : ' 원')], ['hanja', WT('한자 갖은자'), n => '金 ' + write(n, 'hanja') + '원整']];
 async function open(ed) {
  const { h, dialog, snackbar } = root.WUI, r = ed.range(), got = r ? /-?\d[\d,]*/.exec(r.toString()) : null, inp = h('input', { inputmode: 'numeric', value: got ? got[0] : '', placeholder: WT('예: 1,250,000') }), list = h('div.hn-list', { role: 'radiogroup', 'aria-label': WT('쓰는 방법') }); let kind = root.WStore.settings.hanumKind || 'bill'; if (!FORMS.some(f => f[0] === kind)) kind = 'bill';
  const ready = () => { const d = digits(inp.value.replace(/[원₩]/g, '')); return d && d[0] !== '-' ? d : null; }, draw = () => { const n = ready(); list.replaceChildren(...FORMS.map(([k, l, f]) => h('button.hn-row' + (k === kind ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(k === kind), onclick: () => { kind = k; draw(); } }, h('small', { text: l }), h('span', { text: f(n || '1250000') })))); }; inp.addEventListener('input', draw); draw();
  const ok = await dialog({ title: WT('금액을 글자로 쓰기'), body: h('div.stack', null, h('div.field', null, h('label', { text: WT('금액 (원)') }), inp), list), onOpen: () => inp.focus(), actions: [{ label: WT('취소'), value: false }, { label: WT('넣기'), value: true, default: true }] }); if (!ok) return; const n = ready(); if (!n) { snackbar(WT('숫자로 된 금액을 적어 주세요.')); return; }
  root.WStore.setSetting('hanumKind', kind); const text = FORMS.find(f => f[0] === kind)[2](n); ed.snapshot(); ed.restoreRange(r); document.execCommand('insertText', false, text); ed.dirty(); ed.snapshot();
 }
 root.WHanum = { write, open, FORMS };
})(typeof window !== 'undefined' ? window : globalThis);
