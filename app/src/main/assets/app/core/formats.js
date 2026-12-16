// Single entry point: bytes ⇄ editor models for every supported file type.
(function (root) {
 'use strict';
 const DOC = ['docx', 'docm', 'dotx', 'odt', 'fodt', 'hwpx', 'hwp', 'rtf', 'txt', 'md', 'markdown', 'html', 'htm', 'xml', 'json', 'log', 'ini', 'cfg', 'js', 'css', 'py', 'java', 'cs', 'c', 'cpp', 'h', 'kt', 'ts', 'sh', 'bat', 'ps1', 'yml', 'yaml', 'sql', 'doc'];
 const SHEET = ['xlsx', 'xlsm', 'xltx', 'ods', 'csv', 'tsv', 'tab', 'xls'];
 const SLIDE = ['pptx', 'ppsx', 'potx', 'pptm', 'odp', 'ppt'];
 const IMAGE = ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'svg', 'ico', 'avif', 'tif', 'tiff', 'heic', 'heif'];
 const MEDIA = ['mp4', 'webm', 'mov', 'm4v', 'mkv', 'mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus'];
 const PDF = ['pdf'];
 const extOf = name => String(name || '').toLowerCase().replace(/^.*\./, '');

 function kindOf(name) {
  const x = extOf(name);
  if (SHEET.includes(x)) return 'sheets';
  if (SLIDE.includes(x)) return 'slides';
  if (PDF.includes(x)) return 'pdf';
  if (IMAGE.includes(x)) return 'image';
  if (MEDIA.includes(x)) return 'media';
  if (DOC.includes(x)) return 'docs';
  return 'docs';
 }

 // Formats we write natively. Everything else is saved as a copy in one of these.
 const WRITABLE = { docs: ['docx', 'odt', 'hwpx', 'rtf', 'html', 'md', 'txt'], sheets: ['xlsx', 'ods', 'csv', 'tsv'], slides: ['pptx', 'odp'] };

 function sniff(bytes) {
  const b = bytes;
  if (b.length > 4 && b[0] === 0x50 && b[1] === 0x4B) return 'zip';
  if (b.length > 8 && b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0) return 'cfb';
  if (b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'pdf';
  if (b.length > 5 && b[0] === 0x7B && b[1] === 0x5C && b[2] === 0x72 && b[3] === 0x74 && b[4] === 0x66) return 'rtf';
  return 'other';
 }

 async function zipKind(bytes) {
  const z = root.WZip.readZip(bytes);
  if (z.has('word/document.xml')) return 'docx';
  if (z.has('xl/workbook.xml')) return 'xlsx';
  if (z.has('ppt/presentation.xml')) return 'pptx';
  if (z.has('Contents/section0.xml') || z.has('Contents/content.hpf')) return 'hwpx';
  const mt = z.has('mimetype') ? (await z.text('mimetype')).trim() : '';
  if (/opendocument\.text/.test(mt)) return 'odt';
  if (/opendocument\.spreadsheet/.test(mt)) return 'ods';
  if (/opendocument\.presentation/.test(mt)) return 'odp';
  if (/hwp/.test(mt)) return 'hwpx';
  return null;
 }

 // bytes: Uint8Array. Returns a model { kind:'docs'|'sheets'|'slides', ... , source:{ext, lossy:[]} }
 async function open(name, bytes) {
  bytes = root.WZip.toU8(bytes);
  let ext = extOf(name);
  const s = sniff(bytes);
  if (s === 'zip') { const real = await zipKind(bytes); if (real) ext = real; }
  else if (s === 'cfb') { if (ext !== 'hwp') ext = /^(xls|ppt|doc)$/.test(ext) ? ext : 'hwp'; }
  else if (s === 'rtf') ext = 'rtf';
  let model;
  switch (ext) {
   case 'docx': case 'docm': case 'dotx': model = await root.WDocx.read(bytes); break;
   case 'odt': model = await root.WOdf.readText(bytes); break;
   case 'fodt': model = await root.WOdf.readText(bytes, true); break;
   case 'hwpx': model = await root.WHwpx.read(bytes); break;
   case 'hwp': model = await root.WHwp.read(bytes); break;
   case 'rtf': model = root.WText.readRtf(bytes); break;
   case 'md': case 'markdown': model = root.WText.readMarkdown(bytes); break;
   case 'html': case 'htm': model = root.WText.readHtml(bytes); break;
   case 'xlsx': case 'xlsm': case 'xltx': model = await root.WXlsx.read(bytes); break;
   case 'ods': model = await root.WOdf.readSheet(bytes); break;
   case 'csv': case 'tsv': case 'tab': model = root.WCsv.read(bytes, ext === 'csv' ? null : '\t'); break;
   case 'pptx': case 'ppsx': case 'potx': case 'pptm': model = await root.WPptx.read(bytes); break;
   case 'odp': model = await root.WOdf.readSlides(bytes); break;
   case 'xls': model = await root.WLegacy.readXls(bytes); break;
   case 'doc': model = await root.WLegacy.readDoc(bytes); break;
   case 'ppt':
    throw new Error('예전 PowerPoint 형식(.ppt)은 열 수 없습니다. PowerPoint나 LibreOffice에서 .pptx로 저장한 뒤 열어 주세요.');
   default: model = root.WText.readPlain(bytes); break;
  }
  model.source = { ext, name };
  return model;
 }

 async function save(model, ext) {
  ext = String(ext || '').toLowerCase();
  switch (model.kind) {
   case 'docs':
    if (ext === 'docx') return root.WDocx.write(model);
    if (ext === 'odt') return root.WOdf.writeText(model);
    if (ext === 'hwpx') return root.WHwpx.write(model);
    if (ext === 'rtf') return root.WText.writeRtf(model);
    if (ext === 'html' || ext === 'htm') return root.WText.writeHtml(model);
    if (ext === 'md') return root.WText.writeMarkdown(model);
    if (ext === 'txt') return root.WText.writePlain(model);
    break;
   case 'sheets':
    if (ext === 'xlsx') return root.WXlsx.write(model);
    if (ext === 'ods') return root.WOdf.writeSheet(model);
    if (ext === 'csv') return root.WCsv.write(model, ',');
    if (ext === 'tsv') return root.WCsv.write(model, '\t');
    break;
   case 'slides':
    if (ext === 'pptx') return root.WPptx.write(model);
    if (ext === 'odp') return root.WOdf.writeSlides(model);
    break;
  }
  throw new Error('이 문서는 .' + ext + ' 형식으로 저장할 수 없습니다.');
 }

 // Can we write back to the same file without losing what we read?
 function canSaveInPlace(model) {
  const ext = model.source && model.source.ext;
  return !!(ext && WRITABLE[model.kind] && WRITABLE[model.kind].includes(ext));
 }

 root.WFormats = { open, save, kindOf, extOf, canSaveInPlace, WRITABLE, DOC, SHEET, SLIDE, IMAGE, MEDIA, PDF };
})(typeof window !== 'undefined' ? window : globalThis);
