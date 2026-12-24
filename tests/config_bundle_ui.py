"""Settings bundle in the browser against the real SQL: export on a development server, compare/request/approve on production,
then a production user installs the distributed dashboard and links it to data whose column is named differently."""
from threading import Thread
from http.server import ThreadingHTTPServer
from pathlib import Path
import json,os,subprocess,sys,tempfile,urllib.request
from playwright.sync_api import sync_playwright,expect
from write_studio_blocks import StudioHandler,chromium_executable
ROOT=Path(__file__).resolve().parents[1];SHOTS=os.environ.get('BUNDLE_SHOTS')
HOST='''<meta charset="utf-8"><script>window.__portalAuthenticated=true;window.PortalUserId="config-bundle";
</script><script src="/portal01/metadata-cloud.js"></script><script>
// The portal's own client code builds the API; only the network call is replaced by the test server.
const client={auth:{getUser:async()=>({data:{user:{id:'u'}}})},rpc:async(fn,{p_action,p_args})=>window.__rpc(fn==='portal_metadata'?'meta':'bundle',p_action,p_args)};
window.PortalMetadataAPI=PortalMetadataCloud.create(client,()=>true);
</script><iframe src="/portal01/apps/insight/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'''

def open_app(browser,base,rpc,server,user):
 who={'user':user};c=browser.new_context(viewport={'width':1400,'height':1000},accept_downloads=True,device_scale_factor=2 if SHOTS else 1);page=c.new_page();errors=[];answers=[]
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept(answers.pop(0)) if d.type=='prompt' else d.accept())
 page.expose_function('__rpc',lambda fn,action,args=None:rpc(server,who['user'],fn,action,args or {}))
 c.route('**/bundle-host',lambda r:r.fulfill(content_type='text/html',body=HOST));page.goto(base+'/bundle-host')
 f=page.frame_locator('iframe');f.locator('#board .board-card').first.wait_for(state='attached');fr=page.frames[1];fr.wait_for_function('()=>typeof loadConfigBundle==="function"&&!!bundleAdmin.state||!!bundleAdmin.error')
 def as_user(name):who['user']=name;fr.evaluate('()=>Promise.all([loadMetadataOrg(),loadConfigBundle(),loadOrgBoards()])')
 return c,page,f,fr,errors,answers,as_user

def settings(f):
 f.locator('nav button[data-page=settings]').click()
 if f.locator('#leaveDashboardDialog').is_visible():f.locator('#discardDashboard').click()

def shot(f,selector,name):
 if SHOTS:f.locator(selector).screenshot(path=os.path.join(SHOTS,name))

def run(base,rpc,tmp):
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
  # Development: a role, an approval count, a package, and two dashboards using one metric.
  rpc('dev','admin','admin','role_save',{'code':'pm_lead','name':'PM 리더','description':'사업 관리','permissions':['app.projects.read','app.projects.write']})
  c,page,f,fr,errors,answers,as_user=open_app(b,base,rpc,'dev','req')
  pkg=fr.evaluate("""async()=>{const p=JSON.parse(PortalMetadata.exportPackage('projects'));p.packageVersion='1.2.0';p.definitions.policies.delayGapPoints.value=5;p.checksum=await PortalMetadata.checksum(p.definitions);return p}""")
  r=rpc('dev','req','meta','submit',{'app':'projects','kind':'release','reason':'개발','package':pkg})['data'];assert rpc('dev','a1','meta','approve',{'id':r['id']})['data']['status']=='applied'
  rpc('dev','admin','meta','policy',{'app':'projects','requiredApprovals':2})
  fr.evaluate("""()=>{const t={columns:['월','지역','매출'],rows:[['1월','서울',10],['1월','부산',20],['2월','서울',30],['2월','부산',5]]};setData('영업실적',{실적:t},'dev-sales');
   saveMetricDefinition({name:'매출 합계',sourceId:state.connectionId,sheet:state.sheet,measure:'매출',aggregate:'sum',cardFilters:[]});const m=readMetrics()[0];
   const card={type:'bar',dimension:'지역',measure:'매출',aggregate:'sum',sort:'natural',title:'지역별 매출',metricId:m.id};
   for(const name of ['월간 현황','지역 비교']){resetAnalysisView();Object.assign(state,{board:[safeConfig(card)],slicers:[],search:'',filterColumn:'',filterValue:'',dimension:'지역',measure:'매출',aggregate:'sum'});dashboardState.id='';saveDashboard(name,'',false)}}""")
  settings(f);as_user('req');card=f.locator('#configBundle');expect(f.locator('#bundleMode')).to_contain_text('변경 요청 있음 · 승인·적용 없음');expect(f.locator('#bundleBoards input')).to_have_count(2)
  expect(f.locator('#bundleRequest')).to_be_empty();shot(f,'#configBundle','bundle-export.png')
  with page.expect_download() as d:f.locator('#bundleExport').click()
  path=os.path.join(tmp,'bundle.json');d.value.save_as(path);assert d.value.suggested_filename.startswith('portal-settings-');expect(f.locator('#bundleStatus')).to_contain_text('업무 규칙, 역할·권한, 필요 승인 수, 대시보드·지표')
  bundle=json.load(open(path,encoding='utf-8'));text=json.dumps(bundle,ensure_ascii=False);assert len(bundle['sections']['boards']['dashboards'])==2 and len(bundle['sections']['boards']['metrics'])==1
  assert '부산' not in text and '"rows"' not in text and '@example.test' not in text,'no data rows or accounts leave the development server'
  assert not errors,errors;c.close()
  # Production: tampering is refused, the comparison names what changes, and the requester cannot approve.
  c,page,f,fr,errors,answers,as_user=open_app(b,base,rpc,'prod','req');settings(f);status=f.locator('#bundleStatus');draft=f.locator('#bundleDraft')
  bad=dict(bundle,sections=dict(bundle['sections'],approvals={'insight':1,'projects':1}));bp=os.path.join(tmp,'bad.json');json.dump(bad,open(bp,'w',encoding='utf-8'),ensure_ascii=False)
  f.locator('#bundleFile').set_input_files(bp);expect(status).to_contain_text('checksum');expect(draft).to_be_empty()
  f.locator('#bundleFile').set_input_files(path);expect(status).to_contain_text('아직 아무것도 바뀌지 않았습니다')
  for words in ['policies.delayGapPoints.value: 10 → 5','PM 리더 (pm_lead)','1명 → 2명','대시보드 · 월간 현황','필요한 데이터: 영업실적 / 실적','권한 추가: Project Management 클라우드 저장(app.projects.write)']:expect(draft).to_contain_text(words)
  shot(f,'#bundleDraft','bundle-compare.png')
  draft.get_by_role('button',name='설정 묶음 승인 요청').click();expect(status).to_contain_text('변경 사유를 입력')
  draft.get_by_role('textbox').fill('개발계 설정 배포');draft.get_by_role('button',name='설정 묶음 승인 요청').click();expect(status).to_contain_text('승인 요청을 올렸습니다')
  req=f.locator('#bundleRequest');expect(draft).to_be_empty();expect(req).to_contain_text('본인 요청은 승인할 수 없습니다');expect(req.get_by_role('button',name='설정 묶음 승인')).to_have_count(0)
  as_user('approver');expect(req).to_contain_text('볼 권한이 없어 표시하지 않은 설정: 역할·권한');expect(req).to_contain_text('역할 조회·관리 권한이 있는 승인자');expect(req.get_by_role('button',name='설정 묶음 승인')).to_have_count(0)
  as_user('a1');expect(req).to_contain_text('delayGapPoints');shot(f,'#bundleRequest','bundle-approve.png')
  req.get_by_role('button',name='설정 묶음 승인').click();expect(status).to_contain_text('한 번에 적용했습니다');expect(req).to_be_empty()
  now=rpc('prod','a1','bundle','state',{})['data']['current'];assert now['approvals']=={'insight':1,'projects':2} and any(r['code']=='pm_lead' for r in now['roles']) and now['metadata']['projects']['checksum']==pkg['checksum']
  expect(f.locator('#metadataRows tr').nth(1)).to_contain_text('1.2.0');hist=f.locator('#bundleHistory tr');expect(hist).to_have_count(1);expect(hist).to_contain_text('개발계 설정 배포 (요청 req · 승인 a1')
  hist.get_by_role('button',name='설정 묶음 바뀐 내용 보기').click();expect(f.locator('#bundleDetail')).to_contain_text('1명 → 2명')
  # An ordinary production user installs the dashboards and links them once; the metric and the sibling follow the column mapping.
  as_user('member');expect(f.locator('#bundleMode')).to_contain_text('메타데이터 변경 요청·승인 권한이 없습니다');expect(f.locator('#bundleBody')).to_be_hidden()
  fr.evaluate("""()=>{const t={columns:['월','지역','판매액'],rows:[['3월','대전',7],['3월','광주',9]]};setData('운영 영업',{집계:t},'prod-sales')}""")
  f.locator('nav button[data-page=dashboards]').click();org=f.locator('#orgBoardRows tr');expect(org).to_have_count(2);expect(org.first).to_contain_text('가져오지 않음')
  org.nth(0).get_by_role('button',name='조직 대시보드 가져오기').click();org.nth(1).get_by_role('button',name='조직 대시보드 가져오기').click();expect(org.first).to_contain_text('데이터 연결 필요');shot(f,'#dashboards','org-dashboards.png')
  org.nth(0).get_by_role('button',name='조직 대시보드 데이터 연결').click();f.locator('#relinkDashboardSource').select_option(label='운영 영업 / 집계');f.locator('#relinkMapping select[data-column="매출"]').select_option('판매액');f.locator('#relinkDashboardForm button[type=submit]').click()
  expect(f.locator('#openedDashboardName')).to_have_text('월간 현황');expect(f.locator('#board .board-card')).to_have_count(1)
  got=fr.evaluate("()=>({m:readMetrics(),src:findDataRecord(state.connectionId).originId||state.connectionId,d:readDashboards().map(d=>[d.name,d.dataSource.name,d.board[0].measure,d.board[0].metricId===readMetrics()[0].id])})")
  assert got['d']==[['월간 현황','운영 영업','판매액',True],['지역 비교','운영 영업','판매액',True]],got;assert len(got['m'])==1 and got['m'][0]['measure']=='판매액' and got['m'][0]['sourceId']==got['src'] and got['m'][0]['sheet']=='집계',got
  # Saving a local edit keeps the origin; a newer distributed version replaces it and keeps the data link.
  fr.evaluate("()=>{state.board[0].title='내 제목';saveDashboard('월간 현황','',true)}");assert fr.evaluate("readDashboards()[0].org.requestId")
  new=json.loads(text)['sections']['boards'];new['dashboards'][0]['board'][0]['title']='새 제목';sec={'boards':new}
  r=rpc('prod','req','bundle','submit',{'kind':'release','sections':sec,'checksum':'sha256:'+'0'*64,'reason':'개정'})['data'];rpc('prod','a1','bundle','approve',{'id':r['id']});assert rpc('prod','a2','bundle','approve',{'id':r['id']})['data']['status']=='applied'
  as_user('member');f.locator('#backToDashboards').click();expect(org.nth(0)).to_contain_text('새 버전 있음');expect(org.nth(1)).to_contain_text('사용 중')
  org.nth(0).get_by_role('button',name='조직 대시보드 새 버전으로 바꾸기').click();expect(org.nth(0)).to_contain_text('사용 중')
  assert fr.evaluate("(()=>{const d=readDashboards().find(x=>x.name==='월간 현황');return [d.board[0].title,d.board[0].measure,d.dataSource.name]})()")==['새 제목','판매액','운영 영업']
  fr.evaluate('()=>validateWorkspaceBundle(captureWorkspace())')
  # A failed signature on a stored request blocks approval in the browser even for an authorized approver.
  r=rpc('prod','req','bundle','submit',{'kind':'release','sections':{'approvals':{'projects':1}},'checksum':'sha256:'+'1'*64,'origin':'x','createdAt':'y','reason':'위조'})['data']
  settings(f);as_user('a1');req.get_by_role('button',name='설정 묶음 승인').click();expect(status).to_contain_text('checksum이 맞지 않아');assert rpc('prod','a1','bundle','state',{})['data']['open']['approvals']==[]
  req.get_by_role('textbox').fill('출처 불명');req.get_by_role('button',name='설정 묶음 반려').click();expect(status).to_contain_text('반려했습니다')
  # Rollback request from the history of the first apply.
  as_user('req');answers.append('원복');f.locator('#bundleHistory tr',has_text='개발계 설정 배포').get_by_role('button',name='되돌리기 요청').click();expect(status).to_contain_text('되돌리기 승인 요청');expect(req).to_contain_text('되돌리기 요청 · 승인 대기 (0/2)')
  assert not errors,errors;c.close();b.close()
 print('PASS settings bundle UI: export, comparison, separated approval, atomic apply, dashboard distribution with data mapping, update, rollback request',flush=True)

if __name__=='__main__':
 node=subprocess.Popen(['node','tests/fixtures/config_bundle_server.mjs'],cwd=ROOT,stdout=subprocess.PIPE,text=True)
 def rpc(server,user,fn,action,args):
  with urllib.request.urlopen(urllib.request.Request(url,json.dumps({'server':server,'user':user,'fn':fn,'action':action,'args':args}).encode())) as r:return json.load(r)
 s=ThreadingHTTPServer(('127.0.0.1',0),StudioHandler);Thread(target=s.serve_forever,daemon=True).start()
 try:
  line=node.stdout.readline()
  if not line.startswith('PORT '):sys.exit('test server did not start')
  url='http://127.0.0.1:'+line.split()[1]
  with tempfile.TemporaryDirectory() as tmp:run('http://127.0.0.1:'+str(s.server_port),rpc,tmp)
 finally:s.shutdown();node.terminate()
