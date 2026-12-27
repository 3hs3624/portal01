# 내 PC에 포털 설치 (Windows + Docker Desktop)

- 포털: {{SITE_URL}}
- 메일함: http://localhost:{{MAIL_PORT}}
- 원본 버전: {{SOURCE}}

도메인, HTTPS 인증서, 메일 서버가 필요 없습니다. 모든 주소는 이 PC에서만 열립니다. 자료는 이 PC의 Docker 안에 저장되며 외부 Supabase로 가지 않습니다.

## 설치

1. 압축을 `C:\portal`처럼 계속 둘 위치에 풉니다.
2. Docker Desktop을 열고 `Engine running` 표시를 확인합니다.
3. `install.cmd`를 두 번 누릅니다. Windows가 게시자를 확인할 수 없다고 하면 `추가 정보` > `실행`을 고릅니다.
4. 관리자로 쓸 이메일을 입력합니다.
5. 포털과 메일함이 열리면 포털에 그 이메일을 입력하고, 메일함에 온 8자리 코드로 로그인합니다.

**확인**: 창에 `설치가 끝났습니다`가 나오고, 로그인하면 왼쪽 메뉴에 시스템관리가 보입니다.

## 이미 설치한 PC에서 새 버전으로 바꾸기

설치와 같습니다. 새 압축을 아무 새 폴더에 풀고 Docker Desktop을 켠 상태에서 그 폴더의 `install.cmd`를 두 번 누릅니다.

- 이전 설치 폴더를 스스로 찾아 비밀번호와 접속 키를 이어받습니다. 이메일은 다시 묻지 않고 문서·프로젝트·사용자는 그대로입니다.
- 데이터베이스에 새 기능을 추가해야 하면 먼저 새 폴더의 `db\backup`에 백업합니다. 백업에 실패하면 데이터베이스를 바꾸지 않고 멈춥니다.
- 이후에는 새 폴더만 씁니다. 이전 폴더의 `db\backup`에 있는 백업은 옮기지 않으므로, 필요하면 복사한 뒤 이전 폴더를 지웁니다.
- 이전 설치 폴더를 찾지 못했다고 나오면 새 압축을 이전 폴더에 덮어 풀고 그 폴더의 `install.cmd`를 실행합니다.

**확인**: `설치가 끝났습니다`가 나오고, 이전 계정으로 로그인하면 자료가 그대로 보입니다.

## 다시 실행

중간에 실패하면 원인을 해결하고 `install.cmd`를 다시 실행합니다. 이미 만든 자료와 비밀값은 바뀌지 않습니다.

## 매일 쓰기

- Docker Desktop이 켜지면 포털도 자동으로 시작됩니다. Docker Desktop의 Settings > General에서 로그인할 때 자동 시작을 켜 두면 편합니다.
- 화면의 저장소 이름 `Supabase`는 이 PC의 PostgreSQL을 뜻합니다.
- 메일함은 이 PC에서 보낸 메일만 보여 줍니다. 초대 메일도 여기로 오며 실제 받는 사람에게는 가지 않습니다.
- DB 도구로 볼 때는 `localhost`, 포트 `15432`, 사용자 `postgres`, 비밀번호는 `db/.env`의 `POSTGRES_PASSWORD`를 씁니다.

## 백업과 복원

`backup.cmd`를 두 번 누르면 `db\backup`에 백업 폴더가 생깁니다. 다른 드라이브에도 복사해 둡니다.

복원은 현재 자료를 모두 지우고 진행합니다. 이 폴더에서 PowerShell을 열고 실행합니다.

```sh
docker compose down -v
docker compose up -d --wait
docker compose run --rm installer schema
docker compose run --rm tools restore /backup/<백업 폴더> --confirm localhost:8080
```

## 개발계로 쓰기

이 PC에서 정한 업무 규칙·역할·대시보드를 운영 포털로 옮길 때는 Insight BI의 설정에 있는 `설정 묶음`에서 파일을 내려받아 운영 포털의 같은 화면에서 가져옵니다. 계정, 문서, 프로젝트, 데이터는 파일에 담기지 않습니다. 두 포털의 버전이 다르면 가져오기가 거부될 수 있으므로 운영 포털이 바뀌면 이 PC도 새 버전으로 바꿉니다.

## 바꾸거나 지우기

| 하려는 일 | 방법 |
|---|---|
| 멈추기 / 다시 시작 | 이 폴더에서 `docker compose stop` / `docker compose start` |
| 실제 메일로 코드 받기 | `ap/.env`의 `SMTP_` 값을 메일 서버 정보로 바꾸고 `docker compose up -d` |
| 모두 지우기(자료 포함) | 이 폴더에서 `docker compose --profile tools down -v` |

`ap/.env`, `db/.env`, `db/tls`에는 비밀번호가 있으므로 다른 사람에게 보내지 않습니다.

## 제한

- 다른 PC나 휴대폰에서는 접속할 수 없습니다. 여러 사람이 쓰려면 도메인과 인증서가 있는 서버용 구성을 설치합니다.
- PC가 고장 나면 자료도 사라지므로 백업을 다른 곳에 둡니다.
