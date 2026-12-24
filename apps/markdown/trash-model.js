/* Trash rules for deleted documents and folders. Pure functions shared by the UI, storage merge and tests. */
(function(root){
 'use strict';
 const KEEP_DAYS=30,MAX_ITEMS=100,MAX_BYTES=20*1024*1024,DAY=86400000;
 const clone=v=>JSON.parse(JSON.stringify(v)),bytes=v=>new TextEncoder().encode(JSON.stringify(v)).length;
 const folderModel=()=>typeof module!=='undefined'&&module.exports?require('./folder-model.js'):root.FolderModel;
 function valid(x){
  if(!x||typeof x!=='object'||typeof x.id!=='string'||!x.id||!Number.isFinite(Date.parse(x.deletedAt))||!Array.isArray(x.path)||x.path.some(p=>!p||typeof p.id!=='string'||typeof p.name!=='string'))return false;
  if(x.kind==='document')return Boolean(x.document&&typeof x.document.id==='string'&&typeof x.document.title==='string'&&typeof x.document.content==='string');
  return x.kind==='folder'&&Array.isArray(x.folders)&&x.folders.length>0&&x.folders.every(f=>f&&typeof f.id==='string'&&typeof f.name==='string')&&Boolean(x.documents)&&typeof x.documents==='object';
 }
 // A damaged trash entry must never block opening the documents themselves.
 function clean(list){const ids=new Set();return Array.isArray(list)?list.filter(x=>valid(x)&&!ids.has(x.id)&&ids.add(x.id)):[];}
 function prune(list,now=Date.now()){
  const sorted=clean(list).sort((a,b)=>Date.parse(b.deletedAt)-Date.parse(a.deletedAt)),kept=[];let total=0;
  for(const x of sorted){if(now-Date.parse(x.deletedAt)>=KEEP_DAYS*DAY||kept.length>=MAX_ITEMS)break;total+=bytes(x);if(kept.length&&total>MAX_BYTES)break;kept.push(x);}
  return kept;
 }
 function pathOf(folders,id){const by=new Map(folders.map(f=>[f.id,f])),path=[],seen=new Set();while(id&&by.has(id)&&!seen.has(id)){seen.add(id);const f=by.get(id);path.unshift({id:f.id,name:f.name});id=f.parentId||'';}return path;}
 function documentEntry(document,folders,id,now=new Date()){return {id,kind:'document',deletedAt:now.toISOString(),path:pathOf(folders,document.folderId||''),document:clone(document)};}
 function folderEntry(folderId,folders,documents,id,now=new Date()){
  const removing=folderModel().descendants(folders,folderId),by=new Map(folders.map(f=>[f.id,f])),parent=by.get(folderId).parentId||'';
  return {id,kind:'folder',deletedAt:now.toISOString(),path:pathOf(folders,parent),movedTo:parent,folders:[...removing].map(f=>clone(by.get(f))),documents:Object.fromEntries(documents.filter(d=>removing.has(d.folderId)).map(d=>[d.id,d.folderId]))};
 }
 // Reuse a folder that still exists (same id, or same name in the same place); otherwise create it again.
 function placeFolder(folders,record,parentId,now){
  const found=folders.find(f=>f.id===record.id)||folders.find(f=>(f.parentId||'')===parentId&&f.name.trim()===record.name.trim());if(found)return found.id;
  folders.push({createdAt:now,updatedAt:now,...clone(record),parentId});return record.id;
 }
 function placePath(folders,path,now){let start=0,parent='';for(let i=path.length-1;i>=0;i--)if(folders.some(f=>f.id===path[i].id)){parent=path[i].id;start=i+1;break;}for(const p of path.slice(start))parent=placeFolder(folders,p,parent,now);return parent;}
 function restore(entry,state,idFactory){
  if(!valid(entry))throw Error('휴지통 항목이 손상되어 복원할 수 없습니다.');
  const now=new Date().toISOString(),folders=clone(state.folders),documents=clone(state.documents),parent=placePath(folders,entry.path,now);
  if(entry.kind==='document'){
   const d={...clone(entry.document),folderId:parent};if(documents.some(x=>x.id===d.id)){d.id=idFactory();d.title=d.title.slice(0,194)+' (복원본)';}
   documents.push(d);return {folders,documents,type:'document',id:d.id};
  }
  const mapped=new Map();for(const f of entry.folders)mapped.set(f.id,placeFolder(folders,f,mapped.get(f.parentId||'')??parent,now));
  // Documents were kept when the folder was deleted. Put back only those still where the deletion left them.
  for(const d of documents){const from=entry.documents[d.id];if(from&&mapped.has(from)&&(d.folderId||'')===(entry.movedTo||''))d.folderId=mapped.get(from);}
  return {folders,documents,type:'folder',id:mapped.get(entry.folders[0].id)};
 }
 // With a base, an entry one side emptied or restored stays removed; without one, both sides are kept.
 function merge(mine,other,base,documents=[]){
  const a=clean(mine),b=clean(other),x=new Set(a.map(e=>e.id)),y=new Set(b.map(e=>e.id)),known=new Set((base||[]).map(e=>e.id)),alive=new Map(documents.map(d=>[d.id,d]));
  return prune([...a,...b.filter(e=>!x.has(e.id))].filter(e=>x.has(e.id)&&y.has(e.id)||!known.has(e.id)).filter(e=>{const d=e.kind==='document'&&alive.get(e.document.id);return !d||d.title!==e.document.title||d.content!==e.document.content;}));
 }
 const attach=(workspace,trash)=>{const {trash:_,...rest}=workspace;return trash.length?{...rest,trash}:rest;};
 const daysLeft=(entry,now=Date.now())=>Math.max(0,Math.ceil((Date.parse(entry.deletedAt)+KEEP_DAYS*DAY-now)/DAY));
 const api={KEEP_DAYS,MAX_ITEMS,MAX_BYTES,clean,prune,documentEntry,folderEntry,restore,merge,attach,daysLeft};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TrashModel=api;
})(typeof globalThis!=='undefined'?globalThis:this);
