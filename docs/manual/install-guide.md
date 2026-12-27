# 포털 설치 매뉴얼

회사 기준양식 Word 문서(3HS-PTL_ES801-06)의 원문이다. 화면 그림은 예시 자료로 찍었다.

## Ⅰ. 개요

### 1. 목적

- 3HS Biz Portal을 처음 설치하는 사람이 이 문서만 보고 설치, 첫 로그인, 점검, 백업까지 마치게 한다.
- 기존 환경(Supabase + 웹 호스팅)과 Docker 환경의 설치 방법을 모두 설명하고, 어떤 방법을 고를지 판단할 기준을 준다.

### 2. 적용 범위

- 새 환경에 포털을 설치하는 작업, 설치한 포털의 백업·복원·버전 올리기에 적용한다.
- 화면의 사용 방법은 다루지 않는다. 사용자 매뉴얼(3HS-PTL_ES801-01~04)을 본다.
- 이미 운영 중인 포털에는 이 문서의 새 설치 절차를 실행하지 않는다. Ⅶ장의 버전 올리기를 따른다.

### 3. 이 문서를 읽는 방법

1. Ⅱ장의 표에서 설치 방법을 하나 고른다.
2. 고른 방법의 장(Ⅲ, Ⅳ, Ⅴ 중 하나)만 처음부터 순서대로 따라 한다.
3. 설치가 끝나면 Ⅵ장의 점검과 Ⅶ장의 백업을 한다.
4. 막히면 Ⅸ장의 문제 해결에서 증상을 찾는다.

| 표시 | 뜻 |
|---|---|
| 확인 | 그 단계가 제대로 끝났는지 판단하는 결과. 맞지 않으면 다음 단계로 가지 않는다 |
| `회색 상자` | 명령이나 설정값. 그대로 복사해 쓴다 |
| `<이름>` | 자기 환경의 값으로 바꾸는 부분. 꺾쇠(< >)도 지운다 |
| ※ | 놓치기 쉬운 주의 사항 |

### 4. 용어

| 용어 | 뜻 |
|---|---|
| Supabase | 로그인, 데이터베이스, 파일 저장을 제공하는 클라우드 서비스 |
| GitHub Pages | GitHub 저장소의 파일을 웹사이트로 보여 주는 서비스 |
| Docker | 프로그램을 필요한 구성과 함께 묶어(컨테이너) 어디서나 같게 실행하는 도구 |
| Docker Desktop | Windows와 Mac에서 Docker를 쓰게 하는 프로그램 |
| AP 서버 / DB 서버 | 화면과 기능을 처리하는 서버 / 자료를 저장하는 서버 |
| SMTP | 메일을 보내는 방식. 메일 서버 주소, 포트, 계정이 필요하다 |
| 인증코드 | 로그인할 때 메일로 받는 숫자. 포털은 비밀번호를 쓰지 않는다 |
| 공개 키 / 비밀 키 | 화면에 들어가도 되는 키(`sb_publishable_`) / 서버에만 두는 키(`service_role`, `sb_secret_`) |
| 구축 키트 | 자기 주소가 채워진 설치 파일 묶음. 명령 하나로 만든다 |

### 5. 확인한 범위

2026-12-27 기준으로 이 문서의 절차를 어디까지 실제로 해 보았는지 밝힌다. "미확인" 항목은 처음 설치할 때 결과를 부록 3에 기록한다.

| 방법 | 확인한 것 | 미확인 |
|---|---|---|
| 1. 기존 환경 | 빈 PostgreSQL에서 설치 SQL, 설치 확인, 백업·복원 자동 시험 | 새 Supabase 프로젝트에서 처음부터 끝까지의 설치 |
| 2. PC Docker | 배포용 압축 파일의 설치, 메일함 로그인, 시스템관리, 백업, 중지·시작을 Linux에서 실행 | 실제 Windows와 Docker Desktop |
| 3. 서버 Docker | 장비 한 대에 AP와 DB를 나누어 설치, 로그인, 공유, 초대, 백업·복원 자동 시험 | 물리적으로 분리된 서버 두 대, 실제 메일 서버와 인증서, 동시 사용자 부하 |

## Ⅱ. 설치 방법 고르기

### 1. 방법 비교

![설치 방법 세 가지의 구성](images/install-methods.png)

그림 1. 설치 방법별 구성과 자료가 저장되는 곳

| 구분 | 방법 1. 기존 환경 | 방법 2. PC Docker | 방법 3. 서버 Docker |
|---|---|---|---|
| 구성 | GitHub Pages나 웹 서버 + Supabase | Windows PC 한 대 | 자체 서버 1~2대(AP, DB) |
| 알맞은 경우 | 서버 없이 여러 사람이 인터넷으로 사용 | 혼자 사용, 개발·시험, 시연 | 자료를 사내에 두고 여러 사람이 사용 |
| 접속 범위 | 인터넷이 되는 모든 곳 | 설치한 PC에서만 | 사내망 또는 공개한 범위 |
| 자료 위치 | Supabase 클라우드 | 그 PC의 Docker | 자체 DB 서버 |
| 준비물 | GitHub 계정, Supabase 계정, 메일 서버 | Docker Desktop | 서버, 도메인, 인증서, 메일 서버 |
| 난이도 | 중간 | 쉬움 | 높음 |
| 백업 | 직접 실행(Pro 이상은 DB 자동 백업 추가) | `backup.cmd` 실행 | 명령 실행, 작업 스케줄러 등록 |
| 설명하는 장 | Ⅲ | Ⅳ | Ⅴ |

### 2. 고르는 순서

1. 나 혼자 쓰거나 시험해 보려는 것이면 방법 2를 고른다.
2. 여러 사람이 쓰고 자료를 외부 클라우드에 둘 수 없으면 방법 3을 고른다.
3. 여러 사람이 쓰고 서버를 직접 운영하지 않으려면 방법 1을 고른다.
4. 결정하기 어려우면 방법 2로 먼저 써 본다.

> 방법 사이에서 자료(문서, 프로젝트, 계정)를 옮기는 절차는 아직 확인하지 않았다. 여러 사람이 쓸 환경은 처음부터 방법 1이나 3으로 설치한다. 업무 규칙과 대시보드 같은 설정은 Ⅶ장의 설정 묶음으로 옮길 수 있다.

> Electron 설치형(데스크톱 앱)은 개발판이므로 이 문서의 설치 방법에 넣지 않았다.

### 3. 설치 파일 만들기

방법 1과 3은 자기 주소가 들어간 구축 키트를 먼저 만든다. 방법 2는 배포받은 `portal-docker-pc-날짜.zip`이 있으면 이 절을 건너뛴다.

준비물: Git, Python 3.9 이상. 인터넷이 되는 PC라면 Windows, Mac, Linux 모두 된다.

1. [Git](https://git-scm.com/downloads)과 [Python](https://www.python.org/downloads/)을 설치한다. Windows의 Python 설치 화면에서는 `Add python.exe to PATH`를 켠다.
2. 터미널을 연다. Windows는 시작 메뉴에서 PowerShell을 찾는다.
3. 원본을 내려받는다.

```
git clone -c core.autocrlf=false https://github.com/3hs3624/portal01.git
cd portal01
```

4. `customer-kit` 폴더 안에 `customers` 폴더를 만들고, 방법에 맞는 예시 파일을 `my-portal.json`이라는 이름으로 복사한다.

| 방법 | 복사할 예시 파일(`customer-kit` 폴더) | 채울 값 |
|---|---|---|
| 1. 기존 환경 | `customer.example.json` | `name`, `siteOrigin`, `supabaseUrl`, `publishableKey` |
| 2. PC Docker | `customer.docker-pc.example.json` | 바꾸지 않아도 된다 |
| 3. 서버 Docker | `customer.docker.example.json` | `name`, `siteOrigin` |

5. 복사한 파일을 메모장으로 열어 값을 채운다. 값의 뜻은 부록 1에 있다.
6. 키트를 만들고 검사한다. Windows에서 `python`이 실행되지 않으면 `py`로 바꾼다.

```
python scripts/build_customer_kit.py --config customer-kit/customers/my-portal.json
python scripts/build_customer_kit.py --verify work/customer/<name에 적은 값>
```

확인: `BUILT`와 `VERIFIED`가 차례로 나오고 `work/customer/<name에 적은 값>` 폴더가 생긴다.

> 방법 1은 Supabase 프로젝트를 만들어야 주소와 키가 나온다. Ⅲ장 1절을 먼저 하고 돌아온다.

> 같은 이름의 결과 폴더가 있으면 만들기를 거부한다. 다시 만들 때는 이전 폴더의 이름을 바꾼다.

## Ⅲ. 방법 1. 기존 환경에 설치 (Supabase + 웹 호스팅)

현재 운영 중인 포털과 같은 구성이다. 화면 파일은 웹에 올리고 로그인, 자료, 첨부 파일은 Supabase가 맡는다.

| 순서 | 할 일 | 하는 곳 |
|---|---|---|
| 1 | Supabase 프로젝트 만들기 | Supabase |
| 2 | 구축 키트 만들기 | 내 PC(Ⅱ장 3절) |
| 3 | 데이터베이스 설치 | Supabase SQL Editor |
| 4 | 서버 함수 배포 | 내 PC의 터미널 |
| 5 | 로그인 메일 설정 | Supabase Authentication |
| 6 | 웹 파일 올리기 | GitHub Pages 또는 웹 서버 |
| 7 | 첫 관리자 지정과 로그인 | Supabase, 포털 |

### 1. Supabase 프로젝트 준비

1. [Supabase](https://supabase.com/dashboard)에 가입하고 로그인한다. 업무용이면 개인 계정이 아닌 회사 공용 계정으로 만든다.
2. `New project`를 눌러 새 프로젝트를 만든다. 다른 서비스와 같은 프로젝트를 쓰지 않는다.
3. 데이터베이스 비밀번호는 새로 만들어 비밀번호 관리 도구에 보관한다. 백업할 때 필요하다.
4. 지역(Region)은 사용자와 가까운 곳을 고른다. 국내 사용자는 서울(`ap-northeast-2`)이 알맞다. 지역은 나중에 바꿀 수 없다고 보고 정한다.
5. 프로젝트가 준비되면 프로젝트 주소(`https://<프로젝트 ID>.supabase.co`)와 Settings > API Keys의 공개 키(`sb_publishable_`로 시작)를 적어 둔다.
6. Ⅱ장 3절로 가서 이 두 값으로 구축 키트를 만든다. `siteOrigin`은 5절에서 고를 웹 주소다. GitHub Pages면 `https://<GitHub 계정>.github.io`이다.

확인: SQL Editor에서 `select 1;`을 실행하면 결과 1이 나온다.

> `sb_secret_`이나 `service_role`로 표시된 키는 설정 파일에 넣지 않는다. 넣으면 키트 만들기가 거부된다.

### 2. 데이터베이스 설치

1. 구축 키트의 `database/install.sql`을 메모장으로 열어 전체를 복사한다(Ctrl+A, Ctrl+C).
2. Supabase의 SQL Editor에서 새 쿼리를 열고 붙여 넣은 뒤 `Run`을 한 번 누른다. 파일 이름이 아니라 내용을 붙여 넣는다.
3. 위험한 명령이 있다는 확인 창이 나오면, 방금 만든 빈 프로젝트가 맞는지 보고 실행한다.
4. 새 쿼리를 하나 더 열어 `database/install-check.sql`의 내용을 붙여 넣고 실행한다.

확인: 결과 첫 줄의 상태가 `정상`이다.

> 설치는 한 묶음으로 처리된다. 중간에 실패하면 아무것도 남지 않으므로 원인을 해결하고 처음부터 다시 실행한다. "이미 포털이 설치된 서버입니다"가 나오면 다시 설치하지 말고 확인 SQL만 실행한다.

### 3. 서버 함수 배포

사용자 초대, 사용자 삭제, 프로젝트 첨부 파일을 처리하는 함수 3개를 올린다. 함수를 올리지 않으면 로그인은 되지만 이 세 기능이 실패한다.

1. [Node.js](https://nodejs.org/) 20.6 이상을 설치한다. 아래 명령의 `npx supabase`는 Supabase 명령 도구를 내려받아 실행한다.
2. 터미널에서 구축 키트 폴더로 이동한다.
3. 아래 명령을 한 줄씩 실행한다. 첫 명령은 브라우저 로그인을 요청한다. `<프로젝트 ID>`는 프로젝트 주소에서 `.supabase.co` 앞부분이다.

```
npx supabase login
npx supabase secrets set PORTAL_ORIGIN=<siteOrigin에 적은 주소> --project-ref <프로젝트 ID>
npx supabase functions deploy portal-user-invite --project-ref <프로젝트 ID> --no-verify-jwt
npx supabase functions deploy portal-user-delete --project-ref <프로젝트 ID> --no-verify-jwt
npx supabase functions deploy portal-project-assets --project-ref <프로젝트 ID> --no-verify-jwt
```

확인: Supabase의 Edge Functions에 함수 3개가 보인다.

> 키트의 `INSTALL.md`에는 자기 주소가 채워진 같은 명령이 있으므로 그쪽을 복사하면 편하다. 그때 `supabase`로 시작하는 명령은 앞에 `npx`를 붙인다.

> Windows PowerShell에서 "스크립트를 실행할 수 없으므로"라는 오류가 나오면 `npx` 대신 `npx.cmd`를 쓴다.

> `--no-verify-jwt`는 플랫폼의 사전 검사만 끈다. 로그인과 권한은 함수가 호출마다 확인한다.

> 함수는 Supabase의 기존 키(`anon`, `service_role`)를 사용한다. Settings > API Keys에서 기존 키(Legacy)를 끄지 않는다. Ⅷ장 5절의 지원 종료 안내를 함께 본다.

### 4. 로그인 메일 설정

포털은 로그인할 때마다 메일로 인증코드를 보낸다. 메일 설정이 틀리면 아무도 로그인할 수 없다. 아래 순서를 지킨다.

1. 메일 담당자에게 SMTP 값 5개(서버 주소, 포트, 사용자, 비밀번호, 보내는 사람 주소)를 받는다.
2. Authentication의 SMTP 설정에서 사용자 SMTP(Custom SMTP)를 켜고 값을 넣는다.
3. Authentication의 Email Templates에서 `Magic link or OTP`와 `Confirm sign up`의 본문에 `{{ .Token }}`을 넣고 저장한다. 예시는 아래와 같다.

```
<h2>포털 로그인 인증코드</h2>
<p>로그인 화면에 아래 숫자를 입력하세요.</p>
<p>{{ .Token }}</p>
```

4. Authentication의 URL Configuration에서 `Site URL`과 `Redirect URLs`에 모두 `<siteOrigin에 적은 주소>/portal01/`을 넣는다.
5. Authentication의 로그인 설정에서 `Allow new users to sign up`을 끈다. 사용자는 관리자가 초대한다.
6. 사용자가 많으면 Authentication의 Rate Limits에서 시간당 메일 수를 늘린다.

확인: 저장한 주소가 `/portal01/`로 끝난다.

> 사용자 SMTP를 먼저 설정해야 한다. 2026-06-03 이후 만든 무료 프로젝트는 기본 메일을 쓰는 동안 메일 템플릿을 고칠 수 없다.

> Supabase 기본 메일은 프로젝트 팀원에게만 시간당 2통까지 보낸다. 사용자 SMTP를 켜면 처음 한도는 시간당 30통이다.

### 5. 웹 파일 올리기

아래 두 가지 가운데 하나만 한다. 어느 쪽이든 폴더 이름 `portal01`은 바꾸지 않는다.

#### GitHub Pages에 올리기

1. GitHub에서 `portal01`이라는 이름의 새 저장소를 만든다. 무료 계정은 공개(Public) 저장소만 Pages를 쓸 수 있다.
2. 구축 키트의 `web/portal01` 폴더를 다른 위치(예: `C:\portal-web`)에 복사한다.
3. 복사한 폴더 안에 `.nojekyll`이라는 이름의 빈 파일을 만든다. PowerShell에서는 `New-Item .nojekyll`이다.
4. 복사한 폴더에서 아래 명령을 실행한다.

```
git init -b main
git config user.name "<표시할 이름>"
git config user.email "<GitHub에 등록한 이메일>"
git add .
git commit -m "portal web"
git remote add origin https://github.com/<GitHub 계정>/portal01.git
git push -u origin main
```

> 처음 올릴 때는 GitHub 로그인 창이 나온다. 공개 저장소에는 커밋한 이메일이 보이므로, GitHub의 Settings > Emails에 나오는 `noreply` 주소를 쓰면 개인 이메일을 숨길 수 있다.

5. GitHub 저장소의 Settings > Pages에서 Source를 `Deploy from a branch`로, 브랜치를 `main`, 폴더를 `/ (root)`로 고르고 저장한다.
6. 최대 10분쯤 기다린 뒤 `https://<GitHub 계정>.github.io/portal01/`을 연다.

확인: 로그인 화면이 열린다. 아직 로그인하지 않는다.

> Pages의 화면 파일은 저장소가 비공개여도 인터넷에 공개된다. 화면 파일에는 공개 키만 들어 있고, 자료는 로그인과 권한으로 보호된다. 키트의 다른 폴더(`database`, `supabase`, `tools`)와 `.env`는 올리지 않는다.

> 온라인 사업이나 상용 서비스 제공이 주목적인 사이트에는 GitHub Pages를 쓸 수 없다. 고객에게 제공하는 서비스라면 웹 서버에 올린다.

#### 자체 웹 서버에 올리기

1. HTTPS가 되는 웹 서버를 준비한다. 정적 파일만 제공하면 되므로 별도 실행 프로그램은 필요 없다.
2. 구축 키트의 `web/portal01` 폴더를 웹 서버의 최상위 폴더에 그대로 복사한다.
3. nginx를 쓰면 서버 설정에 아래 내용을 넣는다. `/srv/web`은 `portal01` 폴더를 넣은 위치로 바꾼다.

```
location = / { return 302 /portal01/; }
location /portal01/ {
  root /srv/web;
  charset utf-8;
  add_header Cache-Control no-cache always;
}
error_page 404 /portal01/404.html;
```

확인: `<siteOrigin에 적은 주소>/portal01/`에서 로그인 화면이 열린다. 아직 로그인하지 않는다.

### 6. 첫 관리자 지정과 로그인

1. Supabase의 Authentication > Users에서 `Add user`로 관리자 이메일 계정을 만든다. 이메일 확인 완료(`Auto Confirm User`)를 켠다.
2. `database/first-admin.sql`을 열어 `admin@example.com`을 그 이메일로 바꾼다.
3. 바꾼 내용을 SQL Editor에서 실행한다.
4. 포털을 열어 이메일을 입력하고 `인증코드 받기`를 누른다. 메일로 받은 숫자를 입력하고 `로그인`을 누른다.

확인: 왼쪽 메뉴에 `시스템관리`가 보인다. Ⅵ장으로 가서 점검한다.

### 7. 현재 운영 포털의 배포 방식 (참고)

위 절차는 새 환경을 만드는 방법이다. 현재 운영 포털은 같은 구성에 자동 검사를 더해 배포한다.

| 항목 | 내용 |
|---|---|
| 원본 | GitHub `3hs3624/portal01`의 `main` 브랜치 |
| 배포 브랜치 | `gh-pages`. 이 브랜치에 반영되면 배포가 시작된다 |
| 배포 전 검사 | GitHub Actions의 `Quality gate and web release`가 회귀 시험을 모두 통과해야 배포한다 |
| Pages 설정 | Settings > Pages의 Source가 `GitHub Actions`여야 한다 |
| 데이터베이스 | Pages 배포로는 바뀌지 않는다. 새 SQL은 관리자가 SQL Editor에서 실행한다 |
| 서버 함수 | Pages 배포로는 바뀌지 않는다. 함수가 바뀌면 3절의 명령으로 다시 올린다 |

## Ⅳ. 방법 2. 내 PC에 설치 (Windows + Docker Desktop)

설치 파일 하나로 화면, 로그인, 데이터베이스, 메일함을 모두 설치한다. 도메인, 인증서, 메일 서버가 필요 없다.

### 1. PC 준비

| 항목 | 필요한 것 |
|---|---|
| Windows | Windows 11 64비트 23H2 이상 또는 Windows 10 64비트 22H2. Home도 가능하다 |
| 메모리 | 8GB 이상 |
| 디스크 | 여유 공간 10GB 이상 권장. Docker 이미지가 약 3GB를 쓴다 |
| 가상화 | BIOS/UEFI에서 켜져 있어야 한다. 작업 관리자 > 성능 > CPU의 `가상화: 사용`으로 확인한다 |
| 인터넷 | 처음 설치와 새 버전 설치 때 필요하다. 사용할 때는 필요 없다 |
| 포트 | 8480, 8481, 15432를 다른 프로그램이 쓰지 않아야 한다 |

> Windows Server에는 Docker Desktop을 설치할 수 없다. 서버에는 방법 3을 쓴다.

> 직원이 250명을 넘거나 연 매출이 1천만 달러를 넘는 회사에서 업무로 쓰려면 Docker Desktop 유료 구독이 필요하다.

### 2. Docker Desktop 설치

이미 설치되어 있으면 5번부터 한다.

1. 시작 메뉴에서 PowerShell을 오른쪽 버튼으로 눌러 관리자 권한으로 연다.
2. `wsl --install`을 실행하고 PC를 다시 시작한다. 이미 설치되어 있다고 나오면 `wsl --update`를 실행한다.
3. [Docker Desktop 설치 안내](https://docs.docker.com/desktop/setup/install/windows-install/)에서 설치 파일을 내려받아 실행한다. 설정은 기본값(WSL 2)을 쓴다.
4. 시작 메뉴에서 Docker Desktop을 열고 사용 약관에 동의한다. 로그인 화면은 건너뛰어도 된다.
5. Docker Desktop 왼쪽 아래에 `Engine running`이 나올 때까지 기다린다.

확인: PowerShell에서 `docker version`을 실행하면 `Client`와 `Server`가 모두 나온다.

### 3. 포털 설치

1. `portal-docker-pc-날짜.zip`을 준비한다. 없으면 Ⅱ장 3절에서 만든 결과 폴더를 그대로 쓴다.
2. 압축을 계속 둘 위치에 푼다. 예: `C:\portal`. 바탕 화면이나 OneDrive처럼 동기화되는 폴더는 피한다.
3. 압축을 푼 폴더에서 `install.cmd`가 보이는 곳까지 들어간다.
4. `install.cmd`를 두 번 누른다. "Windows의 PC 보호" 창이 나오면 `추가 정보` > `실행`을 누른다.
5. `관리자로 쓸 이메일`을 물으면 이메일을 입력하고 Enter를 누른다. 실제로 받을 수 없는 주소도 되지만 `admin@example.com`은 쓸 수 없다.
6. 창에 1/4부터 4/4까지 진행 상황이 나온다. 처음에는 이미지를 내려받으므로 인터넷 속도에 따라 시간이 걸린다. 창을 닫지 않는다.

확인: `데이터베이스 상태: 정상`과 `설치가 끝났습니다`가 나오고, 포털과 메일함이 브라우저에 열린다.

### 4. 첫 로그인

1. 포털(http://localhost:8480)에서 설치할 때 쓴 이메일을 입력하고 `인증코드 받기`를 누른다.

![포털 로그인 화면](images/install-login.png)

그림 2. 로그인 화면. 이메일을 입력하고 인증코드를 받는다

2. 메일함(http://localhost:8481)에서 `포털 로그인 인증코드` 메일을 누르고 8자리 숫자를 확인한다.

![PC 전용 메일함에 온 인증코드 메일](images/install-mailbox.png)

그림 3. 이 PC 전용 메일함. 실제 메일 주소로는 발송되지 않는다

3. 포털에 숫자를 입력하고 `로그인`을 누른다.

![관리자로 로그인한 첫 화면](images/install-home.png)

그림 4. 로그인한 화면. 왼쪽 아래에 시스템관리가 보인다

확인: 왼쪽 메뉴에 `시스템관리`가 보인다. Ⅵ장으로 가서 점검한다.

### 5. 매일 쓰기

| 하려는 일 | 방법 |
|---|---|
| 켜기 | Docker Desktop을 연다. 포털도 자동으로 시작된다 |
| PC를 켤 때 자동으로 시작 | Docker Desktop의 Settings > General에서 로그인할 때 시작을 켠다 |
| 잠시 멈추기 / 다시 시작 | 설치 폴더의 PowerShell에서 `docker compose stop` / `docker compose start` |
| 상태 보기 | 설치 폴더의 PowerShell에서 `docker compose ps` |
| 실제 메일로 인증코드 받기 | `ap/.env`의 `SMTP_` 값을 메일 서버 정보로 바꾸고 `docker compose up -d` |
| DB 도구로 접속 | 주소 `localhost`, 포트 `15432`, 사용자 `postgres`, 비밀번호는 `db/.env`의 `POSTGRES_PASSWORD` |

> 폴더에서 PowerShell을 열려면 탐색기의 주소 칸에 `powershell`을 입력하고 Enter를 누른다.

> 화면에 보이는 저장소 이름 `Supabase`는 이 PC의 데이터베이스를 뜻한다. 자료는 외부로 나가지 않는다.

> 이 PC에서만 접속된다. 같은 사무실의 다른 PC나 휴대폰에서도 열리지 않는다.

## Ⅴ. 방법 3. 자체 서버에 설치 (Docker)

화면과 기능을 처리하는 AP 서버와 자료를 저장하는 DB 서버로 나누어 설치한다. 한 대에 둘 다 설치할 수도 있다.

| 서버 | 폴더 | 들어가는 것 |
|---|---|---|
| AP 서버 | `ap` | 웹 화면과 HTTPS(nginx), 로그인(GoTrue), 데이터 API(PostgREST), 파일 저장(storage-api), 서버 기능(Node.js) |
| DB 서버 | `db` | 표준 PostgreSQL 17, 로그 정리, 백업 도구 |

### 1. 서버 준비

1. Linux 서버를 준비하고 [Docker Engine 설치 안내](https://docs.docker.com/engine/install/)에서 자기 운영체제를 골라 Docker Engine 25 이상과 Compose 플러그인을 설치한다.
2. 접속 주소(예: `portal.example.com`)를 정하고 DNS가 AP 서버를 가리키게 등록한다.
3. 접속 주소의 HTTPS 인증서를 준비한다. 중간 인증서가 포함된 `fullchain.pem`과 개인 키 `privkey.pem`이 필요하다.
4. 메일 담당자에게 SMTP 값(서버 주소, 포트, 사용자, 비밀번호, 보내는 사람 주소)을 받는다.
5. 방화벽을 아래 표처럼 연다.

| 출발 | 도착 | 포트 | 용도 |
|---|---|---|---|
| 사용자 | AP 서버 | 443, 80 | 포털 접속. 80은 443으로 넘긴다 |
| AP 서버 | DB 서버 | 5432 | 데이터베이스 |
| AP 서버 | 메일 서버 | SMTP 포트(보통 587) | 인증코드 발송 |
| DB 서버 | AP 서버 | 443 | 백업할 때 첨부 파일 받기 |
| 두 서버 | 인터넷 | 443 | 설치할 때 이미지 받기 |

확인: 두 서버에서 `docker version`과 `docker compose version`이 실행된다.

> Docker가 연 포트는 서버 안의 ufw 설정을 지나칠 수 있다. 서버 밖의 방화벽이나 클라우드 보안 그룹에서도 5432를 막는다.

> 서버 사양은 부하 시험을 하지 않아 확정값이 없다. 대기 상태에서 전체 구성이 쓴 메모리는 약 300MB였다. 시작값으로 서버마다 CPU 2코어, 메모리 4GB, 디스크 50GB를 제안하며 사용량을 보고 늘린다.

### 2. 비밀값 만들기

1. Ⅱ장 3절에서 만든 구축 키트를 Linux 서버나 `openssl`이 있는 PC에 복사하고 그 폴더로 이동한다.
2. 아래 명령을 한 번만 실행한다. 주소는 AP 서버가 DB 서버에 접속할 때 쓰는 내부 IP나 이름이다. 한 대에 설치해도 `localhost`는 쓸 수 없고 그 서버의 내부 IP를 적는다.

```
sh setup.sh <DB 서버 내부 주소>
```

3. `ap/.env`를 열어 메일 값을 채운다. 비밀번호에 특수문자가 있으면 작은따옴표로 감싼다.

| 항목 | 넣을 값 |
|---|---|
| `SMTP_HOST` | 메일 서버 주소 |
| `SMTP_PORT` | 메일 서버 포트. 기본 587 |
| `SMTP_USER` / `SMTP_PASS` | 메일 서버 계정 / 비밀번호 |
| `SMTP_FROM` | 보내는 사람 주소. 메일 서버가 허용한 주소여야 한다 |
| `MAIL_PER_HOUR` | 전체 사용자의 시간당 메일 수. 기본 300 |

4. `ap/certs` 폴더에 인증서를 `fullchain.pem`, `privkey.pem` 이름으로 넣는다.
5. 사내 인증기관의 인증서를 쓰면 그 기관의 인증서를 `db/tools-ca.pem`에 넣는다. 공인 인증서면 건너뛴다.
6. `ap` 폴더는 AP 서버로, `db` 폴더는 DB 서버로 옮긴다. 숨김 파일 `.env`도 함께 옮긴다.
7. `ap/.env`, `db/.env`, `db/tls`를 암호화된 위치에 보관하고, 다른 곳에 남은 사본은 지운다.

확인: AP 서버에 `ap/.env`와 `ap/certs/fullchain.pem`, DB 서버에 `db/.env`와 `db/tls`가 있다.

> `setup.sh`는 이미 만든 비밀값이 있으면 실행을 거부한다. 다시 만들면 기존 데이터베이스에 접속할 수 없기 때문이다.

> `ap/.env`의 `SERVICE_ROLE_KEY`와 `JWT_SECRET`은 모든 자료에 접근할 수 있는 값이다. 메일이나 메신저로 보내지 않는다.

### 3. 시작과 설치

순서를 지킨다. DB 서버를 먼저 켜고 AP 서버를 켠 다음 DB 서버에서 설치한다.

1. DB 서버의 `db` 폴더에서 실행한다.

```
docker compose up -d --wait
```

2. AP 서버의 `ap` 폴더에서 실행한다.

```
docker compose up -d --wait
```

3. 다시 DB 서버의 `db` 폴더에서 실행한다.

```
sh install.sh
```

확인: 마지막 표의 상태가 `정상`이고 `https://<접속 주소>/portal01/`에서 로그인 화면이 열린다.

> 설치는 한 묶음으로 처리되므로 실패하면 아무것도 남지 않는다. 원인을 해결하고 `sh install.sh`를 다시 실행한다.

### 4. 첫 관리자 지정과 로그인

1. AP 서버의 `ap` 폴더에서 계정을 만든다.

```
sh create-user.sh <관리자 이메일>
```

2. DB 서버의 `db` 폴더에서 관리자로 지정한다.

```
sh first-admin.sh <관리자 이메일>
```

3. 포털에서 이메일을 입력하고 메일로 받은 8자리 숫자로 로그인한다.

확인: 왼쪽 메뉴에 `시스템관리`가 보인다. Ⅵ장으로 가서 점검한다.

### 5. 인터넷이 막힌 서버

1. 인터넷이 되는 Linux PC에 구축 키트를 두고 비밀값까지 만든다. 서버와 CPU 종류(x86-64, ARM)가 같아야 한다.
2. `ap` 폴더와 `db` 폴더에서 각각 `docker compose pull`을 실행한다. `db` 폴더에서는 `docker compose --profile tools build`도 실행한다.
3. `docker save -o portal-images.tar <이미지 이름들>`로 저장해 승인된 방법으로 서버에 옮긴다. 이미지 이름은 `docker image ls`로 확인한다.
4. 서버에서 `docker load -i portal-images.tar`를 실행하고 3절부터 진행한다.

> 이 절차는 실제 폐쇄망에서 확인하지 않았다. 반입 전에 같은 조건의 시험 서버에서 먼저 해 본다.

## Ⅵ. 설치 후 점검

### 1. 관리자 두 번째 사람 지정

관리자가 한 명이면 그 사람이 메일을 받지 못할 때 아무도 관리할 수 없다.

1. `시스템관리` > `사용자`에서 두 번째 사용자를 초대한다.
2. 초대받은 사람은 메일의 링크를 한 번 연 뒤 자기 이메일로 인증코드를 받아 로그인한다. 방법 2에서는 초대 메일도 PC의 메일함으로 온다.
3. `시스템관리`에서 그 사용자에게 `시스템 관리자` 역할을 준다.

![시스템관리 화면](images/install-admin.png)

그림 5. 시스템관리의 관리 현황. 사용자 메뉴에서 초대한다

### 2. 기능 점검표

> 문서를 처음 만들면 브라우저에만 저장된다. 다른 PC에서도 보려면 3번처럼 저장소를 `Supabase`로 선택해야 한다.

| No | 점검 | 정상 결과 | 확인 |
|---|---|---|---|
| 1 | 두 번째 사용자를 초대 | 메일이 오고 인증코드로 로그인된다 | □ |
| 2 | 관리자 역할을 주기 전 두 번째 사용자의 메뉴 | `시스템관리`가 보이지 않는다 | □ |
| 3 | Write Studio에서 문서를 쓰고 저장소를 `Supabase`로 선택 | 상단에 저장 완료가 표시된다 | □ |
| 4 | 다른 브라우저에서 같은 계정으로 로그인 | 같은 문서가 열린다 | □ |
| 5 | 문서를 두 번째 사용자에게 보기 권한으로 공유 | 열리지만 저장은 거부된다 | □ |
| 6 | 공유한 문서를 한 번 고친 뒤 `이전 버전` | 고치기 전 내용이 목록에 있다 | □ |
| 7 | Project Management에서 Excel 파일이 있는 프로젝트 저장 | 오류 없이 저장된다 | □ |
| 8 | Insight BI에서 CSV를 올리고 저장 | 다시 열어도 대시보드가 유지된다 | □ |
| 9 | PC나 서버를 다시 시작(방법 2, 3) | 자동으로 시작되고 자료가 그대로다 | □ |
| 10 | Ⅶ장 1절의 백업을 한 번 실행 | `확인 완료`가 나온다 | □ |

## Ⅶ. 운영과 유지 관리

### 1. 백업

백업에는 계정, 권한, 문서, 프로젝트, 대시보드, 공유, 로그, 프로젝트 첨부 파일이 들어간다. 로그인 상태, 메일 설정, `.env`의 비밀값, 사용자 브라우저에만 저장한 자료는 들어가지 않는다.

#### 방법 1. 기존 환경

1. Node.js 20.6 이상과 PostgreSQL 클라이언트(`pg_dump`, `psql`)를 설치한다. 버전은 Supabase 데이터베이스와 같거나 높아야 한다. SQL Editor에서 `show server_version;`으로 확인한다.
2. 구축 키트의 `tools/env.example`을 키트 폴더에 `.env`로 복사하고 값 3개를 채운다. 연결 문자열은 Supabase의 Connect에서 포트가 5432인 것을 쓴다.
3. 키트 폴더에서 실행한다. 백업 폴더는 Git 저장소 밖에 둔다.

```
node --env-file=.env tools/backup.mjs backup --out <백업을 둘 폴더>
node tools/backup.mjs verify <만들어진 백업 폴더>
```

> Supabase의 자동 백업(Pro 이상)에는 첨부 파일 자체가 들어가지 않는다. 자동 백업이 있어도 이 백업을 함께 둔다.

#### 방법 2. PC Docker

- 설치 폴더의 `backup.cmd`를 두 번 누른다. `db\backup` 폴더에 백업이 생긴다.
- 만들어진 폴더를 다른 드라이브나 외장 디스크에도 복사한다. PC가 고장 나면 백업도 함께 사라진다.

#### 방법 3. 서버 Docker

1. DB 서버의 `db` 폴더에서 실행한다.

```
docker compose run --rm tools backup --out /backup
docker compose run --rm tools verify /backup/<만들어진 폴더>
```

2. 매일 자동으로 실행하려면 DB 서버의 `crontab -e`에 아래 줄을 넣는다. 매일 02:30에 실행하는 예다.

```
30 2 * * * cd <db 폴더의 전체 경로> && docker compose run --rm -T tools backup --out /backup >> backup.log 2>&1
```

3. 오래된 백업은 자동으로 지워지지 않는다. 보관 기간을 정해 지운다.

확인(공통): `확인 완료`와 계정, 표, 첨부 개수가 나온다.

> 백업에는 개인정보가 들어 있다. 암호화된 위치에 두고 볼 수 있는 사람을 제한한다.

### 2. 복원

복원은 빈 환경에만 한다. 계정이나 작업공간이 있는 서버에서는 실행이 거부된다.

#### 방법 1. 기존 환경

1. 새 Supabase 프로젝트로 키트를 다시 만들고 Ⅲ장 1~5절을 마친다. 첫 관리자 지정은 하지 않는다.
2. `.env`를 새 프로젝트의 값으로 바꾸고 키트 폴더에서 실행한다.

```
node --env-file=.env tools/backup.mjs restore <백업 폴더> --confirm <새 프로젝트 ID>.supabase.co
```

#### 방법 2. PC Docker

설치 폴더의 PowerShell에서 실행한다. 첫 명령이 지금 자료를 모두 지우므로 백업 폴더가 있는지 먼저 확인한다.

```
docker compose down -v
docker compose up -d --wait
docker compose run --rm installer schema
docker compose run --rm tools restore /backup/<백업 폴더> --confirm localhost:8080
```

> 확인 주소는 접속 주소(8480)가 아니라 `localhost:8080`이다. Docker 안에서 쓰는 주소이기 때문이다.

#### 방법 3. 서버 Docker

1. 새 서버에서 Ⅴ장 1~3절을 마친다. 첫 관리자 지정은 하지 않는다.
2. 백업 폴더를 새 DB 서버의 `db/backup`에 넣고 `db` 폴더에서 실행한다.

```
docker compose run --rm tools restore /backup/<백업 폴더> --confirm <접속 주소>
```

확인(공통): `첨부 파일 복원 완료`가 나오고 기존 계정으로 로그인된다.

> 첨부 파일 단계에서 멈추면 같은 명령의 `restore`를 `restore-files`로 바꿔 다시 실행한다. 적어도 분기에 한 번 시험 환경에서 복원을 연습한다.

### 3. 버전 올리기

어떤 방법이든 먼저 백업한다.

#### 방법 1. 기존 환경

1. 새 버전으로 키트를 만들고 `database/install-check.sql`을 SQL Editor에서 실행한다.
2. `없음`이나 `내용 다름`이 나오면 `조치`에 적힌 번호의 파일을 `database/steps`에서 찾는다. 다시 실행해도 된다고 안내된 파일만 낮은 번호부터 실행한다. 현재는 `14-config-bundle` 하나다.
3. 결과가 `정상`이면 서버 함수(Ⅲ장 3절)와 웹 파일(Ⅲ장 5절)을 새 파일로 바꾼다.

#### 방법 2. PC Docker

1. 새 압축을 새 폴더에 푼다.
2. Docker Desktop을 켠 상태에서 새 폴더의 `install.cmd`를 두 번 누른다. 이전 폴더의 비밀값을 이어받고, 데이터베이스를 바꿔야 하면 먼저 백업한다.
3. 이전 계정으로 로그인해 자료를 확인한다. 이후에는 새 폴더만 쓴다. 이전 폴더의 `db\backup`은 옮겨지지 않으므로 필요한 백업은 복사한다.

> 확인을 마치기 전에 이전 폴더를 지우지 않는다. `ap/.env`와 `db/.env`를 잃으면 자료에 접속할 수 없다.

#### 방법 3. 서버 Docker

1. 새 키트에 기존 `ap/.env`, `ap/db-ca.crt`, `ap/certs`, `db/.env`, `db/tls`, `db/tools-ca.pem`을 복사한다. `setup.sh`는 다시 실행하지 않는다.
2. DB 서버에서 `docker compose up -d --wait`와 `sh install.sh`를 실행한다.
3. `없음`이나 `내용 다름`이 나오면 `db/sql/rerun.txt`에 있는 단계만 번호 순서대로 적용하고 `sh install.sh`로 다시 확인한다. 예시는 아래와 같다.

```
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres < sql/steps/14-config-bundle.sql
```

4. AP 서버에서 `docker compose up -d --wait --force-recreate`를 실행한다.

> PostgreSQL의 주 버전(17에서 18)은 이미지 이름만 바꿔서 올릴 수 없다. 백업한 뒤 새 버전 서버에 복원한다.

### 4. 개발 환경의 설정을 운영 환경으로 옮기기

- 업무 규칙, 역할, 권한, 대시보드는 Insight BI의 설정에 있는 `설정 묶음`에서 파일로 내려받아 다른 포털의 같은 화면에서 가져온다.
- 계정, 문서, 프로젝트, 데이터는 파일에 담기지 않는다.
- 두 포털의 버전이 다르면 가져오기가 거부될 수 있다. 버전을 먼저 맞춘다.
- 자세한 절차는 포털의 `매뉴얼`에서 "설정 묶음으로 개발계 설정을 운영계에 배포하기"를 본다.

### 5. 삭제

| 방법 | 자료까지 모두 지우는 방법 |
|---|---|
| 1. 기존 환경 | 웹 파일을 내리고 Supabase 프로젝트를 삭제한다. Supabase의 백업도 함께 사라진다 |
| 2. PC Docker | 설치 폴더에서 `docker compose --profile tools down -v`를 실행하고 폴더를 지운다 |
| 3. 서버 Docker | 두 서버의 폴더에서 각각 `docker compose down -v`를 실행하고 폴더를 지운다 |

> 삭제는 되돌릴 수 없다. 백업을 다른 장비에 옮긴 것을 확인한 뒤 실행한다. 멈추기만 할 때는 `-v`를 붙이지 않는다.

## Ⅷ. 고려사항

### 1. 보안

- 비밀 키(`service_role`, `sb_secret_`), 데이터베이스 비밀번호, `.env`는 저장소, 메일, 메신저, 화면 캡처에 남기지 않는다.
- 인증코드는 메일로 오므로 메일 계정의 보안이 포털의 보안이 된다. 관리자 메일에는 2단계 인증을 쓴다.
- 직접 가입은 끄고 관리자가 초대한 사람만 쓰게 한다. 퇴사자는 `시스템관리`에서 바로 이용 중지한다.
- 비밀 키가 유출되면 접속을 막고 키를 새로 만든다.
- 방법 2는 HTTPS를 쓰지 않는다. 포트를 외부에 열거나 다른 PC에 공유하지 않는다.
- 방법 3은 인증서 만료일을 관리대장에 적는다. 갱신한 파일을 `ap/certs`에 넣고 AP 서버에서 `docker compose restart web`을 실행한다.

### 2. 비용과 라이선스

2026-12-27에 각 서비스의 공식 안내에서 확인한 값이다. 바뀔 수 있으므로 계약 전에 다시 확인한다.

| 항목 | 내용 |
|---|---|
| Supabase 무료 | 활성 프로젝트 2개, 데이터베이스 500MB, 파일 1GB, 파일 한 개 50MB. 1주일 동안 쓰지 않으면 멈추고 자동 백업이 없다 |
| Supabase Pro | 월 25달러부터. 데이터베이스 디스크 8GB, 파일 100GB 포함, 매일 백업을 7일 보관 |
| GitHub Pages | 사이트 1GB, 월 전송량 100GB(권고 한도). 비공개 저장소에서 쓰려면 유료 요금제가 필요하다 |
| Docker Desktop | 직원 250명 이하이면서 연 매출 1천만 달러 이하인 회사는 무료. 넘으면 유료 구독이 필요하다 |
| Docker Engine(서버) | Docker Desktop 구독이 필요 없다 |

> 업무 자료를 두는 환경은 방법 1에서 Pro 이상을 권한다. 무료 요금제는 사용이 없으면 멈추고 자동 백업이 없다.

### 3. 용량과 성능

- 작업공간은 계정과 앱마다 100MB까지 저장한다. 사용자 수와 첨부 파일 양으로 필요한 디스크를 계산한다.
- Supabase 무료 요금제는 파일 한 개의 한도가 50MB다. 이보다 큰 Excel을 첨부하려면 요금제를 올리고 Storage의 파일 크기 한도를 늘린다.
- 동시 사용자 수에 따른 성능은 시험하지 않았다. 사용자가 많은 사업은 오픈 전에 부하 시험을 한다.
- 방법 3에서는 첨부 파일이 AP 서버의 디스크에, 나머지 자료가 DB 서버의 디스크에 쌓인다. 두 서버의 여유 공간을 모두 확인한다.

### 4. 장애와 복구

- 세 방법 모두 이중화를 제공하지 않는다. 서버가 멈추면 복구할 때까지 쓸 수 없다.
- 백업 시점 이후의 자료는 되살릴 수 없다. 하루에 한 번 백업하면 최대 하루치를 잃는다.
- 잃을 수 있는 시간을 더 줄이려면 방법 1은 Supabase의 시점 복구(PITR, 유료 추가)를, 방법 3은 PostgreSQL WAL 보관을 별도로 구성한다.
- `.env`와 `db/tls`를 잃으면 데이터가 남아 있어도 접속하기 어렵다. 백업과 다른 장소에 따로 보관한다.

### 5. Supabase 기존 키의 지원 종료

- Supabase는 기존 키(`anon`, `service_role`)를 2027년 초부터 지원 종료한다고 안내한다. 정확한 날짜는 공지되지 않았다.
- 포털의 서버 함수 3개와 방법 1의 백업 도구가 이 키를 쓴다. 키가 멈추면 사용자 초대, 사용자 삭제, 프로젝트 첨부 저장, 백업이 실패할 수 있다.
- 방법 1로 설치하거나 운영하면 Supabase 공지를 확인하고, 새 키를 쓰는 포털 버전이 나오면 먼저 적용한다.
- 방법 2와 3은 자체 서버에서 만든 키를 쓰므로 해당하지 않는다.

### 6. 제한 사항

| 제한 | 영향 |
|---|---|
| 웹 경로는 `/portal01/`로 고정 | 폴더와 GitHub 저장소의 이름을 바꾸면 화면이 열리지 않는다 |
| 로고와 상호를 바꾸는 설정이 없음 | 고객사 이름으로 바꾸려면 별도 개발이 필요하다 |
| 방법 사이의 자료 이전 미확인 | Supabase에서 Docker로 옮기는 사업은 이전 시험을 먼저 한다 |
| 방법 2의 메일함은 PC 전용 | 다른 사람을 초대해도 그 사람에게 메일이 가지 않는다 |
| GitHub Pages 화면과 PC Docker의 조합 | 지원하지 않는다. PC Docker는 자기 화면을 쓴다 |

## Ⅸ. 문제 해결

### 1. 공통

| 증상 | 확인할 것 |
|---|---|
| 인증코드 메일이 오지 않음 | 스팸함, 등록된 이메일인지, 60초 뒤 다시 요청했는지, 시간당 메일 한도, SMTP 값과 보내는 사람 주소 |
| 인증코드가 틀리다고 나옴 | 가장 최근 메일의 숫자를 썼는지. 새로 요청하면 이전 숫자는 쓸 수 없다 |
| 로그인되지만 `시스템관리`가 없음 | 첫 관리자 지정을 마쳤는지, 다른 이메일로 로그인하지 않았는지 |
| 화면이 이전 버전으로 보임 | Ctrl+F5로 새로고침 |
| 다른 PC에서 문서가 보이지 않음 | 처음 작성한 브라우저에서 저장소를 `Supabase`로 선택하고 저장했는지 |

### 2. 방법 1. 기존 환경

| 증상 | 확인할 것 |
|---|---|
| 키트 만들기가 `publishableKey`에서 실패 | `sb_publishable_`로 시작하는 공개 키인지. 비밀 키는 거부된다 |
| "이미 포털이 설치된 서버입니다" | 새 프로젝트가 맞는지. 이미 설치했다면 확인 SQL만 실행한다 |
| 메일 템플릿을 저장할 수 없음 | 사용자 SMTP를 먼저 설정했는지 |
| 메일에 숫자 대신 링크만 있음 | 두 템플릿에 `{{ .Token }}`을 넣었는지 |
| 페이지가 404 | 저장소나 폴더 이름이 `portal01`인지, Pages의 브랜치와 폴더 설정, 배포가 끝났는지 |
| 로그인 화면은 열리지만 서버에 연결되지 않음 | 키트를 만들 때 넣은 Supabase 주소와 키. 무료 프로젝트가 멈췄는지 |
| 초대나 첨부 저장이 실패 | 함수 3개를 배포했는지, `PORTAL_ORIGIN`이 접속 주소와 같은지(끝에 `/` 없음), 기존 키를 끄지 않았는지 |

### 3. 방법 2. PC Docker

| 증상 | 해결 방법 |
|---|---|
| `Docker가 실행 중이 아닙니다` | Docker Desktop을 열고 `Engine running`이 나온 뒤 다시 실행한다 |
| `Windows 컨테이너 모드입니다` | 작업 표시줄의 Docker 아이콘 메뉴에서 `Switch to Linux containers`를 고른다 |
| Docker Desktop이 시작되지 않음 | BIOS의 가상화, `wsl --update`, Windows 버전을 확인한다 |
| 컨테이너가 시작되지 않음(포트 오류) | 8480, 8481, 15432를 쓰는 프로그램을 끈다. 15432는 `db/.env`의 `DB_PORT`를 바꿔도 된다 |
| 8480을 계속 쓸 수 없음 | Ⅱ장 3절에서 `siteOrigin`의 포트를 바꿔 키트를 새로 만든다. 메일함은 그다음 번호를 쓴다 |
| `관리자 이메일을 실제 주소로 바꾼 뒤 실행하세요` | `admin@example.com`을 입력한 경우다. `install.cmd`를 다시 실행해 다른 이메일을 넣는다 |
| `이전 설치 폴더를 찾지 못했습니다` | 새 압축을 이전 설치 폴더에 덮어 풀고 그 폴더의 `install.cmd`를 실행한다 |
| 이미지를 받지 못함 | 회사 프록시나 보안 프로그램이 `docker.io`를 막는지 확인한다. Docker Desktop의 Settings > Resources > Proxies에 프록시를 넣는다 |
| 중간에 멈추거나 실패함 | 원인을 해결하고 `install.cmd`를 다시 실행한다. 만든 자료와 비밀값은 바뀌지 않는다 |

### 4. 방법 3. 서버 Docker

| 증상 | 확인할 것 |
|---|---|
| AP 서버가 시작되지 않음 | `docker compose ps`, `docker compose logs auth rest storage`, DB 서버 주소와 5432 방화벽 |
| `SMTP 값을 채우세요` | `ap/.env`의 `SMTP_HOST`와 `SMTP_FROM` |
| `AP 서버가 DB에 접속하지 못했습니다` | AP 서버를 먼저 시작했는지, `setup.sh`에 적은 주소로 접속되는지 |
| 브라우저에 인증서 경고 | `fullchain.pem`에 중간 인증서가 있는지, 인증서의 이름과 접속 주소가 같은지, 만료일 |
| 메일이 오지 않음 | `docker compose logs auth`, 메일 서버의 발송 허용 주소, `MAIL_PER_HOUR` |
| 첨부 저장 실패 | `docker compose logs storage functions`, AP 서버의 디스크 여유 |
| 백업에서 첨부 파일을 받지 못함 | DB 서버에서 AP 서버의 443 접속, 사내 인증서면 `db/tools-ca.pem` |

### 5. 문의할 때 알려 줄 것

- 설치 방법(1, 2, 3)과 멈춘 단계, 화면에 나온 오류 문구 전체.
- 구축 키트의 원본 버전(`kit.json`의 `source_sha`).
- 방법 2와 3은 `docker compose ps`와 `docker compose logs --tail 50`의 결과. 보내기 전에 비밀번호와 키가 없는지 확인한다.

## Ⅹ. 부록

### 부록 1. 구축 키트 설정값

| 항목 | 방법 | 넣을 값 | 예시 |
|---|---|---|---|
| `target` | 2, 3 | 예시 파일의 값을 그대로 둔다. 방법 1에는 없다 | `docker-pc`, `docker` |
| `name` | 모두 | 결과 폴더 이름. 영문 소문자, 숫자, 하이픈 | `my-portal` |
| `siteOrigin` | 모두 | 포털의 웹 주소. 소문자로 쓰고 경로와 끝의 `/`는 빼며, 방법 1과 3은 `https://`만 된다 | `https://portal.example.com` |
| `supabaseUrl` | 1 | Supabase 프로젝트 주소 | `https://abcdefghijklmnopqrst.supabase.co` |
| `publishableKey` | 1 | Supabase 공개 키 | `sb_publishable_...` |

방법 1의 설정 파일 예시:

```
{
  "name": "my-portal",
  "siteOrigin": "https://portal.example.com",
  "supabaseUrl": "https://abcdefghijklmnopqrst.supabase.co",
  "publishableKey": "sb_publishable_REPLACE_ME"
}
```

### 부록 2. 주소와 포트

| 방법 | 주소 또는 포트 | 용도 | 접속 범위 |
|---|---|---|---|
| 1 | `<siteOrigin>/portal01/` | 포털 | 인터넷 |
| 2 | `http://localhost:8480` | 포털 | 설치한 PC만 |
| 2 | `http://localhost:8481` | 메일함 | 설치한 PC만 |
| 2 | `localhost:15432` | 데이터베이스 | 설치한 PC만 |
| 3 | AP 서버 443, 80 | 포털 | 사용자 |
| 3 | DB 서버 5432 | 데이터베이스 | AP 서버만 |

### 부록 3. 설치 기록

| 항목 | 값 |
|---|---|
| 설치 방법 / 접속 주소 | |
| 설치일 / 담당 역할 | |
| 원본 버전(`kit.json`의 `source_sha`) | |
| 설치 확인 결과(`정상` 여부) | |
| 기능 점검 결과 | |
| 첫 백업 위치 / 복원 연습일 | |
| 비밀값 보관 위치 | |
| 인증서 만료일(방법 3) / 요금제(방법 1) | |

### 부록 4. 참고 자료

| 자료 | 발행 | 확인일 |
|---|---|---|
| [Docker Desktop Windows 설치 요건](https://docs.docker.com/desktop/setup/install/windows-install/) | Docker | 2026-12-27 |
| [Supabase 요금제](https://supabase.com/pricing) | Supabase | 2026-12-27 |
| [Supabase 사용자 SMTP](https://supabase.com/docs/guides/auth/auth-smtp) | Supabase | 2026-12-27 |
| [Supabase 메일 템플릿](https://supabase.com/docs/guides/auth/auth-email-templates) | Supabase | 2026-12-27 |
| [Supabase 명령 도구 설치](https://supabase.com/docs/guides/local-development/cli/getting-started) | Supabase | 2026-12-27 |
| [Supabase API 키](https://supabase.com/docs/guides/getting-started/api-keys) | Supabase | 2026-12-27 |
| [Supabase 백업](https://supabase.com/docs/guides/platform/backups) | Supabase | 2026-12-27 |
| [GitHub Pages 한도](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) | GitHub | 2026-12-27 |
| 구축 키트 설명과 방법별 원본 안내(`customer-kit` 폴더) | portal01 저장소 | 2026-12-27 |

### 부록 5. 검토 체크리스트

| No | 점검 항목 | 확인 |
|---|---|---|
| 1 | 문서번호, 문서명, 버전이 표지, 머리글, 변경 이력에서 일치한다 | □ |
| 2 | 단계마다 하는 곳과 정상 결과가 적혀 있다 | □ |
| 3 | 확인하지 못한 절차가 표시되어 있다 | □ |
| 4 | 실명, 연락처, 고객사 정보, 비밀값이 없다 | □ |
| 5 | 외부 서비스의 요금과 한도에 확인일이 있다 | □ |
