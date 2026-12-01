<div align="center">

<img src="docs/images/icon.png" width="96" alt="워크스페이스 아이콘">

# 워크스페이스 (Workspace)

**워드/한글 · 스프레드시트 · 프레젠테이션 리퀴드 글래스 Android 오피스 앱**

Java · Android 8.0+ · WebView Liquid Glass UI · OOXML &amp; HWP 코덱

[![최신 버전](https://img.shields.io/github/v/release/Bundelldebug/workspace-android?label=%EC%B5%9C%EC%8B%A0%20%EB%B2%84%EC%A0%84)](https://github.com/Bundelldebug/workspace-android/releases/latest)
[![다운로드 수](https://img.shields.io/github/downloads/Bundelldebug/workspace-android/total?label=%EB%8B%A4%EC%9A%B4%EB%A1%9C%EB%93%9C)](https://github.com/Bundelldebug/workspace-android/releases)
[![라이선스](https://img.shields.io/github/license/Bundelldebug/workspace-android?label=%EB%9D%BC%EC%9D%B4%EC%84%A0%EC%8A%A4)](LICENSE)

[**APK 다운로드**](https://github.com/Bundelldebug/workspace-android/releases/latest) · [모든 릴리스](https://github.com/Bundelldebug/workspace-android/releases) · [English](README.md)

<table>
<tr>
<td width="30%"><img src="docs/images/phone-hub.png" alt="워크스페이스 모바일 허브"></td>
<td width="70%"><img src="docs/images/tablet-hub.png" alt="워크스페이스 태블릿 허브"></td>
</tr>
<tr>
<td align="center">모바일 허브</td>
<td align="center">태블릿 분할 허브</td>
</tr>
</table>

</div>

> 위 이미지는 Robolectric 호스트 테스트(`WorkspaceUiTest`)에서 네이티브 허브와 위젯을 렌더링한 화면입니다. WebView 기반 HTML/CSS/JS 편집기 실화면과 실기기 위젯 배치는 아직 확인하지 못했습니다.

## 차례

[주요 기능](#주요-기능) · [홈 화면 위젯](#홈-화면-위젯) · [설치](#설치) · [개인정보와 네트워크](#개인정보와-네트워크) · [알려진 제한](#알려진-제한) · [빌드](#빌드)

## 주요 기능

- **3종 오피스 편집기 통합**:
  - **타이핑**: 문서 · HWP / HWPX / DOCX 리치 편집, 템플릿 선택기, 개요 탐색, 집중 모드.
  - **그래프즈**: 다중 시트(`XLSX`/`CSV`), 수식 계산, 상단 플로팅 시트 알약.
  - **프레젠트**: 슬라이드 덱(`PPTX`), 재생 컨트롤, 발표자 노트, 확대/축소 알약.
- **리퀴드 글래스 편집 UI**: 상단 분리형 글래스 툴바 캡슐, 왼쪽 카테고리 템플릿 선택기, 우측 접이식 서식 인스펙터 패널을 제공합니다.
- **보안 설계**: 파일 접근을 전면 차단한 가상 HTTPS 에셋 로더(`https://appassets.workspace.local`), `workspace_docs` 정규화 경로 격리, HTML XSS 새니타이저, XXE 차단 및 ZIP-bomb(`25~32 MB` / `1,000`항목) 제한이 적용되어 있습니다.

## 홈 화면 위젯

<table>
<tr>
<td width="50%"><img src="docs/images/widget-workspace-light.png" alt="워크스페이스 클리어 글래스 위젯 라이트"></td>
<td width="50%"><img src="docs/images/widget-workspace-dark.png" alt="워크스페이스 클리어 글래스 위젯 다크"></td>
</tr>
<tr>
<td align="center">클리어 리퀴드 글래스 위젯 (라이트)</td>
<td align="center">클리어 리퀴드 글래스 위젯 (다크)</td>
</tr>
</table>

타이핑·그래프즈·프레젠트 새 문서 빠른 생성 버튼과 최근 문서 바로가기를 홈 화면 위젯에서 제공합니다.

## 설치

**요구 사양:** Android 8.0 (API 26) 이상

1. [최신 릴리스](https://github.com/Bundelldebug/workspace-android/releases/latest)에서 `Workspace_Android.apk`를 받아 설치합니다(또는 **스테이트** 앱에서 업데이트).
2. 알 수 없는 출처 앱 설치 안내가 나타나면 허용합니다.

> **자체 서명 APK입니다.** Play 프로텍트 확인 창이 뜰 수 있습니다. 앱 내 업데이터는 GitHub Releases HTTPS URL과 기존 서명 인증서 SHA-256 일치를 검증합니다.

## 개인정보와 네트워크

- **완전 오프라인 문서 처리**: 모든 문서와 최근 기록은 기기 내부에만 저장되며 외부 네트워크 요청을 차단합니다.
- **업데이트 확인**: GitHub Releases HTTPS 조회(`Bundelldebug/workspace-android`) 외에는 네트워크를 사용하지 않습니다.

## 알려진 제한

- 편집기 JS 구문 검사(`node --check`)와 Robolectric 허브/위젯 테스트(`OK (5 tests)`)는 통과했으나 **실기기 설치 및 WebView 실렌더링은 확인하지 못했습니다.**
- 문제는 [Issues](https://github.com/Bundelldebug/workspace-android/issues)에 Android 버전과 함께 남겨 주세요.

## 빌드

JDK 21 및 Android SDK Build-Tools 35(`aapt2`, `d8`, `zipalign`, `apksigner`)가 필요합니다.

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

빌드 후 `dist/Workspace_Android.apk`가 생성됩니다.

## 라이선스

[MIT License](LICENSE)

삼성전자 또는 Apple Inc.와 무관한 개인 오픈소스 프로젝트입니다.
