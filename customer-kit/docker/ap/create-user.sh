#!/bin/sh
# 메일 확인이 끝난 계정을 만듭니다. 첫 관리자에게만 쓰고, 이후 사용자는 포털에서 초대합니다.
set -eu
cd "$(dirname "$0")"
[ -n "${1:-}" ] || { echo '사용법: sh create-user.sh <이메일>' >&2; exit 1; }
docker compose exec -T functions node /app/create-user.mjs "$1"
