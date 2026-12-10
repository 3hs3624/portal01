# Portal01 개선 실행 이력

관리 위치: 내 드라이브 > ChatGPT > Portal. 기준일 2026-11-16(KST).

계획은 improvement-roadmap.md, 실제 실행은 이 파일과 executions/<날짜>-<항목>.md로 관리합니다. 항목을 완료로 바꾸기 전에 변경 파일/커밋, 실제 실행 결과, CI/배포 근거, 계획 대비 차이, 남은 범위와 복구 경로를 기록합니다. 계획 문구를 덮어써 과거 계획을 없애지 않습니다. 같은 기능을 다시 수정하면 새 이력 행을 추가합니다.

| 실행 ID | 계획 | 상태 | 실행 범위 | 근거 |
|---|---|---|---|---|
| EX-20261210-WIDGET | WriteStudio 차트·일정 위젯 | 구현/검증 중 | 외부참조연결,데이터/이미지/차트/간트/폭/보관 | [상세](executions/2026-12-10-widgets.md) |
| EX-20261126-MANUAL | 시스템관리 위 사용자 매뉴얼 | 웹 게시·회귀·4OS 개발판 검증 완료 | 35문서112절,검색/분류/목차/직접링크/실패복구/모바일 | [실행 기록](executions/2026-11-26-manual.md) |
| EX-20261118-DOC | REA 산출물 구조 적용과 상세 문서 작성 | 문서 작성·발행 확인 완료 | 5폴더, 대응17문서(신규15+기존2), 기존 네 정의서/ZIP 포함22파일. 제품 배포/운영검수 아님 | [산출물 안내](../deliverables/README.md), [발행ID/검증](../deliverables/drive-publication.json) |
| EX-20261116-E01 | E01 핵심 업무 회귀·릴리스 판정 | 구현·회귀 검증 완료 / 웹 활성화 대기 | 6개 suite·24개 명령 묶음, 동일 커밋 증거 검증, 웹 배포/설치형 패키징 의존성, 실패·복구 시험 | [상세 실행 기록](executions/2026-11-16-e01.md) |
| 다음 | E02 외부 백업·새 환경 복원 | 대기 | E01 통과 후 착수; 현재 완료로 표시하지 않음 | [계획](improvement-roadmap.md) |

E01-2 OS 실제 사용자 업무 smoke는 미완료입니다. E03~E12는 기존 계획의 미착수 항목입니다. 설치형 실제 WBS/인증/파일 전체 업무 검증(E04), SQLite(E08), 정식 서명·업데이트(E09)를 이번 CI 작업의 성과로 합치지 않습니다.

Google Drive 관리본: https://docs.google.com/document/d/1MlDTmo4AN__Z8k1PZyX6ml3ETsbDXIhT8VjlUxfmCsA/edit (Portal 폴더, 기존 이력에 후속 실행을 추가).
