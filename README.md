<div align="center">

<img src="docs/images/icon.png" width="96" alt="Workspace icon">

# Workspace

Documents, spreadsheets, presentations, PDFs, pictures, audio and video in one app, on Android and Windows.

[![Latest release](https://img.shields.io/github/v/release/Bundelldebug/workspace-android?label=latest)](https://github.com/Bundelldebug/workspace-android/releases/latest)
[![License](https://img.shields.io/github/license/Bundelldebug/workspace-android)](LICENSE)

[**Download**](https://github.com/Bundelldebug/workspace-android/releases/latest) · [한국어](README-ko.md)

<table>
<tr>
<td width="25%"><img src="docs/images/phone-home.png" alt="Home"></td>
<td width="25%"><img src="docs/images/phone-docs.png" alt="Document"></td>
<td width="25%"><img src="docs/images/phone-sheets.png" alt="Spreadsheet"></td>
<td width="25%"><img src="docs/images/phone-image-edit.png" alt="Picture editing"></td>
</tr>
<tr>
<td align="center">Home</td>
<td align="center">Document</td>
<td align="center">Spreadsheet</td>
<td align="center">Picture editing</td>
</tr>
</table>

</div>

> Phone captures are from the Android emulator (API 37). The PC capture is the same app in Chromium at desktop size.

## What it opens and saves

| | Opens | Saves |
|---|---|---|
| Documents | DOCX, ODT, HWPX, HWP, DOC, RTF, Markdown, HTML, plain text | DOCX, ODT, HWPX, RTF, Markdown, HTML, plain text |
| Spreadsheets | XLSX, ODS, XLS, CSV, TSV | XLSX, ODS, CSV, TSV |
| Presentations | PPTX, ODP | PPTX, ODP |
| PDF | view, search, select text, locked PDFs, print | PDF (markup, page changes, forms, password), conversion to DOCX and other documents, PNG and JPEG |
| Pictures | PNG, JPEG, WebP, GIF, BMP, SVG, AVIF | rotate, flip, crop, pen and highlighter, saved over the original or as a copy |
| Audio and video | whatever the system WebView can play (MP4, WebM, MP3, M4A, WAV, FLAC, OGG…) | — |

Files that can't be saved in their own format (HWP, DOC, XLS) are saved as a new file in a format you pick. Nothing is converted on a server: every format is read and written inside the app.

## Editing

- **Documents**: styles, fonts, lists and checklists, tables (merge, insert rows and columns), pictures, links, page setup, headers and footers, page breaks, find and replace, word count, outline, print and PDF export. Also tracked changes, document comparison, rule-based Korean spelling check, mail merge, contents, captions, footnotes, references, index, clause renumbering and side-by-side translation tables. Typing `* `, `1. ` or `[] ` at the start of a line starts a list.
- **Spreadsheets**: about 260 functions (including array formulas, LET and LAMBDA), charts, conditional formatting, subtotals, row and column grouping, comparing, merging and splitting sheets, survey tallies, data analysis, fill handle, sort, filter, merge, freeze, number formats, several sheets, references between sheets that follow inserted rows and columns.
- **Presentations**: layouts, text boxes, shapes, pictures, tables, charts, diagrams, animations, sections, speaker notes, slide checks, rehearsal, and a full-screen slideshow with drawing, zoom and a timer.
- **PDF**: highlighter, pen, eraser, notes and signatures, moving, rotating and removing pages, merge and split, form filling, page numbers, margin cropping, several pages per sheet, passwords, PDF comparison, and copying tables to a spreadsheet.
- Undo and redo everywhere, autosave to the file you opened (when the app is allowed to write to it), and a local draft so changes survive if the app is closed, and a version history per document.
- Korean, English and Japanese screens. The app follows the system language, or pick one in Settings.

## Viewer

The separate Viewer app has been merged into Workspace. PDFs, pictures, audio and video open here. Audio and video are streamed from the file instead of being loaded into memory.

Not carried over from Viewer: text recognition (OCR), screen capture, PSD/TIFF/HEIC decoding beyond what Android itself supports.

## Install

**Android**: Android 12 or newer. Download `Workspace_Android.apk` from the [latest release](https://github.com/Bundelldebug/workspace-android/releases/latest), or update from **State**.

**Windows**: Windows 10 or 11 with the Edge WebView2 runtime. Run `Workspace_Setup.exe` from the same release. It installs Workspace plus Typing, Graphs and Present shortcuts for the current user. Updating from an earlier version removes the old office engine (about 1.6 GB).

In Settings, turn on automatic updates or check manually. Windows verifies the installer size and SHA-256 and restarts after installation when no documents or other editors are open. Android checks daily, asks before downloading and verifies the APK signature and version before opening the system installer.

The APK is signed with the project's own key, so Play Protect may ask you to confirm. In-app updates only download from this repository's GitHub Releases over HTTPS and check the signing certificate before installing.

## Privacy

Documents never leave the device. The editor page can't load anything from the network; the only connection the app makes is the update check to GitHub Releases.

## Not verified

- Physical phones, tablets and foldables (checked on the emulator only).
- Files saved here, opened in the real Microsoft Office or Adobe Reader. They were opened in Hancom Office 2024 and LibreOffice 26.2 and compared feature by feature; the results are in the 9.5 B1E7 release notes.
- PDF export dialog and printing on Windows.
- `.ppt` (old PowerPoint) files are not supported.

## Build

The editor is shared with the Windows app and lives in `../OneUI_Workspace_Native/app`; `build.ps1` copies it into the APK.

Requires JDK 21 and Android SDK Build-Tools 35 (`aapt2`, `d8`, `zipalign`, `apksigner`); put the toolchain folder in `toolchain.path`.

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

Outputs `dist/Workspace_Android.apk`.

## License

[MIT License](LICENSE). Not affiliated with Microsoft, Hancom or Google. File format names belong to their owners.
