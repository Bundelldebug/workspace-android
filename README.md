<div align="center">

<img src="docs/images/icon.png" width="96" alt="Workspace icon">

# Workspace

**A unified Android office suite for documents, spreadsheets, presentations, and HWP/HWPX editing**

Java · Android 8.0+ · WebView Liquid Glass UI · OOXML &amp; HWP Codec

[![Latest release](https://img.shields.io/github/v/release/Bundelldebug/workspace-android?label=latest)](https://github.com/Bundelldebug/workspace-android/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Bundelldebug/workspace-android/total)](https://github.com/Bundelldebug/workspace-android/releases)
[![License](https://img.shields.io/github/license/Bundelldebug/workspace-android)](LICENSE)

[**Download APK**](https://github.com/Bundelldebug/workspace-android/releases/latest) · [All releases](https://github.com/Bundelldebug/workspace-android/releases) · [한국어](README-ko.md)

<table>
<tr>
<td width="30%"><img src="docs/images/phone-hub.png" alt="Workspace phone hub"></td>
<td width="70%"><img src="docs/images/tablet-hub.png" alt="Workspace tablet layout"></td>
</tr>
<tr>
<td align="center">Phone Hub</td>
<td align="center">Tablet &amp; Folded Split Hub</td>
</tr>
</table>

</div>

> These captures are rendered from the Robolectric native host test suite (`WorkspaceUiTest`). Live Chromium WebView rendering of the HTML/CSS/JS editor (`Typing`, `Graphs`, `Present`) and home-screen widget placement have not been verified on physical devices.

## Contents

[Features](#features) · [Home-screen Widget](#home-screen-widget) · [Install](#install) · [Privacy and network](#privacy-and-network) · [Known limits](#known-limits) · [Build](#build)

## Features

- **3-in-1 Office Suite**:
  - **Typing**: Rich text & HWP/HWPX/DOCX document editing, styles, outline headers, templates, focus mode, and page preview.
  - **Graphs**: Multi-sheet spreadsheets (`XLSX`/`CSV`), formula engine, top floating sheet pills, and green selection styling.
  - **Present**: Slide deck composer (`PPTX`), presenter playback mode, notes, transitions, and zoom badge.
- **Liquid Glass Suite & Inspector UI**: Floating translucent editor pills, separated top bar capsules, template chooser with category sidebar & preview thumbnails, and toggleable right-side formatting inspector.
- **Document Security**: Virtual HTTPS asset origin (`https://appassets.workspace.local`) with WebView file access disabled, path-normalized local `workspace_docs` isolation, HTML XSS sanitization, XXE blocking, and ZIP-bomb caps (`25–32 MB` / `1,000` entries).

## Home-screen Widget

<table>
<tr>
<td width="50%"><img src="docs/images/widget-workspace-light.png" alt="Workspace Clear Liquid Glass widget light"></td>
<td width="50%"><img src="docs/images/widget-workspace-dark.png" alt="Workspace Clear Liquid Glass widget dark"></td>
</tr>
<tr>
<td align="center">Clear Liquid Glass Widget (Light)</td>
<td align="center">Clear Liquid Glass Widget (Dark)</td>
</tr>
</table>

Provides 1-tap quick-create orbs (**Typing**, **Graphs**, **Present**) and recent document rows (`DOCX`, `XLSX`, `PPTX`, `HWP`) right from the home screen.

## Install

**Requires:** Android 8.0 (API 26) or newer

1. Download `Workspace_Android.apk` from the [latest release](https://github.com/Bundelldebug/workspace-android/releases/latest) (or update via **State**).
2. Allow installing from your browser or file manager when prompted.

> **Self-signed APK.** Play Protect may ask you to confirm installation because the APK is signed with the project's own key. In-app updates verify GitHub Releases HTTPS URLs and match the installed signing certificate SHA-256 before opening the installer.

## Privacy and network

- **Offline document engine**: All documents, recent history, and templates stay on your device.
- **HTTPS-only update checks**: External WebView navigation is blocked; only GitHub Releases update checks connect online over HTTPS (`Bundelldebug/workspace-android`).

## Known limits

- JS syntax checks (`node --check`) and Robolectric UI/widget tests (`OK (5 tests)`) passed on Windows; **live WebView editor interaction and physical device installation have not been verified on hardware**.
- Report issues in [Issues](https://github.com/Bundelldebug/workspace-android/issues) with your Android version and reproduction steps.

## Build

Requires JDK 21 and Android SDK Build-Tools 35 (`aapt2`, `d8`, `zipalign`, `apksigner`).

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

Outputs `dist/Workspace_Android.apk`.

## License

[MIT License](LICENSE)

An independent open-source project, not affiliated with Samsung Electronics or Apple Inc. All trademarks and file formats belong to their respective owners.
