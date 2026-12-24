-- 첫 시스템 관리자 지정. install.sql 실행과 Authentication > Users의 계정 생성 뒤 한 번만 실행합니다.
-- 아래 이메일을 실제 관리자 이메일로 바꾼 뒤 실행하세요. 이미 활성 관리자가 있으면 거부합니다.
do $first_admin$
declare
 v_email text := 'admin@example.com';
 v_user uuid;
begin
 if lower(trim(v_email))='admin@example.com' then
  raise exception '관리자 이메일을 실제 주소로 바꾼 뒤 실행하세요.';
 end if;
 perform pg_advisory_xact_lock(81234001);
 if exists(select 1 from portal_private.user_roles ur join portal_private.roles r on r.id=ur.role_id
  join portal_private.profiles p on p.user_id=ur.user_id where r.code='system_admin' and p.enabled) then
  raise exception '이미 시스템 관리자가 있습니다. 추가 지정은 포털의 시스템관리에서 하세요.';
 end if;
 select id into v_user from auth.users where lower(email)=lower(trim(v_email));
 if v_user is null then
  raise exception 'Authentication > Users에 % 계정이 없습니다. 계정을 먼저 만드세요.',v_email;
 end if;
 insert into portal_private.profiles(user_id,display_name) values(v_user,left(split_part(trim(v_email),'@',1),100)) on conflict(user_id) do nothing;
 insert into portal_private.user_roles(user_id,role_id)
  select v_user,id from portal_private.roles where code in('system_admin','member') on conflict do nothing;
 insert into portal_private.audit_logs(actor_id,action,target_id,details)
  values(v_user,'first_admin_assigned',v_user,jsonb_build_object('source','customer-kit'));
end $first_admin$;
