'use strict';
const assert=require('node:assert/strict'),T=require('../apps/markdown/trash-model.js'),W=require('../apps/markdown/workspace-merge.js'),C=require('../apps/markdown/storage-compare.js'),E=require('../apps/markdown/editor-core.js');
let n=0;const id=()=>'new-'+(++n),at=new Date('2026-12-20T00:00:00Z'),now=at.getTime(),stamp={createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-02T00:00:00Z'};
const folder=(i,name,parentId='')=>({id:i,name,parentId,...stamp}),doc=(i,folderId='',content='body '+i)=>({id:i,title:'T '+i,content,folderId,tags:['a'],pageComments:[{id:'c',date:'d',text:'note'}],editorOptions:{directEdit:false},...stamp});
const folders=[folder('a','A'),folder('b','B','a'),folder('c','C','b')],documents=[doc('d1','c'),doc('d2','b'),doc('d3')];
// Document: same id, folder, comments and view options come back.
let e=T.documentEntry(documents[0],folders,'t1',at);assert.deepEqual(e.path.map(p=>p.name),['A','B','C']);
let r=T.restore(e,{folders,documents:documents.slice(1)},id);assert.deepEqual(r.documents.at(-1),documents[0]);assert.equal(r.folders.length,3);
r=T.restore(e,{folders:[],documents:[documents[2]]},id);assert.deepEqual(r.folders.map(f=>[f.name,f.parentId]),[['A',''],['B','a'],['C','b']]);assert.equal(r.documents.at(-1).folderId,'c');
r=T.restore(e,{folders:[folder('x','A')],documents:[]},id);assert.equal(r.folders.find(f=>f.name==='B').parentId,'x');
r=T.restore(e,{folders,documents},id);assert.equal(r.documents.length,4);assert.equal(r.documents[3].id,'new-1');assert.match(r.documents[3].title,/복원본/);
// Folder: structure returns, documents moved elsewhere since then stay where the user put them.
e=T.folderEntry('b',folders,documents,'t2',at);assert.deepEqual(e.folders.map(f=>f.id),['b','c']);assert.deepEqual(e.documents,{d1:'c',d2:'b'});
const moved=[{...documents[0],folderId:'a'},{...documents[1],folderId:''},documents[2]];
r=T.restore(e,{folders:[folders[0]],documents:moved},id);assert.deepEqual(r.folders.map(f=>f.id),['a','b','c']);assert.deepEqual(r.documents.map(d=>d.folderId),['c','','']);
r=T.restore(e,{folders:[folders[0],folder('z','B','a')],documents:moved},id);assert.equal(r.folders.find(f=>f.id==='c').parentId,'z');assert.equal(r.id,'z');
E.validate({format:'md-editor-workspace',version:1,documents:r.documents,folders:r.folders,activeId:'d1'});
// Limits and damaged entries.
const entry=(i,days,content='x')=>T.documentEntry(doc(i,'',content),[],'t-'+i,new Date(now-days*86400000));
assert.deepEqual(T.prune([entry('old',30),entry('new',1),entry('mid',29)],now).map(x=>x.id),['t-new','t-mid']);
assert.equal(T.prune(Array.from({length:120},(_,i)=>entry('n'+i,0)),now).length,100);
assert.equal(T.prune(Array.from({length:6},(_,i)=>entry('big'+i,0,'x'.repeat(5*1024*1024))),now).length,3);
assert.equal(T.clean([null,{},{id:'x',deletedAt:'bad'},entry('ok',0)]).length,1);assert.deepEqual(T.clean('no'),[]);assert.throws(()=>T.restore({id:'x'},{folders:[],documents:[]},id),/손상/);
assert.equal(T.daysLeft(entry('q',29),now),1);
// Merge: an emptied entry stays removed when the base is known, both sides are kept otherwise.
const live=x=>x.map(y=>({...y,deletedAt:new Date().toISOString()})),[p,q,s]=live([entry('p',0),entry('q',0),entry('s',0)]);
assert.deepEqual(T.merge([p],[p,q],[{id:q.id}]).map(x=>x.id),[p.id]);assert.deepEqual(T.merge([p],[q,s],[]).map(x=>x.id).sort(),[p.id,q.id,s.id]);
assert.deepEqual(T.merge([p],[],null,[p.document]),[]);assert.equal(T.merge([p],[],null,[{...p.document,content:'other'}]).length,1);
const ws=(trash,docs=[documents[2]])=>T.attach({format:'md-editor-workspace',version:1,documents:docs,folders:[],activeId:'d3'},trash);
assert.ok(!('trash' in ws([])));assert.ok(!('trash' in W.merge(ws([]),ws([]),ws([])).workspace));
assert.deepEqual(W.merge(ws([]),ws([p]),ws([q])).workspace.trash.map(x=>x.id).sort(),[p.id,q.id]);
assert.deepEqual(C.merge(ws([p]),ws([q]),{},id).trash.map(x=>x.id).sort(),[p.id,q.id]);
// Deleting here while the other side is unchanged keeps the deletion and its trash entry.
const m=W.merge(ws([],documents.map(d=>({...d,folderId:''}))),ws([T.documentEntry(documents[1],[],'t9')],[{...documents[0],folderId:''},documents[2]]),ws([],documents.map(d=>({...d,folderId:''})))).workspace;assert.deepEqual(m.documents.map(d=>d.id),['d1','d3']);assert.equal(m.trash.length,1);
console.log('PASS trash entries, restore placement, id reuse, limits, damaged entries and storage merge');
