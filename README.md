# Portal01

Write Studio, Project Management, Insight BI를 제공하는 포털입니다.

- **[기능·UI·UX 설계서](docs/design/README.md)**: 현재 기능, 사용자 흐름, 데이터·권한·오류 처리와 앱별 상세 사양.
- [UI·코드 인벤토리](docs/design/ui-inventory.md): 화면 컨트롤과 블록 메뉴의 코드 기반 목록.
- [설계 변경 이력](docs/design/CHANGELOG.md): 기능 변경과 설계서 반영 기록.
- [공통 저장소 관리](STORAGE-MANAGEMENT.md), [항목 공유](ITEM-SHARING.md), [사용자 관리](USER-MANAGEMENT.md).
- [포털 설치 매뉴얼](docs/manual/install-guide.md): 기존 환경(Supabase + GitHub Pages 또는 웹 서버), PC Docker, 서버 Docker 설치를 처음부터 따라 하는 안내.
- [고객사 구축 키트](customer-kit/README.md): 새 고객사 환경의 설치 파일·확인 SQL·서버 백업. Supabase 클라우드용과 Docker 자체 서버용(AP 서버 + 표준 PostgreSQL).
- [설치형 현재 설계](docs/design/desktop.md): 개발 빌드 범위와 정식 설치형까지 남은 항목.

기능 추가·수정·삭제 시 관련 설계서와 변경 이력을 같은 작업에서 갱신합니다. 작업 규칙은 [AGENTS.md](AGENTS.md), 생성/검증 절차는 [설계서 안내](docs/design/README.md#변경-시-갱신-절차)를 따릅니다.

## 재구현 설계 산출물

다른 개발자를 위한 [화면·기능·코드·테이블정의서와 인수인계](docs/design/handoff.md)를 참조합니다. SQL 컬럼·API·코드/화면 부록은 `python scripts/spec_catalog.py --check`로 확인합니다.
