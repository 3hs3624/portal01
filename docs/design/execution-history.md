# Portal01 개선 실행 이력

관리 위치: 내 드라이브 > ChatGPT > Portal. 기준일 2026-11-16(KST).

계획은 improvement-roadmap.md, 실제 실행은 이 파일과 executions/<날짜>-<항목>.md로 관리합니다. 항목을 완료로 바꾸기 전에 변경 파일/커밋, 실제 실행 결과, CI/배포 근거, 계획 대비 차이, 남은 범위와 복구 경로를 기록합니다. 계획 문구를 덮어써 과거 계획을 없애지 않습니다. 같은 기능을 다시 수정하면 새 이력 행을 추가합니다.

| 실행 ID | 계획 | 상태 | 실행 범위 | 근거 |
|---|---|---|---|---|
| EX-20261214-META | 메타데이터 엔진 전환 M0~M7 | M0~M6 병합·웹 배포, M6 운영 SQL 적용(2026-12-20), M7(긴급 변경·CAB·예약 적용) 병합·웹 배포와 운영 SQL 적용(2026-12-20) | Insight BI 확장 지점·ID·JSON 정의·지표, PM 코드값·판정 기준, 공통 패키지·이력, 서버 승인 절차 | [상세](executions/2026-12-14-metadata.md) |
| EX-20261210-WIDGET | WriteStudio 차트·일정 위젯 | 웹 게시·회귀26명령·4OS 개발판 검증 완료 | 외부참조연결,데이터/이미지/차트/간트/폭/보관 | [상세](executions/2026-12-10-widgets.md) |
| EX-20261126-MANUAL | 시스템관리 위 사용자 매뉴얼 | 웹 게시·회귀·4OS 개발판 검증 완료 | 35문서112절,검색/분류/목차/직접링크/실패복구/모바일 | [실행 기록](executions/2026-11-26-manual.md) |
| EX-20261118-DOC | REA 산출물 구조 적용과 상세 문서 작성 | 문서 작성·발행 확인 완료 | 5폴더, 대응17문서(신규15+기존2), 기존 네 정의서/ZIP 포함22파일. 제품 배포/운영검수 아님 | [산출물 안내](../deliverables/README.md), [발행ID/검증](../deliverables/drive-publication.json) |
| EX-20261116-E01 | E01 핵심 업무 회귀·릴리스 판정 | 구현·회귀 검증 완료 / 웹 활성화 대기 | 6개 suite·24개 명령 묶음, 동일 커밋 증거 검증, 웹 배포/설치형 패키징 의존성, 실패·복구 시험 | [상세 실행 기록](executions/2026-11-16-e01.md) |
| EX-20261213-E02 | E02 외부 백업·새 환경 복원 (1차: Write Studio 시제품) | 로컬 구현·검증 / 원격 CI·배포 전 | 복구본 파일 만들기·검사·복원, 새 browser context 복원 semantic 비교, 손상/계정/앱/버전/용량 거부 | [실행 기록](executions/2026-12-13-e02-recovery.md) |
| 다음 | E02 나머지 (PM·BI 확장, 설치형 profile, 외부 자동 백업 정책) | 대기 | 1차 시제품 검토 후 착수; 현재 완료로 표시하지 않음 | [계획](improvement-roadmap.md) |
| EX-20261215-E02 | E02 나머지 (PM·BI 확장, 설치형 profile, 외부 자동 백업 정책) | 구현·회귀·설치형 4 OS 검증, 웹 배포 완료(862ddfb) | PM·BI 복구본, 기본 꺼짐 외부 자동 백업, 새 browser context·새 Electron profile 복원 | [실행 기록](executions/2026-12-15-e02-complete.md) |
| EX-20261215-E02V | E02 독립 검증 (완료 보고 재확인, 미검증 2항목 측정) | 회귀·CI·4 OS 복원 재확인 통과, 설치형 폴더 자동 백업 결함 수정, 대용량 복구 1~60MB 측정 | 설치형은 자동 백업을 미지원으로 표시, 60MB 복원 6.8초 | [실행 기록](executions/2026-12-15-e02-verification.md) |
| EX-20261220-E04 | E04 설치형 핵심 업무 (1차: 창·폴더 권한) | 구현·CI·설치형 4 OS 워크플로 통과, 병합 7ab4d03·웹 배포 완료 / Windows·Mac 실제 폴더 대화상자 미검증 | WBS 대시보드·별도 창·새 탭 허용, http(s) OS 브라우저, 앱 출처 폴더·클립보드 쓰기 권한, 설치형 폴더 자동 백업 제공 | [실행 기록](executions/2026-12-20-e04-windows-permissions.md) |
| EX-20261220-E01-2 | E01-2 설치형 실제 사용자 업무 점검 | 부분 수행(Linux 컨테이너·모의 서버·모의 조합) / 미완료 | 점검표 33항목 중 main 통과 22·일부 통과 1·차단 3·확인 필요 1·판정 불가 1·미실행 5(실기기·실계정·실제 입력기 필요 항목 별도). PR #19 병합 후 main 7ab4d03 재점검에서 D2~D5·C7 통과(통과 26·일부 2·확인 필요 1·판정 불가 1·미실행 3) | [실행 기록](executions/2026-12-20-e01-2.md) |
| EX-20261224-QS | 개선 계획 2차 1단계 품질·보안 정비 | 병합 7d257e8·웹 배포 완료 / 설치형 4 OS 통과 | 테스트 26개 편입, 외부 라이브러리 4종 교체와 정기 점검, CSV 100,000행 오류, 설치형 닫기 확인 | [실행 기록](executions/2026-12-24-quality-security.md) |
| EX-20261224-KIT | 개선 계획 2차 3단계 고객사 구축 키트 | 구현·로컬 검증 완료 / 실제 Supabase 새 프로젝트 설치 미검증 | 설정 단일화, 설치 SQL 묶음과 상태 확인, 첫 관리자, 서버 백업·복원, 설치 안내서 | [실행 기록](executions/2026-12-24-customer-kit.md) |
| EX-20261224-DOCKER | 고객사 구축 키트 Docker 자체 서버용 | 구현·로컬 실제 컨테이너 검증 완료 / 분리된 두 서버·실제 SMTP·실제 Windows 미검증 | AP 서버와 표준 PostgreSQL DB 서버 구성, PC 한 대용 설치, 백업·복원 | [실행 기록](executions/2026-12-24-customer-docker.md) |
| EX-20261224-DP | 개선 계획 2차 2단계 자료 보호(E03, E06 일부) | 병합 dccd97b·웹 배포·운영 SQL 실행 완료 / 운영 화면 확인 대기 | 공유본 이전 버전 비교·복원, 개인 원본 열기, Write Studio 휴지통 | [실행 기록](executions/2026-12-24-data-protection.md) |

E01-2 OS 실제 사용자 업무 smoke는 미완료입니다(2026-12-20 Linux 설치형 부분 수행, Windows·Mac·실계정 미실행). E03·E06은 2026-12-24에 일부를 구현했으며 나머지는 실행 기록의 남은 범위를 따릅니다. 설치형 실제 WBS/인증/파일 전체 업무 검증(E04), SQLite(E08), 정식 서명·업데이트(E09)를 이번 CI 작업의 성과로 합치지 않습니다.

Google Drive 관리본: https://docs.google.com/document/d/1MlDTmo4AN__Z8k1PZyX6ml3ETsbDXIhT8VjlUxfmCsA/edit (Portal 폴더, 기존 이력에 후속 실행을 추가).


## 2026-12-10 Claude 캡처 비교: 위젯 데이터 탭과 표시·작업 메뉴

[위젯 비교 개선 실행 기록](executions/2026-12-10-widget-comparison.md): 원본/보조 탭, lim 기준선, 메뉴·복사·표시 설정 구현. 실행 결과와 미검증 범위는 해당 기록을 기준으로 한다.

2026-12-10 완료 근거: 최종 위젯 비교 소스b0d24a0의6묶음26명령, 웹 Pages, Windows/Linux/Mac ARM/Intel 프리뷰 빌드 통과. [상세 기록](executions/2026-12-10-widget-comparison.md)과 [구조화 결과](executions/2026-12-10-widget-comparison-evidence.json)를 보존한다. 사용자 로그인 브라우저 직접 조작은 도구 미연결로 미검증이다.

2026-12-10 최종 관문 상태 추가: [gh-pages 품질 관문](https://github.com/3hs3624/portal01/actions/runs/48475303716)의 설계/6묶음26명령/release-ready는 성공했고, deploy만 Pages source를 workflow로 바꾸는 단계에서 저장소 소유자 권한 부족으로 실패했다(job148909996645). 기존 [branch Pages 배포](https://github.com/3hs3624/portal01/actions/runs/48475301361)는 별도 성공했고, 해당 위젯 웹 게시를 되돌리지 않았다. workflow Pages 설정/배포 관문 활성화는 미완료로 보존한다. 이는 자동 승인 검토 거절이 아니라 GitHub Pages 설정 권한 제한이다.

2026-12-13 배포 관문 활성화: 저장소 소유자가 Settings > Pages의 Source를 GitHub Actions로 변경했고, `github-pages` 환경의 배포 허용 브랜치가 `gh-pages` 하나임을 확인했다(`quality-gate.yml`·`restore-web-release.yml`의 deploy는 모두 gh-pages 기준이므로 main은 추가하지 않음). 소유자 승인 후 [gh-pages 품질 관문](https://github.com/3hs3624/portal01/actions/runs/48475303716)의 실패 작업만 재실행했고, deploy(job151077903508)의 "Use tested workflow deployment…"를 포함한 전 단계가 성공했다. github-pages 배포 8512924723(소스 b0d24a0) 상태는 success, 대상 URL은 https://3hs3624.github.io/portal01/ 이다. 이 세션 네트워크에서 사이트 직접 접속은 차단되어 화면 응답은 미검증이다. 위 2026-12-10 "workflow Pages 설정/배포 관문 활성화 미완료" 항목은 이 기록으로 완료 처리한다.

| EX-20261224-CB | 설정 묶음(개발계 설정을 운영계로 배포) | 구현·로컬 검증 / 운영 SQL 적용 전 | 업무 규칙·역할·권한·필요 승인 수·대시보드·지표 내보내기, 비교, 승인 적용, 되돌리기 요청, 조직 배포 대시보드 | [실행 기록](executions/2026-12-24-config-bundle.md) |
