// Settings bundle between two servers: development export -> production request, independent approval, atomic apply, rollback.
import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';import {server,U} from './fixtures/config_bundle_server.mjs';
const SQL=readFileSync('portal-config-bundle.sql','utf8');
assert.equal(SQL,readFileSync('supabase/migrations/20261224150000_config_bundle.sql','utf8'),'migration copy equals the root SQL');
const sum=c=>'sha256:'+c.repeat(64),SUM=sum('f');
const pkg=(version,c)=>({format:'portal-metadata',version:1,app:'projects',packageId:'projects.default',packageVersion:version,checksum:sum(c),title:'PM',definitions:{codeSets:{},policies:{}}});
const board={id:'d1',name:'월간 현황',version:1,board:[],schema:[]},metric={id:'m1',name:'매출 합계'};

// Development: settings are made with the ordinary functions, then read in bundle form.
const dev=await server();
await dev.as(U.admin);await dev.admin('role_save',{code:'pm_lead',name:'PM 리더',description:'사업 관리',permissions:['app.projects.read','app.projects.write']});await dev.meta('policy',{app:'projects',requiredApprovals:2});
await dev.as(U.req);const dr=await dev.meta('submit',{app:'projects',kind:'release',reason:'개발',package:pkg('1.2.0','a')});await dev.as(U.a1);await dev.meta('approve',{id:dr.id});await dev.as(U.a2);assert.equal((await dev.meta('approve',{id:dr.id})).status,'applied');
await dev.as(U.req);const devState=await dev.bundle('state');assert.equal(devState.current.metadata.projects.packageVersion,'1.2.0');assert.deepEqual(devState.current.metadata.insight,{default:true});assert.deepEqual(devState.current.approvals,{insight:1,projects:2});
assert.ok(devState.current.roles.some(r=>r.code==='pm_lead')&&!devState.current.roles.some(r=>r.code==='system_admin'));
const sections={...devState.current,boards:{dashboards:[board],metrics:[metric]}};

// Production has its own role and a different built-in role setting.
const prod=await server();await prod.as(U.admin);await prod.admin('role_save',{code:'ops_only',name:'운영 전용',permissions:['app.insight.read']});
const memberId=(await prod.sql("select id from portal_private.roles where code='member'"))[0].id;await prod.as(U.admin);await prod.admin('role_save',{id:memberId,name:'x',description:'운영 설명',permissions:['app.projects.read','app.insight.read']});
const submit=(x={})=>prod.bundle('submit',{kind:'release',sections,checksum:SUM,origin:'https://dev.example',createdAt:'2026-12-24T00:00:00Z',reason:'개발계 설정 배포',...x});
await prod.as(U.member);for(const a of ['state','submit','approve'])await assert.rejects(()=>prod.bundle(a),/permission required/);assert.deepEqual((await prod.bundle('library')).boards.dashboards,[]);
await prod.as(U.approver);let st=await prod.bundle('state');assert.ok(!('roles'in st.current),'roles are hidden without the role read permission');await assert.rejects(()=>submit(),/Request permission/);
await prod.as(U.req);
await assert.rejects(()=>submit({reason:' '}),/Reason required/);await assert.rejects(()=>submit({checksum:'x'}),/Invalid bundle/);await assert.rejects(()=>submit({sections:{}}),/Invalid bundle/);await assert.rejects(()=>submit({sections:{users:[]}}),/Unknown bundle section/);
const role=(x)=>({roles:[{code:'new_role',name:'새 역할',description:'',permissions:[],...x}]});
await assert.rejects(()=>submit({sections:role({code:'system_admin'})}),/Invalid bundle roles/);await assert.rejects(()=>submit({sections:role({permissions:['app.future.read']})}),/Unknown permission in bundle: app\.future\.read/);
await assert.rejects(()=>submit({sections:{roles:[...role().roles,...role().roles]}}),/Invalid bundle roles/);await assert.rejects(()=>submit({sections:{approvals:{projects:6}}}),/Invalid bundle approvals/);
await assert.rejects(()=>submit({sections:{metadata:{projects:{...pkg('2.0.0','b')}}}}),/Unsupported package version/);await assert.rejects(()=>submit({sections:{boards:{dashboards:[board,board],metrics:[]}}}),/Invalid bundle boards/);
await assert.rejects(()=>submit({sections:{metadata:{insight:{default:true}},approvals:{insight:1}}}),/changes nothing/);
const r1=await submit();assert.equal(r1.status,'review');assert.equal(r1.requiredApprovals,1);await assert.rejects(()=>submit(),/bundle request is open/);await assert.rejects(()=>prod.bundle('approve',{id:r1.id}),/Approval permission/);
// Approval needs the permissions for every section; a requester never approves their own request.
await prod.as(U.approver);const seen=(await prod.bundle('state')).open;assert.deepEqual(seen.hidden,['roles']);assert.ok(!('roles'in seen.sections));await assert.rejects(()=>prod.bundle('approve',{id:r1.id}),/Role manage permission/);
// A setting that changes between request and approval stops the approval; nothing is applied.
await prod.as(U.a1);await prod.admin('role_save',{id:memberId,description:'다른 변경',permissions:['app.projects.read','app.insight.read'],name:'x'});await assert.rejects(()=>prod.bundle('approve',{id:r1.id}),/settings changed after/);
await assert.rejects(()=>prod.bundle('reject',{id:r1.id}),/Rejection note/);assert.equal((await prod.bundle('reject',{id:r1.id,note:'다시 비교'})).status,'rejected');
await prod.as(U.a2);const own=await submit();await assert.rejects(()=>prod.bundle('approve',{id:own.id}),/cannot approve own/);await prod.as(U.a1);await assert.rejects(()=>prod.bundle('withdraw',{id:own.id}),/Only the requester/);await prod.as(U.a2);assert.equal((await prod.bundle('withdraw',{id:own.id})).status,'withdrawn');
// Any failing section undoes the whole bundle: only one approver would remain for a count of 5.
await prod.as(U.req);const bad=await submit({sections:{...sections,approvals:{projects:5}}});await prod.as(U.a1);await assert.rejects(()=>prod.bundle('approve',{id:bad.id}),/Not enough approvers/);
st=await prod.bundle('state');assert.deepEqual(st.current.metadata.projects,{default:true});assert.ok(!st.current.roles.some(r=>r.code==='pm_lead'));assert.equal(st.open.id,bad.id);await prod.bundle('reject',{id:bad.id,note:'승인자 부족'});
// Success: everything changes together, unrelated production roles and assignments stay.
await prod.as(U.req);const good=await submit();await prod.as(U.a1);const before=(await prod.bundle('state')).current;
const done=await prod.bundle('approve',{id:good.id,note:'확인'});assert.equal(done.status,'applied');assert.deepEqual(done.before.approvals,{insight:1,projects:1});
st=await prod.bundle('state');const by=c=>st.current.roles.find(r=>r.code===c);assert.equal(st.current.metadata.projects.checksum,sum('a'));assert.deepEqual(by('pm_lead').permissions,['app.projects.read','app.projects.write']);assert.equal(by('ops_only').name,'운영 전용');
assert.equal(by('member').name,'일반 사용자');assert.equal(by('member').permissions.length,6);assert.deepEqual(st.current.approvals,{insight:1,projects:2});assert.deepEqual(st.current.boards,sections.boards);assert.equal(st.requiredApprovals,2);
assert.deepEqual((await prod.sql("select count(*)::int n from portal_private.user_roles"))[0].n,(await dev.sql("select count(*)::int n from portal_private.user_roles"))[0].n);
await prod.as(U.member);assert.equal((await prod.bundle('library')).boards.dashboards[0].name,'월간 현황');assert.equal((await prod.meta('active')).packages.projects.packageVersion,'1.2.0');
await prod.as(U.a1);const hist=(await prod.meta('state')).history[0];assert.equal(hist.kind,'release');assert.equal(hist.requestedBy,'req');assert.equal(hist.decidedBy,'a1');assert.equal(hist.reason,'개발계 설정 배포');
const audit=(await prod.sql("select action,count(*)::int n from portal_private.audit_logs where action like 'config_bundle_%' or details ? 'bundle' group by action")).reduce((m,x)=>({...m,[x.action]:x.n}),{});assert.equal(audit.config_bundle_apply,1);assert.ok(audit.role_save>=2&&audit.metadata_policy===1&&audit.metadata_apply===1);
await prod.as(U.req);await assert.rejects(()=>submit(),/changes nothing/);
// Rollback restores the state before the apply through the same approval, now with two approvers; new roles stay.
const back=await prod.bundle('submit',{kind:'rollback',target:good.id,reason:'원복'});assert.equal(back.requiredApprovals,2);await prod.as(U.a1);assert.equal((await prod.bundle('approve',{id:back.id})).status,'review');await assert.rejects(()=>prod.bundle('approve',{id:back.id}),/already approved/);
await prod.as(U.a2);assert.equal((await prod.bundle('approve',{id:back.id})).status,'applied');st=await prod.bundle('state');
assert.deepEqual(st.current.metadata,before.metadata);assert.deepEqual(st.current.approvals,before.approvals);assert.deepEqual(st.current.boards,before.boards);assert.deepEqual(st.current.roles.filter(r=>r.code!=='pm_lead'),before.roles);assert.ok(st.current.roles.some(r=>r.code==='pm_lead'));
assert.equal((await prod.meta('active')).packages.projects.package,null);
// An approver cannot pass on permissions they do not have.
await prod.as(U.admin);await prod.admin('role_save',{code:'role_admin',name:'역할 관리자',permissions:['system.access','system.roles.read','system.roles.manage','meta.approve']});
await prod.sql("insert into portal_private.user_roles select $1,id from portal_private.roles where code='role_admin'",[U.member]);
await prod.as(U.req);const esc=await submit({sections:role({permissions:['system.logs.manage']})});await prod.as(U.member);await assert.rejects(()=>prod.bundle('approve',{id:esc.id}),/beyond your own/);await prod.as(U.a1);assert.equal((await prod.bundle('approve',{id:esc.id})).status,'applied');
// A scheduled package change of the same app blocks the bundle; tables are closed and records cannot be rewritten.
await prod.as(U.req);const sc=await prod.meta('submit',{app:'projects',kind:'release',reason:'예약',package:pkg('1.3.0','c'),applyAt:new Date(Date.now()+864e5).toISOString()});await prod.as(U.a1);assert.equal((await prod.meta('approve',{id:sc.id})).status,'scheduled');
await prod.as(U.req);await assert.rejects(()=>submit(),/scheduled change is pending/);
for(const t of ['bundle_requests','bundle_approvals','board_library'])await assert.rejects(()=>prod.db.query('select * from portal_metadata.'+t),/permission denied/);await assert.rejects(()=>prod.db.query("select portal_metadata.bundle_apply($1,$2)",[good.id,U.req]),/permission denied/);
await assert.rejects(()=>prod.sql("update portal_metadata.bundle_requests set reason='x'"),/cannot change/);await assert.rejects(()=>prod.sql('delete from portal_metadata.bundle_approvals'),/append-only/);
await dev.db.close();await prod.db.close();console.log('PASS settings bundle: two-server promotion, permissions, conflict stop, atomic apply, rollback, append-only records');
