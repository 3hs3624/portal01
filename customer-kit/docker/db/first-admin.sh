#!/bin/sh
# 첫 시스템 관리자 지정. AP 서버에서 create-user.sh로 계정을 만든 뒤 실행합니다.
set -eu
cd "$(dirname "$0")"
case "${1:-}" in *[!A-Za-z0-9.@_+-]*|'') echo '사용법: sh first-admin.sh <이메일>' >&2; exit 1;; *@*.*) ;; *) echo '이메일 형식을 확인하세요.' >&2; exit 1;; esac
sed "s/v_email text := 'admin@example.com'/v_email text := '$1'/" sql/first-admin.sql | docker compose exec -T db psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres
echo "첫 관리자로 지정했습니다: $1"
