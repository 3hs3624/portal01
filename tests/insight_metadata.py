"""Insight BI metadata engine regression: extension order, dataset/field IDs, JSON templates/rules, metrics and metadata packages."""
from threading import Thread
from http.server import ThreadingHTTPServer
from pathlib import Path
import json
from playwright.sync_api import sync_playwright,expect
from write_studio_blocks import StudioHandler,chromium_executable
ROOT=Path(__file__).resolve().parents[1]
GOLDEN=json.loads((ROOT/'tests/fixtures/insight_preset_golden.json').read_text(encoding='utf-8'))
HOST='<script>window.__portalAuthenticated=true;window.PortalUserId="insight-metadata"</script><iframe src="/portal01/apps/insight/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'

def open_app(browser,base):
 c=browser.new_context(viewport={'width':1400,'height':1000});page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 c.route('**/insight-host',lambda r:r.fulfill(content_type='text/html',body=HOST))
 page.goto(base+'/insight-host');f=page.frame_locator('iframe');f.locator('#board .board-card').first.wait_for(state='attached');fr=page.frames[1]
 fr.wait_for_function('()=>window.InsightExtensions&&typeof buildPreset==="function"')
 return c,page,f,fr,errors

def check_extensions(f,fr):
 M0={'edit-session','workspace-storage','navigation-state'}
 chains={x['name']:[c for c in x['chain'] if c.split('@')[0] in M0] for x in fr.evaluate('InsightExtensions.describe()')}
 assert chains['showPage']==['edit-session@10','workspace-storage@20','navigation-state@30'],chains
 for name in ['setDashboardEditing','selectConnectedData','applyPreset','applySavedDashboard','setData','openLibraryDashboard','saveDashboard','updateDashboardUI']:assert chains[name]==['edit-session@10'],(name,chains)
 for name in ['writeDashboards','registerConnectedData','removeConnectedData','commitDashboardMetadata']:assert chains[name]==['workspace-storage@20'],(name,chains)
 assert chains['initWorkspaceStorage']==['navigation-state@10'],chains
 f.locator('nav button[data-page=settings]').click();expect(f.locator('#pageTitle')).to_have_text('설정')
 f.locator('nav button[data-page=dashboards]').click();f.locator('#dashboardListRows tr').first.wait_for()
 fr.evaluate("showPage('dashboard')");f.locator('#editDashboard').click();expect(f.locator('#editDashboard')).to_have_attribute('aria-pressed','true')
 f.locator('#boardLayout').select_option('compact');f.locator('nav button[data-page=data]').click()
 expect(f.locator('#leaveDashboardDialog')).to_be_visible();f.locator('#stayDashboard').click();expect(f.locator('#dashboard')).to_be_visible()
 f.locator('nav button[data-page=data]').click();f.locator('#discardDashboard').click();expect(f.locator('#data')).to_be_visible()
 print('PASS M0 extension chains follow declared order and page/storage/edit hooks still run',flush=True)

def check_templates(f,fr):
 g=GOLDEN['sample']
 for id in ['basic1','basic2','basic3']:assert fr.evaluate('id=>buildPreset(id)',id)==g['presets'][id],id
 recs=fr.evaluate("()=>{recommendations();return [...document.querySelectorAll('#recommendations .rec')].map(b=>({label:b.querySelector('em').textContent,title:b.querySelector('b').textContent,reason:b.querySelector('small').textContent}))}")
 assert recs==[{k:r[k] for k in ['label','title','reason']} for r in g['recommendations']],recs
 options=fr.evaluate("[...document.querySelectorAll('#newDashboardTemplate option')].map(o=>[o.value,o.textContent])")
 assert options==[['basic1','기본1 · 종합 현황'],['basic2','기본2 · 추이·비교'],['basic3','기본3 · 분포·상세']],options
 assert fr.evaluate("PortalMetadata.package('insight').checksum").startswith('sha256:')
 print('PASS M2 sample data templates/recommendations equal the pre-M2 snapshot and the create dialog lists metadata templates',flush=True)

def add_metric_card(f,fr,dashboard,metric_name=None):
 fr.evaluate("showPage('dashboard')")
 if fr.evaluate('!dashboardState.editing'):f.locator('#editDashboard').click()
 f.locator('#openStudio').click();expect(f.locator('#studioDialog')).to_be_visible()
 if metric_name is None:
  f.locator('#measure').select_option('매출');f.locator('#aggregate').select_option('sum');f.locator('#saveMetric').click()
  expect(f.locator('#metricDialog')).to_be_visible();expect(f.locator('#metricImpact')).to_contain_text('필터 0개');f.locator('#metricName').fill('매출 합계');f.locator('#metricDialog button[type=submit]').click()
  expect(f.locator('#metricDialog')).to_be_hidden()
 else:
  f.locator('#metricSelect').select_option(label=metric_name+' · 합계(매출)')
 assert fr.evaluate('activeMetricId()')!='';f.locator('#pin').click();f.locator('#closeStudio').click()
 fr.evaluate("n=>{saveDashboard(n,'',false)}",dashboard)

def check_metrics(f,fr):
 add_metric_card(f,fr,'지표 A');add_metric_card(f,fr,'지표 B','매출 합계')
 id=fr.evaluate('readMetrics()[0].id');uses=fr.evaluate('id=>metricUsage(id).filter(u=>u.saved).map(u=>u.dashboard)',id)
 assert sorted(set(uses))==['지표 A','지표 B'],uses;n=len(uses)
 f.locator('nav button[data-page=data]').click()
 if f.locator('#leaveDashboardDialog').is_visible():f.locator('#discardDashboard').click()
 row=f.locator('#metricRows tr',has_text='매출 합계');expect(row).to_contain_text('합계(매출)');expect(row).to_contain_text(str(n)+'개 카드')
 row.get_by_role('button',name='매출 합계 지표 수정').click();expect(f.locator('#metricImpact')).to_contain_text('카드 '+str(n)+'개');f.locator('#metricAggregate').select_option('avg');f.locator('#metricDialog button[type=submit]').click()
 expect(row).to_contain_text('평균(매출)')
 cards=fr.evaluate("id=>readDashboards().flatMap(d=>d.board.filter(c=>c.metricId===id).map(c=>c.aggregate))",id);assert cards==['avg']*n,cards
 bundle=fr.evaluate('captureWorkspace()');assert bundle['metrics'][0]['aggregate']=='avg';fr.evaluate('w=>validateWorkspaceBundle(w)',bundle)
 # A new measure is added to the schema of every dashboard using the metric, so compatibility checks require it.
 other=fr.evaluate("profile().filter(c=>c.type==='number'&&c.name!=='매출').map(c=>c.name)[0]");assert other
 fr.evaluate("([id,col])=>{const m=readMetrics().find(x=>x.id===id);saveMetricDefinition({...m,measure:col})}",[id,other])
 assert all(fr.evaluate("([id,col])=>readDashboards().filter(d=>d.board.some(c=>c.metricId===id)).map(d=>d.schema.some(s=>s.name===col&&s.type==='number'))",[id,other]))
 fr.evaluate("id=>{const m=readMetrics().find(x=>x.id===id);saveMetricDefinition({...m,measure:'매출'})}",id)
 # Renaming the measure column in the data detail window renames the metric's measure too.
 fr.evaluate("()=>{if(dashboardState.editing){dashboardState.editing=false;syncEditMode()}}")
 rename="([a,b])=>{const r=findDataRecord(state.connectionId),t=r.sheets[state.sheet];applyDetailTable({id:r.id,sheet:state.sheet},{revision:detailRevision(r,state.sheet),table:{columns:t.columns.map(c=>c===a?b:c),rows:t.rows},mapping:{[a]:b}})}"
 fr.evaluate(rename,['매출','매출액']);assert fr.evaluate("id=>readMetrics().find(m=>m.id===id).measure",id)=='매출액'
 fr.evaluate(rename,['매출액','매출']);assert fr.evaluate("id=>readMetrics().find(m=>m.id===id).measure",id)=='매출'
 return id

def check_field_ids(f,fr):
 fr.evaluate("()=>{if(dashboardState.editing){dashboardState.editing=false;syncEditMode()}}")
 ids=fr.evaluate('dataset().fieldIds');cols=fr.evaluate('dataset().columns');assert len(ids)==len(cols) and len(set(ids))==len(ids) and all(i.startswith('f_') for i in ids),ids
 sales=fr.evaluate("fieldIdOf(dataset(),'매출')")
 fr.evaluate("()=>{selectConnectedData(JSON.stringify([state.connectionId,state.sheet]));applyPreset('basic1',false);saveDashboard('열 ID 대시보드','',false)}")
 rec=fr.evaluate("readDashboards().find(d=>d.name==='열 ID 대시보드')");assert any(c['name']=='매출' and c['fieldId']==sales for c in rec['schema']),rec['schema']
 # Metric on 매출 follows the rename through its fieldId.
 fr.evaluate("saveMetricDefinition({name:'매출 합계',sourceId:state.connectionId,sheet:state.sheet,measure:'매출',aggregate:'sum',cardFilters:[{column:'매출',op:Object.keys(CARD_FILTER_OPERATORS)[0],value:'0'}]})")
 # Rename 매출 -> 매출액 through the data detail save path: the id is kept.
 fr.evaluate("()=>{const r=findDataRecord(state.connectionId),t=r.sheets[state.sheet];applyDetailTable({id:r.id,sheet:state.sheet},{revision:detailRevision(r,state.sheet),table:{columns:t.columns.map(c=>c==='매출'?'매출액':c),rows:t.rows},mapping:{'매출':'매출액'}})}")
 assert fr.evaluate("fieldIdOf(dataset(),'매출액')")==sales
 assert fr.evaluate("readMetrics().find(m=>m.name==='매출 합계').measure")=='매출액'
 assert fr.evaluate("readMetrics().find(m=>m.name==='매출 합계').cardFilters[0].column")=='매출액'
 # A field id found in the sheet wins over a stored name that now belongs to another column.
 other=fr.evaluate("dataset().columns.find(c=>c!=='매출액')")
 got=fr.evaluate("o=>{const d=JSON.parse(JSON.stringify(readDashboards().find(x=>x.name==='열 ID 대시보드')));d.id='tmp-reused';d.schema=[{name:o,type:'number',fieldId:fieldIdOf(dataset(),'매출액')}];dashboardCompatibility(d);return d.schema[0].name}",other)
 assert got=='매출액',got
 rec=fr.evaluate("readDashboards().find(d=>d.name==='열 ID 대시보드')");assert any(c['name']=='매출액' and c['fieldId']==sales for c in rec['schema']),rec['schema']
 # A stale record still naming 매출 (for example restored from an older copy) reconnects by fieldId when opened.
 fr.evaluate("()=>{const all=readDashboards(),d=all.find(x=>x.name==='열 ID 대시보드');const stale=JSON.parse(JSON.stringify(d).replaceAll('\"매출액\"','\"매출\"'));writeDashboards(all.map(x=>x.id===d.id?stale:x));applySavedDashboard(d.id)}")
 assert fr.evaluate("dashboardState.name")=='열 ID 대시보드',fr.evaluate('dashboardState.name')
 assert '매출' not in fr.evaluate("readDashboards().find(d=>d.name==='열 ID 대시보드').schema.map(c=>c.name)")
 # Relink to another source whose column is named differently: map the missing column explicitly.
 fr.evaluate("()=>{const t=dataset();setData('교체 원본',{Sheet1:{columns:t.columns.map(c=>c==='매출액'?'Revenue':c),rows:t.rows}},'relink-test')}")
 did=fr.evaluate("readDashboards().find(d=>d.name==='열 ID 대시보드').id")
 fr.evaluate('id=>openRelinkDashboard(id)',did)
 f.locator('#relinkDashboardSource').select_option(label='교체 원본 / Sheet1')
 row=f.locator('#relinkMapping select[data-column="매출액"]');expect(row).to_be_visible();f.locator('#relinkDashboardForm button[type=submit]').click()
 expect(f.locator('#relinkDashboardError')).to_contain_text('연결할 열을 모두 선택')
 # A column the dashboard already uses by its own name cannot also be the target of a missing column.
 taken=fr.evaluate("()=>{const d=readDashboards().find(x=>x.name==='열 ID 대시보드'),opts=[...document.querySelectorAll('#relinkMapping select[data-column=\"매출액\"] option')].map(o=>o.value);return d.schema.map(c=>c.name).find(n=>n!=='매출액'&&opts.includes(n))||''}")
 assert taken,'basic1 uses another numeric column'
 row.select_option(taken);f.locator('#relinkDashboardForm button[type=submit]').click();expect(f.locator('#relinkDashboardError')).to_contain_text('이미 같은 이름')
 row.select_option('Revenue');f.locator('#relinkDashboardForm button[type=submit]').click();expect(f.locator('#relinkDashboardDialog')).to_be_hidden()
 rec=fr.evaluate("readDashboards().find(d=>d.name==='열 ID 대시보드')");assert rec['dataSource']['name']=='교체 원본' and any(c['name']=='Revenue' for c in rec['schema']),rec['schema']
 assert fr.evaluate("state.name")=='교체 원본' and 'Revenue' in fr.evaluate("JSON.stringify(state.board)")
 # Legacy record without dataSource.id is linked once to the single matching source.
 fr.evaluate("()=>{const d=readDashboards()[0];writeDashboards([...readDashboards(),{...d,id:'legacy-1',name:'이전 대시보드',dataSource:{name:'교체 원본',sheet:'Sheet1'}}])}")
 assert fr.evaluate('migrateLegacyDashboardLinks()')==1 and fr.evaluate("readDashboards().find(d=>d.id==='legacy-1').dataSource.id")
 assert fr.evaluate("captureWorkspace().sources.every(s=>Object.values(s.sheets).every(t=>!t.columns.length||t.fieldIds.length===t.columns.length))")
 print('PASS M1 field ids survive rename, metrics/dashboards follow by id, relink maps missing columns, legacy links migrate',flush=True)

def check_metadata_admin(f,fr,tmp):
 import json,os
 fr.evaluate("()=>{if(dashboardState.editing){dashboardState.editing=false;syncEditMode()}}")
 f.locator('nav button[data-page=settings]').click()
 if f.locator('#leaveDashboardDialog').is_visible():f.locator('#discardDashboard').click()
 rows=f.locator('#metadataRows tr');expect(rows).to_have_count(2);expect(rows.nth(1)).to_contain_text('기본 정의')
 expect(f.locator('#metadataHistory')).to_contain_text('변경 이력이 없습니다')
 # Insight validator is registered: a template with an unknown layout is rejected before it becomes a draft.
 bad=json.loads(fr.evaluate("PortalMetadata.exportPackage('insight')"));bad['packageVersion']='1.0.1';bad['definitions']['templates'][0]['layout']='wide';bad.pop('checksum')
 path=os.path.join(tmp,'bad.json');open(path,'w',encoding='utf-8').write(json.dumps(bad,ensure_ascii=False))
 f.get_by_role('button',name='Insight BI 패키지 가져오기').click();f.locator('#metadataFile').set_input_files(path)
 expect(f.locator('#metadataStatus')).to_contain_text('레이아웃 오류');expect(f.locator('#metadataDrafts .metadata-draft')).to_have_count(0)
 # A different major version is refused.
 pkg=json.loads(fr.evaluate("PortalMetadata.exportPackage('projects')"));major=dict(pkg,packageVersion='2.0.0');path=os.path.join(tmp,'major.json');open(path,'w',encoding='utf-8').write(json.dumps(major,ensure_ascii=False))
 f.get_by_role('button',name='Project Management 패키지 가져오기').click();f.locator('#metadataFile').set_input_files(path);expect(f.locator('#metadataStatus')).to_contain_text('주 버전')
 # A tampered checksum is refused.
 pkg['packageVersion']='1.1.0';pkg['definitions']['policies']['delayGapPoints']['value']=5;path=os.path.join(tmp,'tampered.json');open(path,'w',encoding='utf-8').write(json.dumps(pkg,ensure_ascii=False))
 f.get_by_role('button',name='Project Management 패키지 가져오기').click();f.locator('#metadataFile').set_input_files(path);expect(f.locator('#metadataStatus')).to_contain_text('checksum')
 # Valid draft -> review -> release with a reason.
 pkg.pop('checksum');open(path,'w',encoding='utf-8').write(json.dumps(pkg,ensure_ascii=False))
 f.get_by_role('button',name='Project Management 패키지 가져오기').click();f.locator('#metadataFile').set_input_files(path)
 draft=f.locator('#metadataDrafts .metadata-draft');expect(draft).to_contain_text('초안 1.1.0 · 초안');expect(draft).to_contain_text('policies.delayGapPoints 변경')
 draft.get_by_role('button',name='projects 초안 검토 요청').click();expect(draft).to_contain_text('검토 중')
 draft.get_by_role('button',name='projects 초안 배포').click();expect(f.locator('#metadataStatus')).to_contain_text('변경 사유');assert fr.evaluate("PortalMetadata.source('projects')")=='default'
 draft.get_by_role('textbox').fill('지연 기준 5%p로 강화');draft.get_by_role('button',name='projects 초안 배포').click()
 expect(f.locator('#metadataStatus')).to_contain_text('1.1.0을(를) 배포');expect(rows.nth(1)).to_contain_text('사용자 배포');expect(rows.nth(1)).to_contain_text('1.1.0')
 assert fr.evaluate("PortalMetadata.definitions('projects').policies.delayGapPoints.value")==5
 hist=f.locator('#metadataHistory tr');expect(hist).to_have_count(1);expect(hist.first).to_contain_text('지연 기준 5%p로 강화');expect(hist.first).to_contain_text('현재 적용')
 # Reset to the default, then roll back to the released 1.1.0.
 f.get_by_role('button',name='Project Management 기본 정의로 되돌리기').click();expect(rows.nth(1)).to_contain_text('기본 정의');expect(hist).to_have_count(2)
 f.get_by_role('button',name='1.1.0 상태로 되돌리기').click();expect(rows.nth(1)).to_contain_text('사용자 배포');expect(hist).to_have_count(3)
 assert fr.evaluate("PortalMetadata.definitions('projects').policies.delayGapPoints.value")==5
 # A corrupted stored override falls back to the default without breaking the app.
 fr.evaluate("()=>{const s=JSON.parse(localStorage.getItem('portal-metadata-packages-v1'));s.projects.active.definitions.policies.delayGapPoints.value=-1;s.projects.active.checksum='sha256:x';localStorage.setItem('portal-metadata-packages-v1',JSON.stringify(s));renderMetadataAdmin()}")
 assert fr.evaluate("PortalMetadata.source('projects')")=='default';expect(rows.nth(1)).to_contain_text('저장된 패키지 오류')
 print('PASS M5 metadata packages: import validation, draft -> review -> release with reason, history, reset and rollback',flush=True)

def run(base):
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
  c,page,f,fr,errors=open_app(b,base)
  check_extensions(f,fr)
  check_templates(f,fr)
  page.on('dialog',lambda d:d.accept())
  id=check_metrics(f,fr)
  f.locator('#metricRows').get_by_role('button',name='매출 합계 지표 삭제').click();expect(f.locator('#metricRows')).to_contain_text('정의된 지표가 없습니다')
  left=fr.evaluate("id=>readDashboards().flatMap(d=>d.board.filter(c=>c.measure==='매출'&&c.aggregate==='avg'&&!c.metricId&&c.type).length?[d.name]:[])",id);assert sorted(left)==['지표 A','지표 B'],left
  check_field_ids(f,fr)
  import tempfile
  with tempfile.TemporaryDirectory() as tmp:check_metadata_admin(f,fr,tmp)
  print('PASS M3 metric saved from Chart Studio, reused on two dashboards, edit updates both, delete keeps values and unlinks',flush=True)
  assert not errors,errors;c.close();b.close()

if __name__=='__main__':
 s=ThreadingHTTPServer(('127.0.0.1',0),StudioHandler);Thread(target=s.serve_forever,daemon=True).start()
 try:run('http://127.0.0.1:'+str(s.server_port))
 finally:s.shutdown()
