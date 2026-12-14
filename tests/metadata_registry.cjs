'use strict';
// Metadata engine M5: package registry lifecycle (draft -> review -> released), checksum parity with
// scripts/build_metadata.py, SemVer major guard, change records, reset and rollback.
const assert=require('assert');
globalThis.localStorage={s:{},getItem(k){return this.s[k]??null},setItem(k,v){this.s[k]=String(v)}};
require('../metadata-defaults.js');require('../metadata-registry.js');
const M=globalThis.PortalMetadata,engine=require('../apps/insight/metadata-engine.js');
const CHARTS=['bar','horizontal','line','area','donut','scatter','heatmap','treemap','histogram','boxplot','waterfall','funnel','table'];
M.registerValidator('insight',defs=>engine.validate(defs,CHARTS));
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
 const p=pkg();p.packageVersion='1.1.0';p.definitions.policies.delayGapPoints.value=5;p.definitions.codeSets.projectStatus.values.push({code:'재착수',tone:'warn',order:7,active:true});
 const {draft,changes}=await M.importDraft('projects',JSON.stringify(p));assert.equal(draft.status,'draft');assert.deepEqual(changes.sort(),['codeSets.projectStatus 변경','policies.delayGapPoints 변경']);
 assert.equal(M.definitions('projects').policies.delayGapPoints.value,10,'a draft does not apply');
 assert.throws(()=>M.release('projects','x'),/검토 요청/);M.submitReview('projects');assert.throws(()=>M.release('projects',' '),/사유/);
 const rel=M.release('projects','지연 기준 강화');assert.equal(M.source('projects'),'override');assert.equal(M.definitions('projects').policies.delayGapPoints.value,5);assert.equal(rel.fromVersion,'1.0.0');assert.equal(rel.toVersion,'1.1.0');assert.equal(M.state('projects').draft,null);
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
 console.log('PASS metadata registry: checksum parity, import guards, draft/review/release, history, reset/rollback, corrupted override fallback');
})().catch(e=>{console.error(e);process.exit(1)});
