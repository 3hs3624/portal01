-- Metadata package governance (metadata engine M6). Run as postgres in Supabase SQL Editor after portal-admin.sql.
-- Organization-wide metadata packages change only through a request -> independent approval -> apply flow.
-- Requests, decisions and applied packages are kept as append-only change records for change-management evidence.
-- No user is granted the new permissions except the built-in system_admin role; assign meta.* roles in 시스템관리.
begin;
create schema portal_metadata;
revoke all on schema portal_metadata from public,anon,authenticated;
insert into portal_private.permissions(code,name,scope) values
 ('meta.request','메타데이터 변경 요청','metadata'),('meta.approve','메타데이터 변경 승인·적용','metadata')
on conflict(code) do update set name=excluded.name,scope=excluded.scope;
insert into portal_private.role_permissions(role_id,permission)
select r.id,p.code from portal_private.roles r cross join portal_private.permissions p where r.code='system_admin' and p.scope='metadata' on conflict do nothing;

-- One row per change request. Users are kept as UUIDs (no FK) so change records outlive deleted accounts.
create table portal_metadata.change_requests(
 id uuid primary key default gen_random_uuid(),
 app_id text not null check(app_id in('insight','projects')),
 kind text not null check(kind in('release','rollback','reset')),
 status text not null default 'review' check(status in('review','applied','rejected','withdrawn')),
 package jsonb,package_version text,checksum text check(checksum ~ '^sha256:[0-9a-f]{64}$'),
 base_version text not null,base_checksum text not null,
 changes jsonb not null default '[]' check(jsonb_typeof(changes)='array' and jsonb_array_length(changes)<=200),
 reason text not null check(length(btrim(reason)) between 1 and 240),
 target_request uuid references portal_metadata.change_requests(id),
 requested_by uuid not null,requested_at timestamptz not null default now(),
 decided_by uuid,decided_at timestamptz,decision_note text not null default '' check(length(decision_note)<=240),
 check((kind='reset')=(package is null)),
 check(package is null or (checksum is not null and package_version is not null)),
 check(status<>'applied' and status<>'rejected' or decided_by is not null and decided_by<>requested_by),
 check(status='review' or decided_at is not null)
);
create unique index metadata_one_open_request on portal_metadata.change_requests(app_id) where status='review';
create index metadata_requests_app_time on portal_metadata.change_requests(app_id,requested_at desc);
-- The organization's applied package per app. package null = the packaged default (after a reset).
create table portal_metadata.active_packages(
 app_id text primary key check(app_id in('insight','projects')),
 request_id uuid not null references portal_metadata.change_requests(id),
 package jsonb,package_version text,checksum text,
 applied_by uuid not null,applied_at timestamptz not null default now()
);
create table portal_metadata.change_events(
 id bigint generated always as identity primary key,
 request_id uuid not null references portal_metadata.change_requests(id),app_id text not null,
 action text not null check(action in('submit','withdraw','reject','approve','apply')),
 actor_id uuid not null,details jsonb not null default '{}',created_at timestamptz not null default now()
);
create index metadata_events_request on portal_metadata.change_events(request_id,id);
alter table portal_metadata.change_requests enable row level security;
alter table portal_metadata.active_packages enable row level security;
alter table portal_metadata.change_events enable row level security;
revoke all on portal_metadata.change_requests,portal_metadata.active_packages,portal_metadata.change_events from public,anon,authenticated;
revoke all on all sequences in schema portal_metadata from public,anon,authenticated;

-- Change records are append-only: events never change, requests change only once (review -> decision) and are never deleted.
create function portal_metadata.guard_records() returns trigger language plpgsql set search_path=pg_catalog as $$
begin
 if tg_table_name='change_events' or tg_op='DELETE' then raise exception 'Metadata change records are append-only' using errcode='42501';end if;
 if old.status<>'review' or new.id<>old.id or new.app_id<>old.app_id or new.kind<>old.kind or new.package is distinct from old.package or new.checksum is distinct from old.checksum
  or new.base_checksum<>old.base_checksum or new.reason<>old.reason or new.requested_by<>old.requested_by or new.requested_at<>old.requested_at or new.changes<>old.changes
 then raise exception 'Decided metadata requests cannot change' using errcode='42501';end if;
 return new;
end $$;
create trigger metadata_events_append_only before update or delete on portal_metadata.change_events for each row execute function portal_metadata.guard_records();
create trigger metadata_requests_guard before update or delete on portal_metadata.change_requests for each row execute function portal_metadata.guard_records();
revoke all on function portal_metadata.guard_records() from public,anon,authenticated;

-- Structural checks the server can make; semantic checks (code sets, templates, rules) run in the browser registry,
-- which also re-verifies the checksum before it uses an organization package.
create function portal_metadata.validate_package(p_app text,p jsonb) returns void language plpgsql immutable set search_path=pg_catalog as $$
begin
 if p is null or jsonb_typeof(p) is distinct from 'object' or p->>'format' is distinct from 'portal-metadata' or p->>'version' is distinct from '1' then raise exception 'Invalid metadata package' using errcode='22023';end if;
 if p->>'app' is distinct from p_app then raise exception 'Package app mismatch' using errcode='22023';end if;
 -- Both apps interpret major version 1; a new major needs an app release and an update of this check.
 if coalesce(p->>'packageVersion','') !~ '^1[.][0-9]{1,6}[.][0-9]{1,6}$' then raise exception 'Unsupported package version' using errcode='22023';end if;
 if coalesce(p->>'checksum','') !~ '^sha256:[0-9a-f]{64}$' then raise exception 'Package checksum required' using errcode='22023';end if;
 if jsonb_typeof(p->'definitions') is distinct from 'object' then raise exception 'Package definitions required' using errcode='22023';end if;
 if octet_length(p::text)>1048576 then raise exception 'Package too large' using errcode='22023';end if;
 if (p->'definitions')::text ~* '(<script|javascript:|\mfunction\s*\(|=>)' then raise exception 'Executable content is not allowed' using errcode='22023';end if;
end $$;
revoke all on function portal_metadata.validate_package(text,jsonb) from public,anon,authenticated;

create function portal_metadata.request_json(r portal_metadata.change_requests,uid uuid,with_package boolean default false) returns jsonb language sql stable set search_path=pg_catalog,portal_metadata,portal_private as $$
 select jsonb_build_object('id',r.id,'app',r.app_id,'kind',r.kind,'status',r.status,'packageVersion',r.package_version,'checksum',r.checksum,
  'baseVersion',r.base_version,'baseChecksum',r.base_checksum,'changes',r.changes,'reason',r.reason,'targetRequest',r.target_request,
  'requestedBy',coalesce((select display_name from portal_private.profiles where user_id=r.requested_by),'(삭제된 사용자)'),'requestedByMe',r.requested_by=uid,'requestedAt',r.requested_at,
  'decidedBy',case when r.decided_by is null then null else coalesce((select display_name from portal_private.profiles where user_id=r.decided_by),'(삭제된 사용자)') end,
  'decidedAt',r.decided_at,'decisionNote',r.decision_note,
  'events',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'at',e.created_at,'actor',coalesce(p.display_name,'(삭제된 사용자)')) order by e.id) from portal_metadata.change_events e left join portal_private.profiles p on p.user_id=e.actor_id where e.request_id=r.id),'[]'::jsonb))
  ||case when with_package then jsonb_build_object('package',r.package) else '{}'::jsonb end
$$;
revoke all on function portal_metadata.request_json(portal_metadata.change_requests,uuid,boolean) from public,anon,authenticated;

create function portal_metadata.record(r portal_metadata.change_requests,p_action text,uid uuid,p_details jsonb default '{}') returns void language sql set search_path=pg_catalog as $$
 insert into portal_metadata.change_events(request_id,app_id,action,actor_id,details) values(r.id,r.app_id,p_action,uid,coalesce(p_details,'{}'::jsonb));
 insert into portal_private.audit_logs(actor_id,action,target_id,details) values(uid,'metadata_'||p_action,r.id,jsonb_build_object('app',r.app_id,'kind',r.kind,'version',r.package_version,'checksum',r.checksum)||coalesce(p_details,'{}'::jsonb));
$$;
revoke all on function portal_metadata.record(portal_metadata.change_requests,text,uuid,jsonb) from public,anon,authenticated;

create function portal_metadata.action(p_action text,p_args jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,portal_metadata as $$
declare uid uuid:=auth.uid();a text:=p_args->>'app';k text;r portal_metadata.change_requests;t portal_metadata.change_requests;cur portal_metadata.active_packages;
 can_request boolean;can_approve boolean;pkg jsonb;note text;changes jsonb;result jsonb;
begin
 if uid is null or jsonb_typeof(p_args) is distinct from 'object' then raise exception 'Authentication required' using errcode='42501';end if;
 if not exists(select 1 from portal_private.profiles where user_id=uid and enabled) then raise exception 'Account disabled' using errcode='42501';end if;
 can_request:=portal_private.has_permission(uid,'meta.request');can_approve:=portal_private.has_permission(uid,'meta.approve');
 if p_action='active' then
  -- Every signed-in user reads the organization package of the apps they may use.
  select coalesce(jsonb_object_agg(p.app_id,jsonb_build_object('package',p.package,'packageVersion',p.package_version,'checksum',p.checksum,'requestId',p.request_id,'appliedAt',p.applied_at)),'{}'::jsonb) into result
  from portal_metadata.active_packages p where portal_private.has_permission(uid,'app.'||p.app_id||'.read');
  return jsonb_build_object('configured',true,'apps',jsonb_build_array('insight','projects'),'packages',result);
 end if;
 if not can_request and not can_approve then raise exception 'Metadata permission required' using errcode='42501';end if;
 if p_action='state' then
  select coalesce(jsonb_object_agg(p.app_id,jsonb_build_object('packageVersion',p.package_version,'checksum',p.checksum,'requestId',p.request_id,'appliedAt',p.applied_at,
   'appliedBy',coalesce((select display_name from portal_private.profiles where user_id=p.applied_by),'(삭제된 사용자)'))),'{}'::jsonb) into result from portal_metadata.active_packages p;
  return jsonb_build_object('configured',true,'canRequest',can_request,'canApprove',can_approve,'active',result,
   'open',coalesce((select jsonb_agg(portal_metadata.request_json(x,uid,true) order by x.requested_at) from portal_metadata.change_requests x where x.status='review'),'[]'::jsonb),
   'history',coalesce((select jsonb_agg(portal_metadata.request_json(x,uid) order by x.decided_at desc) from (select * from portal_metadata.change_requests where status<>'review' order by decided_at desc limit 60) x),'[]'::jsonb));
 elsif p_action='package' then
  select * into r from portal_metadata.change_requests where id=(p_args->>'id')::uuid;
  if not found then raise exception 'Metadata request not found' using errcode='22023';end if;
  return portal_metadata.request_json(r,uid,true);
 elsif p_action='submit' then
  if not can_request then raise exception 'Request permission required' using errcode='42501';end if;
  if a is null or a not in('insight','projects') then raise exception 'Invalid app' using errcode='22023';end if;
  k:=p_args->>'kind';note:=btrim(coalesce(p_args->>'reason',''));
  if k is null or k not in('release','rollback','reset') then raise exception 'Invalid request kind' using errcode='22023';end if;
  if length(note) not between 1 and 240 then raise exception 'Reason required' using errcode='22023';end if;
  changes:=coalesce(p_args->'changes','[]'::jsonb);
  if jsonb_typeof(changes) is distinct from 'array' or exists(select 1 from jsonb_array_elements(changes) c where jsonb_typeof(c) is distinct from 'string' or length(c#>>'{}')>200) then raise exception 'Invalid change summary' using errcode='22023';end if;
  if jsonb_array_length(changes)>200 then changes:=(select jsonb_agg(c) from (select c from jsonb_array_elements(changes) with ordinality x(c,n) order by n limit 200) y);end if;
  perform pg_advisory_xact_lock(hashtextextended('portal_metadata:'||a,612));
  if exists(select 1 from portal_metadata.change_requests where app_id=a and status='review') then raise exception 'A request for this app is already in review' using errcode='PT409';end if;
  select * into cur from portal_metadata.active_packages where app_id=a;
  if k='release' then pkg:=p_args->'package';
  elsif k='rollback' then
   select * into t from portal_metadata.change_requests where id=(p_args->>'target')::uuid and app_id=a and status='applied';
   if not found then raise exception 'Rollback target not found' using errcode='22023';end if;
   pkg:=t.package;if pkg is null then k:='reset';end if;
  end if;
  if k='reset' then
   if cur.package is null then raise exception 'Already using the default package' using errcode='22023';end if;
  else
   perform portal_metadata.validate_package(a,pkg);
   if pkg->>'checksum' is not distinct from cur.checksum then raise exception 'The package is already applied' using errcode='22023';end if;
  end if;
  insert into portal_metadata.change_requests(app_id,kind,package,package_version,checksum,base_version,base_checksum,changes,reason,target_request,requested_by)
  values(a,k,pkg,pkg->>'packageVersion',pkg->>'checksum',coalesce(cur.package_version,'default'),coalesce(cur.checksum,'default'),changes,note,t.id,uid) returning * into r;
  perform portal_metadata.record(r,'submit',uid,jsonb_build_object('reason',note));
  return portal_metadata.request_json(r,uid);
 end if;
 select * into r from portal_metadata.change_requests where id=(p_args->>'id')::uuid for update;
 if not found then raise exception 'Metadata request not found' using errcode='22023';end if;
 if r.status<>'review' then raise exception 'The request is no longer in review' using errcode='PT409';end if;
 note:=left(btrim(coalesce(p_args->>'note','')),240);
 if p_action='withdraw' then
  if r.requested_by<>uid then raise exception 'Only the requester can withdraw' using errcode='42501';end if;
  update portal_metadata.change_requests set status='withdrawn',decided_at=now(),decision_note=note where id=r.id returning * into r;
  perform portal_metadata.record(r,'withdraw',uid);
 elsif p_action in('approve','reject') then
  if not can_approve then raise exception 'Approval permission required' using errcode='42501';end if;
  -- Separation of duties: a requester never approves or rejects their own request.
  if r.requested_by=uid then raise exception 'Requester cannot approve own request' using errcode='42501';end if;
  if p_action='reject' then
   if note='' then raise exception 'Rejection note required' using errcode='22023';end if;
   update portal_metadata.change_requests set status='rejected',decided_by=uid,decided_at=now(),decision_note=note where id=r.id returning * into r;
   perform portal_metadata.record(r,'reject',uid,jsonb_build_object('note',note));
  else
   perform pg_advisory_xact_lock(hashtextextended('portal_metadata:'||r.app_id,612));
   select * into cur from portal_metadata.active_packages where app_id=r.app_id;
   if coalesce(cur.checksum,'default') is distinct from r.base_checksum then raise exception 'The applied package changed after the request; submit again' using errcode='PT409';end if;
   if r.package is not null then perform portal_metadata.validate_package(r.app_id,r.package);end if;
   update portal_metadata.change_requests set status='applied',decided_by=uid,decided_at=now(),decision_note=note where id=r.id returning * into r;
   perform portal_metadata.record(r,'approve',uid,jsonb_build_object('note',note));
   insert into portal_metadata.active_packages(app_id,request_id,package,package_version,checksum,applied_by,applied_at)
   values(r.app_id,r.id,r.package,r.package_version,r.checksum,uid,now())
   on conflict(app_id) do update set request_id=excluded.request_id,package=excluded.package,package_version=excluded.package_version,checksum=excluded.checksum,applied_by=excluded.applied_by,applied_at=excluded.applied_at;
   perform portal_metadata.record(r,'apply',uid,jsonb_build_object('fromVersion',r.base_version,'fromChecksum',r.base_checksum));
  end if;
 else raise exception 'Invalid metadata operation' using errcode='22023';end if;
 return portal_metadata.request_json(r,uid);
end $$;
revoke all on function portal_metadata.action(text,jsonb) from public,anon;
grant usage on schema portal_metadata to authenticated;
grant execute on function portal_metadata.action(text,jsonb) to authenticated;
create function public.portal_metadata(p_action text,p_args jsonb default '{}') returns jsonb language sql security invoker set search_path=pg_catalog as $$select portal_metadata.action(p_action,p_args)$$;
revoke all on function public.portal_metadata(text,jsonb) from public,anon;
grant execute on function public.portal_metadata(text,jsonb) to authenticated;
commit;
