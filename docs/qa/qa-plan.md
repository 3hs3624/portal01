# portal01 QA 계획서 v0.1 (산출물 표준화 관점)

- 작성일: 2026-12-14 (KST)
- 대상: GitHub `3hs3624/portal01` `main` @ `a9f5893` (PR #9 병합본)
- 상태: 초안 (승인 대기)
- 작성 근거: 저장소 파일, GitHub Actions 실행 이력, 본 세션의 로컬 실행 결과. 추정치는 "추정"으로 표기한다.

---

## 1. 목적과 QA 원칙

이 계획의 목표는 **누가 소스를 가져가도 같은 표준·같은 절차로 빌드·검증·인수할 수 있는 상태**를 만드는 것이다. 개별 결함 발견보다 아래 세 가지를 우선한다.

1. **재현성**: 환경·도구 버전·실행 명령이 저장소 안에 고정되어 있고, 문서의 명령과 CI의 명령이 같다.
2. **추적성**: 명세(PTL-xx-ATyy) → 테스트 파일 → CI 묶음 → 실행 보고서가 기계적으로 연결된다.
3. **증거 기반 판정**: "통과"는 동일 커밋의 보고서(`report.json`)로만 주장하고, 실행하지 못한 범위는 "미검증"으로 남긴다 (AGENTS.md 0.6).

## 2. 현황 진단 (확인한 사실)

### 2.1 시스템 구성

| 계층 | 구성 | 근거 |
|---|---|---|
| 웹 프런트 | 빌드 없는 정적 HTML/JS(Vanilla). 포털·관리·매뉴얼 + 3개 앱 | 루트 `*.js`, `apps/markdown`(Write Studio), `apps/projects`(Project Management), `apps/insight`(Insight BI) |
| 백엔드 | Supabase: Auth(OTP), PostgreSQL + RLS, Edge Function 3종 | `supabase/migrations` 6건, 루트 `portal-*.sql` 8건, `supabase/functions/portal-user-invite·user-delete·project-assets` |
| 메타데이터 엔진 | BI·PM 정의 JSON과 패키지 변경관리(M0~M5 진행) | `metadata/`, `metadata-registry.js`, `scripts/build_metadata.py` |
| 설치형 | Electron 프로토타입(개발판, 서명·자동 업데이트 없음) | `desktop/`, `desktop-preview` 브랜치, `desktop-preview.yml` |
| 배포 | `gh-pages` 브랜치 → 품질 관문 통과 산출물만 GitHub Pages 배포, 검증 산출물 복구 워크플로 | `quality-gate.yml`, `restore-web-release.yml` |

### 2.2 기존 품질 장치 (강점)

- **회귀 관문**: `scripts/regression.py`가 6개 묶음(unit·sql·browser-storage·browser-sharing·browser-excel·browser-editor) **36개 명령**을 실행하고, 커밋 SHA가 박힌 `report.json`을 남긴다. `release-ready`는 6개 보고서가 모두 같은 커밋·전 케이스 통과일 때만 배포 산출물을 만든다.
- **문서 계약 검사**: `check_design_docs.py`(코드 변경 시 설계서 동반 갱신 강제), `design_inventory.py --check`(UI 인벤토리), `spec_catalog.py --check`(컬럼·RPC·코드 부록), `sync_manual.py --check`(매뉴얼 사본).
- **SQL 격리 시험**: PGlite(`ci/package.json`에 0.5.14 고정)로 실제 PostgreSQL 문법·RLS를 로컬에서 검증.
- **산출물 체계**: `docs/deliverables` 5폴더 17문서, 명세 PTL-01~08에 인수 시나리오 **39건**.
- 최근 CI: `a9f5893`의 Quality gate·Design documentation·Restore 모두 성공(2026-12-14).

### 2.3 본 세션 기준선 실행 결과 (Python 3.13 / Node 22, 로컬)

| 대상 | 결과 |
|---|---|
| CI 회귀 6묶음 36명령 | **36/36 통과** |
| CI에 포함되지 않은 테스트 26개 | 23 통과, **1 실패**(`write_studio_hierarchy.py`, 2회 연속), **1 불안정**(`auth_links.py`, 7회 중 3회 실패), **1 실행 불가**(`workspace_sql.py`, `pglast` 미설치) |

### 2.4 표준화 관점 갭 (발견 사항)

| ID | 발견 | 영향 | 근거 |
|---|---|---|---|
| F-01 | `tests/` 59개 파일 중 **26개가 어떤 CI 묶음에도 없다**. 이 중 보안 관련(`user_invite_handler.mjs`, `user_delete_handler.mjs`, `user_invite_sql.mjs`, `admin_deletion_sql.mjs`, `project_assets_handler.mjs`, `portal_sso.py`, `auth_links.py`)이 포함된다 | 인증·관리자·Edge Function 회귀가 배포 관문을 거치지 않음 | `scripts/regression.py` SUITES와 `tests/` 대조 |
| F-02 | CI 밖 테스트는 방치로 이미 깨지기 시작함: `write_studio_hierarchy.py`가 `select[aria-label="보기 종류"]` 비가시로 시간 초과 | "테스트 존재 = 품질 보장" 오인 | 로컬 실행 로그 |
| F-03 | `auth_links.py` 불안정: `wait_for_function` 문자열 평가가 페이지 CSP(`script-src 'self'`)에 막혀 간헐 실패 | 불안정 테스트를 CI에 넣으면 관문 신뢰도 하락 | 실패 로그의 EvalError |
| F-04 | 브라우저 실행 파일 해석이 이원화: CI 묶음은 `CHROMIUM_BIN`을 쓰고, CI 밖 테스트 다수는 `/usr/bin/chromium` 고정 | 환경마다 실행 결과가 달라짐 | `grep /usr/bin/chromium tests/*.py` 19개 |
| F-05 | 테스트 의존성 미고정: `workspace_sql.py`의 `pglast`가 `ci/requirements.txt`에 없음 | 재현 불가 | `ci/requirements.txt` |
| F-06 | 런타임 버전 고정 파일 없음(`.python-version`, `.nvmrc`). CI는 Python 3.12·Node 24로 워크플로 안에만 고정 | 개발자 로컬과 CI 차이 | 루트 파일 목록 |
| F-07 | 루트 `.gitignore`, `LICENSE`, `.env.example` 없음. Edge Function은 `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PORTAL_ORIGIN`을 요구 | 산출물(`work/`) 오커밋, 재사용 조건 불명, 배포 변수 누락 위험 (공통 원칙 0.5) | 루트 목록, `supabase/functions/*/index.ts` |
| F-08 | `AGENTS.md`에 공통 원칙 0.6이 가리키는 "검증" 절이 없다. 검증 명령이 `handoff.md`·`docs/design/README.md`·워크플로에 흩어져 있고 서로 다르다(예: `handoff.md`의 PGlite 경로 `work/sql-check` vs CI `ci/node_modules`, 명령 일부만 나열) | 다음 작업자가 무엇을 돌려야 완료인지 모름 | 해당 문서 대조 |
| F-09 | 현재 회귀 기준선(36명령)이 문서에 기록되어 있지 않다. 실행 이력의 E01 "6 suite·24개 명령"은 당시 정의(`ebf6d3a`) 기준의 실제 실행 결과이므로 그대로 보존해야 하며, 현재 기준선은 날짜를 붙인 새 항목으로 추가해야 한다. 설계서 README 기준일도 2026-11-13에 머물러 있다 | 현재 검증 범위를 문서만으로 알 수 없음 | `execution-history.md`, `executions/2026-11-16-e01.md`, `docs/design/README.md` |
| F-10 | 인수 시나리오 ID 형식 혼재(`PTL-06-AT05` vs `PTL-06-AT-M4a`)이고, AT → 테스트 파일 매핑이 기계 판독 가능한 형태로 없다 | 명세 대비 커버리지 산출 불가 | `docs/deliverables/02_명세/*.md` |
| F-11 | `auth-config.json`의 Supabase publishable key는 공개 전제 값이므로 보안 통제는 전적으로 RLS·Edge Function 권한 검사에 의존 | RLS 회귀가 곧 보안 회귀 | `auth-config.json`, SQL 파일 |
| F-12 | 설치형 자동 테스트는 `desktop/tests/policy.test.cjs` 1개 + smoke. 실제 로그인→WBS→Excel→재실행 업무 검증(E04)은 미완료로 기록됨 | 설치형 품질 미보증 | `desktop/`, `execution-history.md` |

## 3. QA 범위

### 3.1 포함

| 영역 | 명세 | 주요 품질 특성 |
|---|---|---|
| 인증·권한·사용자 관리 | PTL-01 | 보안, 정확성 |
| 자동저장·저장소 연결 | PTL-02 | 데이터 무결성 |
| 충돌 비교·백업·복구 | PTL-03 | 데이터 무결성, 복구성 |
| 항목 공유·공동 작업 | PTL-04 | 보안(권한 경계), 동시성 |
| Write Studio 문서·표·DB | PTL-05 | 기능, 사용성, 접근성(키보드) |
| Project Management WBS·Excel | PTL-06 | 계산 정확성, 파일 왕복 보존 |
| Insight BI 데이터·대시보드·메타데이터 패키지 | PTL-07 | 정확성, 참조 무결성, 변경관리 |
| 설치형·릴리스 관문 | PTL-08 | 배포 안전성, 이식성 |
| 산출물 표준 (문서·추적·재현) | 전 범위 | 일관성, 재현성 |

### 3.2 제외 (본 계획 기간)

- 운영 Supabase 프로젝트 대상 시험, 실사용자 데이터·메일 발송(문서 원칙상 금지).
- 정식 서명·공증·자동 업데이트(E09), 설치형 SQLite(E08): 미구현이라 인수 대상 아님. 계획 단계 기능을 현재 사양으로 판정하지 않는다.
- 부하·성능 실측: E07 측정 기준이 정해진 뒤 별도 계획.

## 4. 표준 체계 (QA가 만들고 유지할 표준 산출물)

| 표준 ID | 산출물 | 내용 | 위치(제안) |
|---|---|---|---|
| STD-01 | 검증 표준 절 | 로컬·CI 공통 단일 명령 목록(회귀 6묶음 + 문서 계약 4종 + 설치형). `AGENTS.md`에 "검증" 절로 두고 다른 문서는 링크만 | `AGENTS.md` |
| STD-02 | 환경 표준 | Python 3.12·Node 24 고정 파일, `ci/requirements.txt`에 테스트 전 의존성, 브라우저는 `CHROMIUM_BIN` 단일 규칙(미지정 시 Playwright 기본 경로) | `.python-version`, `.nvmrc`, `ci/` |
| STD-03 | 테스트 등록 표준 | `tests/`의 모든 파일은 ① CI 묶음 등록 ② `quarantine` 목록(사유·담당·기한) 중 하나에 반드시 속함. 미등록 파일은 CI가 실패 처리 | `scripts/regression.py` + 검사 |
| STD-04 | 추적표 | `PTL-xx-ATyy` ↔ 테스트 파일·케이스 ↔ 묶음. ID 형식 정규식 `PTL-\d{2}-AT\d{2}[a-z]?` 통일 | `docs/qa/traceability.json`(+ 생성 md) |
| STD-05 | 테스트 결과 보고 표준 | 기존 `report.json`(schema 1)을 원본으로 하고, 릴리스별 요약(커밋·환경·통과/실패/미검증·격리 목록) 생성 | `docs/qa/reports/<날짜>-<sha>.md` |
| STD-06 | 결함 기록 표준 | GitHub Issue 템플릿: 재현 커밋, 명세 ID, 환경, 기대/실제, 심각도(S1 자료손실·보안 / S2 기능 불가 / S3 우회 가능 / S4 표시) | `.github/ISSUE_TEMPLATE/` |
| STD-07 | 저장소 위생 표준 | `.gitignore`(work/·node_modules·report), `.env.example`(Edge Function 변수 이름만), `LICENSE` 결정 | 루트 |
| STD-08 | 문서 정합성 점검 | 현재 기준선 수치를 회귀 정의에서 생성하거나 검사로 대조. 과거 실행 기록의 수치는 고치지 않고 날짜별 새 항목을 추가 | `scripts/` 검사 추가 |

## 5. 테스트 전략 (레벨별)

| 레벨 | 대상 | 방법·도구 | 현재 | 목표 |
|---|---|---|---|---|
| L0 정적·문서 계약 | 설계서·인벤토리·명세 카탈로그·매뉴얼 | 기존 4종 검사 + STD-03/04/08 검사 | CI 포함 | 추적표·미등록 테스트 검사 추가 |
| L1 단위 | 저장 모델, 비교, 메타데이터, 복구 패키지 | Node `*.cjs` | unit 묶음 12건 | 유지, 변경 시 동반 추가 |
| L2 DB·RLS | 관계형 저장, 공유, 초대·삭제 RPC, 작업공간 용량 | PGlite `*.mjs`, `pglast` 구문 검사 | sql 묶음 3건 | 초대·삭제·작업공간 SQL 3건 편입 |
| L3 서버 함수 | Edge Function 3종(권한·Origin·멱등·자격증명 비노출) | handler 단위 시험 `*_handler.mjs` | CI 밖 | `server` 묶음 신설 |
| L4 브라우저 E2E | 3개 앱 핵심 흐름, 공유, 저장 피드백 | Playwright(Python) + 로컬 정적 서버 | browser 4묶음 15건 | CI 밖 UI 시험 편입(안정화 후) |
| L5 파일 왕복 | WBS Excel 수식·서식 보존, BI 데이터 교체 | `projects_excel.py --format-fixture`, openpyxl | 포함 | 의미 검증 확대(E05) |
| L6 설치형 | 정책·stage·smoke·패키징 4 OS | `desktop` npm test, Electron smoke | 개발판 | 업무 수직 시나리오(E04)는 구현 후 |
| L7 비기능 | 보안(RLS·CSP·토큰 비노출), 접근성(키보드·포커스), 반응형 | 기존 테스트 활용 + 체크리스트 | 부분 | 체크리스트 표준화 |
| L8 인수 | PTL 39개 인수 시나리오 | 추적표 기반 자동 + 수동 확인표 | 매핑 없음 | 커버리지 수치화 |

**판정 규칙**: 자동 시험 결과는 동일 커밋의 `report.json`, 수동 확인은 확인자·일시·커밋을 남긴 확인표로만 인정한다. 사용자 실계정·실단말 검증이 없으면 "미검증"으로 둔다.

## 6. 우선순위와 단계 계획

공수는 1인 + AI 기준 **추정**이다.

| 단계 | 우선 | 작업 | 완료 기준 | 추정 |
|---|---|---|---|---|
| Q0 표준 기반 | P0 | STD-01 검증 절, STD-02 환경 고정, STD-07 저장소 위생, F-09 현재 기준선 날짜별 추가(과거 E01 기록 보존) | 새 클론에서 문서의 명령만으로 36명령 재현 통과 | 1~2일 |
| Q1 미등록 테스트 정리 | P0 | 통과 23건 CI 편입(보안·서버 우선 `server`·`sql` 묶음), F-02 수정 또는 격리, F-03 불안정 원인 제거, F-05 의존성 고정, STD-03 검사 | `tests/` 미등록 0건, 격리 목록에 사유·기한, CI 녹색 | 2~3일 |
| Q2 추적성 | P1 | PTL AT ID 정규화(F-10), STD-04 추적표·생성 스크립트, 커버리지 보고 | 39개 AT 각각 "자동/수동/미검증" 분류 | 2~3일 |
| Q3 보고·결함 표준 | P1 | STD-05 릴리스 QA 보고서, STD-06 Issue 템플릿, STD-08 정합성 검사 | 다음 릴리스부터 보고서 자동 생성 | 1~2일 |
| Q4 커버리지 확대 | P2 | 미검증 AT 시험 추가, 비기능 체크리스트, E02·E05 연계 | 자동 커버리지 목표치(합의 후 확정) 달성 | 개선 계획 E02~E07과 연동 |

## 7. 리스크

| ID | 리스크 | 가능성 | 영향 | 대응 |
|---|---|---|---|---|
| R-01 | 인증·관리자·Edge Function 회귀가 관문 없이 배포됨(F-01) | 중 | 높음 | Q1에서 최우선 편입 |
| R-02 | RLS 정책 변경이 권한 상승·데이터 노출로 이어짐(F-11) | 중 | 높음 | L2 RLS 시험을 PR 필수 관문으로 유지, 역할별 거부 케이스 필수 |
| R-03 | 자동저장·충돌·복구 결함으로 사용자 자료 손실 | 낮음~중 | 높음 | PTL-02·03 AT 전부 자동화, 실패 주입 시험 유지 |
| R-04 | 불안정 테스트로 관문 신뢰 하락·재실행 관행 | 중 | 중 | 격리 목록·기한, 불안정 판정 기준(10회 중 1회 이상 실패) |
| R-05 | 문서와 실제 동작 불일치로 재구현·인수 오판 | 중 | 중 | STD-01·08, 수치는 생성/검사 |
| R-06 | 로컬·CI 환경 차이로 "내 PC에서는 통과" | 중 | 중 | STD-02 버전 고정 |
| R-07 | 설치형 실제 업무 미검증 상태에서 배포 기대 | 중 | 중 | PTL-08 범위 문구 유지, E04 전 인수 제외 |
| R-08 | Excel 원형 보존이 개수 검사에 머물러 수식·서식 의미 손상 미탐 | 중 | 중 | E05 연계 의미 비교 |
| R-09 | 1인 운영으로 리뷰 공백 | 높음 | 중 | AI 리뷰 + 체크리스트, 관문 자동화로 보완 |

## 8. 테스트 케이스 개요

ID 규칙: `QA-<PTL번호>-<번호>`, 연결 AT 표기. "현행"은 이미 존재하는 테스트 파일.

### PTL-01 인증·권한·사용자 관리
| ID | 케이스 | AT | 현행 근거 |
|---|---|---|---|
| QA-01-01 | 앱 read 권한 사용자만 해당 앱 진입, 미인증 직접 URL 차단 | AT01 | `workspace_ui.py`(CI 밖) |
| QA-01-02 | 미등록 이메일 OTP 요청 시 계정 자동 생성 없음 | AT02 | `auth_links.py`(`create_user` false 단언, CI 밖·불안정) |
| QA-01-03 | read 전용 사용자의 서버 쓰기 거부 | AT03 | SQL 시험 |
| QA-01-04 | 계정 전환 시 이전 계정 로컬 사본 비노출 | AT04 | 확인 필요 |
| QA-01-05 | 초대: 비관리자·외부 Origin·중복·메일 실패 처리 | - | `user_invite_handler.mjs` |
| QA-01-06 | 삭제: 마지막 관리자 보호, 자기 삭제 금지, 감사 기록 | - | `admin_deletion_sql.mjs`, `user_delete_handler.mjs` |
| QA-01-07 | 동일 브라우저 SSO·로그아웃 전파·만료 세션 거부 | - | `portal_sso.py`, `auth_links.py`(불안정) |

### PTL-02 자동저장·저장소
| ID | 케이스 | AT | 현행 근거 |
|---|---|---|---|
| QA-02-01 | 저장 성공 시 상태 표시·dirty 해제 | AT01 | `storage_feedback.py` |
| QA-02-02 | IndexedDB 쓰기 실패 시 입력 유지·실패 표시 | AT02 | `storage_feedback.py` |
| QA-02-03 | generation N 응답이 N+1을 완료로 표시하지 않음 | AT03 | `write_studio_autosave.py`(CI 밖) |
| QA-02-04 | 폴더 선택 취소 시 데이터 불변 | AT04 | `write_studio_storage_flow.py` |
| QA-02-05 | 작업공간 100MB 한도 처리 | - | `cloud_workspace_limits.cjs`, `workspace_sql.py`(실행 불가) |

### PTL-03 충돌·백업·복구
| ID | 케이스 | AT | 현행 근거 |
|---|---|---|---|
| QA-03-01 | 양쪽 보관 시 ID·참조 재매핑 | AT01 | `storage_compare.cjs` |
| QA-03-02 | 비교 후 revision 변경 시 덮어쓰기 거부 | AT02 | `folder_storage_conflicts.cjs` |
| QA-03-03 | 백업 실패 시 교체 중단 | AT03 | 확인 필요 |
| QA-03-04 | 복구본 새 browser context 복원·손상/계정/버전/용량 거부 | AT04 | `recovery_package.cjs`, `write_studio_recovery.py` |

### PTL-04 공유
| ID | 케이스 | AT | 현행 근거 |
|---|---|---|---|
| QA-04-01 | 등록 사용자 검색·선택 | AT01 | `item_sharing_ui.py` |
| QA-04-02 | view 사용자 저장 거부 | AT02 | `item_sharing_sql.mjs` |
| QA-04-03 | edit + expected revision 최신일 때만 저장 | AT03 | `item_sharing_sql.mjs` |
| QA-04-04 | 회수 후 다음 요청 거부 | AT04 | `item_sharing_sql.mjs`, `shared_storage_flow.py` |

### PTL-05 Write Studio
| ID | 케이스 | AT | 현행 근거 |
|---|---|---|---|
| QA-05-01 | DB 새 페이지 제목 입력 1회 반영 | AT01 | `database_usability.py`(CI 밖) |
| QA-05-02 | 머리글 고정 축 드래그 제약 | AT02 | `table_axis_drag.py` |
| QA-05-03 | 드래그 중 Esc 원복 | AT03 | `table_axis_drag.py` |
| QA-05-04 | Markdown 전환 시 리치 핸들 숨김 | AT04 | `editor_view_transition.py` |
| QA-05-05 | 문서별 보기 옵션 유지 | AT05 | `document_view_options.py`(CI 밖) |
| QA-05-06 | 블록 계층(Tab/Shift+Tab, 순환 방지) | - | `write_studio_hierarchy.py`(**실패**) |

### PTL-06 Project Management
| ID | 케이스 | AT | 현행 근거 |
|---|---|---|---|
| QA-06-01 | 원본 workbook 왕복 시 시트·수식·서식 보존 | AT01 | `projects_excel.py` |
| QA-06-02 | 구조 변경 시 원형 보존 오인 방지 | AT02 | `projects_excel.py` |
| QA-06-03 | 샘플 유지/빈 WBS 시작 | AT03·04 | `projects_sample_choices.py`(CI 밖) |
| QA-06-04 | 상위 진척 ΣJ/ΣE·ΣL/ΣE 계산 | AT05 | `projects_metadata.py` |
| QA-06-05 | 메타데이터 기본 패키지 동일성(선택지·지연 기준·완료 임계) | AT-M4a | `projects_metadata.py` |

### PTL-07 Insight BI
| ID | 케이스 | AT | 현행 근거 |
|---|---|---|---|
| QA-07-01 | 오래된 상세 창 저장 거부 | AT01 | 확인 필요 |
| QA-07-02 | 참조 열 제거 교체 거부 | AT02 | `insight_metadata_engine.cjs` |
| QA-07-03 | 차트 원본 행·적용 필터 표시 | AT03 | `insight_extensions.cjs` |
| QA-07-04 | 공유 보드 범위·권한 표시 | AT04 | 확인 필요 |
| QA-07-05 | 열 이름 변경 시 ID 유지·참조 추종 | AT05 | `insight_metadata.py` |
| QA-07-06 | 지표 변경 일괄 반영 | AT06 | `insight_metadata.py` |
| QA-07-07 | 패키지 초안→검토→배포·되돌리기, 부적합 패키지 거부 | AT07·08 | `metadata_registry.cjs` |

### PTL-08 설치형·릴리스 관문
| ID | 케이스 | AT | 현행 근거 |
|---|---|---|---|
| QA-08-01 | 한 케이스 실패 시 release-ready·deploy 생략 | AT01 | `release_gate.py` |
| QA-08-02 | 자산 hash·source_sha 변조 거부 | AT02 | `release_gate.py` |
| QA-08-03 | 4 OS 개발판 smoke·패키징 | AT03 | `desktop-preview.yml` |
| QA-08-04 | 복구 워크플로 검증만 수행 | AT05 | `restore-web-release.yml` |
| QA-08-05 | 허용 외 새 창·권한 요청 거부 | - | `desktop/tests/policy.test.cjs` |

### 산출물 표준 (STD)
| ID | 케이스 | AT | 현행 근거 |
|---|---|---|---|
| QA-STD-01 | 새 클론 + 문서 명령만으로 전 회귀 재현 | - | Q0 |
| QA-STD-02 | `tests/` 미등록 파일 0건 | - | Q1 |
| QA-STD-03 | 모든 AT ID 형식 정규식 일치·추적표 누락 0 | - | Q2 |
| QA-STD-04 | 현재 기준선 문서 수치(묶음·명령 수)와 회귀 정의 일치(과거 실행 기록 제외) | - | Q3 |

"확인 필요"는 현행 테스트에서 직접 대응을 찾지 못한 항목으로, Q2 추적표 작성 때 확정한다.

## 9. 진입·종료 기준

- **진입**: 대상 커밋이 `main`에 병합, CI 녹색, 변경 범위의 명세(PTL) 식별.
- **종료(릴리스 판정)**: ① 6묶음(+ 신설 묶음) 동일 커밋 보고서 전 통과 ② S1·S2 미해결 결함 0 ③ 격리 테스트는 기한 내이며 해당 AT를 "미검증"으로 명시 ④ QA 보고서(STD-05) 발행 ⑤ 설계서·매뉴얼 동반 갱신 검사 통과.

## 10. 즉시 조치 후보 (승인 시 PR로 진행)

1. `AGENTS.md`에 "검증" 절 추가, `handoff.md` 명령을 그 절로 링크 (F-08).
2. 루트 `.gitignore`, `.env.example`, 런타임 버전 파일 추가 (F-06, F-07). `LICENSE`는 소유자 결정 필요.
3. CI 밖 통과 테스트 중 보안·서버 7건을 `server`/`sql` 묶음으로 편입 (F-01).
4. `write_studio_hierarchy.py` 실패 원인 확인(테스트 노후화 vs 기능 결함) (F-02).
5. `auth_links.py`의 문자열 `wait_for_function`을 함수 형태로 바꿔 CSP 충돌 제거 (F-03).
6. 테스트 브라우저 경로를 `CHROMIUM_BIN` 단일 규칙으로 통일, `pglast` 고정 (F-04, F-05).

## 11. 미검증 범위

- 운영 Supabase·실계정·메일·실단말(Windows/Mac) 업무 시험은 수행하지 않았다.
- GitHub Pages 실사이트 응답은 이 세션 네트워크에서 확인하지 않았다.
- 로컬 실행은 Python 3.13·Node 22이며 CI 기준(3.12·24)과 다르다. CI 결과는 Actions 이력으로 확인했다.
- 테스트 26개는 본 세션에서 Chromium 경로를 임시로 맞춘 뒤 실행한 결과다.
