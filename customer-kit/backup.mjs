#!/usr/bin/env node
/* Portal server backup and restore. Needs Node.js 20+ and PostgreSQL client tools (pg_dump, psql).
   node backup.mjs backup --out <folder>
   node backup.mjs verify <backup folder>
   node backup.mjs restore <backup folder> --confirm <target Supabase host>
   node backup.mjs restore-files <backup folder> --confirm <target Supabase host>
   Environment: SUPABASE_DB_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Secrets are never printed or saved. */
import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';import {createReadStream,existsSync,mkdirSync,readFileSync,renameSync,rmSync,statSync,writeFileSync} from 'node:fs';import {createInterface} from 'node:readline';import path from 'node:path';
const BUCKET='portal-project-assets',ASSET=/^[0-9a-f-]{36}\/[0-9a-f]{64}$/,FORMAT='portal-server-backup';
const fail=message=>{throw Error(message);};
const sha=data=>createHash('sha256').update(data).digest('hex');
async function fileSha(file){const h=createHash('sha256');for await(const part of createReadStream(file))h.update(part);return h.digest('hex');}
const local=host=>['localhost','127.0.0.1','::1','[::1]'].includes(host);

function settings(){
 const {SUPABASE_DB_URL:db,SUPABASE_URL:api,SUPABASE_SERVICE_ROLE_KEY:key}=process.env;
 for(const [name,value]of Object.entries({SUPABASE_DB_URL:db,SUPABASE_URL:api,SUPABASE_SERVICE_ROLE_KEY:key}))if(!value)fail('환경 변수 '+name+'이(가) 필요합니다.');
 let d,a;try{d=new URL(db);a=new URL(api);}catch{fail('SUPABASE_DB_URL 또는 SUPABASE_URL 형식이 올바르지 않습니다.');}
 if(!/^postgres(ql)?:$/.test(d.protocol))fail('SUPABASE_DB_URL은 postgresql:// 주소여야 합니다.');
 if(a.protocol!=='https:'&&!local(a.hostname))fail('SUPABASE_URL은 https:// 주소여야 합니다.');
 // A database and an API from two different projects would mix customers' data.
 const ref=/^([a-z0-9]{20})\.supabase\.co$/.exec(a.hostname)?.[1],dbUser=decodeURIComponent(d.username);
 if(ref&&!d.hostname.split('.').includes(ref)&&dbUser.split('.')[1]!==ref)fail('SUPABASE_DB_URL과 SUPABASE_URL이 서로 다른 프로젝트입니다.');
 // Passed through the environment so that the password never appears in the process list.
 const env={...process.env,PGHOST:d.hostname.replace(/^\[|\]$/g,''),PGPORT:d.port||'5432',PGUSER:dbUser,PGPASSWORD:decodeURIComponent(d.password),PGDATABASE:decodeURIComponent(d.pathname.slice(1))||'postgres',PGSSLMODE:d.searchParams.get('sslmode')||(local(d.hostname)?'prefer':'require'),PGCLIENTENCODING:'UTF8',PGCONNECT_TIMEOUT:'20'};
 for(const name of ['SUPABASE_DB_URL','SUPABASE_SERVICE_ROLE_KEY'])delete env[name];
 return {env,api:a.origin,host:a.host,key};
}
function run(command,args,env,input){
 const r=spawnSync(command,args,{env,input,encoding:'utf8',maxBuffer:1<<28});
 if(r.error?.code==='ENOENT')fail(command+'을(를) 찾을 수 없습니다. PostgreSQL 클라이언트 도구를 설치하세요.');
 if(r.error)throw r.error;
 if(r.status!==0)fail(command+' 실패: '+(/server version mismatch/.test(r.stderr)?'서버보다 낮은 버전입니다. 서버와 같은 버전 이상의 PostgreSQL 클라이언트를 설치하세요.\n':'')+r.stderr.trim().slice(0,2000));
 return r.stdout;
}
const query=(s,sql)=>{const out=run('psql',['-X','-A','-t','-q','-v','ON_ERROR_STOP=1','-f','-'],s.env,sql).trim();return out?JSON.parse(out):null;};
// Portal-owned tables plus the two account tables needed to sign in again.
const TABLES=`select coalesce(json_object_agg(name,columns),'{}') from (
 select quote_ident(n.nspname)||'.'||quote_ident(c.relname) as name,(select json_agg(a.attname order by a.attname) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped and a.attgenerated='') as columns
 from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and (n.nspname in('portal_private','portal_sharing','portal_metadata')
 or n.nspname='public' and c.relname like 'portal\\_%' or n.nspname='auth' and c.relname in('users','identities'))) t;`;
// Read row counts from the dump itself: they belong to the same snapshot as the data.
async function dumpCounts(file){
 const counts={};let table=null;
 for await(const line of createInterface({input:createReadStream(file,'utf8'),crlfDelay:Infinity})){
  if(table){if(line==='\\.')table=null;else counts[table]++;}
  else{const m=/^COPY (\S+) \(.*\) FROM stdin;$/.exec(line);if(m)counts[table=m[1]]=0;}
 }
 if(table)fail('데이터 파일이 중간에 끊겼습니다.');return counts;
}
const encoded=name=>name.split('/').map(encodeURIComponent).join('/');
async function storage(s,method,route,body,headers={}){
 let r;try{r=await fetch(s.api+'/storage/v1/'+route,{method,body,headers:{apikey:s.key,Authorization:'Bearer '+s.key,...headers},signal:AbortSignal.timeout(300000)});}
 catch(error){fail('파일 저장소에 연결하지 못했습니다: '+(error.cause?.code||error.name));}
 return r;
}
async function download(s,name){
 const r=await storage(s,'GET',`object/${BUCKET}/${encoded(name)}`);if(!r.ok)fail(`첨부 파일을 받지 못했습니다(${r.status}): ${name}`);
 const data=Buffer.from(await r.arrayBuffer());if(sha(data)!==name.split('/')[1])fail('첨부 파일 내용이 이름의 해시와 다릅니다: '+name);return data;
}
function insideRepository(dir){for(let p=path.resolve(dir);;p=path.dirname(p)){if(existsSync(path.join(p,'.git')))return true;if(p===path.dirname(p))return false;}}

async function backup(out){
 const s=settings();if(insideRepository(out))fail('Git 저장소 안에는 백업을 만들지 않습니다. 개인정보가 커밋될 수 있으니 다른 폴더를 지정하세요.');
 const tables=query(s,TABLES);for(const t of ['auth.users','auth.identities','public.portal_workspaces','portal_private.profiles'])if(!tables[t])fail('포털이 설치된 데이터베이스가 아닙니다: '+t+' 없음');
 const stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\..*/,'Z'),final=path.resolve(out,`portal-backup-${s.host.split('.')[0].replace(/[^\w-]/g,'-')}-${stamp}`),dir=final+'.partial';
 mkdirSync(path.resolve(out),{recursive:true});mkdirSync(dir,{mode:0o700});
 try{
  const data=path.join(dir,'data.sql');
  run('pg_dump',['--data-only','--no-owner','--no-privileges',...Object.keys(tables).map(t=>'--table='+t),'--file='+data],s.env);
  const rows=await dumpCounts(data);if(Object.keys(rows).length!==Object.keys(tables).length)fail('일부 표가 백업되지 않았습니다. DB 접속 계정의 권한을 확인하세요.');
  const names=query(s,`select coalesce(json_agg(name order by name),'[]') from storage.objects where bucket_id='${BUCKET}';`),files=[];
  for(const name of names){
   if(!ASSET.test(name))fail('예상하지 못한 첨부 파일 이름입니다: '+name);
   const content=await download(s,name),target=path.join(dir,'files',name);mkdirSync(path.dirname(target),{recursive:true});writeFileSync(target,content);files.push({name,bytes:content.length});
   if(files.length%50===0)console.log(`첨부 파일 ${files.length}/${names.length}`);
  }
  const manifest={format:FORMAT,version:1,created_at:new Date().toISOString(),source:s.host,data_sha256:await fileSha(data),tables,rows,files};
  writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest,null,1)+'\n');await verify(dir);renameSync(dir,final);
 }catch(error){rmSync(dir,{recursive:true,force:true});throw error;}
 console.log('백업 완료: '+final);return final;
}
async function verify(dir){
 let m;try{m=JSON.parse(readFileSync(path.join(dir,'manifest.json'),'utf8'));}catch{fail('백업 폴더가 아니거나 백업이 끝나지 않았습니다: '+dir);}
 if(m.format!==FORMAT||m.version!==1)fail('지원하지 않는 백업 형식입니다.');
 const data=path.join(dir,'data.sql');if(!existsSync(data)||await fileSha(data)!==m.data_sha256)fail('데이터 파일이 없거나 바뀌었습니다.');
 for(const f of m.files){const p=path.join(dir,'files',f.name);if(!ASSET.test(f.name)||!existsSync(p)||statSync(p).size!==f.bytes||await fileSha(p)!==f.name.split('/')[1])fail('첨부 파일이 없거나 바뀌었습니다: '+f.name);}
 console.log(`확인 완료: 계정 ${m.rows['auth.users']}개, 표 ${Object.keys(m.rows).length}개 ${Object.values(m.rows).reduce((a,b)=>a+b,0)}행, 첨부 ${m.files.length}개 (원본 ${m.source}, ${m.created_at})`);return m;
}
function confirmed(s,confirm){if(confirm!==s.host)fail(`복원 대상은 ${s.host}입니다. 맞으면 --confirm ${s.host} 를 붙여 다시 실행하세요.`);}
async function restore(dir,confirm){
 const s=settings();confirmed(s,confirm);const m=await verify(dir),target=query(s,TABLES);
 for(const [t,columns]of Object.entries(m.tables)){
  if(!target[t])fail(`대상 서버에 ${t} 표가 없습니다. 같은 버전의 install.sql을 먼저 실행하세요.`);
  const missing=columns.filter(c=>!target[t].includes(c));if(missing.length)fail(`대상 서버의 ${t}에 열이 없습니다: ${missing.join(', ')}`);
 }
 const portal=Object.keys(target).filter(t=>!t.startsWith('auth.'));
 // Seed rows such as built-in roles are replaced; anything a person created stops the restore.
 const used=query(s,`select json_build_object('accounts',(select count(*) from auth.users),'workspaces',(select count(*) from public.portal_workspaces));`);
 if(used.accounts||used.workspaces)fail(`대상 서버에 이미 계정 ${used.accounts}개, 작업공간 ${used.workspaces}개가 있습니다. 빈 새 프로젝트에만 복원합니다.`);
 const include="'"+path.resolve(dir,'data.sql').replace(/\\/g,'/').replace(/'/g,"''")+"'";
 const checks=Object.entries(m.rows).map(([t,n])=>` if (select count(*) from ${t})<>${Number(n)} then raise exception 'Row count mismatch: ${t}';end if;`).join('\n');
 // One transaction: triggers stay off while loading, and a count mismatch undoes everything.
 run('psql',['-X','-q','-v','ON_ERROR_STOP=1','--single-transaction','-f','-'],s.env,`set session_replication_role=replica;\ntruncate ${portal.join(',')};\n\\i ${include}\ndo $check$begin\n${checks}\nend$check$;\n`);
 console.log('데이터 복원 완료: 표별 행 수가 백업과 같습니다.');await restoreFiles(dir,confirm,m,s);
}
async function restoreFiles(dir,confirm,m,s=settings()){
 confirmed(s,confirm);m??=await verify(dir);
 if(m.files.length){
  const r=await storage(s,'GET','bucket/'+BUCKET);
  if(r.ok){if((await r.json()).public!==false)fail('첨부 파일 저장소가 비공개가 아닙니다. 설정을 확인하세요.');}
  else{const made=await storage(s,'POST','bucket',JSON.stringify({id:BUCKET,name:BUCKET,public:false,file_size_limit:104857600,allowed_mime_types:['application/octet-stream']}),{'Content-Type':'application/json'});if(!made.ok)fail('첨부 파일 저장소를 만들지 못했습니다('+made.status+').');}
  for(const f of m.files){
   const r=await storage(s,'POST',`object/${BUCKET}/${encoded(f.name)}`,readFileSync(path.join(dir,'files',f.name)),{'Content-Type':'application/octet-stream','x-upsert':'true'});
   if(!r.ok)fail(`첨부 파일을 올리지 못했습니다(${r.status}): ${f.name}\n데이터는 복원됐습니다. restore-files로 첨부만 다시 실행하세요.`);
   await download(s,f.name);
  }
 }
 console.log(`첨부 파일 복원 완료: ${m.files.length}개`);
}
const [command,...rest]=process.argv.slice(2),option=name=>{const i=rest.indexOf(name);return i<0?undefined:rest[i+1];},folder=rest[0]?.startsWith('--')?undefined:rest[0];
try{
 if(command==='backup'&&option('--out'))await backup(option('--out'));
 else if(command==='verify'&&folder)await verify(folder);
 else if(command==='restore'&&folder)await restore(folder,option('--confirm'));
 else if(command==='restore-files'&&folder)await restoreFiles(folder,option('--confirm'));
 else fail('사용법: backup --out <폴더> | verify <백업 폴더> | restore <백업 폴더> --confirm <대상 주소> | restore-files <백업 폴더> --confirm <대상 주소>');
}catch(error){console.error('실패: '+error.message);process.exitCode=1;}
