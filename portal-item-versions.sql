-- Owner-only access to the previous copies that portal_item_share('save') already keeps (at most three per item).
-- Requires portal-item-sharing.sql. Safe to run again: it only replaces two functions and their grants.
begin;
create or replace function portal_sharing.version_action(p_action text,p_args jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,portal_sharing as $$
declare uid uuid:=auth.uid();r portal_sharing.shared_items;v portal_sharing.shared_versions;prior uuid;result jsonb;
begin
 if uid is null or p_args is null or jsonb_typeof(p_args)<>'object' then raise exception 'Authentication required' using errcode='42501';end if;
 if p_action is null or p_action not in('list','get','restore') then raise exception 'Invalid version operation' using errcode='22023';end if;
 -- The row lock makes a restore and a concurrent save wait for each other; the later one then fails its revision check.
 select * into r from portal_sharing.shared_items where id=(p_args->>'id')::uuid for update;
 -- Editors and viewers get the same answer as strangers, so history from before a grant is never revealed.
 if not found or r.owner_id<>uid or not public.portal_can_access(r.app_id,'read') then raise exception 'Shared item unavailable' using errcode='42501';end if;
 if p_action='list' then
  select coalesce(jsonb_agg(x order by x."replacedAt" desc),'[]'::jsonb) into result from(select s.revision,s.saved_at as "replacedAt",p.display_name as "replacedBy",octet_length(s.workspace::text) as bytes from portal_sharing.shared_versions s left join portal_private.profiles p on p.user_id=s.actor_id where s.item_id=r.id)x;
  return jsonb_build_object('id',r.id,'app',r.app_id,'title',r.title,'revision',r.revision,'updatedAt',r.updated_at,'canRestore',public.portal_can_access(r.app_id,'write'),'keep',3,'versions',result);
 end if;
 select * into v from portal_sharing.shared_versions where item_id=r.id and revision=(p_args->>'version')::uuid;
 if not found then raise exception 'Version not found' using errcode='22023';end if;
 if p_action='get' then return jsonb_build_object('id',r.id,'app',r.app_id,'revision',v.revision,'replacedAt',v.saved_at,'workspace',v.workspace);end if;
 if not public.portal_can_access(r.app_id,'write') then raise exception 'Write access required' using errcode='42501';end if;
 if r.revision is distinct from (p_args->>'revision')::uuid then raise exception 'Shared item changed' using errcode='PT409';end if;
 perform portal_sharing.shared_validate(r.app_id,v.workspace);
 perform pg_advisory_xact_lock(hashtextextended(r.owner_id::text,531));
 if (select coalesce(sum(octet_length(workspace::text)),0) from portal_sharing.shared_items where owner_id=r.owner_id and id<>r.id)+octet_length(v.workspace::text)>104857600 then raise exception 'Shared storage limit exceeded' using errcode='22023';end if;
 -- Swap: the restored copy becomes current and the current copy takes its place in the history, so nothing is dropped.
 prior:=r.revision;
 delete from portal_sharing.shared_versions where item_id=r.id and revision=v.revision;
 insert into portal_sharing.shared_versions(item_id,revision,workspace,actor_id) values(r.id,r.revision,r.workspace,uid);
 update portal_sharing.shared_items set workspace=v.workspace,title=left(coalesce(nullif(btrim(p_args->>'title'),''),title),200),revision=gen_random_uuid(),updated_at=now() where id=r.id returning * into r;
 insert into portal_private.audit_logs(actor_id,action,target_id,details) values(uid,'share_restore',null,jsonb_build_object('item',r.id,'app',r.app_id,'restored',v.revision,'replaced',prior));
 return jsonb_build_object('id',r.id,'revision',r.revision,'savedAt',r.updated_at,'title',r.title);
end $$;
revoke all on function portal_sharing.version_action(text,jsonb) from public,anon;
grant execute on function portal_sharing.version_action(text,jsonb) to authenticated;
create or replace function public.portal_item_versions(p_action text,p_args jsonb default '{}') returns jsonb language sql security invoker set search_path=pg_catalog as $$select portal_sharing.version_action(p_action,p_args)$$;
revoke all on function public.portal_item_versions(text,jsonb) from public,anon;
grant execute on function public.portal_item_versions(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
