// Real PostgreSQL: install the kit, back up, verify, refuse unsafe restores and restore into a second empty server.
import {spawn,spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';import {createServer} from 'node:http';import {chmodSync,existsSync,mkdtempSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync,appendFileSync} from 'node:fs';import assert from 'node:assert/strict';import os from 'node:os';import path from 'node:path';
const base='/usr/lib/postgresql',version=existsSync(base)&&readdirSync(base).filter(v=>existsSync(`${base}/${v}/bin/initdb`)).sort((a,b)=>b-a)[0];
assert.ok(version,'PostgreSQL server binaries are required (apt install postgresql)');const bin=`${base}/${version}/bin`;
const work=mkdtempSync(path.join(os.tmpdir(),'portal-backup-'));chmodSync(work,0o777);const port=String(40000+process.pid%20000),root=process.getuid()===0;
const asOwner=(cmd,args)=>{const r=root?spawnSync('su',['postgres','-s','/bin/sh','-c',[cmd,...args].map(x=>`'${x}'`).join(' ')],{encoding:'utf8',cwd:work,stdio:['ignore','pipe','pipe']}):spawnSync(cmd,args,{encoding:'utf8',cwd:work});if(r.status!==0)throw Error(cmd+': '+r.stderr);};
const pg=path.join(work,'pg');
const PATH=bin+':'+process.env.PATH;
const psql=(db,sql,expect=0)=>{const r=spawnSync('psql',['-X','-A','-t','-q','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',port,'-U','postgres','-d',db,'-f','-'],{input:sql,encoding:'utf8',env:{...process.env,PATH}});assert.equal(r.status,expect,r.stderr);return expect?r.stderr:r.stdout.trim();};
const install=spawnSync('python3',['scripts/build_customer_kit.py','--install-sql'],{encoding:'utf8'}).stdout.replace(/^create extension if not exists pg_cron.*\n/m,''),stub=readFileSync('tests/supabase_stub.sql','utf8');
const objects={a:new Map(),b:new Map()},buckets={a:true,b:false};let failUpload=false;
const api=name=>createServer(async(q,r)=>{
 const chunks=[];for await(const c of q)chunks.push(c);const body=Buffer.concat(chunks),send=(s,d='{}')=>{r.writeHead(s);r.end(d);};
 if(q.headers.apikey!=='test-service-key')return send(401);
 if(q.url==='/storage/v1/bucket/portal-project-assets')return buckets[name]?send(200,'{"public":false}'):send(404);
 if(q.url==='/storage/v1/bucket'){assert.equal(JSON.parse(body).public,false);buckets[name]=true;return send(200);}
 const key=decodeURIComponent(q.url.replace('/storage/v1/object/portal-project-assets/',''));
 if(q.method==='POST'){if(failUpload)return send(500);objects[name].set(key,body);return send(200);}
 return objects[name].has(key)?send(200,objects[name].get(key)):send(404);
});
const servers={a:api('a'),b:api('b')};for(const s of Object.values(servers))await new Promise(r=>s.listen(0,'127.0.0.1',r));
const host=n=>'127.0.0.1:'+(servers[n]||servers.a).address().port;
const tool=(n,args,env={})=>new Promise(resolve=>{const p=spawn(process.execPath,['customer-kit/backup.mjs',...args],{env:{...process.env,PATH,SUPABASE_DB_URL:`postgresql://postgres:s3cret-pw@127.0.0.1:${port}/${n}`,SUPABASE_URL:'http://'+host(n),SUPABASE_SERVICE_ROLE_KEY:'test-service-key',...env}});let out='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>out+=d);p.on('close',code=>resolve({code,out}));});
const refused=async(n,args,pattern,env)=>{const r=await tool(n,args,env);assert.equal(r.code,1,r.out);assert.match(r.out,pattern);assert.ok(!/s3cret-pw|test-service-key/.test(r.out),'secrets must not be printed');};
let started=false;
try{
 mkdirSync(pg);chmodSync(pg,0o700);if(root)assert.equal(spawnSync('chown',['postgres',pg]).status,0);
 asOwner(bin+'/initdb',['-D',pg,'-A','trust','-U','postgres','--locale=C','--encoding=UTF8']);
 asOwner(bin+'/pg_ctl',['-D',pg,'-o',`-p ${port} -k ${work} -c listen_addresses=127.0.0.1`,'-l',path.join(work,'pg.log'),'-w','start']);started=true;
 psql('postgres','create database a;create database b;create database c;');
 psql('a',stub+install);psql('b',stub.replace(/^create role.*$/m,'')+install);psql('c',stub.replace(/^create role.*$/m,''));
 for(const db of ['a','b'])assert.match(psql(db,readFileSync('customer-kit/install-check.sql','utf8')),/^요약\|\d+개 항목 확인\|정상\|$/,'real PostgreSQL and the generator must agree');
 // Source data: accounts, roles, a document with awkward text, a shared item with history and one attachment.
 const user='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',text="탭\t줄\n역슬래시\\. 따옴표' $check$",file=Buffer.from('attachment '+text),name=user+'/'+createHash('sha256').update(file).digest('hex');
 const q=v=>"'"+(typeof v==='string'?v:JSON.stringify(v)).replace(/'/g,"''")+"'",as=(id,sql)=>`select set_config('request.jwt.claim.sub','${id}',false);set role authenticated;${sql}`;
 psql('a',`insert into auth.users(id,email,email_confirmed_at) values('${user}','owner@example.test',now()),('${other}','member@example.test',now());insert into auth.identities(user_id,provider,provider_id) values('${user}','email','${user}');`);
 psql('a',readFileSync('customer-kit/first-admin.sql','utf8').replace("v_email text := 'admin@example.com'","v_email text := 'Owner@example.test'"));
 const doc={format:'md-editor-workspace',version:1,documents:[{id:'d1',title:'문서',content:text,createdAt:'2026-12-24T00:00:00Z',updatedAt:'2026-12-24T00:00:00Z',tags:[],pageComments:[]}],folders:[],activeId:'d1'};
 psql('a',as(other,'select public.portal_auth_context();'));
 psql('a',as(user,`select public.portal_content_workspace_save('markdown',${q(doc)}::jsonb,null);`));
 const shared=JSON.parse(psql('a',as(user,`select public.portal_item_share('ensure',${q({app:'markdown',key:'d1',title:'문서',workspace:doc})}::jsonb);`)).split('\n').at(-1));
 psql('a',as(user,`select public.portal_item_share('save',${q({id:shared.id,revision:shared.revision,title:'문서',workspace:{...doc,documents:[{...doc.documents[0],content:'v2'}]}})}::jsonb);`));
 psql('a',`insert into storage.objects(bucket_id,name) values('portal-project-assets','${name}');`);objects.a.set(name,file);
 const out=path.join(work,'out');
 await refused('a',['backup','--out','work'],/Git 저장소/);
 await refused('a',['backup','--out',out],/SUPABASE_DB_URL/,{SUPABASE_DB_URL:''});
 await refused('a',['backup','--out',out],/서로 다른 프로젝트/,{SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co'});
 await refused('c',['backup','--out',out],/포털이 설치된 데이터베이스가 아닙니다/,{SUPABASE_URL:'http://'+host('a')});
 objects.a.set(name,Buffer.from('damaged'));await refused('a',['backup','--out',out],/해시와 다릅니다/);assert.deepEqual(readdirSync(out),[],'a failed backup leaves nothing that looks complete');objects.a.set(name,file);
 const made=await tool('a',['backup','--out',out]);assert.equal(made.code,0,made.out);assert.match(made.out,/계정 2개/);const dir=path.join(out,readdirSync(out)[0]);
 assert.ok(!readFileSync(path.join(dir,'manifest.json'),'utf8').includes('test-service-key'));
 assert.equal((await tool('a',['verify',dir])).code,0);
 // Unsafe targets are refused before anything is written.
 await refused('b',['restore',dir],/--confirm/);await refused('b',['restore',dir,'--confirm',host('a')],/복원 대상은/);
 await refused('a',['restore',dir,'--confirm',host('a')],/이미 계정 2개/);
 await refused('c',['restore',dir,'--confirm',host('b')],/install\.sql을 먼저 실행/,{SUPABASE_URL:'http://'+host('b')});
 const manifest=readFileSync(path.join(dir,'manifest.json'),'utf8'),wrong=JSON.parse(manifest);wrong.rows['auth.users']=3;
 writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(wrong));await refused('b',['restore',dir,'--confirm',host('b')],/Row count mismatch/);assert.equal(psql('b','select count(*) from auth.users'),'0','a failed restore rolls back');assert.equal(psql('b','select count(*) from portal_private.roles'),'2');
 writeFileSync(path.join(dir,'manifest.json'),manifest);
 failUpload=true;await refused('b',['restore',dir,'--confirm',host('b')],/restore-files/);failUpload=false;
 const again=await tool('b',['restore-files',dir,'--confirm',host('b')]);assert.equal(again.code,0,again.out);assert.deepEqual(objects.b.get(name),file);
 // Every backed-up table has the same content, and the restored server works with its own permission checks.
 const tables=Object.keys(JSON.parse(manifest).tables);for(const t of tables){const sum=`select count(*)||' '||coalesce(md5(string_agg(x::text,'|' order by x::text)),'') from ${t} x`;assert.equal(psql('b',sum),psql('a',sum),t);}
 const loaded=JSON.parse(psql('b',as(user,`select public.portal_content_workspace_get('markdown');`)).split('\n').at(-1));assert.equal(loaded.workspace.documents[0].content,text);
 const history=JSON.parse(psql('b',as(user,`select public.portal_item_versions('list',${q({id:shared.id})}::jsonb);`)).split('\n').at(-1));assert.equal(history.versions.length,1);
 assert.equal(JSON.parse(psql('b',as(user,'select public.portal_auth_context();')).split('\n').at(-1)).isAdmin,true);assert.equal(JSON.parse(psql('b',as(other,'select public.portal_auth_context();')).split('\n').at(-1)).isAdmin,false);
 psql('b',`insert into portal_private.audit_logs(actor_id,action) values('${user}','after_restore')`); // identity sequence continues
 psql('b',`update portal_private.audit_logs set details='{}'`);
 assert.match(psql('b',readFileSync('customer-kit/install-check.sql','utf8')),/정상/);
 appendFileSync(path.join(dir,'data.sql'),'\n');await refused('b',['verify',dir],/데이터 파일이 없거나 바뀌었습니다/);
 console.log(`PASS PostgreSQL ${version}: backup, verify, refused targets, rollback, attachment retry and identical restore of ${tables.length} tables`);
}finally{if(started)asOwner(bin+'/pg_ctl',['-D',pg,'-m','immediate','stop']);for(const s of Object.values(servers))s.close();rmSync(work,{recursive:true,force:true});}
