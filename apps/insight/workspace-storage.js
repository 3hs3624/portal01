'use strict';
const storageState={settings:null,infos:{},revision:null,ready:false,busy:false,restoring:false,timer:0,generation:0,dirty:false,promise:null,defaultPath:''};
const STORAGE_NAMES={local:'로컬 폴더',google:'Google Drive',onedrive:'MS OneDrive',sqlite:'SQLite DB',odbc:'외부 DB (ODBC)'};
async function storageAPI(action,payload={}){
 for(let attempt=0;attempt<2;attempt++){
 if(!token){const s=await fetch('/api/session',{cache:'no-store'});token=(await s.json()).token}
 if(action==='save'&&typeof Worker!=='undefined'){
 const result=await saveWorkspaceInWorker(payload,token);
 if(result.status===403&&attempt===0){token='';continue}
 if(!result.ok)throw Error(result.data.error||'저장소 요청 실패');
 storageState.lastSaveMetrics=result.metrics;return result.data;
 }
 const response=await fetch('/api/storage/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-BI-Token':token},body:JSON.stringify(payload)});
 if(response.status===403&&attempt===0){token='';continue}
 const result=await response.json();if(!response.ok)throw Error(result.error||'저장소 요청 실패');return result;
 }
}
function saveWorkspaceInWorker(payload,sessionToken){
 return new Promise((resolve,reject)=>{
 const worker=new Worker('storage-worker.js'),start=performance.now();let enqueueMs=0;
 const timer=setTimeout(()=>{worker.terminate();reject(Error('저장 응답 시간이 초과되었습니다. 저장소 상태를 확인해 주세요.'))},120000);
 const finish=()=>{clearTimeout(timer);worker.terminate()};
 worker.onmessage=e=>{finish();if(e.data.error)reject(Error(e.data.error));else resolve({...e.data,metrics:{...e.data.metrics,enqueueMs,totalMs:Math.round(performance.now()-start)}})};
 worker.onerror=()=>{finish();reject(Error('저장 작업을 시작하지 못했습니다. 다시 시도해 주세요.'))};
 try{worker.postMessage({payload,token:sessionToken});enqueueMs=Math.round(performance.now()-start)}catch(e){finish();reject(e)}
 });
}
function activeStorage(){return storageState.settings?.profiles.find(p=>p.id===storageState.settings.activeId)}
function storageSourceRecord(r){return {id:r.id,originId:r.originId,name:r.name,signature:r.signature||'',connectedAt:r.connectedAt,readOnly:Boolean(r.readOnly),sheets:r.sheets,links:Object.fromEntries(Object.entries(r.links||{}).map(([sheet,links])=>[sheet,Array.from(links||[])])),retainedDashboards:structuredClone(r.retainedDashboards||[])}}
function captureWorkspace(){
 return {format:'insight-bi-workspace',version:1,savedAt:new Date().toISOString(),dashboards:readDashboards(),sources:connectedData.map(storageSourceRecord),detached:detachedData.map(storageSourceRecord),theme:document.documentElement.dataset.theme||'light'};
}
function validateWorkspaceBundle(w){
 if(w?.format!=='insight-bi-workspace'||w.version!==1||!Array.isArray(w.dashboards)||w.dashboards.length>40||!Array.isArray(w.sources)||!Array.isArray(w.detached))throw Error('지원하지 않는 작업공간 형식입니다.');
 const ids=new Set();for(const d of w.dashboards){
 if(d.version!==1||typeof d.id!=='string'||ids.has(d.id)||typeof d.name!=='string'||!Array.isArray(d.board)||d.board.length>20||!Array.isArray(d.schema)||d.schema.some(c=>typeof c.name!=='string'||!['number','date','category'].includes(c.type))||!['grid','focus','compact'].includes(d.layout)||typeof d.filters?.search!=='string'||typeof d.filters?.filterColumn!=='string'||typeof d.filters?.filterValue!=='string')throw Error('저장된 대시보드 구조를 확인해 주세요.');ids.add(d.id);safeSlicers(d.slicers);safeConfig(d.explorer);d.board.forEach(safeConfig);
 }
 const sourceIds=new Set();for(const r of [...w.sources,...w.detached]){if(typeof r.id!=='string'||sourceIds.has(r.id)||typeof r.name!=='string'||!r.sheets||typeof r.sheets!=='object')throw Error('데이터 연결 구조 오류');sourceIds.add(r.id);Object.values(r.sheets).forEach(t=>{if(t.columns?.length===0&&Array.isArray(t.rows)&&!t.rows.length)return;TableModel.validate(t)});for(const entries of Object.values(r.links||{}))if(!Array.isArray(entries)||entries.some(e=>!Array.isArray(e)||e.length!==2||e.some(v=>typeof v!=='string')))throw Error('데이터 연결 이름 형식 오류');for(const d of r.retainedDashboards||[]){safeConfig(d.explorer);d.board.forEach(safeConfig)}}
 return w;
}
function hydrateStorageSource(r){return {...structuredClone(r),revisions:Object.fromEntries(Object.keys(r.sheets).map(s=>[s,Date.now()])),links:Object.fromEntries(Object.entries(r.links||{}).map(([s,v])=>[s,new Map(v)]))}}
async function replaceDetachedStorage(records){const db=await cacheDatabase();try{await new Promise((resolve,reject)=>{const tx=db.transaction('snapshots','readwrite'),store=tx.objectStore('snapshots');store.clear();records.forEach(r=>store.put(r));tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(Error('브라우저 보관 데이터 복원 실패'))})}finally{db.close()}}
async function restoreWorkspaceBundle(w){
 validateWorkspaceBundle(w);const previousDashboards=readDashboards(),previousDetached=detachedData.slice();const sources=w.sources.map(hydrateStorageSource),retained=w.detached.map(hydrateStorageSource);
 storageState.restoring=true;try{
 writeDashboards(w.dashboards);try{await replaceDetachedStorage(retained)}catch(e){writeDashboards(previousDashboards);await replaceDetachedStorage(previousDetached);throw e}
 connectedData.splice(0,connectedData.length,...sources);detachedData.splice(0,detachedData.length,...retained);
 // Existing detail windows retain their old revision and must be reopened before editing restored data.
 const first=catalogEntries()[0]||retainedEntries()[0];editSession.original=null;dashboardState.editing=false;
 if(first)selectConnectedData(JSON.stringify([first.record.id,first.sheet]));else clearSelectedData();
 document.documentElement.dataset.theme=w.theme==='dark'?'dark':'light';localStorage.setItem('insight-theme',document.documentElement.dataset.theme);renderDataCatalog();renderDashboardList();syncEditMode();
 }finally{storageState.restoring=false}
}
function storageStatus(message,error=false){if(error)window.PortalStorageStatus?.failure(message);else if(/불러오기 완료|자동저장 사용 중/.test(message))window.PortalStorageStatus?.saved();else if(/자동저장 준비 완료|브라우저 자동저장 준비/.test(message))window.PortalStorageStatus?.ready();const node=$('#storageStatus');if(node){node.textContent=message;node.classList.toggle('storage-error',error)}const badge=$('#storageBadge');if(badge){badge.textContent=message;badge.classList.toggle('storage-error',error)}}
function storageChanged(){
 if(storageState.restoring||!storageState.settings)return;storageState.generation++;storageState.dirty=true;window.PortalStorageStatus?.pending();
 if(!activeStorage()){storageStatus('저장소 미연결 · 현재 데이터는 브라우저 작업 사본입니다.');return}
 storageStatus('저장하지 않은 작업공간 변경이 있습니다.');
 if(storageState.ready&&storageState.settings.autoSave){clearTimeout(storageState.timer);storageState.timer=setTimeout(()=>saveWorkspaceNow(false).catch(()=>{}),900)}
}
async function saveWorkspaceNow(manual=false){
 if(storageState.promise){await storageState.promise;if(storageState.dirty)return saveWorkspaceNow(manual);return}
 if(!manual&&!storageState.dirty)return;
 clearTimeout(storageState.timer);
 const p=activeStorage();if(!p)throw Error('브라우저 작업 사본을 사용할 수 없습니다. 새로고침해 주세요.');
 if(p.needsCredential)throw Error('이 저장소의 인증 정보를 다시 입력해 주세요.');
 if(!storageState.ready&&!manual)throw Error('설정에서 저장소를 불러오거나 ‘지금 저장’을 한 번 실행해 주세요.');
 if(manual&&!storageState.ready&&storageState.infos[p.id]?.hasWorkspace&&!window.confirm('저장소의 기존 작업공간을 현재 브라우저 내용으로 교체할까요? 기존 내용을 사용하려면 불러오기를 선택하세요.'))return;
 const workspace=captureWorkspace(),generation=storageState.generation;storageState.busy=true;storageStatus('저장 중…');renderStorageList();
 storageState.promise=(async()=>{
 try{const info=await storageAPI('save',{id:p.id,revision:storageState.revision,workspace});storageState.revision=info.revision;storageState.infos[p.id]=info;storageState.ready=true;storageState.dirty=storageState.generation!==generation;storageStatus('저장 완료 · '+p.name+' · '+new Date(info.savedAt).toLocaleString('ko-KR'));return info}
 catch(e){storageState.dirty=true;storageStatus('저장 실패 · '+e.message,true);throw e}
 finally{storageState.busy=false;storageState.promise=null;renderStorageList()}
 })();return storageState.promise;
}
async function loadWorkspaceNow(startup=false){
 const returnView=typeof captureViewState==='function'?captureViewState():null;
 const p=activeStorage();if(!p)throw Error('선택한 저장소가 없습니다.');if(!startup&&!window.confirm('저장소의 내용으로 현재 대시보드와 연결 데이터를 교체할까요? 저장하지 않은 내용은 먼저 저장해 주세요.'))return;
 storageState.busy=true;renderStorageList();try{const info=await storageAPI('load',{id:p.id});storageState.infos[p.id]=info;storageState.revision=info.revision;
 if(!info.hasWorkspace){storageState.ready=true;storageStatus('브라우저 자동저장 준비 완료 · 변경 내용을 자동으로 저장합니다.');if(storageState.dirty)storageChanged();return}
 await restoreWorkspaceBundle(info.workspace);if(!startup&&returnView&&typeof restoreViewState==='function')restoreViewState(returnView);storageState.ready=true;storageState.dirty=false;storageStatus('불러오기 완료 · '+p.name+' · '+new Date(info.savedAt).toLocaleString('ko-KR'));
 }catch(e){storageStatus('불러오기 실패 · '+e.message,true);throw e}finally{storageState.busy=false;renderStorageList()}
}
// 2026-12-15: 설정 화면의 '브라우저 자동 저장 설정'·'연결된 저장소' 카드와 연결 대화상자를 없앴다.
// 브라우저 작업 사본은 항상 자동 저장·시작 시 복원하며, 저장 위치는 상단 공통 저장소 화면에서만 고른다.
function renderStorageList(){}
async function storageAction(action){try{await action()}catch(e){storageStatus(e.message,true);const formError=$('#storageFormError');if(formError)formError.textContent=e.message}}
async function initWorkspaceStorage(){
 try{let r=await storageAPI('status');if(!r.settings.autoSave||!r.settings.autoRestore)r=await storageAPI('preferences',{autoSave:true,autoRestore:true}).then(x=>({...r,...x})).catch(()=>r);storageState.settings=r.settings;storageState.defaultPath=r.defaultPath||'';const p=activeStorage();if(p&&r.settings.autoRestore&&!p.needsCredential)await loadWorkspaceNow(true);else storageStatus(p?'저장소 연결됨 · 불러오기 또는 인증을 확인하세요.':'저장소 미연결 · 설정에서 영구 저장소를 연결하세요.')}
 catch(e){storageStatus('저장소 초기화 실패 · '+e.message+' · BI 서버를 종료 후 다시 실행해 주세요.',true)}
}
// Existing actions remain synchronous in the editor; persistence is queued after each committed change.
InsightExtensions.around('writeDashboards',{id:'workspace-storage',order:20},next=>function(...args){const result=next(...args);storageChanged();return result});
InsightExtensions.around('registerConnectedData',{id:'workspace-storage',order:20},next=>function(...args){const result=next(...args);storageChanged();return result});
for(const name of ['removeConnectedData','commitDashboardMetadata'])InsightExtensions.around(name,{id:'workspace-storage',order:20},next=>async function(...args){const result=await next(...args);storageChanged();return result});
InsightExtensions.around('showPage',{id:'workspace-storage',order:20},next=>function(page){const result=next(page);if(page==='settings'&&!$('#settings').hidden){$('#pageTitle').textContent='설정';$('#subtitle').textContent='메타데이터 패키지를 관리하세요. 저장 위치는 상단 ‘저장소’에서 고릅니다.'}return result});
window.addEventListener('beforeunload',e=>{if(storageState.dirty&&activeStorage()){e.preventDefault();e.returnValue=''}});
window.addEventListener('DOMContentLoaded',()=>initWorkspaceStorage());

storageAPI=(action,payload={})=>PagesStorage.handle(action,payload);
STORAGE_NAMES.browser='브라우저 저장소';


