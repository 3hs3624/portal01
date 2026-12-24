// Owner-only version history for shared items: listing, reading, restoring, conflicts and access refusal.
const {PGlite}=await import(process.env.PGLITE_MODULE||'@electric-sql/pglite');
import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const db=new PGlite(),sql=readFileSync('portal-item-versions.sql','utf8');
assert.equal(sql,readFileSync('supabase/migrations/20261224050000_item_versions.sql','utf8'),'migration copy must match');
const fixture=readFileSync('tests/item_sharing_sql.mjs','utf8').match(/await db\.exec\(`([\s\S]*?)`\);/)[1];
await db.exec(fixture);
await assert.rejects(()=>db.exec(sql),/portal_sharing/,'must fail clearly before item sharing exists');await db.exec('rollback');
await db.exec(readFileSync('portal-item-sharing.sql','utf8'));await db.exec(sql);await db.exec(sql);
const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333'];
for(const [i,id]of ids.entries()){await db.query('insert into auth.users values($1,$2,now())',[id,'test'+i+'@example.test']);await db.query('insert into portal_private.profiles values($1,$2,true)',[id,'User '+i]);await db.query('insert into portal_private.test_access values($1,true)',[id]);}
async function auth(id){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated');}
const call=fn=>async(action,args)=>(await db.query(`select public.${fn}($1,$2::jsonb) as x`,[action,JSON.stringify(args)])).rows[0].x;
const share=call('portal_item_share'),versions=call('portal_item_versions');
const doc=(text,title='One')=>({format:'md-editor-workspace',version:1,documents:[{id:'d1',title,content:text}],folders:[],activeId:'d1'});
const text=async id=>(await share('get',{id})).workspace.documents[0].content;
await auth(ids[0]);const item=await share('ensure',{app:'markdown',key:'d1',title:'One',workspace:doc('v0','Zero')}),id=item.id;
assert.deepEqual((await versions('list',{id})).versions,[]);
await share('grant',{id,user:ids[1],permission:'edit'});await share('grant',{id,user:ids[2],permission:'view'});
await auth(ids[1]);let revision=item.revision;
for(const n of [1,2,3,4])revision=(await share('save',{id,revision,workspace:doc('v'+n),title:'One'})).revision;
// An editor or viewer must not read history, including content from before the grant.
for(const actor of [ids[1],ids[2]]){await auth(actor);for(const action of ['list','get','restore'])await assert.rejects(()=>versions(action,{id,version:item.revision,revision}),/unavailable/);}
await auth(ids[0]);const list=await versions('list',{id});
assert.equal(list.revision,revision);assert.equal(list.keep,3);assert.equal(list.canRestore,true);assert.equal(list.versions.length,3);assert.equal(list.versions[0].replacedBy,'User 1');assert.ok(list.versions[0].bytes>0);assert.ok(!('workspace' in list.versions[0]));
const read=async v=>(await versions('get',{id,version:v.revision})).workspace.documents[0].content;
assert.deepEqual(await Promise.all(list.versions.map(read)),['v3','v2','v1']);
await assert.rejects(()=>versions('get',{id,version:item.revision}),/Version not found/);
const oldest=list.versions[2];
await assert.rejects(()=>versions('restore',{id,version:oldest.revision,revision:item.revision}),/changed/);assert.equal(await text(id),'v4');
const restored=await versions('restore',{id,version:oldest.revision,revision,title:'Restored'});assert.equal(await text(id),'v1');assert.notEqual(restored.revision,oldest.revision);assert.equal(restored.title,'Restored');
const after=await versions('list',{id});assert.deepEqual(await Promise.all(after.versions.map(read)),['v4','v3','v2'],'the replaced copy is kept and nothing else is lost');
// A participant still holding the earlier revision cannot overwrite the restored content.
await auth(ids[1]);await assert.rejects(()=>share('save',{id,revision,workspace:doc('stale')}),/changed/);
// Undo the restore.
await auth(ids[0]);await versions('restore',{id,version:after.versions[0].revision,revision:restored.revision});assert.equal(await text(id),'v4');
await assert.rejects(()=>versions('drop',{id}),/Invalid version operation/);await assert.rejects(()=>versions('list',{}),/unavailable/);
// Read-only owners may look but not restore; owners without app access see nothing.
const head=await versions('list',{id});
await db.exec('reset role');await db.query('update portal_private.test_access set can_write=false where id=$1',[ids[0]]);await auth(ids[0]);
assert.equal((await versions('list',{id})).canRestore,false);await assert.rejects(()=>versions('restore',{id,version:head.versions[0].revision,revision:head.revision}),/Write access required/);
await db.exec('reset role');assert.equal((await db.query("select count(*)::int n from portal_private.audit_logs where action='share_restore'")).rows[0].n,2);
await db.query("select set_config('request.jwt.claim.sub','',false)");await db.exec('set role authenticated');await assert.rejects(()=>versions('list',{id}),/Authentication required/);
await db.exec('reset role');await db.exec('set role anon');await assert.rejects(()=>versions('list',{id}),/permission denied/);
await db.exec('reset role');await db.exec('set role authenticated');await assert.rejects(()=>db.query('select * from portal_sharing.shared_versions'),/permission denied/);
console.log('PASS owner-only history, three-copy limit, swap restore, CAS conflict, stale editor refusal, read-only owner, anonymous refusal and rerunnable SQL');await db.close();
