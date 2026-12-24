#!/usr/bin/env node
/* Generate customer-kit/install-check.sql by installing every step into an isolated PostgreSQL engine.
   PGLITE_MODULE=<file URL> node scripts/build_install_check.mjs [--check] */
import {readFileSync,writeFileSync} from 'node:fs';import {fileURLToPath} from 'node:url';import path from 'node:path';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),OUT=path.join(ROOT,'customer-kit/install-check.sql');
const read=name=>readFileSync(path.join(ROOT,name),'utf8');
const withoutCron=sql=>sql.replace(/^create extension if not exists pg_cron.*\n/m,'');
// One row per object the portal needs. The same query runs on the generator and on the customer's server.
const SNAPSHOT=`with scope as (
  select oid,nspname from pg_namespace where nspname in('public','portal_private','portal_sharing','portal_metadata')
 ), tables as (
  select c.oid,s.nspname||'.'||c.relname as name,c.relrowsecurity as rls from pg_class c join scope s on s.oid=c.relnamespace
  where c.relkind='r' and (s.nspname<>'public' or c.relname like 'portal\\_%')
 ), functions as (
  select p.oid,s.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as name,p.prosrc,p.prosecdef from pg_proc p join scope s on s.oid=p.pronamespace
  where s.nspname<>'public' or p.proname like 'portal\\_%'
 ), roles as (select rolname from pg_roles where rolname in('anon','authenticated','service_role'))
 select '테이블' as kind,t.name,(select string_agg(a.attname||' '||format_type(a.atttypid,a.atttypmod),', ' order by a.attname) from pg_attribute a where a.attrelid=t.oid and a.attnum>0 and not a.attisdropped)||case when t.rls then ' +RLS' else ' -RLS' end as value from tables t
 union all select '함수',f.name,md5(replace(f.prosrc,chr(13),''))||case when f.prosecdef then ' definer' else ' invoker' end from functions f
 union all select '정책',t.name||' / '||p.polname,p.polcmd::text from pg_policy p join tables t on t.oid=p.polrelid
 union all select '정책','storage.objects / '||p.polname,p.polcmd::text from pg_policy p where p.polrelid=to_regclass('storage.objects') and p.polname like 'portal\\_%'
 union all select '트리거',t.name||' / '||g.tgname,g.tgenabled::text from pg_trigger g join tables t on t.oid=g.tgrelid where not g.tgisinternal
 union all select '권한',r.rolname||' '||v||' '||t.name,'' from tables t cross join roles r cross join unnest(array['select','insert','update','delete']) v where has_table_privilege(r.rolname,t.oid,v) and has_schema_privilege(r.rolname,split_part(t.name,'.',1),'usage')
 union all select '권한',r.rolname||' execute '||f.name,'' from functions f cross join roles r where has_function_privilege(r.rolname,f.oid,'execute') and has_schema_privilege(r.rolname,split_part(f.name,'.',1),'usage')`;

export async function generate(){
 const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
 const db=new PGlite();await db.exec(read('tests/supabase_stub.sql'));
 const steps=JSON.parse(read('customer-kit/install-order.json')).steps,found=new Map();
 for(const step of steps){
  await db.exec(withoutCron(read(step.file)));
  const rows=(await db.query(SNAPSHOT)).rows,keys=new Set();
  for(const r of rows){const key=r.kind+'|'+r.name;keys.add(key);if(found.get(key)?.value!==r.value)found.set(key,{...r,step:step.id});}
  for(const key of [...found.keys()])if(!keys.has(key))found.delete(key);
 }
 await db.close();
 const expected=[...found.values()].map(r=>[r.kind,r.name,r.value,r.step]).sort((a,b)=>a[3]<b[3]?-1:a[3]>b[3]?1:a[0]+a[1]<b[0]+b[1]?-1:1);
 if(expected.some(r=>r.join('').includes('$expected$')))throw Error('Quote collision');
 return `-- 포털 데이터베이스 설치 상태 확인. 읽기 전용이며 데이터를 바꾸지 않습니다. SQL Editor에서 postgres 권한으로 실행합니다.
-- 첫 줄이 '정상'이면 끝입니다. 문제가 있으면 '조치'에 적힌 단계의 SQL을 확인하세요.
-- 자동 생성 파일: node scripts/build_install_check.mjs
with expected as (
 select x->>0 as kind,x->>1 as name,x->>2 as value,x->>3 as step from jsonb_array_elements($expected$[
${expected.map(r=>JSON.stringify(r)).join(',\n')}
]$expected$::jsonb) x
), actual as (
 ${SNAPSHOT}
), problems as (
 select e.kind,e.name,case when a.name is null then '없음' else '내용 다름' end as status,e.step||' 단계 SQL 확인' as action from expected e left join actual a on a.kind=e.kind and a.name=e.name where a.name is null or a.value<>e.value
 union all select a.kind,a.name,'허용하면 안 되는 권한','해당 권한 회수(revoke) 후 다시 확인' from actual a where a.kind='권한' and a.name not like 'service\\_role %' and not exists(select 1 from expected e where e.kind=a.kind and e.name=a.name)
 union all select '예약 작업','portal-log-retention','없음','06-log-retention 단계 SQL 확인 (Integrations > Cron)' where case when to_regclass('cron.job') is null then true
  else (xpath('//n/text()',query_to_xml('select count(*) as n from cron.job where jobname=''portal-log-retention'' and active',false,false,'')))[1]::text='0' end
)
select "구분","항목","상태","조치" from (
 select 0 as o,'요약' as "구분",(select count(*) from expected)+1||'개 항목 확인' as "항목",case when exists(select 1 from problems) then '확인 필요 '||(select count(*) from problems)||'건' else '정상' end as "상태",'' as "조치"
 union all select 1,kind,name,status,action from problems
) r order by o,"조치","구분","항목";
`;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const text=await generate();
 if(process.argv.includes('--check')){if(readFileSync(OUT,'utf8')!==text){console.error('customer-kit/install-check.sql이 SQL 원본과 다릅니다. node scripts/build_install_check.mjs로 다시 만드세요.');process.exit(1);}console.log('Install check is current');}
 else{writeFileSync(OUT,text);console.log('Wrote '+path.relative(ROOT,OUT));}
}
