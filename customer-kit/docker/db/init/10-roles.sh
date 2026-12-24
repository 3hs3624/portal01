#!/bin/bash
# DB를 처음 만들 때 한 번 실행됩니다. AP 구성요소마다 다른 계정을 씁니다.
psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -v auth="$AUTH_DB_PASSWORD" -v rest="$REST_DB_PASSWORD" -v storage="$STORAGE_DB_PASSWORD" <<'SQL'
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
create role authenticator login noinherit password :'rest';
create role supabase_auth_admin login noinherit password :'auth';
create role supabase_storage_admin login noinherit password :'storage';
grant anon,authenticated,service_role to authenticator,supabase_storage_admin;
alter role authenticator set statement_timeout='120s';
alter role supabase_auth_admin set search_path=auth;
create schema auth authorization supabase_auth_admin;
create schema storage authorization supabase_storage_admin;
grant usage on schema auth,storage to anon,authenticated,service_role;
grant create on database postgres to supabase_storage_admin;
SQL
