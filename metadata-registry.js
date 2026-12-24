'use strict';
/* Portal metadata registry (metadata engine M2·M5·M6·M7).
   Organization mode (M6): when the portal's Supabase has portal-metadata-governance.sql, the organization package
   applied through request -> independent approval is authoritative for every user (or the packaged default after a
   reset); local releases are disabled and the local draft only stages a change request.
   Local mode (M5, no server or not signed in): the active package is the released local override when one is valid,
   otherwise the packaged default (metadata-defaults.js). Apps read the active package when they open. */
(function(root){
 const KEY='portal-metadata-packages-v1',ORG_KEY='portal-metadata-org-v1',HISTORY_LIMIT=30,SEMVER=/^(\d+)\.(\d+)\.(\d+)$/;
 const STATUSES=['draft','review','released','retired'];
 const defaults=app=>(root.PortalMetadataDefaults||{})[app]||null;
 const clone=v=>JSON.parse(JSON.stringify(v));
 const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
 async function checksum(definitions){
  const bytes=new TextEncoder().encode(canonical(definitions)),hash=await root.crypto.subtle.digest('SHA-256',bytes);
  return 'sha256:'+[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
 }
 function read(){try{const v=JSON.parse(root.localStorage?.getItem(KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}catch{return {}}}
 function write(v){root.localStorage.setItem(KEY,JSON.stringify(v))}
 const slot=(store,app)=>store[app]||={active:null,draft:null,history:[]};
 const major=v=>Number(SEMVER.exec(v||'')?.[1]);
 // App-specific semantic validators; apps may register more (e.g. Insight registers its engine validator).
 const validators={
  projects(defs){
   const errors=[],set=defs?.codeSets?.projectStatus;
   if(!set||!Array.isArray(set.values)||!set.values.length)errors.push('codeSets.projectStatus.values가 필요합니다.');
   else{const codes=set.values.map(v=>v?.code);if(codes.some(c=>typeof c!=='string'||!c.trim()||c.length>20))errors.push('진행 상태 코드는 1~20자 문자열입니다.');if(new Set(codes).size!==codes.length)errors.push('진행 상태 코드가 중복되었습니다.');
    if(set.values.some(v=>!['todo','prog','warn','ok','bad'].includes(v.tone)||!Number.isFinite(v.order)))errors.push('진행 상태의 tone(todo·prog·warn·ok·bad)과 order를 확인하세요.');
    const active=set.values.filter(v=>v.active!==false).map(v=>v.code);if(!active.length)errors.push('사용 중인 진행 상태가 하나 이상 있어야 합니다.');
    for(const k of ['default','newDefault'])if(!active.includes(set[k]))errors.push(`projectStatus.${k}는 사용 중인 코드여야 합니다.`)}
   const ratio=defs?.policies?.completeRatio?.value,gap=defs?.policies?.delayGapPoints?.value;
   if(!(ratio>0&&ratio<=1))errors.push('completeRatio는 0 초과 1 이하입니다.');if(!(gap>0&&gap<=100))errors.push('delayGapPoints는 0 초과 100 이하입니다.');
   // Optional since projects 1.1.0; an older package keeps the built-in 5/10.
   const warn=defs?.policies?.wbsWarnGapPoints?.value??5,danger=defs?.policies?.wbsDangerGapPoints?.value??10;
   if(!(warn>=0&&warn<=danger&&danger<=100))errors.push('WBS 경보 기준은 0 이상 100 이하이고 위험 기준이 주의 기준 이상이어야 합니다.');
   return errors;
  }
 };
 function registerValidator(app,fn){validators[app]=fn;valid.clear()}
 function validate(app,pkg){
  const base=defaults(app),errors=[];
  if(!base)return ['기본 패키지가 없는 앱입니다: '+app];
  if(!pkg||pkg.format!=='portal-metadata'||pkg.version!==1)errors.push('portal-metadata v1 형식이 아닙니다.');
  if(pkg?.app!==app)errors.push(`다른 앱의 패키지입니다(${pkg?.app||'없음'}).`);
  if(!SEMVER.test(pkg?.packageVersion||''))errors.push('packageVersion은 1.2.3 형식이어야 합니다.');
  else if(major(pkg.packageVersion)!==major(base.packageVersion))errors.push(`이 앱이 해석하는 주 버전은 ${major(base.packageVersion)}입니다. 주 버전이 다른 패키지(${pkg.packageVersion})는 적용할 수 없습니다.`);
  if(!pkg?.definitions||typeof pkg.definitions!=='object'||Array.isArray(pkg.definitions))errors.push('definitions가 없습니다.');
  else{const missing=Object.keys(base.definitions).filter(k=>!Object.hasOwn(pkg.definitions,k));if(missing.length)errors.push('필수 정의가 없습니다: '+missing.join(', '))}
  if(/<script|javascript:|\bfunction\s*\(|=>/.test(JSON.stringify(pkg?.definitions||{})))errors.push('정의에 실행 코드처럼 보이는 값이 있습니다.');
  if(!errors.length&&validators[app]){try{errors.push(...validators[app](pkg.definitions))}catch(e){errors.push(e.message)}}
  return errors;
 }
 // Validation of the stored override is cached per stored content (not the unchecked checksum field); apps read definitions often.
 const valid=new Map();
 const isValid=(app,o)=>{const key=app+'|'+canonical(o);if(!valid.has(key))valid.set(key,!validate(app,o).length);return valid.get(key)};
 // Organization cache: {configured,apps,packages:{app:{package,checksum,packageVersion,requestId,appliedAt,verified}},fetchedAt}.
 function readOrg(){try{const v=JSON.parse(root.localStorage?.getItem(ORG_KEY)||'null');return v?.configured===true&&Array.isArray(v.apps)?v:null}catch{return null}}
 const governed=app=>!!readOrg()?.apps.includes(app);
 function orgEntry(app){const org=readOrg();return org?.apps.includes(app)?org.packages?.[app]||null:null}
 // latest(app): the package the stored state says applies now. active(app): what this open document uses; once an
 // organization sync runs, the document keeps the package it started with until reload so dependent UI stays consistent.
 const pinned=new Map();
 function active(app){return pinned.has(app)?pinned.get(app):latest(app)}
 function latest(app){
  const base=defaults(app);if(!base)throw Error('메타데이터 패키지가 없습니다: '+app);
  if(governed(app)){const e=orgEntry(app),p=e?.package;return p&&e.verified===true&&p.checksum===e.checksum&&isValid(app,p)?p:base}
  const o=read()[app]?.active;if(!o||o.status!=='released')return base;
  return isValid(app,o)?o:base;
 }
 const source=app=>latest(app)===defaults(app)?'default':governed(app)?'organization':'override';
 function summarize(a,b){
  const changes=[],keys=new Set([...Object.keys(a||{}),...Object.keys(b||{})]);
  for(const k of keys){const x=a?.[k],y=b?.[k];if(canonical(x)===canonical(y))continue;
   if(Array.isArray(x)&&Array.isArray(y)&&[...x,...y].every(v=>v&&typeof v==='object'&&'id' in v)){const xm=new Map(x.map(v=>[v.id,v])),ym=new Map(y.map(v=>[v.id,v]));
    for(const id of ym.keys())if(!xm.has(id))changes.push(`${k}.${id} 추가`);for(const id of xm.keys())if(!ym.has(id))changes.push(`${k}.${id} 삭제`);
    for(const [id,v]of ym)if(xm.has(id)&&canonical(xm.get(id))!==canonical(v))changes.push(`${k}.${id} 변경`);}
   else if(x&&y&&typeof x==='object'&&typeof y==='object'&&!Array.isArray(x)){for(const sub of new Set([...Object.keys(x),...Object.keys(y)]))if(canonical(x[sub])!==canonical(y[sub]))changes.push(`${k}.${sub} ${x[sub]===undefined?'추가':y[sub]===undefined?'삭제':'변경'}`)}
   else changes.push(`${k} ${x===undefined?'추가':y===undefined?'삭제':'변경'}`)}
  return changes;
 }
 const actor=()=>root.PortalUserId||'local';
 async function importDraft(app,text){
  let pkg;try{pkg=typeof text==='string'?JSON.parse(text):clone(text)}catch{throw Error('JSON을 읽을 수 없습니다.')}
  const errors=validate(app,pkg);if(errors.length)throw Error(errors.join(' / '));
  const sum=await checksum(pkg.definitions);if(pkg.checksum&&pkg.checksum!==sum)throw Error('checksum이 내용과 다릅니다. 파일이 손상되었거나 손으로 바뀌었습니다.');
  const draft={...pkg,status:'draft',checksum:sum,importedAt:new Date().toISOString(),importedBy:actor()};
  const store=read();slot(store,app).draft=draft;write(store);
  return {draft,changes:summarize(latest(app).definitions,draft.definitions)};
 }
 function record(store,app,from,to,kind,reason){
  const s=slot(store,app),entry={changeId:'chg_'+root.crypto.randomUUID(),kind,app,fromVersion:from.packageVersion,toVersion:to.packageVersion,fromChecksum:from.checksum,toChecksum:to.checksum,changes:summarize(from.definitions,to.definitions),reason:String(reason||'').slice(0,240),actor:actor(),at:new Date().toISOString(),package:clone(to)};
  s.history=[entry,...(s.history||[])].slice(0,HISTORY_LIMIT);return entry;
 }
 // draft -> review: the draft is frozen for review; only a reviewed draft can be released.
 function submitReview(app){
  localOnly(app);const store=read(),s=slot(store,app);if(!s.draft)throw Error('검토할 초안이 없습니다.');if(s.draft.status!=='draft')throw Error('이미 검토 중입니다.');
  const errors=validate(app,s.draft);if(errors.length)throw Error(errors.join(' / '));
  s.draft={...s.draft,status:'review',reviewRequestedAt:new Date().toISOString(),reviewRequestedBy:actor()};write(store);return s.draft;
 }
 const localOnly=app=>{if(governed(app))throw Error('조직 승인 절차를 사용 중입니다. 승인 요청으로 변경하세요.')};
 function release(app,reason){
  localOnly(app);if(!String(reason||'').trim())throw Error('변경 사유를 입력하세요.');
  const store=read(),s=slot(store,app);if(!s.draft)throw Error('배포할 초안이 없습니다.');if(s.draft.status!=='review')throw Error('검토 요청한 초안만 배포할 수 있습니다.');
  const errors=validate(app,{...s.draft,status:'released'});if(errors.length)throw Error(errors.join(' / '));
  const from=latest(app),to={...s.draft,status:'released',releasedAt:new Date().toISOString(),releasedBy:actor()};
  const entry=record(store,app,from,to,'release',reason);s.active=to;s.draft=null;write(store);return entry;
 }
 function rollback(app,changeId,reason){
  localOnly(app);const store=read(),s=slot(store,app),target=(s.history||[]).find(x=>x.changeId===changeId);if(!target)throw Error('되돌릴 변경 기록이 없습니다.');
  const pkg=target.kind==='reset'?defaults(app):target.package;const errors=validate(app,pkg);if(errors.length)throw Error(errors.join(' / '));
  const from=latest(app),to=pkg===defaults(app)?pkg:{...clone(pkg),status:'released'};
  const entry=record(store,app,from,to,'rollback',reason||`${target.toVersion} 상태로 되돌림`);s.active=to===defaults(app)?null:to;write(store);return entry;
 }
 function reset(app,reason){
  localOnly(app);const store=read(),s=slot(store,app);if(!s.active)throw Error('이미 기본 정의를 쓰고 있습니다.');
  const entry=record(store,app,latest(app),defaults(app),'reset',reason||'기본 정의로 되돌림');s.active=null;write(store);return entry;
 }
 function discardDraft(app){const store=read();slot(store,app).draft=null;write(store)}
 function exportPackage(app,which='active'){const p=which==='draft'?read()[app]?.draft:latest(app);if(!p)throw Error('내보낼 패키지가 없습니다.');const {importedAt,importedBy,reviewRequestedAt,reviewRequestedBy,...rest}=clone(p);return JSON.stringify(rest,null,1)}
 function state(app){
  const s=read()[app]||{},org=governed(app),e=org?orgEntry(app):null,errors=[];
  if(org&&e?.package){if(e.verified!==true)errors.push('조직 패키지 checksum이 내용과 다릅니다.');else errors.push(...validate(app,e.package))}
  else if(!org&&s.active)errors.push(...validate(app,s.active));
  const now=active(app),next=latest(app);
  return {active:now,latest:next,reloadNeeded:now.checksum!==next.checksum,source:source(app),governed:org,organization:e,defaultPackage:defaults(app),draft:s.draft||null,history:org?[]:s.history||[],errors};
 }

 // ---- Organization change control (M6). The portal host exposes PortalMetadataAPI (metadata-cloud.js).
 function cloud(){try{let h=root.parent;while(h&&h!==h.parent&&!h.PortalMetadataAPI)h=h.parent;return h?.PortalMetadataAPI||root.PortalMetadataAPI||null}catch{return root.PortalMetadataAPI||null}}
 const appIds=()=>Object.keys(root.PortalMetadataDefaults||{});
 // Fetch the organization packages, verify their checksums and cache them for the next synchronous reads.
 async function sync(){
  const api=cloud();if(!api)return {mode:governed('insight')||governed('projects')?'organization':'local',changed:[]};
  const before=Object.fromEntries(appIds().map(a=>[a,latest(a)]));
  try{
   const data=await api.request('active',{}),packages={};
   for(const [app,e] of Object.entries(data?.packages||{})){const p=e?.package||null;packages[app]={...e,verified:p?p.checksum===e.checksum&&await checksum(p.definitions)===p.checksum:true}}
   root.localStorage.setItem(ORG_KEY,JSON.stringify({configured:true,apps:Array.isArray(data?.apps)?data.apps:[],packages,fetchedAt:new Date().toISOString()}));
  }catch(e){
   // The governance SQL is not installed: stay in local mode. Other failures keep the last organization cache.
   if(e?.code==='PGRST202'||e?.code==='42883')root.localStorage.removeItem(ORG_KEY);else return {mode:readOrg()?'organization':'local',changed:[],error:e.message};
  }
  for(const a of appIds())if(governed(a)&&!pinned.has(a))pinned.set(a,before[a]);
  const changed=appIds().filter(a=>latest(a).checksum!==before[a].checksum);
  if(changed.length&&root.dispatchEvent&&typeof CustomEvent==='function')root.dispatchEvent(new CustomEvent('portal-metadata-changed',{detail:{apps:changed}}));
  const stale=appIds().filter(a=>active(a).checksum!==latest(a).checksum);
  if(stale.length&&root.document?.body&&!root.document.getElementById('portalMetadataNotice'))notice(stale);
  return {mode:readOrg()?'organization':'local',changed};
 }
 // The app already read the previous definitions; offer a reload instead of switching them under open work.
 function notice(apps){
  const d=root.document,box=d.createElement('div'),text=d.createElement('span'),btn=d.createElement('button'),close=d.createElement('button');
  box.id='portalMetadataNotice';box.setAttribute('role','status');box.style.cssText='position:fixed;right:16px;bottom:16px;z-index:9999;display:flex;gap:8px;align-items:center;max-width:420px;padding:10px 12px;border-radius:10px;background:#1f2a44;color:#fff;font-size:13px;box-shadow:0 6px 20px rgba(0,0,0,.25)';
  text.textContent='조직 메타데이터 패키지가 바뀌었습니다. 저장한 뒤 다시 열면 반영됩니다.';btn.type=close.type='button';btn.textContent='다시 열기';close.textContent='닫기';btn.style.color=close.style.color='#1f2a44';
  btn.onclick=()=>root.location.reload();close.onclick=()=>box.remove();box.append(text,btn,close);d.body.append(box);
 }
 const need=()=>{const api=cloud();if(!api)throw Error('포털에 로그인해야 조직 승인 절차를 사용할 수 있습니다.');return api};
 const orgState=()=>need().request('state',{});
 // Submit the staged local draft (release), an earlier applied request (rollback) or the default (reset) for approval.
 async function requestChange(app,{kind='release',reason,target,urgency='normal',applyAt=''}={}){
  if(!String(reason||'').trim())throw Error('변경 사유를 입력하세요.');
  const args={app,kind,reason:String(reason).trim().slice(0,240)};
  // M7: urgency 'emergency' needs one independent approval and applies at once (post-implementation review follows);
  // applyAt (ISO time) schedules a normal request to apply after its final CAB approval.
  if(urgency==='emergency')args.urgency='emergency';
  if(applyAt){if(urgency==='emergency')throw Error('긴급 변경은 승인 즉시 적용되므로 적용 예정 시각을 지정할 수 없습니다.');const t=new Date(applyAt);if(Number.isNaN(t.getTime()))throw Error('적용 예정 시각을 확인하세요.');args.applyAt=t.toISOString()}
  if(kind==='release'){
   const d=read()[app]?.draft;if(!d)throw Error('승인 요청할 초안이 없습니다. 패키지를 먼저 가져오세요.');
   const errors=validate(app,d);if(errors.length)throw Error(errors.join(' / '));
   if(await checksum(d.definitions)!==d.checksum)throw Error('초안 checksum이 내용과 다릅니다. 다시 가져오세요.');
   const {importedAt,importedBy,reviewRequestedAt,reviewRequestedBy,status,...pkg}=clone(d);
   args.package={...pkg,status:'released'};args.changes=summarize(latest(app).definitions,d.definitions).slice(0,200).map(x=>x.slice(0,200));
  }else if(kind==='rollback')args.target=target;
  else if(kind==='reset')args.changes=summarize(latest(app).definitions,defaults(app).definitions).slice(0,200);
  const r=await need().request('submit',args);if(kind==='release')discardDraft(app);return r;
 }
 // approve | reject | withdraw | cancel (a scheduled change) | post_review (an applied emergency change).
 // An approval applies the package only when it is the last required CAB vote of an unscheduled request.
 async function decide(id,action,note=''){const r=await need().request(action,{id,note:String(note||'').slice(0,240)});if(action==='approve'&&r?.status==='applied')await sync();return r}
 // CAB policy (meta.policy): required independent approvals (1~5) for normal requests of an app.
 const setPolicy=(app,requiredApprovals)=>need().request('policy',{app,requiredApprovals:Number(requiredApprovals)});
 root.PortalMetadata=Object.freeze({package:active,latest,definitions:app=>active(app).definitions,source,governed,validate,registerValidator,importDraft,submitReview,release,rollback,reset,discardDraft,exportPackage,state,checksum,summarize,sync,cloud,orgState,requestChange,decide,setPolicy,apps:()=>Object.keys(root.PortalMetadataDefaults||{})});
 // Apps opened inside the signed-in portal refresh the organization packages once on load.
 if(root.document&&cloud()){const go=()=>sync().catch(()=>{});root.document.readyState==='loading'?root.document.addEventListener('DOMContentLoaded',go,{once:true}):go()}
})(typeof globalThis!=='undefined'?globalThis:this);
