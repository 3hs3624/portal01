-- Local stand-in for the Supabase-managed parts that the portal SQL depends on. Test use only.
create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create schema storage;create schema cron;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',email_confirmed_at timestamptz,
 confirmed_at timestamptz generated always as (email_confirmed_at) stored,created_at timestamptz default now(),last_sign_in_at timestamptz);
create table auth.identities(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,provider text not null,provider_id text not null,identity_data jsonb not null default '{}');
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid,owner_id text,unique(bucket_id,name));
alter table storage.objects enable row level security;
create table cron.job(jobid bigint generated always as identity primary key,jobname text unique,schedule text,command text,active boolean default true);
create function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command) values($1,$2,$3) on conflict(jobname) do update set schedule=$2,command=$3 returning jobid$$;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth,storage,public to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;
grant all on all tables in schema storage to anon,authenticated,service_role;
