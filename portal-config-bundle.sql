-- Configuration bundle: promote process settings from one Portal installation (development) to another (production).
-- Run as postgres in Supabase SQL Editor after portal-metadata-change-control.sql (M7). Paste the whole file, then Run.
-- Safe to run again: every statement is idempotent.
--  * A bundle carries metadata packages, role definitions, required approval counts and Insight BI dashboards/metrics.
--    It never carries accounts, role assignments, groups, business data rows or project contents.
--  * submit -> independent approval -> apply of every section in one transaction. The settings a request was compared
--    with are fingerprinted; if they change before the approval, the approval is refused.
--  * Roles are merged by code (roles missing from the bundle stay; system_admin is never touched). An approver can
--    neither grant nor modify permissions beyond their own.
--  * The state before each apply is kept, so an applied bundle can be rolled back through the same approval.
begin;
create table if not exists portal_metadata.bundle_requests(
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in('release','rollback')),
 status text not null default 'review' check(status in('review','applied','rejected','withdrawn')),
 origin text not null default '' check(length(origin)<=200),
 bundle_created_at text not null default '' check(length(bundle_created_at)<=40),
 checksum text check(checksum ~ '^sha256:[0-9a-f]{64}$'),
 sections jsonb not null,base_digest text not null,before jsonb,
 reason text not null check(length(btrim(reason)) between 1 and 240),
 required_approvals int not null check(required_approvals between 1 and 5),
 target_request uuid references portal_metadata.bundle_requests(id),
 requested_by uuid not null,requested_at timestamptz not null default now(),
 decided_by uuid,decided_at timestamptz,decision_note text not null default '' check(length(decision_note)<=240),
 check(status not in('applied','rejected') or decided_by is not null and decided_by<>requested_by),
 check(status='review' or decided_at is not null),
 check(status<>'applied' or before is not null)
);
create unique index if not exists bundle_one_open_request on portal_metadata.bundle_requests(status) where status='review';
create table if not exists portal_metadata.bundle_approvals(
 request_id uuid not null references portal_metadata.bundle_requests(id),approver uuid not null,
 note text not null default '' check(length(note)<=240),approved_at timestamptz not null default now(),
 primary key(request_id,approver)
);
-- The dashboards and metrics the organization distributes (definitions only, no data rows). One row at most.
create table if not exists portal_metadata.board_library(
 singleton boolean primary key default true check(singleton),
 boards jsonb not null,request_id uuid not null references portal_metadata.bundle_requests(id),
 applied_by uuid not null,applied_at timestamptz not null default now()
);
alter table portal_metadata.bundle_requests enable row level security;
alter table portal_metadata.bundle_approvals enable row level security;
alter table portal_metadata.board_library enable row level security;
revoke all on portal_metadata.bundle_requests,portal_metadata.bundle_approvals,portal_metadata.board_library from public,anon,authenticated;

create or replace function portal_metadata.guard_bundles() returns trigger language plpgsql set search_path=pg_catalog as $$
declare mutable text[]:=array['status','before','decided_by','decided_at','decision_note'];
begin
 if tg_table_name<>'bundle_requests' or tg_op='DELETE' then raise exception 'Bundle records are append-only' using errcode='42501';end if;
 if old.status<>'review' or (to_jsonb(new)-mutable) is distinct from (to_jsonb(old)-mutable) then raise exception 'Decided bundle requests cannot change' using errcode='42501';end if;
 return new;
end $$;
drop trigger if exists bundle_requests_guard on portal_metadata.bundle_requests;
create trigger bundle_requests_guard before update or delete on portal_metadata.bundle_requests for each row execute function portal_metadata.guard_bundles();
drop trigger if exists bundle_approvals_guard on portal_metadata.bundle_approvals;
create trigger bundle_approvals_guard before update or delete on portal_metadata.bundle_approvals for each row execute function portal_metadata.guard_bundles();
revoke all on function portal_metadata.guard_bundles() from public,anon,authenticated;

-- The settings of this server in bundle form. p_scope limits them to what a bundle would touch (null = everything).
create or replace function portal_metadata.bundle_current(p_scope jsonb default null) returns jsonb language sql stable set search_path=pg_catalog as $$
 select (case when p_scope is null or p_scope ? 'metadata' then jsonb_build_object('metadata',(
   select jsonb_object_agg(a.app,coalesce(p.package,'{"default":true}'::jsonb)) from unnest(array['insight','projects']) a(app)
   left join portal_metadata.active_packages p on p.app_id=a.app where p_scope is null or p_scope->'metadata' ? a.app)) else '{}'::jsonb end)
 ||(case when p_scope is null or p_scope ? 'roles' then jsonb_build_object('roles',coalesce((
   select jsonb_agg(jsonb_build_object('code',r.code,'name',r.name,'description',r.description,'builtin',r.builtin,
    'permissions',coalesce((select jsonb_agg(rp.permission order by rp.permission) from portal_private.role_permissions rp where rp.role_id=r.id),'[]'::jsonb)) order by r.code)
   from portal_private.roles r where r.code<>'system_admin' and (p_scope is null or exists(select 1 from jsonb_array_elements(p_scope->'roles') x where x->>'code'=r.code))),'[]'::jsonb)) else '{}'::jsonb end)
 ||(case when p_scope is null or p_scope ? 'approvals' then jsonb_build_object('approvals',(
   select jsonb_object_agg(a.app,coalesce(p.required_approvals,1)) from unnest(array['insight','projects']) a(app)
   left join portal_metadata.policies p on p.app_id=a.app where p_scope is null or p_scope->'approvals' ? a.app)) else '{}'::jsonb end)
 ||(case when p_scope is null or p_scope ? 'boards' then jsonb_build_object('boards',coalesce((select boards from portal_metadata.board_library),'{"dashboards":[],"metrics":[]}'::jsonb)) else '{}'::jsonb end)
$$;
revoke all on function portal_metadata.bundle_current(jsonb) from public,anon,authenticated;

-- Fingerprint of what a set of sections means: packages by checksum, roles without order or a built-in role's name.
create or replace function portal_metadata.bundle_digest(p jsonb) returns text language sql stable set search_path=pg_catalog as $$
 select encode(sha256(convert_to((p
 ||(case when p ? 'metadata' then jsonb_build_object('metadata',(select jsonb_object_agg(k,case when v->>'default'='true' then 'default' else v->>'checksum' end) from jsonb_each(p->'metadata') e(k,v))) else '{}'::jsonb end)
 ||(case when p ? 'roles' then jsonb_build_object('roles',(select jsonb_object_agg(x->>'code',jsonb_build_object('description',coalesce(x->>'description',''),
    'name',case when exists(select 1 from portal_private.roles r where r.code=x->>'code' and r.builtin) then null else btrim(x->>'name') end,
    'permissions',(select jsonb_agg(distinct q order by q) from jsonb_array_elements_text(x->'permissions') q))) from jsonb_array_elements(p->'roles') x)) else '{}'::jsonb end))::text,'UTF8')),'hex')
$$;
revoke all on function portal_metadata.bundle_digest(jsonb) from public,anon,authenticated;

create or replace function portal_metadata.bundle_validate(p jsonb) returns void language plpgsql stable set search_path=pg_catalog as $$
declare k text;v jsonb;x jsonb;unknown text;
begin
 if p is null or jsonb_typeof(p) is distinct from 'object' or p='{}'::jsonb or octet_length(p::text)>2097152 then raise exception 'Invalid bundle' using errcode='22023';end if;
 if exists(select 1 from jsonb_object_keys(p) s where s not in('metadata','roles','approvals','boards')) then raise exception 'Unknown bundle section' using errcode='22023';end if;
 if p ? 'metadata' then
  if jsonb_typeof(p->'metadata') is distinct from 'object' or p->'metadata'='{}'::jsonb then raise exception 'Invalid bundle metadata' using errcode='22023';end if;
  for k,v in select * from jsonb_each(p->'metadata') loop
   if k not in('insight','projects') or jsonb_typeof(v) is distinct from 'object' then raise exception 'Invalid bundle metadata' using errcode='22023';end if;
   if v->>'default' is distinct from 'true' then perform portal_metadata.validate_package(k,v);end if;
  end loop;
 end if;
 if p ? 'roles' then
  if jsonb_typeof(p->'roles') is distinct from 'array' or jsonb_array_length(p->'roles')>200 then raise exception 'Invalid bundle roles' using errcode='22023';end if;
  for x in select * from jsonb_array_elements(p->'roles') loop
   if jsonb_typeof(x) is distinct from 'object' or coalesce(x->>'code','')!~'^[a-z][a-z0-9_]{2,39}$' or x->>'code'='system_admin'
    or length(btrim(coalesce(x->>'name',''))) not between 1 and 80 or length(coalesce(x->>'description',''))>300 or jsonb_typeof(x->'permissions') is distinct from 'array'
   then raise exception 'Invalid bundle roles' using errcode='22023';end if;
   select q into unknown from jsonb_array_elements_text(x->'permissions') q where not exists(select 1 from portal_private.permissions z where z.code=q) limit 1;
   if found then raise exception 'Unknown permission in bundle: %',unknown using errcode='22023';end if;
  end loop;
  if (select count(distinct r->>'code')<>count(*) from jsonb_array_elements(p->'roles') r) then raise exception 'Invalid bundle roles' using errcode='22023';end if;
 end if;
 if p ? 'approvals' then
  if jsonb_typeof(p->'approvals') is distinct from 'object' or p->'approvals'='{}'::jsonb or exists(select 1 from jsonb_each_text(p->'approvals') e(a,n) where a not in('insight','projects') or coalesce(n,'')!~'^[1-5]$')
  then raise exception 'Invalid bundle approvals' using errcode='22023';end if;
 end if;
 if p ? 'boards' then
  if jsonb_typeof(p->'boards') is distinct from 'object' or jsonb_typeof(p#>'{boards,dashboards}') is distinct from 'array' or jsonb_typeof(p#>'{boards,metrics}') is distinct from 'array'
   or jsonb_array_length(p#>'{boards,dashboards}')>40 or jsonb_array_length(p#>'{boards,metrics}')>500 then raise exception 'Invalid bundle boards' using errcode='22023';end if;
  if exists(select 1 from jsonb_array_elements((p#>'{boards,dashboards}')||(p#>'{boards,metrics}')) d where jsonb_typeof(d) is distinct from 'object' or length(coalesce(d->>'id','')) not between 1 and 100 or length(coalesce(d->>'name','')) not between 1 and 60)
   or (select count(distinct d->>'id')<>count(*) from jsonb_array_elements(p#>'{boards,dashboards}') d) or (select count(distinct d->>'id')<>count(*) from jsonb_array_elements(p#>'{boards,metrics}') d)
  then raise exception 'Invalid bundle boards' using errcode='22023';end if;
 end if;
end $$;
revoke all on function portal_metadata.bundle_validate(jsonb) from public,anon,authenticated;

create or replace function portal_metadata.bundle_json(r portal_metadata.bundle_requests,uid uuid,with_content boolean) returns jsonb language sql stable set search_path=pg_catalog as $$
 select jsonb_build_object('id',r.id,'kind',r.kind,'status',r.status,'origin',r.origin,'createdAt',r.bundle_created_at,'checksum',r.checksum,'reason',r.reason,'targetRequest',r.target_request,
  'sectionNames',(select jsonb_agg(k order by k) from jsonb_object_keys(r.sections) k),'requiredApprovals',r.required_approvals,
  'approvals',coalesce((select jsonb_agg(jsonb_build_object('by',portal_metadata.display_name(a.approver),'at',a.approved_at,'note',a.note) order by a.approved_at) from portal_metadata.bundle_approvals a where a.request_id=r.id),'[]'::jsonb),
  'approvedByMe',exists(select 1 from portal_metadata.bundle_approvals a where a.request_id=r.id and a.approver=uid),
  'requestedBy',portal_metadata.display_name(r.requested_by),'requestedByMe',r.requested_by=uid,'requestedAt',r.requested_at,
  'decidedBy',portal_metadata.display_name(r.decided_by),'decidedAt',r.decided_at,'decisionNote',r.decision_note)
 -- Role definitions are shown only to users who may read roles in system administration.
 ||case when not with_content then '{}'::jsonb when portal_private.has_permission(uid,'system.roles.read') then jsonb_build_object('sections',r.sections,'before',r.before,'hidden','[]'::jsonb)
  else jsonb_build_object('sections',r.sections-'roles','before',r.before-'roles','hidden',case when r.sections ? 'roles' then '["roles"]'::jsonb else '[]'::jsonb end) end
$$;
revoke all on function portal_metadata.bundle_json(portal_metadata.bundle_requests,uuid,boolean) from public,anon,authenticated;

create or replace function portal_metadata.bundle_record(r portal_metadata.bundle_requests,p_action text,uid uuid,p_details jsonb default '{}') returns void language sql set search_path=pg_catalog as $$
 insert into portal_private.audit_logs(actor_id,action,target_id,details) values(uid,'config_bundle_'||p_action,r.id,
  jsonb_build_object('kind',r.kind,'origin',r.origin,'checksum',r.checksum,'sections',(select jsonb_agg(k order by k) from jsonb_object_keys(r.sections) k),'reason',r.reason)||coalesce(p_details,'{}'::jsonb));
$$;
revoke all on function portal_metadata.bundle_record(portal_metadata.bundle_requests,text,uuid,jsonb) from public,anon,authenticated;

-- Applies every section inside the caller's transaction: any error leaves all settings as they were.
create or replace function portal_metadata.bundle_apply(p_id uuid,uid uuid) returns portal_metadata.bundle_requests language plpgsql set search_path=pg_catalog as $$
declare r portal_metadata.bundle_requests;m portal_metadata.change_requests;cur portal_metadata.active_packages;old jsonb;k text;v jsonb;x jsonb;rid uuid;perm text;need int;approvers int;prior jsonb;
begin
 select * into r from portal_metadata.bundle_requests where id=p_id for update;
 old:=portal_metadata.bundle_current(r.sections);
 if portal_metadata.bundle_digest(old) is distinct from r.base_digest then raise exception 'The settings changed after the bundle request' using errcode='PT409';end if;
 perform portal_metadata.bundle_validate(r.sections);
 for k,v in select * from jsonb_each(coalesce(r.sections->'metadata','{}'::jsonb)) order by 1 loop
  cur:=null;select * into cur from portal_metadata.active_packages where app_id=k;
  if v->>'default'='true' then v:=null;end if;
  if v->>'checksum' is not distinct from cur.checksum then continue;end if;
  if exists(select 1 from portal_metadata.change_requests where app_id=k and status='scheduled') then raise exception 'A scheduled change is pending for this app' using errcode='PT409';end if;
  -- The same change record a single-package change leaves, so its history and rollback keep working.
  insert into portal_metadata.change_requests(app_id,kind,status,package,package_version,checksum,base_version,base_checksum,changes,reason,requested_by,requested_at,decided_by,decided_at,decision_note,required_approvals,applied_at)
  values(k,case when v is null then 'reset' else 'release' end,'applied',v,v->>'packageVersion',v->>'checksum',coalesce(cur.package_version,'default'),coalesce(cur.checksum,'default'),'["설정 묶음으로 적용"]',r.reason,r.requested_by,r.requested_at,uid,now(),r.decision_note,r.required_approvals,now()) returning * into m;
  insert into portal_metadata.approvals(request_id,approver,note,approved_at) select m.id,a.approver,a.note,a.approved_at from portal_metadata.bundle_approvals a where a.request_id=r.id;
  insert into portal_metadata.active_packages(app_id,request_id,package,package_version,checksum,applied_by,applied_at) values(k,m.id,v,v->>'packageVersion',v->>'checksum',uid,now())
  on conflict(app_id) do update set request_id=excluded.request_id,package=excluded.package,package_version=excluded.package_version,checksum=excluded.checksum,applied_by=excluded.applied_by,applied_at=excluded.applied_at;
  perform portal_metadata.record(m,'apply',uid,jsonb_build_object('fromVersion',m.base_version,'fromChecksum',m.base_checksum,'trigger','bundle','bundle',r.id));
 end loop;
 for x in select * from jsonb_array_elements(coalesce(r.sections->'roles','[]'::jsonb)) loop
  prior:=(select o from jsonb_array_elements(old->'roles') o where o->>'code'=x->>'code');
  if prior is not null and portal_metadata.bundle_digest(jsonb_build_object('roles',jsonb_build_array(prior)))=portal_metadata.bundle_digest(jsonb_build_object('roles',jsonb_build_array(x))) then continue;end if;
  for perm in select jsonb_array_elements_text((x->'permissions')||coalesce(prior->'permissions','[]'::jsonb)) loop
   if not portal_private.has_permission(uid,perm) then raise exception 'Cannot grant permissions beyond your own' using errcode='42501';end if;
  end loop;
  if prior is null then insert into portal_private.roles(code,name,description) values(x->>'code',btrim(x->>'name'),coalesce(x->>'description','')) returning id into rid;
  else update portal_private.roles set name=case when builtin then name else btrim(x->>'name') end,description=coalesce(x->>'description','') where code=x->>'code' returning id into rid;end if;
  delete from portal_private.role_permissions where role_id=rid;
  insert into portal_private.role_permissions(role_id,permission) select distinct rid,q from jsonb_array_elements_text(x->'permissions') q;
  insert into portal_private.audit_logs(actor_id,action,target_id,details) values(uid,'role_save',rid,jsonb_build_object('bundle',r.id,'before',prior,'after',x));
 end loop;
 if r.sections ? 'approvals' then
  -- Counted after the roles, which may add or remove approvers.
  select count(*) into approvers from portal_private.profiles p where p.enabled and portal_private.has_permission(p.user_id,'meta.approve');
  for k,v in select * from jsonb_each(r.sections->'approvals') loop
   need:=(v#>>'{}')::int;if need=(old#>>array['approvals',k])::int then continue;end if;
   if need>1 and need>approvers-1 then raise exception 'Not enough approvers for this approval count' using errcode='22023';end if;
   insert into portal_metadata.policies(app_id,required_approvals,updated_by,updated_at) values(k,need,uid,now())
   on conflict(app_id) do update set required_approvals=excluded.required_approvals,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
   insert into portal_private.audit_logs(actor_id,action,target_id,details) values(uid,'metadata_policy',null,jsonb_build_object('app',k,'bundle',r.id,'before',jsonb_build_object('requiredApprovals',old#>array['approvals',k]),'after',jsonb_build_object('requiredApprovals',need)));
  end loop;
 end if;
 if r.sections ? 'boards' then
  insert into portal_metadata.board_library(singleton,boards,request_id,applied_by,applied_at) values(true,r.sections->'boards',r.id,uid,now())
  on conflict(singleton) do update set boards=excluded.boards,request_id=excluded.request_id,applied_by=excluded.applied_by,applied_at=excluded.applied_at;
 end if;
 update portal_metadata.bundle_requests set status='applied',before=old where id=r.id returning * into r;
 perform portal_metadata.bundle_record(r,'apply',uid);
 return r;
end $$;
revoke all on function portal_metadata.bundle_apply(uuid,uuid) from public,anon,authenticated;

create or replace function portal_metadata.bundle_action(p_action text,p_args jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare uid uuid:=auth.uid();r portal_metadata.bundle_requests;t portal_metadata.bundle_requests;s jsonb;k text;note text;base text;need int;votes int;can_request boolean;can_approve boolean;can_roles boolean;result jsonb;
begin
 if uid is null or jsonb_typeof(p_args) is distinct from 'object' then raise exception 'Authentication required' using errcode='42501';end if;
 if not exists(select 1 from portal_private.profiles where user_id=uid and enabled) then raise exception 'Account disabled' using errcode='42501';end if;
 if p_action='library' then
  if not portal_private.has_permission(uid,'app.insight.read') then raise exception 'Application permission required' using errcode='42501';end if;
  return coalesce((select jsonb_build_object('boards',l.boards,'requestId',l.request_id,'appliedAt',l.applied_at) from portal_metadata.board_library l),'{"boards":{"dashboards":[],"metrics":[]}}'::jsonb);
 end if;
 can_request:=portal_private.has_permission(uid,'meta.request');can_approve:=portal_private.has_permission(uid,'meta.approve');can_roles:=portal_private.has_permission(uid,'system.roles.read');
 if not can_request and not can_approve then raise exception 'Metadata permission required' using errcode='42501';end if;
 perform portal_metadata.apply_due(uid);
 if p_action='state' then
  result:=portal_metadata.bundle_current();if not can_roles then result:=result-'roles';end if;
  return jsonb_build_object('configured',true,'canRequest',can_request,'canApprove',can_approve,'canReadRoles',can_roles,'canManageRoles',portal_private.has_permission(uid,'system.roles.manage'),'canPolicy',portal_private.has_permission(uid,'meta.policy'),
   'requiredApprovals',coalesce((select max(required_approvals) from portal_metadata.policies),1),'current',result,
   'open',(select portal_metadata.bundle_json(x,uid,true) from portal_metadata.bundle_requests x where x.status='review'),
   'history',coalesce((select jsonb_agg(portal_metadata.bundle_json(x,uid,false) order by x.decided_at desc) from (select * from portal_metadata.bundle_requests where status<>'review' order by decided_at desc limit 30) x),'[]'::jsonb));
 elsif p_action='get' then
  select * into r from portal_metadata.bundle_requests where id=(p_args->>'id')::uuid;
  if not found then raise exception 'Bundle request not found' using errcode='22023';end if;
  return portal_metadata.bundle_json(r,uid,true);
 end if;
 -- Role edits in system administration and metadata changes use the same locks, so nothing moves between compare and apply.
 perform pg_advisory_xact_lock(81234001);
 foreach k in array array['insight','projects'] loop perform pg_advisory_xact_lock(hashtextextended('portal_metadata:'||k,612));end loop;
 if p_action='submit' then
  if not can_request then raise exception 'Request permission required' using errcode='42501';end if;
  k:=coalesce(p_args->>'kind','release');note:=btrim(coalesce(p_args->>'reason',''));
  if k not in('release','rollback') then raise exception 'Invalid request kind' using errcode='22023';end if;
  if length(note) not between 1 and 240 then raise exception 'Reason required' using errcode='22023';end if;
  if exists(select 1 from portal_metadata.bundle_requests where status='review') then raise exception 'A bundle request is open' using errcode='PT409';end if;
  if k='rollback' then
   select * into t from portal_metadata.bundle_requests where id=(p_args->>'target')::uuid and status='applied';
   if not found then raise exception 'Rollback target not found' using errcode='22023';end if;
   s:=t.before;
  else
   s:=p_args->'sections';
   if coalesce(p_args->>'checksum','') !~ '^sha256:[0-9a-f]{64}$' then raise exception 'Invalid bundle' using errcode='22023';end if;
  end if;
  perform portal_metadata.bundle_validate(s);
  if s ? 'roles' and not can_roles then raise exception 'Role read permission required' using errcode='42501';end if;
  if exists(select 1 from portal_metadata.change_requests c where c.status='scheduled' and s->'metadata' ? c.app_id) then raise exception 'A scheduled change is pending for this app' using errcode='PT409';end if;
  base:=portal_metadata.bundle_digest(portal_metadata.bundle_current(s));
  if base=portal_metadata.bundle_digest(s) then raise exception 'The bundle changes nothing' using errcode='22023';end if;
  need:=coalesce((select max(required_approvals) from portal_metadata.policies),1);
  insert into portal_metadata.bundle_requests(kind,origin,bundle_created_at,checksum,sections,base_digest,reason,required_approvals,target_request,requested_by)
  values(k,case when k='release' then left(coalesce(p_args->>'origin',''),200) else '' end,case when k='release' then left(coalesce(p_args->>'createdAt',''),40) else '' end,case when k='release' then p_args->>'checksum' end,s,base,note,need,t.id,uid) returning * into r;
  perform portal_metadata.bundle_record(r,'submit',uid);
  return portal_metadata.bundle_json(r,uid,true);
 end if;
 select * into r from portal_metadata.bundle_requests where id=(p_args->>'id')::uuid for update;
 if not found then raise exception 'Bundle request not found' using errcode='22023';end if;
 if r.status<>'review' then raise exception 'The request is no longer in review' using errcode='PT409';end if;
 note:=left(btrim(coalesce(p_args->>'note','')),240);
 if p_action='withdraw' then
  if r.requested_by<>uid then raise exception 'Only the requester can withdraw' using errcode='42501';end if;
  update portal_metadata.bundle_requests set status='withdrawn',decided_at=now(),decision_note=note where id=r.id returning * into r;
  perform portal_metadata.bundle_record(r,'withdraw',uid);
 elsif p_action in('approve','reject') then
  if not can_approve then raise exception 'Approval permission required' using errcode='42501';end if;
  if r.requested_by=uid then raise exception 'Requester cannot approve own request' using errcode='42501';end if;
  if exists(select 1 from portal_metadata.bundle_approvals where request_id=r.id and approver=uid) then raise exception 'You already approved this request' using errcode='PT409';end if;
  if p_action='reject' then
   if note='' then raise exception 'Rejection note required' using errcode='22023';end if;
   update portal_metadata.bundle_requests set status='rejected',decided_by=uid,decided_at=now(),decision_note=note where id=r.id returning * into r;
   perform portal_metadata.bundle_record(r,'reject',uid,jsonb_build_object('note',note));
  else
   -- Every approver must be allowed to make each part of the change directly.
   if r.sections ? 'roles' and not (can_roles and portal_private.has_permission(uid,'system.roles.manage')) then raise exception 'Role manage permission required' using errcode='42501';end if;
   if r.sections ? 'approvals' and not portal_private.has_permission(uid,'meta.policy') then raise exception 'Policy permission required' using errcode='42501';end if;
   if portal_metadata.bundle_digest(portal_metadata.bundle_current(r.sections)) is distinct from r.base_digest then raise exception 'The settings changed after the bundle request' using errcode='PT409';end if;
   insert into portal_metadata.bundle_approvals(request_id,approver,note) values(r.id,uid,note);
   select count(*) into votes from portal_metadata.bundle_approvals where request_id=r.id;
   perform portal_metadata.bundle_record(r,'approve',uid,jsonb_build_object('note',note,'approvals',votes,'required',r.required_approvals));
   if votes>=r.required_approvals then
    update portal_metadata.bundle_requests set decided_by=uid,decided_at=now(),decision_note=note where id=r.id;
    r:=portal_metadata.bundle_apply(r.id,uid);
   end if;
  end if;
 else raise exception 'Invalid bundle operation' using errcode='22023';end if;
 return portal_metadata.bundle_json(r,uid,true);
end $$;
revoke all on function portal_metadata.bundle_action(text,jsonb) from public,anon;
grant execute on function portal_metadata.bundle_action(text,jsonb) to authenticated;
create or replace function public.portal_config_bundle(p_action text,p_args jsonb default '{}') returns jsonb language sql security invoker set search_path=pg_catalog as $$select portal_metadata.bundle_action(p_action,p_args)$$;
revoke all on function public.portal_config_bundle(text,jsonb) from public,anon;
grant execute on function public.portal_config_bundle(text,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
