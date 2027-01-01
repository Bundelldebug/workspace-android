<div align="center">

<img src="docs/images/icon.png" width="96" alt="워크스페이스 아이콘">

# 워크스페이스

문서·스프레드시트·프레젠테이션·PDF·사진·음악·동영상을 한 앱에서. 안드로이드와 Windows용.

[![최신 릴리스](https://img.shields.io/github/v/release/Bundelldebug/workspace-android?label=latest)](https://github.com/Bundelldebug/workspace-android/releases/latest)
[![라이선스](https://img.shields.io/github/license/Bundelldebug/workspace-android)](LICENSE)

[**내려받기**](https://github.com/Bundelldebug/workspace-android/releases/latest) · [English](README.md)

<table>
<tr>
<td width="25%"><img src="docs/images/phone-home.png" alt="홈"></td>
<td width="25%"><img src="docs/images/phone-docs.png" alt="문서"></td>
<td width="25%"><img src="docs/images/phone-sheets.png" alt="스프레드시트"></td>
<td width="25%"><img src="docs/images/phone-image-edit.png" alt="사진 편집"></td>
</tr>
<tr>
<td align="center">홈</td>
<td align="center">문서</td>
<td align="center">스프레드시트</td>
<td align="center">사진 편집</td>
</tr>
</table>

</div>

> 휴대폰 화면은 안드로이드 에뮬레이터(API 37)에서, PC 화면은 같은 앱을 데스크톱 크기의 Chromium에서 찍었습니다.

## 열고 저장할 수 있는 파일

| | 열기 | 저장 |
|---|---|---|
| 문서 | DOCX, ODT, HWPX, HWP, DOC, RTF, 마크다운, HTML, 텍스트 | DOCX, ODT, HWPX, RTF, 마크다운, HTML, 텍스트 |
| 스프레드시트 | XLSX, ODS, XLS, CSV, TSV | XLSX, ODS, CSV, TSV |
| 프레젠테이션 | PPTX, ODP | PPTX, ODP |
| PDF | 보기, 검색, 글자 고르기, 암호 PDF, 인쇄 | PDF(표시·쪽 구성·양식·암호), DOCX 등 문서로 변환, PNG·JPEG |
| 사진 | PNG, JPEG, WebP, GIF, BMP, SVG, AVIF | 회전, 뒤집기, 자르기, 펜·형광펜 — 원본에 저장하거나 사본으로 저장 |
| 음악·동영상 | 시스템 WebView가 재생할 수 있는 형식(MP4, WebM, MP3, M4A, WAV, FLAC, OGG 등) | — |

원래 형식으로 저장할 수 없는 파일(HWP, DOC, XLS)은 고른 형식의 새 파일로 저장합니다. 서버로 보내 변환하지 않고 모든 형식을 앱 안에서 읽고 씁니다.

## 편집

- **문서**: 스타일, 글꼴, 목록·체크리스트, 표(병합, 행·열 넣기), 그림, 링크, 페이지 설정, 머리글·바닥글, 페이지 나누기, 찾기 및 바꾸기, 글자 수, 개요, 인쇄, PDF로 내보내기. 변경 내용 추적, 문서 비교, 맞춤법 규칙 검사, 메일 머지, 목차·캡션·각주·참고문헌·색인, 조항 번호 맞추기, 번역 대조표. 줄 처음에 `* `, `1. `, `[] `를 치면 목록이 됩니다.
- **스프레드시트**: 함수 260여 개(배열 수식, LET·LAMBDA 포함), 차트, 조건부 서식, 부분합, 행·열 묶기, 시트 비교·합치기·나누기, 설문 집계, 자료 분석, 채우기 핸들, 정렬, 필터, 병합, 틀 고정, 숫자 형식, 여러 시트, 행·열을 넣어도 따라가는 시트 간 참조.
- **프레젠테이션**: 레이아웃, 텍스트 상자, 도형, 그림, 표, 차트, 도해, 애니메이션, 구역, 발표자 노트, 슬라이드 점검, 발표 연습, 필기·확대·타이머를 쓸 수 있는 전체 화면 슬라이드쇼.
- **PDF**: 형광펜·펜·지우개·메모·서명, 쪽 옮기기·돌리기·빼기, 합치기·나누기, 양식 채우기, 쪽 번호, 여백 자르기, 모아찍기, 암호 걸기·풀기, PDF 비교, 표를 스프레드시트로 옮기기.
- 모든 화면에서 실행 취소·다시 실행, 연 파일에 자동 저장(쓰기 권한이 있을 때), 앱이 닫혀도 남는 임시 보관본, 문서별 버전 기록.
- 한국어·영어·일본어 화면. 시스템 언어를 따르며, 설정에서 고를 수도 있습니다.

## 뷰어

따로 있던 뷰어 앱을 워크스페이스에 합쳤습니다. PDF, 사진, 음악, 동영상도 여기서 엽니다. 음악·동영상은 메모리에 통째로 올리지 않고 파일에서 바로 읽어 재생합니다.

뷰어에서 옮겨 오지 않은 기능: 글자 인식(OCR), 화면 캡처, 안드로이드가 직접 지원하지 않는 PSD/TIFF/HEIC 해석.

## 설치

**안드로이드**: 안드로이드 12 이상. [최신 릴리스](https://github.com/Bundelldebug/workspace-android/releases/latest)에서 `Workspace_Android.apk`를 받거나 **스테이트**에서 업데이트하세요.

**Windows**: Edge WebView2 런타임이 있는 Windows 10/11. 같은 릴리스의 `Workspace_Setup.exe`를 실행하면 현재 사용자에게 워크스페이스와 타이핑·그래프즈·프레젠트 바로가기를 설치합니다. 이전 버전에서 업데이트하면 예전 오피스 엔진(약 1.6GB)을 지웁니다.

설정에서 자동 업데이트를 켜거나 **업데이트 확인**을 누를 수 있습니다. Windows는 문서와 다른 편집 창이 닫혀 있으면 설치 파일의 크기와 SHA-256을 확인한 뒤 설치하고 다시 시작합니다. Android는 하루 한 번 새 버전을 확인하고 사용자가 동의하면 APK 서명과 버전을 검사한 뒤 시스템 설치 화면을 엽니다.

APK는 이 프로젝트의 자체 키로 서명되어 Play 프로텍트가 확인을 요청할 수 있습니다. 앱 안 업데이트는 이 저장소의 GitHub 릴리스에서만 HTTPS로 받고, 설치 전에 서명 인증서를 확인합니다.

## 개인정보

문서는 기기 밖으로 나가지 않습니다. 편집 화면은 네트워크에서 아무것도 불러올 수 없고, 앱이 하는 연결은 GitHub 릴리스 업데이트 확인뿐입니다.

## 확인하지 못한 것

- 실제 휴대폰·태블릿·폴더블(에뮬레이터에서만 확인).
- 여기서 저장한 파일을 실제 Microsoft Office와 Adobe Reader에서 연 모습. 한컴오피스 2024와 LibreOffice 26.2에서는 열어서 기능별로 비교했고, 결과는 9.5 B1E7 릴리스 노트에 있습니다.
- Windows의 PDF 내보내기 대화상자와 실제 인쇄.
- `.ppt`(예전 파워포인트) 파일은 지원하지 않습니다.

## 빌드

편집기는 Windows 앱과 같은 코드이며 `../OneUI_Workspace_Native/app`에 있습니다. `build.ps1`이 APK에 복사해 넣습니다.

JDK 21과 Android SDK Build-Tools 35(`aapt2`, `d8`, `zipalign`, `apksigner`)가 필요하며, 도구 폴더 경로를 `toolchain.path`에 적어 두세요.

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

결과물은 `dist/Workspace_Android.apk`입니다.

## 라이선스

[MIT 라이선스](LICENSE). Microsoft, 한글과컴퓨터, Google과 관계없는 프로젝트이며 파일 형식 이름은 각 권리자에게 속합니다.
