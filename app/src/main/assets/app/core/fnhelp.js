// What each spreadsheet function does, in one line: NAME|arguments|what it gives. A ? marks an argument that can be left out.
(function (root) {
 'use strict';
 const GROUPS = { 합계와개수: `
SUM|값, …|모두 더합니다
SUMIF|범위, 조건, 더할범위?|조건에 맞는 칸만 더합니다
SUMIFS|더할범위, 범위1, 조건1, …|여러 조건에 모두 맞는 칸만 더합니다
SUMPRODUCT|범위1, 범위2?, …|같은 자리끼리 곱해 모두 더합니다
SUMSQ|값, …|제곱해서 더합니다
SUMXMY2|범위1, 범위2|차이의 제곱을 더합니다
SUMX2MY2|범위1, 범위2|제곱의 차이를 더합니다
SUMX2PY2|범위1, 범위2|제곱의 합을 더합니다
SUBTOTAL|기능번호, 범위, …|걸러진 행을 빼고 합계 등을 냅니다 (9 합계, 1 평균, 3 개수)
PRODUCT|값, …|모두 곱합니다
COUNT|값, …|숫자가 든 칸의 개수
COUNTA|값, …|비어 있지 않은 칸의 개수
COUNTBLANK|범위|빈 칸의 개수
COUNTIF|범위, 조건|조건에 맞는 칸의 개수
COUNTIFS|범위1, 조건1, …|여러 조건에 모두 맞는 행의 개수
MAX|값, …|가장 큰 수
MIN|값, …|가장 작은 수
MAXIFS|구할범위, 범위1, 조건1, …|조건에 맞는 것 중 가장 큰 수
MINIFS|구할범위, 범위1, 조건1, …|조건에 맞는 것 중 가장 작은 수
FREQUENCY|값범위, 구간|구간마다 몇 개인지 셉니다`, 평균과통계: `
AVERAGE|값, …|평균
AVERAGEA|값, …|글자를 0으로 치는 평균
AVERAGEIF|범위, 조건, 구할범위?|조건에 맞는 칸의 평균
AVERAGEIFS|구할범위, 범위1, 조건1, …|여러 조건에 맞는 칸의 평균
MEDIAN|값, …|가운데 값
MODE|값, …|가장 자주 나온 수
MODE.SNGL|값, …|가장 자주 나온 수
LARGE|범위, 몇째|몇 번째로 큰 수
SMALL|범위, 몇째|몇 번째로 작은 수
RANK|수, 범위, 순서?|순위 (순서를 1로 하면 작은 수부터)
RANK.EQ|수, 범위, 순서?|순위. 같은 값은 같은 순위
RANK.AVG|수, 범위, 순서?|순위. 같은 값은 순위의 평균
PERCENTILE|범위, 비율|비율 자리의 값 (0.9 = 위에서 10%)
PERCENTILE.INC|범위, 비율|비율 자리의 값
PERCENTRANK|범위, 수|수가 놓인 자리를 0부터 1까지로
PERCENTRANK.INC|범위, 수|수가 놓인 자리를 0부터 1까지로
QUARTILE|범위, 사분위|네 토막으로 나눈 자리의 값 (0부터 4)
QUARTILE.INC|범위, 사분위|네 토막으로 나눈 자리의 값 (0부터 4)
STDEV|값, …|표준편차 (표본)
STDEV.S|값, …|표준편차 (표본)
STDEV.P|값, …|표준편차 (전체)
VAR|값, …|분산 (표본)
VAR.S|값, …|분산 (표본)
VAR.P|값, …|분산 (전체)
DEVSQ|값, …|평균과의 차이를 제곱해 더합니다
AVEDEV|값, …|평균과의 차이의 평균
GEOMEAN|값, …|기하평균
HARMEAN|값, …|조화평균
TRIMMEAN|범위, 비율|양 끝을 잘라 낸 평균
SKEW|값, …|치우친 정도 (왜도)
KURT|값, …|뾰족한 정도 (첨도)
CORREL|범위1, 범위2|상관계수
COVAR|범위1, 범위2|공분산 (전체)
COVARIANCE.P|범위1, 범위2|공분산 (전체)
COVARIANCE.S|범위1, 범위2|공분산 (표본)
RSQ|Y범위, X범위|결정계수
SLOPE|Y범위, X범위|추세선의 기울기
INTERCEPT|Y범위, X범위|추세선의 절편
FORECAST|X, Y범위, X범위|추세선으로 짐작한 값
STANDARDIZE|값, 평균, 표준편차|표준 점수
NORM.DIST|값, 평균, 표준편차, 누적|정규분포의 확률
NORM.S.DIST|z, 누적|표준정규분포의 확률
NORM.INV|확률, 평균, 표준편차|정규분포에서 확률에 맞는 값
NORM.S.INV|확률|표준정규분포에서 확률에 맞는 값
NORMDIST|값, 평균, 표준편차, 누적|정규분포의 확률
NORMSDIST|z|표준정규분포의 누적 확률
NORMINV|확률, 평균, 표준편차|정규분포에서 확률에 맞는 값
NORMSINV|확률|표준정규분포에서 확률에 맞는 값`, 조건과오류: `
IF|조건, 참일때, 거짓일때?|조건에 따라 다른 값을 냅니다
IFS|조건1, 값1, 조건2, 값2, …|처음으로 맞는 조건의 값
SWITCH|값, 경우1, 결과1, …, 나머지?|값과 같은 경우의 결과
IFERROR|값, 오류일때|오류면 다른 값을 냅니다
IFNA|값, 없을때|#N/A면 다른 값을 냅니다
AND|조건1, …|모두 참이면 TRUE
OR|조건1, …|하나라도 참이면 TRUE
XOR|조건1, …|참이 홀수 개면 TRUE
NOT|조건|참과 거짓을 뒤집습니다
TRUE||참
FALSE||거짓
ISBLANK|값|빈 칸인지
ISNUMBER|값|숫자인지
ISTEXT|값|글자인지
ISNONTEXT|값|글자가 아닌지
ISLOGICAL|값|TRUE나 FALSE인지
ISERROR|값|오류인지
ISERR|값|#N/A가 아닌 오류인지
ISNA|값|#N/A인지
ISEVEN|수|짝수인지
ISODD|수|홀수인지
ISFORMULA|셀|수식이 든 칸인지
NA||#N/A 오류를 냅니다
TYPE|값|값의 종류 번호
N|값|숫자로 바꿉니다`, 찾기와배열: `
XLOOKUP|찾을값, 찾을범위, 가져올범위, 없을때?, 방식?, 순서?|찾은 자리의 다른 값을 가져옵니다 (방식 -1 작은 쪽, 1 큰 쪽, 2 와일드카드)
VLOOKUP|찾을값, 표, 열번호, 비슷하게?|첫 열에서 찾아 같은 행의 값을 가져옵니다 (정확히는 FALSE)
HLOOKUP|찾을값, 표, 행번호, 비슷하게?|첫 행에서 찾아 같은 열의 값을 가져옵니다 (정확히는 FALSE)
INDEX|범위, 행, 열?|범위에서 몇째 행, 몇째 열의 값
MATCH|찾을값, 범위, 방식?|몇 번째에 있는지 (정확히는 0)
XMATCH|찾을값, 범위, 방식?, 순서?|몇 번째에 있는지
CHOOSE|번호, 값1, 값2, …|번호째 값을 고릅니다
OFFSET|셀, 행수, 열수, 높이?, 너비?|몇 칸 떨어진 자리의 값
INDIRECT|주소글자|글자로 적은 주소의 값
ADDRESS|행, 열, 방식?|셀 주소를 글자로
ROW|셀?|행 번호
COLUMN|셀?|열 번호
ROWS|범위|행의 개수
COLUMNS|범위|열의 개수
FORMULATEXT|셀|칸에 든 수식을 글자로
FILTER|범위, 조건, 없을때?|조건에 맞는 행만 골라 냅니다
SORT|범위, 열번호?, 순서?|차례대로 늘어놓습니다 (-1이면 거꾸로)
SORTBY|범위, 기준1, 순서1?, …|다른 열을 기준으로 늘어놓습니다
UNIQUE|범위|겹치는 것을 뺍니다
TRANSPOSE|범위|행과 열을 바꿉니다
SEQUENCE|행수, 열수?, 시작?, 간격?|차례로 늘어나는 수를 채웁니다
VSTACK|범위1, 범위2, …|위아래로 이어 붙입니다
HSTACK|범위1, 범위2, …|옆으로 이어 붙입니다
TAKE|범위, 행수, 열수?|앞에서 몇 줄만 (음수는 뒤에서)
DROP|범위, 행수, 열수?|앞에서 몇 줄을 빼고 (음수는 뒤에서)
CHOOSECOLS|범위, 열번호, …|고른 열만
CHOOSEROWS|범위, 행번호, …|고른 행만
TOCOL|범위, 빼기?, 열부터?|한 열로 폅니다 (1 빈칸 빼기)
TOROW|범위, 빼기?, 열부터?|한 행으로 폅니다 (1 빈칸 빼기)
WRAPROWS|범위, 개수, 채울값?|한 줄을 몇 개씩 여러 행으로
WRAPCOLS|범위, 개수, 채울값?|한 줄을 몇 개씩 여러 열로
EXPAND|범위, 행수, 열수?, 채울값?|범위를 더 크게 늘립니다
MMULT|행렬1, 행렬2|행렬을 곱합니다
LET|이름1, 값1, …, 계산식|이름을 붙여 두고 계산합니다
LAMBDA|이름1, …, 계산식|나만의 함수를 만듭니다. 이름 관리자에 넣으면 이름으로 부를 수 있습니다
MAP|범위, …, 함수|칸마다 함수를 적용합니다 MAP(A1:A5, LAMBDA(x, x*2))
BYROW|범위, 함수|행마다 한 값을 냅니다 BYROW(A1:C5, SUM)
BYCOL|범위, 함수|열마다 한 값을 냅니다 BYCOL(A1:C5, MAX)
REDUCE|처음값, 범위, 함수|칸을 차례로 모아 한 값을 냅니다 LAMBDA(모은값, 칸, …)
SCAN|처음값, 범위, 함수|모으는 과정을 칸마다 보여 줍니다 (누적 합계)
MAKEARRAY|행수, 열수, 함수|행과 열 번호로 표를 만듭니다 LAMBDA(행, 열, …)`, 글자: `
CONCAT|글자, …|이어 붙입니다
CONCATENATE|글자, …|이어 붙입니다
TEXTJOIN|사이글자, 빈칸빼기, 글자, …|사이에 글자를 넣어 이어 붙입니다
TEXT|값, 형식|형식에 맞춘 글자로 ("#,##0")
LEFT|글자, 개수?|왼쪽부터 몇 글자
RIGHT|글자, 개수?|오른쪽부터 몇 글자
MID|글자, 시작, 개수|가운데에서 몇 글자
LEN|글자|글자 수
LEFTB|글자, 바이트|왼쪽부터 몇 바이트 (한글은 2)
RIGHTB|글자, 바이트|오른쪽부터 몇 바이트 (한글은 2)
MIDB|글자, 시작, 바이트|가운데에서 몇 바이트 (한글은 2)
LENB|글자|바이트 수 (한글은 2)
FIND|찾을글자, 글자, 시작?|몇째 글자인지 (대소문자 구별)
SEARCH|찾을글자, 글자, 시작?|몇째 글자인지 (대소문자 무시)
SUBSTITUTE|글자, 옛글자, 새글자, 몇째?|글자를 바꿉니다
REPLACE|글자, 시작, 개수, 새글자|정한 자리의 글자를 바꿉니다
TEXTBEFORE|글자, 기준, 몇째?|기준 글자 앞쪽
TEXTAFTER|글자, 기준, 몇째?|기준 글자 뒤쪽
TEXTSPLIT|글자, 기준|기준 글자로 나누어 옆 칸에 폅니다
TRIM|글자|쓸데없는 공백을 뺍니다
CLEAN|글자|보이지 않는 글자를 뺍니다
UPPER|글자|대문자로
LOWER|글자|소문자로
PROPER|글자|낱말의 첫 글자만 대문자로
REPT|글자, 횟수|되풀이합니다
EXACT|글자1, 글자2|똑같은지 (대소문자 구별)
VALUE|글자|글자를 숫자로
NUMBERVALUE|글자, 소수점?, 자릿점?|나라마다 다른 표기의 수를 숫자로
FIXED|수, 자릿수?, 쉼표빼기?|반올림해 글자로
T|값|글자일 때만 그대로
CHAR|번호|번호에 맞는 글자
CODE|글자|글자의 번호
UNICHAR|번호|유니코드 번호에 맞는 글자
UNICODE|글자|글자의 유니코드 번호
NUMBERSTRING|수, 방식?|수를 한글로 (1 일백이십, 2 한자, 3 일이영)`, 날짜: `
TODAY||오늘 날짜
NOW||지금 날짜와 시각
DATE|년, 월, 일|날짜를 만듭니다
TIME|시, 분, 초|시각을 만듭니다
YEAR|날짜|년
MONTH|날짜|월
DAY|날짜|일
HOUR|시각|시
MINUTE|시각|분
SECOND|시각|초
WEEKDAY|날짜, 방식?|요일 번호 (1이 일요일, 방식 2는 1이 월요일)
WEEKNUM|날짜|그해의 몇째 주
ISOWEEKNUM|날짜|그해의 몇째 주 (국제 표준)
DATEDIF|시작, 끝, 단위|두 날짜 사이 ("Y" 년, "M" 달, "D" 일)
DAYS|끝, 시작|두 날짜 사이의 날수
DAYS360|시작, 끝, 유럽식?|한 달을 30일로 친 날수
YEARFRAC|시작, 끝, 방식?|두 날짜 사이가 몇 년인지
EDATE|날짜, 달수|몇 달 뒤의 날짜
EOMONTH|날짜, 달수|몇 달 뒤의 마지막 날
NETWORKDAYS|시작, 끝, 쉬는날?|주말을 뺀 날수
NETWORKDAYS.INTL|시작, 끝, 주말?, 쉬는날?|주말을 정해서 센 날수 (11 일요일만)
WORKDAY|시작, 날수, 쉬는날?|일하는 날로 며칠 뒤
WORKDAY.INTL|시작, 날수, 주말?, 쉬는날?|주말을 정해서 며칠 뒤 (11 일요일만)
DATEVALUE|글자|글자로 적은 날짜를 날짜로
TIMEVALUE|글자|글자로 적은 시각을 시각으로`, 수학: `
ROUND|수, 자릿수|반올림
ROUNDUP|수, 자릿수|올림
ROUNDDOWN|수, 자릿수|버림
INT|수|소수점 아래를 버립니다 (작은 쪽으로)
TRUNC|수, 자릿수?|자릿수 아래를 잘라 냅니다
MROUND|수, 배수|가까운 배수로
CEILING|수, 배수|배수로 올림
FLOOR|수, 배수|배수로 내림
CEILING.MATH|수, 배수?, 음수방식?|배수로 올림
FLOOR.MATH|수, 배수?, 음수방식?|배수로 내림
EVEN|수|짝수로 올림
ODD|수|홀수로 올림
ABS|수|절댓값
SIGN|수|양수 1, 음수 -1, 0은 0
MOD|수, 나누는수|나머지
QUOTIENT|수, 나누는수|몫
POWER|수, 지수|거듭제곱
SQRT|수|제곱근
SQRTPI|수|수×π의 제곱근
EXP|수|e의 거듭제곱
LN|수|자연로그
LOG|수, 밑?|로그 (밑은 10)
LOG10|수|상용로그
FACT|수|1부터 차례로 곱한 값
COMBIN|전체, 고를수|고르는 방법의 수 (조합)
PERMUT|전체, 고를수|늘어놓는 방법의 수 (순열)
MULTINOMIAL|수, …|다항 계수
GCD|수, …|최대공약수
LCM|수, …|최소공배수
RAND||0부터 1 사이의 무작위 수
RANDBETWEEN|최소, 최대|두 수 사이의 무작위 정수
RANDARRAY|행수?, 열수?, 최소?, 최대?, 정수?|무작위 수를 여러 칸에
PI||원주율
SIN|각도|사인 (라디안)
COS|각도|코사인 (라디안)
TAN|각도|탄젠트 (라디안)
ASIN|수|사인의 역함수
ACOS|수|코사인의 역함수
ATAN|수|탄젠트의 역함수
ATAN2|x, y|좌표의 각도
SINH|수|쌍곡 사인
COSH|수|쌍곡 코사인
TANH|수|쌍곡 탄젠트
DEGREES|라디안|도로 바꿉니다
RADIANS|도|라디안으로 바꿉니다
ROMAN|수|로마 숫자로
ARABIC|로마숫자|로마 숫자를 수로
BASE|수, 진법, 길이?|다른 진법의 글자로
DECIMAL|글자, 진법|다른 진법의 글자를 수로
DEC2BIN|수, 길이?|10진수를 2진수로
DEC2OCT|수, 길이?|10진수를 8진수로
DEC2HEX|수, 길이?|10진수를 16진수로
BIN2DEC|글자|2진수를 10진수로
OCT2DEC|글자|8진수를 10진수로
HEX2DEC|글자|16진수를 10진수로
BIN2HEX|글자, 길이?|2진수를 16진수로
HEX2BIN|글자, 길이?|16진수를 2진수로`, 돈: `
PMT|이율, 횟수, 원금, 남길돈?, 먼저?|매번 갚을 돈 (월이율은 연이율/12)
IPMT|이율, 몇째, 횟수, 원금, 남길돈?, 먼저?|몇째 회차의 이자
PPMT|이율, 몇째, 횟수, 원금, 남길돈?, 먼저?|몇째 회차에 갚는 원금
CUMIPMT|이율, 횟수, 원금, 시작, 끝, 먼저|그동안 낸 이자의 합
CUMPRINC|이율, 횟수, 원금, 시작, 끝, 먼저|그동안 갚은 원금의 합
NPER|이율, 매번낼돈, 원금, 남길돈?, 먼저?|다 갚을 때까지의 횟수
RATE|횟수, 매번낼돈, 원금, 남길돈?, 먼저?|이율
PV|이율, 횟수, 매번낼돈, 나중값?, 먼저?|지금의 가치
FV|이율, 횟수, 매번낼돈, 지금값?, 먼저?|나중의 가치
NPV|이율, 값1, …|앞으로 들어올 돈의 지금 가치
IRR|범위, 짐작?|내부 수익률
XNPV|이율, 값, 날짜|날짜가 들쭉날쭉한 돈의 지금 가치
XIRR|값, 날짜|날짜가 들쭉날쭉한 돈의 수익률
EFFECT|이율, 횟수|실제 연이율
NOMINAL|이율, 횟수|이름뿐인 연이율
SLN|산값, 남는값, 햇수|해마다 똑같이 깎는 감가상각
SYD|산값, 남는값, 햇수, 몇째해|처음에 많이 깎는 감가상각
DDB|산값, 남는값, 햇수, 몇째해, 배율?|두 배로 빨리 깎는 감가상각` };
 const own = root.WFnText && root.WFnText[root.WLang.lang], LABEL = { 합계와개수: '합계와 개수', 평균과통계: '평균과 통계', 조건과오류: '조건과 오류', 찾기와배열: '찾기와 배열', 글자: '글자', 날짜: '날짜와 시간', 수학: '수학', 돈: '돈과 이자' }, map = new Map(), groups = [];
 for (const [name, lines] of own || Object.keys(GROUPS).map(g => [LABEL[g], GROUPS[g]])) { groups.push(name); for (const l of lines.trim().split('\n')) { const [n, a, d] = l.split('|'); map.set(n, { name: n, args: a, text: d, group: name }); } }
 // the function the caret stands in: { name, arg } with arg counted from 0
 function inside(src, pos) { const st = []; let q = '', i = 0; const s = src.slice(0, pos); for (; i < s.length; i++) { const c = s[i]; if (q) { if (c === q) q = ''; continue; } if (c === '"' || c === "'") { q = c; continue; } if (c === '(') { const m = /([A-Za-z][A-Za-z0-9.]*)$/.exec(s.slice(0, i)); st.push({ name: m ? m[1].toUpperCase() : '', arg: 0 }); } else if (c === '{') st.push({ name: '{', arg: 0 }); else if (c === ')' || c === '}') st.pop(); else if ((c === ',' || c === ';') && st.length) st[st.length - 1].arg++; } if (q === '"') return null; while (st.length && !map.has(st[st.length - 1].name)) st.pop(); return st.pop() || null; }
 root.WFnHelp = { map, groups, inside, get: n => map.get(n) };
})(typeof window !== 'undefined' ? window : globalThis);
