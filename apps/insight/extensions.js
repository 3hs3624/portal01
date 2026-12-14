'use strict';
/* Insight BI extension points (metadata engine M0).
   Modules wrap a global function with around(name,{id,order},factory). The chain is rebuilt from the
   original function in ascending order each time, so the final behavior depends on the declared order,
   not on which script happened to load first. order: lower = closer to the original function. */
(function(root){
 function create(scope){
  const points=new Map();
  function around(name,meta,factory){
   const id=meta&&meta.id,order=meta&&meta.order;
   if(typeof name!=='string'||!name||typeof id!=='string'||!id||!Number.isFinite(order)||typeof factory!=='function')throw Error('Invalid Insight extension: '+name+'/'+id);
   let point=points.get(name);
   if(!point){const base=scope[name];if(typeof base!=='function')throw Error('Missing Insight extension point: '+name);point={base,list:[]};points.set(name,point)}
   if(point.list.some(x=>x.id===id||x.order===order))throw Error('Duplicate Insight extension: '+name+'/'+id+'@'+order);
   const list=[...point.list,{id,order,factory}].sort((a,b)=>a.order-b.order);
   let fn=point.base;for(const x of list){fn=x.factory(fn);if(typeof fn!=='function')throw Error('Extension did not return a function: '+name+'/'+x.id)}
   point.list=list;scope[name]=fn;return fn;
  }
  const describe=()=>[...points].map(([name,p])=>({name,chain:p.list.map(x=>x.id+'@'+x.order)}));
  return Object.freeze({around,describe});
 }
 if(typeof module==='object'&&module.exports)module.exports={create};
 else root.InsightExtensions=create(root);
})(typeof globalThis!=='undefined'?globalThis:this);
