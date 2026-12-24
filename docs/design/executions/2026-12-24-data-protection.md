# EX-20261224-DP 자료 보호: 공유본 복원과 휴지통

- 계획: [improvement-roadmap.md](../improvement-roadmap.md) 12절 2단계, E03과 E06의 삭제 복구.
- 기준: main 7c5a7e8.

## 계획 대비 구현

| 계획 항목 | 구현 | 상태 |
|---|---|---|
| 소유자 전용 버전 목록·미리보기 | `portal_item_versions` list/get, 세 앱의 `이전 버전` 대화상자와 나란히 비교 | 구현·검증 |
| 현재본 백업 후 복원 | 고른 버전과 현재본을 한 트랜잭션에서 교환, 감사 로그 `share_restore` | 구현·검증 |
| expected revision 보호 | 복원과 기존 저장이 같은 행 잠금·revision 검사를 사용 | 구현·검증 |
| 권한 회수·타 계정·부여 전 기록 거부 | 소유자 외에는 목록·내용·복원을 같은 오류로 거부 | 구현·검증 |
| 보관 3개를 무제한처럼 표시 금지 | 대화상자에 최근 3개까지라고 표시 | 구현·검증 |
| 개인 원본/공유 작업공간 동선 | `개인 원본 열기` 추가, 항목 열기는 공유 작업공간 유지 | 구현·검증 |
| 문서·폴더 휴지통 | 작업공간 `trash`, 30일·100개·20MiB, 복원 전 검증 | 구현·검증 |

## 결정

- 이전 버전 조회·복원은 소유자로 제한합니다(E03 권한 결정 유지).
- 기존 `portal_item_share`를 고치지 않고 새 함수로 분리했습니다. 운영에 SQL을 적용하기 전에도 기존 공유가 동작하고, 문제가 생기면 새 함수만 제거하면 됩니다.
- 휴지통은 서버 테이블을 늘리지 않고 작업공간에 넣었습니다. 백업·복구본·저장소 전환에 함께 따라갑니다. 대신 작업공간 100MiB 제한에 포함되므로 휴지통 합계를 20MiB로 제한했습니다.

## 실행 결과 (로컬 Linux)

- 새 테스트 5개: `item_versions_sql.mjs`, `item_versions_ui.py`, `sharing_cloud.cjs`, `trash_model.cjs`, `write_studio_trash.py`.
- `scripts/regression.py` 8 suite·73 명령: 로컬 73/73 통과. PR CI 8 suite도 모두 통과.
- 병합 [PR 25](https://github.com/3hs3624/portal01/pull/25) dccd97b, 웹 배포 [성공](https://github.com/3hs3624/portal01/actions/runs/51511823486).
- 운영 Supabase: 2026-12-24 소유자가 SQL Editor에서 `portal-item-versions.sql`을 실행했고 성공 결과(`Success. No rows returned`)를 화면으로 확인했습니다.
- 운영 화면의 이전 버전 목록, 실제 두 계정의 공유·복원은 미검증입니다.

## 남은 범위와 복구 경로

- 공유본 저장 충돌 때 내 변경을 자동 보관·비교하는 화면, 개인 원본과 공유본의 비교 후 반영.
- E06의 표·DB 키보드와 다중 셀 붙여넣기 통일.
- 업데이트 전에 열린 탭이 저장하면 휴지통 내용이 빠질 수 있습니다. 배포 후 새로고침이 필요합니다.
- Google Drive 사본은 갱신하지 않았습니다.
- 복구: 병합 커밋을 되돌립니다. 이전 화면도 `trash`가 있는 작업공간을 열 수 있지만 다음 저장에서 휴지통이 빠집니다. 서버 함수는 `drop function public.portal_item_versions(text,jsonb)`와 `drop function portal_sharing.version_action(text,jsonb)`로 제거하며 테이블과 자료는 바뀌지 않습니다.
