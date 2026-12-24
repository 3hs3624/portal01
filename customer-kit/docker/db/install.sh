#!/bin/sh
# 포털 테이블·함수를 설치하고 상태를 확인합니다. AP 서버를 먼저 시작해야 합니다.
set -eu
cd "$(dirname "$0")"
sql() { docker compose exec -T db psql -X -q -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"; }
printf 'AP 서버의 로그인·파일 저장 구성 확인 중'
n=0
until [ "$(sql -At -c "select to_regclass('auth.identities') is not null and to_regprocedure('auth.uid()') is not null and to_regclass('storage.objects') is not null and exists(select 1 from information_schema.columns where table_schema='storage' and table_name='buckets' and column_name='allowed_mime_types')")" = t ]; do
 n=$((n+1)); [ "$n" -lt 60 ] || { echo; echo '실패: AP 서버가 DB에 접속하지 못했습니다. AP 서버에서 docker compose ps와 docker compose logs auth storage를 확인하세요.' >&2; exit 1; }
 printf .; sleep 2
done
echo
if [ "$(sql -At -c "select to_regclass('public.portal_workspaces') is null")" = t ]; then sql < sql/install.sql; echo '설치 완료'; else echo '이미 설치되어 있어 상태만 확인합니다.'; fi
sql -P pager=off < sql/install-check.sql
