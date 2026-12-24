// Shared fixture: a server with the real permission, metadata and settings-bundle SQL. Run directly, it answers
// POST {server,user,fn,action,args} for tests/config_bundle_ui.py with a "dev" and a "prod" server.
import {readFileSync} from 'node:fs';import http from 'node:http';import {fileURLToPath} from 'node:url';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const SQL=readFileSync('portal-config-bundle.sql','utf8');
export const U=Object.fromEntries(['admin','req','a1','a2','approver','member'].map((n,i)=>[n,`30000000-0000-4000-8000-00000000000${i+1}`]));
export async function server(){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;`);
 for(const f of ['portal-admin.sql','portal-admin-update.sql','portal-metadata-governance.sql','portal-metadata-change-control.sql'])await db.exec(readFileSync(f,'utf8'));
 await db.exec(SQL);await db.exec(SQL); // running the file twice is harmless
 for(const [name,id]of Object.entries(U))await db.query("insert into auth.users(id,email,raw_user_meta_data) values($1,$2,jsonb_build_object('full_name',$3::text))",[id,name+'@example.test',name]);
 await db.exec(`insert into portal_private.profiles(user_id,display_name) select id,raw_user_meta_data->>'full_name' from auth.users;
  insert into portal_private.user_roles select p.user_id,r.id from portal_private.profiles p,portal_private.roles r where r.code='member';
  insert into portal_private.roles(code,name) values('meta_requester','요청'),('meta_approver','승인');
  insert into portal_private.role_permissions select r.id,p from portal_private.roles r,unnest(array['meta.request','system.roles.read']) p where r.code='meta_requester';
  insert into portal_private.role_permissions select id,'meta.approve' from portal_private.roles where code='meta_approver';
  insert into portal_private.user_roles select u,id from portal_private.roles,unnest(array['${U.admin}','${U.a1}','${U.a2}']::uuid[]) u where code='system_admin';
  insert into portal_private.user_roles select '${U.req}',id from portal_private.roles where code='meta_requester';insert into portal_private.user_roles select '${U.approver}',id from portal_private.roles where code='meta_approver';`);
 const as=async id=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated')};
 const call=async(fn,action,args={})=>(await db.query(`select public.${fn}($1,$2::jsonb) as x`,[action,JSON.stringify(args)])).rows[0].x;
 return {db,as,bundle:(a,x)=>call('portal_config_bundle',a,x),meta:(a,x)=>call('portal_metadata',a,x),admin:(a,x)=>call('portal_admin_change',a,x),sql:async(q,p)=>{await db.exec('reset role');return (await db.query(q,p)).rows}};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const servers={dev:await server(),prod:await server()};let queue=Promise.resolve();
 const listener=http.createServer((req,res)=>{let body='';req.on('data',d=>body+=d);req.on('end',()=>{queue=queue.then(async()=>{
  const {server:name,user,fn,action,args}=JSON.parse(body),s=servers[name];let out;
  try{await s.as(U[user]);out={data:await s[fn](action,args)}}catch(e){out={error:{message:e.message,code:e.code}}}
  res.end(JSON.stringify(out));
 })})});
 listener.listen(0,'127.0.0.1',()=>console.log('PORT '+listener.address().port));
}
