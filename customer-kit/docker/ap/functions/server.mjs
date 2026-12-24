// Runs the portal's three server functions on Node.js. The handlers are the same files the hosted edition uses.
import {createServer} from 'node:http';
import {createHandler as assets} from './portal-project-assets/handler.mjs';
import {createDeleteHandler} from './portal-user-delete/handler.mjs';
import {createHandler as invite} from './portal-user-invite/handler.mjs';
const {API_URL:url,ANON_KEY:anonKey,SERVICE_ROLE_KEY:serviceKey,PORTAL_ORIGIN:origin}=process.env;
for(const [name,value]of Object.entries({API_URL:url,ANON_KEY:anonKey,SERVICE_ROLE_KEY:serviceKey,PORTAL_ORIGIN:origin}))if(!value)throw Error(name+' is required');
const options={url,anonKey,serviceKey,origin},LIMIT=16384;
const routes={'/portal-project-assets':assets(options),'/portal-user-delete':createDeleteHandler(options),'/portal-user-invite':invite(options)};
const server=createServer(async(q,r)=>{
 const send=(status,message)=>{r.writeHead(status,{'Content-Type':'application/json'});r.end(JSON.stringify({message}));};
 const path=q.url.split('?')[0];
 if(path==='/health')return send(200,'ok');
 const handler=Object.hasOwn(routes,path)?routes[path]:null;if(!handler)return send(404,'없는 기능입니다.');
 try{
  const chunks=[];let size=0;for await(const c of q){size+=c.length;if(size>LIMIT)return send(413,'요청이 너무 큽니다.');chunks.push(c);}
  const headers=new Headers();for(const [k,v]of Object.entries(q.headers))if(typeof v==='string')headers.set(k,v);
  const body=q.method==='GET'||q.method==='HEAD'?undefined:Buffer.concat(chunks);
  const response=await handler(new Request('http://functions'+q.url,{method:q.method,headers,body}));
  r.writeHead(response.status,Object.fromEntries(response.headers));r.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){console.error(path,error.name);if(!r.headersSent)send(500,'처리하지 못했습니다.');}
});
server.listen(9000);
process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
