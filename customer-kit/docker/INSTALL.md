# {{NAME}} 포털 Docker 설치 안내

- 접속 주소: {{SITE_URL}}
- 원본 버전: {{SOURCE}}

| 서버 | 폴더 | 구성 |
|---|---|---|
| AP 서버 | `ap` | 웹 화면·HTTPS(nginx), 로그인(GoTrue), 데이터 API(PostgREST), 파일 저장(storage-api), 서버 기능(Node.js) |
| DB 서버 | `db` | 표준 PostgreSQL 17, 로그 정리, 백업 도구 |

DB에는 확장 기능을 설치하지 않습니다. 사용자는 AP 서버에만 접속하고, DB 서버는 AP 서버에서만 접속합니다. 순서대로 진행하고 각 단계의 **확인**이 맞지 않으면 다음으로 넘어가지 않습니다.

## 1. 서버 준비

1. 두 서버에 Docker Engine 25 이상과 Compose 플러그인을 설치합니다. AP와 DB를 한 서버에 둘 수도 있습니다.
2. 접속 주소 `{{SITE_HOST}}`가 AP 서버를 가리키도록 DNS를 등록합니다.
3. 방화벽을 아래처럼 엽니다. Docker가 연 포트는 서버의 ufw 설정을 지나칠 수 있으므로 서버 밖의 방화벽에서도 막습니다.

| 출발 | 도착 | 포트 |
|---|---|---|
| 사용자 | AP 서버 | 443, 80 |
| AP 서버 | DB 서버 | 5432 |
| AP 서버 | 메일 서버 | SMTP 포트 |
| DB 서버 | AP 서버 | 443(백업할 때 첨부 파일을 받음) |

**확인**: 두 서버에서 `docker compose version`이 실행됩니다.

## 2. 비밀값 만들기

이 폴더에서 한 번만 실행합니다. `openssl`이 필요합니다. 주소는 AP 서버가 DB 서버에 접속할 때 쓰는 내부 IP나 이름입니다.

```sh
sh setup.sh <DB 서버 내부 주소>
```

1. `ap/.env`의 `SMTP_` 값을 채웁니다. 로그인할 때마다 메일로 인증코드를 보내므로 메일 서버가 꼭 필요합니다.
2. `ap/certs`에 접속 주소의 인증서를 `fullchain.pem`, `privkey.pem` 이름으로 넣습니다.
3. 접속 주소의 인증서를 사내 인증기관에서 받았다면 그 기관의 인증서를 `db/tools-ca.pem`에 넣습니다.
4. `ap` 폴더는 AP 서버로, `db` 폴더는 DB 서버로 옮깁니다. 숨김 파일 `.env`도 함께 옮기고, 옮긴 뒤 다른 곳에 남은 사본을 지웁니다.

`.env` 두 개와 `db/tls`는 암호화된 별도 위치에도 보관합니다. 메일이나 메신저로 보내지 않습니다.

**확인**: `ap/.env`, `db/.env`, `ap/certs/fullchain.pem`이 있습니다.

## 3. 시작과 설치

DB 서버의 `db` 폴더에서 실행합니다.

```sh
docker compose up -d --wait
```

AP 서버의 `ap` 폴더에서 실행합니다.

```sh
docker compose up -d --wait
```

다시 DB 서버의 `db` 폴더에서 실행합니다. 중간에 실패하면 아무것도 남지 않으므로 원인을 해결하고 다시 실행합니다.

```sh
sh install.sh
```

**확인**: 마지막 표의 상태가 `정상`이고 {{SITE_URL}} 에서 로그인 화면이 열립니다.

## 4. 첫 관리자

1. AP 서버의 `ap` 폴더: `sh create-user.sh <관리자 이메일>`
2. DB 서버의 `db` 폴더: `sh first-admin.sh <관리자 이메일>`
3. 포털에서 그 이메일로 인증코드를 받아 로그인합니다.

**확인**: 왼쪽 메뉴에 시스템관리가 보입니다. 이후 사용자는 시스템관리에서 초대하고, 관리자는 두 명 이상으로 늘립니다.

## 5. 기능 점검

| 점검 | 정상 결과 |
|---|---|
| 두 번째 사용자 초대 후 메일의 링크를 열고 인증코드로 로그인 | 로그인되고 시스템관리는 보이지 않음 |
| Write Studio에서 문서를 쓰고 저장소를 Supabase로 선택 | 저장 완료 표시, 다른 브라우저에서도 같은 문서가 열림 |
| 문서를 두 번째 사용자에게 보기 권한으로 공유 | 열리지만 저장은 거부됨 |
| Project Management에서 Excel 파일이 있는 프로젝트 저장 | 오류 없이 저장됨 |
| 두 서버를 각각 재부팅 | 자동으로 다시 시작되고 자료가 그대로임 |

화면의 저장소 이름 `Supabase`는 이 서버의 PostgreSQL을 뜻합니다. 자료는 외부 Supabase 서비스로 가지 않습니다.

## 6. 백업

DB 서버의 `db` 폴더에서 실행합니다. 계정·문서·프로젝트·대시보드·공유·로그와 AP 서버의 첨부 파일을 함께 받습니다.

```sh
docker compose run --rm tools backup --out /backup
docker compose run --rm tools verify /backup/<만들어진 폴더>
```

파일은 `db/.env`의 `BACKUP_DIR`에 만들어집니다. 개인정보가 들어 있으므로 암호화된 위치를 쓰고 다른 장비에도 복사합니다. 자동 예약과 오래된 백업 삭제는 하지 않으므로 서버의 작업 스케줄러에 등록하고 보관 기간을 정합니다. 매일 02:30 실행 예:

```
30 2 * * * cd <db 폴더> && docker compose run --rm -T tools backup --out /backup >> backup.log 2>&1
```

백업한 시점 이후의 자료는 복구할 수 없습니다. 더 짧은 간격이 필요하면 PostgreSQL WAL 보관을 별도로 구성합니다.

**확인**: `확인 완료`와 계정·표·첨부 개수가 나옵니다.

## 7. 복원

**빈 새 서버**에만 합니다. 1~3단계를 마치고 4단계(첫 관리자)는 하지 않은 상태에서, 백업 폴더를 새 서버의 `BACKUP_DIR`에 넣고 실행합니다. 사용 중인 서버에서는 실행이 거부됩니다.

```sh
docker compose run --rm tools restore /backup/<백업 폴더> --confirm {{SITE_HOST}}
```

첨부 파일에서 멈췄다면 `restore` 대신 `restore-files`를 실행합니다.

**확인**: `첨부 파일 복원 완료`가 나오고 기존 계정으로 로그인됩니다. 적어도 분기에 한 번 시험 서버에서 연습합니다.

## 8. 버전 올리기

1. 먼저 백업합니다.
2. 새 키트에 기존 `ap/.env`, `ap/db-ca.crt`, `ap/certs`, `db/.env`, `db/tls`, `db/tools-ca.pem`을 복사합니다. `setup.sh`는 다시 실행하지 않습니다.
3. DB 서버에서 `docker compose up -d --wait`와 `sh install.sh`를 실행합니다.
4. `없음`이나 `내용 다름`이 나오면 `조치`에 적힌 번호의 파일을 `db/sql/steps`에서 찾아, `db/sql/rerun.txt`에 있는 것만 번호 순서대로 적용합니다. 다시 실행해도 자료가 바뀌지 않는 단계의 목록입니다. 예: `docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres < sql/steps/14-config-bundle.sql`
5. AP 서버에서 `docker compose up -d --wait --force-recreate`를 실행합니다.

PostgreSQL의 주 버전(17 → 18)은 이미지 이름만 바꾸면 시작되지 않습니다. 백업한 뒤 새 버전 서버에 복원합니다.

인터넷이 막힌 서버는 다른 PC에서 `docker compose pull`과 `docker compose --profile tools build`를 실행하고, `docker save`로 저장한 이미지를 `docker load`로 옮깁니다.

## 9. 문제 확인

| 증상 | 확인할 것 |
|---|---|
| AP 구성요소가 시작되지 않음 | `docker compose ps`, `docker compose logs auth rest storage`, DB 서버 주소와 5432 방화벽 |
| 인증코드 메일이 오지 않음 | `docker compose logs auth`, SMTP 값, 시간당 발송 한도 `MAIL_PER_HOUR` |
| 첨부 저장 실패 | `docker compose logs storage functions`, AP 서버의 디스크 여유 |

AP 서버 `ap/.env`의 `SERVICE_ROLE_KEY`와 `JWT_SECRET`은 모든 자료에 접근할 수 있는 값입니다. 유출되면 두 서버를 막고 비밀값을 새로 만들어야 합니다.

`docker compose down -v`는 자료를 모두 지웁니다. 서버를 멈출 때는 `-v` 없이 실행합니다.

## 10. 인수 기록

| 항목 | 값 |
|---|---|
| 설치일 / 담당자 | |
| 설치 확인 결과 / 기능 점검 결과 | |
| 첫 백업 위치 / 복원 연습일 | |
| 비밀값 보관 위치 / 인증서 만료일 | |
