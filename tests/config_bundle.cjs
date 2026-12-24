'use strict';
// Settings bundle: export form, integrity checks before a request, and the comparison shown to requester and approver.
const assert=require('node:assert/strict');globalThis.crypto??=require('node:crypto').webcrypto;
const store={};globalThis.localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v},removeItem:k=>{delete store[k]}};
require('../metadata-defaults.js');require('../metadata-registry.js');const B=require('../config-bundle.js'),M=globalThis.PortalMetadata;
const clone=v=>JSON.parse(JSON.stringify(v));
(async()=>{
 const pkg=clone(PortalMetadataDefaults.projects);pkg.packageVersion='1.2.0';pkg.definitions.policies.delayGapPoints.value=5;pkg.definitions.codeSets.projectStatus.values.push({code:'하자보수',tone:'warn',order:7,active:true});pkg.checksum=await M.checksum(pkg.definitions);
 const dash=(id,name,source='s1')=>({version:1,id,name,updatedAt:'x',org:{requestId:'r'},board:[],layout:'grid',sheet:'A',dataSource:{id:source,name:'매출',sheet:'A'},schema:[{name:'매출',type:'number',fieldId:'f_123456'}],filters:{}});
 const metric=(id,sourceId)=>({id,name:id,sourceId,sheet:'A',measure:'매출',aggregate:'sum',cardFilters:[],fieldId:'f_123456',updatedAt:'x'});
 const boards=B.portableBoards([dash('d1','현황')],[metric('m1','s1'),metric('m2','other')]);
 assert.deepEqual(boards.metrics.map(m=>m.id),['m1'],'only metrics of the exported dashboards\' data');assert.ok(!('org'in boards.dashboards[0])&&!('updatedAt'in boards.dashboards[0])&&!('fieldId'in boards.dashboards[0].schema[0])&&!('fieldId'in boards.metrics[0]));
 const roles=[{code:'pm_lead',name:'PM 리더',description:'',builtin:false,permissions:['app.projects.write','app.projects.read']},{code:'member',name:'일반 사용자',description:'',builtin:true,permissions:['app.projects.read']}];
 const bundle=await B.build({metadata:{insight:{default:true},projects:pkg},roles,approvals:{insight:1,projects:2},boards},{origin:'https://dev.example',createdAt:'2026-12-24T01:02:03.000Z'}),text=JSON.stringify(bundle);
 assert.equal(B.fileName(bundle),'portal-settings-20261224-010203.json');assert.equal(bundle.sections.metadata.insight.checksum,PortalMetadataDefaults.insight.checksum);assert.ok(!('builtin'in bundle.sections.roles[0]));
 assert.deepEqual((await B.verify(text)).sections,bundle.sections);
 await assert.rejects(()=>B.build({}),/하나 이상/);
 const refuse=async(change,re,resign=true)=>{const b=clone(bundle);change(b);if(resign)b.checksum=await M.checksum({createdAt:b.createdAt,origin:b.origin,sections:b.sections});await assert.rejects(()=>B.verify(JSON.stringify(b)),re)};
 await assert.rejects(()=>B.verify('{'),/JSON/);await assert.rejects(()=>B.verify(JSON.stringify(pkg)),/설정 묶음 파일이 아닙니다/);
 await refuse(b=>{b.version=2},/버전/);await refuse(b=>{b.sections.approvals.projects=1},/checksum/,false);await refuse(b=>{b.origin='https://other.example'},/checksum/,false);
 await refuse(b=>{b.sections.extra={}},/모르는 설정/);await refuse(b=>{b.sections.metadata.insight.checksum='sha256:0'},/프로그램 버전/);
 await refuse(b=>{b.sections.metadata.projects.definitions.policies.delayGapPoints.value=7},/checksum/);await refuse(b=>{b.sections.metadata.projects.definitions.policies.wbsWarnGapPoints.value=50},/WBS 경보/);
 await refuse(b=>{b.sections.roles[0].code='system_admin'},/역할 정의/);await refuse(b=>{b.sections.approvals.projects=9},/필요 승인 수/);
 await assert.rejects(()=>B.verify(text,{validateBoards(){throw Error('차트 유형 오류')}}),/차트 유형/);
 // Comparison with a target that still has older settings.
 const current={metadata:{insight:{default:true},projects:{default:true}},roles:[{code:'member',name:'기본 사용자',description:'',builtin:true,permissions:['app.projects.read','app.projects.write']},{code:'old_role',name:'운영 전용',description:'',builtin:false,permissions:[]}],approvals:{insight:1,projects:1},boards:{dashboards:[{...boards.dashboards[0],name:'이전 현황'},{...boards.dashboards[0],id:'d0',name:'옛 보드'}],metrics:[]}};
 const rows=B.diff(current,bundle.sections,{permissionNames:{'app.projects.write':'저장'}}),find=(s,i)=>rows.find(r=>r.section===s&&r.item.includes(i));
 assert.equal(rows.filter(r=>r.section==='metadata').length,1);const m=find('metadata','Project').details;assert.ok(m.includes('버전: 기본 정의 → 1.2.0')&&m.includes('policies.delayGapPoints.value: 10 → 5')&&m.includes('codeSets.projectStatus.values[하자보수] 추가'),m.join('|'));
 assert.equal(find('roles','pm_lead').change,'add');assert.deepEqual(find('roles','member').details,['권한 회수: 저장(app.projects.write)'],'a built-in role keeps its name');assert.equal(find('roles','old_role').change,'keep');
 assert.deepEqual(find('approvals','Project').details,['1명 → 2명']);assert.ok(find('boards','현황').details.includes('name: 이전 현황 → 현황'));assert.equal(find('boards','옛 보드').change,'remove');assert.equal(find('boards','지표').change,'add');
 assert.equal(B.diff({...bundle.sections},bundle.sections).length,0);
 console.log('PASS settings bundle export form, integrity and compatibility refusals, section comparison');
})().catch(e=>{console.error(e);process.exit(1)});
