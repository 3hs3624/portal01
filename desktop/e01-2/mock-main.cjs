'use strict';
// E01-2 evidence harness only (not packaged). Replaces Supabase HTTP with a local
// test double so authenticated screens can be exercised without real accounts,
// email or production data. Everything else runs through desktop/src/main.cjs.
const {app,protocol,net}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const HOST='tqomsmhicrjsidhuxkcb.supabase.co';
const LOG=process.env.E012_LOG||path.join(__dirname,'out','supabase-requests.log');
const now=Math.floor(Date.now()/1000);
const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
const user={id:'e78ee520-ff2c-4dab-85b3-0dd8d3c85f95',email:'e01-2@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{}};
const token=enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:user.id,exp:now+36000,iat:now,role:'authenticated',email:user.email})+'.test-only-signature';
const session={access_token:token,refresh_token:'test-only-refresh',expires_at:now+36000,expires_in:36000,token_type:'bearer',user};
function cors(req){return {'access-control-allow-origin':req.headers.get('origin')||'*','access-control-allow-headers':'authorization,apikey,x-client-info,x-supabase-api-version,content-type,accept,accept-profile,content-profile,prefer,x-retry-count','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','content-type':'application/json'};}
async function mock(req){
 const u=new URL(req.url);let body='';try{body=req.method==='GET'?'':await req.clone().text()}catch{}
 fs.appendFileSync(LOG,JSON.stringify({t:new Date().toISOString(),m:req.method,p:u.pathname,origin:req.headers.get('origin'),body:body.slice(0,200)})+'\n');
 const h=cors(req),json=(s,v)=>new Response(v===undefined?null:JSON.stringify(v),{status:s,headers:h});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h});
 const p=u.pathname;
 if(p==='/auth/v1/otp')return json(200,{});
 if(p==='/auth/v1/verify'){const b=JSON.parse(body||'{}');return b.token==='000000'?json(403,{code:403,error_code:'otp_expired',msg:'Token has expired or is invalid'}):json(200,session)}
 if(p==='/auth/v1/user')return (req.headers.get('authorization')||'').includes(token.split('.')[0])?json(200,user):json(401,{msg:'invalid'});
 if(p==='/auth/v1/logout')return new Response(null,{status:204,headers:h});
 if(p==='/auth/v1/token')return json(200,session);
 if(p==='/rest/v1/rpc/portal_auth_context')return json(200,{configured:false,enabled:true,isAdmin:false,permissions:null});
 if(p==='/rest/v1/rpc/portal_item_share')return json(200,[]);
 if(p==='/rest/v1/rpc/portal_metadata')return json(404,{code:'PGRST202',message:'Could not find the function (E01-2 test double)'});
 return json(404,{message:'E01-2 test double: not implemented '+p});
}
app.whenReady().then(()=>{
 fs.mkdirSync(path.dirname(LOG),{recursive:true});
 protocol.handle('https',req=>new URL(req.url).hostname===HOST?mock(req):net.fetch(req,{bypassCustomProtocolHandlers:true}));
});
require('../src/main.cjs');
