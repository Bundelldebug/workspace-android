// Sizes and colours that documents start with. Every reader, writer, editor and preview takes them from here.
(function (root) {
 'use strict';
 const pt = (w, h) => ({ w, h }), PER_PT = 4 / 3 /* 72 points = 96 CSS px = 1 inch */, px = v => Math.round(v * PER_PT);
 const PT = { A3: pt(841.9, 1190.6), A4: pt(595.3, 841.9), A5: pt(419.5, 595.3), B4: pt(728.5, 1031.8), B5: pt(498.9, 708.7), JISB5: pt(515.9, 728.5), Letter: pt(612, 792), Legal: pt(612, 1008) }; // points
 const PX = Object.fromEntries(Object.entries(PT).map(([k, s]) => [k, { w: px(s.w), h: px(s.h) }]));
 const MARGIN = 72;                                             // one inch, as Word starts
 const page = () => ({ w: PT.A4.w, h: PT.A4.h, margin: { t: MARGIN, r: MARGIN, b: MARGIN, l: MARGIN } });
 const DECK = { w: 960, h: 540 }, CHART = { w: 420, h: 260 };   // CSS px
 // colours written into documents and drawn on paper; the app's own surfaces use the tokens in m3e.css instead
 const INK = { text: '#1F1F1F', sub: '#5F6368', black: '#000000', white: '#FFFFFF', line: '#C4C7C5', axis: '#9AA0A6', grid: '#E0E2E5', head: '#E8F0FE', gray: '#E8EAED', slate: '#6B7280',
  red: '#D93025', amber: '#F9AB00', green: '#188038', blue: '#1A73E8', orange: '#E8710A', purple: '#9334E6' };
 const MARKS = [INK.blue, INK.orange, INK.green, INK.purple, INK.red]; // cells a formula points at
 // look of body text and headings (points); docs.css .dc-edit draws the same
 const LINE = 1.3;                                             // CSS counts a line in letter heights, office programs in lines of the font: one line of Malgun Gothic is 1.3 letters
 const BODY = { font: '맑은 고딕', size: 11, line: 1.5 }, HEAD = { 1: { size: 20, before: 20, after: 6 }, 2: { size: 16, before: 18, after: 6 }, 3: { size: 14, before: 16, after: 4, color: '434343' }, 4: { size: 12, before: 14, after: 4, color: '666666' }, 5: { size: 11, before: 12, after: 4 }, 6: { size: 11, before: 12, after: 4 } };
 const CELL = { font: 'Arial', size: 10, w: 100, h: 21 };          // a cell nobody has changed; width and height in CSS px
 const SLIDE = { size: 18, table: 14, step: 1.3 /* a list level, in letter heights */, line: 1.5 /* points a line is drawn in when nobody chose */, dash: [4, 3], dot: [1, 3] /* drawn and left out, in line widths, as PowerPoint's own patterns */ };                                // points of slide text nobody has sized, in boxes and in tables
 // One line of a font in letter heights: [in files that count lines the way Word does (docx, rtf, hwpx made from them), in OpenDocument].
 // Measured from pages drawn by Hancom Office 2024 and LibreOffice 26.2 (12 fonts, 20 pt, one and two lines); the middle where the two differ. A font not listed counts as LINE.
 const GOTHIC = [1.53, 1.193], BATANG = [1.36, 1.147], HCR = [1.67, 1.3], LATIN = [1.15, 1.15];
 const LINES = { '맑은 고딕': GOTHIC, 'malgun gothic': GOTHIC, '바탕': BATANG, batang: BATANG, '굴림': BATANG, gulim: BATANG, '돋움': BATANG, dotum: BATANG, '궁서': BATANG, gungsuh: BATANG, '나눔고딕': BATANG, nanumgothic: BATANG,
  '함초롬바탕': HCR, '함초롬돋움': HCR, arial: LATIN, 'times new roman': LATIN, calibri: [1.22, 1.22], consolas: [1.17, 1.17] };
 const lineOf = (font, odf) => (LINES[String(font || BODY.font).toLowerCase()] || [LINE, LINE])[odf ? 1 : 0];
 // lines written in a file → line of the model (0: what the page starts with), and back
 const lineIn = (n, font, odf) => { const css = n * lineOf(font, odf); return Math.abs(css - BODY.line) < 0.04 ? 0 : Math.round(css / LINE * 1e4) / 1e4; };
 const lineOut = (line, font, odf) => (line ? line * LINE : BODY.line) / lineOf(font, odf);
 // the font that sets the height of a paragraph's lines: the tallest one in it
 const fontOf = (b, base) => (b.runs || []).filter(r => r.text).map(r => r.font || base || BODY.font).reduce((a, f) => !a || lineOf(f) > lineOf(a) ? f : a, '') || base || BODY.font;
 // how deep the points and corners of ready-made shapes go: parts of the width (corner: of the shorter side; shaft: of the height), arrows up and down the other way round
 const SHAPE = { corner: 0.16, pentagon: 0.28, hexagon: 0.25, chevron: 0.24, head: 0.38, shaft: 0.5 };
 root.WPaper = { SHAPE, lineIn, lineOut, fontOf, CELL, SLIDE, QUOTE: 16 /* points a quotation is set in */, LINE, BODY, HEAD, PT, PER_PT, PX, MARGIN, page, px, DECK, CHART, INK, MARKS };
})(window);
