"""Owner version history for shared items in the three real apps, using an isolated in-memory server."""
from threading import Thread
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from write_studio_blocks import StudioHandler,chromium_executable
import base64,copy,json

def b64(v):return base64.b64encode(json.dumps(v,ensure_ascii=False).encode()).decode()
def markdown(text,title='회의록'):return {'format':'md-editor-workspace','version':1,'documents':[{'id':'d1','title':title,'content':text,'folderId':'','createdAt':'2026-12-01T00:00:00Z','updatedAt':'2026-12-01T00:00:00Z'}],'folders':[],'activeId':'d1','theme':'light'}
def project(name,tasks):
 state={'schema':2,'project':{'name':name,'client':'C','pm':'PM','startDate':'2026-01-01','endDate':'2026-12-31'},'phases':[{'id':'p','name':'분석','activities':[{'id':'a','name':'요구 정의','tasks':[{'id':str(i),'name':'T'} for i in range(tasks)]}]}],'holidays':[],'milestones':[],'sample':False}
 return {'format':'wbs-pm-cloud','version':1,'directories':['projects'],'files':[{'path':'projects/P1.meta.json','data':b64({'format':'wbs-pm-meta','version':1,'id':'P1','name':name})},{'path':'projects/P1.json','data':b64({'format':'wbs-dashboard','schema':4,'projectId':'P1','current':state,'snapshots':[]})}]}
def insight(name,rows):return {'format':'insight-bi-workspace','version':1,'dashboards':[{'id':'b1','name':name,'board':[{'type':'bar','title':'매출'}]}],'sources':[{'id':'s','name':'원본','sheets':{'Sheet1':{'columns':['값'],'rows':[[i] for i in range(rows)]}}}],'detached':[]}

def run(base):
 items={};calls=[];state={'missing':False,'conflict':False}
 def add(app,key,title,current,old):items[app]={'id':'00000000-0000-4000-8000-00000000000'+str(len(items)),'app':app,'source_key':key,'title':title,'workspace':current,'revision':'r2','versions':[{'revision':'r1','replacedAt':'2026-12-23T01:00:00Z','replacedBy':'편집자','workspace':old}]}
 add('markdown','d1','회의록',markdown('지금 본문'),markdown('이전 본문 <img src=x onerror=window.hacked=1>','이전 제목'));add('projects','P1','사업',project('사업',5),project('이전 사업',2));add('insight','b1','실적',insight('실적',9),insight('이전 실적',4))
 def api(route):
  body=route.request.post_data_json;action,args=body['action'],body['args'];calls.append((action,args));error=None;result=None
  r=items.get(args.get('app')) if action=='list' else next((x for x in items.values() if x['id']==args.get('id')),None)
  if action=='list':result=[{**{k:v for k,v in r.items() if k not in('workspace','versions')},'owner':True,'permission':'owner','owner_name':'소유자','updated_at':'2026-12-24T00:00:00Z'}]
  elif state['missing'] and action in('versions','version','restore'):error=('PGRST202','서버 설정이 아직 적용되지 않았습니다.')
  elif action=='get':result={**r,'owner':True,'permission':'owner','canEdit':True}
  elif action=='versions':result={'id':r['id'],'title':r['title'],'revision':r['revision'],'canRestore':True,'keep':3,'versions':[{**{k:v for k,v in x.items() if k!='workspace'},'bytes':len(json.dumps(x['workspace']))} for x in r['versions']]}
  else:
   v=next((x for x in r['versions'] if x['revision']==args['version']),None)
   if action=='version':result=copy.deepcopy(v)
   elif state['conflict'] or args['revision']!=r['revision']:state['conflict']=False;error=('PT409','다른 사용자가 방금 저장해 복원하지 않았습니다.')
   else:
    r['versions'].remove(v);r['versions'].insert(0,{'revision':r['revision'],'replacedAt':'2026-12-24T02:00:00Z','replacedBy':'소유자','workspace':r['workspace']});r['workspace']=v['workspace'];r['title']=args['title'];r['revision']='r-restored';result={'id':r['id'],'revision':r['revision'],'savedAt':'2026-12-24T02:00:00Z','title':r['title']}
  route.fulfill(status=400 if error else 200,content_type='application/json',body=json.dumps({'code':error[0],'error':error[1]} if error else result))
 def host(app):return '<meta charset=utf-8><script>window.__portalAuthenticated=true;window.PortalUserId="owner";window.PortalSharingAPI={async request(action,args){const r=await fetch("/share-api",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,args})});const d=await r.json();if(!r.ok){const e=Error(d.error);e.code=d.code;throw e}return d}};</script><iframe src="/portal01/apps/'+app+'/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'
 expected={'markdown':('이전 제목','이전 본문 <img src=x','지금 본문'),'projects':('이전 사업','태스크 2개','태스크 5개'),'insight':('이전 실적','4행 × 1열','9행 × 1열')}
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage']);context=browser.new_context(viewport={'width':1500,'height':1000},timezone_id='Asia/Seoul');context.set_default_timeout(15000);context.route('**/share-api',api);errors=[]
  for app,(title,old,new) in expected.items():
   context.route('**/versions-'+app,lambda r,request,app=app:r.fulfill(content_type='text/html',body=host(app)));page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(base+'/versions-'+app);f=page.frame_locator('iframe');name=items[app]['title']
   button=f.get_by_role('button',name=name+' 이전 버전',exact=True);button.click();d=f.locator('.portal-share-versions');expect(d).to_contain_text('최근 3개까지만');expect(d.locator('.portal-share-version')).to_have_count(1);expect(d).to_contain_text('편집자')
   d.get_by_role('button',name='내용 비교').click();panels=d.locator('.portal-share-compare section');expect(panels).to_have_count(2);expect(panels.nth(0)).to_contain_text(old);expect(panels.nth(1)).to_contain_text(new);assert not page.frames[1].evaluate('Boolean(window.hacked)')
   # Declining changes nothing.
   page.once('dialog',lambda x:x.dismiss());d.get_by_role('button',name='버전으로 복원').click();page.wait_for_timeout(100);assert items[app]['revision']=='r2'
   if app=='markdown':
    state['conflict']=True;page.once('dialog',lambda x:x.accept());d.get_by_role('button',name='버전으로 복원').click();expect(d.get_by_role('alert')).to_contain_text('복원하지 않았습니다');assert items[app]['revision']=='r2'
   page.once('dialog',lambda x:x.accept());d.get_by_role('button',name='버전으로 복원').click();expect(d.get_by_role('status')).to_contain_text('복원했습니다');expect(d.locator('h2')).to_have_text(title+' 이전 버전')
   assert calls[[a for a,_ in calls].index('restore')][1]['revision']=='r2' and items[app]['title']==title and items[app]['versions'][0]['revision']=='r2'
   expect(d.locator('.portal-share-version')).to_contain_text('소유자');d.get_by_role('button',name='닫기',exact=True).click();expect(f.get_by_role('button',name=title+' 이전 버전',exact=True)).to_be_visible()
   # Servers without the SQL explain themselves while sharing keeps working.
   state['missing']=True;f.get_by_role('button',name=title+' 이전 버전',exact=True).click();expect(d.get_by_role('alert')).to_contain_text('적용되지 않았습니다');d.get_by_role('button',name='닫기',exact=True).click();state['missing']=False;expect(f.get_by_role('button',name=title+' 권한 관리',exact=True)).to_be_enabled()
   if app=='markdown':
    fr=page.frames[1];fr.wait_for_function('()=>Boolean(!APP.loading&&ST.ready)');fr.evaluate("()=>{const a=newRecord('개인 원본','개인 본문');a.id='d1';APP.documents.push(a);renderDocList()}")
    f.get_by_role('button',name='개인 원본 열기').click();expect(f.locator('#docTitle')).to_have_value('개인 원본');expect(f.locator('.portal-shared-view')).to_have_count(0)
    f.locator('[data-doc-id=d1]').click();expect(f.locator('.portal-shared-view')).to_be_visible();shared=f.frame_locator('.portal-shared-view iframe').frame_locator('iframe');shared.locator('.block-editor-content').wait_for();expect(shared.locator('#openTrash')).to_be_hidden()
   if app=='insight':
    fr=page.frames[1];fr.wait_for_function('()=>typeof storageState!=="undefined"&&storageState.ready');fr.evaluate("()=>{setData('데이터',{S:{columns:['N','V'],rows:[['a',1]]}},'src');saveDashboard('개인 대시보드','',false);renderDashboardList()}");items[app]['source_key']=fr.evaluate('readDashboards()[0].id');fr.evaluate("showPage('dashboards')")
    f.get_by_role('button',name='공유 목록 새로고침').click();f.get_by_role('button',name='개인 원본 열기').click();expect(f.locator('.portal-shared-view')).to_have_count(0);assert fr.evaluate('dashboardState.name')=='개인 대시보드'
   print('PASS '+app+' history list, comparison, declined/conflicting/accepted restore and missing-server guidance',flush=True);page.close();calls.clear()
  # Projects: the personal original opens its own window; the row itself opens the shared workspace.
  pid='PRJ20261224000000a';items['projects'].update(source_key=pid);page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(base+'/versions-projects');f=page.frame_locator('iframe');fr=page.frames[1];fr.wait_for_function('()=>Boolean(window.PortalWorkspaceAdapter)')
  fr.evaluate("""async pid=>{const meta={format:'wbs-pm-meta',version:1,id:pid,name:'개인 사업',pm:'PM',createdAt:new Date().toISOString()},state={schema:2,project:{name:'개인 사업',client:'C',pm:'PM',startDate:'2026-01-01',endDate:'2026-12-31'},phases:[],holidays:[],milestones:[],sample:false};await PortalWorkspaceAdapter.restore({format:'wbs-pm-cloud',version:1,directories:['projects'],files:[{path:'projects/'+pid+'.meta.json',data:PortalStorageModels.encode(meta)},{path:'projects/'+pid+'.json',data:PortalStorageModels.encode({format:'wbs-dashboard',schema:4,projectId:pid,current:state,snapshots:[]})}]})}""",pid)
  local=f.get_by_role('button',name='개인 원본 열기');expect(local).to_have_count(1)
  with page.expect_popup() as popup:local.click()
  popup.value.close();expect(f.locator('.portal-shared-view')).to_have_count(0);f.locator('button.nm[data-open]').click();expect(f.locator('.portal-shared-view')).to_be_visible();page.close()
  assert not errors,errors;print('PASS personal original and shared workspace open separately',flush=True);browser.close()
if __name__=='__main__':
 with ThreadingHTTPServer(('127.0.0.1',0),StudioHandler) as server:
  Thread(target=server.serve_forever,daemon=True).start()
  try:run('http://127.0.0.1:'+str(server.server_port))
  finally:server.shutdown()
