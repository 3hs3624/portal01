# 설치형 현재 설계와 UI·UX 경계

기준일: 2026-11-07. 현재는 **Electron 호환성 프로토타입/개발 빌드**입니다. 웹과 동일한 세 앱 화면·공통 공유 기능을 포함하지만, 서명된 정식 설치판과 전체 네이티브 업무 흐름 검증을 완료한 상태로 기록하지 않습니다.

## 1. 사용자 관점의 구성

| 진입/동작 | 현재 동작 | 경계·실패 상태 |
|---|---|---|
| 앱 실행 | Portal01 Preview 창, 기존 포털 로그인·앱 화면 | 인증을 우회하지 않습니다. 실패 시 시작 오류 대화상자. |
| 기본 창 | 1440×960, 최소 900×600 | 첫 화면 준비 후 표시. OS 기본 창 이동·크기 조절 사용. |
| 웹 주소 | 기존 GitHub Pages 웹 버전 유지 | 설치형 실행과 브라우저 접속이 각각 가능합니다. |
| 앱 내 UI | 세 웹 앱의 동일 정적 자산 | UI 세부 사양은 앱별 설계서를 따릅니다. 공유 창 체크박스·패널 폭 등 공통 변경도 같은 소스로 반영. |
| 개인 데이터 | OS 앱 데이터 아래 `Portal01-Preview` 별도 프로필 | Chrome/Edge 등의 기존 데이터가 자동으로 나타나지 않습니다. |
| 앱 주소 | `portal01://workspace/portal01/` | /portal01 절대 경로를 대응. 허용 루트 밖 경로·심볼릭 링크 이탈·잘못된 Origin은 404/차단. |
| 외부 탐색 | 허용된 앱 주소 외 최상위 이동 차단 | 앱 창 안에서 외부 주소로 이동하지 않습니다. 새 창으로 여는 `http`·`https` 링크(사용자·비밀번호 포함 주소 제외)만 OS 기본 브라우저로 넘깁니다(2026-12-20 E04). |
| 새 창 | 앱이 직접 채우는 빈 창(`about:blank`/빈 주소, 창 이름 `_blank`·빈 이름·`wbs_<ID>`)과 Insight 데이터 상세 경로만 허용(2026-12-20 E04) | 앱 도구 `별도 창`, Write Studio 페이지 `새 탭`, PM WBS 대시보드 창이 열립니다. 새 창도 같은 sandbox·탐색·새 창 정책을 받습니다. 다른 앱 주소·다른 이름·`file:`·`mailto:` 등은 거부(웹은 팝업 차단 안내 표시). |
| 권한 요청 | 앱 출처(`portal01://workspace`)의 `fileSystem`·`clipboard-sanitized-write`만 허용, 나머지 거부(2026-12-20 E04) | OS 폴더 대화상자에서 사람이 고른 폴더에만 쓰기 권한이 생깁니다. 폴더 자동 백업·저장소 폴더 연결이 동작하며 재실행 후에도 저장된 폴더 권한을 다시 묻지 않습니다. 카메라·위치·알림·클립보드 읽기 등은 계속 거부. |
| 종료/재실행 | 플랫폼 기본 창 수명주기 | Mac은 창을 닫아도 앱이 유지될 수 있고, 활성화 시 창을 다시 엽니다. |
| 저장 전 창 닫기 | 화면이 저장되지 않은 변경을 알리면 OS 확인 대화상자 표시(2026-12-24) | `저장되지 않은 변경 내용이 있습니다.` 안내와 `계속 편집`(기본·Esc)·`저장하지 않고 닫기`. 계속 편집은 창과 내용을 유지하고, 닫기는 창을 닫습니다. 새로고침 등 화면을 떠나는 동작과 새 창에도 같은 규칙을 적용합니다. |

## 2. 보안·데이터 경계

renderer는 Node 통합을 끄고 sandbox/contextIsolation/webSecurity를 켭니다. file:// 로드나 webSecurity 해제를 기본으로 사용하지 않습니다. 허용된 사용자 정의 프로토콜의 파일을 읽어 응답합니다. renderer에 임의 fs/shell/SQL API를 노출하지 않습니다.

현재 작업 데이터의 기준은 Electron 프로필의 브라우저 저장소입니다. 로컬 SQLite·전용 Main 저장 서비스·OS 보안 키링·정식 HostBridge는 후속 단계입니다. 포털의 parent/opener 기반 앱 호환 구조를 유지하며 앱별 WebContentsView 격리는 아직 완료되지 않았습니다.

웹·설치형은 같은 Supabase 서비스를 사용할 수 있으나 각 환경의 세션·로컬 작업은 분리됩니다. 실제 인증/권한·네트워크·Origin 정책은 배포 환경에서 검증해야 합니다. 기존 자료는 현재의 JSON·폴더·클라우드 반영/불러오기 경로로 이전합니다.

## 3. 소스·패키징·배포

설치형 소스는 [desktop-preview/desktop](https://github.com/3hs3624/portal01/tree/desktop-preview/desktop)에 있습니다. 웹 브랜치에 desktop 디렉터리가 없는 경우에도 이 설계서를 유지합니다.

- `src/main.cjs`: 앱 프로토콜, BrowserWindow, 모든 web contents에 같은 탐색·새 창 정책 적용(`web-contents-created`), 세션 권한 처리기.
- `src/policy.cjs`: Origin·경로·실제 파일 검사, 새 창 판정(`windowOpenDecision`)·권한 판정(`permissionAllowed`).
- `scripts/stage.cjs`: 공개 런타임 HTML/CSS/JS/JSON 및 앱 폴더만 스테이징. SQL·작업 폴더·테스트·Git 정보 제외.
- `package.json`/lock: 고정된 의존성 해석과 Windows NSIS, Mac DMG/ZIP, Linux AppImage/deb 대상 구성.
- `npm run pack`: 현재 OS의 압축 해제된 앱. `dist`: 해당 설치 패키지 생성 명령. 설정 존재와 실제 정식 패키지 릴리스 완료를 구분.
- `scripts/archive.cjs`: 실행 권한·심볼릭 링크를 보존하는 개발 아카이브 생성.

운영 웹은 `gh-pages`, 설치형 개발 빌드는 `desktop-preview`로 구분합니다. 현재 GitHub Actions는 Ubuntu x64, Windows x64, Mac arm64/Intel x64에서 검사·Electron 스모크·unpacked 패키징·아카이브를 실행하고 7일간 artifact로 보관합니다. 실제 Releases에 자동 게시하지 않습니다. 서명/공증된 설치판·자동 업데이트는 아직 구현 완료 항목이 아닙니다.

## 4. 검증 범위

정책 테스트는 Origin·경로 이탈·심볼릭 링크를 검사합니다. 스모크는 실제 Electron 로그인 셸, 세 앱 HTML 제공, 프로필 저장소, 렌더러 보안 설정, 공통 목차 리사이저의 네이티브 마우스 드래그·폭 저장을 확인합니다. Linux CI의 `--no-sandbox` 예외는 격리된 테스트 실행에만 사용하며 제품 기본 실행 정책과 구분합니다.

웹의 공유/편집/엑셀 테스트가 통과했다고 전체 실제 단말의 인증·한글 IME·인쇄·WBS 창 실업무·파일 잠금·조건부 서식 왕복·강제 종료 복구·업데이트 검증을 완료한 것으로 기록하지 않습니다. 각 신규 검증 결과를 변경 이력에 명시해야 합니다.

2026-12-20 E01-2 부분 수행: [`desktop/e01-2/`](../../desktop/e01-2/README.md) 하네스로 Linux 설치형을 실제 실행해 로그인 흐름(시험용 서버), 작성·저장·완전 종료 후 재열기, 표, 한글 프로젝트명, Insight 상세 창, 목록 엑셀 다운로드를 확인했다. 점검 당시(main d05e726) 정책에서는 WBS 대시보드·앱 별도 창이 열리지 않고 폴더 선택 뒤 `fileSystem` 권한이 거부되었으며, PR #19 병합 후(7ab4d03) 재점검에서 세 항목 모두 통과했다. 저장 전 창 닫기는 여전히 확인 대화상자 없이 무시된다. Windows·Mac 실기기, 실제 Supabase(CORS), OS 한국어 입력기는 검증 범위에 포함하지 않았다. 결과: [실행 기록](executions/2026-12-20-e01-2.md).

## 5. 후속 설계 항목

HostBridge 분리, 네이티브 파일/SQLite 작업공간, 계정별 보안 키링, 개인/조직 오프라인 정책, 데이터 이전·복구, Windows 서명·Mac 공증, 안전한 업데이트와 마이그레이션, 실제 OS 단말 베타가 남아 있습니다. 이 항목들은 코드·검증이 추가될 때 현재 사양으로 이동합니다.

## 업무 회귀를 통과한 개발 패키징 (2026-11-16)

설치형 preview packaging의 `preview` job은 reusable business-regression의 `regression` job 성공에 의존합니다. 테스트/ci/재사용 workflow 변경도 개발판 검증을 실행합니다. fixture 웹 회귀와 네 OS의 기존 Electron 셸/정책/스모크·개발 아카이브를 각각 실행하며 전체 실제 사용자 인증/WBS·파일·IME 업무(E04)를 완료로 간주하지 않습니다. 배포 대상 SHA와 결과는 [E01 실행 기록](executions/2026-11-16-e01.md)에 기록합니다.

## 앱 내 사용자 안내 (2026-11-26)

포털의 매뉴얼 메뉴에서 이 앱의 사용법을 검색/분류하고 단계별 절차·예외를 확인합니다. 사용자 안내 원문은 manual-content.json, 사본은 docs/manual/README.md입니다. 매뉴얼 조회는 앱/공유/관리 권한을 바꾸지 않습니다. 설치형도 같은 정적 자산을 포함하며 실제 OS 업무 검증 완료와 패키징 검증을 구분합니다.

설치형 smoke는 매뉴얼 JS/CSS/JSON의 protocol 응답과 읽기 전용 fixture의 Excel 안내 본문 렌더링·검색·메뉴 DOM순서를 추가 검증합니다. 실제 로그인이나 업무 편집을 수행하지 않습니다.

## 차트·일정 위젯 (2026-12-10)

동일한portable-widgets JS/CSS와본문데이터원형을웹/설치형에포함합니다. 설치형smoke의protocol자산검사에두파일을추가합니다. fixture브라우저편집/PNG저장과OS별전체인증/파일업무검수는구분하며실제OS결과는실행이력에남깁니다.


## 2026-12-10 Claude 캡처 비교: 위젯 데이터 탭과 표시·작업 메뉴

웹과 Electron은 동일한 portable-widgets.js/CSS를 사용한다. 데이터 탭·기준선·표시 설정·작업 메뉴를 공통 반영한다. PNG 클립보드는 OS/권한 의존이며 실패 시 PNG 저장을 안내한다. 이번 로컬 Chromium fixture 검증은 설치 파일의 실제 단말 검증을 대신하지 않는다.

2026-12-10 메뉴 위치 보완: 우클릭 좌표 또는 메뉴 버튼 아래를 기준으로 현재 편집창과 화면의 교집합 안에 메뉴를 배치한다. 메뉴가 높으면 내부 세로 스크롤을 제공하고 외부 휠 스크롤·스크롤바 클릭/창 크기 변경 시 닫는다. 메뉴 포커스는 preventScroll로 이동해 문서가 갑자기 움직이지 않는다. 브라우저 fixture에서 메뉴의 상하 경계가 편집창 안에 있는지 검증한다.

2026-12-10 시각 검증 보완: 막대 차트의 가로축 범주 라벨은 각 계열 막대 그룹의 중심에 맞춰 배치한다. 꺾은선의 날짜 간격 비례 배치는 유지한다. 합성2계열 fixture에서 첫 날짜 라벨과 막대 그룹 중심의 좌표 오차가1 SVG 단위 미만인지 검증한다.

## 외부 복구본 파일 (2026-12-13, E02 시제품)

설치형도 같은 Write Studio 웹 자산을 사용하므로 저장소의 `외부 복구본 · 브라우저 밖 보관` 영역이 표시됩니다. 다만 설치형 profile 간 복원, 네이티브 파일 저장 대화상자, `crypto.subtle` 가용성은 이번 작업에서 실행하지 않아 미검증입니다. profile 복원과 `crypto.subtle`은 2026-12-15 아래 절에서 검증했습니다. 설치형 HostBridge·SQLite 기반 백업은 E04/E08 범위입니다.

## 새 설치형 profile 복원 검증 (2026-12-15, E02 완성)

- `desktop/scripts/recovery-check.cjs`(시험 전용, 패키지 미포함): 스테이징된 `recovery-package.js`로 fixture 작업공간(`tests/fixtures/recovery_workspaces.json`, Write Studio·Insight BI)의 복구본을 만듭니다. 그다음 빈 임시 `userData` profile 하나로 Electron을 두 번 실행합니다.
  - `restore` 단계(`scripts/recovery-smoke.cjs`): 앱 iframe에서 실제 저장소 대화상자의 `복구본에서 복원` 입력으로 변조 파일 거부(현재 작업 불변)와 정상 파일 검사→비교→적용을 수행합니다. 그 뒤 ID·문서·폴더·대시보드·데이터 연결을 semantic 비교합니다.
  - `reopen` 단계: 같은 profile로 앱을 다시 실행해 복원한 작업이 남아 있는지 확인합니다.
  - 결과는 `desktop/recovery-report-<phase>.json`(gitignore)에 남깁니다. 시험이 끝나면 임시 profile을 지웁니다.
- 실행: `npm run stage && npm run recovery`(Linux CI는 `xvfb-run -a`와 `PORTAL01_NO_SANDBOX=1`). `.github/workflows/desktop-preview.yml`의 4 OS 매트릭스에 Linux·Windows/Mac 단계를 추가했습니다. 보고서는 기존 artifact에 함께 올립니다.
- 시험은 로그인 셸의 실제 인증을 쓰지 않습니다. 브라우저 fixture와 같은 부모 플래그(`__portalAuthenticated`, fixture 계정 ID)만 설정합니다. PM은 프로젝트 팝업 창 흐름 때문에 브라우저 시험(`tests/pm_bi_recovery.py`)으로만 검증합니다.
- (2026-12-20 E04에서 아래 정책을 바꿨습니다. 현재 동작은 아래 `설치형 창·폴더 권한` 절을 따릅니다.) 설치형은 `setPermissionRequestHandler`로 권한 요청을 기본 거부했습니다. 2026-12-15 검증에서 Linux Electron 43(xvfb·xdotool로 GTK 폴더 대화상자 조작)으로 실측한 결과, 폴더를 고르면 `fileSystem` 쓰기 권한 요청이 거부되어 폴더가 저장되지 않았고 화면에는 사실과 다른 `폴더 선택을 취소했습니다.`가 표시됐습니다(권한을 허용하도록 바꾼 시험 실행에서는 선택→켜기→첫 파일 쓰기·검사가 동작). 정책을 유지하고, 설치형(`portal01:` 출처)에서는 외부 자동 백업 영역을 미지원(`data-recovery-auto=unsupported`)으로 표시해 폴더 선택·켜기 버튼을 두지 않습니다. `recovery-smoke.cjs` restore 단계가 4 OS에서 이 표시를 확인합니다. 설치형에서는 `복구본 파일 만들기`로 직접 보관합니다. 설치형 전용 백업(HostBridge·SQLite)은 E04/E08 범위입니다.
- 같은 권한 정책 때문에 저장소의 로컬·OneDrive·Google Drive 폴더 연결도 설치형에서는 같은 방식으로 거부될 것으로 보이며(E02 범위 밖, 미검증), 설치형 HostBridge 단계에서 다룹니다.

## 설치형 창·폴더 권한 (2026-12-20, E04 1차)

근거: E01-2 점검과 E02 검증에서 설치형은 `window.open('')`/`about:blank` 창과 모든 권한 요청을 거부해 PM WBS 대시보드·앱 도구 `별도 창`·Write Studio `새 탭`이 열리지 않고, 폴더 자동 백업·저장소 폴더 연결이 막혔습니다.

- 새 창 판정(`policy.cjs` `windowOpenDecision`)
  - `blank`: 주소가 비었거나 `about:blank`이고 창 이름이 빈 이름·`_blank`·`wbs_<영문·숫자·_·- 1~80자>`일 때 허용. 앱이 그 창을 직접 채웁니다(별도 창은 `location.replace`로 `?appWindow=<앱>` 셸 주소, 새 탭은 페이지 주소, WBS는 `document.write`로 대시보드). 창 크기는 페이지의 창 기능 문자열을 따르고 최소 640×480.
  - `detail`: Insight `apps/insight/data-detail.html`만 허용(기존 그대로, 1200×850).
  - `external`: `http`·`https`(사용자·비밀번호 없는 주소)는 `shell.openExternal`로 OS 기본 브라우저에 넘기고 앱 창은 만들지 않습니다.
  - 그 밖(다른 앱 주소, 다른 창 이름, `file:`·`mailto:`·`javascript:` 등)은 거부. 웹 코드는 기존 팝업 차단 안내를 표시합니다.
- 모든 web contents(주 창·새 창·상세 창)에 같은 정책을 `app.on('web-contents-created')`에서 적용합니다. 새 창도 Node 통합 끔·sandbox·contextIsolation·webSecurity가 켜지고, 최상위 이동은 앱 주소로만 가능하며, 새 창에서 다시 여는 창도 같은 판정을 받습니다.
- 권한 판정(`permissionAllowed`): 요청 출처가 앱 주소일 때 `fileSystem`(File System Access 폴더·파일 읽기/쓰기)과 `clipboard-sanitized-write`(텍스트 복사)만 허용합니다. 요청 처리기와 확인 처리기(`setPermissionCheckHandler`) 모두 같은 판정을 써서, 앱을 다시 실행해도 저장해 둔 폴더 핸들의 권한 확인이 `granted`가 됩니다. 폴더 핸들은 사람이 OS 대화상자에서 고른 폴더에서만 생깁니다. Chromium의 민감 경로 차단은 그대로입니다.
- 웹 코드: `storage-flow.js`의 설치형 미지원 분기(`desktopShell`)를 없앴습니다. 설치형도 `외부 자동 백업 · 기본 꺼짐` 영역에 폴더 선택·켜기 버튼을 표시합니다. 폴더 연결 미지원 문구는 `PC용 Chrome·Edge 또는 설치형`으로 바꿨습니다.
- 검증(시험 전용 스크립트, 패키지 미포함, fixture 계정·데이터)
  - `npm test`: 새 창·권한 판정 단위 시험.
  - `scripts/window-smoke.cjs`(4 OS CI): PM 프로젝트 등록 → WBS 창 열림·대시보드 채움·sandbox, 같은 프로젝트 재열기 시 창 재사용, WBS 창에서 다른 창 거부, 셸 `별도 창` 버튼 → `?appWindow=projects#projects` 새 창(opener 없음), https 링크 OS 브라우저 전달(시험에서는 기록만), `mailto:`·다른 앱 주소·다른 창 이름 거부. 결과 `window-report.json`.
  - `scripts/folder-smoke.cjs`(Linux CI, xvfb·xdotool로 GTK 폴더 대화상자 조작): Write Studio 저장소 → 백업·복구 목록 → `백업 폴더 선택` → OS 대화상자에서 임시 폴더 선택 → `자동 백업 켜기` → 그 폴더에 복구본 파일 1개가 생기고 쓰기 후 검사 통과.
  - `scripts/recovery-smoke.cjs` restore 단계는 이제 미지원 표시 대신 `data-recovery-auto=off`와 `백업 폴더 선택` 버튼을 확인합니다.
- 남은 범위: Windows·Mac의 실제 OS 폴더 대화상자 조작(자동화 불가, 실기기 확인 필요), 실제 계정 로그인 후 WBS 업무 흐름(Excel 왕복·저장), HostBridge·앱별 WebContentsView 격리, SQLite(E08)는 이번 범위가 아닙니다.

## 저장 전 창 닫기 확인 (2026-12-24)

Electron은 화면이 `beforeunload`로 닫기를 막으면 안내 없이 닫기를 취소해 앱이 멈춘 것처럼 보였습니다(E01-2 C6). `src/main.cjs`의 `will-prevent-unload` 처리기가 확인 대화상자를 띄우고 사용자의 선택을 따릅니다. 검증: `scripts/window-smoke.cjs`에서 대화상자 응답을 모의해 두 선택을 확인합니다. 실제 OS 대화상자 모양과 Windows·Mac 실기기 조작은 미검증입니다.
