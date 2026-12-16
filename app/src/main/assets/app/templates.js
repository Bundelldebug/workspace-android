// Starting points for new files. Each returns a fresh editor model.
(function (root) {
 'use strict';
 const today = () => { const d = new Date(); return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.'; };
 const uid = () => Math.random().toString(36).slice(2, 10);
 const A4 = { w: 595.3, h: 841.9, margin: { t: 72, r: 72, b: 72, l: 72 } }; // points
 const doc = (html, page) => ({ kind: 'docs', html, page: Object.assign({}, A4, page || {}) });
 const cells = rows => { const c = {}; rows.forEach((r, ri) => r.forEach((v, ci) => { if (v == null || v === '') return; const a = root.WFormula.colName(ci) + (ri + 1); c[a] = typeof v === 'object' ? v : { v }; })); return c; };
 const B = (v, extra) => ({ v, s: Object.assign({ b: 1 }, extra || {}) });

 const T = [
  { id: 'blank-doc', kind: 'docs', name: '빈 문서', blank: true, make: () => doc('<p><br></p>') },
  { id: 'blank-sheet', kind: 'sheets', name: '빈 스프레드시트', blank: true, make: () => ({ kind: 'sheets', active: 0, sheets: [{ name: '시트1', cells: {}, cols: {}, rows: {}, merges: [] }] }) },
  { id: 'blank-slides', kind: 'slides', name: '빈 프레젠테이션', blank: true, make: () => ({ kind: 'slides', size: { w: 960, h: 540 }, slides: [{ id: uid(), bg: 'FFFFFF', notes: '', items: [
   { id: uid(), type: 'text', x: 80, y: 170, w: 800, h: 120, html: '<p style="text-align:center"><span style="font-size:40pt">제목을 입력하세요</span></p>', placeholder: 'title' },
   { id: uid(), type: 'text', x: 80, y: 300, w: 800, h: 60, html: '<p style="text-align:center"><span style="font-size:20pt;color:#5F6368">부제목</span></p>', placeholder: 'subtitle' }] }] }) },
  { id: 'meeting', kind: 'docs', name: '회의록', make: () => doc(
   '<h1>회의록</h1>' +
   '<table><tbody><tr><td style="background-color:#F1F3F4;width:120px"><b>일시</b></td><td>' + today() + ' 오후 2:00</td></tr>' +
   '<tr><td style="background-color:#F1F3F4"><b>장소</b></td><td>회의실</td></tr>' +
   '<tr><td style="background-color:#F1F3F4"><b>참석자</b></td><td>이름, 이름, 이름</td></tr></tbody></table>' +
   '<h2>안건</h2><ol><li>지난 회의 결정 사항 확인</li><li>진행 상황 공유</li><li>다음 일정</li></ol>' +
   '<h2>논의 내용</h2><p>안건별로 나온 의견을 적습니다.</p>' +
   '<h2>결정 사항</h2><ul><li></li></ul>' +
   '<h2>할 일</h2><ul class="checklist"><li data-checked="false">담당자 · 할 일 · 기한</li></ul>') },
  { id: 'report', kind: 'docs', name: '보고서', make: () => doc(
   '<p style="text-align:center"><span style="font-size:26pt"><b>보고서 제목</b></span></p>' +
   '<p style="text-align:center"><span style="color:#5F6368">작성자 · ' + today() + '</span></p><p><br></p>' +
   '<h1>1. 개요</h1><p>보고서를 쓰게 된 배경과 목적을 적습니다.</p>' +
   '<h1>2. 현황</h1><p>현재 상황을 사실 위주로 정리합니다.</p>' +
   '<table><tbody><tr><td style="background-color:#E8F0FE"><b>항목</b></td><td style="background-color:#E8F0FE"><b>지난 분기</b></td><td style="background-color:#E8F0FE"><b>이번 분기</b></td></tr><tr><td>항목 1</td><td>0</td><td>0</td></tr><tr><td>항목 2</td><td>0</td><td>0</td></tr></tbody></table>' +
   '<h1>3. 결론</h1><p>결론과 다음 단계를 적습니다.</p>') },
  { id: 'resume', kind: 'docs', name: '이력서', make: () => doc(
   '<p><span style="font-size:28pt"><b>홍길동</b></span></p>' +
   '<p><span style="color:#5F6368">010-0000-0000 · name@example.com · 서울</span></p><hr>' +
   '<h2>경력</h2><p><b>회사 이름</b> · 직무<br><span style="color:#5F6368">2023. 3. – 현재</span></p><ul><li>맡은 일과 성과</li></ul>' +
   '<h2>학력</h2><p><b>학교 이름</b> · 전공<br><span style="color:#5F6368">2018. 3. – 2022. 2.</span></p>' +
   '<h2>자격·기술</h2><ul><li></li></ul>') },
  { id: 'letter', kind: 'docs', name: '편지', make: () => doc(
   '<p>' + today() + '</p><p><br></p><p>받는 분께</p><p><br></p>' +
   '<p>안녕하세요. 여기에 내용을 적습니다.</p><p><br></p><p>감사합니다.</p><p><br></p><p>보내는 사람 드림</p>') },
  { id: 'budget', kind: 'sheets', name: '월별 예산', make: () => {
   const rows = [
    [B('월별 예산', { size: 16 })],
    [],
    [B('구분', { bg: 'E8F0FE' }), B('항목', { bg: 'E8F0FE' }), B('예산', { bg: 'E8F0FE', align: 'right' }), B('실제', { bg: 'E8F0FE', align: 'right' }), B('차이', { bg: 'E8F0FE', align: 'right' })],
    ['수입', '급여', { v: 3000000, s: { fmt: '#,##0' } }, { v: 3000000, s: { fmt: '#,##0' } }, { v: '=D4-C4', s: { fmt: '#,##0' } }],
    ['지출', '주거비', { v: 700000, s: { fmt: '#,##0' } }, { v: 700000, s: { fmt: '#,##0' } }, { v: '=C5-D5', s: { fmt: '#,##0' } }],
    ['지출', '식비', { v: 500000, s: { fmt: '#,##0' } }, { v: 0, s: { fmt: '#,##0' } }, { v: '=C6-D6', s: { fmt: '#,##0' } }],
    ['지출', '교통비', { v: 100000, s: { fmt: '#,##0' } }, { v: 0, s: { fmt: '#,##0' } }, { v: '=C7-D7', s: { fmt: '#,##0' } }],
    ['지출', '통신비', { v: 60000, s: { fmt: '#,##0' } }, { v: 0, s: { fmt: '#,##0' } }, { v: '=C8-D8', s: { fmt: '#,##0' } }],
    ['지출', '기타', { v: 200000, s: { fmt: '#,##0' } }, { v: 0, s: { fmt: '#,##0' } }, { v: '=C9-D9', s: { fmt: '#,##0' } }],
    [],
    [B('지출 합계'), '', { v: '=SUMIF(A4:A9,"지출",C4:C9)', s: { b: 1, fmt: '#,##0' } }, { v: '=SUMIF(A4:A9,"지출",D4:D9)', s: { b: 1, fmt: '#,##0' } }, { v: '=C11-D11', s: { b: 1, fmt: '#,##0' } }],
    [B('남는 돈'), '', { v: '=C4-C11', s: { b: 1, fmt: '#,##0' } }, { v: '=D4-D11', s: { b: 1, fmt: '#,##0' } }]
   ];
   return { kind: 'sheets', active: 0, sheets: [{ name: '예산', cells: cells(rows), cols: { A: 80, B: 140, C: 110, D: 110, E: 110 }, rows: {}, merges: [], freeze: { r: 3, c: 0 } }] };
  } },
  { id: 'todo', kind: 'sheets', name: '할 일 목록', make: () => {
   const rows = [[B('할 일', { size: 16 })], [], [B('완료', { bg: 'E6F4EA', align: 'center' }), B('할 일', { bg: 'E6F4EA' }), B('담당', { bg: 'E6F4EA' }), B('기한', { bg: 'E6F4EA' }), B('메모', { bg: 'E6F4EA' })],
    [{ v: false, s: { align: 'center' } }, '', '', '', ''], [{ v: false, s: { align: 'center' } }], [{ v: false, s: { align: 'center' } }], [], [B('완료한 일'), { v: '=COUNTIF(A4:A6,TRUE)&" / "&COUNTA(B4:B6)' }]];
   return { kind: 'sheets', active: 0, sheets: [{ name: '할 일', cells: cells(rows), cols: { A: 64, B: 260, C: 100, D: 100, E: 200 }, rows: {}, merges: [], freeze: { r: 3, c: 0 } }] };
  } },
  { id: 'schedule', kind: 'sheets', name: '주간 시간표', make: () => {
   const days = ['월', '화', '수', '목', '금'];
   const rows = [[B('주간 시간표', { size: 16 })], [], [B('시간', { bg: 'FEF7E0', align: 'center' })].concat(days.map(d => B(d, { bg: 'FEF7E0', align: 'center' })))];
   for (let hh = 9; hh <= 17; hh++) rows.push([{ v: hh + ':00', s: { align: 'center', color: '5F6368' } }]);
   return { kind: 'sheets', active: 0, sheets: [{ name: '시간표', cells: cells(rows), cols: { A: 70, B: 120, C: 120, D: 120, E: 120, F: 120 }, rows: {}, merges: [], freeze: { r: 3, c: 1 } }] };
  } },
  { id: 'deck', kind: 'slides', name: '기본 발표', make: () => {
   const title = (t, s) => ({ id: uid(), bg: '1A73E8', notes: '', items: [
    { id: uid(), type: 'text', x: 72, y: 190, w: 816, h: 110, html: '<p><span style="font-size:40pt;color:#FFFFFF"><b>' + t + '</b></span></p>' },
    { id: uid(), type: 'text', x: 72, y: 300, w: 816, h: 60, html: '<p><span style="font-size:18pt;color:#D2E3FC">' + s + '</span></p>' }] });
   const body = (t, lines) => ({ id: uid(), bg: 'FFFFFF', notes: '', items: [
    { id: uid(), type: 'shape', shape: 'rect', x: 0, y: 0, w: 960, h: 8, fill: '1A73E8', stroke: '' },
    { id: uid(), type: 'text', x: 64, y: 44, w: 832, h: 70, html: '<p><span style="font-size:28pt;color:#202124"><b>' + t + '</b></span></p>' },
    { id: uid(), type: 'text', x: 64, y: 130, w: 832, h: 360, html: '<ul>' + lines.map(l => '<li><span style="font-size:18pt">' + l + '</span></li>').join('') + '</ul>' }] });
   return { kind: 'slides', size: { w: 960, h: 540 }, slides: [title('발표 제목', '발표자 · ' + today()), body('목차', ['배경', '내용', '정리']), body('배경', ['첫 번째 내용', '두 번째 내용']), body('정리', ['핵심 내용을 한두 줄로 정리합니다.'])] };
  } }
 ];
 const byId = id => T.find(t => t.id === id);
 root.WTemplates = { list: T, byId, uid };
})(typeof window !== 'undefined' ? window : globalThis);
