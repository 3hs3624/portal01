#!/bin/sh
# 테이블·함수 설치, 빠진 단계 추가, 상태 확인, 첫 관리자 지정. 다시 실행해도 기존 자료를 바꾸지 않습니다.
# 사용법: installer.sh status | installer.sh install <관리자 이메일> | installer.sh schema (복원 전 빈 DB 준비)
set -eu
sql() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
one() { sql -At -c "$1"; }
installed() { [ "$(one "select to_regclass('public.portal_workspaces') is not null")" = t ]; }
has_admin() { [ "$(one "select exists(select 1 from portal_private.user_roles ur join portal_private.roles r on r.id=ur.role_id join portal_private.profiles p on p.user_id=ur.user_id where r.code='system_admin' and p.enabled)")" = t ]; }
check() { sql -At -F '|' -f /sql/install-check.sql; }
# 확인 결과에 문제로 나온 단계 가운데 다시 실행해도 자료가 바뀌지 않는 것(rerun.txt)만 고릅니다.
updates() { check | awk -F'|' 'NR==FNR{rerun[$1]=1;next} FNR>1{split($4,s," ");if(s[1] in rerun)print s[1]}' /sql/rerun.txt - | sort -u; }
if [ "${1:-}" = status ]; then
 if installed && has_admin; then echo ready; else echo new; fi
 if installed && [ -n "$(updates)" ]; then echo update; fi
 exit
fi
EMAIL="${2:-}"
n=0
until [ "$(one "select to_regclass('auth.identities') is not null and to_regprocedure('auth.uid()') is not null and exists(select 1 from information_schema.columns where table_schema='storage' and table_name='buckets' and column_name='allowed_mime_types')")" = t ]; do
 n=$((n+1)); [ "$n" -lt 60 ] || { echo '실패: 로그인·파일 저장 구성이 시작되지 않았습니다.' >&2; exit 1; }; sleep 2
done
export PGOPTIONS='-c client_min_messages=warning'
if ! installed; then sql -f /sql/install.sql; echo '데이터베이스 설치 완료'; fi
for step in $(updates); do sql -f "/sql/steps/$step.sql"; echo "새 기능 추가: $step"; done
state=$(check)
case "$state" in *'|정상|'*) echo '데이터베이스 상태: 정상';; *) echo "$state"; echo '실패: 데이터베이스 상태를 확인하세요.' >&2; exit 1;; esac
if [ "${1:-}" != schema ] && ! has_admin; then
 case "$EMAIL" in *[!A-Za-z0-9.@_+-]*|'') echo '실패: 관리자 이메일이 필요합니다.' >&2; exit 1;; *@*.*) ;; *) echo '실패: 이메일 형식을 확인하세요.' >&2; exit 1;; esac
 [ "$(one "select exists(select 1 from auth.users where lower(email)=lower('$EMAIL'))")" = t ] || node /app/create-user.mjs "$EMAIL"
 sed "s/v_email text := 'admin@example.com'/v_email text := '$EMAIL'/" /sql/first-admin.sql | sql
 echo "첫 관리자: $EMAIL"
fi
