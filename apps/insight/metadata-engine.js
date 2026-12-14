'use strict';
/* Insight BI metadata interpreter (metadata engine M2/M3).
   Reads declarative definitions (metadata/insight.json) and returns plain card configurations.
   Only the operators below are accepted; definitions never contain executable code. */
(function(root){
 const GROUPS=['date','category','number','column'];
 const CONDITIONS=['has','min','exists','le','ge','nonNegative','all','any','not'];
 function context(profile,rows,filteredRows,numeric){
  const groups={date:profile.filter(c=>c.type==='date'),category:profile.filter(c=>c.type==='category'),number:profile.filter(c=>c.type==='number'),column:profile};
  return {groups,rows:{all:rows,filtered:filteredRows||rows},numeric,vars:{}};
 }
 function column(ctx,ref){
  const m=/^(date|category|number|column)\.(\d+)$/.exec(ref);if(!m)throw Error('잘못된 열 참조: '+ref);
  return ctx.groups[m[1]][Number(m[2])]||null;
 }
 function variable(ctx,token){
  const [name,prop]=token.slice(1).split('.');if(!Object.hasOwn(ctx.vars,name))throw Error('정의되지 않은 변수: '+name);
  const v=ctx.vars[name];return prop?(v&&typeof v==='object'?v[prop]:undefined):v;
 }
 function test(ctx,cond){
  if(typeof cond==='string')return !!value(ctx,cond);
  if(!cond||typeof cond!=='object')throw Error('잘못된 조건');
  const [op,...extra]=Object.keys(cond);if(extra.length||!CONDITIONS.includes(op))throw Error('허용되지 않은 조건: '+Object.keys(cond).join(','));
  const a=cond[op];
  if(op==='has')return a.every(g=>{if(!GROUPS.includes(g))throw Error('알 수 없는 열 그룹: '+g);return ctx.groups[g].length>0});
  if(op==='min')return Object.entries(a).every(([g,n])=>{if(!GROUPS.includes(g))throw Error('알 수 없는 열 그룹: '+g);return ctx.groups[g].length>=n});
  if(op==='exists')return value(ctx,a)!=null;
  if(op==='le'||op==='ge'){const x=value(ctx,a[0]),y=value(ctx,a[1]);if(typeof x!=='number'||typeof y!=='number')return false;return op==='le'?x<=y:x>=y}
  if(op==='nonNegative'){const c=column(ctx,a.col);if(!c)return false;const rows=ctx.rows[a.rows==='filtered'?'filtered':'all'],n=r=>ctx.numeric(r[c.index])??0;return rows.every(r=>n(r)>=0)&&(!a.requirePositive||rows.some(r=>n(r)>0))}
  if(op==='all')return a.every(x=>test(ctx,x));
  if(op==='any')return a.some(x=>test(ctx,x));
  return !test(ctx,a);
 }
 function value(ctx,v){
  if(typeof v==='string')return v.startsWith('$')?variable(ctx,v):v;
  if(Array.isArray(v))return v.map(x=>value(ctx,x));
  if(v&&typeof v==='object'){
   if(Object.hasOwn(v,'when'))return value(ctx,test(ctx,v.when)?v.then:v.else);
   if(Object.hasOwn(v,'col'))return (Array.isArray(v.col)?v.col:[v.col]).map(r=>column(ctx,r)).find(Boolean)||null;
   if(Object.hasOwn(v,'find')){const f=v.find;return (ctx.groups[f.group]||[]).find(c=>(f.uniqueMin==null||c.unique>=f.uniqueMin)&&(f.uniqueMax==null||c.unique<=f.uniqueMax))||null}
   if(CONDITIONS.some(k=>Object.hasOwn(v,k)))return test(ctx,v);
   return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,value(ctx,x)]));
  }
  return v;
 }
 const nameOf=v=>v&&typeof v==='object'?v.name:v;
 function define(ctx,vars){for(const [k,v] of Object.entries(vars||{}))ctx.vars[k]=value(ctx,v)}
 function card(ctx,spec,defaults){
  const raw={...defaults,...spec},out={};
  for(const key of ['type','dimension','measure','aggregate','sort','title'])out[key]=nameOf(value(ctx,raw[key]));
  out.wide=false;return out;
 }
 function cards(ctx,spec,defaults){
  const resolved=spec&&typeof spec==='object'&&!Array.isArray(spec)&&Object.hasOwn(spec,'when')?(test(ctx,spec.when)?spec.then:spec.else):spec;
  if(Array.isArray(resolved))return resolved.flatMap(x=>cards(ctx,x,defaults));
  return [card(ctx,resolved,defaults)];
 }
 function template(defs,id){const t=(defs.templates||[]).find(x=>x.id===id);if(!t)throw Error('알 수 없는 기본 대시보드입니다.');return t}
 function buildTemplate(defs,id,ctx){
  const t=template(defs,id);if(!ctx.groups.column.length)throw Error('분석할 데이터 열이 없습니다.');
  define(ctx,defs.templateVariables);
  return {explorer:card(ctx,t.explorer||{},defs.cardDefaults),board:cards(ctx,t.board||[],defs.cardDefaults)};
 }
 function interpolate(ctx,text){return String(text||'').replace(/\{([a-zA-Z0-9_]+)(?:\.([a-z]+))?\}/g,(_,n,p)=>{const v=variable(ctx,'$'+n+(p?'.'+p:''));return String(p?v:nameOf(v))})}
 function recommend(defs,ctx){
  define(ctx,defs.recommendationVariables);const out=[];
  for(const r of defs.recommendationRules||[]){if(!test(ctx,r.when))continue;
   out.push({id:r.id,type:r.type,title:r.title,reason:interpolate(ctx,r.reason),dimension:nameOf(value(ctx,r.dimension)),measure:nameOf(value(ctx,r.measure)),aggregate:r.aggregate})}
  return out.slice(0,defs.recommendationLimit||3);
 }
 // Static validation used by the metadata registry and tests: every condition/variable must be known.
 function validate(defs,chartTypes){
  const errors=[],ids=new Set();
  for(const t of defs.templates||[]){if(!/^[a-z0-9-]{1,40}$/.test(t.id||'')||ids.has(t.id))errors.push('템플릿 ID 오류: '+t.id);ids.add(t.id);if(!t.name)errors.push('템플릿 이름 없음: '+t.id);if(!['grid','focus','compact'].includes(t.layout))errors.push('레이아웃 오류: '+t.id)}
  // basic1 is the template applied when data is connected or a sheet changes, and the create dialog default.
  if(!ids.has('basic1'))errors.push('기본 템플릿 basic1이 필요합니다(데이터 연결·시트 변경 시 사용).');
  const fake={name:'x',index:0,type:'number',unique:2},prof=[{...fake,type:'date'},{...fake,type:'category'},fake,{...fake,name:'y',index:1}];
  for(const variant of [prof,[{...fake,type:'category'}],[fake]]){
   try{const ctx=context(variant,[[1,1]],[[1,1]],x=>x);for(const t of defs.templates||[]){const r=buildTemplate(defs,t.id,ctx);for(const c of [r.explorer,...r.board])if(chartTypes&&!chartTypes.includes(c.type))errors.push('차트 유형 오류: '+t.id+'/'+c.type)}
    const rc=context(variant,[[1,1]],[[1,1]],x=>x);for(const r of recommend(defs,rc))if(chartTypes&&!chartTypes.includes(r.type))errors.push('추천 차트 유형 오류: '+r.id)}
   catch(e){errors.push(e.message)}
  }
  return [...new Set(errors)];
 }
 const api={context,buildTemplate,recommend,validate,template};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.InsightMetadataEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this);
