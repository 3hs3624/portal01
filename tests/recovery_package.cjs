// Recovery package contract: integrity, account, app, version, size and payload checks reject before any restore.
'use strict';
const assert=require('assert');
const RP=require('../recovery-package.js');
const workspace={format:'md-editor-workspace',version:3,activeId:'d1',folders:[{id:'f1',name:'보고서'}],documents:[{id:'d1',title:'첫 문서',content:'# 본문',folderId:'f1',tags:['a']},{id:'d2',title:'둘째',content:'내용'}]};
const opts={app:'markdown',workspaceFormat:'md-editor-workspace',userId:'user-1',validate:w=>{if(!Array.isArray(w.documents))throw Error('documents missing');}};
async function rejects(text,code,extra={}){await assert.rejects(RP.verify(text,{...opts,...extra}),e=>{assert.strictEqual(e.code,code,e.message);assert.ok(/바꾸지 않았|로그인한 뒤|형식이 올바르지/.test(e.message),e.message);return true;});}
(async()=>{
 const pkg=await RP.build(workspace,{...opts,summary:{count:2}});
 assert.strictEqual(pkg.format,RP.FORMAT);assert.strictEqual(pkg.version,1);assert.match(pkg.checksum,/^sha256:[0-9a-f]{64}$/);
 assert.ok(!JSON.stringify(pkg).includes('user-1'),'raw account id must not be stored');
 const text=JSON.stringify(pkg,null,2),ok=await RP.verify(text,opts);
 assert.deepStrictEqual(ok.workspace,workspace);assert.strictEqual(ok.account,'matched');
 // Same file restores for the same account in a fresh environment, regardless of formatting.
 assert.deepStrictEqual((await RP.verify(JSON.stringify(pkg),opts)).workspace,workspace);
 const edit=f=>{const p=JSON.parse(text);f(p);return JSON.stringify(p);};
 await rejects('{"format":"portal-recovery-package",','corrupt');
 await rejects(JSON.stringify(workspace),'format');
 await rejects(edit(p=>{p.workspace.documents[0].content='변조';}),'checksum');
 await rejects(edit(p=>{p.workspace.documents.pop();}),'checksum');
 await rejects(edit(p=>{p.version=2;}),'version');
 await rejects(edit(p=>{p.version='1';}),'corrupt');
 await rejects(edit(p=>{p.app='insight';}),'app');
 await rejects(edit(p=>{delete p.workspace;}),'corrupt');
 await rejects(text,'account',{userId:'user-2'});
 await rejects(text,'account',{userId:null});
 await rejects(text,'size',{maxBytes:100});
 const broken=await RP.build({format:'md-editor-workspace'},opts);
 await rejects(JSON.stringify(broken),'invalid');
 // A package made without an account (standalone use) stays restorable but reports no account match.
 const anonymous=await RP.build(workspace,{...opts,userId:null});
 assert.strictEqual((await RP.verify(JSON.stringify(anonymous),opts)).account,'none');
 // Blob-like input with size/text, as from a file picker.
 const file={size:Buffer.byteLength(text),text:async()=>text};
 assert.deepStrictEqual((await RP.verify(file,opts)).workspace,workspace);
 await rejects({size:RP.MAX_BYTES+1,text:async()=>text},'size');
 // Export refuses a file that verify() would reject; a 100MiB workspace still fits the file limit.
 assert.ok(RP.MAX_BYTES>100*1024*1024);
 assert.throws(()=>RP.serialize(pkg,100),e=>e.code==='size');
 const big=await RP.build({...workspace,documents:[{id:'big',title:'큰 문서',content:'x'.repeat(100*1024*1024-200)}]},opts),bigText=RP.serialize(big);
 assert.ok(Buffer.byteLength(bigText)>100*1024*1024);
 assert.strictEqual((await RP.verify(bigText,{...opts,validate:null})).workspace.documents[0].id,'big');
 console.log('PASS recovery package build/verify, account tag, checksum/version/app/size/payload rejection');
 // External automatic backup policy: off by default, interval due, keep-count pruning limited to its own files.
 assert.deepStrictEqual(RP.autoSettings(),{enabled:false,interval:'daily',keep:7});
 assert.deepStrictEqual(RP.autoSettings({enabled:'yes',interval:'hourly',keep:999}),{enabled:false,interval:'daily',keep:7});
 const now=Date.parse('2026-12-15T09:00:00Z'),on={enabled:true,interval:'daily',keep:3};
 assert.strictEqual(RP.autoDue({enabled:false},null,now),false);
 assert.strictEqual(RP.autoDue(on,null,now),true);
 assert.strictEqual(RP.autoDue(on,{ok:true,at:'2026-12-14T10:00:00Z'},now),false);
 assert.strictEqual(RP.autoDue(on,{ok:true,at:'2026-12-14T09:00:00Z'},now),true);
 assert.strictEqual(RP.autoDue({...on,interval:'weekly'},{ok:true,at:'2026-12-10T09:00:00Z'},now),false);
 assert.strictEqual(RP.autoDue(on,{ok:false,at:'2026-12-15T08:59:00Z'},now),true,'a failure never postpones the next attempt');
 assert.strictEqual(RP.autoNext(on,{ok:true,at:'2026-12-14T10:00:00Z'}),'2026-12-15T10:00:00.000Z');
 const mine=await RP.accountTag('user-a'),theirs=await RP.accountTag('user-b'),a=mine.slice(0,12),b=theirs.slice(0,12);
 assert.strictEqual(RP.autoFileName('markdown',new Date('2026-12-15T09:08:07.123Z'),mine),'portal-markdown-'+a+'-auto-recovery-20261215-090807Z.json');
 assert.strictEqual(RP.autoFileName('markdown',new Date('2026-12-15T09:08:07.123Z')),'portal-markdown-local-auto-recovery-20261215-090807Z.json');
 const f=(acct,stamp,app='markdown')=>'portal-'+app+'-'+acct+'-auto-recovery-'+stamp+'Z.json';
 const names=['notes.txt',f(a,'20261210-000000'),f(a,'20261215-000000'),f(a,'20261201-000000','insight'),f(a,'20261212-000000'),f(a,'20261211-000000'),'portal-markdown-'+a+'-auto-recovery-bad.json','write-studio-recovery-2026.json',f(b,'20261101-000000'),f(b,'20261102-000000'),f(b,'20261103-000000'),f(b,'20261104-000000')];
 assert.deepStrictEqual(RP.autoPrune(names,'markdown',3,mine),[f(a,'20261210-000000')]);
 assert.deepStrictEqual(RP.autoPrune(names,'markdown',3,theirs),[f(b,'20261101-000000')],'another account sharing the folder keeps its own retention set');
 assert.deepStrictEqual(RP.autoPrune(names,'insight',3,mine),[]);
 console.log('PASS external automatic backup policy: default off, interval due/next, own-file and own-account-only pruning');
})().catch(e=>{console.error(e);process.exit(1);});
