'use strict';
const assert=require('node:assert/strict'),{create}=require('../sharing-cloud.js');
(async()=>{
 const calls=[];let reply={data:{ok:true}},uid='one',logged=true;
 const api=create({auth:{getUser:async()=>({data:{user:{id:uid}}})},rpc:async(name,args)=>{calls.push([name,args.p_action]);return reply;}},()=>logged);
 for(const action of ['get','versions','version','restore'])await api.request(action,{id:'x'});
 assert.deepEqual(calls,[['portal_item_share','get'],['portal_item_versions','list'],['portal_item_versions','get'],['portal_item_versions','restore']]);
 const fails=async(action,error,pattern)=>{reply={error};await assert.rejects(()=>api.request(action),e=>pattern.test(e.message)&&e.code===error.code);};
 // Servers without the new SQL must say so for history only.
 await fails('versions',{code:'PGRST202'},/portal-item-versions\.sql/);await fails('list',{code:'PGRST202'},/공유 저장소 설정/);
 await fails('restore',{code:'PT409'},/복원하지 않았습니다/);await fails('save',{code:'PT409'},/변경 내용을 보관/);
 await fails('version',{code:'22023',message:'Version not found'},/더 이상 없습니다/);await fails('restore',{code:'42501'},/권한/);
 logged=false;await assert.rejects(()=>api.request('versions'),/로그인/);
 console.log('PASS sharing and version RPC routing, missing-server guidance and conflict messages');
})().catch(e=>{console.error(e);process.exit(1);});
