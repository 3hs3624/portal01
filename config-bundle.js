'use strict';
/* Portal configuration bundle: one file with the process settings of a Portal installation, compared with and applied to
   another installation through approval (portal-config-bundle.sql). Pure functions; no network or storage access.
   Sections: metadata (insight/projects packages, or {default:true} with the default's checksum), roles, approvals
   (required approval counts) and boards (Insight BI dashboards and metrics without data rows). */
(function(root){
 const FORMAT='portal-config-bundle',VERSION=1,MAX_BYTES=2*1024*1024,APPS=['insight','projects'];
 const SECTIONS={metadata:'업무 규칙',roles:'역할·권한',approvals:'필요 승인 수',boards:'대시보드·지표'};
 const APP_NAMES={insight:'Insight BI',projects:'Project Management'};
 const clone=v=>JSON.parse(JSON.stringify(v));
 const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
 const same=(a,b)=>canonical(a)===canonical(b);
 const isDefault=e=>!e||e.default===true;
 // The checksum covers everything a reviewer relies on: contents, origin and creation time.
 const signed=b=>({createdAt:b.createdAt,origin:b.origin,sections:b.sections});
 // Dashboards leave without data links of this installation: only the source name, sheet and an opaque key for matching.
 function portableBoards(dashboards,metrics){
  const list=dashboards.map(d=>{const {org,updatedAt,...rest}=clone(d);return {...rest,sheet:rest.dataSource?.sheet||rest.sheet||'',dataSource:{id:rest.dataSource?.id||'',name:rest.dataSource?.name||'',sheet:rest.dataSource?.sheet||rest.sheet||''},schema:rest.schema.map(({name,type})=>({name,type}))}});
  const used=new Set(list.map(d=>d.dataSource.id+'|'+d.dataSource.sheet));
  return {dashboards:list,metrics:metrics.filter(m=>used.has(m.sourceId+'|'+m.sheet)).map(m=>{const {fieldId,updatedAt,...rest}=clone(m);return rest})};
 }
 async function build(sections,{origin='',createdAt=new Date().toISOString()}={},M=root.PortalMetadata){
  const names=Object.keys(sections);if(!names.length)throw Error('묶음에 담을 설정을 하나 이상 고르세요.');
  const out=clone(sections);
  if(out.metadata)for(const app of Object.keys(out.metadata))if(isDefault(out.metadata[app])){const d=root.PortalMetadataDefaults[app];out.metadata[app]={default:true,packageVersion:d.packageVersion,checksum:d.checksum}}
  if(out.roles)out.roles=out.roles.map(({code,name,description,permissions})=>({code,name,description:description||'',permissions:[...permissions].sort()}));
  const b={format:FORMAT,version:VERSION,createdAt,origin:String(origin).slice(0,200),sections:out};
  b.checksum=await M.checksum(signed(b));return b;
 }
 function fileName(b){return 'portal-settings-'+b.createdAt.replace(/[-:]/g,'').replace(/\..*/,'').replace('T','-')+'.json'}
 // Every check runs before a request is made; validateBoards comes from Insight BI, which knows the chart types.
 async function verify(text,{validateBoards,M=root.PortalMetadata}={}){
  if(new TextEncoder().encode(text).length>MAX_BYTES)throw Error('설정 묶음은 2MB까지 가져올 수 있습니다.');
  let b;try{b=JSON.parse(text)}catch{throw Error('JSON을 읽을 수 없습니다.')}
  if(b?.format!==FORMAT)throw Error('설정 묶음 파일이 아닙니다. 설정 묶음 카드의 내려받기로 만든 파일을 고르세요.');
  if(b.version!==VERSION)throw Error(`이 포털이 읽는 묶음 버전은 ${VERSION}입니다(파일: ${b.version}). 포털 프로그램을 같은 버전으로 맞추세요.`);
  const s=b.sections;if(!s||typeof s!=='object'||Array.isArray(s)||!Object.keys(s).length)throw Error('묶음에 설정이 없습니다.');
  const unknown=Object.keys(s).filter(k=>!Object.hasOwn(SECTIONS,k));if(unknown.length)throw Error('이 포털이 모르는 설정이 있습니다: '+unknown.join(', '));
  if(await M.checksum(signed(b))!==b.checksum)throw Error('checksum이 내용과 다릅니다. 파일이 손상되었거나 손으로 바뀌었습니다.');
  for(const [app,p]of Object.entries(s.metadata||{})){
   if(!APPS.includes(app))throw Error('이 포털이 모르는 앱입니다: '+app);
   if(isDefault(p)){const d=root.PortalMetadataDefaults[app];if(p?.checksum!==d.checksum)throw Error(`${APP_NAMES[app]}의 기본 정의가 서로 다릅니다(파일 ${p?.packageVersion||'?'}, 이 포털 ${d.packageVersion}). 두 포털의 프로그램 버전을 맞춘 뒤 다시 가져오세요.`);continue}
   const errors=M.validate(app,p);if(errors.length)throw Error(`${APP_NAMES[app]} 업무 규칙: `+errors.join(' / '));
   if(await M.checksum(p.definitions)!==p.checksum)throw Error(`${APP_NAMES[app]} 업무 규칙의 checksum이 내용과 다릅니다.`);
  }
  if(s.roles&&(!Array.isArray(s.roles)||s.roles.some(r=>!/^[a-z][a-z0-9_]{2,39}$/.test(r?.code||'')||r.code==='system_admin'||typeof r.name!=='string'||!Array.isArray(r.permissions))))throw Error('역할 정의를 확인하세요.');
  if(s.approvals&&Object.entries(s.approvals).some(([a,n])=>!APPS.includes(a)||!Number.isInteger(n)||n<1||n>5))throw Error('필요 승인 수를 확인하세요.');
  if(s.boards){if(!Array.isArray(s.boards.dashboards)||!Array.isArray(s.boards.metrics))throw Error('대시보드 구성을 확인하세요.');validateBoards?.(s.boards)}
  return b;
 }
 const show=v=>v===undefined?'없음':typeof v==='string'?v:JSON.stringify(v);
 const short=v=>{const t=show(v);return t.length>80?t.slice(0,77)+'…':t};
 // Leaf changes of two values; list items match by id, code or name when every item has one.
 function leaves(a,b,path='',out=[]){
  if(same(a,b))return out;
  const obj=v=>v&&typeof v==='object'&&!Array.isArray(v),keyed=v=>Array.isArray(v)&&['id','code','name'].find(k=>v.length&&v.every(x=>obj(x)&&typeof x[k]==='string')&&new Set(v.map(x=>x[k])).size===v.length);
  if(obj(a)&&obj(b)){for(const k of new Set([...Object.keys(a),...Object.keys(b)]))leaves(a[k],b[k],path?path+'.'+k:k,out);return out}
  const key=keyed(a);if(key&&keyed(b)===key){
   const am=new Map(a.map(x=>[x[key],x])),bm=new Map(b.map(x=>[x[key],x])),n=out.length;
   for(const [k,v]of bm)am.has(k)?leaves(am.get(k),v,`${path}[${k}]`,out):out.push(`${path}[${k}] 추가`);for(const k of am.keys())if(!bm.has(k))out.push(`${path}[${k}] 삭제`);
   if(out.length===n)out.push(`${path} 순서 변경`);return out;
  }
  out.push(`${path||'값'}: ${short(a)} → ${short(b)}`);return out;
 }
 /* What applying `next` does to `current` (both in section form): [{section,item,change:add|change|remove|keep,details}].
    'keep' rows are roles this installation has and the bundle does not; they stay as they are. */
 function diff(current,next,{listKept=true,permissionNames={}}={}){
  const rows=[],perm=p=>permissionNames[p]?`${permissionNames[p]}(${p})`:p;
  for(const [app,p]of Object.entries(next.metadata||{})){
   const cur=current.metadata?.[app],base=root.PortalMetadataDefaults?.[app],a=isDefault(cur)?base:cur,b=isDefault(p)?base:p;
   if((isDefault(cur)&&isDefault(p))||(!isDefault(cur)&&!isDefault(p)&&cur.checksum===p.checksum))continue;
   const label=e=>isDefault(e)?'기본 정의':e.packageVersion;
   rows.push({section:'metadata',item:APP_NAMES[app]||app,change:'change',details:[`버전: ${label(cur)} → ${label(p)}`,...leaves(a?.definitions,b?.definitions)]});
  }
  if(next.roles){
   const cur=new Map((current.roles||[]).map(r=>[r.code,r])),names=r=>`${r.name} (${r.code})`;
   for(const r of next.roles){const o=cur.get(r.code),want=[...new Set(r.permissions)];cur.delete(r.code);
    if(!o){rows.push({section:'roles',item:names(r),change:'add',details:want.length?want.map(p=>'권한 추가: '+perm(p)):['권한 없음']});continue}
    const details=[];if(!o.builtin&&o.name!==r.name)details.push(`이름: ${o.name} → ${r.name}`);if((o.description||'')!==(r.description||''))details.push(`설명: ${short(o.description||'')} → ${short(r.description||'')}`);
    for(const p of want)if(!o.permissions.includes(p))details.push('권한 추가: '+perm(p));for(const p of o.permissions)if(!want.includes(p))details.push('권한 회수: '+perm(p));
    if(details.length)rows.push({section:'roles',item:names(o.builtin?o:r),change:'change',details})}
   if(listKept)for(const o of cur.values())rows.push({section:'roles',item:names(o),change:'keep',details:['묶음에 없는 역할이므로 그대로 둡니다.']});
  }
  for(const [app,n]of Object.entries(next.approvals||{})){const o=current.approvals?.[app]??1;if(o!==n)rows.push({section:'approvals',item:APP_NAMES[app]||app,change:'change',details:[`${o}명 → ${n}명`]})}
  if(next.boards)for(const [kind,label]of [['dashboards','대시보드'],['metrics','지표']]){
   const cur=new Map((current.boards?.[kind]||[]).map(x=>[x.id,x]));
   for(const d of next.boards[kind]){const o=cur.get(d.id);cur.delete(d.id);const item=`${label} · ${d.name}`;
    if(!o)rows.push({section:'boards',item,change:'add',details:kind==='dashboards'?[`필요한 데이터: ${d.dataSource?.name||'미지정'} / ${d.dataSource?.sheet||d.sheet||''}`,`필요한 열: ${d.schema.map(c=>c.name).join(', ')||'없음'}`]:[`${{sum:'합계',avg:'평균',count:'건수',min:'최솟값',max:'최댓값'}[d.aggregate]||d.aggregate}(${d.measure})`]});
    else if(!same(o,d))rows.push({section:'boards',item,change:'change',details:leaves(o,d)})}
   for(const o of cur.values())rows.push({section:'boards',item:`${label} · ${o.name}`,change:'remove',details:['배포 목록에서 뺍니다. 사용자가 이미 가져간 것은 남습니다.']});
  }
  return rows;
 }
 const api=Object.freeze({FORMAT,VERSION,SECTIONS,APP_NAMES,portableBoards,build,verify,diff,leaves,fileName});
 if(typeof module==='object'&&module.exports)module.exports=api;root.PortalConfigBundle=api;
})(typeof globalThis!=='undefined'?globalThis:this);
