# EX-20261224-QS 품질·보안 정비

- 계획: [improvement-roadmap.md](../improvement-roadmap.md) 12절 1단계.
- 기준: main 1b78dde.

## 계획 대비 구현

| 계획 항목 | 구현 | 상태 |
|---|---|---|
| 회귀 밖 테스트 26개 편입 | `browser-portal`(8), `browser-studio`(12), `unit`(처리기 3), `sql`(3). 브라우저 경로를 `CHROMIUM_BIN`으로 통일, `pglast` 8.9 고정. 등록 누락은 `release_gate.py`가 차단 | 구현·검증 |
| 실패하던 테스트 2개 | `auth_links.py`: CSP가 막는 문자열 평가 대기를 화면 확인으로 변경. `write_studio_hierarchy.py`: 화면에서 숨긴 선택 상자 대신 레이아웃 버튼 사용, 직접 편집을 끄면 보기 설정 버튼이 없는 현재 동작으로 기대값 정정. 두 건 모두 제품 결함 아님 | 구현·검증 |
| 외부 라이브러리 교체 | DOMPurify 3.3.1→3.5.2, Mermaid 10.9.3→12.4.1, ECharts 6.0.0→6.1.0, jsPDF 3.0.3→4.2.1 | 구현·검증 |
| 정기 취약점 점검 | `ci/vendor`, `scripts/vendor_audit.py`, `vendor-audit.yml`(매주 월요일·PR) | 구현·로컬 실행 |
| CSV 행 수 오류 | 제목 줄을 데이터로 세던 검사를 수정 | 구현·검증 |
| 설치형 저장 전 닫기 | `will-prevent-unload` 확인 대화상자 | 구현·Linux 검증(응답 모의) |
| 이력·리스크 정정 | M7 운영 적용 상태, PR-01·PR-02 종료, PR-13·PR-14 추가 | 완료 |

## 실행 결과 (로컬 Linux)

- `scripts/regression.py` 8 suite·68 명령: 로컬 68/68 통과. PR CI도 8 suite 전부와 `vendor-audit` 통과.
- 병합 [PR 23](https://github.com/3hs3624/portal01/pull/23) 7d257e8, 웹 배포 [성공](https://github.com/3hs3624/portal01/actions/runs/51489902506). 배포된 사이트의 직접 접속 확인은 작업 환경의 네트워크 제한으로 미검증입니다.
- 설치형 [개발판 실행](https://github.com/3hs3624/portal01/actions/runs/51488483791): Windows, Linux, Mac Intel, Mac ARM의 스모크·창 시험·패키징 통과. Mac ARM은 1차 실행이 GitHub 실행 장비 부족으로 취소되어 재실행에서 통과했습니다.
- `scripts/vendor_audit.py`: 6개 파일 일치, 차단 대상 취약점 0건. 참고로 남은 항목은 KaTeX 0.16.22(낮음)와 ExcelJS의 `unzipper`·`uuid`(브라우저 파일에 해당 기능이 없거나 쓰지 않음)입니다.
- `desktop`: `npm test` 4/4, `window-smoke.cjs` PASS 4줄.

## 남은 범위와 복구 경로

- 취약점이 이 포털에서 실제로 악용되는지는 시험하지 않았습니다.
- Mermaid 파일이 3.3MB에서 5.8MB로 커졌습니다. 다이어그램이 있는 문서에서만 내려받습니다.
- ExcelJS는 4.4.0이 최신이라 교체하지 않았습니다. Google Drive 사본은 갱신하지 않았습니다.
- 문제가 생기면 이 변경의 병합 커밋을 되돌립니다. 데이터 형식과 서버 SQL은 바뀌지 않았습니다.
