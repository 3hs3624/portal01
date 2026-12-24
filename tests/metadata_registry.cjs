'use strict';
// Metadata engine M5: package registry lifecycle (draft -> review -> released), checksum parity with
// scripts/build_metadata.py, SemVer major guard, change records, reset and rollback.
const assert=require('assert');
globalThis.localStorage={s:{},getItem(k){return this.s[k]??null},setItem(k,v){this.s[k]=String(v)},removeItem(k){delete this.s[k]}};
require('../metadata-defaults.js');require('../metadata-registry.js');
const M=globalThis.PortalMetadata,engine=require('../apps/insight/metadata-engine.js');
const CHARTS=['bar','horizontal','line','area','donut','scatter','heatmap','treemap','histogram','boxplot','waterfall','funnel','table'];
M.registerValidator('insight',defs=>engine.validate(defs,CHARTS));
const cloud0=require('../metadata-cloud.js');
(async()=>{
 for(const app of M.apps()){const p=M.package(app);assert.equal(p.checksum,await M.checksum(p.definitions),'checksum parity '+app);assert.deepEqual(M.validate(app,p),[],app);assert.equal(M.source(app),'default')}
 const pkg=()=>{const p=JSON.parse(M.exportPackage('projects'));delete p.checksum;return p};
 // Rejections: wrong app, major version, missing definitions, tampered checksum, executable-looking values, semantic errors.
 await assert.rejects(M.importDraft('insight',JSON.stringify(pkg())),/다른 앱/);
 await assert.rejects(M.importDraft('projects',{...pkg(),packageVersion:'2.0.0'}),/주 버전/);
 await assert.rejects(M.importDraft('projects',{...pkg(),definitions:{codeSets:pkg().definitions.codeSets}}),/필수 정의/);
 await assert.rejects(M.importDraft('projects',{...pkg(),checksum:'sha256:00'}),/checksum/);
 const js=pkg();js.definitions.codeSets.projectStatus.label='<script>x</script>';await assert.rejects(M.importDraft('projects',js),/실행 코드/);
 const dup=pkg();dup.definitions.codeSets.projectStatus.values.push({code:'완료',tone:'ok',order:9,active:true});await assert.rejects(M.importDraft('projects',dup),/중복/);
 const off=pkg();off.definitions.codeSets.projectStatus.values.find(v=>v.code==='착수 준비').active=false;await assert.rejects(M.importDraft('projects',off),/newDefault/);
 const badTpl=JSON.parse(M.exportPackage('insight'));delete badTpl.checksum;badTpl.definitions.templates[0].layout='wide';await assert.rejects(M.importDraft('insight',badTpl),/레이아웃/);
 const noBasic=JSON.parse(M.exportPackage('insight'));delete noBasic.checksum;noBasic.definitions.templates[0].id='basic9';await assert.rejects(M.importDraft('insight',noBasic),/basic1/);
 // Lifecycle.
 const p=pkg();p.packageVersion='1.2.0';p.definitions.policies.delayGapPoints.value=5;p.definitions.codeSets.projectStatus.values.push({code:'재착수',tone:'warn',order:7,active:true});
 const {draft,changes}=await M.importDraft('projects',JSON.stringify(p));assert.equal(draft.status,'draft');assert.deepEqual(changes.sort(),['codeSets.projectStatus 변경','policies.delayGapPoints 변경']);
 assert.equal(M.definitions('projects').policies.delayGapPoints.value,10,'a draft does not apply');
 assert.throws(()=>M.release('projects','x'),/검토 요청/);M.submitReview('projects');assert.throws(()=>M.release('projects',' '),/사유/);
 const rel=M.release('projects','지연 기준 강화');assert.equal(M.source('projects'),'override');assert.equal(M.definitions('projects').policies.delayGapPoints.value,5);assert.equal(rel.fromVersion,'1.1.0');assert.equal(rel.toVersion,'1.2.0');assert.equal(M.state('projects').draft,null);
 const exported=JSON.parse(M.exportPackage('projects'));assert.equal(exported.checksum,await M.checksum(exported.definitions));assert.equal(exported.status,'released');
 M.reset('projects');assert.equal(M.source('projects'),'default');assert.throws(()=>M.reset('projects'),/이미 기본/);
 M.rollback('projects',rel.changeId);assert.equal(M.definitions('projects').policies.delayGapPoints.value,5);
 assert.deepEqual(M.state('projects').history.map(h=>h.kind),['rollback','reset','release']);
 assert.equal(M.source('projects'),'override');
 // A corrupted stored override is ignored even after a successful cached read with the same checksum field.
 const s0=JSON.parse(localStorage.getItem('portal-metadata-packages-v1'));s0.projects.active.definitions.policies.delayGapPoints.value=-1;localStorage.setItem('portal-metadata-packages-v1',JSON.stringify(s0));assert.equal(M.source('projects'),'default');
 // A corrupted stored override is ignored (default used) instead of breaking the app.
 const s=JSON.parse(localStorage.getItem('portal-metadata-packages-v1'));s.projects.active.definitions.policies.delayGapPoints.value=-1;s.projects.active.checksum='sha256:broken';localStorage.setItem('portal-metadata-packages-v1',JSON.stringify(s));
 assert.equal(M.source('projects'),'default');assert.ok(M.state('projects').errors.length);
 // ---- M6 organization mode with a mock portal host API.
 localStorage.s={};
 assert.deepEqual(await M.sync(),{mode:'local',changed:[]},'no portal host -> local mode');
 const calls=[];let reply={configured:true,apps:['insight','projects'],packages:{}};
 globalThis.PortalMetadataAPI={async request(action,args){calls.push([action,args]);if(typeof reply==='function')return reply(action,args);return action==='active'?reply:{id:'req1',status:'review',packageVersion:args.package?.packageVersion}}};
 let r=await M.sync();assert.equal(r.mode,'organization');assert.ok(M.governed('projects'));assert.equal(M.source('projects'),'default');
 assert.throws(()=>M.release('projects','x'),/조직 승인 절차/);assert.throws(()=>M.reset('projects'),/조직 승인 절차/);assert.throws(()=>M.submitReview('projects'),/조직 승인 절차/);
 // Organization package with a valid checksum is applied for every app read; local overrides are ignored.
 const orgPkg=pkg();orgPkg.packageVersion='1.4.0';orgPkg.definitions.policies.delayGapPoints.value=7;orgPkg.checksum=await M.checksum(orgPkg.definitions);orgPkg.status='released';
 reply={configured:true,apps:['insight','projects'],packages:{projects:{package:orgPkg,checksum:orgPkg.checksum,packageVersion:'1.4.0',requestId:'r1'}}};
 r=await M.sync();assert.deepEqual(r.changed,['projects']);assert.equal(M.source('projects'),'organization');assert.equal(M.latest('projects').definitions.policies.delayGapPoints.value,7);
 // The open document keeps the package it started with (default) until reload, so template pickers and builders agree.
 assert.equal(M.definitions('projects').policies.delayGapPoints.value,10);assert.equal(M.state('projects').reloadNeeded,true);assert.equal(M.state('projects').organization.requestId,'r1');
 // A package whose definitions do not match its checksum (tampered on the server) falls back to the default.
 const bad=JSON.parse(JSON.stringify(orgPkg));bad.definitions.policies.delayGapPoints.value=3;
 reply={configured:true,apps:['insight','projects'],packages:{projects:{package:bad,checksum:bad.checksum,packageVersion:'1.4.0',requestId:'r2'}}};
 await M.sync();assert.equal(M.source('projects'),'default');assert.equal(M.latest('projects'),M.state('projects').defaultPackage);assert.match(M.state('projects').errors[0],/checksum/);
 // Submitting the local draft sends a clean package plus the change summary, then drops the draft.
 const next=pkg();next.packageVersion='1.5.0';next.definitions.policies.completeRatio.value=0.9;await M.importDraft('projects',next);
 await assert.rejects(M.requestChange('projects',{kind:'release',reason:' '}),/사유/);
 const sent=await M.requestChange('projects',{kind:'release',reason:'완료 기준 조정'});assert.equal(sent.packageVersion,'1.5.0');
 const [action,args]=calls.at(-1);assert.equal(action,'submit');assert.equal(args.reason,'완료 기준 조정');assert.equal(args.package.status,'released');assert.equal(args.package.importedAt,undefined);assert.equal(args.package.checksum,await M.checksum(next.definitions));assert.ok(args.changes.includes('policies.completeRatio 변경'));
 assert.equal(M.state('projects').draft,null);await assert.rejects(M.requestChange('projects',{kind:'release',reason:'x'}),/초안이 없습니다/);
 await M.requestChange('projects',{kind:'rollback',target:'r1',reason:'되돌림'});assert.deepEqual(calls.at(-1)[1],{app:'projects',kind:'rollback',reason:'되돌림',target:'r1'});
 // M7: a CAB vote that does not yet reach the count (or schedules the change) does not refresh; the applying vote does.
 await M.decide('r9','approve','1차');assert.deepEqual(calls.at(-1),['approve',{id:'r9',note:'1차'}],'a pending CAB vote leaves the cache');
 const prevReply=reply;reply=(action,args)=>action==='approve'?{id:args.id,status:'applied'}:typeof prevReply==='function'?prevReply(action,args):prevReply;
 await M.decide('r9','approve','ok');assert.deepEqual(calls.at(-2),['approve',{id:'r9',note:'ok'}]);assert.equal(calls.at(-1)[0],'active','the applying approval refreshes the organization cache');reply=prevReply;
 // M7: emergency and scheduled requests; emergency cannot carry a schedule; policy and post-review calls.
 await M.requestChange('projects',{kind:'reset',reason:'긴급 원복',urgency:'emergency'});assert.equal(calls.at(-1)[1].urgency,'emergency');assert.equal(calls.at(-1)[1].applyAt,undefined);
 await assert.rejects(M.requestChange('projects',{kind:'reset',reason:'x',urgency:'emergency',applyAt:'2027-01-01T09:00'}),/긴급 변경/);
 await assert.rejects(M.requestChange('projects',{kind:'reset',reason:'x',applyAt:'not a time'}),/예정 시각/);
 await M.requestChange('projects',{kind:'reset',reason:'월말 적용',applyAt:'2027-01-01T09:00:00Z'});assert.equal(calls.at(-1)[1].applyAt,'2027-01-01T09:00:00.000Z');assert.equal(calls.at(-1)[1].urgency,undefined);
 await M.setPolicy('projects','3');assert.deepEqual(calls.at(-1),['policy',{app:'projects',requiredApprovals:3}]);
 await M.decide('r9','post_review','확인');assert.deepEqual(calls.at(-1),['post_review',{id:'r9',note:'확인'}]);
 assert.match(cloud0.translate({message:'A scheduled change is pending for this app',code:'PT409'}).message,/예약된 변경/);
 // Network failures keep the last organization cache; a missing server function returns to local mode.
 reply=()=>{throw Object.assign(Error('offline'),{code:'NETWORK'})};r=await M.sync();assert.equal(r.mode,'organization');assert.equal(r.error,'offline');
 reply=()=>{throw Object.assign(Error('missing'),{code:'PGRST202'})};r=await M.sync();assert.equal(r.mode,'local');assert.equal(M.governed('projects'),false);
 const cloud=cloud0;assert.match(cloud.translate({message:'Requester cannot approve own request',code:'42501'}).message,/본인이 요청한/);assert.match(cloud.translate({code:'PGRST202',message:'x'}).message,/설치되지/);
 const fake={auth:{getUser:async()=>({data:{user:{id:'u1'}}})},rpc:async(name,params)=>name==='portal_metadata'&&params.p_action==='active'?{data:{ok:1}}:{error:{message:'The applied package changed after the request; submit again',code:'PT409'}}};
 const api=cloud.create(fake,()=>true);assert.deepEqual(await api.request('active'),{ok:1});await assert.rejects(api.request('approve',{id:'x'}),/먼저 적용/);
 await assert.rejects(cloud.create(fake,()=>false).request('active'),/로그인/);
 console.log('PASS metadata registry: checksum parity, import guards, draft/review/release, history, reset/rollback, corrupted override fallback, organization mode sync/verify/request/decide');
})().catch(e=>{console.error(e);process.exit(1)});
