# 고객사 구축 키트

새 고객사의 포털을 설치할 파일 묶음을 설정 파일 하나로 만듭니다. 기존 포털의 동작이나 운영 서버는 바꾸지 않습니다.

처음 설치하는 사람은 [포털 설치 매뉴얼](../docs/manual/install-guide.md)을 봅니다. 방법 고르기, 준비, 설치, 점검, 백업, 문제 해결을 방법별로 설명합니다. 이 폴더의 설치 절차를 바꾸면 매뉴얼도 함께 고칩니다.

## 만들기

1. `customer.example.json`을 `customer-kit/customers/<이름>.json`으로 복사해 네 값을 채웁니다. 이 폴더는 커밋되지 않습니다.
   - `name`: 폴더 이름으로 쓸 영문 이름
   - `siteOrigin`: 포털을 올릴 웹 주소(경로 없이)
   - `supabaseUrl`: 고객사 Supabase 프로젝트 주소
   - `publishableKey`: 공개 키. 비밀 키를 넣으면 만들기를 거부합니다.
2. 저장소 루트에서 실행합니다. Python 3.9 이상과 Git이 필요합니다.

```sh
python scripts/build_customer_kit.py --config customer-kit/customers/<이름>.json
python scripts/build_customer_kit.py --verify work/customer/<이름>
```

결과 폴더의 `INSTALL.md`에 고객사 주소가 채워진 설치 순서가 있습니다.

| 결과 | 내용 |
|---|---|
| `web/portal01` | 접속 주소와 접속 허용 정책을 고객사 값으로 바꾼 웹 파일 |
| `database` | 전체 설치 SQL, 설치 확인 SQL, 첫 관리자 SQL, 단계별 원본 |
| `supabase` | 허용 주소를 고객사 값으로 바꾼 서버 함수 3개 |
| `tools` | 서버 백업·복원 도구 |
| `kit.json` | 원본 커밋과 파일별 해시 |

## Docker 자체 서버용 만들기

고객사가 Supabase 클라우드 대신 자체 서버를 쓰면 `customer.docker.example.json`을 복사해 `name`과 `siteOrigin`만 채웁니다. 만드는 명령은 같습니다. 접속 키는 고객사 서버에서 만들기 때문에 설정에 넣지 않습니다.

| 결과 | 내용 |
|---|---|
| `ap` | AP 서버의 Docker 구성과 웹 파일, 서버 기능 3개 |
| `db` | DB 서버(표준 PostgreSQL 17)의 Docker 구성, 설치 SQL, 백업 도구 |
| `setup.sh` | 비밀번호·접속 키·DB 연결 인증서를 만드는 도구 |
| `INSTALL.md` | 설치·백업·복원·버전 올리기 순서 |

### PC 한 대용

`customer.docker-pc.example.json`의 `target`은 `docker-pc`이고 주소는 `http://localhost:포트`입니다. 결과 폴더의 `install.cmd` 하나로 비밀값 생성, AP·DB 시작, 설치, 첫 관리자 지정을 끝냅니다. 도메인·인증서·메일 서버 대신 PC 전용 주소와 로컬 메일함(포트 +1)을 씁니다. 서버용 파일에 `customer-kit/docker-pc`의 파일을 더해 만듭니다. 이미 설치한 PC에서는 새 압축을 새 폴더에 풀고 같은 `install.cmd`를 실행하면 자료를 유지한 채 업데이트합니다.

원본은 `customer-kit/docker`와 `customer-kit/docker-pc`에 있습니다. 바꾸면 `python tests/customer_docker.py`와 `python tests/customer_docker_pc.py`(PowerShell 필요)로 실제 컨테이너 설치부터 복원까지 확인합니다. Docker, `openssl`, `CHROMIUM_BIN`이 필요합니다.

## SQL을 추가하거나 바꿀 때

1. `install-order.json`에 새 단계를 넣습니다. `scripts/spec_catalog.py`의 목록도 같이 바꿉니다. 설치된 서버에서 다시 실행해도 자료가 바뀌지 않는 파일에만 `"rerun": true`를 적습니다. PC용 업데이트는 이 표시가 있는 단계만 자동으로 적용합니다.
2. `node scripts/build_install_check.mjs`로 확인 SQL을 다시 만듭니다. 준비는 `npm ci --prefix ci`와 `PGLITE_MODULE` 지정입니다.
3. `customer_install_sql`, `customer_backup` 검사가 빈 데이터베이스 설치와 백업·복원을 확인합니다.

## 제한

- 웹 경로는 `/portal01/`로 고정입니다.
- 로고·상호 등 화면 문구는 바꾸지 않습니다.
- 설치형(Electron) 고객사판은 만들지 않습니다.
- Supabase 프로젝트 생성, 메일 설정, SQL 실행, 웹 서버 업로드는 담당자가 합니다.
