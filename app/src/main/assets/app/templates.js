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
  } },
  // 8 Korean business templates (9.5 B1A7)
  { id: 'official', kind: 'docs', name: '공문서', make: () => doc(
   '<p style="text-align:center"><span style="font-size:20pt"><b>○○주식회사</b></span></p>' +
   '<p><br></p>' +
   '<table><tbody><tr><td style="width:100px;background-color:#F1F3F4"><b>수신</b></td><td>수신처 귀하</td><td style="width:100px;background-color:#F1F3F4"><b>문서번호</b></td><td>제2026-001호</td></tr>' +
   '<tr><td style="background-color:#F1F3F4"><b>발신</b></td><td>○○부서</td><td style="background-color:#F1F3F4"><b>시행일</b></td><td>' + today() + '</td></tr>' +
   '<tr><td style="background-color:#F1F3F4"><b>제목</b></td><td colspan="3"><b>공문 제목을 입력하세요</b></td></tr></tbody></table>' +
   '<p><br></p><p>1. 귀 사의 무궁한 발전을 기원합니다.</p>' +
   '<p>2. 아래와 같이 요청하오니 검토하여 주시기 바랍니다.</p>' +
   '<p style="text-align:center">- 아 래 -</p>' +
   '<ul><li>가. 주요 내용: </li><li>나. 회신 기한: </li></ul>' +
   '<p><br></p><p>붙임: 관련 자료 1부. 끝.</p>' +
   '<p><br></p><p style="text-align:center"><span style="font-size:16pt"><b>○○주식회사 대표이사</b></span></p>') },
  { id: 'proposal', kind: 'docs', name: '기안서·품의서', make: () => doc(
   '<h1>기안서 · 품의서</h1>' +
   '<table><tbody><tr><td style="background-color:#E8F0FE;width:110px"><b>기안자</b></td><td>이름</td><td style="background-color:#E8F0FE;width:110px"><b>결재선</b></td><td>팀장 / 부서장 / 대표</td></tr>' +
   '<tr><td style="background-color:#E8F0FE"><b>기안일</b></td><td>' + today() + '</td><td style="background-color:#E8F0FE"><b>소요 예산</b></td><td>₩0</td></tr>' +
   '<tr><td style="background-color:#E8F0FE"><b>제목</b></td><td colspan="3">품의 제목을 입력하세요</td></tr></tbody></table>' +
   '<h2>1. 추진 배경 및 목적</h2><p>사업 추진 사유를 간결히 작성합니다.</p>' +
   '<h2>2. 세부 내용</h2><table><tbody><tr><td style="background-color:#F1F3F4"><b>항목</b></td><td style="background-color:#F1F3F4"><b>규격</b></td><td style="background-color:#F1F3F4"><b>금액</b></td></tr><tr><td>항목 1</td><td>-</td><td>0</td></tr></tbody></table>' +
   '<h2>3. 기대 효과 및 일정</h2><ul><li>기대 효과: </li><li>시행 일정: </li></ul>') },
  { id: 'estimate', kind: 'sheets', name: '견적서', make: () => {
   const rows = [
    [B('견 적 서', { size: 18 })],
    ['작성일: ' + today(), '', '', '공급자: ○○주식회사'],
    [],
    [B('품목', { bg: 'E8F0FE' }), B('수량', { bg: 'E8F0FE', align: 'right' }), B('단가', { bg: 'E8F0FE', align: 'right' }), B('금액', { bg: 'E8F0FE', align: 'right' })],
    ['항목 A', 2, { v: 150000, s: { fmt: '"₩"#,##0' } }, { v: '=B5*C5', s: { fmt: '"₩"#,##0' } }],
    ['항목 B', 1, { v: 300000, s: { fmt: '"₩"#,##0' } }, { v: '=B6*C6', s: { fmt: '"₩"#,##0' } }],
    ['항목 C', 5, { v: 40000, s: { fmt: '"₩"#,##0' } }, { v: '=B7*C7', s: { fmt: '"₩"#,##0' } }],
    [],
    ['', '', B('공급가액', { bg: 'F1F3F4' }), { v: '=SUM(D5:D7)', s: { b: 1, bg: 'F1F3F4', fmt: '"₩"#,##0' } }],
    ['', '', B('부가세(10%)', { bg: 'F1F3F4' }), { v: '=D9*0.1', s: { bg: 'F1F3F4', fmt: '"₩"#,##0' } }],
    ['', '', B('합계 금액', { bg: 'D3E3FD' }), { v: '=D9+D10', s: { b: 1, bg: 'D3E3FD', fmt: '"₩"#,##0' } }]
   ];
   return { kind: 'sheets', active: 0, sheets: [{ name: '견적서', cells: cells(rows), cols: { A: 200, B: 80, C: 130, D: 140 }, rows: { 1: 32 }, merges: [] }] };
  } },
  { id: 'statement', kind: 'sheets', name: '거래명세서', make: () => {
   const rows = [
    [B('거 래 명 세 서', { size: 18 })],
    ['거래일: ' + today(), '', '', '', '수신: ○○귀하'],
    [],
    [B('월/일', { bg: 'E6F4EA' }), B('품목명', { bg: 'E6F4EA' }), B('수량', { bg: 'E6F4EA', align: 'right' }), B('단가', { bg: 'E6F4EA', align: 'right' }), B('공급가액', { bg: 'E6F4EA', align: 'right' })],
    ['12/01', '소프트웨어 라이선스', 3, { v: 100000, s: { fmt: '#,##0' } }, { v: '=C5*D5', s: { fmt: '#,##0' } }],
    ['12/15', '기술 지원 패키지', 1, { v: 250000, s: { fmt: '#,##0' } }, { v: '=C6*D6', s: { fmt: '#,##0' } }],
    [],
    ['', '', '', B('총 합계', { bg: 'E6F4EA' }), { v: '=SUM(E5:E6)', s: { b: 1, bg: 'E6F4EA', fmt: '"₩"#,##0' } }]
   ];
   return { kind: 'sheets', active: 0, sheets: [{ name: '거래명세서', cells: cells(rows), cols: { A: 80, B: 200, C: 70, D: 110, E: 130 }, rows: { 1: 32 }, merges: [] }] };
  } },
  { id: 'sales-dash', kind: 'sheets', name: '매출 대시보드', make: () => {
   const rows = [
    [B('분기별 매출 대시보드', { size: 16 })],
    [],
    [B('월', { bg: 'E8F0FE' }), B('목표 매출', { bg: 'E8F0FE', align: 'right' }), B('실제 매출', { bg: 'E8F0FE', align: 'right' }), B('달성률', { bg: 'E8F0FE', align: 'right' })],
    ['1월', { v: 1000, s: { fmt: '#,##0' } }, { v: 1120, s: { fmt: '#,##0' } }, { v: '=C4/B4', s: { fmt: '0.0%' } }],
    ['2월', { v: 1100, s: { fmt: '#,##0' } }, { v: 1040, s: { fmt: '#,##0' } }, { v: '=C5/B5', s: { fmt: '0.0%' } }],
    ['3월', { v: 1200, s: { fmt: '#,##0' } }, { v: 1380, s: { fmt: '#,##0' } }, { v: '=C6/B6', s: { fmt: '0.0%' } }],
    ['4월', { v: 1300, s: { fmt: '#,##0' } }, { v: 1450, s: { fmt: '#,##0' } }, { v: '=C7/B7', s: { fmt: '0.0%' } }],
    [B('합계'), { v: '=SUM(B4:B7)', s: { b: 1, fmt: '#,##0' } }, { v: '=SUM(C4:C7)', s: { b: 1, fmt: '#,##0' } }, { v: '=C8/B8', s: { b: 1, fmt: '0.0%' } }]
   ];
   return {
    kind: 'sheets', active: 0,
    sheets: [{
     name: '대시보드', cells: cells(rows), cols: { A: 80, B: 110, C: 110, D: 90 }, rows: { 1: 32 }, merges: [],
     cf: [{ range: 'D4:D7', type: 'dataBar', barColor: '0B57D0' }],
     charts: [{ id: 'ch_sales', type: 'col', range: 'A3:C7', title: '월별 목표 vs 실제 매출', legend: true, x: 460, y: 40, w: 420, h: 260 }]
    }]
   };
  } },
  { id: 'biz-pitch', kind: 'slides', name: '비즈니스 제안서', make: () => ({
   kind: 'slides', size: { w: 960, h: 540 },
   theme: { name: '클래식 네이비', bg: 'F5F7FA', fg: '102A43', accent: '1D4ED8' },
   slides: [
    { id: uid(), bg: '102A43', notes: '도입부에서 핵심 가치를 강조하세요.', items: [
     { id: uid(), type: 'shape', shape: 'roundRect', x: 72, y: 120, w: 80, h: 10, fill: '60A5FA', stroke: '' },
     { id: uid(), type: 'text', x: 72, y: 160, w: 800, h: 110, html: '<p><span style="font-size:42pt;color:#FFFFFF"><b>비즈니스 제안서</b></span></p>' },
     { id: uid(), type: 'text', x: 72, y: 280, w: 720, h: 60, html: '<p><span style="font-size:20pt;color:#CBD5E1">핵심 문제 해결과 기대 효과 · ' + today() + '</span></p>' }
    ] },
    { id: uid(), bg: 'F5F7FA', transition: 'morph', notes: '', items: [
     { id: uid(), type: 'text', x: 64, y: 48, w: 832, h: 64, html: '<p><span style="font-size:30pt;color:#102A43"><b>핵심 지표 비교</b></span></p>' },
     { id: uid(), type: 'table', x: 64, y: 140, w: 832, h: 260, rows: [
      [{ html: '<p><b>구분</b></p>', bg: 'DBEAFE' }, { html: '<p><b>기존</b></p>', bg: 'DBEAFE' }, { html: '<p><b>도입 후</b></p>', bg: 'DBEAFE' }],
      [{ html: '<p>처리 시간</p>' }, { html: '<p>48시간</p>' }, { html: '<p>4시간</p>' }],
      [{ html: '<p>비용 효율</p>' }, { html: '<p>기준 100%</p>' }, { html: '<p>135%</p>' }]
     ] }
    ] }
   ]
  }) },
  { id: 'min-report', kind: 'slides', name: '미니멀 리포트', make: () => ({
   kind: 'slides', size: { w: 960, h: 540 },
   slides: [
    { id: uid(), bg: 'FFFFFF', notes: '', items: [
     { id: uid(), type: 'text', x: 80, y: 190, w: 800, h: 90, html: '<p><span style="font-size:38pt;color:#1F1F1F"><b>분기 성과 리포트</b></span></p>' },
     { id: uid(), type: 'shape', shape: 'line', x: 80, y: 295, w: 180, h: 0, stroke: '1F1F1F', strokeW: 3 },
     { id: uid(), type: 'text', x: 80, y: 320, w: 600, h: 50, html: '<p><span style="font-size:16pt;color:#5F6368">작성팀 · ' + today() + '</span></p>' }
    ] },
    { id: uid(), bg: 'FFFFFF', transition: 'fade', notes: '', items: [
     { id: uid(), type: 'text', x: 80, y: 56, w: 800, h: 64, html: '<p><span style="font-size:28pt"><b>핵심 성과</b></span></p>' },
     { id: uid(), type: 'text', x: 80, y: 140, w: 800, h: 300, html: '<ul><li><span style="font-size:18pt">매출 목표 대비 115% 달성</span></li><li><span style="font-size:18pt">신규 고객 전환율 24% 향상</span></li><li><span style="font-size:18pt">운영 자동화율 60% 도달</span></li></ul>' }
    ] }
   ]
  }) },
  { id: 'roadmap', kind: 'slides', name: '프로젝트 로드맵', make: () => ({
   kind: 'slides', size: { w: 960, h: 540 },
   slides: [
    { id: uid(), bg: 'FFFFFF', notes: '', items: [
     { id: uid(), type: 'text', x: 64, y: 48, w: 832, h: 64, html: '<p><span style="font-size:30pt;color:#1D1B20"><b>프로젝트 로드맵</b></span></p>' },
     { id: uid(), type: 'shape', shape: 'chevron', x: 64, y: 190, w: 200, h: 96, fill: '6750A4', stroke: '', html: '<p><span style="font-size:16pt;color:#FFFFFF"><b>1단계 · 기획</b></span></p>' },
     { id: uid(), type: 'shape', shape: 'chevron', x: 276, y: 190, w: 200, h: 96, fill: '1D4ED8', stroke: '', html: '<p><span style="font-size:16pt;color:#FFFFFF"><b>2단계 · 설계</b></span></p>' },
     { id: uid(), type: 'shape', shape: 'chevron', x: 488, y: 190, w: 200, h: 96, fill: '188038', stroke: '', html: '<p><span style="font-size:16pt;color:#FFFFFF"><b>3단계 · 개발</b></span></p>' },
     { id: uid(), type: 'shape', shape: 'chevron', x: 700, y: 190, w: 200, h: 96, fill: 'B45309', stroke: '', html: '<p><span style="font-size:16pt;color:#FFFFFF"><b>4단계 · 출시</b></span></p>' }
    ] }
   ]
  }) }
 ];
 const byId = id => T.find(t => t.id === id);
 root.WTemplates = { list: T, byId, uid };
})(typeof window !== 'undefined' ? window : globalThis);
