# Portal01 코드 정의서

문서 ID: CD-SPEC-01 · 개정1.0 · 2026-11-13(KST). 여기서 ‘코드’는 업무 공통코드/상태값과 프로그램 모듈·API·데이터 계약을 모두 뜻합니다. 실제 구현 기준은 웹86bd308/설치형f9bb1d9. 전체 선언 함수·39개 DB 함수 시그니처·101개 블록 명령은 [코드 카탈로그](appendices/code-catalog.md)입니다.

## 1. 식별 규칙과 호환성

| 대상 | 규칙 | 사용 시 주의 |
|---|---|---|
| 앱 | markdown / projects / insight | 표시 이름·URL 폴더·권한·DB app_id를 같은 코드로 연결 |
| Auth/역할/그룹/공유 ID | UUID | 표시 이름으로 FK를 대신하지 않음 |
| 문서/폴더/행/카드 ID | 해당 생성기의 고유 문자열/UUID | JSON에서 원형 보존; 복제 시 새 ID와 참조 동시 변경 |
| 프로젝트 ID | PRJ 접두사+시각·고유 접미 | 파일 경로/meta.id/pkg.projectId 정합성 |
| PM 단계/Activity/태스크 | P/A/T 등 생성 ID | 시트 숨은 ID를 없애면 이름 매칭으로 퇴행 |
| 저장 revision | 불투명 UUID 또는 PM 파일 rev 정수 | UUID를 날짜/대소로 비교 금지; exact equality CAS |
| 스냅샷 no | 프로젝트 안 증가 정수 | 삭제 후 기존 번호를 다른 버전으로 재사용하지 않음 |
| asset_hash | SHA-256 소문자 hex64 | 내용 주소. 길이·해시 모두 검증 |
| row/column position | 0부터 시작하는 정수 | DB 순서 복원 기준; 이름 정렬로 대체 금지 |

문서 ID UI/FN/CD/TB는 설계 추적 ID이며 런타임 데이터에 새 필드로 쓰지 않습니다. 외부 링크·파일 이름은 식별자가 아닙니다. 문자열 ISO 시각과 SQL timestamptz를 타입에 맞게 구분하고 사용자 표시 날짜는 KST를 따릅니다.

## 2. 권한·업무 공통코드

### 2.1 권한

| 권한 코드 | 의미 |
|---|---|
| system.access | 시스템관리 진입 |
| system.users.read / system.users.manage | 사용자 조회 / 상태·역할·초대·삭제 |
| system.groups.read / system.groups.manage | 그룹 조회 / 구성원·역할 관리 |
| system.roles.read / system.roles.manage | 역할 조회 / 사용자 정의 역할·권한 관리 |
| system.permissions.read | 고정 권한 목록 조회 |
| system.logs.read / system.logs.manage | 접속 로그 조회 / 보관 정책·정리 |
| system.audit.read | 감사 로그 조회 |
| app.markdown.read / app.markdown.write | Write Studio 사용 / 클라우드·공유 쓰기 |
| app.projects.read / app.projects.write | Project Management 사용 / 클라우드·공유 쓰기 |
| app.insight.read / app.insight.write | Insight BI 사용 / 클라우드·공유 쓰기 |

역할 code는 system_admin/member가 기본이며 사용자 정의 역할을 추가할 수 있습니다. scope는 system/application. enabled=false면 역할을 갖더라도 유효 권한이 없습니다. 직접 사용자 역할+그룹 역할의 permission 합집합으로 판정합니다. 초기 member에 앱 권한을 부여하되 migration marker 이후 재실행으로 관리자 변경을 덮어쓰지 않습니다.

### 2.2 상태·선택지

| 코드 집합 | 저장 값 | 의미/기본값 |
|---|---|---|
| 접속 이벤트 | login/session_restore/logout | 인증 이벤트 UUID로 중복 방지 |
| 초대 상태 | pending/sent/failed | 기본 pending |
| 삭제 상태 | pending/completed/failed | 기본 pending; pending은 재활성화 차단 |
| 저장소 UI provider | local/onedrive/gdrive/browser/supabase | 기본 local; browser는 현재 사본과 별도 수동 백업 |
| 기존 연결 provider | local/google/onedrive/sqlite/odbc | 서버형 UI 호환 코드; 정적 웹 직접 DB 지원과 다름 |
| 비교 상태 | same/current/remote/conflict | 동일/현재만/저장본만/양쪽 다름 |
| 보관 선택 | current/remote/both | 충돌 기본 both |
| 적용 모드 | save/load/merge/backup | 외부 반영/불러오기/병합/복구본 사용 |
| 공유 권한 | view/edit | owner는 DB permission이 아니라 소유자로부터 파생 |
| WS 보기 | edit/split/preview | 초기 로컬값 없으면 preview |
| DB 페이지 열기 | side/center/full | 기본 side |
| DB 보기 | table/board/timeline/calendar/list/gallery/chart/feed/map | 기본 table |
| 프로젝트 진행 표시 | 제안/착수 준비/진행 중/검수/완료/보류 | 목록의 pstatus 한글 값 자체를 저장. 목록·순서·색(tone)·사용 여부·기본값(표시 진행 중, 새 프로젝트 착수 준비)은 `metadata/projects.json` `codeSets.projectStatus` 정의(M4) |
| 메타데이터 패키지 상태 | draft/review/released/retired | 초안/검토 중/배포됨/폐기(retired는 예약) |
| 메타데이터 변경 구분 | release/rollback/reset | 배포/되돌림/기본으로 |
| 메타데이터 변경 요청 상태(M6 서버) | review/applied/rejected/withdrawn | 승인 대기/적용/반려/철회. 결정은 한 번만 가능 |
| 메타데이터 변경 이벤트(M6 서버) | submit/withdraw/reject/approve/apply | 요청/철회/반려/승인/적용. 감사 로그 action은 `metadata_<이벤트>` |
| 메타데이터 권한(M6 서버) | meta.request/meta.approve | 변경 요청/변경 승인·적용. 권한 범위 `metadata` |
| 메타데이터 변경 요청 상태(M7 추가) | scheduled/failed | 적용 예약(승인 완료, 예약 시각 대기)/적용 실패(예약 시각에 기준 불일치·검증 실패). 예약 취소는 withdrawn |
| 메타데이터 변경 이벤트(M7 추가) | schedule/cancel/fail/post_review | 예약 확정/예약 취소/예약 적용 실패/긴급 변경 사후 검토. 감사 로그 `metadata_<이벤트>`, 정책 변경은 `metadata_policy` |
| 메타데이터 변경 유형(M7) | normal/emergency | 일반(CAB 필요 승인 수, 예약 가능)/긴급(승인 1명 후 즉시 적용, 사후 검토 필요) |
| 메타데이터 권한(M7 추가) | meta.emergency/meta.policy | 긴급 변경 요청/승인 정책(CAB 필요 승인 수) 관리. 범위 `metadata`, system_admin에만 기본 부여 |
| 메타데이터 필요 승인 수(M7) | 1~5 | 앱별 일반 변경 독립 승인 수. 기본 1, 2 이상은 승인 권한자 수−1 이하 |
| 메타데이터 패키지 출처 | default/override/organization | 기본 정의/로컬 사용자 배포/조직 승인 패키지 |
| 일정 판정 | done/todo/bad/prog | 완료/예정/지연 또는 기한경과/진행. 완료 기준 `policies.completeRatio`(0.9995), 지연 기준 `policies.delayGapPoints`(10%p) |
| WBS 태스크 | done/prog/todo | 진척·실제 시작으로 계산 |
| WBS 지연 | overdue/lateStart/lateFinish/null | 종료 지연/착수 지연/지연 완료/없음 |
| 격차 경보 | ok/warn/bad | 기본 임계5/10%p |
| PM 파일 role | meta/current/snapshot/json/blob | SQL 변환시 분류 |
| 달력 kind | holidays/milestones | 공휴일/마일스톤 |
| BI 연결 상태 | connected/readonly/missing | 정상/조회 보관/재연결 필요 |
| BI 차트 | bar/horizontal/line/area/donut/scatter/heatmap/treemap/histogram/boxplot/waterfall/funnel/table | 표시명은 앱 types 선언 |
| KPI | rows/sum/avg/fields | 행수/합계/평균/필드수 |
| 날짜 묶음 | raw/year/quarter/month/day/hour | 원본/연/분기/월/일/시 |
| 카드 필터 op | eq/neq/contains/gt/gte/lt/lte/between/empty/notEmpty | 모든 조건 AND |
| 정렬 방향 | asc/desc | DB/차트 기능별 natural 등 별도 코드는 원문 선택지 참조 |

DB 속성 타입·연산자·관계/롤업과 블록별 payload는 apps/markdown/block-widgets.js 및 database-*.js의 원형을 사용합니다. 사용자 정의 타입이라고 해서 필드 이름을 RDB 컬럼으로 생성하지 않습니다. 정적 모든 select의 value/label과 block action ID는 두 생성 부록에 누락 없이 보관합니다.

## 3. 원형 JSON 데이터 계약

아래는 실제 키 이름/기본 타입을 설명하는 최소 예시입니다. 임의 사용자 데이터가 아니며 schema/version 값은 변경 없이 유지합니다. 추가 속성은 validator가 허용하는 범위에서 원형 보존합니다.

### 3.1 Write Studio

```json
{"format":"md-editor-workspace","version":1,"documents":[{"id":"doc-example","title":"문서","content":"# 제목\n본문","createdAt":"2026-11-13T00:00:00.000Z","updatedAt":"2026-11-13T00:00:00.000Z","folderId":"","editorOptions":{"directEdit":true,"syncScroll":true,"syncScrollBoth":false},"tags":[],"pageComments":[]}],"folders":[],"activeId":"doc-example","theme":"light"}
```

- documents: 필수 배열, id 중복 금지/title 비어 있지 않음·200자/content 문자열·5MiB. activeId는 문서와 대응해야 합니다. 실제 editorOptions 키/정규화는 scroll-sync.js의 문서별 옵션 처리 원전을 확인합니다. 위 옵션 이름을 새 구현에서 임의로 SQL 컬럼화하지 않습니다.
- folders: id/name/parentId 및 선택 속성. 루트 빈 값과 SQL NULL을 변환합니다. 폴더명80자·순환 금지.
- pageComments: id/text/date/author 및 속성. SQL은 body/posted_at으로 변환하고 돌아올 때 원래 키로 조립합니다.
- recovery: 브라우저 초안 내부 profileId/revision/pending/base 보조정보이며 외부 공용 payload 제한/비교에서 특별 취급합니다.
- 데이터베이스/페이지/블록은 content 안 확장 직렬화이며 SQL에 별도 사용자 테이블을 만들지 않습니다. 원형이 임의 HTML 실행 허가를 의미하지 않습니다.

### 3.2 프로젝트 로컬 패키지·관계형 매니페스트

```json
{"format":"wbs-pm-cloud","version":1,"directories":["projects"],"files":[{"path":"projects/PRJ-example.meta.json","data":"<JSON UTF-8의 base64>"},{"path":"projects/PRJ-example.json","data":"<JSON UTF-8의 base64>"}]}
```

meta 형식은 wbs-pm-meta/version1/id/name/client/pm/pl/startDate/endDate/members/description/note/pstatus/createdAt 등. current index는 wbs-dashboard/schema4/projectId/rev/modifiedAt/modifiedBy/current/snapshots. popup에서 사용하는 package는 schema3을 포함하고 current.schema=2입니다. 세 schema를 하나로 단순 치환하지 않습니다.

current는 project/settings/phases/holidays/milestones/sample/excelTemplate. tasks는 id/name/group/assignee/planStart/planEnd/actStart/actEnd/progress 등을 보관합니다. snapshots에는 no/name/note/author/savedAt/summary/state 또는 file/xlsx 참조가 있습니다. 파일 경로: projects/<id>.meta.json, projects/<id>.json, projects/<id>/snapshots/*, deleted/* 등입니다.

서버 전송은 `portal-project-relational/version1`, directories, files로 변환합니다. JSON 파일은 `{path,kind:'json',document}`, 바이너리는 `{path,kind:'blob',hash,bytes}`. JSON 내부 excelTemplate.data도 content-addressed asset 참조로 추출했다가 load 시 base64로 복원합니다. 불러오기와 JSON 내려받기는 다시 wbs-pm-cloud 원형입니다.

### 3.3 Insight BI

```json
{"format":"insight-bi-workspace","version":1,"dashboards":[],"sources":[{"id":"source-example","name":"샘플","signature":"file:example","connectedAt":"2026-11-13T00:00:00.000Z","sheets":{"Sheet1":{"columns":["이름","값"],"rows":[["A",10],["B",20]]}},"links":{},"readOnly":false}],"detached":[],"theme":"light"}
```

- dashboard: id/name/description/updatedAt/sheet/dataSource/schema/explorer/board/layout/filters 등. dataSource는 id/name/sheet, schema는 사용 열 name/type 목록입니다.
- 카드 configuration: kind(KPI이면 kpi), type, title, dimension, measure, aggregate, sort, position{x,y,w,h}, cardFilters 및 추가 지표/계열/기간/드릴 설정. 실제 safeConfig/safeAnalysisConfig에서 허용 키를 검증합니다.
- source: id/signature/name/connectedAt/sheets/links/revisions/readOnly/originId/retainedDashboards 등. links는 시트별 `[key,name]` 배열로 영속화하고 런타임 Map과 변환합니다.
- row values의 index는 columns index와 대응합니다. 중첩 JSONB row를 객체별 임의 컬럼으로 바꾸지 않습니다. detached는 보관 조회 데이터입니다.

## 4. 프로그램 계층·파일 책임·로딩 순서

| 계층 | 모듈 | 공개 계약/책임 |
|---|---|---|
| 인증/포털 | login.js, auth-link.js, app.js, admin.js | OTP·권한 컨텍스트·앱 프레임·관리 API |
| 앱 가드 | pages-guard.js, sharing-frame.js | parent/opener/Origin·계정·공유 ID 검증, storage namespace |
| 로컬 런타임 | pages-runtime.js, cloud-files.js | PagesStorage/PagesAPI, PM 가상 파일·직렬화 큐 |
| 표시/연결 | app-shell.js, bridge.js, sidebar-resize.js | 도구/요약 메시지/계정별 패널 폭 |
| 공통 저장 | storage-status.js, storage-flow.js, storage-adapters.js, cloud-ui.js, folder-storage.js | 상태·비교/백업/연결/앱별 adapter |
| 클라우드 | content-cloud.js, project-cloud.js | 원형↔관계형 변환·SDK·CAS·asset 해시 검증 |
| 공유 | sharing-cloud.js, item-sharing.js, item-sharing-adapters.js, shared-item.js | 선택 단위 캡처·부여·공유 native 앱·권한 보호·이전 버전 비교/복원(`describe`는 앱별 텍스트 요약) |
| WS | app.js/editor-core.js/trash-model.js/trash.js/block-ui.js/block-widgets.js/database-*.js/table-*.js/file-sync.js | 문서/블록/표/DB/이력/파일 정합성 |
| PM | apps/projects/index.html (inline + dash-tpl), workbook-preserve.js | 목록/폴더 API/WBS/OOXML 원형 보존 |
| BI | app.js/dashboards.js/board-studio.js/data-catalog.js/table-model.js/data-editor-bridge.js | 데이터/집계/보드/상세 창/모델 |
| 네이티브 | desktop/src/main.cjs/policy.cjs | 프로토콜·BrowserWindow·경로/새 창(`windowOpenDecision`: blank·detail·external·deny)/권한(`permissionAllowed`: fileSystem·clipboard-sanitized-write) 정책 |

앱 가드가 앱 상태를 읽기 전에 실행되어야 하며 sharing-frame 뒤에 storage-status를 로드합니다. 앱 코어/각 helper→저장 adapter→공통 cloud-ui→shell→bridge→공유 adapter 순서를 기존 HTML에 맞춥니다. PM 내장 스크립트와 document.write된 팝업은 부모 CSP의 SHA-256 허용 목록에 포함해야 합니다. 라이브러리 버전은 vendored 파일 및 desktop lockfile이 원전입니다.

## 5. JavaScript 공개 인터페이스

| 계약 | 입력 | 출력·예외 |
|---|---|---|
| PagesStorage.handle(action,payload) | status/preferences/load/changes/save; id='browser',workspace,revision | settings/features 또는 {hasWorkspace,workspace?,revision,savedAt}; save CAS mismatch/100MiB 초과 거부 |
| PortalCloudAPI.info/load/save(app,w,expected) | app와 원형, 저장 전 expected revision | 앱별 클라우드 SDK adapter 응답; 인증/계정 전후 검사 |
| PortalFolderStorage.info/load/save(provider,workspace,revision,expectedWorkspace) | provider와 원형 및 비교 기준 | 연결 metadata/저장본/새 revision; 파일 외부 변경 거부 |
| PortalStorageFlow.create(A) | app/title/unit/capture/validate/compare/generation/restore, 선택 beforeWrite/beforeApply/settle | {open}; UI→백업/CAS/복원 엔진 |
| PortalWorkspaceAdapter | capture/validate/prepare/beforeWrite/beforeApply/restore | PM 원형 및 열린 WBS flush·창 검사 |
| PortalItemSharing | init({capture,mount,note}),share(key),open(id),openOrLocal(key,local) | 목록/대화상자; 선택 단위만 캡처 |
| PortalSharingAPI.request(action,args) | 공유 action 아래 표 | RPC data; 오류 code 보존 |
| PortalShareSession | id/app/canEdit/workspace/revision, commit(workspace,revision),storage(action,payload) | 공유 서버 commit, 조회 쓰기 거부 |
| PortalSharedItemAdapter.flush() | 편집 가능 현재 native 앱 | 로컬 편집을 공유 서버에 반영; 준비/권한 오류 |
| PortalWorkbookPreserve | preserve(state,generated,layout),inspect(bytes) | {bytes,preserved,structureChanged?,inspection?}; XML/보존 오류 |
| PortalStorageStatus | ready/pending/saving/saved/failure/external/mount, generation/description | 실제 저장 상태; 데이터 저장 자체를 수행하지 않음 |

A.capture는 원형 작업공간, validate는 검증 결과/예외, generation은 작업 버전, fingerprint는 의미 동등성, compare.compare/merge/summary는 앱별 모델입니다. restore(workspace,expectedGeneration)는 작업본을 실제 복원하고 실패를 throw해야 합니다. 성공처럼 보이는 빈 반환으로 오류를 삼키지 않습니다.

## 6. RPC·HTTP·메시지 계약

### 6.1 공통 RPC

| RPC | 주요 인자 | 반환/인가 |
|---|---|---|
| portal_auth_context | 없음 | configured/enabled/displayName/isAdmin/permissions |
| portal_can_access | p_app,p_action(read/write) | boolean |
| portal_record_access | p_event,p_id UUID,p_user_agent | boolean; 허용 이벤트/중복 ID 검사 |
| portal_admin_read | p_section,p_limit=50,p_offset=0,p_query='' | items/total/limit/offset, section 권한 |
| portal_admin_change | p_action,p_data JSON object | action별 결과/감사 기록; 서버 관리 권한 |
| portal_log_settings | p_settings nullable | retention_days/enabled/last_run/updated_at/updated_by |
| portal_project_workspace_info/get | 없음 | hasWorkspace/revision/savedAt/backend 및 get.workspace |
| portal_project_workspace_save | p_workspace,p_expected UUID|null | 새 revision/savedAt; read+write·CAS |
| portal_content_workspace_info/get | p_app markdown/insight | 같은 저장본 envelope |
| portal_content_workspace_save | p_app,p_workspace,p_expected | 새 revision/savedAt; 앱별 검증·CAS |
| portal_workspace_get/save | p_app 및 save workspace/expected | 이전 JSON 호환; 관계형 이전 후 guard |
| portal_item_share | p_action,p_args JSON | 아래 action별 계약 |
| portal_item_versions | p_action,p_args JSON | 공유본 이전 버전(6.2a), 소유자 전용 |

관리 action은 user_save/user_roles/group_save/group_delete/group_members/group_roles/role_save/role_delete 및 최신 관리 확장의 사용자·로그 삭제/정리입니다. 모든 payload의 정확한 key와 기본값은 최종 portal_admin_change 정의 및 admin.js 대응 함수를 사용합니다. 전체 SQL helper와 최종 override 경로는 자동 카탈로그에 포함합니다. service-only 초대/삭제 RPC를 일반 브라우저 호출로 바꾸지 않습니다.

### 6.2 항목 공유 action

| action | p_args | 응답 |
|---|---|---|
| users | app, query 문자열 | [{id,name,email}] 최대100 |
| list | app | [{id,app,source_key,title,updated_at,revision,owner,owner_name,permission}] |
| ensure | app,key,title,workspace | {id,title,revision,owner:true,permission:'owner'} |
| get | id | {id,app,title,workspace,revision,updatedAt,owner,permission,canEdit} |
| save | id,workspace,revision,title | {id,revision,savedAt} |
| members | id | [{id,name,email,permission,enabled}] |
| grant | id,user(UUID),permission(view/edit) | 멤버 목록 |
| revoke | id,user(UUID) | 멤버 목록 |

ensure가 기존 공유본을 반환할 때 workspace를 새 개인본으로 덮어쓰지 않습니다. list의 updated_at과 get의 updatedAt은 실제 응답 차이이므로 client mapping을 유지합니다. owner만 members/grant/revoke, save는 canEdit와 CAS를 검사합니다.

### 6.2a 공유본 이전 버전 action (2026-12-24)

| action | p_args | 응답 | 화면 요청 이름 |
|---|---|---|---|
| list | id | {id,app,title,revision,updatedAt,canRestore,keep:3,versions:[{revision,replacedAt,replacedBy,bytes}]} | versions |
| get | id,version | {id,app,revision,replacedAt,workspace} | version |
| restore | id,version,revision,title(선택) | {id,revision,savedAt,title} | restore |

`version`은 이전 버전의 revision, `revision`은 화면이 읽은 현재본의 revision입니다. replacedAt·replacedBy는 그 내용이 교체된 시각과 교체한 사람입니다. 함수가 없는 서버는 PGRST202를 돌려주며 화면은 SQL 적용 안내를 표시합니다.

### 6.2b Write Studio `trash` 항목 (2026-12-24)

| 필드 | 형식 | 의미 |
|---|---|---|
| id, kind, deletedAt | 문자열, document/folder, ISO 시각 | 휴지통 항목 ID·종류·삭제 시각 |
| path | [{id,name}] | 최상위부터의 원래 상위 폴더 |
| document | 문서 원형 | kind=document일 때만 |
| folders, documents, movedTo | 폴더 원형 배열(부모 먼저), {문서ID:폴더ID}, 폴더ID | kind=folder일 때만. 문서 본문은 넣지 않음 |

작업공간 최상위의 선택 필드이며 비어 있으면 쓰지 않습니다. 형식 버전은 1을 유지합니다. 초안의 비교 기준본에는 항목 ID만 남깁니다.

### 6.3 Edge HTTP

각 endpoint는 POST JSON, OPTIONS, 정확한 Origin과 Bearer 세션을 검사합니다. verify_jwt=false는 인증 생략이 아니라 함수 내부 Auth getUser+DB 검증을 위한 설정입니다.

| 경로 | body | 결과/실패 |
|---|---|---|
| /functions/v1/portal-user-invite | {email,display_name} | 초대 상태 message;400입력/401인증/403권한/409중복·제한/503설정·불명확 |
| /functions/v1/portal-user-delete | {action:'preview',id} 또는 {action:'delete',id,confirm_email} | 서버 preview/삭제 결과; 상태·권한·확인 검사 |
| /functions/v1/portal-project-assets | {action:'ensure'} | 비공개 bucket 준비 message; 일반 파일은 사용자 SDK로 접근 |

서버 환경은 SUPABASE_URL/SUPABASE_ANON_KEY/SUPABASE_SERVICE_ROLE_KEY/PORTAL_ORIGIN. service role은 함수 서버에만 둡니다. 클라이언트 설정의 공개 URL/키와 비밀 키를 혼동하지 않습니다.

### 6.4 프레임·상세 창 메시지

- 앱→포털: `{type:'3hs:summary',version:1,id,metrics,items:[{name,date}],updatedAt}`. 최근 제목 최대5개, 2초 주기/종료/refresh 응답; 본문 전체를 보내지 않습니다.
- 포털→앱: `{type:'3hs:refresh'}`. origin+source가 parent인지 검사합니다.
- BI 상세: bi-data-request/bi-data-response/bi-data-permissions/bi-data-save/bi-data-saved/bi-data-save-error 계열. dataDetailWindows에 등록한 window와 source/sheet/revision을 검사합니다. 정확한 table/mapping/requestId는 data-editor-bridge.js를 따릅니다.
- DOM events: portal:local-workspace-saved, portal:cloud-working-change, portal:share-permission 및 studio:* 뷰/문서/작업 상태 이벤트. 저장 이벤트는 성공 트랜잭션 후 발생해야 합니다.

## 7. 오류·제한·보관 정책

| 코드/조건 | 의미 | 클라이언트 처리 |
|---|---|---|
| 42501 | 인증/소유/권한 거부 | 재로그인·권한 확인, 명시 회수는 공유 프레임 제거 |
| PT409 | revision/상태 충돌 | 입력 보존·최신본 재비교; 무조건 재시도 금지 |
| PT404 | 대상 없음 | 목록 재조회/대상 확인 |
| 22023 | 형식/크기/참조 오류 | 원형/제한 안내, 미반영 |
| PGRST202 | RPC 미배포 | 관리자 설정 안내 |
| AbortError | 폴더 선택 취소 | 작업 보존, 취소 안내 |
| 503/네트워크 | 서비스·설정·결과 불명확 | 실패/대기 표시, 성공 추정 금지 |

100MiB=104857600bytes(서버 작업공간), 25MiB=26214400bytes(공유 항목), 5MiB=5242880bytes(문서 UTF-8), 폴더/별도 백업49MiB, 업로드 파일30MiB. PM 파일/디렉터리 각5000·경로300자·파일 base64 길이15MiB 등은 validator의 정확한 검사 단위를 적용합니다. 공유 이전3개·관계형 서버10개·브라우저10개 백업을 서로 합산한 하나의 이력으로 표시하지 않습니다.

## 8. 로컬 저장·실행·빌드

계정 namespace는 `3hs-user:<uid>:`이며 공유는 `3hs-user:<uid>:shared:<id>:`를 추가합니다. pages-guard가 localStorage/sessionStorage/IndexedDB 접근을 감싸므로 아래 논리 DB명을 물리 전역명으로 하드코딩해 우회하지 않습니다.

| 논리 저장소 | store/키 | 용도 |
|---|---|---|
| pages-workspace-<app> | records/settings,workspace | 현재 작업공간·설정·revision |
| md-editor | drafts/md-editor-draft-v1 | WS 초안·recovery |
| portal-wbs-cloud-files | files/working | PM 가상 파일 원형 |
| portal-storage-connections | records | 폴더 연결 handle/별도 백업 연결 |
| studio-storage-backups / portal-storage-backups-<app> | snapshots/id | 최근10개 복구본 |
| portal-cloud-recovery | backups/<app> | 이전 백업 마이그레이션 원본 |

기타 UI 키(보기·폰트·추천·폴더 펼침·폭·theme·BI 라이브러리)는 해당 모듈의 storage 호출이 원전입니다. 실제 OS SQLite/키링은 현재 미구현입니다. 설치형 profile은 Portal01-Preview로 브라우저와 독립합니다.

웹은 정적 /portal01/ 경로와 동일 Origin iframe 구조로 제공합니다. 테스트는 Python3/Playwright/Chromium 및 SQL용 PGlite가 필요합니다. 설치형은 Node/npm lock 기반 `npm --prefix desktop ci`, test, stage, pack 순서이며 OS별 네이티브 빌드/스모크를 실행합니다. signed installer/자동 업데이트를 현재 완료로 간주하지 않습니다. 모든 정확한 실행 명령·검수는 재구현 인수인계 안내를 따릅니다.

## 업무 회귀와 배포 관문 (2026-11-16)

현재 실행 결과와 계획 대비 차이는 [E01 실행 기록](executions/2026-11-16-e01.md)에서 관리합니다. reusable business-regression은 unit/SQL/브라우저 6개 suite·24개 명령을 고정된 도구로 실행합니다. case 실패·시간초과·증거 누락/중복·대상 SHA 불일치는 릴리스 staging을 거부합니다. 웹은 성공 보고서와 SHA-256 공개 자산 manifest를 포함한 artifact만 배포하고, 수동 정적 복원도 원래 production run과 자산을 검증합니다. DB/사용자 자료 롤백이나 실제 단말 전체 업무 검증을 뜻하지 않습니다.

## 사용자 매뉴얼 (2026-11-26)

포털 사이드바에서 시스템관리 바로 위에 매뉴얼 메뉴를 표시합니다. 관리자 아닌 인증 사용자에게도 표시하며 관리 메뉴 권한은 바꾸지 않습니다. #manual 및 #manual/<문서ID>로 진입하고 기존 앱 iframe은 제거하지 않고 숨깁니다. 35개 문서/112개 절은 시작·포털·저장소/복구·공유·Write Studio·Project Management·Insight BI·시스템관리·설치형/문제 해결을 다룹니다. 원문은 manual-content.json, 배포되지 않는 읽기용 사본은 docs/manual/README.md입니다.

매뉴얼 검색은 제목/요약/본문 전체의 공백 구분 검색어 AND 조건이며 분류와 함께 적용합니다. 결과 수·검색 없음·초기화, 문서별 직접 링크·관련 문서·절 목차·링크 복사를 제공합니다. 검색 필터와 열린 문서는 독립적이고 필터에서 숨겨도 열린 본문을 지우지 않습니다. 조회 전용이고 편집/권한/자료 저장 동작을 실행하지 않습니다. 데이터 불러오기 실패 시 재시도, 잘못된 ID는 시작 안내와 알림, 클립보드 거부 시 주소창 복사 안내를 제공합니다. 본문은 textContent로 렌더링하며 사용자 검색어를 HTML로 삽입하지 않습니다.

큰 화면은 검색 목록/본문/절 목차, 중간 폭은 목록/본문, 좁은 폭은 상하 배치입니다. label/aria-current/상태 알림, 키보드 링크/목차, 초점 테두리와 동작 줄이기를 지원합니다. 일반 사용자도 관리자 기능 설명은 읽지만 실제 관리 권한은 부여되지 않습니다. 실제 OS 미완료·외부 반영과 작업 사본 구분·Excel 원본 보존 경계를 안내합니다. tests/manual_wiki.py를 browser-editor 묶음에 추가하여 현재 회귀 명령 수는25개입니다. 과거 E01의24개 실행 기록은 당시 결과로 보존합니다.

### 매뉴얼 원문 형식 추가 (2026-12-25)

`manual-content.json`은 `version: 1`을 유지하고 절에 선택 항목 두 개를 추가했습니다. 두 항목이 없는 기존 절은 그대로 표시됩니다.

| 항목 | 형식 | 검증 |
|---|---|---|
| `table` | `{head: string[], rows: string[][]}` | 행마다 열 수가 `head`와 같아야 합니다(`sync_manual.py`). 텍스트로만 표시합니다. |
| `image` | `{src, alt, caption}` | `src`는 `apps/manual-assets/<소문자·숫자·->.jpg`만 허용합니다. 화면은 다른 경로를 무시하고, `sync_manual.py`는 파일이나 `alt`가 없으면 실패합니다. |

## 차트·일정 위젯 원형 v1 (2026-12-10)

Widget kind는portable-chart, 구조는 {version:1,title,type:'line'|'bar'|'timeline',sourceRef?,rows:[{열명:단순값}],xKey,series:[열명],startKey?,endKey?,referenceDate?,image?,width:40..100}입니다. sourceRef는원본참조이지조회토큰이아닙니다. image는허용래스터dataURL이며외부실행코드/서버연결은없습니다. JSON/날짜/크기/권한검사는WriteStudio위젯절을따릅니다. DOM은textContent와안전한SVG요소로만구성합니다. 기존studioWidget의data-studio-data와BlockID직렬화를사용하며DB스키마변경은없습니다. HTMLexport는새위젯만정적으로확장하고다른기존블록을바꾸지않습니다.


## 2026-12-10 Claude 캡처 비교: 위젯 데이터 탭과 표시·작업 메뉴

차트 원본 `rows` 외에 `datasets` 객체로 이름별 보조 데이터를 저장한다. `lim` 탭은 `SLUG`, `LEVEL`, `LABEL` 열을 표시하며 숫자 `LEVEL`이 차트의 점선 기준선과 축 범위에 연결된다(소문자 level/label도 허용). 기준을 오름차순 정렬해 첫 기준 이상 막대는 황색, 최고 기준 이상은 적색이다. 기준이 하나면 해당 기준 이상은 적색이다. 일정 타임라인에는 수치 기준선을 그리지 않지만 데이터 탭은 유지한다. 외부 embed ID만으로 원본을 복구하거나 캡처의 업무 수치를 자동 생성하지 않는다.

`데이터·이미지 편집`에는 부제, 하단 설명, 글꼴, 막대 값 표시, 보조 데이터 JSON을 추가한다. 지원 글꼴은 기본/system-ui, 세리프/Georgia, 고정폭/monospace 및 Arial, Courier New, Georgia, Helvetica, Times New Roman, Verdana이며 OS에 없으면 지정 계열로 대체한다. 제목·부제·하단 설명·글꼴·기준선·값은 SVG와 PNG에도 포함한다. 자연어 자동 수정은 모델 연결이 없어 제공하지 않는다.

데이터 패널은 summary로 열고 `데이터 닫기`로 접는다. rows 및 보조 탭, 고정 열 머리글, 마우스/Enter/Space 행 선택 강조, 50행 페이지, 선택 탭 행 수, 세로 크기 조절을 제공한다. 탭은 좌우/Home/End 키로 이동한다. 열람 선택과 패널 높이는 현재 렌더링의 임시 상태이고 문서 재진입 시 초기화된다. 데이터가 아닌 화면 선택으로 자동저장하지 않는다. HTML 내보내기는 모든 탭의 전체 행을 정적 표로 포함한다.

우클릭 또는 `위젯 메뉴`에 데이터 보기, 이미지로 복사, PNG로 다운로드를 표시한다. 편집 권한이 있으면 기존 블록 댓글, 반응 추가, 데이터·표시 편집, 차트 삭제를 추가한다. 삭제는 기존 블록 삭제/편집 이력 경로를 사용한다. 반응은 위젯의 표시용 emoji 집합이며 사용자별 투표/인원 집계가 아니다. 같은 emoji를 선택하면 제거한다. 읽기 전용에서는 편집·댓글·반응·삭제 및 폭 변경을 숨기고 데이터 열람·복사·내보내기를 제공한다. 메뉴는 Escape, 바깥 포인터/포커스 이동으로 닫히며 상하/Home/End 이동을 지원한다.

이미지 복사는 SVG를 PNG Blob으로 변환해 ClipboardItem을 사용한다. API 미지원, 권한 거부, 변환 실패 시 성공을 표시하지 않고 PNG 저장을 안내한다. 실제 클립보드 권한은 브라우저/OS 정책을 따른다. 보조 탭은 최대8개, 영문 시작 30자 이내 이름(rows 예약), 전체 데이터 합계2,000행/탭별30열/셀500자, lim 기준선 최대12개를 검증한다. 잘못된 JSON·LEVEL·탭 이름은 적용을 막고 기존 문서를 유지한다. 취소는 저장하지 않는다. 기존 version:1 문서는 datasets 없음={}으로 호환하고 DB/서버/RLS 변경은 없다.

저장 필드 추가 계약: `datasets: Record<string, Array<Record<string,string|number|boolean|null>>>`(생략={} 호환), `subtitle:string`(300자), `footnote:string`(500자), `font:string`(허용 목록, 기본 기본), `showValues:boolean`(막대 값 표시), `reactions:string[]`(허용 emoji 집합). `lim`의 LEVEL/level은 유한 숫자이고 절댓값≤1e12이며 LABEL/label은 표시명이다. PNG 복사 작업은 `navigator.clipboard.write([new ClipboardItem({"image/png": Promise<Blob>})])`를 사용한다. 데이터 편집 대화상자의 전체 객체 JSON 읽기는 datasets/subtitle/footnote/font/showValues도 입력란에 반영하며 적용 전까지 원문을 바꾸지 않는다.

2026-12-10 메뉴 위치 보완: 우클릭 좌표 또는 메뉴 버튼 아래를 기준으로 현재 편집창과 화면의 교집합 안에 메뉴를 배치한다. 메뉴가 높으면 내부 세로 스크롤을 제공하고 외부 휠 스크롤·스크롤바 클릭/창 크기 변경 시 닫는다. 메뉴 포커스는 preventScroll로 이동해 문서가 갑자기 움직이지 않는다. 브라우저 fixture에서 메뉴의 상하 경계가 편집창 안에 있는지 검증한다.

2026-12-10 시각 검증 보완: 막대 차트의 가로축 범주 라벨은 각 계열 막대 그룹의 중심에 맞춰 배치한다. 꺾은선의 날짜 간격 비례 배치는 유지한다. 합성2계열 fixture에서 첫 날짜 라벨과 막대 그룹 중심의 좌표 오차가1 SVG 단위 미만인지 검증한다.

## 외부 복구본 파일 코드 (2026-12-13, E02 시제품)

| 구분 | 값 | 설명 |
|---|---|---|
| 파일 format | `portal-recovery-package` | version 1. app/workspaceFormat: `markdown`/`md-editor-workspace`, `projects`/`wbs-pm-cloud`(2026-12-15), `insight`/`insight-bi-workspace`(2026-12-15) |
| checksum | `sha256:<64 hex>` | `[version,app,workspaceFormat,account,createdAt,workspace]` JSON의 SHA-256, 무결성 전용 |
| account | 64 hex 또는 null | `portal-recovery-account:v1:<PortalUserId>`의 SHA-256 |
| 파일 한도 | `MAX_BYTES`=105906176bytes(101MiB) | 작업공간100MiB+envelope1MiB. `serialize`가 만들기 전에 같은 한도 확인 |
| 오류 code | size/corrupt/format/version/app/checksum/account/invalid/crypto | 모두 현재 작업 변경 전 거부 |
| localStorage | `portal-recovery-status-<app>-<태그16자|local>` | `{exported:{at,file,count,folders,updated}, tested:{at,ok,file,createdAt,account,purpose,count,folders,updated 또는 code,message}}` |
| 공개 인터페이스 | `PortalRecoveryPackage.build(workspace,{app,workspaceFormat,userId,summary,createdAt})`, `serialize(pkg,maxBytes)`, `verify(fileOrText,{app,workspaceFormat,userId,validate,maxBytes})`, `isPackage`, `accountTag`, `sha256`, `FORMAT`, `VERSION`, `MAX_BYTES` | `PortalStorageFlow.create(A)`의 선택 옵션 `A.recovery={format}`이 있을 때만 UI 표시 |

로딩 순서: 세 앱 `index.html`(2026-12-15부터 PM·BI 포함)에서 `/portal01/recovery-package.js`를 `/portal01/storage-flow.js`보다 먼저 defer 로드합니다.

### 외부 자동 백업 코드 (2026-12-15, E02 완성)

| 구분 | 값 | 설명 |
|---|---|---|
| 설정 `policy` | `{enabled:false, interval:'daily'\|'weekly', keep:3\|7\|14\|30}` | 기본 꺼짐·매일·7개. `AUTO.intervals` daily=86400000ms, weekly=604800000ms |
| 성공 `auto` | `{at,ok:true,file,folder,hash,account,removed,manual,count,folders,detail,updated[,unchanged]}` | hash는 앱 지문(SHA-256). unchanged=새 파일 없이 기존 파일 재검사 |
| 실패 `autoFailure` | `{at,ok:false,code,message,folder}` | code: folder/permission/source/size/crypto/NotAllowedError 등. 성공 시 null |
| 파일 이름 | `portal-<app>-<계정12자|local>-auto-recovery-YYYYMMDD-HHMMSSZ.json` | `autoFileName`. 정리는 이 패턴만 대상(`autoPrune`) |
| IndexedDB | `portal-recovery-auto` v1 / store `folders` / key `portal-recovery-status-<app>-<태그16자\|local>` | `{handle,name,at}` |
| 탭 lock | `portal-recovery-auto:<app>` | `navigator.locks`가 없으면 lock 없이 실행 |
| DOM | `section.studio-storage-recovery-auto[data-recovery-auto=off\|on\|failed\|unsupported]`(unsupported는 폴더 API 없는 브라우저만, 설치형은 2026-12-20부터 지원), `#portal-cloud-open.recovery-warning`, `html[data-portal-recovery-warning]` | 상태 표시 |
| 이벤트 | `portal:recovery-auto` (detail `{ok,message}`) | 실행·끄기 결과 |
| 공개 인터페이스 | `PortalRecoveryPackage.AUTO`, `autoSettings`, `autoDue(settings,last,now)`, `autoNext`, `autoFileName(app,date,accountTag)`, `autoPrune(names,app,keep,accountTag)`; `PortalStorageFlow.create(A)` 반환값 `recoveryAuto()` | 주기 확인을 즉시 1회 실행(테스트·진단용) |
| 어댑터 옵션 | `A.recovery={format, firstDelay?, ready?}` | firstDelay 기본 15000ms. ready()가 false면 `source` 오류로 만들기·자동 백업 거부(PM: `!PortalWorkspaceAdapter.isEmpty()`) |

## 메타데이터 패키지와 업무 지표 코드 (2026-12-14, 메타데이터 엔진 M2·M3)

- 패키지 봉투: `{format:'portal-metadata',version:1,packageId,app,packageVersion,status,title,description,definitions,checksum}`. `checksum='sha256:'+hex(SHA-256(키 정렬·공백 없는 definitions JSON))`.
- Insight `definitions`: `templateVariables`, `cardDefaults`, `templates[{id,name,description,layout(grid|focus|compact),explorer,board}]`, `recommendationVariables`, `recommendationLimit`, `recommendationRules[{id,when,type,title,reason,dimension,measure,aggregate}]`. 조건 연산자: has, min, exists, le, ge, nonNegative, all, any, not.
- 지표 `metric`: `{id(영문·숫자·_- 1~80),name(1~60),description(≤240),sourceId,sheet,measure,aggregate(sum|avg|count|min|max),cardFilters,updatedAt}`. localStorage `insight-bi-metrics-v1`, 작업공간 묶음 `metrics`(≤500).
- 시트 `fieldIds`: `columns`와 같은 길이의 `f_`+영숫자·하이픈(6~64) 배열. 대시보드 `schema[]`의 선택 속성 `fieldId`, 지표의 선택 속성 `fieldId`(M1).
- 차트 카드: 선택 속성 `metricId`(지표 ID 형식). 렌더링은 카드의 `measure/aggregate/cardFilters`를 사용합니다.
- 공개 인터페이스: `PortalMetadata.package(app)`, `PortalMetadata.definitions(app)`, `InsightMetadataEngine.{context,buildTemplate,recommend,validate}`, `InsightExtensions.{around,describe}`.

## 회귀 범위 확대와 외부 라이브러리 점검 (2026-12-24)

2026-11-16 절의 6개 suite·24개 명령은 당시 기준입니다. 현재 기준선은 `scripts/regression.py`의 9개 suite·82개 명령입니다. 로그인·초대·삭제·관리자 화면은 `browser-portal`, Write Studio 편집·DB는 `browser-studio`, Edge Function 처리기는 `unit`, 초대·삭제·작업공간 SQL은 `sql`에서 실행합니다. `tests/`에 있는 파일이 어느 suite에도 없으면 `tests/release_gate.py`가 실패합니다.

화면에 제공하는 외부 라이브러리 버전은 `ci/vendor/package.json`에 고정합니다. `python scripts/vendor_audit.py`는 6개 파일이 해당 npm 배포본과 같은지, 보통 이상 취약점이 있는지 확인합니다. 네트워크가 필요하므로 별도 workflow(`vendor-audit.yml`, 매주 월요일과 vendor 파일 변경 PR)에서 실행합니다. 알려진 예외와 사유는 스크립트의 `ACCEPTED`에 적습니다.

## 고객사 구축 키트 형식 (2026-12-24)

- 설정: `{name, siteOrigin, supabaseUrl, publishableKey}`. 다른 항목이 있거나 빠지면 거부합니다. Docker 자체 서버용은 `{target:'docker', name, siteOrigin}`, PC 한 대용은 `{target:'docker-pc', name, siteOrigin:'http://localhost:<1024~65534>'}`입니다.
- `kit.json`: `{schema:1, name, target:'supabase'|'docker'|'docker-pc', source_sha, uncommitted_changes, siteOrigin, supabaseUrl, files:[{path, sha256}]}`.
- `install-order.json`: `{schema:1, steps:[{id, file, title, rerun?}]}`. `rerun:true`는 설치된 서버에서 다시 실행해도 자료가 바뀌지 않는 단계이며 Docker 키트의 `db/sql/rerun.txt`에 한 줄씩 기록됩니다. 순서가 설치 순서이며 `scripts/spec_catalog.py`의 SQL 목록과 같아야 합니다.
- 백업 `manifest.json`: `{format:'portal-server-backup', version:1, created_at, source, data_sha256, tables:{표:[열]}, rows:{표:행 수}, files:[{name, bytes}]}`. 데이터는 `data.sql`(COPY), 첨부는 `files/<사용자 ID>/<SHA-256>`입니다. 키나 비밀번호는 들어가지 않습니다.
- 환경 변수 이름: `SUPABASE_DB_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`(백업 도구), `PORTAL_ORIGIN`(서버 함수).
- Docker `ap/.env`: `DB_HOST`, `DB_PORT`, `AUTH_DB_PASSWORD`, `REST_DB_PASSWORD`, `STORAGE_DB_PASSWORD`, `JWT_SECRET`, `ANON_KEY`, `SERVICE_ROLE_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_NAME`, `MAIL_PER_HOUR`, `HTTP_PORT`, `HTTPS_PORT`.
- Docker `db/.env`: `POSTGRES_PASSWORD`, 위 DB 비밀번호 3개, `SERVICE_ROLE_KEY`, `DB_BIND`, `DB_PORT`, `BACKUP_DIR`. 값은 `setup.sh`가 고객사 서버에서 만들고 커밋하지 않습니다.

## 설정 묶음 형식과 코드 (2026-12-24)

- 파일: `{format:'portal-config-bundle', version:1, createdAt, origin, sections:{metadata?, roles?, approvals?, boards?}, checksum}`. `checksum='sha256:'+hex(SHA-256(키 정렬·공백 없는 {createdAt, origin, sections}))`. 최대 2MB.
- `sections.metadata.<app>`은 `portal-metadata` v1 패키지 또는 `{default:true, packageVersion, checksum}`. `roles[]`는 `{code, name, description, permissions[]}`, 최대 200개. `approvals`는 `{insight, projects}` 1~5. `boards`는 `{dashboards[≤40], metrics[≤500]}`.
- 대시보드 레코드의 `org`: `{requestId, digest, sourceId, sheet, mapping}`. 어느 배포에서 왔는지와 내 데이터에 맞춘 열 이름을 기억하며 내보낼 때는 뺍니다.
- `projects` 패키지 1.1.0 정책: `wbsWarnGapPoints`(기본 5), `wbsDangerGapPoints`(기본 10), 단위 %p.

| 코드 | 값 | 의미 |
|---|---|---|
| 묶음 요청 구분 | release/rollback | 배포/되돌리기 |
| 묶음 요청 상태 | review/applied/rejected/withdrawn | 승인 대기/적용/반려/철회 |
| 비교 구분 | add/change/remove/keep | 추가/변경/제외/유지 |
| 감사 로그 | config_bundle_submit/approve/reject/withdraw/apply | 설정 묶음 단계 |

클라이언트 진입점: `PortalConfigBundle.portableBoards/build/verify/diff/fileName`, `PortalMetadataAPI.bundle(action, args)`.
