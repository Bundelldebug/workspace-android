// The help of core/fnhelp.js in English and Japanese: the same groups and functions in the same order.
window.WFnText = {
  en: [['Sums and counts', `
SUM|value, …|Adds everything up
SUMIF|range, condition, sum_range?|Adds only cells that meet the condition
SUMIFS|sum_range, range1, condition1, …|Adds only cells that meet every condition
SUMPRODUCT|range1, range2?, …|Multiplies cells in the same place and adds the results
SUMSQ|value, …|Adds the squares
SUMXMY2|range1, range2|Adds the squares of the differences
SUMX2MY2|range1, range2|Adds the differences of the squares
SUMX2PY2|range1, range2|Adds the sums of the squares
SUBTOTAL|function_number, range, …|Sum and more, without filtered rows (9 sum, 1 average, 3 count)
PRODUCT|value, …|Multiplies everything
COUNT|value, …|Number of cells with numbers
COUNTA|value, …|Number of cells that are not empty
COUNTBLANK|range|Number of empty cells
COUNTIF|range, condition|Number of cells that meet the condition
COUNTIFS|range1, condition1, …|Number of rows that meet every condition
MAX|value, …|Largest number
MIN|value, …|Smallest number
MAXIFS|result_range, range1, condition1, …|Largest number that meets the conditions
MINIFS|result_range, range1, condition1, …|Smallest number that meets the conditions
FREQUENCY|values, bins|Counts how many fall in each bin`],
['Averages and statistics', `
AVERAGE|value, …|Average
AVERAGEA|value, …|Average that counts text as 0
AVERAGEIF|range, condition, average_range?|Average of cells that meet the condition
AVERAGEIFS|average_range, range1, condition1, …|Average of cells that meet every condition
MEDIAN|value, …|Middle value
MODE|value, …|Most frequent number
MODE.SNGL|value, …|Most frequent number
LARGE|range, k|The k-th largest number
SMALL|range, k|The k-th smallest number
RANK|number, range, order?|Rank (order 1 counts from the smallest)
RANK.EQ|number, range, order?|Rank. Equal values get the same rank
RANK.AVG|number, range, order?|Rank. Equal values get the average rank
PERCENTILE|range, k|Value at a percentile (0.9 = 10% from the top)
PERCENTILE.INC|range, k|Value at a percentile
PERCENTRANK|range, number|Where a number stands, from 0 to 1
PERCENTRANK.INC|range, number|Where a number stands, from 0 to 1
QUARTILE|range, quarter|Value at a quarter of the range (0 to 4)
QUARTILE.INC|range, quarter|Value at a quarter of the range (0 to 4)
STDEV|value, …|Standard deviation (sample)
STDEV.S|value, …|Standard deviation (sample)
STDEV.P|value, …|Standard deviation (population)
VAR|value, …|Variance (sample)
VAR.S|value, …|Variance (sample)
VAR.P|value, …|Variance (population)
DEVSQ|value, …|Adds the squared differences from the average
AVEDEV|value, …|Average distance from the average
GEOMEAN|value, …|Geometric mean
HARMEAN|value, …|Harmonic mean
TRIMMEAN|range, share|Average with both ends cut off
SKEW|value, …|How lopsided the values are (skewness)
KURT|value, …|How peaked the values are (kurtosis)
CORREL|range1, range2|Correlation
COVAR|range1, range2|Covariance (population)
COVARIANCE.P|range1, range2|Covariance (population)
COVARIANCE.S|range1, range2|Covariance (sample)
RSQ|y_range, x_range|Coefficient of determination
SLOPE|y_range, x_range|Slope of the trend line
INTERCEPT|y_range, x_range|Intercept of the trend line
FORECAST|x, y_range, x_range|Value predicted by the trend line
STANDARDIZE|value, mean, deviation|Standard score
NORM.DIST|value, mean, deviation, cumulative|Probability in a normal distribution
NORM.S.DIST|z, cumulative|Probability in the standard normal distribution
NORM.INV|probability, mean, deviation|Value for a probability in a normal distribution
NORM.S.INV|probability|Value for a probability in the standard normal distribution
NORMDIST|value, mean, deviation, cumulative|Probability in a normal distribution
NORMSDIST|z|Cumulative probability in the standard normal distribution
NORMINV|probability, mean, deviation|Value for a probability in a normal distribution
NORMSINV|probability|Value for a probability in the standard normal distribution`],
['Conditions and errors', `
IF|condition, if_true, if_false?|Gives a different value depending on the condition
IFS|condition1, value1, condition2, value2, …|Value of the first condition that is met
SWITCH|value, case1, result1, …, otherwise?|Result of the case equal to the value
IFERROR|value, if_error|Another value when there is an error
IFNA|value, if_missing|Another value when it is #N/A
AND|condition1, …|TRUE when all are true
OR|condition1, …|TRUE when any is true
XOR|condition1, …|TRUE when an odd number are true
NOT|condition|Turns true into false and back
TRUE||True
FALSE||False
ISBLANK|value|Whether it is an empty cell
ISNUMBER|value|Whether it is a number
ISTEXT|value|Whether it is text
ISNONTEXT|value|Whether it is not text
ISLOGICAL|value|Whether it is TRUE or FALSE
ISERROR|value|Whether it is an error
ISERR|value|Whether it is an error other than #N/A
ISNA|value|Whether it is #N/A
ISEVEN|number|Whether it is even
ISODD|number|Whether it is odd
ISFORMULA|cell|Whether the cell has a formula
NA||Gives the #N/A error
TYPE|value|Number for the kind of value
N|value|Turns it into a number`],
['Lookup and arrays', `
XLOOKUP|value, lookup_range, return_range, if_missing?, match?, order?|Brings another value from where it was found (match -1 next smaller, 1 next larger, 2 wildcard)
VLOOKUP|value, table, column, approximate?|Looks in the first column and brings a value from the same row (FALSE for exact)
HLOOKUP|value, table, row, approximate?|Looks in the first row and brings a value from the same column (FALSE for exact)
INDEX|range, row, column?|Value at a row and column of the range
MATCH|value, range, match?|Position in the range (0 for exact)
XMATCH|value, range, match?, order?|Position in the range
CHOOSE|number, value1, value2, …|Picks the value with that number
OFFSET|cell, rows, columns, height?, width?|Value a number of cells away
INDIRECT|address_text|Value at an address written as text
ADDRESS|row, column, style?|Cell address as text
ROW|cell?|Row number
COLUMN|cell?|Column number
ROWS|range|Number of rows
COLUMNS|range|Number of columns
FORMULATEXT|cell|The cell's formula as text
FILTER|range, condition, if_missing?|Keeps only rows that meet the condition
SORT|range, column?, order?|Puts rows in order (-1 for reverse)
SORTBY|range, by1, order1?, …|Puts rows in order of another column
UNIQUE|range|Leaves out repeats
TRANSPOSE|range|Swaps rows and columns
SEQUENCE|rows, columns?, start?, step?|Fills in numbers that go up in order
VSTACK|range1, range2, …|Stacks ranges on top of each other
HSTACK|range1, range2, …|Puts ranges side by side
TAKE|range, rows, columns?|Only the first rows (negative: the last)
DROP|range, rows, columns?|Without the first rows (negative: the last)
CHOOSECOLS|range, column, …|Only the chosen columns
CHOOSEROWS|range, row, …|Only the chosen rows
TOCOL|range, skip?, by_column?|Lays everything out in one column (1 skips empty cells)
TOROW|range, skip?, by_column?|Lays everything out in one row (1 skips empty cells)
WRAPROWS|range, count, fill?|Breaks one line into rows of a set length
WRAPCOLS|range, count, fill?|Breaks one line into columns of a set length
EXPAND|range, rows, columns?, fill?|Makes the range larger
MMULT|matrix1, matrix2|Multiplies matrices
LET|name1, value1, …, calculation|Gives names to values and calculates with them
LAMBDA|name1, …, calculation|Makes your own function. Put it in Names to call it by name
MAP|range, …, function|Applies a function to every cell MAP(A1:A5, LAMBDA(x, x*2))
BYROW|range, function|One value for each row BYROW(A1:C5, SUM)
BYCOL|range, function|One value for each column BYCOL(A1:C5, MAX)
REDUCE|first, range, function|Gathers the cells into one value LAMBDA(so_far, cell, …)
SCAN|first, range, function|Shows the gathering at every cell (running total)
MAKEARRAY|rows, columns, function|Makes a table from row and column numbers LAMBDA(row, column, …)`],
['Text', `
CONCAT|text, …|Joins text
CONCATENATE|text, …|Joins text
TEXTJOIN|separator, skip_empty, text, …|Joins text with a separator between
TEXT|value, format|Text in a format ("#,##0")
LEFT|text, count?|Some characters from the left
RIGHT|text, count?|Some characters from the right
MID|text, start, count|Some characters from the middle
LEN|text|Number of characters
LEFTB|text, bytes|Some bytes from the left (2 for Korean letters)
RIGHTB|text, bytes|Some bytes from the right (2 for Korean letters)
MIDB|text, start, bytes|Some bytes from the middle (2 for Korean letters)
LENB|text|Number of bytes (2 for Korean letters)
FIND|find_text, text, start?|Position of the text (case matters)
SEARCH|find_text, text, start?|Position of the text (case ignored)
SUBSTITUTE|text, old, new, which?|Replaces text
REPLACE|text, start, count, new|Replaces text at a set position
TEXTBEFORE|text, mark, which?|Text before the mark
TEXTAFTER|text, mark, which?|Text after the mark
TEXTSPLIT|text, mark|Splits text at the mark into the cells beside it
TRIM|text|Takes out extra spaces
CLEAN|text|Takes out characters that can't be seen
UPPER|text|In upper case
LOWER|text|In lower case
PROPER|text|Upper case for the first letter of each word
REPT|text, times|Repeats text
EXACT|text1, text2|Whether they are the same (case matters)
VALUE|text|Turns text into a number
NUMBERVALUE|text, decimal?, group?|Turns a number written another country's way into a number
FIXED|number, digits?, no_commas?|Rounds and gives text
T|value|The value only when it is text
CHAR|number|Character for a number
CODE|text|Number of a character
UNICHAR|number|Character for a Unicode number
UNICODE|text|Unicode number of a character
NUMBERSTRING|number, style?|The number written in Korean (1 일백이십, 2 Chinese characters, 3 일이영)`],
['Date and time', `
TODAY||Today's date
NOW||The date and time now
DATE|year, month, day|Makes a date
TIME|hour, minute, second|Makes a time
YEAR|date|Year
MONTH|date|Month
DAY|date|Day
HOUR|time|Hour
MINUTE|time|Minute
SECOND|time|Second
WEEKDAY|date, type?|Number of the weekday (1 is Sunday; with type 2, 1 is Monday)
WEEKNUM|date|Week of the year
ISOWEEKNUM|date|Week of the year (international standard)
DATEDIF|start, end, unit|Between two dates ("Y" years, "M" months, "D" days)
DAYS|end, start|Number of days between two dates
DAYS360|start, end, european?|Number of days with 30-day months
YEARFRAC|start, end, basis?|Number of years between two dates
EDATE|date, months|Date some months later
EOMONTH|date, months|Last day of the month, some months later
NETWORKDAYS|start, end, holidays?|Number of days without weekends
NETWORKDAYS.INTL|start, end, weekend?, holidays?|Number of days with your own weekend (11 Sunday only)
WORKDAY|start, days, holidays?|Date some working days later
WORKDAY.INTL|start, days, weekend?, holidays?|Date some working days later with your own weekend (11 Sunday only)
DATEVALUE|text|Turns a date written as text into a date
TIMEVALUE|text|Turns a time written as text into a time`],
['Math', `
ROUND|number, digits|Rounds
ROUNDUP|number, digits|Rounds up
ROUNDDOWN|number, digits|Rounds down
INT|number|Drops the decimals (to the smaller side)
TRUNC|number, digits?|Cuts off what is below the digits
MROUND|number, multiple|To the nearest multiple
CEILING|number, multiple|Up to a multiple
FLOOR|number, multiple|Down to a multiple
CEILING.MATH|number, multiple?, mode?|Up to a multiple
FLOOR.MATH|number, multiple?, mode?|Down to a multiple
EVEN|number|Up to an even number
ODD|number|Up to an odd number
ABS|number|Absolute value
SIGN|number|1 for positive, -1 for negative, 0 for 0
MOD|number, divisor|Remainder
QUOTIENT|number, divisor|Quotient
POWER|number, exponent|Power
SQRT|number|Square root
SQRTPI|number|Square root of number×π
EXP|number|Power of e
LN|number|Natural logarithm
LOG|number, base?|Logarithm (base 10)
LOG10|number|Common logarithm
FACT|number|1 multiplied up to the number
COMBIN|total, chosen|Number of ways to choose (combinations)
PERMUT|total, chosen|Number of ways to arrange (permutations)
MULTINOMIAL|number, …|Multinomial coefficient
GCD|number, …|Greatest common divisor
LCM|number, …|Least common multiple
RAND||Random number from 0 to 1
RANDBETWEEN|smallest, largest|Random whole number between two numbers
RANDARRAY|rows?, columns?, smallest?, largest?, whole?|Random numbers in several cells
PI||Pi
SIN|angle|Sine (radians)
COS|angle|Cosine (radians)
TAN|angle|Tangent (radians)
ASIN|number|Inverse sine
ACOS|number|Inverse cosine
ATAN|number|Inverse tangent
ATAN2|x, y|Angle of a point
SINH|number|Hyperbolic sine
COSH|number|Hyperbolic cosine
TANH|number|Hyperbolic tangent
DEGREES|radians|Turns into degrees
RADIANS|degrees|Turns into radians
ROMAN|number|In Roman numerals
ARABIC|roman_numerals|Roman numerals as a number
BASE|number, base, length?|Text in another base
DECIMAL|text, base|Text in another base as a number
DEC2BIN|number, length?|Decimal to binary
DEC2OCT|number, length?|Decimal to octal
DEC2HEX|number, length?|Decimal to hexadecimal
BIN2DEC|text|Binary to decimal
OCT2DEC|text|Octal to decimal
HEX2DEC|text|Hexadecimal to decimal
BIN2HEX|text, length?|Binary to hexadecimal
HEX2BIN|text, length?|Hexadecimal to binary`],
['Money and interest', `
PMT|rate, periods, principal, left_over?, in_advance?|Payment each time (monthly rate is yearly rate/12)
IPMT|rate, which, periods, principal, left_over?, in_advance?|Interest in one payment
PPMT|rate, which, periods, principal, left_over?, in_advance?|Principal in one payment
CUMIPMT|rate, periods, principal, start, end, in_advance|Interest paid over some payments
CUMPRINC|rate, periods, principal, start, end, in_advance|Principal repaid over some payments
NPER|rate, payment, principal, left_over?, in_advance?|Number of payments until it is repaid
RATE|periods, payment, principal, left_over?, in_advance?|Interest rate
PV|rate, periods, payment, future_value?, in_advance?|Value now
FV|rate, periods, payment, present_value?, in_advance?|Value later
NPV|rate, value1, …|Value now of money to come
IRR|range, guess?|Internal rate of return
XNPV|rate, values, dates|Value now of money on uneven dates
XIRR|values, dates|Rate of return of money on uneven dates
EFFECT|rate, periods|Effective yearly rate
NOMINAL|rate, periods|Nominal yearly rate
SLN|cost, left_value, years|Depreciation by the same amount every year
SYD|cost, left_value, years, which_year|Depreciation with more in the first years
DDB|cost, left_value, years, which_year, factor?|Depreciation at double speed`]],
  ja: [['合計と個数', `
SUM|値, …|すべて足します
SUMIF|範囲, 条件, 合計範囲?|条件に合うセルだけ足します
SUMIFS|合計範囲, 範囲1, 条件1, …|すべての条件に合うセルだけ足します
SUMPRODUCT|範囲1, 範囲2?, …|同じ位置どうしを掛けてすべて足します
SUMSQ|値, …|2乗して足します
SUMXMY2|範囲1, 範囲2|差の2乗を足します
SUMX2MY2|範囲1, 範囲2|2乗の差を足します
SUMX2PY2|範囲1, 範囲2|2乗の和を足します
SUBTOTAL|機能番号, 範囲, …|除外された行を抜いて合計などを出します (9 合計, 1 平均, 3 個数)
PRODUCT|値, …|すべて掛けます
COUNT|値, …|数値の入ったセルの個数
COUNTA|値, …|空でないセルの個数
COUNTBLANK|範囲|空のセルの個数
COUNTIF|範囲, 条件|条件に合うセルの個数
COUNTIFS|範囲1, 条件1, …|すべての条件に合う行の個数
MAX|値, …|最も大きい数
MIN|値, …|最も小さい数
MAXIFS|対象範囲, 範囲1, 条件1, …|条件に合う中で最も大きい数
MINIFS|対象範囲, 範囲1, 条件1, …|条件に合う中で最も小さい数
FREQUENCY|値の範囲, 区間|区間ごとにいくつあるか数えます`],
['平均と統計', `
AVERAGE|値, …|平均
AVERAGEA|値, …|文字を0とみなす平均
AVERAGEIF|範囲, 条件, 平均範囲?|条件に合うセルの平均
AVERAGEIFS|平均範囲, 範囲1, 条件1, …|すべての条件に合うセルの平均
MEDIAN|値, …|中央の値
MODE|値, …|最もよく出る数
MODE.SNGL|値, …|最もよく出る数
LARGE|範囲, 順位|何番目かに大きい数
SMALL|範囲, 順位|何番目かに小さい数
RANK|数, 範囲, 順序?|順位 (順序を1にすると小さい数から)
RANK.EQ|数, 範囲, 順序?|順位。同じ値は同じ順位
RANK.AVG|数, 範囲, 順序?|順位。同じ値は順位の平均
PERCENTILE|範囲, 率|率の位置の値 (0.9 = 上から10%)
PERCENTILE.INC|範囲, 率|率の位置の値
PERCENTRANK|範囲, 数|数の位置を0から1で
PERCENTRANK.INC|範囲, 数|数の位置を0から1で
QUARTILE|範囲, 四分位|4つに分けた位置の値 (0から4)
QUARTILE.INC|範囲, 四分位|4つに分けた位置の値 (0から4)
STDEV|値, …|標準偏差 (標本)
STDEV.S|値, …|標準偏差 (標本)
STDEV.P|値, …|標準偏差 (全体)
VAR|値, …|分散 (標本)
VAR.S|値, …|分散 (標本)
VAR.P|値, …|分散 (全体)
DEVSQ|値, …|平均との差を2乗して足します
AVEDEV|値, …|平均との差の平均
GEOMEAN|値, …|幾何平均
HARMEAN|値, …|調和平均
TRIMMEAN|範囲, 割合|両端を切り落とした平均
SKEW|値, …|偏りの度合い (歪度)
KURT|値, …|とがりの度合い (尖度)
CORREL|範囲1, 範囲2|相関係数
COVAR|範囲1, 範囲2|共分散 (全体)
COVARIANCE.P|範囲1, 範囲2|共分散 (全体)
COVARIANCE.S|範囲1, 範囲2|共分散 (標本)
RSQ|Y範囲, X範囲|決定係数
SLOPE|Y範囲, X範囲|近似直線の傾き
INTERCEPT|Y範囲, X範囲|近似直線の切片
FORECAST|X, Y範囲, X範囲|近似直線で予測した値
STANDARDIZE|値, 平均, 標準偏差|標準得点
NORM.DIST|値, 平均, 標準偏差, 累積|正規分布の確率
NORM.S.DIST|z, 累積|標準正規分布の確率
NORM.INV|確率, 平均, 標準偏差|正規分布で確率に当たる値
NORM.S.INV|確率|標準正規分布で確率に当たる値
NORMDIST|値, 平均, 標準偏差, 累積|正規分布の確率
NORMSDIST|z|標準正規分布の累積確率
NORMINV|確率, 平均, 標準偏差|正規分布で確率に当たる値
NORMSINV|確率|標準正規分布で確率に当たる値`],
['条件とエラー', `
IF|条件, 真のとき, 偽のとき?|条件によって違う値を出します
IFS|条件1, 値1, 条件2, 値2, …|最初に合う条件の値
SWITCH|値, 場合1, 結果1, …, その他?|値と同じ場合の結果
IFERROR|値, エラーのとき|エラーなら別の値を出します
IFNA|値, ないとき|#N/Aなら別の値を出します
AND|条件1, …|すべて真ならTRUE
OR|条件1, …|1つでも真ならTRUE
XOR|条件1, …|真が奇数個ならTRUE
NOT|条件|真と偽を反転します
TRUE||真
FALSE||偽
ISBLANK|値|空のセルか
ISNUMBER|値|数値か
ISTEXT|値|文字か
ISNONTEXT|値|文字でないか
ISLOGICAL|値|TRUEかFALSEか
ISERROR|値|エラーか
ISERR|値|#N/A以外のエラーか
ISNA|値|#N/Aか
ISEVEN|数|偶数か
ISODD|数|奇数か
ISFORMULA|セル|数式の入ったセルか
NA||#N/Aエラーを出します
TYPE|値|値の種類の番号
N|値|数値に変えます`],
['検索と配列', `
XLOOKUP|検索値, 検索範囲, 戻り範囲, ないとき?, 方式?, 順序?|見つけた位置の別の値を取り出します (方式 -1 小さい側, 1 大きい側, 2 ワイルドカード)
VLOOKUP|検索値, 表, 列番号, 近似?|最初の列で探して同じ行の値を取り出します (正確にはFALSE)
HLOOKUP|検索値, 表, 行番号, 近似?|最初の行で探して同じ列の値を取り出します (正確にはFALSE)
INDEX|範囲, 行, 列?|範囲の何行目、何列目の値
MATCH|検索値, 範囲, 方式?|何番目にあるか (正確には0)
XMATCH|検索値, 範囲, 方式?, 順序?|何番目にあるか
CHOOSE|番号, 値1, 値2, …|番号の値を選びます
OFFSET|セル, 行数, 列数, 高さ?, 幅?|何セルか離れた位置の値
INDIRECT|番地の文字|文字で書いた番地の値
ADDRESS|行, 列, 方式?|セル番地を文字で
ROW|セル?|行番号
COLUMN|セル?|列番号
ROWS|範囲|行の数
COLUMNS|範囲|列の数
FORMULATEXT|セル|セルの数式を文字で
FILTER|範囲, 条件, ないとき?|条件に合う行だけ選び出します
SORT|範囲, 列番号?, 順序?|順に並べます (-1なら逆順)
SORTBY|範囲, 基準1, 順序1?, …|別の列を基準に並べます
UNIQUE|範囲|重複を除きます
TRANSPOSE|範囲|行と列を入れ替えます
SEQUENCE|行数, 列数?, 開始?, 間隔?|順に増える数を入れます
VSTACK|範囲1, 範囲2, …|縦につなげます
HSTACK|範囲1, 範囲2, …|横につなげます
TAKE|範囲, 行数, 列数?|前から何行かだけ (負の数は後ろから)
DROP|範囲, 行数, 列数?|前から何行か除いて (負の数は後ろから)
CHOOSECOLS|範囲, 列番号, …|選んだ列だけ
CHOOSEROWS|範囲, 行番号, …|選んだ行だけ
TOCOL|範囲, 除外?, 列から?|1列に広げます (1 空白を除く)
TOROW|範囲, 除外?, 列から?|1行に広げます (1 空白を除く)
WRAPROWS|範囲, 個数, 埋める値?|1行を何個かずつ複数の行に
WRAPCOLS|範囲, 個数, 埋める値?|1行を何個かずつ複数の列に
EXPAND|範囲, 行数, 列数?, 埋める値?|範囲を大きく広げます
MMULT|行列1, 行列2|行列を掛けます
LET|名前1, 値1, …, 計算式|名前を付けて計算します
LAMBDA|名前1, …, 計算式|自分だけの関数を作ります。名前の管理に入れると名前で呼び出せます
MAP|範囲, …, 関数|セルごとに関数を適用します MAP(A1:A5, LAMBDA(x, x*2))
BYROW|範囲, 関数|行ごとに1つの値を出します BYROW(A1:C5, SUM)
BYCOL|範囲, 関数|列ごとに1つの値を出します BYCOL(A1:C5, MAX)
REDUCE|初期値, 範囲, 関数|セルを順に集めて1つの値を出します LAMBDA(累計, セル, …)
SCAN|初期値, 範囲, 関数|集める過程をセルごとに見せます (累積の合計)
MAKEARRAY|行数, 列数, 関数|行と列の番号で表を作ります LAMBDA(行, 列, …)`],
['文字', `
CONCAT|文字, …|つなげます
CONCATENATE|文字, …|つなげます
TEXTJOIN|間の文字, 空白を除く, 文字, …|間に文字を入れてつなげます
TEXT|値, 形式|形式に合わせた文字に ("#,##0")
LEFT|文字, 個数?|左から何文字か
RIGHT|文字, 個数?|右から何文字か
MID|文字, 開始, 個数|途中から何文字か
LEN|文字|文字数
LEFTB|文字, バイト|左から何バイトか (ハングルは2)
RIGHTB|文字, バイト|右から何バイトか (ハングルは2)
MIDB|文字, 開始, バイト|途中から何バイトか (ハングルは2)
LENB|文字|バイト数 (ハングルは2)
FIND|検索文字, 文字, 開始?|何文字目か (大文字と小文字を区別)
SEARCH|検索文字, 文字, 開始?|何文字目か (大文字と小文字を無視)
SUBSTITUTE|文字, 元の文字, 新しい文字, 何番目?|文字を置き換えます
REPLACE|文字, 開始, 個数, 新しい文字|決めた位置の文字を置き換えます
TEXTBEFORE|文字, 基準, 何番目?|基準の文字の前
TEXTAFTER|文字, 基準, 何番目?|基準の文字の後ろ
TEXTSPLIT|文字, 基準|基準の文字で分けて隣のセルに広げます
TRIM|文字|余分な空白を除きます
CLEAN|文字|見えない文字を除きます
UPPER|文字|大文字に
LOWER|文字|小文字に
PROPER|文字|単語の最初の文字だけ大文字に
REPT|文字, 回数|繰り返します
EXACT|文字1, 文字2|まったく同じか (大文字と小文字を区別)
VALUE|文字|文字を数値に
NUMBERVALUE|文字, 小数点?, 桁区切り?|国ごとに違う書き方の数を数値に
FIXED|数, 桁数?, カンマなし?|四捨五入して文字に
T|値|文字のときだけそのまま
CHAR|番号|番号に当たる文字
CODE|文字|文字の番号
UNICHAR|番号|Unicode番号に当たる文字
UNICODE|文字|文字のUnicode番号
NUMBERSTRING|数, 方式?|数をハングルで (1 일백이십, 2 漢字, 3 일이영)`],
['日付と時刻', `
TODAY||今日の日付
NOW||今の日付と時刻
DATE|年, 月, 日|日付を作ります
TIME|時, 分, 秒|時刻を作ります
YEAR|日付|年
MONTH|日付|月
DAY|日付|日
HOUR|時刻|時
MINUTE|時刻|分
SECOND|時刻|秒
WEEKDAY|日付, 方式?|曜日の番号 (1が日曜日、方式2は1が月曜日)
WEEKNUM|日付|その年の何週目
ISOWEEKNUM|日付|その年の何週目 (国際標準)
DATEDIF|開始, 終了, 単位|2つの日付の間 ("Y" 年, "M" 月, "D" 日)
DAYS|終了, 開始|2つの日付の間の日数
DAYS360|開始, 終了, ヨーロッパ式?|1か月を30日とした日数
YEARFRAC|開始, 終了, 方式?|2つの日付の間が何年か
EDATE|日付, 月数|何か月か後の日付
EOMONTH|日付, 月数|何か月か後の月末日
NETWORKDAYS|開始, 終了, 休日?|週末を除いた日数
NETWORKDAYS.INTL|開始, 終了, 週末?, 休日?|週末を決めて数えた日数 (11 日曜日だけ)
WORKDAY|開始, 日数, 休日?|稼働日で何日か後
WORKDAY.INTL|開始, 日数, 週末?, 休日?|週末を決めて何日か後 (11 日曜日だけ)
DATEVALUE|文字|文字で書いた日付を日付に
TIMEVALUE|文字|文字で書いた時刻を時刻に`],
['数学', `
ROUND|数, 桁数|四捨五入
ROUNDUP|数, 桁数|切り上げ
ROUNDDOWN|数, 桁数|切り捨て
INT|数|小数点以下を切り捨てます (小さい方へ)
TRUNC|数, 桁数?|桁数より下を切り取ります
MROUND|数, 倍数|近い倍数に
CEILING|数, 倍数|倍数に切り上げ
FLOOR|数, 倍数|倍数に切り下げ
CEILING.MATH|数, 倍数?, 負の数の方式?|倍数に切り上げ
FLOOR.MATH|数, 倍数?, 負の数の方式?|倍数に切り下げ
EVEN|数|偶数に切り上げ
ODD|数|奇数に切り上げ
ABS|数|絶対値
SIGN|数|正の数は1、負の数は-1、0は0
MOD|数, 割る数|余り
QUOTIENT|数, 割る数|商
POWER|数, 指数|べき乗
SQRT|数|平方根
SQRTPI|数|数×πの平方根
EXP|数|eのべき乗
LN|数|自然対数
LOG|数, 底?|対数 (底は10)
LOG10|数|常用対数
FACT|数|1から順に掛けた値
COMBIN|全体, 選ぶ数|選び方の数 (組み合わせ)
PERMUT|全体, 選ぶ数|並べ方の数 (順列)
MULTINOMIAL|数, …|多項係数
GCD|数, …|最大公約数
LCM|数, …|最小公倍数
RAND||0から1までの乱数
RANDBETWEEN|最小, 最大|2つの数の間の整数の乱数
RANDARRAY|行数?, 列数?, 最小?, 最大?, 整数?|複数のセルに乱数を
PI||円周率
SIN|角度|サイン (ラジアン)
COS|角度|コサイン (ラジアン)
TAN|角度|タンジェント (ラジアン)
ASIN|数|サインの逆関数
ACOS|数|コサインの逆関数
ATAN|数|タンジェントの逆関数
ATAN2|x, y|座標の角度
SINH|数|双曲線サイン
COSH|数|双曲線コサイン
TANH|数|双曲線タンジェント
DEGREES|ラジアン|度に変えます
RADIANS|度|ラジアンに変えます
ROMAN|数|ローマ数字に
ARABIC|ローマ数字|ローマ数字を数に
BASE|数, 進法, 長さ?|別の進法の文字に
DECIMAL|文字, 進法|別の進法の文字を数に
DEC2BIN|数, 長さ?|10進数を2進数に
DEC2OCT|数, 長さ?|10進数を8進数に
DEC2HEX|数, 長さ?|10進数を16進数に
BIN2DEC|文字|2進数を10進数に
OCT2DEC|文字|8進数を10進数に
HEX2DEC|文字|16進数を10進数に
BIN2HEX|文字, 長さ?|2進数を16進数に
HEX2BIN|文字, 長さ?|16進数を2進数に`],
['お金と利息', `
PMT|利率, 回数, 元金, 残す額?, 先払い?|毎回返す額 (月利率は年利率/12)
IPMT|利率, 何回目, 回数, 元金, 残す額?, 先払い?|その回の利息
PPMT|利率, 何回目, 回数, 元金, 残す額?, 先払い?|その回に返す元金
CUMIPMT|利率, 回数, 元金, 開始, 終了, 先払い|その間に払った利息の合計
CUMPRINC|利率, 回数, 元金, 開始, 終了, 先払い|その間に返した元金の合計
NPER|利率, 毎回の額, 元金, 残す額?, 先払い?|返し終わるまでの回数
RATE|回数, 毎回の額, 元金, 残す額?, 先払い?|利率
PV|利率, 回数, 毎回の額, 将来価値?, 先払い?|現在の価値
FV|利率, 回数, 毎回の額, 現在価値?, 先払い?|将来の価値
NPV|利率, 値1, …|これから入るお金の現在の価値
IRR|範囲, 推定?|内部収益率
XNPV|利率, 値, 日付|日付がまちまちなお金の現在の価値
XIRR|値, 日付|日付がまちまちなお金の収益率
EFFECT|利率, 回数|実効年利率
NOMINAL|利率, 回数|名目年利率
SLN|購入額, 残存価額, 年数|毎年同じ額を減らす減価償却
SYD|購入額, 残存価額, 年数, 何年目|最初に多く減らす減価償却
DDB|購入額, 残存価額, 年数, 何年目, 倍率?|2倍の速さで減らす減価償却`]]
};
