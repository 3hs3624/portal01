"""Portable chart/foreign-reference import, timeline, persistence and safety fixtures."""
from pathlib import Path
from threading import Thread
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from write_studio_blocks import StudioHandler,chromium_executable
ROOT=Path(__file__).resolve().parents[1]
def run(base):
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=chromium_executable(),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
  page=browser.new_page(viewport={'width':1450,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.route('**/portal01/widget-host',lambda r:r.fulfill(content_type='text/html',body='<script>window.__portalAuthenticated=true;window.PortalUserId="portable-fixture";</script><iframe src="/portal01/apps/markdown/" style="width:100%;height:950px;border:0"></iframe>'))
  page.goto(base+'/portal01/widget-host');f=page.frame_locator('iframe');f.locator('.block-editor-content').wait_for();frame=page.frames[1];frame.wait_for_function('()=>!APP.loading')
  def js(code,arg=None):return frame.evaluate(code,arg)
  def reset(text):js('(text)=>{currentDoc().content=text;$("#editor").value=text;RICH.markdown=null;renderEditor();setView("preview");resetEditHistory();historyRecord();}',text)
  reset(r'\[embed: node/legacy-fixture\]');expect(f.locator('[data-studio-widget="portable-chart"]')).to_have_count(1)
  reset('`[embed: node/code-inline]`');expect(f.locator('[data-studio-widget="portable-chart"]')).to_have_count(0)
  reset('설명\n\n[embed: node/fixture-import-123]\n\n동기화 규칙')
  widget=f.locator('[data-studio-widget="portable-chart"]');expect(widget).to_have_count(1);expect(widget).to_contain_text('원본 차트 데이터가 아닙니다');assert widget.locator('svg').count()==0
  assert js('currentDoc().content').count('[embed:')==1
  widget.get_by_role('button',name='데이터·이미지 편집').click();dialog=f.locator('dialog.studio-dialog');expect(dialog).to_be_visible()
  dialog.get_by_label('위젯 제목',exact=True).fill('계획 대비 실적')
  dialog.get_by_label('데이터 (CSV·TSV 또는 JSON)',exact=True).fill('DATE,PLAN,ACTUAL\n2026-01-01,10,8\n2026-01-11,20,18\n2026-01-21,30,25')
  dialog.get_by_role('button',name='적용',exact=True).click();expect(dialog).to_contain_text('먼저 눌러');expect(dialog).to_be_visible()
  dialog.get_by_role('button',name='열 확인·데이터 읽기').click();dialog.get_by_role('button',name='적용',exact=True).click();expect(widget.locator('svg')).to_have_count(1)
  expect(widget).to_contain_text('계획 대비 실적');widget.locator('summary').click();expect(widget.locator('tbody tr')).to_have_count(3)
  assert js('currentDoc().content').count('portable-chart')==1
  saved=js('currentDoc().content');reset(saved);expect(widget.locator('svg')).to_have_count(1);assert 'ACTUAL' in js('decodeURIComponent(currentDoc().content)')
  exported=js('richExportHTML()');assert '<svg' in exported and '2026-01-01' in exported and 'portable-widget-actions' not in exported
  with page.expect_download() as download:widget.get_by_role('button',name='PNG 저장').click()
  png=download.value.path();assert Path(png).read_bytes().startswith(b'\x89PNG')
  # Claude comparison: auxiliary datasets drive the actual chart, not a screenshot.
  widget.get_by_role('button',name='데이터·이미지 편집').click()
  dialog.get_by_label('차트 종류',exact=True).select_option('bar')
  dialog.get_by_label('부제',exact=True).fill('합성 검증 자료')
  dialog.get_by_label('하단 설명',exact=True).fill('기준선과 원본을 함께 저장')
  dialog.get_by_label('위젯 글꼴',exact=True).select_option('Georgia')
  dialog.get_by_label('막대 값 표시',exact=True).check()
  dialog.get_by_label('보조 데이터 탭 (JSON 객체, lim은 기준선)',exact=True).fill('{"lim":[{"SLUG":"warn","LEVEL":5,"LABEL":"5%p"},{"SLUG":"crit","LEVEL":10,"LABEL":"10%p"}],"rep":[{"NOTE":"합성 보조 자료"}]}')
  dialog.get_by_role('button',name='적용',exact=True).click()
  expect(widget.locator('svg [data-threshold]')).to_have_count(2)
  assert js('(()=>{const s=document.querySelector(".portable-widget svg"),label=[...s.querySelectorAll("text")].find(t=>t.textContent==="2026-01-01"),bars=[...s.querySelectorAll("rect")].filter(r=>r.querySelector("title")?.textContent.startsWith("2026-01-01")),center=bars.reduce((sum,b)=>sum+Number(b.getAttribute("x"))+Number(b.getAttribute("width"))/2,0)/bars.length;return Math.abs(Number(label.getAttribute("x"))-center)<1})()')
  expect(widget.locator('svg')).to_contain_text('10%p');expect(widget.locator('svg')).to_contain_text('합성 검증 자료')
  widget.click(button='right');menu=widget.get_by_role('menu');expect(menu).to_be_visible();mb=menu.bounding_box();pb=f.locator('#preview').bounding_box();assert mb['y']>=pb['y'] and mb['y']+mb['height']<=pb['y']+pb['height']+1
  menu.get_by_role('menuitem',name='데이터 보기',exact=True).click()
  widget.get_by_role('tab',name='lim',exact=True).click();expect(widget.locator('tbody tr')).to_have_count(2)
  expect(widget).to_contain_text('행 2개');widget.locator('tbody tr').first.click();expect(widget.locator('tbody tr').first).to_have_attribute('aria-selected','true')
  widget.get_by_role('tab',name='lim',exact=True).press('ArrowRight');expect(widget.get_by_role('tab',name='rep',exact=True)).to_be_focused();expect(widget).to_contain_text('합성 보조 자료')
  widget.get_by_role('button',name='데이터 닫기',exact=True).click();expect(widget.get_by_role('tab',name='rows',exact=True)).not_to_be_visible()
  widget.get_by_role('button',name='위젯 메뉴',exact=True).click();menu.press('Escape');expect(menu).not_to_be_visible()
  # Test clipboard success and permission failure independently from OS permissions.
  js('()=>{Object.defineProperty(navigator,"clipboard",{configurable:true,value:{write:async(items)=>{window.__copied=await items[0].getType("image/png");}}});}')
  widget.get_by_role('button',name='이미지로 복사',exact=True).click();expect(widget.get_by_role('status')).to_contain_text('복사했습니다');assert js('window.__copied.type')=='image/png'
  js('()=>{navigator.clipboard.write=async()=>{throw Error("permission denied")}}')
  widget.get_by_role('button',name='이미지로 복사',exact=True).click();expect(widget.get_by_role('status')).to_contain_text('복사하지 못했습니다')
  widget.get_by_role('button',name='위젯 메뉴',exact=True).click();menu.get_by_role('menuitem',name='댓글 달기',exact=True).click();expect(dialog).to_contain_text('블록 댓글');dialog.get_by_role('button',name='닫기',exact=True).click()
  widget.get_by_role('button',name='위젯 메뉴',exact=True).click();menu.get_by_role('menuitem',name='반응 추가',exact=True).click();dialog.get_by_role('button',name='👍',exact=True).click();expect(widget.locator('.portable-reactions')).to_contain_text('👍')
  reset(js('currentDoc().content'));expect(widget.locator('.portable-reactions')).to_contain_text('👍');expect(widget.locator('svg [data-threshold]')).to_have_count(2)
  widget.click(button='right');menu.get_by_role('menuitem',name='데이터 보기',exact=True).click();widget.get_by_role('tab',name='lim',exact=True).click();page.screenshot(path=str(ROOT/'work/portable-lim-comparison.png'),full_page=True)
  exported=js('richExportHTML()');assert '5%p' in exported and '합성 보조 자료' in exported and 'portable-context' not in exported and 'portable-menu-trigger' not in exported
  widget.get_by_role('button',name='위젯 메뉴',exact=True).click();menu.get_by_role('menuitem',name='차트 삭제',exact=True).click();expect(widget).to_have_count(0);f.get_by_role('button',name='되돌리기',exact=True).click();expect(widget).to_have_count(1);expect(widget.locator('svg [data-threshold]')).to_have_count(2)
  assert js('(()=>{try{StudioPortableWidgets.validate({...StudioPortableWidgets.empty(),datasets:{lim:[{LEVEL:"invalid"}]}});return false}catch{return true}})()')
  assert js('(()=>{try{StudioPortableWidgets.validate({...StudioPortableWidgets.empty(),datasets:{rows:[]}});return false}catch{return true}})()')
  before=widget.bounding_box()['width'];widget.get_by_role('button',name='폭 줄이기').click();assert widget.bounding_box()['width']<before
  assert js('JSON.parse(decodeURIComponent(document.querySelector("[data-studio-widget=portable-chart]").dataset.studioData)).width')==90
  widget.get_by_role('button',name='데이터·이미지 편집').click();dialog.get_by_label('차트 종류',exact=True).select_option('timeline');dialog.get_by_label('데이터 (CSV·TSV 또는 JSON)',exact=True).fill('작업,시작,종료\n설계 예시,2026-01-01,2026-01-05\n점검 예시,2026-01-06,2026-01-06\n완료 예시,2026-01-10,2026-01-10')
  dialog.get_by_role('button',name='열 확인·데이터 읽기').click();dialog.get_by_label('기준일 (선택)',exact=True).fill('2026-01-06');dialog.get_by_role('button',name='적용',exact=True).click();expect(widget).to_contain_text('계획 대비 실적');expect(widget.locator('svg')).to_contain_text('점검 예시');expect(widget.locator('svg')).to_contain_text('기준 2026-01-06');assert widget.locator('svg path').count()==2
  timeline=js('currentDoc().content');reset(timeline);expect(widget.locator('svg')).to_contain_text('완료 예시')
  handle=widget.get_by_role('separator',name='위젯 폭 조절');handle.focus();handle.press('Home');assert js('JSON.parse(decodeURIComponent(document.querySelector("[data-studio-widget=portable-chart]").dataset.studioData)).width')==100
  h=handle.bounding_box();page.mouse.move(h['x']+5,h['y']+20);page.mouse.down();page.mouse.move(h['x']-90,h['y']+20,steps=6);page.mouse.up();assert js('JSON.parse(decodeURIComponent(document.querySelector("[data-studio-widget=portable-chart]").dataset.studioData)).width')<100
  js('async()=>{await saveDraft();await saveWorkspace();}');page.reload();f.locator('.block-editor-content').wait_for();frame=page.frames[1];frame.wait_for_function('()=>!APP.loading');expect(widget.locator('svg')).to_contain_text('완료 예시');js('()=>{$("#preview").scrollTop=0;}')
  page.screenshot(path=str(ROOT/'work/portable-timeline.png'),full_page=True)
  # Read-only mode has no data/width write controls, but data remains inspectable.
  js('()=>{RICH.editor.setEditable(false);document.dispatchEvent(new Event("studio:editability-changed"));}')
  expect(widget.get_by_role('button',name='데이터·이미지 편집')).to_have_count(0);expect(widget.locator('summary')).to_be_visible();widget.click(button='right');expect(widget.get_by_role('menuitem',name='차트 삭제',exact=True)).to_have_count(0);expect(widget.get_by_role('menuitem',name='댓글 달기',exact=True)).to_have_count(0);widget.get_by_role('menu').press('Escape')
  js('()=>{RICH.editor.setEditable(true);document.dispatchEvent(new Event("studio:editability-changed"));}')
  reset('```text\n[embed: node/code-example]\n```');expect(widget).to_have_count(0)
  reset('붙여넣기');js('()=>{const dt=new DataTransfer();dt.setData("text/plain","앞 문단\\n\\n[embed: node/pasted-123]\\n\\n뒷 문단");RICH.editor.commands.focus("end");RICH.editor.view.dom.dispatchEvent(new ClipboardEvent("paste",{clipboardData:dt,bubbles:true,cancelable:true}));}')
  expect(widget).to_have_count(1);expect(f.locator('.block-editor-content')).to_contain_text('뒷 문단')
  reset('[embed: node/image-123]');widget.get_by_role('button',name='데이터·이미지 편집').click()
  tiny=bytes.fromhex('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082')
  dialog.locator('input[type=file]').set_input_files({'name':'chart.png','mimeType':'image/png','buffer':tiny});expect(dialog).to_contain_text('이미지를 읽었습니다');dialog.get_by_role('button',name='적용',exact=True).click();expect(widget.locator('img')).to_have_count(1)
  reset(js('currentDoc().content'));expect(widget.locator('img')).to_have_count(1);expect(widget.locator('img')).to_have_js_property('naturalWidth',1)
  assert js('(()=>{try{StudioPortableWidgets.validate({...StudioPortableWidgets.empty(),image:"data:image/svg+xml;base64,AAAA"});return false}catch{return true}})()')
  assert js('(()=>{try{StudioPortableWidgets.validate({...StudioPortableWidgets.empty(),type:"timeline",rows:[{작업:"x",시작:"2026-02-30",종료:"2026-03-01"}],xKey:"작업",startKey:"시작",endKey:"종료"});return false}catch{return true}})()')
  page.screenshot(path=str(ROOT/'work/portable-widget.png'),full_page=True);assert not errors,errors
  browser.close()
 print('PASS portable widgets: foreign refs, CSV chart/data, PNG, width, timeline/milestones, read-only, code literals, paste, image persistence, export and validation')
if __name__=='__main__':
 (ROOT/'work').mkdir(exist_ok=True)
 with ThreadingHTTPServer(('127.0.0.1',0),StudioHandler) as server:
  Thread(target=server.serve_forever,daemon=True).start()
  try:run('http://127.0.0.1:'+str(server.server_port))
  finally:server.shutdown()
