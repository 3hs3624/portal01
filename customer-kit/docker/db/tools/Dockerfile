# 백업 도구: PostgreSQL 17 클라이언트와 Node.js만 합칩니다. 빌드할 때 별도 패키지를 받지 않습니다.
FROM node:24-bookworm-slim AS node
FROM postgres:17-bookworm
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY backup.mjs /app/backup.mjs
WORKDIR /app
ENTRYPOINT ["node", "/app/backup.mjs"]
