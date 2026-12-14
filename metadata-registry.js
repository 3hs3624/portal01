'use strict';
/* Portal metadata registry (metadata engine M2·M5).
   The active package of an app is the released local override when one is valid, otherwise the packaged
   default (metadata-defaults.js). Overrides are imported as drafts, released with a change record, rolled
   back to an earlier release or reset to the default. Apps read the active package when they open. */
(function(root){
 const KEY='portal-metadata-packages-v1',HISTORY_LIMIT=30,SEMVER=/^(\d+)\.(\d+)\.(\d+)$/;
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
   return errors;
  }
 };
 function registerValidator(app,fn){validators[app]=fn}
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
 function active(app){
  const base=defaults(app);if(!base)throw Error('메타데이터 패키지가 없습니다: '+app);
  const o=read()[app]?.active;if(!o||o.status!=='released')return base;
  const key=app+'|'+canonical(o);if(!valid.has(key))valid.set(key,!validate(app,o).length);
  return valid.get(key)?o:base;
 }
 const source=app=>active(app)===defaults(app)?'default':'override';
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
  return {draft,changes:summarize(active(app).definitions,draft.definitions)};
 }
 function record(store,app,from,to,kind,reason){
  const s=slot(store,app),entry={changeId:'chg_'+root.crypto.randomUUID(),kind,app,fromVersion:from.packageVersion,toVersion:to.packageVersion,fromChecksum:from.checksum,toChecksum:to.checksum,changes:summarize(from.definitions,to.definitions),reason:String(reason||'').slice(0,240),actor:actor(),at:new Date().toISOString(),package:clone(to)};
  s.history=[entry,...(s.history||[])].slice(0,HISTORY_LIMIT);return entry;
 }
 // draft -> review: the draft is frozen for review; only a reviewed draft can be released.
 function submitReview(app){
  const store=read(),s=slot(store,app);if(!s.draft)throw Error('검토할 초안이 없습니다.');if(s.draft.status!=='draft')throw Error('이미 검토 중입니다.');
  const errors=validate(app,s.draft);if(errors.length)throw Error(errors.join(' / '));
  s.draft={...s.draft,status:'review',reviewRequestedAt:new Date().toISOString(),reviewRequestedBy:actor()};write(store);return s.draft;
 }
 function release(app,reason){
  if(!String(reason||'').trim())throw Error('변경 사유를 입력하세요.');
  const store=read(),s=slot(store,app);if(!s.draft)throw Error('배포할 초안이 없습니다.');if(s.draft.status!=='review')throw Error('검토 요청한 초안만 배포할 수 있습니다.');
  const errors=validate(app,{...s.draft,status:'released'});if(errors.length)throw Error(errors.join(' / '));
  const from=active(app),to={...s.draft,status:'released',releasedAt:new Date().toISOString(),releasedBy:actor()};
  const entry=record(store,app,from,to,'release',reason);s.active=to;s.draft=null;write(store);return entry;
 }
 function rollback(app,changeId,reason){
  const store=read(),s=slot(store,app),target=(s.history||[]).find(x=>x.changeId===changeId);if(!target)throw Error('되돌릴 변경 기록이 없습니다.');
  const pkg=target.kind==='reset'?defaults(app):target.package;const errors=validate(app,pkg);if(errors.length)throw Error(errors.join(' / '));
  const from=active(app),to=pkg===defaults(app)?pkg:{...clone(pkg),status:'released'};
  const entry=record(store,app,from,to,'rollback',reason||`${target.toVersion} 상태로 되돌림`);s.active=to===defaults(app)?null:to;write(store);return entry;
 }
 function reset(app,reason){
  const store=read(),s=slot(store,app);if(!s.active)throw Error('이미 기본 정의를 쓰고 있습니다.');
  const entry=record(store,app,active(app),defaults(app),'reset',reason||'기본 정의로 되돌림');s.active=null;write(store);return entry;
 }
 function discardDraft(app){const store=read();slot(store,app).draft=null;write(store)}
 function exportPackage(app,which='active'){const p=which==='draft'?read()[app]?.draft:active(app);if(!p)throw Error('내보낼 패키지가 없습니다.');const {importedAt,importedBy,reviewRequestedAt,reviewRequestedBy,...rest}=clone(p);return JSON.stringify(rest,null,1)}
 const state=app=>{const s=read()[app]||{};return {active:active(app),source:source(app),defaultPackage:defaults(app),draft:s.draft||null,history:s.history||[],errors:s.active?validate(app,s.active):[]}};
 root.PortalMetadata=Object.freeze({package:active,definitions:app=>active(app).definitions,source,validate,registerValidator,importDraft,submitReview,release,rollback,reset,discardDraft,exportPackage,state,checksum,summarize,apps:()=>Object.keys(root.PortalMetadataDefaults||{})});
})(typeof globalThis!=='undefined'?globalThis:this);
