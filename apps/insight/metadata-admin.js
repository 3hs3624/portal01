'use strict';
/* Metadata package administration (metadata engine M5), shown on the Insight BI settings page.
   Lists the active package of every app, imports a package file as a draft, moves it draft -> review -> released
   with a reason, keeps the change history and rolls back or resets to the packaged default. Overrides are kept in
   this browser (same origin as every Portal app), so Project Management uses them when it is opened again. */
const META_APP_NAMES={insight:'Insight BI',projects:'Project Management',markdown:'Write Studio',common:'공통'};
const META_STATUS={draft:'초안',review:'검토 중',released:'배포됨',retired:'폐기'};
const META_KIND={release:'배포',rollback:'되돌림',reset:'기본으로'};
const metaAdmin={importApp:''};
if(window.PortalMetadata&&window.InsightMetadataEngine)PortalMetadata.registerValidator('insight',defs=>InsightMetadataEngine.validate(defs,Object.keys(types)));
const metaShort=sum=>(sum||'').replace(/^sha256:/,'').slice(0,12);
const metaTime=v=>v?new Date(v).toLocaleString('ko-KR',{dateStyle:'short',timeStyle:'short'}):'';
function metaStatus(message,error=false){const p=$('#metadataStatus');p.textContent=message;p.classList.toggle('storage-error',error)}
function metaButton(label,aria,onclick,primary=false){const b=el('button',primary?'primary':'',label);b.type='button';b.setAttribute('aria-label',aria);b.onclick=onclick;return b}
function metaRun(fn,done){try{const r=fn();metaStatus(done(r));}catch(e){metaStatus(e.message,true)}renderMetadataAdmin()}
function downloadMetadata(app){
 const text=PortalMetadata.exportPackage(app),pkg=JSON.parse(text),a=el('a');
 a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download=`${pkg.packageId}-${pkg.packageVersion}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 metaStatus(`${META_APP_NAMES[app]||app} 패키지 ${pkg.packageVersion}을(를) 내려받았습니다.`);
}
async function importMetadataFile(file){
 const app=metaAdmin.importApp;metaAdmin.importApp='';if(!file||!app)return;
 try{if(file.size>1024*1024)throw Error('1MB 이하 JSON 파일만 가져올 수 있습니다.');const {draft,changes}=await PortalMetadata.importDraft(app,await file.text());
  metaStatus(`${META_APP_NAMES[app]||app} 초안 ${draft.packageVersion}을(를) 가져왔습니다. 변경 ${changes.length}건을 확인한 뒤 검토 요청하세요.`)}
 catch(e){metaStatus('가져오지 못했습니다: '+e.message,true)}
 renderMetadataAdmin();
}
function renderMetadataDraft(app,s){
 const box=el('div','metadata-draft');box.dataset.metadataApp=app;const d=s.draft,changes=PortalMetadata.summarize(s.active.definitions,d.definitions),errors=PortalMetadata.validate(app,d);
 box.append(el('h3','',`${META_APP_NAMES[app]||app} 초안 ${d.packageVersion} · ${META_STATUS[d.status]||d.status}`),el('p','muted',`현재 ${s.active.packageVersion} → 초안 ${d.packageVersion} · 체크섬 ${metaShort(d.checksum)} · 가져온 시각 ${metaTime(d.importedAt)}`));
 const list=el('ul','metadata-changes');list.append(...(changes.length?changes:['현재 적용 패키지와 정의가 같습니다.']).slice(0,40).map(t=>el('li','',t)));box.append(list);
 if(errors.length)box.append(el('p','storage-error','검증 오류: '+errors.join(' / ')));
 const actions=el('div','actions');
 if(d.status==='draft')actions.append(metaButton('검토 요청',`${app} 초안 검토 요청`,()=>metaRun(()=>PortalMetadata.submitReview(app),()=>'검토 요청했습니다. 변경 사유를 적고 배포하세요.'),true));
 else{const reason=el('input');reason.maxLength=240;reason.placeholder='변경 사유 (필수, 예: 고객사 진행 상태 체계 반영)';reason.setAttribute('aria-label',`${app} 변경 사유`);reason.className='metadata-reason';
  actions.append(reason,metaButton('배포',`${app} 초안 배포`,()=>metaRun(()=>PortalMetadata.release(app,reason.value),e=>`${e.toVersion}을(를) 배포했습니다(변경 ${e.changes.length}건). 각 앱을 다시 열면 모두 반영됩니다.`),true))}
 actions.append(metaButton('초안 버리기',`${app} 초안 버리기`,()=>metaRun(()=>PortalMetadata.discardDraft(app),()=>'초안을 버렸습니다. 적용 패키지는 그대로입니다.')));
 box.append(actions);return box;
}
function renderMetadataAdmin(){
 const body=$('#metadataRows');if(!body||!window.PortalMetadata)return;const apps=PortalMetadata.apps(),drafts=$('#metadataDrafts'),history=[];
 body.replaceChildren(...apps.map(app=>{const s=PortalMetadata.state(app),p=s.active,row=el('tr');row.dataset.metadataApp=app;history.push(...s.history);
  row.append(el('td','',META_APP_NAMES[app]||app),el('td','',p.title||p.packageId),el('td','',p.packageVersion),el('td','',s.source==='override'?'사용자 배포':'기본 정의'),el('td','metadata-sum',metaShort(p.checksum)));
  const actions=el('td','storage-row-actions');
  actions.append(metaButton('내보내기',`${META_APP_NAMES[app]||app} 패키지 내보내기`,()=>{try{downloadMetadata(app)}catch(e){metaStatus(e.message,true)}}),metaButton('가져오기',`${META_APP_NAMES[app]||app} 패키지 가져오기`,()=>{metaAdmin.importApp=app;$('#metadataFile').value='';$('#metadataFile').click()}));
  if(s.source==='override')actions.append(metaButton('기본으로',`${META_APP_NAMES[app]||app} 기본 정의로 되돌리기`,()=>{if(!window.confirm('사용자 배포 패키지를 끄고 기본 정의로 되돌릴까요? 변경 이력은 남습니다.'))return;metaRun(()=>PortalMetadata.reset(app),()=>'기본 정의로 되돌렸습니다. 각 앱을 다시 열면 반영됩니다.')}));
  if(s.errors.length)actions.append(el('span','storage-error','저장된 패키지 오류로 기본 정의 사용'));
  row.append(actions);return row}));
 drafts.replaceChildren(...apps.flatMap(app=>{const s=PortalMetadata.state(app);return s.draft?[renderMetadataDraft(app,s)]:[]}));
 const hist=$('#metadataHistory');history.sort((a,b)=>b.at.localeCompare(a.at));
 if(!history.length){const row=el('tr'),cell=el('td','muted','변경 이력이 없습니다. 패키지를 가져와 검토 요청·배포하면 기록됩니다.');cell.colSpan=7;row.append(cell);hist.replaceChildren(row)}
 else hist.replaceChildren(...history.slice(0,60).map(h=>{const row=el('tr'),current=PortalMetadata.package(h.app).checksum===h.toChecksum;row.dataset.changeId=h.changeId;
  row.append(el('td','',metaTime(h.at)),el('td','',META_APP_NAMES[h.app]||h.app),el('td','',META_KIND[h.kind]||h.kind),el('td','',`${h.fromVersion} → ${h.toVersion}`),el('td','metadata-change-list',h.changes.length?h.changes.slice(0,6).join(', ')+(h.changes.length>6?` 외 ${h.changes.length-6}건`:''):'정의 변경 없음'),el('td','',h.reason));
  const cell=el('td');if(current)cell.append(el('span','muted','현재 적용'));else cell.append(metaButton('이 상태로 되돌리기',`${h.toVersion} 상태로 되돌리기`,()=>{if(!window.confirm(`${META_APP_NAMES[h.app]||h.app}을(를) ${h.toVersion} 상태로 되돌릴까요?`))return;metaRun(()=>PortalMetadata.rollback(h.app,h.changeId),e=>`${e.toVersion} 상태로 되돌렸습니다. 각 앱을 다시 열면 반영됩니다.`)}));
  row.append(cell);return row}));
}
window.addEventListener('DOMContentLoaded',()=>{const input=$('#metadataFile');if(!input)return;input.onchange=()=>importMetadataFile(input.files[0]);renderMetadataAdmin()});
