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
})().catch(e=>{console.error(e);process.exit(1);});
