# 기능 변경과 설계서 동기화

## 0. 공통 원칙 (모든 AI 에이전트·사람 공통)

이 절은 3hs3624 저장소 전체에 같은 문구로 들어간다. 바꿀 때는 모든 저장소에서 함께 바꾼다.

1. **이 파일(AGENTS.md)이 작업 규칙의 원본이다.** Codex 등 AGENTS.md를 읽는 에이전트는 이 파일을, Claude Code는 이 파일을 불러오는 `CLAUDE.md`를 읽는다. 규칙은 이 파일에만 쓰고 `CLAUDE.md`에는 불러오기 한 줄만 둔다.
2. **원본은 GitHub `3hs3624/portal01`의 `main`이다.** PC 로컬 폴더, 개인 메모리, 채팅 기록은 근거가 아니다. 작업 시작 시 `main` 최신본에서 출발하고, 끝나면 커밋·푸시해 저장소에 남긴다.
3. **소스·문서·설계 결정·작업 기록은 모두 이 저장소에 둔다.** 다음 작업자가 다른 모델이어도 저장소만 읽고 같은 결과를 이어갈 수 있어야 한다. 결정은 문서(ADR·결정 기록)로, 진행 상황은 작업 기록으로 남긴다.
4. **구글 드라이브(또는 노션)에 함께 올리라고 정한 문서는 계속 함께 올린다.** 저장소가 원본이고 드라이브·노션은 같은 내용의 사본이다.
5. **비밀값은 커밋하지 않는다.** 토큰·비밀번호·`.env`는 저장소 밖에 두고, 필요한 변수 이름만 `.env.example`에 적는다.
6. **완료 보고 전에 아래 "검증" 명령을 실행하고 결과를 남긴다.** 실행하지 못한 검증은 "미검증"으로 적는다.
7. **특정 모델 전용 기능에 결과가 의존하지 않게 한다.** Claude 서브에이전트·훅, Codex 전용 설정 등을 쓰더라도, 같은 결과를 내는 절차를 이 파일이나 `docs/`에 적어 둔다.
8. **도구·버전은 저장소에 고정된 것을 쓴다.** 잠금 파일(`package-lock.json`, `requirements.txt`, `pom.xml` 등)과 `Dockerfile`·`docker-compose.yml`을 기준으로 하며, 바꾸면 이유를 기록한다.

이 저장소의 기능·UI·UX 현재 사양은 `docs/design/README.md`에서 시작한다. 사용자의 요청에 따라 향후 기능을 추가·수정·삭제할 때 관련 설계서를 같은 작업/커밋에서 갱신한다.

## 반드시 갱신할 내용

- 화면 구성, 메뉴/버튼/입력·기본값·표시 문구, 레이아웃/반응형, 키보드·포인터·드래그 등 조작 방식.
- 정상 흐름뿐 아니라 로딩·빈 결과·입력 오류·저장 실패·취소·충돌·권한별 제한·재진입 상태.
- 저장 위치·데이터 형식·식별자·참조·권한·마이그레이션·호환성·복구 및 실제 배포/검증 범위.
- 동적으로 생성되는 메뉴·보기·카드·행 작업도 누락하지 않는다. 정적 HTML만 보고 완료로 판단하지 않는다.

## 변경 범위에 따른 문서

- Write Studio: `docs/design/write-studio.md`.
- Project Management 및 내장 WBS 대시보드: `docs/design/project-management.md`.
- Insight BI: `docs/design/insight-bi.md`.
- 인증/관리/저장소/공유/공통 화면: `docs/design/common.md` 및 영향을 받는 앱 문서.
- 설치형 실행/네이티브 저장/패키징/업데이트: `docs/design/desktop.md`.
- 항상 `docs/design/CHANGELOG.md`에 실제 변경·근거·검증 또는 미검증 범위를 추가한다.

`python scripts/design_inventory.py`로 UI·코드 인벤토리를 재생성하고 `--check`로 일치 여부를 확인한다. `python scripts/check_design_docs.py --base <기준 커밋> --head <변경 커밋>`로 갱신 누락을 확인한다. CI를 통과시키기 위한 날짜 변경만 하지 말고 실제 변경된 동작과 상태를 설명한다. 테스트/캐시 버전만 바뀐 경우 사용자 동작 변경을 만들어 기록하지 않는다.

구현 코드와 테스트가 근거다. 계획·추정·환경 의존 기능을 현재 완료 사양으로 쓰지 않는다. 문서에 실제 사용자 데이터·토큰·비밀 키를 넣지 않는다. 기존 상세 기술 문서가 충돌하면 함께 정정하고 링크한다.

웹과 설치형이 같은 기능 변경을 받으면 양쪽 브랜치의 설계서도 맞춘다. 문서 변경만으로 기존 사용자 데이터 변경, 이메일 발송, 권한 부여, 서버 재마이그레이션을 실행하지 않는다. 문서 확인에 필요한 검증만 수행한다.

## 재구현 설계 패키지

`docs/design/screen-design.md`, `functional-design.md`, `code-definition.md`, `table-definition.md`는 재구현 계약이다. 화면/기능/코드값·API·형식/DB 구조 변경 시 해당 계약도 같은 작업에서 갱신한다. `python scripts/spec_catalog.py`로 컬럼·RPC·코드/컨트롤 부록을 재생성하고 `--check`로 검증한다. 원형/DDL 제약과 요약이 다르면 원문을 확인해 정정한다. Google Drive 게시본 갱신을 요청받으면 문서 ID를 확인하여 해당 파일을 갱신하며 중복 파일을 임의 생성하지 않는다.

## Google Drive 문서 관리 위치

2026-11-13 사용자 지시에 따라 문서 관리 경로는 **내 드라이브 > ChatGPT > Portal**이다. 이전 Studio 폴더가 Portal로 이름 변경된 것을 확인했다. 앞으로 네 설계서와 정의 부록은 이 경로의 기존 파일을 ID로 확인해 갱신한다. 동명 폴더가 있으므로 ChatGPT 부모 경로까지 확인하고, 기존 문서/ZIP을 중복 생성하거나 Studio 폴더를 다시 만들지 않는다. 폴더명 변경으로 기존 문서 링크를 바꾸지 않는다.

## 개선 실행 이력

개선 작업은 `docs/design/execution-history.md`와 `executions/<날짜>-<계획ID>.md`에 계획 대비 구현·대상 커밋·실행 결과·배포/실패 검증·남은 범위를 남긴다. 검증 전 완료로 표시하지 않는다. Google Drive Portal의 기존 계획은 유지하고 상태/실행 기록 링크를 추가한다. 이후 실행은 기존 이력에 새 항목을 추가하며 이전 결과를 지우지 않는다.

## REA 형식 산출물 관리 (2026-11-18)

Drive `ChatGPT > Portal` 하위는 `01_계획`, `02_명세`, `03_설계(ADR)`, `04_작업기록`, `05_검토`로 관리한다. 기존 네 정의서는 `02_명세`, 기존 개발 계획은 `01_계획`, 실행 이력은 `04_작업기록`에 있으며 ID/링크를 유지한다. `docs/deliverables/README.md`, `manifest.json`, `drive-publication.json`으로 원문·역할·발행 ID를 대조한다. `scripts/build_deliverables.py`는 로컬 문서만 생성하며 Drive 갱신/배포를 하지 않는다. 이후 기능 변경 시 관련 PTL 명세와 네 정의서를 함께 갱신하고, 계획/이력은 과거 내용을 보존해 날짜별 변경을 추가한다. REA는 문서 구조 참고이며 REA 전용 기능·승인·일정을 Portal 요구로 옮기지 않는다.

## 사용자 매뉴얼 동기화

포털의 매뉴얼 위키 원문은 `manual-content.json`, 읽기용 사본은 `docs/manual/README.md`다. 사용자 동작·문구·절차·권한·제약을 바꾸면 관련 안내도 같은 작업에서 갱신한다. `python scripts/sync_manual.py`와 `--check`로 사본/ID/관련 문서 링크를 확인한다. `tests/manual_wiki.py`는 browser-editor 회귀 묶음에 포함된다. Google Drive 사용자 매뉴얼의 기존 발행ID/위치는 `docs/manual/drive-publication.json`에서 확인해 갱신하고 중복 생성하지 않는다. 설계서·인수 기준을 사용자 매뉴얼이나 실제 실행 결과와 혼동하지 않는다.

Google Drive에 새로 만들거나 갱신하는 매뉴얼·산출물은 회사 기준양식(A형)으로 만든 실제 Office 파일(docx·xlsx·pptx)로 올린다(2026-12-24 사용자 지시). Google 문서 형식으로 변환하지 않고 글꼴은 양식의 함초롬바탕을 유지한다. 양식은 Drive `체계 수립 > 90_기준양식`에 있으며, 원본은 수정하지 않고 복사해 쓴다. 문서번호·버전·파일명은 `체계 수립`의 COM-STD-001과 MTH-STD-101 부록 1을 따른다. 문서번호의 앞 코드는 `3HS-PTL`이고(2026-12-25 사용자 결정, 예: `3HS-PTL_ES801-01`) 파일명은 `<문서번호>_<문서명>_v<버전>`, 승인 전 버전은 v0.x다. 규칙에 맞는 번호가 없으면 비워 두고, 승인자는 비워도 된다. 발행한 파일 ID는 `docs/manual/drive-publication.json`과 `docs/deliverables/drive-publication.json`의 `office_files`에 있다. `Claude > Portal(Tool)`의 기존 Google 문서와 이전 버전은 `99_이전자료`에 보관하고 지우지 않는다. `ChatGPT > Portal`의 기존 문서는 옮기거나 지우지 않는다(2026-12-25 사용자 지시).

## 고객사 구축 키트

SQL 파일을 추가·수정하면 `customer-kit/install-order.json`(새 단계일 때)과 `scripts/spec_catalog.py`를 맞추고 `node scripts/build_install_check.mjs`로 `customer-kit/install-check.sql`을 다시 만든다. 새 서버 함수·접속 주소·공개 HTML을 추가하면 `scripts/build_customer_kit.py`가 고객사 값으로 바꾸는지 확인한다. Docker 설치형(`customer-kit/docker`, PC용은 `customer-kit/docker-pc`)은 같은 SQL과 서버 함수를 쓰므로 PostgreSQL 확장이나 Supabase 전용 기능을 새로 쓰지 않고, 바꾸면 `docker` 회귀 묶음을 실행한다. 고객사 설정과 백업은 커밋하지 않는다.

## 검증

코드 변경 후 실행하는 공통 명령입니다. 준비: `python -m pip install -r ci/requirements.txt`, `npm ci --prefix ci`, `CHROMIUM_BIN`에 Chromium 경로 지정.

- 회귀: `python scripts/regression.py --suite <이름>`. 이름은 unit, sql, browser-storage, browser-sharing, browser-excel, browser-editor, browser-portal, browser-studio, docker입니다. 새 테스트는 `scripts/regression.py`의 `SUITES`에 등록합니다.
- 문서: `python scripts/design_inventory.py --check`, `python scripts/spec_catalog.py --check`, `python scripts/sync_manual.py --check`, `python scripts/check_design_docs.py --base origin/main --head HEAD`.
- 구축 키트 SQL 검사(`sql` 묶음)는 PostgreSQL 서버 프로그램(`/usr/lib/postgresql/*/bin`)이 필요합니다.
- Docker 설치형 검사(`docker` 묶음)는 실행 중인 Docker Engine 25 이상, `openssl`, PowerShell(`pwsh` 또는 `PWSH_BIN`)이 필요합니다.
- 외부 라이브러리를 바꾸면 `ci/vendor/package.json`과 잠금 파일을 함께 바꾸고 `python scripts/vendor_audit.py`를 실행합니다.
- 설치형: `npm --prefix desktop ci`, `npm --prefix desktop test`, `npm --prefix desktop run stage` 후 `desktop/scripts/window-smoke.cjs`를 Electron으로 실행합니다.
