# 설계 변경 이력

| 일자(KST) | 변경·상태 | 영향 설계서 | 근거/검증 |
|---|---|---|---|
| 2026-12-15 | E02 완성: 외부 복구본 파일을 Project Management(프로젝트·이력·Excel 원본)·Insight BI(대시보드·연결 데이터)로 확장, 백업·복구 목록에 `외부 자동 백업 · 기본 꺼짐`(폴더·매일/매주·보관 3/7/14/30, 앱이 열려 있을 때만, 쓰기 후 검사, 변경 없으면 기존 파일 유지, 자체 파일만 정리, 권한 만료·실패 표시·상단 경고), 현재 작업 위치에 선택 저장소 표시, 설치형 새 profile 복원 시험 추가 | common, WS, PM, BI, desktop, screen(SC-C03a·C03b)/functional(FN-C04a·C04b)/code/table, manual(recovery), PTL-03, roadmap, 실행 이력 | recovery_package.cjs(정책 단위), pm_bi_recovery.py(새 browser context PM·BI semantic 비교·재열기·다른 앱/변조 거부), recovery_auto_backup.py, desktop recovery-check.cjs(로컬 Linux Electron 새 profile 복원·재실행 유지). 설치형 폴더 자동 백업·실제 OS 파일 대화상자·대용량 실측·Drive 사본은 미검증/미실행 |
| 2026-12-14 | 메타데이터 엔진 M5: 메타데이터 패키지 변경관리(가져오기 검증·초안→검토→사유 필수 배포·변경 기록 30건·되돌리기·기본으로·내보내기), Insight BI 설정에 관리 카드, 손상된 사용자 패키지는 기본 정의로 대체(저장 내용 기준 재검증), Insight 패키지는 basic1 필수, PTL-06·PTL-07 명세에 M0~M5 추가. 브라우저 단위 적용, 서버 역할·승인자 분리는 미구현 | common, insight-bi, screen(SC-B07)/functional(FN-C20)/code/table, manual(bi-metadata) | metadata_registry.cjs(체크섬 Python 일치·가져오기 거부 8종·수명주기·되돌리기·손상 대체), insight_metadata.py M5(화면 흐름), projects_metadata.py(배포 패키지 PM 적용) |
| 2026-12-14 | 메타데이터 엔진 M4: Project Management 진행 상태 코드값(목록·순서·색·사용 여부·기본값)과 일정 상태 완료/지연 기준을 `metadata/projects.json` 정의로 분리(기본값 동일), 사용 중지 코드는 기존 프로젝트 폼에만 유지 | project-management, common, screen(SC-P06)/functional(FN-M10)/code, manual(pm-start) | projects_metadata.py(기본 동일·패키지 변경 반영), build_metadata --check |
| 2026-12-14 | 메타데이터 엔진 M1: 시트 열 ID(`fieldIds`) 부여·이름 변경 시 유지·이관, 대시보드 schema·업무 지표의 ID 기반 재연결, 다시 연결 대화상자의 누락 열 매핑, `dataSource.id` 없는 이전 대시보드 1회 연결. 리뷰 반영: ID 우선 해석, 지표 필터 열 추종, 이미 쓰는 열로의 매핑 거부 | insight-bi, screen/functional/code/table, manual(bi-replace) | insight_metadata.py M1(이름 변경 후 ID 유지·지표/대시보드 추종·옛 이름 레코드 재연결·매핑 미선택 거부·이전 링크 이관·저장 묶음 포함) |
| 2026-12-14 | 메타데이터 엔진 M2·M3: 기본 템플릿 3종·차트 추천 규칙을 `metadata/insight.json` 정의와 해석기로 분리(결과 동일), 업무 지표(이름+계산식) 저장·재사용·수정 시 연결 카드 일괄 반영·삭제 시 연결 해제, 작업공간·저장본 합치기에 지표 포함. 리뷰 반영: 열 이름 변경 시 지표 열 추종, 지표 수정 시 대시보드 schema에 새 열 추가, 합친 지표 이름 60자 유지 | insight-bi, common, screen/functional/code/table, manual(bi-metrics) | insight_metadata_engine.cjs(M2 전 스냅샷 20건 동일·허용 외 연산자 거부), insight_metadata.py(샘플 동일·지표 흐름), storage_models.cjs(지표 합치기·긴 이름), insight_metadata.py(schema 추가·열 이름 변경), build_metadata --check |
| 2026-12-14 | 메타데이터 엔진 M0: Insight BI 전역 함수 재할당 16곳을 `InsightExtensions.around`(선언 순서 기반 체인)로 교체. 화면·저장 동작 변경 없음 | insight-bi, improvement-roadmap, execution-history | insight_extensions.cjs(등록 순서 4가지 동일 체인·중복/누락 거부), insight_metadata.py(체인·설정 제목·편집 이탈 확인) |
| 2026-12-14 | 공통 저장소(세 앱): 앱을 연 직후 선택 저장소 확인이 끝날 때까지 상단에 `<저장소> 연결 확인 중…` 표시(브라우저 저장 문구 숨김, 사용자 요청), 편집 화면이 바쁠 때 시작/복귀 확인을 건너뛰지 않고 3초 간격 재시도, 동기화 상태 카드에 연결 실패 사유 표시 | common,functional,WS,manual | tests/storage_auto_sync.py(재시작 직후 `연결 확인 중`·브라우저 문구 없음, 편집 중 복귀 후 재시도로 최신 내용 반영) 통과. 배포 후 실제 Supabase 화면은 사용자 확인 |
| 2026-12-13 | 공통 저장소/WS: 선택 저장소와 동기화 중에는 `브라우저에 임시 보관됨`·`저장 완료 · 브라우저 작업공간…`·자동저장 배지를 숨기고 저장 실패·멈춤 때만 표시, WS 상단 `LOCAL WORKSPACE`를 선택 저장소 이름/`WORKSPACE`로 변경 | screen, write-studio, manual | 사용자 지적(배포 화면). tests/storage_auto_sync.py에 숨김/실패 시 표시 검증 추가. 실제 Supabase는 미검증 |
| 2026-12-13 | 공통 저장소 자동 저장 보완(PR 리뷰 지적): 탭별 기준 보관으로 오래된 탭이 다른 탭의 새 저장을 덮어쓰지 않음, 폴더 변경·해제 시 기준 초기화, 기준 없는 상태의 연결 실패 재시도 | functional | tests/storage_auto_sync.py에 다른 탭 저장 시나리오 추가(수정 전 코드에서 실패 확인 후 통과). 실제 다중 탭 BI·실제 폴더는 미검증 |
| 2026-12-13 | 공통 저장소(세 앱): 마지막 선택 저장소 데이터로 열기(앱 열기·전환·폴더 연결·승인 시 불러오기, 양쪽 고유 항목은 둘 다 보관 자동 합치기), 자동 저장 지연 단축(폴더0.8초·Supabase2.5초), 자동 저장 중에는 비교·반영·불러오기·합치기 영역을 `동기화 상태` 카드로 대체하고 충돌·불러오기 실패 때만 비교 흐름 표시, 상단 상태에서 임시 사본 문구 제거 | common, screen, functional, manual | tests/storage_auto_sync.py(재열기 시 불러오기·전환 시 합치기·동기화 카드 추가), 기존 저장소 회귀는 수동 흐름 검증을 위해 자동 저장을 끄고 통과. 실제 폴더 권한 재승인·실제 Supabase·설치형은 미검증 |
| 2026-12-13 | 공통 저장소(세 앱): 선택 저장소 중심으로 전환(사용자 결정: 브라우저는 임시 사본). 빈 저장소 자동 첫 저장, 앱 열기·탭 복귀 시 저장소만 바뀐 경우 백업 후 자동 불러오기, 상단 상태를 `<저장소> 저장 완료`로 표시, 화면 문구에서 브라우저 자동저장 표현 정리. 브라우저 작업공간 저장 자체는 오프라인·권한 만료 대비 임시 사본으로 유지 | common, screen, functional, write-studio, manual | tests/storage_auto_sync.py(자동 첫 저장·자동 불러오기 추가) 및 storage/관계형/공유 브라우저 테스트 통과. 실제 로컬 폴더·실제 Supabase·설치형은 미검증 |
| 2026-12-13 | 공통 저장소(세 앱): 선택한 폴더/Supabase 저장소 자동 반영 추가. 브라우저 사본에 먼저 저장 후 revision CAS로 자동 쓰기, 처음 한 번 맞춘 뒤에만 동작, 외부 변경 시 덮어쓰지 않고 멈춤·비교 후 재개, 실패 시 재시도, 끄기 가능. 앱 안내 문구 갱신 | common, screen, functional, manual | 근거: 로컬 폴더 선택 후에도 브라우저 자동저장만 되던 사용자 요청. tests/storage_auto_sync.py(Supabase 모의 API: 자동 쓰기·동일 생략·실패 재시도·외부 변경 멈춤·합치기 재개·끄기) 및 기존 저장소 회귀 통과. 실제 로컬 폴더(File System Access)·실제 Supabase·설치형은 미검증 |
| 2026-12-13 | 공통 저장소 화면(세 앱): 저장소를 바꿔도 화면 항목은 그대로라는 안내와 전환 직후 상태 문구, 비교 결과 한 줄과 다음 단계 추천(처음 저장/불러오기/반영/합치기/동일), 추천 버튼만 강조·`추천` 배지, 버튼별 덮어쓰기·빠지는 항목 결과 문구, 확인 화면 결과 문구와 합치기 버튼 문구 정리. 저장·비교·백업·CAS 동작은 변경 없음 | common, screen, functional, manual | 근거: Supabase로 바꾼 뒤 기존 문서가 보이지 않던 사용자 사례. tests/storage_guide.py(합치기 추천→적용→동일, 불러오기·처음 저장 추천) 및 storage_feedback/write_studio_storage_flow/shared_storage_flow 통과. 실제 Supabase 계정 화면은 미검증 |
| 2026-12-13 | E02 리뷰 반영: 복구본 파일 한도를101MiB(작업공간100MiB+envelope)로 맞추고 만들기 시 공백 없는 직렬화·한도 초과 거부; PTL-03에 외부 복구본 절 추가 | common,code,WS,PTL-03 | recovery_package.cjs(100MiB 작업공간 왕복·serialize 거부), write_studio_recovery.py |
| 2026-12-13 | E02 시제품: Write Studio 외부 복구본 파일 만들기·검사(적용 안 함)·복원, 마지막 파일/검사 상태 표시, 손상·변조·다른 계정/앱·새 버전·100MB 초과 거부(현재 작업 유지). PM/BI·외부 자동 백업은 미구현 | WS,common,screen,functional,code,desktop,manual,실행 이력 | recovery_package.cjs, write_studio_recovery.py(새 browser context 복원·semantic 비교) 및 기존 저장 회귀 통과. 설치형 profile·실제 OS 파일 대화상자·배포는 미검증 |
| 2026-12-10 | 기존embed호환/축/범례/키보드 보완의 앱 설계 상세를 추가해2d6b9d5의 설계검사 누락 보완 | WS,BLOCKS | 현재 동작 설명과 원격 실패 근거 보존, 동일 기능 변경 없음 |
| 2026-12-10 | 기존 이스케이프된embed문단 인식 보완,숫자축/다계열범례 가독성,기준일 포함 시간축,키보드 폭 조절 초점 유지 | WS/위젯 | portable_widgets.py의 기존문서/코드제외/실제이미지/재시작/PNG 검증 통과 |
| 2026-12-10 | 외부embed 연결 안내, 데이터 기반 꺾은선/막대/일정 타임라인·마일스톤·기준일,이미지/표/폭 조절/PNG·JSON·정적HTML,36문서117절 사용자 안내 | WS,common,screen,functional,code,desktop,manual | portable_widgets.py/회귀26명령, 실제원본없는외부위젯자동복원은불가; 최종실행이력참조 |
| 2026-11-26 | 설치형 smoke에 매뉴얼 자산 protocol 응답과 읽기 전용 본문/검색/메뉴 순서 fixture 추가, Drive 매뉴얼 발행ID 보관 | desktop,manual,실행 이력 | 실제 인증 없이 검증. 최초14fa313의 설계 변경 이력 누락을 이 행으로 보완 |
| 2026-11-26 | 시스템관리 위 매뉴얼 메뉴 및 읽기 전용 위키,35문서112절,검색/분류/목차/직접링크/재시도·모바일; 회귀25명령 | common,screen,functional,code,앱/desktop,manual | manual_wiki.py 브라우저 흐름, 기존 회귀·배포 근거는 실행 기록에 추가 |
| 2026-11-22 | 작업 규칙에 모델 공통 원칙(0절) 추가, Claude Code용 CLAUDE.md가 AGENTS.md를 불러오도록 추가. 기능·UI·데이터 변경 없음 | AGENTS.md, CLAUDE.md | 문서 변경만. main push CI로 확인 |
| 2026-11-22 | 기본 브랜치를 main으로 전환(gh-pages 기준 생성, item-sharing·desktop-preview·desktop-item-sharing 병합)하고 Design documentation·Quality gate 워크플로 push 대상에 main 추가. 배포 job은 gh-pages 조건을 유지하여 main push는 회귀/설계 검증만 수행 | CI(.github/workflows) | 워크플로 문법 정적 확인. main push 후 원격 CI 결과로 확인; Pages source(gh-pages)·배포 동작 변경 없음 |
| 2026-11-18 | REA 실제5폴더17문서 역할에 맞춰 Portal 산출물15개 신규 작성, 기존 계획/이력 재사용, 네 정의서/ZIP 재분류; ID/링크 유지 및 로컬 재생성/발행 manifest 추가 | deliverables, README, AGENTS, execution-history | Drive 본문/제목/표셀/폴더 readback 대조. 문서 작업이며 앱/DB/배포 변경 없음; 기존 Pages403·OS업무 미완료 유지 |
| 2026-11-16 | E01-1: 업무 회귀·배포/복원 관문 구현·24명령 회귀·설치형4대상 패키징 완료; 웹 관문 활성화는 Pages source 설정403으로 대기 | common, functional/code, desktop, execution-history | 정상 후보43788850797·의도 실패43787977198·설치형43788857190; 웹43788853182는 회귀/자산 검증 성공 후 설정403으로 배포 차단; 상세 이력 참조 |
| 2026-11-16 | E01: 설치형 패키징의 회귀 의존성을 포함한 업무 회귀·동일 커밋 보고서·공개 자산 무결성·배포/복원 관문 구현 및 계획 대비 실행 이력 관리 착수 | common, functional/code, desktop, execution-history | 착수 시점의 기록 보존. 원격 CI/실패 probe/배포 결과는 위 후속 행과 E01 상세 기록에 확정 기록 |
| 2026-11-14 | 개선 백로그·단계별 공수/선행·복구/공유/설치형/앱별 완료 기준과 첫10근무일 계획 작성(제안, 미구현) | improvement-roadmap | 코드/기존 설계 정적 검토; 운영 변경·성능 실측 없음 |
| 2026-11-13 | 재구현용 화면/기능/코드/테이블정의서, 인수인계, 40테이블·223컬럼·39DB함수·316컨트롤·101블록 명령 부록·소스 SHA 및 자동 검증 작성 | 4개 재구현 명세 및 부록 | spec_catalog.py/tests/spec_catalog.py, 기존 문서 테스트·인벤토리·링크 검증; 운영 DB 변경 없음 |
| 2026-11-08 | 세 앱 작업 사본/외부 반영 상태 분리, 공유 연결·권한/소유자 표시, 변경 이력·복원 진입 개선; WS 검색 문맥·표 키보드 메뉴·초안 복구 안내, PM 엑셀 보존 검사·지연 근거, BI 열 연결 보호·갱신 시각·차트 원본 행 | common 및 세 앱 | storage_feedback.py, item_sharing_ui.py, shared_storage_flow.py, write_studio_storage_flow.py, projects_excel.py --format-fixture |
| 2026-11-07 | Write Studio 공유 목록·새로고침을 내 문서 트리 바로 아래, 저장소 안내 위로 이동 | common, write-studio | item_sharing_ui.py: 위치·문서 목록 재렌더 후 유지 및 기존 세 앱 공유 회귀 검증 |
| 2026-11-07 | 현재까지 구현된 포털·세 앱·설치형 범위의 최초 기능/UI/UX 설계 기준선 작성 | 전체 | 웹 ed3905f, 설치형 공통 화면 3119d85 및 기존 기술 문서/검증 코드 대조 |
| 2026-11-07 | 공유 사용자 체크박스를 맨 왼쪽에, 이름·이메일을 오른쪽에 수평 정렬 | common, UI 인벤토리 | item-sharing.js, sharing.css, item_sharing_ui.py: 세 앱 정렬·라벨 선택·권한 흐름 검증 |
| 2026-11-07 | 항목별 등록 사용자 조회/편집 공유·권한 변경/해제, 내가 공유한/공유받은 목록, 개인 원본 삭제 후 관리 유지 | common 및 세 앱 | portal-item-sharing.sql, 마이그레이션 20261106233329, item_sharing_ui.py/item_sharing_sql.mjs, 실제 서버 RLS/익명 거부 확인 |
| 2026-11-07 | 사이드바/ON THIS PAGE 폭 조절, 보기 전환 핸들 정리, 표 안내선 편집 영역 제한을 현재 사양에 포함 | common, write-studio | sidebar_layout.py, editor_view_transition.py, table_overlay_clip.py, table_axis_drag.py |
| 2026-11-07 | 향후 기능 변경과 설계서·변경 이력 갱신을 묶는 작업 지침, 인벤토리 생성·검증, CI 누락 확인 추가 | README, AGENTS.md, 문서 도구 | 문서 링크·재생성 일치 확인 및 갱신 누락 검사 테스트 |

위 날짜는 이 설계서 기준선에 반영한 날짜입니다. 이전 기능의 최초 개발일을 임의로 추정하지 않습니다. 이후 변경은 가장 위에 추가하고, 계획 단계 항목을 완료처럼 기록하지 않습니다. 미실행 검증은 명시적으로 미실행이라고 표시합니다.


## 2026-12-10 Claude 캡처 비교: 위젯 데이터 탭과 표시·작업 메뉴

rows/lim 및 보조 데이터 탭, LEVEL 기준선과 조건부 막대 색, 값/부제/설명/글꼴, PNG 클립보드와 우클릭 메뉴, 기존 댓글 연결, 표시 반응을 추가했다. 실데이터는 포함하지 않았다. 검증과 배포 근거는 [실행 기록](executions/2026-12-10-widget-comparison.md)에 기록한다.

2026-12-10 메뉴 위치 보완: 우클릭 좌표 또는 메뉴 버튼 아래를 기준으로 현재 편집창과 화면의 교집합 안에 메뉴를 배치한다. 메뉴가 높으면 내부 세로 스크롤을 제공하고 외부 휠 스크롤·스크롤바 클릭/창 크기 변경 시 닫는다. 메뉴 포커스는 preventScroll로 이동해 문서가 갑자기 움직이지 않는다. 브라우저 fixture에서 메뉴의 상하 경계가 편집창 안에 있는지 검증한다.

2026-12-10 시각 검증 보완: 막대 차트의 가로축 범주 라벨은 각 계열 막대 그룹의 중심에 맞춰 배치한다. 꺾은선의 날짜 간격 비례 배치는 유지한다. 합성2계열 fixture에서 첫 날짜 라벨과 막대 그룹 중심의 좌표 오차가1 SVG 단위 미만인지 검증한다.

위젯 비교 개선 최종 검증/배포(2026-12-10): 소스b0d24a0 동일 SHA CI26명령과 웹 Pages 배포, Windows/Linux/Mac ARM/Intel 프리뷰 smoke/pack/archive 성공. 직접 로그인 브라우저는 도구 미연결로 미검증. 실행 기록에 링크·검증 범위·배포 경로를 추가했다.

2026-12-10 최종 관문 상태 추가: [gh-pages 품질 관문](https://github.com/3hs3624/portal01/actions/runs/48475303716)의 설계/6묶음26명령/release-ready는 성공했고, deploy만 Pages source를 workflow로 바꾸는 단계에서 저장소 소유자 권한 부족으로 실패했다(job148909996645). 기존 [branch Pages 배포](https://github.com/3hs3624/portal01/actions/runs/48475301361)는 별도 성공했고, 해당 위젯 웹 게시를 되돌리지 않았다. workflow Pages 설정/배포 관문 활성화는 미완료로 보존한다. 이는 자동 승인 검토 거절이 아니라 GitHub Pages 설정 권한 제한이다.
