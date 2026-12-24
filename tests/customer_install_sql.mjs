// Empty-server installation as one transaction, the read-only status check and the first administrator.
import {spawnSync} from 'node:child_process';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';import {generate} from '../scripts/build_install_check.mjs';
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
const read=f=>readFileSync(f,'utf8'),check=read('customer-kit/install-check.sql'),stub=read('tests/supabase_stub.sql');
assert.equal(check,await generate(),'run node scripts/build_install_check.mjs');
const steps=JSON.parse(read('customer-kit/install-order.json')).steps.map(s=>s.file),catalog=JSON.parse(/^SQL=(\[.*\])$/m.exec(read('scripts/spec_catalog.py'))[1].replaceAll("'",'"'));
assert.deepEqual(steps,catalog.filter(f=>f!=='portal-workspaces-100mb.sql'),'the kit and the table definition must cover the same SQL (100mb is an upgrade already included in step 1)');
const made=spawnSync('python3',['scripts/build_customer_kit.py','--install-sql'],{encoding:'utf8'});assert.equal(made.status,0,made.stderr);
assert.equal((made.stdout.match(/^begin;$/gm)||[]).length,1);assert.equal((made.stdout.match(/^commit;$/gm)||[]).length,1);
const install=made.stdout.replace(/^create extension if not exists pg_cron.*\n/m,'');assert.notEqual(install,made.stdout);
// Hosted projects may grant new public objects to browser roles by default; the result must be the same.
const defaults="alter default privileges in schema public grant all on tables to anon,authenticated,service_role;alter default privileges in schema public grant all on functions to anon,authenticated,service_role;";
for(const extra of ['',defaults]){
 const db=new PGlite();await db.exec(stub+extra);const status=async()=>(await db.query(check)).rows.map(r=>[r['구분'],r['항목'],r['상태'],r['조치']]);
 const empty=await status();assert.match(empty[0][2],/^확인 필요 \d+건$/);assert.ok(empty.some(r=>r[2]==='없음'&&r[3].startsWith('01-workspaces')));
 // A failure in the last step leaves nothing behind.
 await assert.rejects(()=>db.exec(install.replace(/\ncommit;\s*$/,"\nselect 1/0;\ncommit;")),/division by zero/);await db.exec('rollback');
 assert.equal((await db.query("select count(*)::int n from pg_namespace where nspname like 'portal%'")).rows[0].n,0);
 await db.exec(install);const good=await status();assert.equal(good.length,1,JSON.stringify(good.slice(0,5)));assert.equal(good[0][2],'정상');
 await assert.rejects(()=>db.exec(install),/이미 포털이 설치된 서버/);await db.exec('rollback');assert.equal((await status())[0][2],'정상');
 // Each kind of drift is named together with the step that fixes it.
 await db.exec("drop function public.portal_item_versions(text,jsonb);grant select on public.portal_workspaces to anon;alter table public.portal_ws_tags disable row level security;create or replace function public.portal_can_access(p_app text,p_action text) returns boolean language sql stable security definer as 'select true';drop trigger pm_sync_properties on public.portal_pm_tasks;delete from cron.job;");
 const bad=await status(),has=(name,state,step)=>assert.ok(bad.some(r=>r[1].includes(name)&&r[2]===state&&r[3].includes(step)),name+' '+JSON.stringify(bad));
 has('portal_item_versions','없음','11-item-versions');has('anon select public.portal_workspaces','허용하면 안 되는 권한','revoke');has('portal_ws_tags','내용 다름','09-content');has('portal_can_access','내용 다름','02-admin');has('pm_sync_properties','없음','08-projects-consistency');has('portal-log-retention','없음','06-log-retention');
 await db.close();
}
const db=new PGlite();await db.exec(stub+install);const admin=read('customer-kit/first-admin.sql'),as=email=>admin.replace("v_email text := 'admin@example.com'",`v_email text := '${email}'`);
await assert.rejects(()=>db.exec(admin),/실제 주소로 바꾼 뒤/);await assert.rejects(()=>db.exec(as('kim@example.test')),/계정이 없습니다/);
const id='11111111-1111-4111-8111-111111111111';await db.query("insert into auth.users(id,email) values($1,'kim@example.test'),('22222222-2222-4222-8222-222222222222','lee@example.test')",[id]);
await db.exec(as('Kim@Example.test'));await assert.rejects(()=>db.exec(as('lee@example.test')),/이미 시스템 관리자가 있습니다/);
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');const context=(await db.query('select public.portal_auth_context() x')).rows[0].x;
assert.equal(context.isAdmin,true);assert.ok(context.permissions.includes('app.markdown.write'));assert.ok((await db.query("select public.portal_admin_read('users') x")).rows[0].x);
await db.close();console.log('PASS atomic install on empty servers, repeat refusal, drift report by step, browser role grants and one-time first administrator');
