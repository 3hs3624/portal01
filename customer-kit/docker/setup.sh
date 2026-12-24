#!/bin/sh
# 비밀값과 DB 연결용 인증서를 만듭니다. 한 번만 실행합니다. 필요한 프로그램: openssl
# 사용법: sh setup.sh <AP 서버가 DB 서버에 접속할 때 쓰는 IP 또는 이름>
# PC 한 대에 설치할 때는 sh setup.sh --pc (install.cmd가 대신 실행합니다)
set -eu
cd "$(dirname "$0")"
DB_HOST="${1:-}"; PC=
if [ "$DB_HOST" = --pc ]; then PC=1; DB_HOST=db; fi
case "$DB_HOST" in
 ''|localhost|127.*|*[!A-Za-z0-9.-]*) echo '실패: DB 서버의 내부 IP나 이름을 하나 적으세요. 예: sh setup.sh 10.0.0.12 (localhost는 컨테이너에서 접속할 수 없습니다)' >&2; exit 1;;
esac
if [ -e ap/.env ] || [ -e db/.env ] || [ -e db/tls ]; then echo '실패: 이미 만든 비밀값이 있습니다. 새로 만들면 기존 DB에 접속할 수 없으므로 중단했습니다.' >&2; exit 1; fi
umask 077
secret() { openssl rand -hex 32; }
b64() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
JWT_SECRET=$(secret)
NOW=$(date +%s)
token() {
 body="$(printf '{"alg":"HS256","typ":"JWT"}' | b64).$(printf '{"role":"%s","iss":"portal","iat":%s,"exp":%s}' "$1" "$NOW" "$((NOW+315360000))" | b64)"
 printf '%s.%s' "$body" "$(printf '%s' "$body" | openssl dgst -sha256 -hmac "$JWT_SECRET" -binary | b64)"
}
ANON_KEY=$(token anon); SERVICE_ROLE_KEY=$(token service_role)
AUTH_DB_PASSWORD=$(secret); REST_DB_PASSWORD=$(secret); STORAGE_DB_PASSWORD=$(secret); POSTGRES_PASSWORD=$(secret)
case "$DB_HOST" in *[!0-9.]*) SAN="DNS:$DB_HOST";; *) SAN="IP:$DB_HOST";; esac
mkdir db/tls
openssl req -x509 -newkey rsa:3072 -nodes -days 3650 -subj "/CN=portal-db" -addext "subjectAltName=$SAN,DNS:db" -keyout db/tls/server.key -out db/tls/server.crt 2>/dev/null
cp db/tls/server.crt ap/db-ca.crt
chmod 644 ap/db-ca.crt # 공개 인증서이며 컨테이너의 일반 계정이 읽습니다.
{
 echo '# DB 서버 비밀값. 메일·메신저·저장소에 올리지 않습니다.'
 echo "POSTGRES_PASSWORD=$POSTGRES_PASSWORD"
 echo "AUTH_DB_PASSWORD=$AUTH_DB_PASSWORD"
 echo "REST_DB_PASSWORD=$REST_DB_PASSWORD"
 echo "STORAGE_DB_PASSWORD=$STORAGE_DB_PASSWORD"
 echo '# 백업 도구가 첨부 파일을 받을 때 사용합니다.'
 echo "SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY"
 echo '# DB 포트를 열 내부 주소. 외부에 공개된 주소를 쓰지 않습니다.'
 if [ -n "$PC" ]; then echo 'DB_BIND=127.0.0.1'; echo '# 이 PC의 DB 도구로 접속할 때 쓰는 포트'; echo 'DB_PORT=15432'
 else case "$DB_HOST" in *[!0-9.]*) echo 'DB_BIND=0.0.0.0';; *) echo "DB_BIND=$DB_HOST";; esac; echo 'DB_PORT=5432'; fi
 echo 'BACKUP_DIR=./backup'
} > db/.env
{
 echo '# AP 서버 비밀값. 메일·메신저·저장소에 올리지 않습니다.'
 echo "DB_HOST=$DB_HOST"
 echo 'DB_PORT=5432'
 echo "AUTH_DB_PASSWORD=$AUTH_DB_PASSWORD"
 echo "REST_DB_PASSWORD=$REST_DB_PASSWORD"
 echo "STORAGE_DB_PASSWORD=$STORAGE_DB_PASSWORD"
 echo "JWT_SECRET=$JWT_SECRET"
 echo "ANON_KEY=$ANON_KEY"
 echo "SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY"
 echo '# 메일 서버. 값을 채워야 로그인 인증코드가 발송됩니다. 특수문자가 있으면 작은따옴표로 감쌉니다.'
 if [ -n "$PC" ]; then echo '# 지금은 이 PC의 메일함(mail)으로 받습니다. 실제 메일로 바꾸려면 아래 값을 바꿉니다.'; echo 'SMTP_HOST=mail'; echo 'SMTP_PORT=1025'
 else echo 'SMTP_HOST='; echo 'SMTP_PORT=587'; fi
 echo 'SMTP_USER='
 echo 'SMTP_PASS='
 if [ -n "$PC" ]; then echo 'SMTP_FROM=portal@localhost.local'; else echo 'SMTP_FROM='; fi
 echo "SMTP_NAME='3HS Portal'"
 echo '# 시간당 최대 로그인 메일 수(전체 사용자 합계)'
 echo 'MAIL_PER_HOUR=300'
 echo 'HTTP_PORT=80'
 echo 'HTTPS_PORT=443'
} > ap/.env
mkdir -p ap/certs
# 컨테이너(root)에서 실행해도 이 폴더의 소유자가 읽을 수 있게 합니다. Windows에서는 필요 없어 실패해도 넘어갑니다.
[ -z "$PC" ] || chown -R "$(stat -c %u:%g .)" ap/.env ap/certs ap/db-ca.crt db/.env db/tls 2>/dev/null || true
echo '완료: ap/.env, db/.env, DB 연결 인증서를 만들었습니다.'
[ -n "$PC" ] || echo '다음: ap/.env의 SMTP 값을 채우고 ap/certs에 fullchain.pem, privkey.pem을 넣으세요.'
