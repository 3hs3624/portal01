# E01-2 설치형 점검 하네스

설치형(Electron) 미리보기를 실제로 실행해 [E01-2 점검표](../../docs/design/executions/2026-12-20-e01-2.md)의 항목을 자동으로 수행하는 증거용 스크립트입니다. 패키지(`src/**`)에는 포함되지 않고 CI 관문에도 들어가지 않습니다.

## 무엇을 쓰고 무엇을 대신하는가

- 실제로 쓰는 것: `desktop/src/main.cjs`의 창·탐색·권한 정책, `portal01://` 프로토콜, `Portal01-Preview` 프로필, 스테이징된 세 앱 코드, 네이티브 폴더 선택·저장 대화상자(GTK, xdotool로 조작).
- 대신하는 것:
  - Supabase: `mock-main.cjs`가 `tqomsmhicrjsidhuxkcb.supabase.co` HTTPS 요청만 가로채 시험용 응답을 돌려줍니다. 실제 계정·메일·운영 데이터에 접근하지 않습니다. 그래서 로그인(B) 결과는 "모의 서버"로 표시하며 실제 서버의 CORS·인증은 검증하지 않습니다.
  - 한글 입력: `ime.cjs`가 Chrome DevTools `Input.imeSetComposition`/`insertText`로 2벌식 조합 단계를 재현합니다. 브라우저 쪽 조합 이벤트만 재현하며 Windows 한국어 IME·macOS 한국어 입력기 자체는 아닙니다(결과 "모의 조합").
  - 다운로드: 일부 단계는 `will-download`에서 저장 경로를 자동 지정합니다. 저장 대화상자의 기본 파일명은 별도로 스크린샷으로 확인합니다.

## 실행

Linux, Node.js, Xvfb, xdotool, ImageMagick(`import`), Playwright(전역 설치본, `require('playwright')`)가 필요합니다.

```sh
cd desktop
npm ci && npm run stage
node node_modules/electron/install.js   # node_modules/electron/dist가 없을 때만(설치 스크립트가 생략된 경우)
sh e01-2/run-all.sh        # 프로필·시험 폴더를 지우고 phase1→phase4 실행
```

결과는 `e01-2/out/results.json`, 스크린샷은 `e01-2/out/*.png`, 가로챈 Supabase 요청은 `e01-2/out/supabase-requests.log`에 남습니다(`out/`은 커밋하지 않음). `run-all.sh`는 `LANG=C.UTF-8`로 실행합니다. UTF-8이 아닌 로캘의 Linux Chromium은 한글 다운로드 파일명을 `download`로 바꾸므로, 로캘 없이 실행하면 D7 파일명 결과가 환경 때문에 달라집니다.

| 단계 | 항목 |
|---|---|
| phase1 | A1·A2·A3·A5, B1·B3·B2 (새 프로필) |
| phase2 | B5, C1·C2·C3·C5·C6, E1·E2·E3·E4·E5·E7 |
| phase3 | C4, D1·E8(등록), D2·D3·D4·D5, D7 다운로드 |
| phase3b | D6, D7 파일명, C7(폴더 선택 대화상자 → 권한) |
| phase4 | D1·E8(재실행 후), B6 |

`web-ime.cjs`는 같은 모의 조합 절차를 웹 Chromium에서 실행해 설치형과 비교하는 대조군이고, `web-download.cjs`는 다운로드 파일명 대조군입니다.
