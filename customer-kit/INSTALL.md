# {{NAME}} 포털 설치 안내

- 접속 주소: {{SITE_URL}}
- 데이터 서버: {{SUPABASE_URL}}
- 원본 버전: {{SOURCE}}

순서대로 진행합니다. 각 단계의 **확인**이 맞지 않으면 다음 단계로 넘어가지 않습니다. 비밀번호와 `service_role` 키는 이 폴더의 어떤 파일에도 적지 않습니다(8단계의 `.env` 제외).

## 1. Supabase 프로젝트 준비

1. 고객사 전용 프로젝트를 새로 만듭니다. 다른 고객사와 같은 프로젝트를 쓰지 않습니다.
2. 요금제를 정합니다. 무료 요금제는 자동 백업이 없고 1주일 동안 사용이 없으면 멈춥니다. 업무용은 Pro 이상을 권합니다.
3. 프로젝트 주소가 위의 데이터 서버 주소와 같은지 봅니다.

**확인**: SQL Editor에서 `select 1;`이 실행됩니다.

## 2. 데이터베이스 설치

1. SQL Editor의 새 쿼리에 `database/install.sql` **내용 전체**를 붙여 넣고 한 번 실행합니다. 파일 이름이 아니라 내용을 붙여 넣습니다.
2. 이어서 `database/install-check.sql` 내용을 실행합니다.

설치는 한 묶음으로 처리되어 중간에 실패하면 아무것도 남지 않습니다. 오류를 해결한 뒤 처음부터 다시 실행하면 됩니다. "이미 포털이 설치된 서버입니다"가 나오면 다시 설치하지 않고 확인 SQL만 실행합니다.

**확인**: 확인 결과의 첫 줄 상태가 `정상`입니다.

## 3. 서버 함수 배포

[Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started)를 설치하고 이 폴더에서 실행합니다.

```sh
supabase login
supabase secrets set PORTAL_ORIGIN={{SITE_ORIGIN}} --project-ref {{PROJECT_REF}}
supabase functions deploy portal-user-invite --project-ref {{PROJECT_REF}} --no-verify-jwt
supabase functions deploy portal-user-delete --project-ref {{PROJECT_REF}} --no-verify-jwt
supabase functions deploy portal-project-assets --project-ref {{PROJECT_REF}} --no-verify-jwt
```

`--no-verify-jwt`는 플랫폼의 이전 방식 검사만 끕니다. 로그인과 권한은 함수 안에서 항상 검사합니다. 함수는 `SUPABASE_ANON_KEY`와 `SUPABASE_SERVICE_ROLE_KEY`를 쓰므로 프로젝트의 legacy API 키를 끄지 않습니다.

**확인**: Dashboard의 Edge Functions에 세 함수가 보입니다.

## 4. 로그인 메일 설정

1. 고객사 SMTP를 먼저 연결합니다. 기본 메일은 Supabase 프로젝트 팀원에게만, 시간당 2통까지만 발송됩니다. 2026-06-03 이후 만든 무료 프로젝트는 SMTP를 연결하기 전에는 메일 템플릿을 고칠 수 없습니다. [공식 안내](https://supabase.com/docs/guides/auth/auth-smtp)
2. Authentication의 메일 템플릿에서 **Magic link or OTP**와 **Confirm sign up**에 `{{ .Token }}`을 넣습니다. 포털은 메일의 숫자 코드로 로그인합니다.
3. Authentication > URL Configuration에서 Site URL과 Redirect URLs를 모두 `{{SITE_URL}}`로 지정합니다.
4. 새 계정의 직접 가입(Allow new users to sign up)은 끕니다. 사용자는 관리자가 초대합니다.

**확인**: 저장한 주소의 끝에 `/portal01/`이 있습니다.

## 5. 웹 파일 올리기

`web` 폴더 안의 `portal01` 폴더를 고객사 웹 서버의 최상위에 그대로 올립니다. 폴더 이름은 바꾸지 않습니다. HTTPS가 필요하며 별도의 서버 프로그램은 필요 없습니다.

**확인**: {{SITE_URL}} 에서 로그인 화면이 열립니다. 아직 로그인하지 않습니다.

## 6. 첫 관리자 지정

1. Authentication > Users에서 관리자 이메일로 계정을 만들고 이메일 확인 완료(Auto Confirm)로 처리합니다.
2. `database/first-admin.sql`의 이메일을 그 주소로 바꿔 SQL Editor에서 실행합니다.
3. 포털에서 그 이메일로 인증코드를 받아 로그인합니다.

**확인**: 왼쪽 메뉴에 시스템관리가 보입니다. 이후 관리자는 두 명 이상으로 늘리는 것을 권합니다.

## 7. 기능 점검

| 점검 | 정상 결과 |
|---|---|
| 시스템관리 > 사용자 초대로 두 번째 사용자 초대 | 메일이 오고 인증코드로 로그인됨 |
| 두 번째 사용자의 메뉴 | 시스템관리가 보이지 않음 |
| Write Studio에서 문서를 쓰고 저장소를 Supabase로 선택 | 상단에 Supabase 저장 완료 표시 |
| 다른 브라우저에서 같은 계정으로 로그인 | 같은 문서가 열림 |
| 문서를 두 번째 사용자에게 보기 권한으로 공유 | 열리지만 저장은 거부됨 |
| 공유한 문서를 한 번 고친 뒤 `이전 버전` | 고치기 전 내용이 목록에 있음 |
| Project Management에서 Excel 파일이 있는 프로젝트 저장 | 오류 없이 저장됨 |
| Insight BI에서 CSV 업로드 후 저장 | 다시 열어도 대시보드가 유지됨 |

## 8. 서버 백업

Node.js 20.6 이상과 PostgreSQL 클라이언트(`pg_dump`, `psql`)가 필요합니다. 클라이언트 버전은 서버 버전과 같거나 높아야 합니다.

1. `tools/env.example`을 `.env`로 복사해 값을 채웁니다. 연결 문자열은 Dashboard의 Connect에서 5432 포트인 것을 씁니다.
2. 이 폴더에서 실행합니다. 백업 위치는 저장소 밖의 접근이 제한된 폴더로 정합니다.

```sh
node --env-file=.env tools/backup.mjs backup --out <백업을 둘 폴더>
node tools/backup.mjs verify <만들어진 백업 폴더>
```

백업에는 계정, 권한, 문서, 프로젝트, 대시보드, 공유, 로그, 프로젝트 첨부 파일이 들어갑니다. 개인정보가 포함되므로 암호화된 위치에 두고 보관 기간을 정합니다. 자동 예약은 하지 않으므로 고객사 작업 스케줄러에 같은 명령을 등록합니다. Supabase의 자동 백업에는 첨부 파일 자체가 들어가지 않으므로 Pro에서도 이 백업을 함께 둡니다. [공식 안내](https://supabase.com/docs/guides/platform/backups)

백업에 없는 것: 로그인 중인 세션, 메일·SMTP·URL 설정, API 키, 서버 함수, 사용자 PC의 브라우저·폴더 파일.

**확인**: `확인 완료`와 계정·표·첨부 개수가 나옵니다.

## 9. 복원

복원은 **빈 새 프로젝트**에만 합니다. 사용 중인 서버에는 실행되지 않습니다.

1. 새 Supabase 프로젝트의 주소로 구축 키트를 다시 만들고 1~5단계를 진행합니다. 6단계(첫 관리자)는 하지 않습니다.
2. `.env`를 새 프로젝트의 값으로 바꾸고 실행합니다. `<새 프로젝트 주소>`는 `https://`를 뺀 주소입니다.

```sh
node --env-file=.env tools/backup.mjs restore <백업 폴더> --confirm <새 프로젝트 주소>
```

데이터는 한 묶음으로 들어가며 표별 행 수가 백업과 다르면 전부 취소됩니다. 첨부 파일에서 멈췄다면 같은 형식으로 `restore-files`를 실행합니다.

**확인**: `첨부 파일 복원 완료`가 나오고 기존 계정으로 다시 로그인됩니다. 적어도 분기에 한 번 시험 프로젝트로 복원을 연습합니다.

## 10. 이후 버전 올리기

1. 먼저 백업합니다.
2. 새 버전으로 만든 키트의 `database/install-check.sql`을 실행합니다.
3. `없음`이나 `내용 다름`이 나오면 `조치`에 적힌 번호의 파일을 `database/steps`에서 찾습니다. 번호가 낮은 것부터 진행하고, 변경 안내에 다시 실행해도 된다고 적힌 파일만 기존 서버에 실행합니다.
4. 확인 결과가 `정상`이면 서버 함수(3단계)와 웹 파일(5단계)을 새 파일로 바꿉니다.

## 11. 인수 기록

| 항목 | 값 |
|---|---|
| 설치일 / 담당자 | |
| 설치 확인 SQL 결과 | |
| 기능 점검 결과 | |
| 첫 백업 위치 / 복원 연습일 | |
| Supabase 요금제 / 관리 계정 소유자 | |
