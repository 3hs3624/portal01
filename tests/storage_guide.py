"""Storage next-step guide: switching storage keeps the screen, and the dialog recommends one explicit action."""
from threading import Thread
from http.server import ThreadingHTTPServer
from pathlib import Path
import json,os
from playwright.sync_api import sync_playwright,expect
from write_studio_blocks import StudioHandler,chromium_executable

def run(base):
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage']);c=b.new_context(viewport={'width':1300,'height':1100},device_scale_factor=2);page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  c.route('**/storage-guide-host',lambda r:r.fulfill(content_type='text/html',body='<script>window.__portalAuthenticated=true;window.PortalUserId="storage-guide-test"</script><iframe src="/portal01/apps/markdown/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'))
  page.goto(base+'/storage-guide-host');f=page.frame_locator('iframe');f.locator('.block-editor-content').wait_for();fr=page.frames[1];fr.wait_for_function('()=>window.captureWorkspace&&!ST.dirty&&!ST.saving')
  # Manual storage flow under test: selected-storage auto save/load (tests/storage_auto_sync.py) is turned off here.
  fr.evaluate("localStorage.setItem('portal-storage-auto-markdown','off')")
  current=fr.evaluate('captureWorkspace()');doc=current['documents'][0];cloud=json.loads(json.dumps(current))
  cloud['documents']=[{**doc,'id':'cloud-old','title':'기존 클라우드 문서','content':'이전에 작성한 문서','createdAt':'2026-11-04T03:59:25Z','updatedAt':'2026-11-04T06:57:07Z'}];cloud['activeId']='cloud-old'
  page.evaluate('''w=>{window.__cloud={workspace:w,revision:'r1',hasWorkspace:true,savedAt:'2026-11-06T01:09:04Z'};window.PortalCloudAPI={info:async()=>({hasWorkspace:__cloud.hasWorkspace,revision:__cloud.revision,savedAt:__cloud.savedAt}),load:async()=>structuredClone(__cloud),save:async(app,w,rev)=>{if(rev!==__cloud.revision)throw Error('bad revision');__cloud={workspace:structuredClone(w),revision:'r'+(+__cloud.revision.slice(1)+1),hasWorkspace:true,savedAt:new Date().toISOString()};return {revision:__cloud.revision,savedAt:__cloud.savedAt}}}}''',cloud)
  f.locator('#portal-cloud-open').click();d=f.locator('.studio-storage-dialog');status=d.locator('.portal-cloud-status');action=lambda n:d.locator('[data-storage-action='+n+']')
  def recheck():
   d.locator('summary').filter(has_text='연결 관리').click();d.get_by_role('button',name='연결·저장본 다시 확인',exact=True).click()
  expect(d.locator('.studio-storage-switch-note')).to_contain_text('화면의 문서는 그대로')
  d.get_by_label('저장소 선택',exact=True).select_option('supabase')
  expect(status).to_contain_text('바꿨습니다');expect(status).to_contain_text('화면의 문서는 그대로');expect(status).to_contain_text('비교 후')
  guide=d.locator('.studio-storage-guide');expect(guide).to_have_attribute('data-storage-guide','merge');expect(guide).to_contain_text('양쪽 문서가 모두 남고')
  expect(action('compare')).to_have_class('primary');assert 'primary' not in (action('save').get_attribute('class') or '')
  expect(d.locator('.studio-storage-choice.recommended .studio-storage-badge')).to_have_text('추천')
  expect(d.locator('.studio-storage-choice:has([data-storage-action=save])')).to_contain_text('저장본에만 있는 1개는 저장소에서 빠집니다')
  expect(d.locator('.studio-storage-choice:has([data-storage-action=load])')).to_contain_text('현재 작업에만 있는 1개는 화면에서 빠집니다')
  expect(d.locator('.studio-storage-difference')).to_contain_text('현재 작업에만 1개 · 저장본에만 1개')
  out=Path(os.environ.get('STORAGE_GUIDE_SHOT','work/storage-guide.png'));out.parent.mkdir(parents=True,exist_ok=True);d.screenshot(path=str(out.resolve()))
  action('compare').click();expect(d.locator('.studio-storage-consequence')).to_contain_text('화면과 저장소에 함께 적용');expect(action('apply')).to_have_text('양쪽 백업 후 합쳐서 화면·저장소에 적용');action('apply').click();expect(status).to_contain_text('합치기 완료')
  titles=fr.evaluate('captureWorkspace().documents.map(d=>d.title)');assert '기존 클라우드 문서' in titles and doc['title'] in titles,titles
  assert len(page.evaluate('__cloud.workspace.documents'))==2
  expect(guide).to_have_attribute('data-storage-guide','done');expect(guide).to_contain_text('같습니다')
  # Only remote has extra documents -> load is recommended; empty storage -> first save is recommended.
  page.evaluate("()=>{const w=__cloud.workspace;w.documents.push({...w.documents[0],id:'cloud-new',title:'다른 기기 문서'});__cloud.revision='r9'}")
  recheck();expect(guide).to_have_attribute('data-storage-guide','load');expect(action('load')).to_have_class('primary')
  page.evaluate("()=>{__cloud={hasWorkspace:false,revision:null,savedAt:null}}");recheck();expect(guide).to_have_attribute('data-storage-guide','save');expect(action('save')).to_have_class('primary')
  assert not errors,errors;b.close()
 print('PASS storage switch keeps the screen, recommends merge/load/first save/no action, and explains each action before review',flush=True)
if __name__=='__main__':
 s=ThreadingHTTPServer(('127.0.0.1',0),StudioHandler);Thread(target=s.serve_forever,daemon=True).start()
 try:run('http://127.0.0.1:'+str(s.server_port))
 finally:s.shutdown()
