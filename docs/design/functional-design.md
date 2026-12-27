# Portal01 기능설계서

문서 ID: FN-SPEC-01 · 개정 1.0 · 기준일 2026-11-13(KST). 기준 소스: 웹 86bd308 / 설치형 f9bb1d9. 사용자 시나리오→상태 전이→입출력→권한→저장/오류→검수 순으로 정의합니다. 화면은 SC 코드, 실제 업무 코드/API·원형은 코드 정의서, 영속 구조는 테이블정의서를 참조합니다.

## 1. 공통 처리 원칙

1. 앱 권한과 항목 권한을 모두 충족해야 쓰기를 허용합니다. 버튼 비활성은 UX이며 서버 인가를 대신하지 않습니다.
2. 편집 중 데이터, 브라우저 작업 사본, 선택한 외부 저장본, 공유 작업공간은 서로 다른 상태입니다. 한 상태의 성공을 다른 상태의 성공으로 표시하지 않습니다.
3. 교체/병합 전에 현재 작업과 대상 저장본을 검증하고 양쪽 백업을 완료합니다. 백업 실패 시 교체를 중단합니다.
4. 비교 시점과 적용 직전에 generation·semantic fingerprint·revision을 검사합니다. 날짜가 더 최신이라는 이유만으로 다른 저장 버전을 덮어쓰지 않습니다.
5. 상태가 불명확한 네트워크/메일/삭제 작업은 성공을 추정하거나 무조건 재시도하지 않습니다.
6. 문자열 길이는 해당 UI/validator/DB 제약을 모두 적용합니다. 바이트 제한은 UTF-8/직렬화 크기 기준이며 글자 수와 다릅니다.

## 2. 인증·권한·관리

### FN-A01 이메일 OTP 로그인과 앱 접근

연결 화면: SC-P01/P02. 입력은 이메일/OTP, 출력은 인증 세션과 `{user,permissions,…}` 서버 권한 컨텍스트입니다. 이메일 전송 시 `shouldCreateUser:false`, OTP 검증 후 `portal_auth_context`를 호출합니다. enabled=false 또는 권한 컨텍스트를 얻지 못하면 앱을 열지 않습니다. 기존 세션 복원도 같은 권한 검사를 거칩니다. 앱 진입은 app.<id>.read, 클라우드/공유 쓰기는 read+write가 필요합니다.

앱 직접 URL은 동일 Origin의 인증된 부모/허용된 상세 창을 검증하고 계정별 스토리지 namespace를 적용합니다. 인가되지 않은 앱은 숨기고 포털 로그인으로 이동합니다. 주기적 권한 갱신 중 계정 변경/이용 중지는 열린 프레임을 정리합니다. 불러온 내용을 소급 회수하는 DRM 기능은 아닙니다.

검수: 등록되지 않은 이메일 자동 생성 없음; A 계정 로컬 문서가 B에서 보이지 않음; 이용 중지 후 신규 RPC 거부; 로그아웃 후 iframe 접근 차단. 근거: login.js, app.js, pages-guard.js, tests/portal_sso.py, tests/auth_links.py.

### FN-A02 관리 데이터 및 사용자 초대

연결 화면 SC-P03. 사용자/그룹/역할 조회는 section별 권한과 system.access, 쓰기는 manage 권한을 추가 확인합니다. 직접 역할과 그룹 역할의 권한은 합집합이며 enabled를 먼저 검사합니다. 위임 관리자는 자신보다 큰 권한을 부여·회수하거나 높은 권한 대상을 임의 변경할 수 없습니다. 본인/마지막 활성 관리자 보호를 적용합니다.

초대는 Edge Function→Auth getUser→서버 권한→reserve RPC→Auth 초대 발송→finish RPC 순서입니다. 이메일 소문자·공백 제거, 254자/형식, 표시 이름 100자를 검사합니다. 동일 이메일 10분, 관리자 분당 5건, 전체 하루 100건 제한을 잠금 안에서 검사합니다. 성공 시 신규 profile에 member 역할만 초기 부여합니다. pending/sent/failed 이력과 감사 이벤트를 보관합니다. 클라이언트 전달 관리자 ID/역할은 신뢰하지 않습니다.

검수: 초대 실패에도 관리자 승격 없음, 중복/제한 거부, 일부 결과 불명확 시 자동 메일 재발송 없음. 근거: portal-admin*.sql, user_invitations migration, portal-user-invite/handler.mjs, user_invite_handler.mjs/user_invite_sql.mjs.

### FN-A03 계정 영구 삭제·로그 보관

삭제는 preview에서 이메일/관련 저장 건수를 서버 계산한 뒤 정확한 이메일 재입력과 delete 요청을 받습니다. 본인·마지막 활성 관리자·권한 초과·Storage 소유 파일 등을 검사합니다. 삭제를 예약하고 이용 중지한 뒤 Auth 계정을 삭제하며 FK로 클라우드 행을 정리합니다. 실패/불명확은 이용 중지 유지, 진행 중 재활성화 금지입니다. 브라우저/로컬 폴더/외부 동기화 파일을 삭제하지 않습니다.

로그 보관 설정은 기본180일/1~3650일, 활성 여부·마지막 실행을 관리합니다. 자동 정리는 KST 일자당 중복 실행을 제한하고 삭제 건수/기준을 감사 기록합니다. 실제 사용자 계정 삭제·메일 발송·운영 로그 정리는 문서 검증에 포함하지 않습니다. 근거: user_deletion/log_retention migrations, user_delete_handler.mjs, admin_deletion_sql.mjs.

## 3. 저장소·백업·공유

### FN-C01 작업 사본 자동저장과 상태

화면 SC-C01/W02/B03. WS는 초안 저장(약400ms)과 작업공간 저장(약1600ms), BI는 약900ms debounce를 사용합니다. PM 가상 파일은 쓰기 종료 시 IndexedDB 트랜잭션으로 보관합니다. 성공은 실제 commit 후 표시합니다. 저장 응답의 작업 generation보다 새 변경이 있으면 저장 대기 상태를 유지합니다. 상태는 준비/대기/진행/성공/실패, 외부는 미확인/첫 저장 필요/반영 대기/완료/실패입니다.

실패 시 dirty를 지우지 않고 입력/초안을 유지합니다. WS의 이전 recovery.pending 초안은 복구 안내와 기존 비교 흐름으로 연결합니다. Shared session에서는 브라우저 사본 저장을 클라우드 공유 성공으로 대신 표시하지 않고 공유 commit 결과를 사용합니다.

검수: IndexedDB abort·용량 부족·잘못된 revision은 실패 표시, 이전 응답이 새 변경을 완료 처리하지 않음. 근거: storage-status.js, pages-runtime.js, cloud-files.js, apps/* storage 모듈; storage_feedback.py.

### FN-C02 저장 위치 선택·연결·불러오기

입력 provider/name/폴더 handle 또는 클라우드 로그인. 선택과 연결은 데이터 이동과 분리합니다. info→필요 시 load→원형 validate→현재/대상 summary를 표시합니다. folder 권한은 사용자 동작에서 요청하며 취소는 AbortError 안내로 끝냅니다. OneDrive/Google Drive는 PC 동기화 폴더이며 서비스 API 실시간 동기화로 해석하지 않습니다.

불러오기 확인에는 원형, 현재 generation/fingerprint, provider, target revision/workspace를 고정합니다. 적용 직전에 다시 읽어 같은 버전/내용인지 검사합니다. 현재 작업 변경·대상 변경·계정 변경·열린 WBS 창/데이터 상세 미저장 등 앱별 beforeApply 제약이 있으면 중단합니다.

### FN-C02a 선택 저장소 자동 반영

기준(baseline)은 `portal-storage-sync-<app>-<userId>-<provider>` localStorage에 `{revision, hash(SHA-256 of fingerprint), at}`로 보관하고, 켜짐/꺼짐은 `portal-storage-auto-<app>`입니다. 기준은 수동 저장·불러오기·합치기 성공, 비교 결과 동일, 또는 빈 저장소 자동 첫 저장(write expected=null) 때 설정합니다. bootstrap(기준 없음)은 info→빈 저장소 첫 저장/동일 기준/저장소만 추가 시 백업 후 restore/그 외 merge(conflict→both, 단독→해당 쪽) 후 backupPair·restore·write(expected=stored.revision) 순서입니다. 다이얼로그 열기·전환·폴더 연결·승인은 autoPull(force)로 즉시 실행합니다. refresh는 저장소 revision이 기준과 달라도 현재 해시=기준이면 충돌로 보지 않습니다. 자동 불러오기(autoPull)는 앱 시작 약1.5초·focus·visible(15초 제한)에서, 현재 해시=기준 해시이고 저장소 revision≠기준일 때만 수행하며 현재 작업을 백업 목록에 남긴 뒤 A.restore합니다. 현재 해시≠기준이면 불러오지 않고 자동 저장을 예약합니다. PortalStorageStatus.target(label)로 상단 문구의 주 대상을 선택 저장소로 바꿉니다. `portal:local-workspace-saved`/`portal:cloud-working-change` 뒤 debounce→capture/validate→해시가 기준과 같으면 생략→info로 revision 확인→다르면 conflict 멈춤→write(작업, 기준 revision)→기준 갱신 순서입니다. 다이얼로그 검토 중·저장소 작업 중·편집기 busy이면 미루고, 수동 begin/apply는 진행 중 자동 반영이 끝난 뒤 시작합니다. 각 탭은 마지막으로 맞춘 기준을 메모리에 따로 보관하고(시작 시 localStorage에서 한 번 읽음), 다른 탭이 더 새 revision으로 저장해도 오래된 탭은 그 revision으로 쓰지 않고 자동 불러오기 또는 충돌 멈춤으로 처리합니다. 폴더 선택·변경·연결 해제 시 해당 제공자의 기준을 지워 새 폴더가 첫 저장/불러오기를 받게 합니다. 기준이 없을 때 info가 네트워크 등으로 실패하면 기준 저장 실패와 같은 백오프(최대 5분)로 재시도하고 `online`에서도 재시도합니다. 근거: storage-flow.js autoSync, tests/storage_auto_sync.py.

- 시작 표시·바쁠 때 재시도: 자동 저장이 켜져 있고 기준이 있으면 앱 시작 즉시 상단 상태를 `<저장소> 연결 확인 중…`으로 두고 저장소 표시 모드로 전환한다. 시작·탭 복귀 확인 시 편집 화면이 바쁘면(`A.busy()`) 건너뛰지 않고 3초 간격 최대 40회 재시도하며, 초과 시 오류 문구(다른 탭·창을 닫고 새로고침)를 표시한다. 동기화 상태 카드의 `연결 확인 필요`에는 실패 사유를 덧붙인다.

### FN-C03 비교·추천·병합

저장소 기본 화면의 다음 단계 추천은 비교 결과 개수만으로 결정하며 데이터를 바꾸지 않습니다. 우선순위: 미연결/정보 없음→대기, 저장본 없음→save, 동일→추천 없음(done), 충돌 1개 이상→merge, 현재만·저장본만 모두 있음→merge, 저장본만→load, 현재만→save. 버튼 결과 문구는 save일 때 저장본에만 있는 항목·충돌 수, load일 때 현재 작업에만 있는 항목·충돌 수를 ‘빠짐/바뀜’으로 표시합니다. 근거: storage-flow.js guide/consequence, tests/storage_guide.py.

항목 상태는 동일(same), 현재만(current), 저장본만(remote), 충돌(conflict)입니다. 동일 여부는 JSONB 객체 키 순서에 영향받지 않는 canonical signature로 판단하되 배열 순서는 보존합니다. 현재/저장본의 수정일을 모두 유효하게 파싱하고 다르면 최근 쪽 추천, 같거나 불명확하면 both입니다. 생성일은 작성 시작 시점/정렬 기준이고 충돌 덮어쓰기 우선권이 아닙니다.

- WS: 문서/폴더별 비교·보관 선택, 복사 시 문서 ID/폴더 관계/활성 ID 정합성을 유지합니다.
- PM: 프로젝트별 파일 집합 비교. both이면 새 프로젝트 ID로 경로와 JSON 내부 projectId/id/이름을 바꾸고, 저장소 정보는 별도 storage-archive 아래 보관합니다. 바이너리 파일은 byte-preserve합니다.
- BI: 연결된 전체 작업공간 한 묶음으로 비교. both이면 저장본의 source/dashboard/origin ID·links·retainedDashboards 참조를 함께 재매핑합니다. 시트만 분리하여 깨진 연결을 만들지 않습니다.

검수: timestamp 같음/없음, JSON 키 순서 변화, 같은 제목 다른 ID, 폴더 순환, 프로젝트 경로 충돌, BI 참조 보존. 근거: storage-models.js, markdown/storage-compare.js, storage_compare.cjs/storage_models.cjs.

### FN-C04 백업 후 적용·실패 복구

현재 작업→capture/validate→비교 토큰 확인→target 최신 확인→양쪽 백업→다시 generation 확인→쓰기/CAS 또는 로컬 복원 순서입니다. 서버 저장 성공 후 현재 화면 복원만 실패하면 partialSave를 표시하고 양쪽 백업을 안내합니다. 중간에 변경된 현재 화면을 과거 snapshot으로 교체하지 않습니다.

브라우저 백업 DB는 앱별 snapshots store, 최신 10개 보관입니다. 수동 백업/JSON 가져오기/내려받기/내용 비교·복원을 지원합니다. imported JSON도 검증 후 별도 백업 항목으로 저장합니다. 복원 자체는 외부 저장소를 덮어쓰지 않습니다. 공유 서버 이전 버전 3개, 관계형 서버 백업 10개와 이 브라우저 백업 10개는 별개입니다.

### FN-C05 관계형 클라우드·이전 JSON 호환

포털 SDK 경계에서 전후 getUser로 계정을 확인합니다. PM은 `portal_project_workspace_*`, WS/BI는 `portal_content_workspace_*` RPC를 사용합니다. 관계형 헤드가 없으면 portal_workspaces의 legacy-json을 읽고, 사용자가 명시적으로 저장할 때 새 구조로 전환합니다. 과거 JSON을 자동 삭제하지 않습니다. 전환 후 구 클라이언트 덮어쓰기는 guard로 차단합니다.

서버는 계정+앱 read/write, size/형식/참조 검증, advisory lock+행 잠금, expected revision CAS, 이전본 백업, bulk flag 하에서 하위 데이터 교체, 새 revision 응답을 한 트랜잭션으로 처리합니다. 실패하면 전부 롤백합니다. 직접 관계형 컬럼을 수정해도 touch trigger가 revision을 갱신하며 알려진 속성은 properties의 옛 값에 가려지지 않습니다.

### FN-C06 공유 생성·부여·해제

공유 단위는 WS 1문서(다른 폴더/문서 제외), PM 1프로젝트(meta/current/history/Excel), BI 1대시보드+연결 시트입니다. 개인 원본과 공유 작업공간은 별도입니다. ensure는 owner/app/source_key별 중복을 방지하고 최초 원형을 생성합니다. 기존 공유본이 있으면 개인 최신본으로 자동 재동기화하지 않습니다.

등록·확인·활성·앱 read 권한이 있는 수신자 검색, view/edit 선택, 선택 사용자 순차 grant를 수행합니다. edit 부여에는 수신자 write도 필요합니다. 소유자만 members/grant/revoke를 수행합니다. 부분 실패 시 적용 완료 수를 표시하고 미처리 선택은 유지합니다. 원본 삭제 후에도 소유자 목록에서 관리합니다.

### FN-C07 공유 저장·권한 변경·충돌

get으로 서버 인가한 뒤 shared-item 안에 실제 앱을 로드합니다. get의 canEdit는 owner/edit와 앱 write의 교집합입니다. UI·저장 adapter를 모두 잠그며 서버에서도 매 요청 검사합니다. save는 현재 revision을 포함하고 mismatch PT409이면 자동 재시도/덮어쓰기를 하지 않습니다. 공유 크기 25MiB/항목, 소유자 현재본 합 100MiB이며 이전 3개 버전을 별도 보관합니다.

15초 주기로 get: canEdit 변경은 즉시 UI 재적용, 새 revision은 최신본 안내, 일시 네트워크 오류는 프레임 보존, 명시 권한 회수/로그인 변경은 프레임 제거입니다. 동시 타이핑 CRDT/자동 병합·수신자 알림 메일은 현재 사양이 아닙니다. 검수: item_sharing_ui.py/item_sharing_sql.mjs.

## 4. Write Studio

### FN-W01 문서·폴더·메타데이터

문서는 고유 ID/제목/content/createdAt/updatedAt/folderId와 선택 속성으로 생성합니다. 제목 필수·200자, 본문 UTF-8 5MiB, 작업공간100MiB, 중복 ID/유효하지 않은 activeId/폴더 참조는 거부합니다. 폴더 이름 필수·80자, 자기 자신/자손으로 이동 금지입니다. 문서 복제는 새 ID·새 생성 시각으로 분리합니다. 태그·즐겨찾기·댓글·연결은 해당 문서 속성에 보관합니다.

검색은 제목+본문 대소문자 정규화 검색, 정렬은 수정/이름 오름·내림/생성입니다. 즐겨찾기/최근 필터와 폴더 선택을 조합하며 검색 중에는 일치하는 자손이 보이도록 펼칩니다. 삭제/가져오기/폴더 이동 후 유효한 활성 문서를 선택합니다. 검수: write_studio_hierarchy.py, document_metadata.cjs.

### FN-W02 편집·보기·개별 옵션

소스 Markdown과 구조화 editor state를 문서 content로 왕복합니다. 소스 변경 확정 전 보기 전환을 막지 말고 flush한 뒤 뷰를 전환합니다. 직접 편집·스크롤 동기화·양방향은 문서별 editorOptions, 전체 보기/글자 크기는 로컬 UI 설정입니다. 링크/임베드의 URL·HTML은 허용 정책으로 정리합니다.

실행 취소는 문서별 기록과 편집 epoch/선택 영역을 관리합니다. 다른 문서·연관 문서를 함께 바꾸는 작업은 동일 undo 단위로 복원합니다. 보기 전환/문서 변경 시 표/블록 overlay·메뉴·포커스를 정리합니다. 외부 탭 변경은 잠금과 초안 보호를 적용합니다. 검수: editor_view_transition.py, document_view_options.py.

### FN-W03 블록·추천·복합 콘텐츠

슬래시/블록 메뉴의 명령 ID를 editor action으로 매핑합니다. 텍스트·제목·목록·체크·인용·코드·Mermaid·수식·이미지·파일·서비스 임베드·다단·데이터베이스 등은 101개 선언 명령과 저장 직렬화를 동일하게 유지합니다. 메뉴의 표시명 변경으로 저장 ID를 바꾸지 않습니다. 최근 사용/빈도 추천은 사용자 로컬 이력을 사용하며 색상/작업은 집계에서 제외합니다. AI 블록은 노트/입력 구조이며 원격 AI 실행을 완료로 가정하지 않습니다.

### FN-W04 일반 표·그리드 조작

행/열 추가·삭제·정렬·정렬방향·이동·폭 조절은 editor transaction 및 history 경계로 처리합니다. 마지막 축 삭제는 표 전체 삭제 가능성을 확인합니다. 헤더 플래그가 켜진 첫 행/열은 이동 출발·목표에서 제외합니다. 병합 구조에서 안전하지 않은 이동은 비활성화합니다. 탭/개행/인용 셀 붙여넣기는 TSV parser로 처리하며 한번 5,000셀 제한입니다. 드래그 취소는 원형과 폭을 되돌리고 안내선은 뷰포트 안으로 clip합니다.

### FN-W05 데이터베이스·페이지·댓글

DB 스키마/행/뷰/너비/순서/옵션은 문서 내부 확장 블록으로 직렬화합니다. DB 이름/속성/타입/보기 ID와 행 ID를 유지합니다. 필터·정렬·그룹은 보기별 설정, 숨김은 삭제가 아닙니다. 새 행 Enter/blur 확정은 commit 한번, IME composition 동안 연기, Esc는 취소입니다. 다중 선택은 행 ID 집합, 전체 선택은 현재 표시 범위와 UI 선택 규칙을 따릅니다.

페이지 열기는 side/center/full로 레이아웃만 바꾸고 문서 연결·제목/속성/본문/댓글을 보존합니다. 수식·관계·롤업은 DB 모듈의 validator/계산을 사용하고 RDB 전용 외부 조회로 새로 해석하지 않습니다. 댓글 본문은 공백만 금지·5,000자이며 실패 시 입력을 보존합니다. 읽기 권한은 shared adapter와 서버에서 쓰기를 거부합니다. 정확한 타입/보기/연산자는 코드 정의서 및 DB 모듈을 적용합니다.

### FN-W06 내보내기·복구

Markdown/작업공간 JSON/문서 내보내기의 형식을 구분합니다. JSON 복원은 EditorCore.validate 후 적용하며 외부 첨부 링크는 링크로 유지합니다. 이전 pending recovery 초안과 서버본이 다르면 기존 reconcile 비교를 수행하고 무조건 서버본으로 덮어쓰지 않습니다. 검수: write_studio_pages.py, page_comments.py, write_studio_storage_flow.py, storage_feedback.py.

## 5. Project Management 및 WBS

### FN-M01 프로젝트·파일·식별자

프로젝트 ID는 `PRJ`+시각/고유 접미 구조이며 원본 파일명과 meta.id/current.projectId의 정합성을 유지합니다. meta, current 인덱스, snapshot JSON, 선택 Excel 파일을 구분합니다. 목록 필터는 연도/진행/일정/검색을 모두 만족하고 생성일 역순으로 정렬합니다. 목록 Excel은 화면 페이지와 무관하게 필터된 전체 결과, 문자열 시작 `=`도 수식으로 실행하지 않습니다.

### FN-M02 WBS 정규화

현재 상태 schema=2, root project/settings/phases/holidays/milestones/sample. project 기본은 새 프로젝트, 빈 담당/설명, 날짜 nullable, baseDate 오늘입니다. settings 기본 applyHolidays=false/warnGap=5/dangerGap=10. phase/activity/task에 고유 ID를 보장하고 group은 trim·연속 그룹 구조로 정리합니다. progress는 Number 변환 후 0~100 clamp, 유효하지 않은 계획/실제 날짜는 null입니다. 계산 중 rows는 phase→activity→연속 group→task 계층이며 그룹을 같은 이름만으로 전역 합치지 않습니다.

### FN-M03 계획·실적·진척 계산(규범)

날짜는 일 단위로 비교합니다. 토/일과, applyHolidays가 true일 때 holidays.date를 비근무일로 제외합니다. NWD(a,b)는 양 끝 포함 근무일 수이며 a>b이면 부호를 바꿉니다. 태스크 ps/pe/as/ae, 기준일 base, K=clamp(progress/100,0,1)로 둡니다.

```text
valid = ps != null AND pe != null AND pe >= ps
E = valid ? NWD(ps,pe) : 0
J = !valid ? 0 : ps > base ? 0 : base > pe ? E : NWD(ps,base)
L = E * K
태스크 계획률 = E != 0 ? J/E : 0
상위/전체 실적률 = SUM(L) / SUM(E), 분모 0이면 0
상위/전체 계획률 = SUM(J) / SUM(E), 분모 0이면 0
```

단순 태스크 진척 평균을 사용하지 않습니다. 상위 span=NWD(min ps,max pe)와 xJ는 표시용이며 SUM(E/J) 집계와 다릅니다. 상위 실제 완료일은 모든 하위 태스크가 K>=1이고 ae가 있을 때만 max(ae), 아니면 null입니다.

상태: K>=1 done; 실제 시작일 또는 K>0이면 prog; 나머지 todo. 지연 우선순위는 미완료·pe<base면 overdue, 미착수·ps<base면 lateStart, 완료·ae>pe면 lateFinish입니다. 차이는 근무일로 계산합니다. gap 경고 기본 5%p/위험10%p. 목록 별도 판정은 actual>=0.9995 완료→사업 시작 전 예정→plan-actual>=0.10 지연→종료일 경과→진행 순입니다.

검수 예: 휴일 없는 월~금5일 계획, 수요일 기준·진척40%이면 E=5/J=3/L=2, 계획60%/실적40%. 길이 다른 태스크는 E 가중 집계. 주말만 구간 E=0이면 NaN/Infinity가 아니라0.

### FN-M04 검증·간트·달력

계획 누락/역전, 실제 완료만 입력/역전은 오류. 실제 완료인데 K<1, K=1인데 ae없음, 진척 있으나 as없음, 실적일이 기준일 이후이면 경고입니다. 태스크 경로/ID를 제공해 해당 행으로 이동합니다. 간트 범위는 사업/태스크 일자/기준일 전체를 포함하고 주 단위로 확장합니다. 계획·실적·마일스톤/오늘·기준일 표시는 테마별 색을 적용합니다.

### FN-M05 저장·이력·샘플

저장은 현재 pkg.rev와 디스크 rev를 비교합니다. 불일치 시 확인 없이 쓰지 않고 최신 이후 이력을 충돌 백업으로 병합할 수 있습니다. snapshot은 번호·명칭·설명·작성자·시각·summary·state/참조 파일을 보관하며 `.json` 파일명이 겹치면 접미를 늘립니다. current index 갱신 후에만 저장 성공을 알립니다. 외부 파일/이력 미리보기는 읽기 전용이며 복원은 작업본 변경 후 새 저장입니다.

샘플 유지 선택은 sample 플래그만 해제하고 태스크를 유지, 빈 WBS는 sample 단계를 제거합니다. 실제 Excel 전체 교체는 샘플 표시를 해제합니다. 관리 창 없는 단독 HTML은 부모 저장 API가 없어 조회/내려받기만 허용합니다.

### FN-M06 Excel 파싱·매칭·반영

.xlsx를 ExcelJS로 로드하고 WBS 또는 헤더(단계/Activity)가 있는 시트를 찾습니다. 날짜는 Date/Excel serial/날짜 문자열을 정규화하고 진척은 `%`/0~1/0~100을 받아0~100으로 변환합니다. 숨은 M열 안정 ID를 우선 매칭하고 없으면 단계/Activity/그룹/태스크 이름 문맥으로 매칭합니다. 전체 교체는 원본에 없는 작업을 삭제 예정으로 표시, 일정·진척 모드는 일치 작업의 날짜/진척만 바꿉니다. 기준일 적용은 별도 선택입니다. 변경 표·통계 후 적용하며, 저장 전에는 작업본만 바뀝니다.

### FN-M07 Excel 수식·서식·조건부 간트 보존

원본 XLSX bytes를 excelTemplate.data(base64), 시트/layout와 함께 보관합니다. 동일 layout kind 구조이면 원본 ZIP/XML에 수정 값을 patch하고 기존 formula/custom sheet/style/조건부 규칙/열너비/행높이/숨은 ID를 보존합니다. 알려진 metadata만 갱신하고 fullCalcOnLoad/forceFullCalc/auto 계산을 설정합니다. solid 조건부 색의 fgColor가 없거나 0이면 bgColor를 전경에도 보완합니다.

업로드와 다운로드 시 수식/조건부 규칙/스타일 셀 개수를 검사하며 감소하면 내보내지 않습니다. 실제 수식 값 계산은 Excel 재계산을 따릅니다. 구조 변경은 생성 계산 양식으로 전환하고 원본은 보관합니다. WBS·기준정보·달력 3시트와 사용자 시트를 구분합니다. 검수: projects_excel.py --format-fixture로 실제 업로드→수정→재업로드→다운로드 후 수식·스타일·조건부 규칙을 비교합니다.

## 6. Insight BI

### FN-B01 파일 연결·표 모델·안정 식별자

정적 웹은 XLSX/CSV/TSV/JSON 객체 배열을 읽습니다. 파일30MiB, 최대1,000열/100,000행(제목 줄 제외). CSV의 인용부호/개행을 파싱하고 빈/중복 헤더는 고유 열명으로 바꿉니다. 유효한 열이 하나도 없으면 거부합니다. 연결 소스 ID/signature와 시트 names, columns 순서, rows 값 배열을 보존합니다. saved dashboard는 dataSource.id+sheet로 연결하고 이름만 같은 소스로 임의 연결하지 않습니다.

기존 ID 교체 시 연결된 저장 대시보드 schema의 시트/열이 사라지면 변경 전 거부하고 필요한 이름을 안내합니다. 상세 창 수정은 origin/opener·source/sheet·revision을 검사하고 mapping을 먼저 검증합니다. 헤더 rename은 차원·지표·filters/slicers/schema/카드 참조를 함께 갱신합니다.

### FN-B02 대시보드 수명주기·편집 세션

저장 record는 id/name/description/updatedAt/dataSource/schema/explorer/board/layout/filters 등입니다. 같은 소스에서 같은 이름만으로 덮어쓰지 않고 ID별 저장/복사를 분리합니다. 열기는 schema의 누락 열과 profile type 변화를 검사합니다. 데이터가 끊기면 원본 연결 필요 또는 보관 조회 상태로 표시합니다.

edit 진입은 원본 snapshot을 고정하고 변경을 임시 적용, 저장은 유효한 구성을 commit, 취소는 원래 배치/구성을 복원합니다. 제목 변경은 보관 대시보드 사본도 반영합니다. 삭제는 연결된 보관본과 마지막 보관 소스 정리를 고려하지만 업무 원본 파일을 삭제하지 않습니다.

### FN-B03 필터·집계·차트·카드

전역 검색/열 필터/날짜 범위/슬라이서를 먼저, 카드 조건을 추가 적용하고 차원/날짜 버킷/계열로 그룹화합니다. 모든 카드 조건은 AND입니다. 숫자 변환 실패는 numeric 집계에서 제외하고 count와 sum/avg는 구분합니다. 차트 종류에 없는 필드를 자동 추정하여 다른 열로 바꾸지 않습니다. 추가 지표 기본 포함 최대6개, 계열 최대24개, 드릴 차원 최대4개, 카드 조건 최대20개이며 필터 값 후보는 최대300개입니다.

KPI rows는 필터 후 행 수, fields는 열 수, sum/avg는 선택 measure 숫자 값입니다. 보드 위치/크기·차트별 설정과 분석 중 임시 확대/드릴 상태를 구분합니다. 카드 이동/크기 변경은 저장 또는 undo 가능한 편집 작업입니다. 상세 chart type/operator 원형은 코드 정의서와 101개 블록 명령 목록과 혼동하지 않습니다.

### FN-B04 원본 행·갱신 시각·내보내기

카드 원본 행은 analysisCardConfig+cardFiltered 결과로, 집계 전 원형 rows를 읽기 전용100행 페이지로 제공합니다. 대시보드·카드 조건은 적용하지만 선택 차트 점만 자동 제한하는 별도 기능은 아닙니다. 갱신 시각은 connectedAt로 마지막 가져오기/상세 수정 시각이며 원본 서버 실시간 상태가 아닙니다. 원본 행 dialog는 데이터를 바꾸지 않습니다.

보드 PNG/PDF는 현재 카드들을 canvas로 렌더링하고 준비되지 않은 라이브러리/이미지/필터 오류를 안내합니다. 원본/분석 CSV 구분과 문자 이스케이프를 적용합니다. 검수: storage_feedback.py, data detail/table 관련 테스트, existing Insight 기능 설계.

## 7. 재구현 완료 조건과 추적

| 묶음 | 화면 | 주 데이터 | 필수 회귀 근거 |
|---|---|---|---|
| 인증/관리 | P01~P04 | private 계정/역할/로그 | portal_sso.py, auth_links.py, user_*_handler.mjs, admin_deletion_sql.mjs |
| 저장·관계형 | C01~C03 | 작업공간·revision·백업 | storage_models.cjs, shared_storage_flow.py, content/project_relational_sql.mjs |
| 항목 공유 | C04~C05 | shared_items/members/versions | item_sharing_sql.mjs, item_sharing_ui.py |
| 문서/블록/DB | W01~W06 | md-editor-workspace/content | write_studio_*、database_layouts.py、table_axis_drag.py、page_comments.py |
| 프로젝트/WBS | M01~M05 | meta/pkg/current/snapshots | projects_excel.py, projects_sample_choices.py, project_relational_ui.py |
| BI | B01~B04 | sources/sheets/dashboards/cards | content_relational_ui.py, storage_feedback.py, BI table/filter tests |
| 공통 레이아웃 | 모든 앱 | UI 설정 | sidebar_layout.py, editor_view_transition.py, table_overlay_clip.py |

테스트 파일명만으로 테스트를 수행했다고 판정하지 않습니다. 새 환경에서 로컬 테스트용 고정 계정/데이터로 재실행하고 결과를 남깁니다. 운영 데이터 변경·메일 발송·정식 설치판 검증은 별도 승인/검수입니다. 설치형 현재 범위와 남은 네이티브 저장·WBS 팝업·서명/업데이트는 desktop.md를 기준으로 완료와 계획을 구분합니다.

## 업무 회귀와 배포 관문 (2026-11-16)

현재 실행 결과와 계획 대비 차이는 [E01 실행 기록](executions/2026-11-16-e01.md)에서 관리합니다. reusable business-regression은 unit/SQL/브라우저 6개 suite·24개 명령을 고정된 도구로 실행합니다. case 실패·시간초과·증거 누락/중복·대상 SHA 불일치는 릴리스 staging을 거부합니다. 웹은 성공 보고서와 SHA-256 공개 자산 manifest를 포함한 artifact만 배포하고, 수동 정적 복원도 원래 production run과 자산을 검증합니다. DB/사용자 자료 롤백이나 실제 단말 전체 업무 검증을 뜻하지 않습니다.

## 사용자 매뉴얼 (2026-11-26)

포털 사이드바에서 시스템관리 바로 위에 매뉴얼 메뉴를 표시합니다. 관리자 아닌 인증 사용자에게도 표시하며 관리 메뉴 권한은 바꾸지 않습니다. #manual 및 #manual/<문서ID>로 진입하고 기존 앱 iframe은 제거하지 않고 숨깁니다. 35개 문서/112개 절은 시작·포털·저장소/복구·공유·Write Studio·Project Management·Insight BI·시스템관리·설치형/문제 해결을 다룹니다. 원문은 manual-content.json, 배포되지 않는 읽기용 사본은 docs/manual/README.md입니다.

매뉴얼 검색은 제목/요약/본문 전체의 공백 구분 검색어 AND 조건이며 분류와 함께 적용합니다. 결과 수·검색 없음·초기화, 문서별 직접 링크·관련 문서·절 목차·링크 복사를 제공합니다. 검색 필터와 열린 문서는 독립적이고 필터에서 숨겨도 열린 본문을 지우지 않습니다. 조회 전용이고 편집/권한/자료 저장 동작을 실행하지 않습니다. 데이터 불러오기 실패 시 재시도, 잘못된 ID는 시작 안내와 알림, 클립보드 거부 시 주소창 복사 안내를 제공합니다. 본문은 textContent로 렌더링하며 사용자 검색어를 HTML로 삽입하지 않습니다.

큰 화면은 검색 목록/본문/절 목차, 중간 폭은 목록/본문, 좁은 폭은 상하 배치입니다. label/aria-current/상태 알림, 키보드 링크/목차, 초점 테두리와 동작 줄이기를 지원합니다. 일반 사용자도 관리자 기능 설명은 읽지만 실제 관리 권한은 부여되지 않습니다. 실제 OS 미완료·외부 반영과 작업 사본 구분·Excel 원본 보존 경계를 안내합니다. tests/manual_wiki.py를 browser-editor 묶음에 추가하여 현재 회귀 명령 수는25개입니다. 과거 E01의24개 실행 기록은 당시 결과로 보존합니다.

2026-12-25: 표와 그림 설명도 검색하고, 표 안의 문서 제목은 해당 문서로 연결합니다. 그림 확대, 이전·다음 문서 이동을 제공합니다. 그림을 불러오지 못하면 대체 설명을 표시하며 본문은 계속 읽을 수 있습니다.

### FN-W07 차트·일정 위젯과 외부 embed 연결 (2026-12-10)

문서 보기의 `/` 또는 블록 추가 메뉴에 차트·일정 위젯(portable-chart)을 제공합니다. 독립 문단의 `[embed: node/<식별자>]`는 원본 연결 안내 위젯으로 표시하고 일반 텍스트 붙여넣기에서도 변환합니다. 코드 블록/인라인 예제는 변환하지 않습니다. ID는 외부 참조일 뿐 데이터를 포함하지 않으며 Claude 내부 API 조회·그림 추정·임의 JS 실행을 하지 않습니다. 원본이 없으면 비어 있는 연결 안내를 유지합니다.

### 입력·편집과 적용

편집 대화상자에 제목, 차트 종류(꺾은선/막대/일정 타임라인), CSV·TSV·JSON 입력, 열 확인·데이터 읽기, 가로축/작업명 열, 숫자 계열, 시작/종료일 열, 기준일, 래스터 이미지 파일, 이미지 제거, 적용/취소를 둡니다. 열 이름은 고유/비어 있지 않게 검사합니다. 배열 JSON 또는 rows를 가진 위젯 JSON을 읽으며 해당 설정도 매핑합니다. 읽기 후 입력이 달라졌으면 적용을 막고 재확인을 요구합니다. 파일 읽기 중 적용을 막고 마지막 선택 파일만 반영합니다. 문서가 바뀌거나 읽기 전용이 되면 기존 대화상자 적용을 거부합니다. 실패/취소는 문서 원본을 바꾸지 않습니다.

최대2,000행/30열, 열 이름100자/셀500자/제목200자, 숫자 계열1~8개, 숫자 절댓값1e12 이내, 입력 텍스트1.5MB를 제한합니다. 숫자 빈 값은 공백/결측으로 두어 선을 끊습니다. 이미지2MiB 이내 PNG/JPEG/WebP/GIF data URL만 저장하며 SVG/HTML/외부 활성 콘텐츠를 받지 않습니다. 문서 전체5MiB 제한도 적용합니다. 데이터가 있으면 차트, 데이터가 없고 이미지가 있으면 그림을 표시합니다.

### 표시·조작·저장

꺾은선은 날짜 열이 모두 유효하면 실제 날짜 간격으로 표시하며 그렇지 않으면 범주 순서를 사용합니다. 막대는 계열별로 표시하고 색상 범례·값 도구 설명을 제공합니다. 타임라인은 YYYY-MM-DD 유효 날짜/시작≤종료를 검사하고 기간은 막대, 같은 날짜는 마일스톤 다이아몬드, 기준일은 점선으로 표시합니다. 기준일을 포함해 시간축을 잡고 차트에는 앞100개 일정을 표시합니다. 전체 데이터는 접이식 표에서50행씩 조회합니다.

오른쪽 핸들 드래그와 폭 줄이기/늘리기(10%p), 키보드 방향키(5%p)/Home(100%)/Esc 취소를 제공합니다. 저장 폭은 문서 본문의40~100%이며 좁은 화면은100%로 표시합니다. 포인터 종료 때 한 번 반영합니다. 조회 권한은 편집·폭 변경 제어를 표시하지 않되 차트/표 조회와 내보내기는 제공합니다.

데이터와 이미지·참조·설정은 studioWidget(kind=portable-chart)의 data JSON에 넣어 data-studio-data URI 인코딩으로 문서 본문에 직렬화합니다. 기존 문서 자동저장/백업/클라우드/공유 형식을 그대로 사용하고 테이블/서버 스키마를 바꾸지 않습니다. 소스/보기 전환과 실제 브라우저 재시작에서 원본 데이터를 복원합니다. PNG는 차트만 그림으로 저장하고 JSON은 원형을 보관합니다. HTML 내보내기는 자체 SVG와 전체 원본 표를 포함하며 스크립트 없이 조회합니다. 편집용 왕복에는 Markdown 원형/작업공간 JSON을 사용합니다.

검증: tests/portable_widgets.py는 참조 전환/코드 예제 제외/실제 붙여넣기, CSV/타임라인, 마일스톤/기준일, 폭 키보드·포인터, PNG 실제 파일, HTML 정적 차트, 이미지/자동저장/재시작, 조회 제한과 악성 이미지/날짜 거부를 검증합니다. 고객 원본 차트·내부 ID·첨부를 소스나 공개 자산에 넣지 않고 합성 fixture만 사용합니다. browser-editor에 추가해6묶음26명령입니다.


## 2026-12-10 Claude 캡처 비교: 위젯 데이터 탭과 표시·작업 메뉴

차트 원본 `rows` 외에 `datasets` 객체로 이름별 보조 데이터를 저장한다. `lim` 탭은 `SLUG`, `LEVEL`, `LABEL` 열을 표시하며 숫자 `LEVEL`이 차트의 점선 기준선과 축 범위에 연결된다(소문자 level/label도 허용). 기준을 오름차순 정렬해 첫 기준 이상 막대는 황색, 최고 기준 이상은 적색이다. 기준이 하나면 해당 기준 이상은 적색이다. 일정 타임라인에는 수치 기준선을 그리지 않지만 데이터 탭은 유지한다. 외부 embed ID만으로 원본을 복구하거나 캡처의 업무 수치를 자동 생성하지 않는다.

`데이터·이미지 편집`에는 부제, 하단 설명, 글꼴, 막대 값 표시, 보조 데이터 JSON을 추가한다. 지원 글꼴은 기본/system-ui, 세리프/Georgia, 고정폭/monospace 및 Arial, Courier New, Georgia, Helvetica, Times New Roman, Verdana이며 OS에 없으면 지정 계열로 대체한다. 제목·부제·하단 설명·글꼴·기준선·값은 SVG와 PNG에도 포함한다. 자연어 자동 수정은 모델 연결이 없어 제공하지 않는다.

데이터 패널은 summary로 열고 `데이터 닫기`로 접는다. rows 및 보조 탭, 고정 열 머리글, 마우스/Enter/Space 행 선택 강조, 50행 페이지, 선택 탭 행 수, 세로 크기 조절을 제공한다. 탭은 좌우/Home/End 키로 이동한다. 열람 선택과 패널 높이는 현재 렌더링의 임시 상태이고 문서 재진입 시 초기화된다. 데이터가 아닌 화면 선택으로 자동저장하지 않는다. HTML 내보내기는 모든 탭의 전체 행을 정적 표로 포함한다.

우클릭 또는 `위젯 메뉴`에 데이터 보기, 이미지로 복사, PNG로 다운로드를 표시한다. 편집 권한이 있으면 기존 블록 댓글, 반응 추가, 데이터·표시 편집, 차트 삭제를 추가한다. 삭제는 기존 블록 삭제/편집 이력 경로를 사용한다. 반응은 위젯의 표시용 emoji 집합이며 사용자별 투표/인원 집계가 아니다. 같은 emoji를 선택하면 제거한다. 읽기 전용에서는 편집·댓글·반응·삭제 및 폭 변경을 숨기고 데이터 열람·복사·내보내기를 제공한다. 메뉴는 Escape, 바깥 포인터/포커스 이동으로 닫히며 상하/Home/End 이동을 지원한다.

이미지 복사는 SVG를 PNG Blob으로 변환해 ClipboardItem을 사용한다. API 미지원, 권한 거부, 변환 실패 시 성공을 표시하지 않고 PNG 저장을 안내한다. 실제 클립보드 권한은 브라우저/OS 정책을 따른다. 보조 탭은 최대8개, 영문 시작 30자 이내 이름(rows 예약), 전체 데이터 합계2,000행/탭별30열/셀500자, lim 기준선 최대12개를 검증한다. 잘못된 JSON·LEVEL·탭 이름은 적용을 막고 기존 문서를 유지한다. 취소는 저장하지 않는다. 기존 version:1 문서는 datasets 없음={}으로 호환하고 DB/서버/RLS 변경은 없다.

2026-12-10 메뉴 위치 보완: 우클릭 좌표 또는 메뉴 버튼 아래를 기준으로 현재 편집창과 화면의 교집합 안에 메뉴를 배치한다. 메뉴가 높으면 내부 세로 스크롤을 제공하고 외부 휠 스크롤·스크롤바 클릭/창 크기 변경 시 닫는다. 메뉴 포커스는 preventScroll로 이동해 문서가 갑자기 움직이지 않는다. 브라우저 fixture에서 메뉴의 상하 경계가 편집창 안에 있는지 검증한다.

2026-12-10 시각 검증 보완: 막대 차트의 가로축 범주 라벨은 각 계열 막대 그룹의 중심에 맞춰 배치한다. 꺾은선의 날짜 간격 비례 배치는 유지한다. 합성2계열 fixture에서 첫 날짜 라벨과 막대 그룹 중심의 좌표 오차가1 SVG 단위 미만인지 검증한다.

### FN-C04a 외부 복구본 만들기·검사·복원 (2026-12-13, E02 시제품)

만들기: capture/validate → `PortalRecoveryPackage.build`(계정 태그·summary·checksum) → 내려받기 → `exported` 기록. 검사: 파일 → `verify`(크기→JSON→형식→버전→앱→필드→checksum→계정→validate) → `tested` 기록(성공/실패 모두), 현재 작업 불변. 복원: 검사 통과 → `외부 복구본` 백업 항목 저장 → FN-C04의 backup 모드 비교 → 적용 시 양쪽 백업 후 로컬 복원. 검증 실패는 비교 화면으로 진입하지 않습니다. 기존 `백업 JSON 가져오기`도 복구본 형식이면 같은 검사를 거칩니다. 2026-12-15부터 PM(`wbs-pm-cloud`)·BI(`insight-bi-workspace`)도 같은 절차를 사용합니다. PM은 열린 프로젝트 창이 있으면 적용을 막습니다(FN-C04 beforeApply).

### FN-C04b 외부 자동 백업 (2026-12-15, E02 완성)

1. 설정: `PortalRecoveryPackage.autoSettings`로 정규화합니다(enabled=false·interval daily·keep 7 기본, 허용 외 값은 기본값).
2. 폴더 선택: `showDirectoryPicker({mode:'readwrite'})` → `requestPermission` granted → IndexedDB `portal-recovery-auto/folders`에 `{handle,name,at}` 저장. 쓰기 없음.
3. 켜기: 폴더가 없으면 `자동 백업 폴더를 먼저 선택해 주세요.`. 있으면 enabled=true 저장 후 즉시 수동 실행(첫 파일=동작 확인). 첫 실행이 실패하면 켜진 상태로 실패를 표시합니다.
4. 주기 확인(autoTick): 앱 시작 15초 후, 30분 간격, 탭 표시 때 실행합니다. 꺼져 있으면 경고를 지우고 끝냅니다. 바쁘면 60초 뒤 다시 확인합니다. `autoDue`가 참일 때만 실행합니다(마지막 성공 + 주기 ≤ 지금, 성공 기록 없음=즉시).
5. 실행(autoBackup): 수동 실행은 진행 중인 실행 뒤에 대기 → 탭 간 lock → 폴더·권한 확인(자동 실행은 query만, 수동은 request) → 원본 확인(`recovery.ready`, PM 원본 불가 시 `source` 실패) → capture/validate → 지문 비교 후 변경 없음이면 기존 파일을 verify해 유지 → build/serialize → `createWritable` 쓰기(실패 시 abort) → 파일을 다시 읽어 `verify` → `entries()` 목록에서 같은 앱·같은 계정 구분의 `autoPrune` 대상만 `removeEntry` → `auto` 기록, `autoFailure` 해제, 경고 해제.
6. 실패: `autoFailure{at,code,message,folder}` 기록, `recovery-warning` 표시, `portal:recovery-auto` 이벤트(detail.ok=false) 발생. 자동 실행은 예외를 삼키고 수동 실행은 상태 줄 오류로 표시합니다. 현재 작업·브라우저 백업은 바꾸지 않습니다.
7. 끄기: enabled=false, 경고 해제. 폴더 연결과 기존 파일은 유지합니다.

### FN-B05 메타데이터 템플릿·추천·업무 지표 (2026-12-14, 메타데이터 엔진 M2·M3)

- 템플릿·추천: `buildPreset(id)`·`recommendations()`는 `metadata/insight.json`의 정의를 `InsightMetadataEngine`으로 해석합니다. 허용 연산자 외 조건·없는 변수·없는 템플릿은 오류이며 기존 대시보드를 바꾸지 않습니다. M2 전 코드와의 결과 동등성을 고정 스냅샷으로 검사합니다.
- 지표 저장: 이름 공백 제거 후 1~60자, 같은 소스·시트 안 중복 금지, 집계는 sum·avg·count·min·max, 카드 필터는 기존 카드 필터 검증을 그대로 적용합니다.
- 지표 수정: 저장 대시보드(`writeDashboards`)와 현재 보드·탐색기의 같은 `metricId` 카드를 새 지표 열·집계·필터로 바꾸고 바뀐 저장 카드 수를 알립니다.
- 지표 삭제: 카드 값은 유지하고 `metricId`만 제거합니다.
- 연결 유지 조건: 탐색기의 지표 열·집계가 지표와 같을 때만 `metricId`를 카드에 저장합니다.

### FN-B06 데이터셋 열 ID와 다시 연결 열 매핑 (2026-12-14, 메타데이터 엔진 M1)

- 열 ID 부여·유지·이관 규칙과 대시보드·지표의 ID 기반 재연결은 [Insight BI 설계 10절 M1](insight-bi.md#m1-데이터셋-열-id-field-idsjs)을 따릅니다.
- 다시 연결: 누락 열마다 같은 유형 열을 하나씩 고릅니다. 미선택·중복 선택은 거부하고 기존 대시보드를 바꾸지 않습니다.
- 이전 대시보드 소스 ID 이관은 후보가 정확히 하나일 때만 수행합니다.

### FN-M10 진행 상태·일정 판정 기준 메타데이터 (2026-12-14, 메타데이터 엔진 M4)

- 진행 상태 선택지는 `codeSets.projectStatus.values`를 `order` 순으로, `active`인 코드만 표시합니다. 현재 프로젝트가 사용 중지 코드를 쓰면 그 코드만 폼 끝에 추가합니다. 필터는 사용 중지 코드를 포함합니다.
- 일정 상태: 실적 ≥ `completeRatio` → 완료, 시작 전 → 예정, (계획 − 실적)×100 ≥ `delayGapPoints` → 지연, 종료일 경과 → 기한 경과, 그 밖 → 진행. 판정 순서는 M4 이전과 같습니다.
- 상세 표와 예외는 [Project Management 설계](project-management.md#메타데이터-기반-진행-상태일정-판정-기준-2026-12-14-메타데이터-엔진-m4)를 따릅니다.

### FN-C20 메타데이터 패키지 변경관리 (2026-12-14, 메타데이터 엔진 M5)

- 가져오기 검증(형식·앱·SemVer 주 버전·필수 정의·실행 코드 금지·checksum·앱별 의미 검증) → 초안 → 검토 요청 → 사유 필수 배포 → 변경 기록(최근 30건) → 되돌리기/기본으로. 적용 패키지가 손상되면 기본 정의를 씁니다.
- 상세 규칙과 권한 경계는 [공통 설계](common.md#메타데이터-패키지-변경관리-2026-12-14-메타데이터-엔진-m5)를 따릅니다.


### FN-C21 메타데이터 패키지 조직 승인 절차 (2026-12-15, 메타데이터 엔진 M6)

- 입력: 요청(앱, 구분 release/rollback/reset, 사유, 패키지 또는 되돌릴 적용 요청 ID, 변경 요약), 결정(요청 ID, 승인·반려·철회, 의견).
- 처리: `public.portal_metadata(p_action, p_args)` → 비공개 `portal_metadata.action`(security definer). 동작 `active`·`state`·`package`·`submit`·`withdraw`·`approve`·`reject`. 권한 `meta.request`·`meta.approve`, 요청자≠결정자, 앱당 검토 중 1건, 승인 시 기준 체크섬 CAS 후 적용, 이벤트·감사 로그 기록.
- 출력: 요청 JSON(상태·요청자/결정자 이름·`requestedByMe`·이벤트 목록), 조직 패키지 묶음. 오류는 42501(권한·본인 승인), 22023(형식·사유), PT409(검토 중 요청 있음·이미 결정·적용 패키지 변경됨).
- 클라이언트: `PortalMetadata.sync()`가 조직 패키지를 받아 checksum 재계산 후 사용자별 사본에 두고, `requestChange`·`decide`가 요청·결정을 보냅니다. 상세는 [공통 설계 M6](common.md#메타데이터-패키지-조직-승인-절차-2026-12-15-메타데이터-엔진-m6).

### FN-C22 메타데이터 긴급 변경·CAB 다중 승인·예약 적용 (2026-12-20, 메타데이터 엔진 M7)

- 입력: 요청에 `urgency`(normal/emergency)·`applyAt`(ISO 시각, 일반만), 정책(앱, `requiredApprovals` 1~5), 결정에 `cancel`(예약 취소, 사유)·`post_review`(사후 검토, 의견).
- 처리: 모든 호출 시작에 예약 시각이 지난 `scheduled` 요청을 적용(`apply_due`, skip locked, 실패는 `failed`). `submit`은 긴급 권한·시각 범위(5분~180일)·예약 중 거부를 확인하고 필요 승인 수를 고정. `approve`는 승인자별 1표, 수에 도달하면 예약 또는 적용. `reject`는 미승인 승인자만. `policy`는 `meta.policy`와 도달 가능 수 확인. `post_review`는 적용된 긴급 변경에 요청자가 아닌 승인자가 한 번.
- 출력: 요청 JSON에 `urgency`·`requiredApprovals`·`approvals[{by,me,at,note}]`·`approvedByMe`·`applyAt`·`appliedAt`·`outcomeNote`·`postReviewRequired`·`postReview`. `state`에 `changeControl:2`·`canEmergency`·`canPolicy`·`approverCount`·`policies`·`postReview[]`, `open`에 예약 요청 포함. 오류는 42501(긴급·정책 권한, 본인 사후 검토), 22023(시각·수·의견), PT409(예약 있음·이미 승인·예약 아님).
- 클라이언트: `PortalMetadata.requestChange(app,{…, urgency, applyAt})`, `decide(id,'cancel'|'post_review',note)`, `setPolicy(app,n)`. 승인 결과가 `applied`일 때만 조직 사본을 다시 받습니다. 상세는 [공통 설계 M7](common.md#메타데이터-긴급-변경cab-다중-승인예약-적용-2026-12-20-메타데이터-엔진-m7).

## 회귀 범위 확대와 외부 라이브러리 점검 (2026-12-24)

2026-11-16 절의 6개 suite·24개 명령은 당시 기준입니다. 현재 기준선은 `scripts/regression.py`의 9개 suite·82개 명령입니다. 로그인·초대·삭제·관리자 화면은 `browser-portal`, Write Studio 편집·DB는 `browser-studio`, Edge Function 처리기는 `unit`, 초대·삭제·작업공간 SQL은 `sql`에서 실행합니다. `tests/`에 있는 파일이 어느 suite에도 없으면 `tests/release_gate.py`가 실패합니다.

화면에 제공하는 외부 라이브러리 버전은 `ci/vendor/package.json`에 고정합니다. `python scripts/vendor_audit.py`는 6개 파일이 해당 npm 배포본과 같은지, 보통 이상 취약점이 있는지 확인합니다. 네트워크가 필요하므로 별도 workflow(`vendor-audit.yml`, 매주 월요일과 vendor 파일 변경 PR)에서 실행합니다. 알려진 예외와 사유는 스크립트의 `ACCEPTED`에 적습니다.

### FN-C08 공유본 이전 버전 조회·복원 (2026-12-24, E03)

- 입력: 공유 항목 ID, 버전 revision, 화면이 읽은 현재 revision. 처리: 소유자·앱 권한 확인 → 항목 행 잠금 → 버전 확인 → revision CAS → 형식·용량 검사 → 고른 버전을 이력에서 빼고 현재본을 이력에 추가 → 현재본 교체와 새 revision 발급 → 감사 로그.
- 실패하면 전부 롤백합니다. 소유자가 아니면 존재 여부를 구분하지 않는 같은 오류(42501)를 돌려줍니다. 충돌은 PT409, 없는 버전은 22023입니다.
- 보관 수는 항목당 3개로 저장과 복원 모두 같습니다. 상세 동작은 [공통 설계](common.md)의 2026-12-24 절을 따릅니다.

### FN-W08 문서·폴더 휴지통 (2026-12-24, E06 일부)

- 삭제: 항목을 휴지통에 추가한 뒤 목록에서 제거합니다. 마지막 문서를 삭제하면 빈 문서를 새로 만듭니다. 다음에 열리는 문서의 수정 시각은 바꾸지 않습니다.
- 복원: 결과 작업공간을 먼저 검증하고 통과할 때만 적용합니다. 정리 기준 30일·100개·20MiB, 손상 항목 무시, 합치기 규칙은 [Write Studio 설계](write-studio.md)의 휴지통 절을 따릅니다.

## 고객사 구축 키트 (2026-12-24)

| 기능 | 입력 | 정상 결과 | 거부·복구 |
|---|---|---|---|
| 키트 만들기 | 고객사 설정 JSON | 웹·설치 SQL·서버 함수·백업 도구·주소가 채워진 안내서와 파일 해시 | 비밀 키, 잘못된 주소, 기존 출력 폴더, 원래 주소 잔존 시 실패 |
| Docker 키트 만들기 | `target:docker`와 접속 주소 | `ap`·`db` 폴더, 비밀값 생성 도구, 설치 안내서 | 클라우드용 항목이 섞이거나 원본 형식이 바뀌면 실패 |
| PC용 Docker 설치 | `install.cmd`, 관리자 이메일 | 이 PC에서만 열리는 포털·메일함·DB, 첫 관리자 | Docker 중지·Windows 컨테이너 모드·포트 충돌 안내, 재실행 시 기존 자료 유지 |
| PC용 Docker 업데이트 | 새 폴더의 `install.cmd`(이메일 입력 없음) | 기존 자료·계정을 유지한 새 버전, 업데이트 전 백업 | 이전 폴더를 찾지 못하면 비밀값을 만들지 않고 중단, 백업 실패 시 DB 변경 없이 중단 |
| Docker 서버 설치 | 두 서버, SMTP, HTTPS 인증서 | 표준 PostgreSQL에 설치하고 상태 `정상` | AP가 DB에 접속하지 못하면 중단, 비밀값 재생성 거부 |
| 데이터베이스 설치 | 빈 서버 | 13단계를 한 트랜잭션으로 설치 | 오류 시 전체 취소, 설치된 서버에서는 거부 |
| 설치 확인 | 설치된 서버 | 첫 줄 `정상` | 문제 항목과 해당 단계 표시, 데이터 변경 없음 |
| 첫 관리자 | 만들어 둔 계정의 이메일 | 관리자·일반 사용자 역할과 감사 로그 | 이메일 미변경·계정 없음·관리자 존재 시 거부 |
| 서버 백업·확인 | DB 주소·API 주소·서버 키 | 데이터·첨부·행 수·해시를 담은 폴더 | 실패한 백업은 남기지 않음 |
| 서버 복원 | 백업 폴더·대상 주소 재입력 | 표 내용·행 수·첨부가 백업과 동일 | 사용 중인 서버 거부, 행 수 불일치 시 전체 취소, 첨부만 재시도 가능 |

상세 규칙은 [공통 설계](common.md)의 같은 제목 절을 따릅니다.

### FN-C23 설정 묶음 내보내기·비교·승인 적용 (2026-12-24)

- 입력: 내보내기(설정 종류, 대시보드 선택), 요청(`kind` release/rollback, `sections`, `checksum`, `origin`, `createdAt`, 사유 또는 되돌릴 요청 ID), 결정(요청 ID, 의견).
- 처리: `public.portal_config_bundle(p_action, p_args)`(invoker) → 비공개 `portal_metadata.bundle_action`(security definer). 동작 `library`·`state`·`get`·`submit`·`withdraw`·`approve`·`reject`. 제출 때 형식을 검사하고 대상 설정의 지문(`base_digest`)과 필요 승인 수를 고정합니다. 마지막 승인에서 지문을 다시 비교하고 업무 규칙, 역할, 필요 승인 수, 배포 대시보드를 한 트랜잭션에서 적용합니다.
- 출력: 현재 설정, 열린 요청, 이력, 내 권한. 오류는 42501(권한·본인 승인·자기에게 없는 권한), 22023(형식·사유·승인 수), PT409(열린 요청·이미 결정·설정 변경됨·적용 예약 있음).
- 배포 대시보드 가져오기는 서버 자료를 바꾸지 않고 사용자 작업공간에만 저장합니다. 지표 저장 뒤 대시보드 저장이 실패하면 지표를 되돌립니다.
- 상세는 [공통 설계](common.md#설정-묶음-개발계-설정을-운영계로-배포-2026-12-24)를 따릅니다.
