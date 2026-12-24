"""Trash: delete, reload, preview, restore, folder structure, limits, permanent delete and shared isolation."""
from threading import Thread
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from write_studio_blocks import StudioHandler,chromium_executable

SETUP='''()=>{const t='2026-12-01T00:00:00Z',f=(id,name,parentId)=>({id,name,parentId,createdAt:t,updatedAt:t});APP.folders=[f('a','업무',''),f('b','회의록','a')];
 const d=(id,title,folderId,content)=>({...newRecord(title,content),id,folderId,updatedAt:t});
 APP.documents=[{...d('d1','주간 회의','b','회의 본문 <img src=x onerror=window.hacked=1>'),tags:['회의'],pageComments:[{id:'c1',date:t,text:'댓글'}]},d('d2','남는 문서','','다른 본문')];selectDocument('d1');changed(false);}'''

def run(base):
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage']);c=b.new_context(viewport={'width':1500,'height':1000});page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  c.route('**/trash-host',lambda r:r.fulfill(content_type='text/html',body='<meta charset=utf-8><script>window.__portalAuthenticated=true;window.PortalUserId="trash-test"</script><iframe src="/portal01/apps/markdown/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'))
  def ready():
   f=page.frame_locator('iframe');f.locator('.block-editor-content').wait_for();fr=page.frames[1];fr.wait_for_function('()=>Boolean(!APP.loading&&ST.ready)');return f,fr
  def answer(accept,seen=None):
   def handle(d):
    if seen is not None:seen.append(d.message)
    d.accept() if accept else d.dismiss()
   page.once('dialog',handle)
  page.goto(base+'/trash-host');f,fr=ready();assert 'trash' not in fr.evaluate('captureWorkspace()');fr.evaluate(SETUP);original=fr.evaluate("APP.documents.find(d=>d.id==='d1')")
  expect(f.locator('#trashCount')).to_have_text('')
  # Cancel keeps the document; confirming moves it and leaves the next document's modified time alone.
  answer(False);f.locator('#deleteDoc').click();assert fr.evaluate('APP.documents.length')==2 and fr.evaluate('APP.trash.length')==0
  seen=[];answer(True,seen);f.locator('#deleteDoc').click();assert '휴지통' in seen[0] and '30일' in seen[0]
  expect(f.locator('#trashCount')).to_have_text('1');expect(f.locator('#docTitle')).to_have_value('남는 문서');assert fr.evaluate("currentDoc().updatedAt")=='2026-12-01T00:00:00Z'
  # Removing the folder keeps documents and records the structure.
  f.locator('.folder-select[data-folder-id=a]').click();answer(True);f.locator('#deleteTreeItem').click();expect(f.locator('#trashCount')).to_have_text('2');assert fr.evaluate('APP.folders.length')==0
  fr.wait_for_function('()=>Boolean(!ST.dirty&&!ST.saving)');page.reload();f,fr=ready();expect(f.locator('#trashCount')).to_have_text('2')
  stored=fr.evaluate("storageAPI('load',{id:activeStorage().id})")['workspace'];assert len(stored['trash'])==2 and len(stored['documents'])==1
  print('PASS delete to trash, cancel, folder structure, saved workspace and reload',flush=True)
  f.locator('#openTrash').click();dialog=f.locator('#trashDialog');expect(dialog).to_be_visible();expect(dialog.locator('.trash-row')).to_have_count(2);row=dialog.locator('.trash-row').filter(has_text='주간 회의');expect(row).to_contain_text('업무 / 회의록');expect(row).to_contain_text('30일 남음')
  row.locator('summary').click();expect(row.locator('pre')).to_contain_text('<img src=x');assert not fr.evaluate('Boolean(window.hacked)')
  dialog.get_by_role('button',name='주간 회의 복원',exact=True).click();expect(dialog.locator('.trash-row')).to_have_count(1);restored=fr.evaluate("APP.documents.find(d=>d.id==='d1')");assert restored==original,(restored,original)
  assert fr.evaluate("folderPath('b')")=='업무 / 회의록';expect(f.locator('#docTitle')).to_have_value('주간 회의')
  dialog.get_by_role('button',name='업무 복원',exact=True).click();expect(dialog.locator('.trash-row')).to_have_count(0);expect(dialog).to_contain_text('비어 있습니다');assert fr.evaluate('APP.folders.length')==2
  print('PASS safe preview, document restore with comments/tags/folder and folder restore',flush=True)
  # A failing restore leaves the work and the trash untouched.
  dialog.get_by_role('button',name='닫기',exact=True).click();answer(True);f.locator('#deleteDoc').click();fr.evaluate("()=>{window.keep=APP.documents;APP.documents=Array.from({length:500},(_,i)=>({...newRecord('D'+i),id:'x'+i}));APP.activeId='x0'}")
  f.locator('#openTrash').click();dialog.get_by_role('button',name='주간 회의 복원',exact=True).click();expect(f.locator('#trashError')).to_contain_text('문서 수');assert fr.evaluate('APP.documents.length')==500 and fr.evaluate('APP.trash.length')==1
  fr.evaluate("()=>{APP.documents=window.keep;selectDocument(APP.documents[0].id)}")
  answer(False);dialog.get_by_role('button',name='주간 회의 완전히 삭제',exact=True).click();expect(dialog.locator('.trash-row')).to_have_count(1)
  answer(True);dialog.get_by_role('button',name='주간 회의 완전히 삭제',exact=True).click();expect(dialog.locator('.trash-row')).to_have_count(0);expect(dialog.locator('#emptyTrash')).to_be_disabled()
  # The last document can also be restored; expired entries leave when the trash opens.
  dialog.get_by_role('button',name='닫기',exact=True).click();answer(True);f.locator('#deleteDoc').click();assert fr.evaluate('APP.documents.length')==1 and fr.evaluate('currentDoc().title')=='제목 없는 문서'
  fr.evaluate("()=>{const e=structuredClone(APP.trash[0]);e.id='old';e.deletedAt=new Date(Date.now()-31*86400000).toISOString();APP.trash.push(e)}");f.locator('#openTrash').click();expect(dialog.locator('.trash-row')).to_have_count(1)
  dialog.locator('#emptyTrash').scroll_into_view_if_needed();answer(True);dialog.locator('#emptyTrash').click();expect(dialog.locator('.trash-row')).to_have_count(0);fr.wait_for_function('()=>Boolean(!ST.dirty&&!ST.saving)');assert 'trash' not in fr.evaluate("storageAPI('load',{id:activeStorage().id})")['workspace']
  page.set_viewport_size({'width':390,'height':800});assert dialog.evaluate('d=>d.scrollWidth<=d.clientWidth+1')
  assert not errors,errors;print('PASS refused restore, permanent delete, expiry, emptying and narrow layout',flush=True);b.close()
if __name__=='__main__':
 s=ThreadingHTTPServer(('127.0.0.1',0),StudioHandler);Thread(target=s.serve_forever,daemon=True).start()
 try:run('http://127.0.0.1:'+str(s.server_port))
 finally:s.shutdown()
