"""Selected storage first: auto first save, CAS auto save after the browser temp copy, pull of remote-only changes, pause on two-sided change, merge resumes, off stops."""
from threading import Thread
from http.server import ThreadingHTTPServer
from pathlib import Path
import os
from playwright.sync_api import sync_playwright,expect
from write_studio_blocks import StudioHandler,chromium_executable

def run(base):
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage']);c=b.new_context(viewport={'width':1300,'height':1100},device_scale_factor=2);page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  c.route('**/auto-sync-host',lambda r:r.fulfill(content_type='text/html',body='<script>window.__portalAuthenticated=true;window.PortalUserId="auto-sync-test"</script><iframe src="/portal01/apps/markdown/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'))
  page.goto(base+'/auto-sync-host');f=page.frame_locator('iframe');f.locator('.block-editor-content').wait_for();fr=page.frames[1];fr.wait_for_function('()=>window.captureWorkspace&&!ST.dirty&&!ST.saving')
  page.evaluate('''()=>{window.__cloud={hasWorkspace:false,revision:null,savedAt:null};window.__writes=0;window.__fail=false;window.PortalCloudAPI={info:async()=>({hasWorkspace:__cloud.hasWorkspace,revision:__cloud.revision,savedAt:__cloud.savedAt}),load:async()=>structuredClone(__cloud),save:async(app,w,rev)=>{if(__fail)throw Error('네트워크 연결 실패');if(rev!==__cloud.revision){const e=Error('저장 내용이 변경되었습니다.');e.conflict=true;throw e}__writes++;__cloud={workspace:structuredClone(w),revision:'r'+__writes,hasWorkspace:true,savedAt:new Date().toISOString()};return {revision:__cloud.revision,savedAt:__cloud.savedAt}}}}''')
  d=f.locator('.studio-storage-dialog');status=d.locator('.portal-cloud-status');action=lambda n:d.locator('[data-storage-action='+n+']');state=d.locator('#portal-storage-auto-state');header=f.locator('#portal-save-status')
  def edit(title):
   f.locator('#docTitle').fill(title);fr.wait_for_function('()=>!ST.dirty&&!ST.saving')
  def cloud_title():return page.evaluate('__cloud.workspace&&__cloud.workspace.documents[0].title')
  f.locator('#portal-cloud-open').click();d.get_by_label('저장소 선택',exact=True).select_option('browser');expect(d.locator('#portal-storage-auto')).to_have_count(0);expect(d.locator('.studio-storage-auto')).to_contain_text('자동 반영하지 않습니다')
  # Empty storage: the first save happens automatically, no button needed.
  d.get_by_label('저장소 선택',exact=True).select_option('supabase');expect(d.locator('#portal-storage-auto')).to_be_checked();page.wait_for_function('()=>__writes===1',timeout=15000);expect(header).to_contain_text('첫 저장 완료');d.get_by_role('button',name='저장소 닫기',exact=True).click();f.locator('#portal-cloud-open').click();expect(state).to_contain_text('켜짐');assert page.evaluate('__writes')==1
  d.get_by_role('button',name='저장소 닫기',exact=True).click()
  # 1) Normal edit: browser autosave, then automatic write to the selected storage.
  edit('자동 반영 제목');page.wait_for_function("()=>__cloud.workspace.documents[0].title==='자동 반영 제목'",timeout=15000);expect(header).to_contain_text('클라우드 (Supabase) 저장 완료');expect(header).not_to_contain_text('브라우저');assert page.evaluate('__writes')==2
  # Browser temp-copy wording is hidden while the selected storage is in sync.
  expect(f.locator('#localStatus')).to_be_hidden();expect(f.locator('#storageMessage')).to_be_hidden();expect(f.locator('.topbar .edition')).to_have_text('클라우드 (Supabase)')
  # 2) Unchanged content does not write again (e.g. after a reload-equivalent re-check).
  fr.evaluate("dispatchEvent(new Event('portal:local-workspace-saved'))");page.wait_for_timeout(4000);assert page.evaluate('__writes')==2
  # 3) Network failure keeps the browser copy and reports a retry; no data loss.
  page.evaluate('__fail=true');edit('오프라인 수정');expect(header).to_contain_text('자동 저장 실패',timeout=15000);expect(header).to_contain_text('다시 시도');expect(f.locator('#localStatus')).to_be_visible();expect(f.locator('#localStatus')).to_contain_text('브라우저에 임시 보관됨');assert cloud_title()=='자동 반영 제목';assert fr.evaluate('currentDoc().title')=='오프라인 수정'
  page.evaluate('__fail=false');edit('복구 후 수정');page.wait_for_function("()=>__cloud.workspace.documents[0].title==='복구 후 수정'",timeout=15000);expect(f.locator('#localStatus')).to_be_hidden()
  # 4) Another device changed the storage: auto sync pauses instead of overwriting.
  page.evaluate("()=>{__cloud.workspace=structuredClone(__cloud.workspace);__cloud.workspace.documents[0].title='다른 기기 제목';__cloud.revision='other-device'}");edit('이 기기 제목');expect(header).to_contain_text('자동 반영 멈춤',timeout=15000);assert cloud_title()=='다른 기기 제목'
  f.locator('#portal-cloud-open').click();expect(state).to_contain_text('멈춤');expect(d.locator('.studio-storage-guide')).to_have_attribute('data-storage-guide','merge');out=Path(os.environ.get('AUTO_SYNC_SHOT','work/storage-auto-sync.png'));out.parent.mkdir(parents=True,exist_ok=True);d.screenshot(path=str(out.resolve()))
  action('compare').click();action('apply').click();expect(status).to_contain_text('합치기 완료');expect(state).to_contain_text('켜짐');d.get_by_role('button',name='저장소 닫기',exact=True).click()
  writes=page.evaluate('__writes');edit('합친 뒤 수정');page.wait_for_function("()=>__cloud.workspace.documents.some(d=>d.title==='합친 뒤 수정')",timeout=15000);assert page.evaluate('__writes')==writes+1
  # 4b) Only the storage changed (another device) and there are no local edits: returning to the tab loads it with a backup.
  doc_id=fr.evaluate('currentDoc().id');page.evaluate("id=>{__cloud.workspace=structuredClone(__cloud.workspace);__cloud.workspace.documents.find(d=>d.id===id).title='다른 기기 최신';__cloud.revision='device-2'}",doc_id);page.wait_for_timeout(15500);fr.evaluate("dispatchEvent(new Event('focus'))")
  fr.wait_for_function("()=>currentDoc().title==='다른 기기 최신'",timeout=15000);expect(header).to_contain_text('최신 내용 불러옴');writes=page.evaluate('__writes');page.wait_for_timeout(4000);assert page.evaluate('__cloud.revision')=='device-2' or page.evaluate('__writes')>writes
  # 4c) The last selected storage is remembered: reopening the app shows that storage's latest data without any click.
  doc_id=fr.evaluate('currentDoc().id');page.evaluate("id=>{__cloud.workspace=structuredClone(__cloud.workspace);__cloud.workspace.documents.find(d=>d.id===id).title='다시 열면 보일 제목';__cloud.revision='device-3'}",doc_id)
  page.evaluate("document.querySelector('iframe').contentWindow.location.reload()");f.locator('.block-editor-content').wait_for();fr=page.frames[1];expect(header).to_contain_text('연결 확인 중',timeout=1400);expect(header).not_to_contain_text('브라우저');fr.wait_for_function("()=>window.currentDoc&&currentDoc()&&currentDoc().title==='다시 열면 보일 제목'",timeout=20000);expect(header).to_contain_text('최신 내용 불러옴')
  # 4c2) Reopening when nothing changed on either side: the startup "checking" headline turns into the saved state.
  fr.wait_for_function('()=>!ST.dirty&&!ST.saving');page.wait_for_timeout(3500);writes=page.evaluate('__writes')
  page.evaluate("document.querySelector('iframe').contentWindow.location.reload()");f.locator('.block-editor-content').wait_for();fr=page.frames[1];expect(header).to_contain_text('연결 확인 중',timeout=1400);expect(header).to_contain_text('저장 완료',timeout=10000);expect(header).not_to_contain_text('연결 확인 중');assert page.evaluate('__writes')==writes
  # 4d) Another tab saved newer data and updated the shared baseline: this unchanged tab must load it, not write its stale copy back.
  fr.wait_for_function('()=>!ST.dirty&&!ST.saving');doc_id=fr.evaluate('currentDoc().id');writes=page.evaluate('__writes')
  page.evaluate("id=>{__cloud.workspace=structuredClone(__cloud.workspace);__cloud.workspace.documents.find(d=>d.id===id).title='다른 탭 저장 제목';__cloud.revision='other-tab'}",doc_id)
  fr.evaluate("localStorage.setItem('portal-storage-sync-markdown-auto-sync-test-supabase',JSON.stringify({revision:'other-tab',hash:'other-tab-hash',at:new Date().toISOString()}))")
  page.wait_for_timeout(15500);fr.evaluate("dispatchEvent(new Event('focus'))");fr.wait_for_function("()=>currentDoc().title==='다른 탭 저장 제목'",timeout=15000);page.wait_for_timeout(3000);assert page.evaluate('__writes')==writes;assert page.evaluate("id=>__cloud.workspace.documents.find(d=>d.id===id).title",doc_id)=='다른 탭 저장 제목'
  # 4d2) The editor is busy when the tab regains focus: the pull is retried instead of being skipped silently.
  doc_id=fr.evaluate('currentDoc().id');page.evaluate("id=>{__cloud.workspace=structuredClone(__cloud.workspace);__cloud.workspace.documents.find(d=>d.id===id).title='바쁠 때 온 제목';__cloud.revision='busy-1'}",doc_id)
  page.wait_for_timeout(15500);fr.evaluate("APP.loading=true");fr.evaluate("dispatchEvent(new Event('focus'))");page.wait_for_timeout(2000);assert fr.evaluate('currentDoc().title')!='바쁠 때 온 제목';fr.evaluate("APP.loading=false");fr.wait_for_function("()=>currentDoc().title==='바쁠 때 온 제목'",timeout=15000);expect(header).to_contain_text('클라우드 (Supabase)');expect(header).not_to_contain_text('브라우저')
  # 4e) Opening the app when the storage holds different documents loads them and keeps this browser's documents too (nothing dropped).
  fr.wait_for_function('()=>!ST.dirty&&!ST.saving');fr.evaluate("localStorage.removeItem('portal-storage-sync-markdown-auto-sync-test-supabase')")
  page.evaluate("()=>{const w=structuredClone(__cloud.workspace);w.documents=[{...w.documents[0],id:'cloud-only',title:'저장소에만 있는 문서'}];w.activeId='cloud-only';__cloud={workspace:w,revision:'device-4',hasWorkspace:true,savedAt:new Date().toISOString()}}")
  page.evaluate("document.querySelector('iframe').contentWindow.location.reload()");f.locator('.block-editor-content').wait_for();fr=page.frames[1]
  fr.wait_for_function("()=>window.captureWorkspace&&captureWorkspace().documents.some(d=>d.title==='저장소에만 있는 문서')&&captureWorkspace().documents.some(d=>d.title==='바쁠 때 온 제목')",timeout=20000);page.wait_for_function("()=>__cloud.workspace.documents.length>=2&&__cloud.revision!=='device-4'",timeout=15000)
  f.locator('#portal-cloud-open').click();expect(state).to_contain_text('켜짐');expect(d.locator('.studio-storage-sync')).to_have_attribute('data-storage-sync','synced');expect(action('save')).to_have_count(0);expect(action('compare')).to_have_count(0);d.screenshot(path=str(Path(os.environ.get('SYNCED_SHOT','work/storage-synced.png')).resolve()));d.get_by_role('button',name='저장소 닫기',exact=True).click()
  # 5) Turning auto sync off stops writes; the browser copy keeps saving.
  f.locator('#portal-cloud-open').click();d.locator('#portal-storage-auto').uncheck();expect(state).to_contain_text('꺼짐');d.get_by_role('button',name='저장소 닫기',exact=True).click();writes=page.evaluate('__writes');edit('수동 모드 수정');page.wait_for_timeout(7000);assert page.evaluate('__writes')==writes;expect(header).to_contain_text('반영 대기')
  assert not errors,errors;b.close()
 print('PASS selected storage: remembered storage loads on open, open loads+merges, stale tab pulls instead of overwriting, automatic first save, auto save, skip unchanged, retry, pull remote-only changes on return, pause on two-sided change, resume after merge, off',flush=True)
if __name__=='__main__':
 s=ThreadingHTTPServer(('127.0.0.1',0),StudioHandler);Thread(target=s.serve_forever,daemon=True).start()
 try:run('http://127.0.0.1:'+str(s.server_port))
 finally:s.shutdown()
