-- Metadata change control extension (metadata engine M7): emergency change, CAB multi-approval and scheduled apply.
-- Run as postgres in Supabase SQL Editor after portal-metadata-governance.sql (M6). Paste the whole file, then Run.
-- Safe to run again: every statement is idempotent (if not exists / create or replace / drop ... if exists).
--  * CAB: each app has a required approval count (1~5, policy). Every approver must differ from the requester and from
--    each other; one rejection ends the request. The count is snapshotted on the request when it is submitted.
--  * Emergency: users with meta.emergency submit a change that needs one independent approval (ECAB), applies at once
--    and stays flagged until another approver records a post-implementation review.
--  * Scheduled apply: a normal request may carry apply_at. After the final approval it waits as 'scheduled' and is
--    applied by the first portal_metadata call at or after that time (no background worker is required). If the
--    applied package changed meanwhile, or the package no longer validates, it is recorded as 'failed', not applied.
begin;
insert into portal_private.permissions(code,name,scope) values
 ('meta.emergency','메타데이터 긴급 변경 요청','metadata'),('meta.policy','메타데이터 승인 정책 관리','metadata')
on conflict(code) do update set name=excluded.name,scope=excluded.scope;
insert into portal_private.role_permissions(role_id,permission)
select r.id,p.code from portal_private.roles r cross join portal_private.permissions p where r.code='system_admin' and p.scope='metadata' on conflict do nothing;

alter table portal_metadata.change_requests
 add column if not exists urgency text not null default 'normal',
 add column if not exists required_approvals int not null default 1,
 add column if not exists apply_at timestamptz,
 add column if not exists applied_at timestamptz,
 add column if not exists outcome_note text not null default '',
 add column if not exists post_review_by uuid,
 add column if not exists post_review_at timestamptz,
 add column if not exists post_review_note text not null default '';
alter table portal_metadata.change_requests drop constraint if exists change_requests_status_check;
alter table portal_metadata.change_requests add constraint change_requests_status_check check(status in('review','scheduled','applied','rejected','withdrawn','failed'));
alter table portal_metadata.change_requests drop constraint if exists metadata_requests_m7_check;
alter table portal_metadata.change_requests add constraint metadata_requests_m7_check check(
 urgency in('normal','emergency') and required_approvals between 1 and 5 and length(outcome_note)<=240 and length(post_review_note)<=240
 and (urgency='normal' or (apply_at is null and required_approvals=1))
 and (status<>'scheduled' or (apply_at is not null and decided_by is not null))
 and (post_review_at is null or (urgency='emergency' and status='applied' and post_review_by is not null and post_review_by<>requested_by and length(btrim(post_review_note))>0)));
create unique index if not exists metadata_one_scheduled_request on portal_metadata.change_requests(app_id) where status='scheduled';
create index if not exists metadata_requests_due on portal_metadata.change_requests(apply_at) where status='scheduled';

-- One row per approver vote. Approvals are append-only; the request decides when the snapshotted count is reached.
create table if not exists portal_metadata.approvals(
 request_id uuid not null references portal_metadata.change_requests(id),approver uuid not null,
 note text not null default '' check(length(note)<=240),approved_at timestamptz not null default now(),
 primary key(request_id,approver)
);
-- Required independent approvals per app for normal requests (absent = 1, the M6 behaviour).
create table if not exists portal_metadata.policies(
 app_id text primary key check(app_id in('insight','projects')),
 required_approvals int not null default 1 check(required_approvals between 1 and 5),
 updated_by uuid not null,updated_at timestamptz not null default now()
);
alter table portal_metadata.approvals enable row level security;
alter table portal_metadata.policies enable row level security;
revoke all on portal_metadata.approvals,portal_metadata.policies from public,anon,authenticated;
alter table portal_metadata.change_events drop constraint if exists change_events_action_check;
alter table portal_metadata.change_events add constraint change_events_action_check check(action in('submit','withdraw','reject','approve','apply','schedule','cancel','fail','post_review'));

-- Append-only records. A request changes only along review -> scheduled/applied/rejected/withdrawn/failed,
-- scheduled -> applied/failed/withdrawn, and an applied emergency change gets its post-implementation review once.
create or replace function portal_metadata.guard_records() returns trigger language plpgsql set search_path=pg_catalog as $$
declare
 mutable text[]:=array['status','decided_by','decided_at','decision_note','applied_at','outcome_note','post_review_by','post_review_at','post_review_note'];
 review_fields text[]:=array['post_review_by','post_review_at','post_review_note'];
begin
 if tg_table_name<>'change_requests' or tg_op='DELETE' then raise exception 'Metadata change records are append-only' using errcode='42501';end if;
 if (to_jsonb(new)-mutable) is distinct from (to_jsonb(old)-mutable) then raise exception 'Decided metadata requests cannot change' using errcode='42501';end if;
 if old.status='review' and new.post_review_at is null then return new;end if;
 if old.status='scheduled' and new.status in('applied','failed','withdrawn') and new.post_review_at is null
  and new.decided_by is not distinct from old.decided_by and new.decided_at is not distinct from old.decided_at and new.decision_note=old.decision_note then return new;end if;
 if old.status='applied' and old.urgency='emergency' and old.post_review_at is null and new.post_review_at is not null
  and (to_jsonb(new)-review_fields)=(to_jsonb(old)-review_fields) then return new;end if;
 raise exception 'Decided metadata requests cannot change' using errcode='42501';
end $$;
drop trigger if exists metadata_approvals_append_only on portal_metadata.approvals;
create trigger metadata_approvals_append_only before update or delete on portal_metadata.approvals for each row execute function portal_metadata.guard_records();
revoke all on function portal_metadata.guard_records() from public,anon,authenticated;

create or replace function portal_metadata.display_name(p uuid) returns text language sql stable set search_path=pg_catalog as $$
 select case when p is null then null else coalesce((select display_name from portal_private.profiles where user_id=p),'(삭제된 사용자)') end
$$;
revoke all on function portal_metadata.display_name(uuid) from public,anon,authenticated;

create or replace function portal_metadata.request_json(r portal_metadata.change_requests,uid uuid,with_package boolean default false) returns jsonb language sql stable set search_path=pg_catalog,portal_metadata,portal_private as $$
 select jsonb_build_object('id',r.id,'app',r.app_id,'kind',r.kind,'status',r.status,'packageVersion',r.package_version,'checksum',r.checksum,
  'baseVersion',r.base_version,'baseChecksum',r.base_checksum,'changes',r.changes,'reason',r.reason,'targetRequest',r.target_request,
  'urgency',r.urgency,'requiredApprovals',r.required_approvals,'applyAt',r.apply_at,'appliedAt',coalesce(r.applied_at,case when r.status='applied' then r.decided_at end),'outcomeNote',r.outcome_note,
  'approvals',coalesce((select jsonb_agg(jsonb_build_object('by',portal_metadata.display_name(a.approver),'me',a.approver=uid,'at',a.approved_at,'note',a.note) order by a.approved_at) from portal_metadata.approvals a where a.request_id=r.id),'[]'::jsonb),
  'approvedByMe',exists(select 1 from portal_metadata.approvals a where a.request_id=r.id and a.approver=uid),
  'postReviewRequired',r.urgency='emergency' and r.status='applied' and r.post_review_at is null,
  'postReview',case when r.post_review_at is null then null else jsonb_build_object('by',portal_metadata.display_name(r.post_review_by),'at',r.post_review_at,'note',r.post_review_note) end,
  'requestedBy',portal_metadata.display_name(r.requested_by),'requestedByMe',r.requested_by=uid,'requestedAt',r.requested_at,
  'decidedBy',portal_metadata.display_name(r.decided_by),'decidedAt',r.decided_at,'decisionNote',r.decision_note,
  'events',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'at',e.created_at,'actor',portal_metadata.display_name(e.actor_id)) order by e.id) from portal_metadata.change_events e where e.request_id=r.id),'[]'::jsonb))
  ||case when with_package then jsonb_build_object('package',r.package) else '{}'::jsonb end
$$;
revoke all on function portal_metadata.request_json(portal_metadata.change_requests,uuid,boolean) from public,anon,authenticated;

-- Applies an approved request (status review after its final approval, or scheduled) with the CAS check on the
-- applied package. p_trigger 'approval' raises on a conflict; 'schedule' records the request as failed instead.
create or replace function portal_metadata.apply_request(p_id uuid,p_actor uuid,p_trigger text) returns portal_metadata.change_requests language plpgsql set search_path=pg_catalog,portal_metadata as $$
declare r portal_metadata.change_requests;cur portal_metadata.active_packages;
begin
 select * into r from portal_metadata.change_requests where id=p_id for update;
 perform pg_advisory_xact_lock(hashtextextended('portal_metadata:'||r.app_id,612));
 select * into cur from portal_metadata.active_packages where app_id=r.app_id;
 if coalesce(cur.checksum,'default') is distinct from r.base_checksum then
  if p_trigger<>'schedule' then raise exception 'The applied package changed after the request; submit again' using errcode='PT409';end if;
  update portal_metadata.change_requests set status='failed',outcome_note='예약 시각에 적용 패키지가 요청 기준과 달라 적용하지 않았습니다.' where id=r.id returning * into r;
  perform portal_metadata.record(r,'fail',r.decided_by,jsonb_build_object('trigger',p_trigger,'observedBy',p_actor,'currentChecksum',coalesce(cur.checksum,'default')));
  return r;
 end if;
 if r.package is not null then perform portal_metadata.validate_package(r.app_id,r.package);end if;
 update portal_metadata.change_requests set status='applied',applied_at=now() where id=r.id returning * into r;
 insert into portal_metadata.active_packages(app_id,request_id,package,package_version,checksum,applied_by,applied_at)
 values(r.app_id,r.id,r.package,r.package_version,r.checksum,r.decided_by,now())
 on conflict(app_id) do update set request_id=excluded.request_id,package=excluded.package,package_version=excluded.package_version,checksum=excluded.checksum,applied_by=excluded.applied_by,applied_at=excluded.applied_at;
 perform portal_metadata.record(r,'apply',r.decided_by,jsonb_build_object('fromVersion',r.base_version,'fromChecksum',r.base_checksum,'trigger',p_trigger)
  ||case when p_trigger='schedule' then jsonb_build_object('observedBy',p_actor,'scheduledAt',r.apply_at) else '{}'::jsonb end);
 return r;
end $$;
revoke all on function portal_metadata.apply_request(uuid,uuid,text) from public,anon,authenticated;

-- Applies every due scheduled request. Called at the start of each portal_metadata call; skip locked keeps
-- concurrent callers from applying the same request twice.
create or replace function portal_metadata.apply_due(p_actor uuid) returns void language plpgsql set search_path=pg_catalog,portal_metadata as $$
declare rid uuid;r portal_metadata.change_requests;
begin
 for rid in select id from portal_metadata.change_requests where status='scheduled' and apply_at<=now() order by apply_at for update skip locked loop
  begin
   perform portal_metadata.apply_request(rid,p_actor,'schedule');
  exception when others then
   update portal_metadata.change_requests set status='failed',outcome_note=left('예약 적용 실패: '||sqlerrm,240) where id=rid and status='scheduled' returning * into r;
   if found then perform portal_metadata.record(r,'fail',r.decided_by,jsonb_build_object('trigger','schedule','observedBy',p_actor,'error',left(sqlerrm,200)));end if;
  end;
 end loop;
end $$;
revoke all on function portal_metadata.apply_due(uuid) from public,anon,authenticated;

create or replace function portal_metadata.action(p_action text,p_args jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,portal_metadata as $$
declare uid uuid:=auth.uid();a text:=p_args->>'app';k text;u text;r portal_metadata.change_requests;t portal_metadata.change_requests;cur portal_metadata.active_packages;
 can_request boolean;can_approve boolean;can_emergency boolean;can_policy boolean;pkg jsonb;note text;changes jsonb;result jsonb;
 due timestamptz;need int;votes int;approvers int;
begin
 if uid is null or jsonb_typeof(p_args) is distinct from 'object' then raise exception 'Authentication required' using errcode='42501';end if;
 if not exists(select 1 from portal_private.profiles where user_id=uid and enabled) then raise exception 'Account disabled' using errcode='42501';end if;
 perform portal_metadata.apply_due(uid);
 can_request:=portal_private.has_permission(uid,'meta.request');can_approve:=portal_private.has_permission(uid,'meta.approve');
 can_emergency:=portal_private.has_permission(uid,'meta.emergency');can_policy:=portal_private.has_permission(uid,'meta.policy');
 if p_action='active' then
  -- Every signed-in user reads the organization package of the apps they may use.
  select coalesce(jsonb_object_agg(p.app_id,jsonb_build_object('package',p.package,'packageVersion',p.package_version,'checksum',p.checksum,'requestId',p.request_id,'appliedAt',p.applied_at)),'{}'::jsonb) into result
  from portal_metadata.active_packages p where portal_private.has_permission(uid,'app.'||p.app_id||'.read');
  return jsonb_build_object('configured',true,'apps',jsonb_build_array('insight','projects'),'packages',result);
 end if;
 if not can_request and not can_approve and not can_policy then raise exception 'Metadata permission required' using errcode='42501';end if;
 select count(*) into approvers from portal_private.profiles p where p.enabled and portal_private.has_permission(p.user_id,'meta.approve');
 if p_action='state' then
  select coalesce(jsonb_object_agg(p.app_id,jsonb_build_object('packageVersion',p.package_version,'checksum',p.checksum,'requestId',p.request_id,'appliedAt',p.applied_at,
   'appliedBy',portal_metadata.display_name(p.applied_by))),'{}'::jsonb) into result from portal_metadata.active_packages p;
  return jsonb_build_object('configured',true,'changeControl',2,'canRequest',can_request,'canApprove',can_approve,'canEmergency',can_emergency,'canPolicy',can_policy,'approverCount',approvers,'active',result,
   'policies',(select jsonb_object_agg(x.app,coalesce((select required_approvals from portal_metadata.policies where app_id=x.app),1)) from unnest(array['insight','projects']) x(app)),
   'open',coalesce((select jsonb_agg(portal_metadata.request_json(x,uid,true) order by x.requested_at) from portal_metadata.change_requests x where x.status in('review','scheduled')),'[]'::jsonb),
   'postReview',coalesce((select jsonb_agg(portal_metadata.request_json(x,uid) order by x.decided_at) from portal_metadata.change_requests x where x.urgency='emergency' and x.status='applied' and x.post_review_at is null),'[]'::jsonb),
   'history',coalesce((select jsonb_agg(portal_metadata.request_json(x,uid) order by coalesce(x.applied_at,x.decided_at) desc) from (select * from portal_metadata.change_requests where status not in('review','scheduled') order by coalesce(applied_at,decided_at) desc limit 60) x),'[]'::jsonb));
 elsif p_action='policy' then
  if not can_policy then raise exception 'Policy permission required' using errcode='42501';end if;
  if a is null or a not in('insight','projects') then raise exception 'Invalid app' using errcode='22023';end if;
  need:=case when coalesce(p_args->>'requiredApprovals','') ~ '^[1-5]$' then (p_args->>'requiredApprovals')::int end;
  if need is null then raise exception 'Invalid approval count' using errcode='22023';end if;
  -- The requester never counts, so the quorum must be reachable by approvers other than any one requester.
  if need>greatest(approvers-1,0) and need>1 then raise exception 'Not enough approvers for this approval count' using errcode='22023';end if;
  select jsonb_build_object('requiredApprovals',required_approvals) into result from portal_metadata.policies where app_id=a;
  insert into portal_metadata.policies(app_id,required_approvals,updated_by,updated_at) values(a,need,uid,now())
  on conflict(app_id) do update set required_approvals=excluded.required_approvals,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
  insert into portal_private.audit_logs(actor_id,action,target_id,details) values(uid,'metadata_policy',null,jsonb_build_object('app',a,'before',coalesce(result,'{"requiredApprovals":1}'::jsonb),'after',jsonb_build_object('requiredApprovals',need)));
  return jsonb_build_object('app',a,'requiredApprovals',need);
 elsif p_action='package' then
  select * into r from portal_metadata.change_requests where id=(p_args->>'id')::uuid;
  if not found then raise exception 'Metadata request not found' using errcode='22023';end if;
  return portal_metadata.request_json(r,uid,true);
 elsif p_action='submit' then
  if not can_request then raise exception 'Request permission required' using errcode='42501';end if;
  if a is null or a not in('insight','projects') then raise exception 'Invalid app' using errcode='22023';end if;
  k:=p_args->>'kind';u:=coalesce(p_args->>'urgency','normal');note:=btrim(coalesce(p_args->>'reason',''));
  if k is null or k not in('release','rollback','reset') then raise exception 'Invalid request kind' using errcode='22023';end if;
  if u not in('normal','emergency') then raise exception 'Invalid urgency' using errcode='22023';end if;
  if length(note) not between 1 and 240 then raise exception 'Reason required' using errcode='22023';end if;
  if nullif(p_args->>'applyAt','') is not null then
   if u='emergency' then raise exception 'Emergency changes apply immediately' using errcode='22023';end if;
   due:=(p_args->>'applyAt')::timestamptz;
   if due<now()+interval '5 minutes' or due>now()+interval '180 days' then raise exception 'Invalid schedule time' using errcode='22023';end if;
  end if;
  if u='emergency' then
   if not can_emergency then raise exception 'Emergency permission required' using errcode='42501';end if;
   need:=1;
  else need:=coalesce((select required_approvals from portal_metadata.policies where app_id=a),1);end if;
  changes:=coalesce(p_args->'changes','[]'::jsonb);
  if jsonb_typeof(changes) is distinct from 'array' or exists(select 1 from jsonb_array_elements(changes) c where jsonb_typeof(c) is distinct from 'string' or length(c#>>'{}')>200) then raise exception 'Invalid change summary' using errcode='22023';end if;
  if jsonb_array_length(changes)>200 then changes:=(select jsonb_agg(c) from (select c from jsonb_array_elements(changes) with ordinality x(c,n) order by n limit 200) y);end if;
  perform pg_advisory_xact_lock(hashtextextended('portal_metadata:'||a,612));
  if exists(select 1 from portal_metadata.change_requests where app_id=a and status='review') then raise exception 'A request for this app is already in review' using errcode='PT409';end if;
  if exists(select 1 from portal_metadata.change_requests where app_id=a and status='scheduled') then raise exception 'A scheduled change is pending for this app' using errcode='PT409';end if;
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
  insert into portal_metadata.change_requests(app_id,kind,package,package_version,checksum,base_version,base_checksum,changes,reason,target_request,requested_by,urgency,required_approvals,apply_at)
  values(a,k,pkg,pkg->>'packageVersion',pkg->>'checksum',coalesce(cur.package_version,'default'),coalesce(cur.checksum,'default'),changes,note,t.id,uid,u,need,due) returning * into r;
  perform portal_metadata.record(r,'submit',uid,jsonb_build_object('reason',note,'urgency',u,'requiredApprovals',need)||case when due is null then '{}'::jsonb else jsonb_build_object('applyAt',due) end);
  return portal_metadata.request_json(r,uid);
 end if;
 select * into r from portal_metadata.change_requests where id=(p_args->>'id')::uuid for update;
 if not found then raise exception 'Metadata request not found' using errcode='22023';end if;
 note:=left(btrim(coalesce(p_args->>'note','')),240);
 if p_action='post_review' then
  if not can_approve then raise exception 'Approval permission required' using errcode='42501';end if;
  if r.urgency<>'emergency' or r.status<>'applied' or r.post_review_at is not null then raise exception 'Post-implementation review not required' using errcode='PT409';end if;
  if r.requested_by=uid then raise exception 'Requester cannot review own emergency change' using errcode='42501';end if;
  if note='' then raise exception 'Review note required' using errcode='22023';end if;
  update portal_metadata.change_requests set post_review_by=uid,post_review_at=now(),post_review_note=note where id=r.id returning * into r;
  perform portal_metadata.record(r,'post_review',uid,jsonb_build_object('note',note));
  return portal_metadata.request_json(r,uid);
 elsif p_action='cancel' then
  -- A scheduled change can be cancelled before it applies by its requester or by any approver, with a reason.
  if r.status<>'scheduled' then raise exception 'Only a scheduled change can be cancelled' using errcode='PT409';end if;
  if r.requested_by<>uid and not can_approve then raise exception 'Approval permission required' using errcode='42501';end if;
  if note='' then raise exception 'Review note required' using errcode='22023';end if;
  update portal_metadata.change_requests set status='withdrawn',outcome_note=note where id=r.id returning * into r;
  perform portal_metadata.record(r,'cancel',uid,jsonb_build_object('note',note));
  return portal_metadata.request_json(r,uid);
 end if;
 if r.status<>'review' then raise exception 'The request is no longer in review' using errcode='PT409';end if;
 if p_action='withdraw' then
  if r.requested_by<>uid then raise exception 'Only the requester can withdraw' using errcode='42501';end if;
  update portal_metadata.change_requests set status='withdrawn',decided_at=now(),decision_note=note where id=r.id returning * into r;
  perform portal_metadata.record(r,'withdraw',uid);
 elsif p_action in('approve','reject') then
  if not can_approve then raise exception 'Approval permission required' using errcode='42501';end if;
  -- Separation of duties: a requester never approves or rejects their own request; each CAB member votes once.
  if r.requested_by=uid then raise exception 'Requester cannot approve own request' using errcode='42501';end if;
  if exists(select 1 from portal_metadata.approvals where request_id=r.id and approver=uid) then raise exception 'You already approved this request' using errcode='PT409';end if;
  if p_action='reject' then
   if note='' then raise exception 'Rejection note required' using errcode='22023';end if;
   update portal_metadata.change_requests set status='rejected',decided_by=uid,decided_at=now(),decision_note=note where id=r.id returning * into r;
   perform portal_metadata.record(r,'reject',uid,jsonb_build_object('note',note));
  else
   select * into cur from portal_metadata.active_packages where app_id=r.app_id;
   if coalesce(cur.checksum,'default') is distinct from r.base_checksum then raise exception 'The applied package changed after the request; submit again' using errcode='PT409';end if;
   if r.package is not null then perform portal_metadata.validate_package(r.app_id,r.package);end if;
   insert into portal_metadata.approvals(request_id,approver,note) values(r.id,uid,note);
   select count(*) into votes from portal_metadata.approvals where request_id=r.id;
   perform portal_metadata.record(r,'approve',uid,jsonb_build_object('note',note,'approvals',votes,'required',r.required_approvals));
   if votes>=r.required_approvals then
    if r.apply_at is not null and r.apply_at>now() then
     update portal_metadata.change_requests set status='scheduled',decided_by=uid,decided_at=now(),decision_note=note where id=r.id returning * into r;
     perform portal_metadata.record(r,'schedule',uid,jsonb_build_object('applyAt',r.apply_at));
    else
     update portal_metadata.change_requests set decided_by=uid,decided_at=now(),decision_note=note where id=r.id;
     r:=portal_metadata.apply_request(r.id,uid,'approval');
    end if;
   end if;
  end if;
 else raise exception 'Invalid metadata operation' using errcode='22023';end if;
 return portal_metadata.request_json(r,uid);
end $$;
revoke all on function portal_metadata.action(text,jsonb) from public,anon;
grant execute on function portal_metadata.action(text,jsonb) to authenticated;
commit;
