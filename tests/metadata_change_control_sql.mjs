// Metadata engine M7: emergency change, CAB multi-approval and scheduled apply (portal-metadata-change-control.sql)
// on top of the M6 governance SQL and the real portal-admin.sql permission model.
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const SQL=readFileSync('portal-metadata-change-control.sql','utf8');
assert.equal(SQL,readFileSync('supabase/migrations/20261220110000_metadata_change_control.sql','utf8'),'migration copy equals the root SQL');
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;`);
await db.exec(readFileSync('portal-admin.sql','utf8'));
await db.exec(readFileSync('portal-metadata-governance.sql','utf8'));
await db.exec(SQL);await db.exec(SQL); // idempotent: running the file twice is harmless
const U={admin:'20000000-0000-4000-8000-000000000001',req:'20000000-0000-4000-8000-000000000002',a1:'20000000-0000-4000-8000-000000000003',a2:'20000000-0000-4000-8000-000000000004',a3:'20000000-0000-4000-8000-000000000005',member:'20000000-0000-4000-8000-000000000006'};
for(const [name,id] of Object.entries(U))await db.query("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),jsonb_build_object('full_name',$3::text))",[id,name+'@example.test',name]);
await db.exec(`insert into portal_private.profiles(user_id,display_name) select id,raw_user_meta_data->>'full_name' from auth.users;
 insert into portal_private.user_roles select p.user_id,r.id from portal_private.profiles p,portal_private.roles r where r.code='member';
 insert into portal_private.roles(code,name) values('meta_requester','메타 요청'),('meta_approver','메타 승인');
 insert into portal_private.role_permissions select id,'meta.request' from portal_private.roles where code='meta_requester';
 insert into portal_private.role_permissions select id,'meta.approve' from portal_private.roles where code='meta_approver';
 insert into portal_private.user_roles select '${U.admin}',id from portal_private.roles where code='system_admin';
 insert into portal_private.user_roles select '${U.req}',id from portal_private.roles where code='meta_requester';
 insert into portal_private.user_roles select u,id from portal_private.roles,unnest(array['${U.a1}','${U.a2}','${U.a3}']::uuid[]) u where code='meta_approver';`);
async function as(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');}
const rpc=async(action,args={})=>(await db.query('select public.portal_metadata($1,$2::jsonb) as x',[action,JSON.stringify(args)])).rows[0].x;
const sum=c=>'sha256:'+c.repeat(64);
const pkg=(version,c)=>({format:'portal-metadata',version:1,app:'projects',packageId:'portal.projects',packageVersion:version,checksum:sum(c),title:'PM',definitions:{codeSets:{},policies:{}}});
const later=ms=>new Date(Date.now()+ms).toISOString();
async function makeDue(id){await db.exec('reset role');await db.exec('alter table portal_metadata.change_requests disable trigger metadata_requests_guard');
 await db.query("update portal_metadata.change_requests set apply_at=now()-interval '1 minute' where id=$1",[id]);await db.exec('alter table portal_metadata.change_requests enable trigger metadata_requests_guard');}
async function setActiveChecksum(c){await db.exec('reset role');await db.query("update portal_metadata.active_packages set checksum=$1 where app_id='projects'",[c]);}

// Permissions: system_admin gets the new meta.emergency and meta.policy; others do not.
await as(U.admin);let st=await rpc('state');assert.equal(st.changeControl,2);assert.equal(st.canEmergency,true);assert.equal(st.canPolicy,true);assert.equal(st.approverCount,4);assert.deepEqual(st.policies,{insight:1,projects:1});
await as(U.req);st=await rpc('state');assert.equal(st.canEmergency,false);assert.equal(st.canPolicy,false);
await assert.rejects(()=>rpc('policy',{app:'projects',requiredApprovals:2}),/Policy permission required/);
await assert.rejects(()=>rpc('submit',{app:'projects',kind:'release',urgency:'emergency',reason:'r',package:pkg('1.1.0','a')}),/Emergency permission required/);

// Emergency change: one independent approval applies it at once; another approver records the post-implementation review.
await as(U.admin);await assert.rejects(()=>rpc('submit',{app:'projects',kind:'release',urgency:'emergency',applyAt:later(864e5),reason:'r',package:pkg('1.1.0','a')}),/apply immediately/);
await rpc('policy',{app:'projects',requiredApprovals:3});
const e1=await rpc('submit',{app:'projects',kind:'release',urgency:'emergency',reason:'운영 장애: 지연 판정 오류',package:pkg('1.1.0','a')});
assert.equal(e1.urgency,'emergency');assert.equal(e1.requiredApprovals,1,'emergency ignores the CAB count');
await assert.rejects(()=>rpc('approve',{id:e1.id}),/cannot approve own/);
await as(U.a1);let ok=await rpc('approve',{id:e1.id,note:'ECAB 승인'});assert.equal(ok.status,'applied');assert.equal(ok.postReviewRequired,true);assert.ok(ok.appliedAt);
assert.deepEqual(ok.events.map(e=>e.action),['submit','approve','apply']);
await as(U.admin);st=await rpc('state');assert.deepEqual(st.postReview.map(r=>r.id),[e1.id]);
await assert.rejects(()=>rpc('post_review',{id:e1.id,note:'x'}),/Requester cannot review/);
await as(U.a2);await assert.rejects(()=>rpc('post_review',{id:e1.id}),/Review note required/);
ok=await rpc('post_review',{id:e1.id,note:'원인 확인, 정상 변경으로 등록'});assert.equal(ok.postReviewRequired,false);assert.equal(ok.postReview.by,'a2');
await assert.rejects(()=>rpc('post_review',{id:e1.id,note:'again'}),/not required/);
assert.equal((await rpc('state')).postReview.length,0);

// CAB policy: the count must be reachable without the requester; it is snapshotted when the request is submitted.
await as(U.admin);await assert.rejects(()=>rpc('policy',{app:'projects',requiredApprovals:4}),/Not enough approvers/);
await assert.rejects(()=>rpc('policy',{app:'projects',requiredApprovals:'x'}),/Invalid approval count/);
await rpc('policy',{app:'projects',requiredApprovals:2});
await as(U.req);const c1=await rpc('submit',{app:'projects',kind:'release',reason:'재착수 상태 추가',package:pkg('1.2.0','b')});assert.equal(c1.requiredApprovals,2);
await as(U.admin);await rpc('policy',{app:'projects',requiredApprovals:1});
await as(U.a1);ok=await rpc('approve',{id:c1.id,note:'1차'});assert.equal(ok.status,'review','still waiting for the second CAB approval');assert.equal(ok.approvals.length,1);assert.equal(ok.approvedByMe,true);
await assert.rejects(()=>rpc('approve',{id:c1.id}),/already approved/);await assert.rejects(()=>rpc('reject',{id:c1.id,note:'x'}),/already approved/);
await as(U.member);assert.equal((await rpc('active')).packages.projects.packageVersion,'1.1.0');
await as(U.a2);ok=await rpc('approve',{id:c1.id,note:'2차'});assert.equal(ok.status,'applied');assert.equal(ok.decidedBy,'a2');assert.deepEqual(ok.approvals.map(a=>a.by),['a1','a2']);
assert.deepEqual(ok.events.map(e=>e.action),['submit','approve','approve','apply']);
// One CAB rejection ends the request even after other approvals.
await as(U.admin);await rpc('policy',{app:'projects',requiredApprovals:2});
await as(U.req);const c2=await rpc('submit',{app:'projects',kind:'release',reason:'A',package:pkg('1.3.0','c')});
await as(U.a1);await rpc('approve',{id:c2.id});await as(U.a3);ok=await rpc('reject',{id:c2.id,note:'영향 범위 불명확'});assert.equal(ok.status,'rejected');

// Scheduled apply: waits after the final approval and applies on the first call at or after the time.
await as(U.req);await assert.rejects(()=>rpc('submit',{app:'projects',kind:'release',applyAt:later(60e3),reason:'r',package:pkg('1.3.0','c')}),/Invalid schedule time/);
await assert.rejects(()=>rpc('submit',{app:'projects',kind:'release',applyAt:later(200*864e5),reason:'r',package:pkg('1.3.0','c')}),/Invalid schedule time/);
const s1=await rpc('submit',{app:'projects',kind:'release',applyAt:later(864e5),reason:'월말 마감 후 적용',package:pkg('1.3.0','c')});assert.ok(s1.applyAt);
await as(U.a1);await rpc('approve',{id:s1.id});await as(U.a2);ok=await rpc('approve',{id:s1.id});assert.equal(ok.status,'scheduled');assert.equal(ok.appliedAt,null);
await as(U.req);await assert.rejects(()=>rpc('submit',{app:'projects',kind:'release',reason:'r',package:pkg('1.4.0','d')}),/scheduled change is pending/);
await assert.rejects(()=>rpc('withdraw',{id:s1.id}),/no longer in review/);
st=await rpc('state');assert.deepEqual(st.open.map(r=>[r.id,r.status]),[[s1.id,'scheduled']]);
await as(U.member);assert.equal((await rpc('active')).packages.projects.packageVersion,'1.2.0');
await makeDue(s1.id);await as(U.member);let act=await rpc('active');assert.equal(act.packages.projects.packageVersion,'1.3.0');assert.equal(act.packages.projects.requestId,s1.id);
await as(U.req);ok=await rpc('package',{id:s1.id});assert.equal(ok.status,'applied');assert.deepEqual(ok.events.map(e=>e.action),['submit','approve','approve','schedule','apply']);
assert.equal(ok.events.at(-1).actor,'a2','the final approver is accountable for the scheduled apply');
// A scheduled change whose base package changed meanwhile is recorded as failed, never applied.
const s2=await rpc('submit',{app:'projects',kind:'release',applyAt:later(864e5),reason:'B',package:pkg('1.4.0','d')});
await as(U.a1);await rpc('approve',{id:s2.id});await as(U.a3);await rpc('approve',{id:s2.id});
await setActiveChecksum(sum('9'));await makeDue(s2.id);await as(U.member);act=await rpc('active');assert.equal(act.packages.projects.checksum,sum('9'));
await as(U.req);ok=await rpc('package',{id:s2.id});assert.equal(ok.status,'failed');assert.match(ok.outcomeNote,/요청 기준과 달라/);
await setActiveChecksum(sum('c'));
// Cancel: requester or approver, with a reason, before the time comes. Members without metadata roles cannot.
await as(U.req);const s3=await rpc('submit',{app:'projects',kind:'reset',applyAt:later(2*864e5),reason:'기본 정의로'});
await as(U.a1);await assert.rejects(()=>rpc('cancel',{id:s3.id,note:'x'}),/Only a scheduled/);await rpc('approve',{id:s3.id});await as(U.a2);await rpc('approve',{id:s3.id});
await as(U.member);await assert.rejects(()=>rpc('cancel',{id:s3.id,note:'x'}),/Metadata permission required/);
await as(U.req);await assert.rejects(()=>rpc('cancel',{id:s3.id}),/Review note required/);
await as(U.a3);ok=await rpc('cancel',{id:s3.id,note:'고객 일정 연기'});assert.equal(ok.status,'withdrawn');assert.equal(ok.outcomeNote,'고객 일정 연기');
await makeDue(s3.id);await as(U.member);assert.equal((await rpc('active')).packages.projects.packageVersion,'1.3.0','a cancelled schedule never applies');

// Records stay append-only; audit logs carry the policy changes and the new steps.
await db.exec('reset role');
await assert.rejects(()=>db.query("update portal_metadata.approvals set note='x'"),/append-only/);
await assert.rejects(()=>db.query('delete from portal_metadata.approvals'),/append-only/);
await assert.rejects(()=>db.query("update portal_metadata.change_requests set reason='x' where id=$1",[s1.id]),/cannot change/);
await assert.rejects(()=>db.query("update portal_metadata.change_requests set status='review' where id=$1",[s3.id]),/cannot change/);
await assert.rejects(()=>db.query("update portal_metadata.change_requests set post_review_note='y',post_review_at=now(),post_review_by=$2 where id=$1",[c1.id,U.a3]),/cannot change|violates check/);
const audit=Object.fromEntries((await db.query("select action,count(*)::int n from portal_private.audit_logs where action like 'metadata_%' group by action")).rows.map(r=>[r.action,r.n]));
assert.deepEqual(audit,{metadata_policy:4,metadata_submit:6,metadata_approve:10,metadata_apply:3,metadata_post_review:1,metadata_reject:1,metadata_schedule:3,metadata_fail:1,metadata_cancel:1});
// Running the file again keeps every record and policy.
await db.exec(SQL);await as(U.admin);st=await rpc('state');assert.equal(st.policies.projects,2);assert.equal(st.history.length,6);
console.log('metadata change control SQL: ok');
