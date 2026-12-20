// Metadata engine M6: server-side change control for metadata packages (portal-metadata-governance.sql) on the real
// portal-admin.sql permission model. Request -> independent approval -> apply, separation of duties, CAS on the applied
// package, rollback/reset as requests, append-only change records and audit logs.
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;`);
await db.exec(readFileSync('portal-admin.sql','utf8'));
await db.exec(readFileSync('portal-metadata-governance.sql','utf8'));
// --with-change-control: the M6 flow must behave the same after the M7 extension (portal-metadata-change-control.sql).
if(process.argv.includes('--with-change-control'))await db.exec(readFileSync('portal-metadata-change-control.sql','utf8'));
assert.equal(readFileSync('portal-metadata-governance.sql','utf8'),readFileSync('supabase/migrations/20261215013000_metadata_governance.sql','utf8'),'migration copy equals the root SQL');
const U={admin:'10000000-0000-4000-8000-000000000001',req:'10000000-0000-4000-8000-000000000002',appr:'10000000-0000-4000-8000-000000000003',member:'10000000-0000-4000-8000-000000000004',off:'10000000-0000-4000-8000-000000000005'};
for(const [name,id] of Object.entries(U))await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),jsonb_build_object('full_name',$3::text))",[id,name+'@example.test',name]);
await db.exec(`insert into portal_private.profiles(user_id,display_name) select id,raw_user_meta_data->>'full_name' from auth.users;
 insert into portal_private.user_roles select p.user_id,r.id from portal_private.profiles p,portal_private.roles r where r.code='member';
 insert into portal_private.roles(code,name) values('meta_requester','메타 요청'),('meta_approver','메타 승인');
 insert into portal_private.role_permissions select id,'meta.request' from portal_private.roles where code='meta_requester';
 insert into portal_private.role_permissions select id,'meta.approve' from portal_private.roles where code='meta_approver';
 insert into portal_private.user_roles select '${U.admin}',id from portal_private.roles where code='system_admin';
 insert into portal_private.user_roles select '${U.req}',id from portal_private.roles where code='meta_requester';
 insert into portal_private.user_roles select '${U.appr}',id from portal_private.roles where code='meta_approver';
 insert into portal_private.user_roles select '${U.off}',id from portal_private.roles where code='meta_approver';
 update portal_private.profiles set enabled=false where user_id='${U.off}';`);
async function as(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');}
const rpc=async(action,args={})=>(await db.query('select public.portal_metadata($1,$2::jsonb) as x',[action,JSON.stringify(args)])).rows[0].x;
const sum=c=>'sha256:'+c.repeat(64);
const pkg=(version,c,extra={})=>({format:'portal-metadata',version:1,app:'projects',packageId:'portal.projects',packageVersion:version,checksum:sum(c),title:'PM',definitions:{codeSets:{},policies:{},...extra}});

// Everyone signed in reads the organization package; nothing applied yet.
await as(U.member);assert.deepEqual(await rpc('active'),{configured:true,apps:['insight','projects'],packages:{}});
await assert.rejects(()=>rpc('state'),/Metadata permission required/);await assert.rejects(()=>rpc('submit',{app:'projects',kind:'release',reason:'x',package:pkg('1.1.0','a')}),/Metadata permission required/);
await assert.rejects(()=>db.query('select * from portal_metadata.change_requests'),/permission denied/);
// Requester submits; structural validation runs on the server.
await as(U.req);let st=await rpc('state');assert.equal(st.canRequest,true);assert.equal(st.canApprove,false);
await assert.rejects(()=>rpc('submit',{app:'projects',kind:'release',reason:' ',package:pkg('1.1.0','a')}),/Reason required/);
await assert.rejects(()=>rpc('submit',{app:'projects',kind:'release',reason:'r',package:pkg('2.0.0','a')}),/Unsupported package version/);
await assert.rejects(()=>rpc('submit',{app:'insight',kind:'release',reason:'r',package:pkg('1.1.0','a')}),/app mismatch/);
await assert.rejects(()=>rpc('submit',{app:'projects',kind:'release',reason:'r',package:{...pkg('1.1.0','a'),checksum:'sha256:00'}}),/checksum required/);
await assert.rejects(()=>rpc('submit',{app:'projects',kind:'release',reason:'r',package:pkg('1.1.0','a',{x:'<script>1</script>'})}),/Executable/);
await assert.rejects(()=>rpc('submit',{app:'projects',kind:'reset',reason:'r'}),/Already using the default/);
const r1=await rpc('submit',{app:'projects',kind:'release',reason:'지연 기준 강화',changes:['policies.delayGapPoints 변경'],package:pkg('1.1.0','a')});
assert.equal(r1.status,'review');assert.equal(r1.baseVersion,'default');assert.equal(r1.requestedBy,'req');assert.equal(r1.requestedByMe,true);assert.deepEqual(r1.changes,['policies.delayGapPoints 변경']);
await assert.rejects(()=>rpc('submit',{app:'projects',kind:'release',reason:'r',package:pkg('1.2.0','b')}),/already in review/);
// Requester cannot approve; approver without request rights still can approve but not their own; member cannot approve.
await assert.rejects(()=>rpc('approve',{id:r1.id}),/Approval permission required/);
await as(U.off);await assert.rejects(()=>rpc('active'),/Account disabled/);
await as(U.admin);st=await rpc('state');assert.equal(st.open.length,1);assert.equal(st.open[0].package.packageVersion,'1.1.0');assert.equal(st.open[0].requestedByMe,false);
await assert.rejects(()=>rpc('reject',{id:r1.id}),/Rejection note required/);
await as(U.appr);let ok=await rpc('approve',{id:r1.id,note:'영향 검토 완료'});assert.equal(ok.status,'applied');assert.equal(ok.decidedBy,'appr');assert.deepEqual(ok.events.map(e=>e.action),['submit','approve','apply']);
await assert.rejects(()=>rpc('approve',{id:r1.id}),/no longer in review/);
await as(U.member);let act=await rpc('active');assert.equal(act.packages.projects.packageVersion,'1.1.0');assert.equal(act.packages.projects.package.checksum,sum('a'));
// Admin holds both permissions but still cannot approve their own request (separation of duties).
await as(U.admin);const r2=await rpc('submit',{app:'projects',kind:'release',reason:'재착수 상태 추가',package:pkg('1.2.0','b')});assert.equal(r2.baseVersion,'1.1.0');
await assert.rejects(()=>rpc('approve',{id:r2.id}),/cannot approve own/);await assert.rejects(()=>rpc('reject',{id:r2.id,note:'x'}),/cannot approve own/);
await as(U.appr);await assert.rejects(()=>rpc('withdraw',{id:r2.id}),/Only the requester/);const rej=await rpc('reject',{id:r2.id,note:'상태 코드 중복 우려'});assert.equal(rej.status,'rejected');assert.equal(rej.decisionNote,'상태 코드 중복 우려');
await as(U.admin);const r3=await rpc('submit',{app:'projects',kind:'release',reason:'다시 요청',package:pkg('1.2.0','b')});assert.equal((await rpc('withdraw',{id:r3.id})).status,'withdrawn');
// CAS: a request made against an older applied package cannot be approved after another change was applied.
const r4=await rpc('submit',{app:'projects',kind:'release',reason:'A',package:pkg('1.3.0','c')});
await db.exec('reset role');await db.query("update portal_metadata.active_packages set checksum=$1 where app_id='projects'",[sum('9')]);
await as(U.appr);await assert.rejects(()=>rpc('approve',{id:r4.id}),/changed after the request/);
await db.exec('reset role');await db.query("update portal_metadata.active_packages set checksum=$1 where app_id='projects'",[sum('a')]);
await as(U.appr);await rpc('approve',{id:r4.id,note:''});
// Rollback to the 1.1.0 request and reset to the default are requests too.
await as(U.req);await assert.rejects(()=>rpc('submit',{app:'projects',kind:'rollback',reason:'x',target:r2.id}),/Rollback target not found/);
const rb=await rpc('submit',{app:'projects',kind:'rollback',reason:'1.3.0 오류로 되돌림',target:r1.id});assert.equal(rb.kind,'rollback');assert.equal(rb.packageVersion,'1.1.0');assert.equal(rb.targetRequest,r1.id);
await as(U.appr);await rpc('approve',{id:rb.id});
await as(U.req);await assert.rejects(()=>rpc('submit',{app:'projects',kind:'rollback',reason:'x',target:r1.id}),/already applied/);
const rs=await rpc('submit',{app:'projects',kind:'reset',reason:'기본 정의로'});await as(U.appr);await rpc('approve',{id:rs.id});
await as(U.member);act=await rpc('active');assert.equal(act.packages.projects.package,null);
await as(U.req);st=await rpc('state');assert.deepEqual(st.history.map(h=>[h.kind,h.status]),[['reset','applied'],['rollback','applied'],['release','applied'],['release','withdrawn'],['release','rejected'],['release','applied']]);
assert.equal((await rpc('package',{id:r1.id})).package.packageVersion,'1.1.0');
// Records are append-only even for the database owner; audit logs carry every step.
await db.exec('reset role');
await assert.rejects(()=>db.query('update portal_metadata.change_events set action=$1',['apply']),/append-only/);
await assert.rejects(()=>db.query('delete from portal_metadata.change_requests where id=$1',[r1.id]),/append-only/);
await assert.rejects(()=>db.query("update portal_metadata.change_requests set reason='x' where id=$1",[r1.id]),/cannot change/);
const audit=(await db.query("select action,count(*)::int n from portal_private.audit_logs where action like 'metadata_%' group by action order by action")).rows;
assert.deepEqual(audit,[{action:'metadata_apply',n:4},{action:'metadata_approve',n:4},{action:'metadata_reject',n:1},{action:'metadata_submit',n:6},{action:'metadata_withdraw',n:1}]);
// Members of a role without app read access do not receive that app's package.
await db.query("delete from portal_private.role_permissions where permission='app.projects.read' and role_id=(select id from portal_private.roles where code='member')");
await as(U.member);assert.deepEqual((await rpc('active')).packages,{});
console.log('PASS metadata governance: request/approve/apply, separation of duties, server validation, CAS, rollback/reset requests, append-only records, audit logs, app read scope');
await db.close();
