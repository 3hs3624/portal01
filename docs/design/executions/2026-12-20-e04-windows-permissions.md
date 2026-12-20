# EX-20261220-E04 설치형 창·폴더 권한 보완 (E04 1차)

- 계획: [improvement-roadmap.md](../improvement-roadmap.md) E04 "설치형 핵심 업무를 먼저 완주" 중 창·권한 부분.
- 요청: 2026-12-20 사용자 요청("1~4 다 직접 해줘" 중 3번 E04 설치형 창·폴더 권한 보완).
- 근거: E01-2 점검표에서 설치형이 `window.open('')`/`about:blank` 창을 거부해 WBS 대시보드·`별도 창`이 막힐 것으로 예상, E02 독립 검증(2026-12-15)에서 권한 요청 전부 거부로 폴더 자동 백업이 막힌 것을 실측.

## 계획 대비 구현

| 계획 항목 | 이번 구현 | 상태 |
|---|---|---|
| 허용된 프로젝트 새 창만 열리게 | `windowOpenDecision`: 빈 창은 이름이 빈 이름·`_blank`·`wbs_<ID>`일 때만, Insight 상세 유지, http(s)는 OS 브라우저, 그 밖 거부. 모든 web contents에 같은 정책 | 구현·검증 |
| 폴더 저장 | `permissionAllowed`: 앱 출처의 `fileSystem`·`clipboard-sanitized-write`만 허용(요청·확인 처리기). `storage-flow.js` 설치형 미지원 분기 제거 | 구현·Linux 실제 대화상자 검증 |
| HostBridge 최소 계약, WBS opener 의존의 메시지 전환 | 하지 않음(기존 opener 구조 유지) | 남은 범위 |
| 4 OS 실제 업무(로그인→문서→WBS→Excel→폴더→재실행) | fixture 기반 창 시험은 4 OS CI, 폴더 시험은 Linux CI만 | 부분 |

## 변경 파일

- `desktop/src/policy.cjs`, `desktop/src/main.cjs`: 새 창·권한 정책.
- `desktop/tests/policy.test.cjs`: 판정 단위 시험 2건 추가.
- `desktop/scripts/window-smoke.cjs`(신규), `desktop/scripts/folder-smoke.cjs`(신규), `desktop/scripts/recovery-smoke.cjs`(설치형 자동 백업 제공 확인으로 변경).
- `.github/workflows/desktop-preview.yml`: 창 시험(4 OS), 폴더 시험(Linux, xdotool 설치) 단계.
- `storage-flow.js`, `folder-storage.js`(문구) 및 세 앱 HTML의 `?v=` 갱신.
- 문서: desktop·common·screen·code·project-management 설계, PTL-03·PTL-08, 매뉴얼(recovery·desktop), CHANGELOG, 로드맵, 이 기록.

## 실행 결과 (2026-12-20, 로컬 Linux, Electron 43.8.7, xvfb)

- `npm test`: 4건 통과(기존 2 + 새 창·권한 판정 2).
- `window-smoke.cjs`: PASS 3줄. 수정 전 `main.cjs`로 같은 시험을 돌리면 WBS 창이 생기지 않아 실패(시간 초과)하는 것을 확인.
  - PM 프로젝트 등록 → `wbs_<ID>` 창 열림·대시보드 채움·sandbox 설정 유지, 같은 프로젝트 재열기 시 창 1개 유지, WBS 창에서 다른 이름·다른 앱 주소·`file:` 창 거부.
  - 셸 `별도 창` → `portal01://workspace/portal01/?appWindow=projects#projects` 새 창, opener 없음, 로그인 셸 표시.
  - `https://example.com/e04` → OS 브라우저 전달 1건(시험에서는 기록), `mailto:`·다른 앱 주소·다른 이름 거부.
- `folder-smoke.cjs`: 4회 연속 PASS. GTK 폴더 대화상자에서 임시 폴더 선택 → `자동 백업 켜기` → `portal-markdown-<계정>-auto-recovery-<시각>Z.json` 1개 생성·검사 통과.
- 권한 재실행 확인(일회성 실험): 폴더 선택·쓰기 후 같은 profile로 앱을 다시 실행하면 저장한 핸들의 `queryPermission`이 `granted`, 추가 파일 쓰기 성공.
- `npm run recovery`(restore·reopen): 통과, restore 단계에서 자동 백업 영역 `off`·`백업 폴더 선택` 버튼 확인.

## 배포·CI

- 웹 배포 대상: `storage-flow.js`·`folder-storage.js` 문구와 설치형 분기 제거(웹 브라우저 동작은 동일). PR CI·병합·gh-pages 배포 결과는 아래 후속 행에 추가합니다.
- 설치형 4 OS: `desktop-preview.yml`은 `desktop-preview` 브랜치 push 또는 수동 실행에서 돕니다.
- 2026-12-20 결과: PR #19 CI(설계 문서, 품질 관문 6묶음·release-ready) 통과, `desktop-preview.yml` 수동 실행(Ubuntu·Windows·Mac arm64·Mac Intel)에서 창 시험·Linux 폴더 시험·복원 시험·패키징 통과(최종 run 50617867777, 0b2b911). 병합 7ab4d03, gh-pages fast-forward 후 품질 관문 run 50619892297의 deploy 성공. 배포 화면 직접 접속은 이 작업 환경 네트워크 제한으로 미확인.

## 남은 범위와 복구 경로

- Windows·Mac 실제 OS 폴더 대화상자 조작, 실제 계정 로그인 후 WBS 저장·Excel 왕복은 실기기 확인이 필요합니다(E01-2 점검표).
- HostBridge·앱별 WebContentsView 격리, SQLite(E08), 서명·업데이트(E09)는 이번 범위가 아닙니다.
- 되돌리기: 이 PR의 병합 커밋을 revert하면 설치형은 다시 빈 창·권한을 모두 거부하고, 자동 백업 영역은 `off` 화면이지만 폴더 권한이 거부됩니다(그 경우 2026-12-15 미지원 분기도 함께 되돌림).
