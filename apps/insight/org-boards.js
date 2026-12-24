'use strict';
/* Dashboards the organization distributes through an approved settings bundle (portal-config-bundle.sql).
   The library holds definitions only. Installing copies a dashboard and its metrics into this user's workspace; the copy
   keeps org={requestId,sourceId,sheet,mapping}, so linking it to the user's data also links its metrics and the other
   installed dashboards of the same data, and a later version keeps that link. */
const orgBoards={library:null,busy:false};
function validateOrgBoards(boards){
 const dashboards=boards.dashboards.map(d=>{const c=JSON.parse(JSON.stringify(d));validateWorkspaceBundle({format:'insight-bi-workspace',version:1,dashboards:[c],sources:[],detached:[]});if(!d.name.trim()||d.name.length>60)throw Error('대시보드 이름을 확인하세요.');return c});
 return {dashboards,metrics:boards.metrics.map(m=>{try{return safeMetric(m)}catch{throw Error('지표 정의를 확인하세요: '+(m?.name||m?.id||''))}})};
}
// Short fingerprint of a distributed definition: tells whether this user's copy came from the current version.
function orgDigest(d){let a=0xdeadbeef,b=0x41c6ce57;for(const ch of JSON.stringify(d)){const n=ch.codePointAt(0);a=Math.imul(a^n,2654435761);b=Math.imul(b^n,1597334677)}return (a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0')}
const orgBoardLinked=d=>connectedData.some(r=>sourceMatches(d,r,d.dataSource?.sheet));
const orgSameData=(d,sourceId,sheet)=>d.org?.sourceId===sourceId&&d.org?.sheet===sheet;
// Column names after a mapping, checked against the target sheet; null when the sheet lacks a needed column.
function orgRemap(record,mapping,target){
 const table=target.source.sheets[target.sheet];if(!table)return null;
 const types=new Map(sheetProfile(table).map(c=>[c.name,c.type]));
 const next=remapDashboardColumns(record,mapping,name=>({type:types.get(name),fieldId:fieldIdOf(table,name)||undefined}));
 if(next.schema.some((c,i)=>!types.has(c.name)||c.type!==record.schema[i].type)||new Set(next.schema.map(c=>c.name)).size!==next.schema.length)return null;
 return {...next,sheet:target.sheet,dataSource:{id:target.source.originId||target.source.id,name:target.source.name,sheet:target.sheet}};
}
function orgMetric(m,mapping,target){
 const map=c=>mapping[c]||c,table=target.source.sheets[target.sheet],{fieldId,...rest}=m,measure=map(m.measure),id=fieldIdOf(table,measure);
 return {...rest,measure,cardFilters:m.cardFilters.map(f=>({...f,column:map(f.column)})),sourceId:target.source.originId||target.source.id,sheet:target.sheet,...(id?{fieldId:id}:{})};
}
// The data this user already linked for the library's data key, taken from an installed and linked dashboard.
function orgBinding(sourceId,sheet){
 for(const d of readDashboards()){if(!orgSameData(d,sourceId,sheet))continue;const source=connectedData.find(r=>sourceMatches(d,r,d.dataSource?.sheet));if(source)return {target:{source,sheet:d.dataSource.sheet},mapping:d.org.mapping||{}}}
 return null;
}
function orgBoardState(d){
 const mine=readDashboards().find(x=>x.id===d.id);if(!mine)return 'none';
 if(mine.org?.digest!==orgDigest(d))return 'outdated';return orgBoardLinked(mine)?'linked':'unlinked';
}
function installOrgBoard(id){
 const {dashboards,metrics}=validateOrgBoards(orgBoards.library.boards),d=dashboards.find(x=>x.id===id);if(!d)throw Error('배포 목록에서 빠진 대시보드입니다. 목록을 다시 여세요.');
 const saved=readDashboards(),mine=saved.find(x=>x.id===id);if(!mine&&saved.length>=40)throw Error('대시보드는 최대 40개까지 저장할 수 있습니다.');
 const key={sourceId:d.dataSource?.id||'',sheet:d.dataSource?.sheet||d.sheet||''},bound=orgBinding(key.sourceId,key.sheet),raw=orgBoards.library.boards.dashboards.find(x=>x.id===id);
 const org={requestId:orgBoards.library.requestId||'',digest:orgDigest(raw),...key,mapping:bound?.mapping||{}};
 let name=d.name;for(let i=1;saved.some(x=>x.id!==id&&x.name===name);i++){const tail=i===1?' (조직)':` (조직 ${i})`;name=d.name.slice(0,60-tail.length)+tail}
 const linked=bound&&orgRemap(d,bound.mapping,bound.target),record={...(linked||d),name,org,updatedAt:new Date().toISOString()};
 const own=metrics.filter(m=>m.sourceId===key.sourceId&&m.sheet===key.sheet).map(m=>bound?orgMetric(m,bound.mapping,bound.target):m),ids=new Set(own.map(m=>m.id)),before=readMetrics();
 writeMetrics([...before.filter(m=>!ids.has(m.id)),...own]);
 try{writeDashboards(mine?saved.map(x=>x.id===id?record:x):[...saved,record])}catch(e){writeMetrics(before);throw e}
 if(dashboardState.id===id){dashboardState.id='';showPage('dashboards')}
 if(typeof storageChanged==='function')storageChanged();return {record,linked:Boolean(linked)};
}
// Called after the user links one installed dashboard to data: its metrics and sibling dashboards follow.
function bindOrgBoards(id,target,mapping){
 const all=readDashboards(),org=all.find(d=>d.id===id)?.org;if(!org)return 0;let count=0;
 writeDashboards(all.map(d=>{
  if(d.id===id)return {...d,org:{...d.org,mapping:{...mapping}}};
  if(!orgSameData(d,org.sourceId,org.sheet)||orgBoardLinked(d))return d;
  const next=orgRemap(d,mapping,target);if(!next)return d;count++;return {...next,org:{...d.org,mapping:{...mapping}}};
 }));
 writeMetrics(readMetrics().map(m=>m.sourceId===org.sourceId&&m.sheet===org.sheet?orgMetric(m,mapping,target):m));
 renderMetricList();return count;
}
// Saving an edited copy keeps its origin, so it stays recognizable in the distributed list.
InsightExtensions.around('createDashboardRecord',{id:'org-boards',order:20},next=>function(id,...args){const org=readDashboards().find(d=>d.id===id)?.org,record=next(id,...args);return org?{...record,org}:record});
const ORG_BOARD_STATE={none:'가져오지 않음',outdated:'새 버전 있음',linked:'사용 중',unlinked:'데이터 연결 필요'};
function renderOrgBoards(){
 const box=$('#orgBoards');if(!box)return;const list=orgBoards.library?.boards?.dashboards||[];box.hidden=!list.length||Boolean(window.PortalShareSession);if(box.hidden)return;
 $('#orgBoardCount').textContent=list.length+'개';
 $('#orgBoardRows').replaceChildren(...list.map(d=>{const status=orgBoardState(d),row=el('tr'),cell=el('td','dashboard-list-actions');row.dataset.orgBoard=d.id;
  const button=(text,label,run)=>{const b=el('button','',text);b.type='button';b.setAttribute('aria-label',`${d.name} ${label}`);b.onclick=run;cell.append(b)};
  if(status==='none'||status==='outdated')button(status==='none'?'가져오기':'새 버전으로 바꾸기',status==='none'?'조직 대시보드 가져오기':'조직 대시보드 새 버전으로 바꾸기',()=>{
   if(status==='outdated'&&!window.confirm(`‘${d.name}’을 배포된 구성으로 바꿀까요? 내가 고친 카드와 배치는 사라지고 데이터 연결은 유지됩니다.`))return;
   try{const r=installOrgBoard(d.id);renderDashboardList();renderMetricList();renderOrgBoards();orgBoardMessage(r.linked?`‘${r.record.name}’을 가져와 연결된 데이터로 이었습니다.`:`‘${r.record.name}’을 가져왔습니다. 데이터 연결을 눌러 내 데이터를 고르세요.`)}catch(e){orgBoardMessage('가져오지 못했습니다: '+e.message,true)}});
  if(status==='unlinked')button('데이터 연결','조직 대시보드 데이터 연결',()=>openRelinkDashboard(d.id));
  if(status==='linked')button('열기','조직 대시보드 열기',()=>openLibraryDashboard(d.id));
  row.append(el('td','',d.name),el('td','',[d.dataSource?.name,d.dataSource?.sheet].filter(Boolean).join(' / ')||'미지정'),el('td','',d.schema.map(c=>c.name).join(', ')||'없음'),el('td','',ORG_BOARD_STATE[status]),cell);return row}));
}
function orgBoardMessage(text,error=false){const p=$('#orgBoardStatus');p.textContent=text;p.classList.toggle('storage-error',error)}
// Servers without portal-config-bundle.sql, or users without Insight access, simply have no distributed list.
async function loadOrgBoards(){
 const api=window.PortalMetadata?.cloud?.();if(!api?.bundle||orgBoards.busy)return;orgBoards.busy=true;
 try{orgBoards.library=await api.bundle('library')}catch{orgBoards.library=null}finally{orgBoards.busy=false}
 renderOrgBoards();
}
InsightExtensions.around('renderDashboardList',{id:'org-boards',order:40},next=>function(...args){const result=next(...args);renderOrgBoards();return result});
window.addEventListener('DOMContentLoaded',()=>loadOrgBoards());
