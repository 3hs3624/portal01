'use strict';
/* Settings bundle card on the Insight BI settings page: export (development), import and compare (production), request,
   independent approval, history and rollback. Comparison is always computed here from the server's own current settings
   and the submitted contents, never from a summary written by the requester. */
const bundleAdmin={state:null,draft:null,error:'',detail:null,sections:{metadata:true,roles:true,approvals:true,boards:true},skipBoards:new Set()};
const BUNDLE_STATUS={review:'승인 대기',applied:'적용',rejected:'반려',withdrawn:'철회'},BUNDLE_CHANGE={add:'추가',change:'변경',remove:'제외',keep:'유지'};
const PERMISSION_LABELS={'app.markdown.read':'Write Studio 사용','app.markdown.write':'Write Studio 클라우드 저장','app.insight.read':'Insight BI 사용','app.insight.write':'Insight BI 클라우드 저장','app.projects.read':'Project Management 사용','app.projects.write':'Project Management 클라우드 저장','system.access':'시스템관리 진입','meta.request':'메타데이터 변경 요청','meta.approve':'메타데이터 변경 승인·적용','meta.emergency':'메타데이터 긴급 변경 요청','meta.policy':'메타데이터 승인 정책 관리','system.users.manage':'사용자 상태·역할 관리','system.roles.manage':'역할·권한 관리'};
const bundleApi=()=>{const api=window.PortalMetadata?.cloud?.();return api?.bundle?api:null};
const bundleNames=list=>(list||[]).map(k=>PortalConfigBundle.SECTIONS[k]||k).join(', ');
function bundleStatus(text,error=false){const p=$('#bundleStatus');p.textContent=text;p.classList.toggle('storage-error',error)}
async function bundleCall(run,done){
 const card=$('#configBundle');card.querySelectorAll('button').forEach(b=>b.disabled=true);let text='',failed=false;
 try{text=done(await run())}catch(e){text=e.message;failed=true}
 await loadConfigBundle();bundleStatus(text,failed);
}
function bundleDiffTable(current,sections,options){
 const rows=PortalConfigBundle.diff(current,sections,{permissionNames:PERMISSION_LABELS,...options});if(!rows.length)return el('p','muted','현재 설정과 같습니다.');
 const wrap=el('div','table-wrap bundle-diff'),table=el('table'),head=el('tr'),thead=el('thead'),body=el('tbody');for(const t of ['설정','항목','구분','바뀌는 내용'])head.append(el('th','',t));thead.append(head);
 body.append(...rows.map(r=>{const row=el('tr'),cell=el('td'),list=el('ul');row.dataset.change=r.change;list.append(...r.details.slice(0,60).map(t=>el('li','',t)),...(r.details.length>60?[el('li','',`외 ${r.details.length-60}건`)]:[]));cell.append(list);row.append(el('td','',PortalConfigBundle.SECTIONS[r.section]),el('td','',r.item),el('td','',BUNDLE_CHANGE[r.change]),cell);return row}));
 table.append(thead,body);wrap.append(table);return wrap;
}
const bundleChanges=(current,sections)=>PortalConfigBundle.diff(current,sections,{listKept:false}).length;
function renderBundleExport(){
 const st=bundleAdmin.state,box=$('#bundleSections');
 box.replaceChildren(...Object.entries(PortalConfigBundle.SECTIONS).map(([key,name])=>{const label=el('label'),input=el('input'),blocked=key==='roles'&&!st.canReadRoles;input.type='checkbox';input.checked=bundleAdmin.sections[key]&&!blocked;input.disabled=blocked;input.dataset.bundleSection=key;input.onchange=()=>{bundleAdmin.sections[key]=input.checked;renderBundleExport()};label.append(input,el('span','',name+(blocked?' (역할 조회 권한 필요)':'')));return label}));
 const boards=$('#bundleBoards'),list=readDashboards();if(!bundleAdmin.sections.boards){boards.replaceChildren();return}
 boards.replaceChildren(el('p','muted',list.length?'담을 대시보드를 고르세요. 그 데이터에 정의한 지표도 함께 담깁니다. 데이터 행은 담지 않지만 필터에 입력한 값은 구성에 남습니다.':'저장한 대시보드가 없습니다. 대시보드·지표는 빈 목록으로 담기며, 운영계에 배포된 목록이 있으면 비웁니다.'),
  ...list.map(d=>{const label=el('label'),input=el('input');input.type='checkbox';input.checked=!bundleAdmin.skipBoards.has(d.id);input.dataset.bundleBoard=d.id;input.onchange=()=>{input.checked?bundleAdmin.skipBoards.delete(d.id):bundleAdmin.skipBoards.add(d.id)};label.append(input,el('span','',d.name));return label}));
}
async function exportConfigBundle(){
 try{
  const current=(await bundleApi().bundle('state')).current,want=bundleAdmin.sections,sections={};
  for(const k of ['metadata','roles','approvals'])if(want[k]&&current[k])sections[k]=current[k];
  if(want.boards)sections.boards=PortalConfigBundle.portableBoards(readDashboards().filter(d=>!bundleAdmin.skipBoards.has(d.id)),readMetrics());
  const bundle=await PortalConfigBundle.build(sections,{origin:location.origin}),text=JSON.stringify(bundle,null,1);
  await PortalConfigBundle.verify(text,{validateBoards:validateOrgBoards});
  download(PortalConfigBundle.fileName(bundle),new Blob([text],{type:'application/json'}));bundleStatus(`설정 묶음을 내려받았습니다(${bundleNames(Object.keys(sections))}).`);
 }catch(e){bundleStatus('내려받지 못했습니다: '+e.message,true)}
}
async function importConfigBundle(file){
 if(!file)return;
 try{if(file.size>2*1024*1024)throw Error('설정 묶음은 2MB까지 가져올 수 있습니다.');bundleAdmin.draft=await PortalConfigBundle.verify(await file.text(),{validateBoards:validateOrgBoards});bundleStatus('묶음을 읽어 현재 설정과 비교했습니다. 아직 아무것도 바뀌지 않았습니다.')}
 catch(e){bundleAdmin.draft=null;bundleStatus('가져오지 못했습니다: '+e.message,true)}
 renderBundleDraft();
}
function bundleNote(placeholder,label){const n=el('input','metadata-reason');n.maxLength=240;n.placeholder=placeholder;n.setAttribute('aria-label',label);return n}
function renderBundleDraft(){
 const box=$('#bundleDraft'),b=bundleAdmin.draft,st=bundleAdmin.state;if(!b||!st){box.replaceChildren();return}
 const panel=el('div','metadata-draft'),actions=el('div','actions'),needRoles=b.sections.roles&&!st.canReadRoles,count=needRoles?1:bundleChanges(st.current,b.sections);
 panel.append(el('h3','',`가져온 묶음 · ${bundleNames(Object.keys(b.sections))}`),el('p','muted',`만든 곳 ${b.origin||'기록 없음'} · 만든 시각 ${metaTime(b.createdAt)} · 체크섬 ${metaShort(b.checksum)}`));
 if(needRoles)panel.append(el('p','storage-error','역할이 든 묶음을 비교·요청하려면 역할 조회 권한(system.roles.read)이 필요합니다.'));
 else panel.append(bundleDiffTable(st.current,b.sections));
 if(st.open)actions.append(el('span','muted','승인을 기다리는 요청이 있어 새로 요청할 수 없습니다.'));
 else if(!st.canRequest)actions.append(el('span','muted','변경 요청 권한(meta.request)이 있어야 승인 요청할 수 있습니다.'));
 else if(count&&!needRoles){const reason=bundleNote('변경 사유 (필수, 예: 개발계 1월 설정 배포)','설정 묶음 변경 사유');
  actions.append(reason,metaButton('승인 요청','설정 묶음 승인 요청',()=>{if(!reason.value.trim()){bundleStatus('변경 사유를 입력하세요.',true);reason.focus();return}
   bundleCall(async()=>{const r=await bundleApi().bundle('submit',{kind:'release',sections:b.sections,checksum:b.checksum,origin:b.origin,createdAt:b.createdAt,reason:reason.value.trim()});bundleAdmin.draft=null;return r},r=>`승인 요청을 올렸습니다. 요청자가 아닌 승인자 ${r.requiredApprovals}명이 승인하면 한 번에 적용됩니다.`)},true))}
 actions.append(metaButton('버리기','가져온 설정 묶음 버리기',()=>{bundleAdmin.draft=null;renderBundleDraft();bundleStatus('가져온 묶음을 버렸습니다. 설정은 그대로입니다.')}));
 panel.append(actions);box.replaceChildren(panel);
}
// What this approver lacks for the sections in the request; the server checks the same.
function bundleBlock(r,st){const names=r.sectionNames||[];if(names.includes('roles')&&!(st.canReadRoles&&st.canManageRoles))return '역할이 든 묶음은 역할 조회·관리 권한이 있는 승인자가 승인합니다.';if(names.includes('approvals')&&!st.canPolicy)return '필요 승인 수가 든 묶음은 승인 정책 관리 권한(meta.policy)이 있는 승인자가 승인합니다.';return ''}
function renderBundleRequest(){
 const box=$('#bundleRequest'),st=bundleAdmin.state,r=st?.open;if(!r){box.replaceChildren();return}
 const panel=el('div','metadata-draft metadata-request'),actions=el('div','actions'),n=r.approvals.length,left=r.requiredApprovals-n;panel.dataset.bundleRequest=r.id;
 panel.append(el('h3','',`${r.kind==='rollback'?'되돌리기':'설정 묶음'} 요청 · 승인 대기 (${n}/${r.requiredApprovals})`),el('p','muted',`${bundleNames(r.sectionNames)}${r.origin?` · 만든 곳 ${r.origin}`:''} · 요청 ${r.requestedBy} · ${metaTime(r.requestedAt)}`),el('p','',`사유: ${r.reason}`));
 if(r.hidden.length)panel.append(el('p','storage-error',`볼 권한이 없어 표시하지 않은 설정: ${bundleNames(r.hidden)}`));
 panel.append(bundleDiffTable(st.current,r.sections));
 if(n)panel.append(el('p','muted','승인: '+r.approvals.map(a=>`${a.by}(${metaTime(a.at)})${a.note?' '+a.note:''}`).join(' · ')));
 if(r.requestedByMe)actions.append(el('span','muted','본인 요청은 승인할 수 없습니다. 다른 승인자의 결정을 기다립니다.'),metaButton('요청 철회','설정 묶음 요청 철회',()=>{if(window.confirm('이 요청을 철회할까요? 기록은 남습니다.'))bundleCall(()=>bundleApi().bundle('withdraw',{id:r.id}),()=>'요청을 철회했습니다.')}));
 else if(!st.canApprove)actions.append(el('span','muted','승인 권한(meta.approve)이 있는 다른 사용자의 결정을 기다립니다.'));
 else if(r.approvedByMe)actions.append(el('span','muted',`승인했습니다. 다른 승인자 ${left}명의 승인을 기다립니다.`));
 else{
  const note=bundleNote('검토 의견 (반려 시 필수)','설정 묶음 검토 의견'),block=bundleBlock(r,st);actions.append(note);
  if(block)actions.append(el('span','storage-error',block));
  else actions.append(metaButton(left<=1?'승인·적용':`승인 (${n+1}/${r.requiredApprovals})`,'설정 묶음 승인',()=>{if(!window.confirm(left<=1?'표시된 변경을 이 포털 전체에 적용할까요?':`이 요청을 승인할까요? 승인 ${left-1}명이 더 필요합니다.`))return;
   bundleCall(async()=>{
    // The reviewed file must be the one that was signed when it was exported.
    if(r.checksum&&!r.hidden.length&&await PortalMetadata.checksum({createdAt:r.createdAt,origin:r.origin,sections:r.sections})!==r.checksum)throw Error('요청 내용의 checksum이 맞지 않아 승인하지 않았습니다. 반려하고 다시 요청받으세요.');
    const x=await bundleApi().bundle('approve',{id:r.id,note:note.value});if(x.status==='applied'){await loadMetadataOrg();await loadOrgBoards()}return x},
    x=>x.status==='applied'?'승인해 모든 설정을 한 번에 적용했습니다. 각 앱을 다시 열면 반영됩니다.':`승인했습니다(${x.approvals.length}/${x.requiredApprovals}). 남은 승인을 기다립니다.`)},true));
  actions.append(metaButton('반려','설정 묶음 반려',()=>{if(!note.value.trim()){bundleStatus('반려 사유를 검토 의견에 입력하세요.',true);note.focus();return}bundleCall(()=>bundleApi().bundle('reject',{id:r.id,note:note.value}),()=>'요청을 반려했습니다. 설정은 그대로입니다.')}));
 }
 panel.append(actions);box.replaceChildren(panel);
}
function renderBundleHistory(){
 const st=bundleAdmin.state,body=$('#bundleHistory'),detail=$('#bundleDetail'),rows=st.history;
 if(!rows.length){const row=el('tr'),cell=el('td','muted','적용 이력이 없습니다.');cell.colSpan=6;row.append(cell);body.replaceChildren(row)}
 else body.replaceChildren(...rows.map(h=>{const row=el('tr'),cell=el('td','storage-row-actions');row.dataset.bundleId=h.id;
  row.append(el('td','',metaTime(h.decidedAt)),el('td','',`${h.kind==='rollback'?'되돌리기 · ':''}${BUNDLE_STATUS[h.status]}`),el('td','',bundleNames(h.sectionNames)),el('td','',h.origin||'—'),
   el('td','metadata-change-list',`${h.reason} (요청 ${h.requestedBy}${h.approvals.length?` · 승인 ${h.approvals.map(a=>a.by).join('·')}`:''}${h.status==='rejected'?` · 반려 ${h.decidedBy}`:''}${h.decisionNote?` · 의견: ${h.decisionNote}`:''})`));
  if(h.status==='applied'){cell.append(metaButton('바뀐 내용','설정 묶음 바뀐 내용 보기',async()=>{try{bundleAdmin.detail=await bundleApi().bundle('get',{id:h.id});renderBundleHistory()}catch(e){bundleStatus(e.message,true)}}));
   if(st.canRequest&&!st.open)cell.append(metaButton('적용 전으로 되돌리기 요청','설정 묶음 적용 전으로 되돌리기 요청',()=>{const reason=window.prompt('이 묶음을 적용하기 전 설정으로 되돌리는 사유를 입력하세요. 승인자가 승인하면 적용됩니다. 묶음으로 새로 생긴 역할은 지우지 않습니다.','');if(reason===null)return;if(!reason.trim()){bundleStatus('사유를 입력해야 요청할 수 있습니다.',true);return}
    bundleCall(()=>bundleApi().bundle('submit',{kind:'rollback',target:h.id,reason:reason.trim()}),()=>'되돌리기 승인 요청을 올렸습니다.')}))}
  row.append(cell);return row}));
 const d=bundleAdmin.detail;if(!d||!rows.some(h=>h.id===d.id)){detail.replaceChildren();return}
 const panel=el('div','metadata-draft');panel.append(el('h3','',`${metaTime(d.decidedAt)}에 바뀐 내용`));if(d.hidden.length)panel.append(el('p','storage-error',`볼 권한이 없어 표시하지 않은 설정: ${bundleNames(d.hidden)}`));
 panel.append(bundleDiffTable(d.before,d.sections,{listKept:false}),metaButton('닫기','바뀐 내용 닫기',()=>{bundleAdmin.detail=null;renderBundleHistory()}));detail.replaceChildren(panel);
}
function renderConfigBundle(){
 const card=$('#configBundle');if(!card)return;const st=bundleAdmin.state;$('#bundleBody').hidden=!st;
 $('#bundleMode').textContent=st?`내 권한: 변경 요청 ${st.canRequest?'있음':'없음'} · 승인·적용 ${st.canApprove?'있음':'없음'}. 적용에 필요한 승인 ${st.requiredApprovals}명. 역할 담당자 배정과 사용자 계정은 이 포털에서 따로 관리합니다.`:bundleAdmin.error||'설정 묶음을 쓰려면 포털에 로그인하세요.';
 if(!st)return;renderBundleExport();renderBundleDraft();renderBundleRequest();renderBundleHistory();
}
async function loadConfigBundle(){
 const api=bundleApi();bundleAdmin.state=null;bundleAdmin.error='';
 if(api&&!window.PortalShareSession)try{bundleAdmin.state=await api.bundle('state')}
 catch(e){bundleAdmin.error=e.code==='PGRST202'||e.code==='42883'?'이 포털 서버에는 설정 묶음이 설치되지 않았습니다. 관리자가 portal-config-bundle.sql을 실행하면 쓸 수 있습니다.':e.message}
 renderConfigBundle();
}
InsightExtensions.around('showPage',{id:'config-bundle',order:40},next=>function(page,...args){const result=next(page,...args);if(page==='settings'&&bundleAdmin.state)renderBundleExport();return result});
window.addEventListener('DOMContentLoaded',()=>{if(!$('#configBundle'))return;$('#bundleExport').onclick=exportConfigBundle;$('#bundleImport').onclick=()=>{$('#bundleFile').value='';$('#bundleFile').click()};$('#bundleFile').onchange=e=>importConfigBundle(e.target.files[0]);loadConfigBundle()});
