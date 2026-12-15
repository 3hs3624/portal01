'use strict';
/* Metadata package administration (metadata engine M5·M6), shown on the Insight BI settings page.
   Organization mode (M6, portal-metadata-governance.sql installed): a requester imports a package file as a local draft
   and submits it with a reason; another user with the approval permission approves (applies it for the whole
   organization) or rejects it. Rollback and reset are requests too. The server keeps the change records.
   Local mode (M5): draft -> review -> released in this browser with a local change history. */
const META_APP_NAMES={insight:'Insight BI',projects:'Project Management',markdown:'Write Studio',common:'공통'};
const META_STATUS={draft:'초안',review:'검토 중',released:'배포됨',retired:'폐기'};
const META_KIND={release:'배포',rollback:'되돌림',reset:'기본으로'};
const META_ORG_STATUS={review:'승인 대기',applied:'적용',rejected:'반려',withdrawn:'철회'};
const metaAdmin={importApp:'',org:null,orgError:'',loading:false};
if(window.PortalMetadata&&window.InsightMetadataEngine)PortalMetadata.registerValidator('insight',defs=>InsightMetadataEngine.validate(defs,Object.keys(types)));
const metaShort=sum=>(sum||'').replace(/^sha256:/,'').slice(0,12);
const metaTime=v=>v?new Date(v).toLocaleString('ko-KR',{dateStyle:'short',timeStyle:'short'}):'';
const metaName=app=>META_APP_NAMES[app]||app;
const metaGoverned=()=>PortalMetadata.apps().some(app=>PortalMetadata.governed(app));
function metaStatus(message,error=false){const p=$('#metadataStatus');p.textContent=message;p.classList.toggle('storage-error',error)}
function metaButton(label,aria,onclick,primary=false){const b=el('button',primary?'primary':'',label);b.type='button';b.setAttribute('aria-label',aria);b.onclick=onclick;return b}
function metaRun(fn,done){try{const r=fn();metaStatus(done(r));}catch(e){metaStatus(e.message,true)}renderMetadataAdmin()}
// Server calls: disable the card's buttons while waiting, then reload the organization state.
async function metaServer(fn,done){
 const card=$('#metadataAdmin');card.querySelectorAll('button').forEach(b=>b.disabled=true);
 try{const r=await fn();metaStatus(done(r))}catch(e){metaStatus(e.message,true)}
 await loadMetadataOrg();
}
function metaReason(text){const v=window.prompt(text,'');if(v===null)return null;if(!v.trim()){metaStatus('변경 사유를 입력해야 요청할 수 있습니다.',true);return null}return v.trim()}
function downloadMetadata(app){
 const text=PortalMetadata.exportPackage(app),pkg=JSON.parse(text),a=el('a');
 a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download=`${pkg.packageId}-${pkg.packageVersion}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 metaStatus(`${metaName(app)} 패키지 ${pkg.packageVersion}을(를) 내려받았습니다.`);
}
async function importMetadataFile(file){
 const app=metaAdmin.importApp;metaAdmin.importApp='';if(!file||!app)return;
 try{if(file.size>1024*1024)throw Error('1MB 이하 JSON 파일만 가져올 수 있습니다.');const {draft,changes}=await PortalMetadata.importDraft(app,await file.text());
  metaStatus(`${metaName(app)} 초안 ${draft.packageVersion}을(를) 가져왔습니다. 변경 ${changes.length}건을 확인한 뒤 `+(PortalMetadata.governed(app)?'사유를 적고 승인 요청하세요.':'검토 요청하세요.'))}
 catch(e){metaStatus('가져오지 못했습니다: '+e.message,true)}
 renderMetadataAdmin();
}
// Organization state: {canRequest,canApprove,active,open,history}; null when this user has no metadata role.
async function loadMetadataOrg(){
 if(!window.PortalMetadata||!PortalMetadata.cloud()){metaAdmin.org=null;metaAdmin.orgError='';renderMetadataAdmin();return}
 metaAdmin.loading=true;
 try{await PortalMetadata.sync();if(metaGoverned()){metaAdmin.org=await PortalMetadata.orgState();metaAdmin.orgError=''}else metaAdmin.org=null}
 catch(e){metaAdmin.org=null;metaAdmin.orgError=e.message}
 metaAdmin.loading=false;renderMetadataAdmin();
}
function renderMetadataMode(){
 const p=$('#metadataMode');if(!p)return;const org=metaAdmin.org;
 if(!metaGoverned()){p.textContent='로컬 모드: 가져오기 → 검토 요청 → 사유 입력 후 배포 순서로 이 브라우저의 Portal 앱에 적용합니다. 서버에 조직 승인 절차를 설치하면 조직 전체에 승인 후 적용됩니다.';return}
 if(!org){p.textContent='조직 승인 절차 사용 중: 승인된 조직 패키지가 모든 사용자에게 적용됩니다. '+(metaAdmin.loading?'요청·승인 현황을 불러오는 중…':metaAdmin.orgError||'변경을 요청하려면 시스템관리에서 메타데이터 변경 요청·승인 역할을 받으세요.');return}
 p.textContent=`조직 승인 절차 사용 중: 요청자가 패키지를 가져와 사유와 함께 승인 요청하면, 요청자가 아닌 승인자가 승인할 때 조직 전체에 적용됩니다. 내 권한: 변경 요청 ${org.canRequest?'있음':'없음'} · 승인·적용 ${org.canApprove?'있음':'없음'}`;
}
function renderMetadataDraft(app,s){
 const box=el('div','metadata-draft');box.dataset.metadataApp=app;const d=s.draft,changes=PortalMetadata.summarize(s.latest.definitions,d.definitions),errors=PortalMetadata.validate(app,d),org=s.governed;
 box.append(el('h3','',`${metaName(app)} 초안 ${d.packageVersion} · ${org?'승인 요청 전':META_STATUS[d.status]||d.status}`),el('p','muted',`현재 ${s.latest.packageVersion} → 초안 ${d.packageVersion} · 체크섬 ${metaShort(d.checksum)} · 가져온 시각 ${metaTime(d.importedAt)}`));
 const list=el('ul','metadata-changes');list.append(...(changes.length?changes:['현재 적용 패키지와 정의가 같습니다.']).slice(0,40).map(t=>el('li','',t)));box.append(list);
 if(errors.length)box.append(el('p','storage-error','검증 오류: '+errors.join(' / ')));
 const actions=el('div','actions'),reasonInput=()=>{const r=el('input');r.maxLength=240;r.placeholder='변경 사유 (필수, 예: 고객사 진행 상태 체계 반영)';r.setAttribute('aria-label',`${app} 변경 사유`);r.className='metadata-reason';return r};
 if(org){
  if(metaAdmin.org?.canRequest){const reason=reasonInput();actions.append(reason,metaButton('승인 요청',`${app} 초안 승인 요청`,()=>metaServer(()=>PortalMetadata.requestChange(app,{kind:'release',reason:reason.value}),r=>`${r.packageVersion} 승인 요청을 올렸습니다. 다른 승인자가 승인하면 조직 전체에 적용됩니다.`),true))}
  else actions.append(el('span','muted','변경 요청 권한(meta.request)이 있어야 승인 요청할 수 있습니다.'));
 }
 else if(d.status==='draft')actions.append(metaButton('검토 요청',`${app} 초안 검토 요청`,()=>metaRun(()=>PortalMetadata.submitReview(app),()=>'검토 요청했습니다. 변경 사유를 적고 배포하세요.'),true));
 else{const reason=reasonInput();actions.append(reason,metaButton('배포',`${app} 초안 배포`,()=>metaRun(()=>PortalMetadata.release(app,reason.value),e=>`${e.toVersion}을(를) 배포했습니다(변경 ${e.changes.length}건). 각 앱을 다시 열면 모두 반영됩니다.`),true))}
 actions.append(metaButton('초안 버리기',`${app} 초안 버리기`,()=>metaRun(()=>PortalMetadata.discardDraft(app),()=>'초안을 버렸습니다. 적용 패키지는 그대로입니다.')));
 box.append(actions);return box;
}
const metaKindLabel=r=>META_KIND[r.kind]||r.kind;
const metaTarget=r=>r.kind==='reset'?'기본 정의':r.packageVersion;
function renderMetadataRequest(r){
 const org=metaAdmin.org,box=el('div','metadata-draft metadata-request');box.dataset.requestId=r.id;box.dataset.metadataApp=r.app;
 box.append(el('h3','',`${metaName(r.app)} ${metaKindLabel(r)} 요청 · ${META_ORG_STATUS[r.status]}`),
  el('p','muted',`현재 ${r.baseVersion==='default'?'기본 정의':r.baseVersion} → ${metaTarget(r)}${r.checksum?' · 체크섬 '+metaShort(r.checksum):''} · 요청 ${r.requestedBy} · ${metaTime(r.requestedAt)}`),
  el('p','',`사유: ${r.reason}`));
 const list=el('ul','metadata-changes');list.append(...(r.changes?.length?r.changes:[r.kind==='reset'?'사용자 정의를 끄고 기본 정의로 돌아갑니다.':'정의 변경 요약이 없습니다.']).slice(0,40).map(t=>el('li','',t)));box.append(list);
 if(r.package){const errors=PortalMetadata.validate(r.app,r.package);if(errors.length)box.append(el('p','storage-error','검증 오류: '+errors.join(' / ')))}
 const actions=el('div','actions');
 if(r.requestedByMe){actions.append(el('span','muted','본인 요청은 승인할 수 없습니다. 다른 승인자의 결정을 기다립니다.'),metaButton('요청 철회',`${r.app} 요청 철회`,()=>{if(!window.confirm('이 변경 요청을 철회할까요? 기록은 남습니다.'))return;metaServer(()=>PortalMetadata.decide(r.id,'withdraw'),()=>'요청을 철회했습니다.')}))}
 else if(org?.canApprove){const note=el('input');note.maxLength=240;note.className='metadata-reason';note.placeholder='검토 의견 (반려 시 필수)';note.setAttribute('aria-label',`${r.app} 검토 의견`);
  actions.append(note,metaButton('승인·적용',`${r.app} 요청 승인`,()=>{if(!window.confirm(`${metaName(r.app)}에 ${metaTarget(r)}을(를) 조직 전체로 적용할까요?`))return;metaServer(()=>PortalMetadata.decide(r.id,'approve',note.value),()=>`${metaTarget(r)}을(를) 승인해 조직 전체에 적용했습니다. 각 앱을 다시 열면 반영됩니다.`)},true),
   metaButton('반려',`${r.app} 요청 반려`,()=>{if(!note.value.trim()){metaStatus('반려 사유를 검토 의견에 입력하세요.',true);note.focus();return}metaServer(()=>PortalMetadata.decide(r.id,'reject',note.value),()=>'요청을 반려했습니다. 적용 패키지는 그대로입니다.')}))}
 else actions.append(el('span','muted','승인 권한(meta.approve)이 있는 다른 사용자의 결정을 기다립니다.'));
 box.append(actions);return box;
}
function renderMetadataAdmin(){
 const body=$('#metadataRows');if(!body||!window.PortalMetadata)return;const apps=PortalMetadata.apps(),drafts=$('#metadataDrafts'),requests=$('#metadataRequests'),org=metaAdmin.org,governedAll=metaGoverned();
 renderMetadataMode();const history=[];
 body.replaceChildren(...apps.map(app=>{const s=PortalMetadata.state(app),p=s.latest,row=el('tr');row.dataset.metadataApp=app;history.push(...s.history);
  row.append(el('td','',metaName(app)),el('td','',p.title||p.packageId),el('td','',p.packageVersion),el('td','',s.source==='organization'?'조직 승인 패키지':s.source==='override'?'사용자 배포':s.governed?'기본 정의(조직)':'기본 정의'),el('td','metadata-sum',metaShort(p.checksum)));
  const actions=el('td','storage-row-actions'),canImport=!s.governed||org?.canRequest;
  actions.append(metaButton('내보내기',`${metaName(app)} 패키지 내보내기`,()=>{try{downloadMetadata(app)}catch(e){metaStatus(e.message,true)}}));
  if(canImport)actions.append(metaButton('가져오기',`${metaName(app)} 패키지 가져오기`,()=>{metaAdmin.importApp=app;$('#metadataFile').value='';$('#metadataFile').click()}));
  if(s.governed){if(org?.canRequest&&s.organization?.package)actions.append(metaButton('기본으로',`${metaName(app)} 기본 정의로 되돌리기`,()=>{const reason=metaReason('조직 패키지를 끄고 기본 정의로 되돌리는 사유를 입력하세요. 승인자가 승인하면 적용됩니다.');if(reason)metaServer(()=>PortalMetadata.requestChange(app,{kind:'reset',reason}),()=>'기본 정의로 되돌리는 승인 요청을 올렸습니다.')}))}
  else if(s.source==='override')actions.append(metaButton('기본으로',`${metaName(app)} 기본 정의로 되돌리기`,()=>{if(!window.confirm('사용자 배포 패키지를 끄고 기본 정의로 되돌릴까요? 변경 이력은 남습니다.'))return;metaRun(()=>PortalMetadata.reset(app),()=>'기본 정의로 되돌렸습니다. 각 앱을 다시 열면 반영됩니다.')}));
  if(s.reloadNeeded)actions.append(el('span','muted','열려 있는 앱은 다시 열면 반영'));
  if(s.errors.length)actions.append(el('span','storage-error',(s.governed?'조직':'저장된')+' 패키지 오류로 기본 정의 사용'));
  row.append(actions);return row}));
 drafts.replaceChildren(...apps.flatMap(app=>{const s=PortalMetadata.state(app);return s.draft?[renderMetadataDraft(app,s)]:[]}));
 if(requests)requests.replaceChildren(...(org?.open?.length?[el('h3','','승인 대기 요청'),...org.open.map(renderMetadataRequest)]:[]));
 const hist=$('#metadataHistory');
 if(governedAll){
  const rows=org?.history||[];
  if(!rows.length){const row=el('tr'),cell=el('td','muted',org?'조직 변경 기록이 없습니다. 패키지를 가져와 승인 요청하면 기록됩니다.':'조직 변경 기록은 메타데이터 변경 요청·승인 권한이 있는 사용자에게 보입니다.');cell.colSpan=7;row.append(cell);hist.replaceChildren(row);return}
  hist.replaceChildren(...rows.map(h=>{const row=el('tr'),current=h.status==='applied'&&org.active?.[h.app]?.requestId===h.id;row.dataset.requestId=h.id;
   row.append(el('td','',metaTime(h.decidedAt)),el('td','',metaName(h.app)),el('td','',`${metaKindLabel(h)} · ${META_ORG_STATUS[h.status]||h.status}`),el('td','',`${h.baseVersion==='default'?'기본':h.baseVersion} → ${h.kind==='reset'?'기본':h.packageVersion}`),
    el('td','metadata-change-list',h.changes?.length?h.changes.slice(0,6).join(', ')+(h.changes.length>6?` 외 ${h.changes.length-6}건`:''):'정의 변경 요약 없음'),
    el('td','metadata-change-list',`${h.reason} (요청 ${h.requestedBy}${h.decidedBy?` · ${h.status==='rejected'?'반려':'승인'} ${h.decidedBy}`:''}${h.decisionNote?` · 의견: ${h.decisionNote}`:''})`));
   const cell=el('td');
   if(current)cell.append(el('span','muted','현재 적용'));
   else if(h.status==='applied'&&org.canRequest)cell.append(metaButton('이 상태로 되돌리기 요청',`${h.kind==='reset'?'기본':h.packageVersion} 상태로 되돌리기 요청`,()=>{const reason=metaReason(`${metaName(h.app)}을(를) ${h.kind==='reset'?'기본 정의':h.packageVersion} 상태로 되돌리는 사유를 입력하세요. 승인자가 승인하면 적용됩니다.`);if(reason)metaServer(()=>PortalMetadata.requestChange(h.app,{kind:'rollback',target:h.id,reason}),()=>'되돌리기 승인 요청을 올렸습니다.')}));
   row.append(cell);return row}));
  return;
 }
 history.sort((a,b)=>b.at.localeCompare(a.at));
 if(!history.length){const row=el('tr'),cell=el('td','muted','변경 이력이 없습니다. 패키지를 가져와 검토 요청·배포하면 기록됩니다.');cell.colSpan=7;row.append(cell);hist.replaceChildren(row)}
 else hist.replaceChildren(...history.slice(0,60).map(h=>{const row=el('tr'),current=PortalMetadata.latest(h.app).checksum===h.toChecksum;row.dataset.changeId=h.changeId;
  row.append(el('td','',metaTime(h.at)),el('td','',metaName(h.app)),el('td','',META_KIND[h.kind]||h.kind),el('td','',`${h.fromVersion} → ${h.toVersion}`),el('td','metadata-change-list',h.changes.length?h.changes.slice(0,6).join(', ')+(h.changes.length>6?` 외 ${h.changes.length-6}건`:''):'정의 변경 없음'),el('td','',h.reason));
  const cell=el('td');if(current)cell.append(el('span','muted','현재 적용'));else cell.append(metaButton('이 상태로 되돌리기',`${h.toVersion} 상태로 되돌리기`,()=>{if(!window.confirm(`${metaName(h.app)}을(를) ${h.toVersion} 상태로 되돌릴까요?`))return;metaRun(()=>PortalMetadata.rollback(h.app,h.changeId),e=>`${e.toVersion} 상태로 되돌렸습니다. 각 앱을 다시 열면 반영됩니다.`)}));
  row.append(cell);return row}));
}
window.addEventListener('DOMContentLoaded',()=>{const input=$('#metadataFile');if(!input)return;input.onchange=()=>importMetadataFile(input.files[0]);renderMetadataAdmin();loadMetadataOrg()});
