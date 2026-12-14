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
 chains={x['name']:x['chain'] for x in fr.evaluate('InsightExtensions.describe()')}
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
  print('PASS M3 metric saved from Chart Studio, reused on two dashboards, edit updates both, delete keeps values and unlinks',flush=True)
  assert not errors,errors;c.close();b.close()

if __name__=='__main__':
 s=ThreadingHTTPServer(('127.0.0.1',0),StudioHandler);Thread(target=s.serve_forever,daemon=True).start()
 try:run('http://127.0.0.1:'+str(s.server_port))
 finally:s.shutdown()
