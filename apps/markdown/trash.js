/* Trash dialog. Deleted items travel with the workspace, so they follow the selected storage and backups. */
'use strict';
function trashBlocked(){return APP.loading||APP.externalDraft||ST.busy||Boolean(window.PortalShareSession);}
function addTrash(entry){APP.trash=TrashModel.prune([entry,...APP.trash]);renderTrashCount();}
function renderTrashCount(){const n=APP.trash.length;$('#trashCount').textContent=n?String(n):'';$('#openTrash').setAttribute('aria-label',n?'휴지통 · '+n+'개':'휴지통');}
function trashPlace(entry){return entry.path.length?entry.path.map(p=>p.name).join(' / '):'내 문서';}
function renderTrash(){
 renderTrashCount();$('#trashError').textContent='';$('#emptyTrash').disabled=!APP.trash.length;
 $('#trashRows').replaceChildren(...APP.trash.map(entry=>{
  const document_=entry.kind==='document',name=document_?entry.document.title:entry.folders[0].name,row=el('section','trash-row'),info=el('div','trash-info'),actions=el('div','trash-actions');row.dataset.trashId=entry.id;
  info.append(el('strong','',name),el('small','',(document_?'문서 · '+entry.document.content.length.toLocaleString()+'자':'폴더 '+entry.folders.length+'개 · 옮겨진 문서 '+Object.keys(entry.documents).length+'개')+' · 원래 위치 '+trashPlace(entry)),el('small','',new Date(entry.deletedAt).toLocaleString('ko-KR')+' 삭제 · '+TrashModel.daysLeft(entry)+'일 남음'));
  if(document_){const details=el('details'),text=entry.document.content;details.append(el('summary','','내용 보기'),el('pre','',text.slice(0,3000)+(text.length>3000?'\n…':'')||'(빈 문서)'));info.append(details);}
  const restore=el('button','','복원'),remove=el('button','','완전히 삭제');restore.type=remove.type='button';restore.setAttribute('aria-label',name+' 복원');remove.setAttribute('aria-label',name+' 완전히 삭제');
  restore.onclick=()=>restoreTrash(entry.id);remove.onclick=()=>{if(trashBlocked()||!confirm('“'+name+'” 항목을 완전히 삭제할까요? 이 작업은 되돌릴 수 없습니다.'))return;APP.trash=APP.trash.filter(x=>x.id!==entry.id);changed(false);renderTrash();};
  actions.append(restore,remove);row.append(info,actions);return row;
 }));
 if(!APP.trash.length)$('#trashRows').append(el('p','empty-list','휴지통이 비어 있습니다.'));
}
function restoreTrash(id){
 try{
  if(trashBlocked())throw Error('작업이 끝난 뒤 다시 복원해 주세요.');
  const entry=APP.trash.find(x=>x.id===id);if(!entry)throw Error('휴지통에서 항목을 찾지 못했습니다.');
  const next=TrashModel.restore(entry,{folders:APP.folders,documents:APP.documents},()=>crypto.randomUUID()),trash=APP.trash.filter(x=>x.id!==id);
  // Check limits (500 documents, 200 folders, 100MB) before touching the current work.
  EditorCore.validate(TrashModel.attach({...captureWorkspace(),folders:next.folders,documents:next.documents},trash));
  if(typeof flushSourcePreview==='function')flushSourcePreview();
  APP.folders=next.folders;APP.documents=next.documents;APP.trash=trash;
  if(next.type==='document')selectDocument(next.id);else{TREE.collapsed.delete(next.id);APP.selectedFolderId=next.id;TREE.selected={type:'folder',id:next.id};persistTreeUI();}
  changed(false);renderTrash();toast((next.type==='document'?'문서를':'폴더를')+' 복원했습니다.');
 }catch(error){$('#trashError').textContent=error.message;}
}
$('#openTrash').onclick=()=>{if(APP.loading||window.PortalShareSession)return;const kept=TrashModel.prune(APP.trash);if(kept.length!==APP.trash.length&&!trashBlocked()){APP.trash=kept;changed(false);}renderTrash();$('#trashDialog').showModal();};
$('#emptyTrash').onclick=()=>{if(trashBlocked()||!APP.trash.length||!confirm('휴지통의 '+APP.trash.length+'개 항목을 완전히 삭제할까요? 이 작업은 되돌릴 수 없습니다.'))return;APP.trash=[];changed(false);renderTrash();};
