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

# M6: a portal host with an in-memory stand-in for the portal_metadata RPC (the SQL itself is tested in metadata_governance_sql.mjs).
ORG_HOST='''<meta charset="utf-8"><script>window.__portalAuthenticated=true;window.PortalUserId="insight-metadata-org";window.__metaUser="req";
(()=>{const db={active:{},requests:[]},names={req:"요청자",appr:"승인자"},perms={req:{canRequest:true,canApprove:false},appr:{canRequest:false,canApprove:true}};
const fail=m=>{throw Object.assign(Error(m),{code:"42501"})},now=()=>new Date().toISOString(),view=(r,uid,full)=>({...r,requestedBy:names[r.by],requestedByMe:r.by===uid,decidedBy:r.decider?names[r.decider]:null,...(full?{}:{package:undefined})});
window.PortalMetadataAPI={async request(action,args){const uid=window.__metaUser,p=perms[uid];
 if(action==="active")return {configured:true,apps:["insight","projects"],packages:JSON.parse(JSON.stringify(db.active))};
 if(action==="state")return {configured:true,...p,active:Object.fromEntries(Object.entries(db.active).map(([a,x])=>[a,{packageVersion:x.packageVersion,checksum:x.checksum,requestId:x.requestId}])),open:db.requests.filter(r=>r.status==="review").map(r=>view(r,uid,true)),history:db.requests.filter(r=>r.status!=="review").reverse().map(r=>view(r,uid))};
 if(action==="submit"){if(!p.canRequest)fail("요청 권한 없음");const cur=db.active[args.app];let pkg=args.package||null,kind=args.kind;if(kind==="rollback"){pkg=db.requests.find(r=>r.id===args.target).package;if(!pkg)kind="reset"}
  const r={id:"req-"+(db.requests.length+1),app:args.app,kind,status:"review",package:pkg,packageVersion:pkg?.packageVersion,checksum:pkg?.checksum,baseVersion:cur?.package?cur.packageVersion:"default",changes:args.changes||[],reason:args.reason,by:uid,requestedAt:now(),decisionNote:""};db.requests.push(r);return view(r,uid)}
 const r=db.requests.find(x=>x.id===args.id);
 if(action==="withdraw"){r.status="withdrawn";r.decidedAt=now();return view(r,uid)}
 if(!p.canApprove)fail("승인 권한 없음");if(r.by===uid)fail("본인이 요청한 변경은 승인·반려할 수 없습니다.");
 r.decider=uid;r.decidedAt=now();r.decisionNote=args.note||"";
 if(action==="reject"){r.status="rejected";return view(r,uid)}
 r.status="applied";db.active[r.app]={package:r.package,checksum:r.checksum,packageVersion:r.packageVersion,requestId:r.id,appliedAt:now()};return view(r,uid)}};})();
</script><iframe src="/portal01/apps/insight/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'''

def check_metadata_org(b,base,tmp):
 import json,os
 c=b.new_context(viewport={'width':1400,'height':1000});page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 answers=[];page.on('dialog',lambda d:d.accept(answers.pop(0)) if d.type=='prompt' else d.accept())
 c.route('**/insight-org-host',lambda r:r.fulfill(content_type='text/html',body=ORG_HOST))
 page.goto(base+'/insight-org-host');f=page.frame_locator('iframe');f.locator('#board .board-card').first.wait_for(state='attached');fr=page.frames[1]
 fr.wait_for_function('()=>window.PortalMetadata&&typeof loadMetadataOrg==="function"')
 f.locator('nav button[data-page=settings]').click();mode=f.locator('#metadataMode')
 expect(mode).to_contain_text('조직 승인 절차 사용 중');expect(mode).to_contain_text('변경 요청 있음 · 승인·적용 없음')
 rows=f.locator('#metadataRows tr');expect(rows.nth(1)).to_contain_text('기본 정의(조직)');expect(f.locator('#metadataHistory')).to_contain_text('조직 변경 기록이 없습니다')
 pkg=json.loads(fr.evaluate("PortalMetadata.exportPackage('projects')"));pkg.pop('checksum');pkg['packageVersion']='1.1.0';pkg['definitions']['policies']['delayGapPoints']['value']=5
 path=os.path.join(tmp,'org.json');open(path,'w',encoding='utf-8').write(json.dumps(pkg,ensure_ascii=False))
 f.get_by_role('button',name='Project Management 패키지 가져오기').click();f.locator('#metadataFile').set_input_files(path)
 draft=f.locator('#metadataDrafts .metadata-draft');expect(draft).to_contain_text('승인 요청 전');expect(draft.get_by_role('button',name='projects 초안 검토 요청')).to_have_count(0)
 draft.get_by_role('button',name='projects 초안 승인 요청').click();expect(f.locator('#metadataStatus')).to_contain_text('변경 사유')
 draft.get_by_role('textbox').fill('지연 기준 5%p로 강화');draft.get_by_role('button',name='projects 초안 승인 요청').click()
 expect(f.locator('#metadataStatus')).to_contain_text('승인 요청을 올렸습니다');expect(draft).to_have_count(0)
 req=f.locator('#metadataRequests .metadata-request');expect(req).to_contain_text('승인 대기');expect(req).to_contain_text('policies.delayGapPoints 변경');expect(req).to_contain_text('본인 요청은 승인할 수 없습니다')
 expect(req.get_by_role('button',name='projects 요청 승인')).to_have_count(0);assert fr.evaluate("PortalMetadata.source('projects')")=='default'
 # The approver (a different user) rejects only with a note, then approves; the package applies to the organization.
 page.evaluate("window.__metaUser='appr'");fr.evaluate('loadMetadataOrg()');expect(mode).to_contain_text('변경 요청 없음 · 승인·적용 있음')
 expect(rows.nth(1).get_by_role('button',name='Project Management 패키지 가져오기')).to_have_count(0)
 req.get_by_role('button',name='projects 요청 반려').click();expect(f.locator('#metadataStatus')).to_contain_text('반려 사유')
 req.get_by_role('textbox').fill('영향 검토 완료');req.get_by_role('button',name='projects 요청 승인').click()
 expect(f.locator('#metadataStatus')).to_contain_text('조직 전체에 적용');expect(rows.nth(1)).to_contain_text('조직 승인 패키지');expect(rows.nth(1)).to_contain_text('1.1.0');expect(rows.nth(1)).to_contain_text('다시 열면 반영')
 assert fr.evaluate("PortalMetadata.latest('projects').definitions.policies.delayGapPoints.value")==5
 # The open app keeps its startup definitions until reload (template pickers and builders stay consistent).
 assert fr.evaluate("PortalMetadata.definitions('projects').policies.delayGapPoints.value")==10
 hist=f.locator('#metadataHistory tr');expect(hist).to_have_count(1);expect(hist.first).to_contain_text('배포 · 적용');expect(hist.first).to_contain_text('요청 요청자 · 승인 승인자');expect(hist.first).to_contain_text('현재 적용')
 expect(f.locator('#portalMetadataNotice')).to_contain_text('다시 열면 반영')
 # Reset and rollback are requests that the approver applies.
 page.evaluate("window.__metaUser='req'");fr.evaluate('loadMetadataOrg()');expect(mode).to_contain_text('변경 요청 있음')
 answers.append('고객사 기본 체계로 복귀');rows.nth(1).get_by_role('button',name='Project Management 기본 정의로 되돌리기').click()
 expect(f.locator('#metadataStatus')).to_contain_text('기본 정의로 되돌리는 승인 요청');expect(req).to_contain_text('기본으로 요청')
 page.evaluate("window.__metaUser='appr'");fr.evaluate('loadMetadataOrg()');req.get_by_role('button',name='projects 요청 승인').click()
 expect(rows.nth(1)).to_contain_text('기본 정의(조직)');expect(hist).to_have_count(2);assert fr.evaluate("PortalMetadata.source('projects')")=='default'
 page.evaluate("window.__metaUser='req'");fr.evaluate('loadMetadataOrg()');expect(hist.nth(1)).to_contain_text('배포 · 적용')
 answers.append('1.1.0 재적용');hist.nth(1).get_by_role('button',name='1.1.0 상태로 되돌리기 요청').click();expect(req).to_contain_text('되돌림 요청')
 page.evaluate("window.__metaUser='appr'");fr.evaluate('loadMetadataOrg()');req.get_by_role('button',name='projects 요청 승인').click()
 expect(rows.nth(1)).to_contain_text('조직 승인 패키지');expect(hist).to_have_count(3);assert fr.evaluate("PortalMetadata.latest('projects').definitions.policies.delayGapPoints.value")==5
 # After reload the app starts on the approved organization package.
 fr.evaluate('window.__beforeReload=1;location.reload()');fr=page.frames[1];fr.wait_for_function('()=>!window.__beforeReload&&window.PortalMetadata&&typeof loadMetadataOrg==="function"')
 assert fr.evaluate("PortalMetadata.definitions('projects').policies.delayGapPoints.value")==5;assert fr.evaluate("PortalMetadata.source('projects')")=='organization'
 assert fr.evaluate("(()=>{try{PortalMetadata.release('projects','x');return 'released'}catch(e){return e.message}})()").startswith('조직 승인 절차')
 assert not errors,errors;c.close()
 print('PASS M6 organization metadata: request with reason, requester cannot approve, approver rejects with note or approves, organization-wide apply, reset/rollback requests, server history',flush=True)

# M7: CAB count, scheduled apply and emergency change with post-implementation review, against an in-memory stand-in
# for the M7 portal_metadata RPC (the SQL itself is tested in metadata_change_control_sql.mjs).
M7_HOST='''<meta charset="utf-8"><script>window.__portalAuthenticated=true;window.PortalUserId="insight-metadata-m7";window.__metaUser="admin";
(()=>{const db=window.__metaDb={active:{},requests:[],policies:{insight:1,projects:1}},names={admin:"관리자",req:"요청자",a1:"승인1",a2:"승인2"};
const perms={admin:{canRequest:true,canApprove:true,canEmergency:true,canPolicy:true},req:{canRequest:true,canApprove:false,canEmergency:false,canPolicy:false},a1:{canRequest:false,canApprove:true,canEmergency:false,canPolicy:false},a2:{canRequest:false,canApprove:true,canEmergency:false,canPolicy:false}};
const fail=m=>{throw Object.assign(Error(m),{code:"42501"})},now=()=>new Date().toISOString();
const view=(r,uid,full)=>({...r,requestedBy:names[r.by],requestedByMe:r.by===uid,decidedBy:r.decider?names[r.decider]:null,approvals:r.votes.map(v=>({by:names[v.uid],me:v.uid===uid,at:v.at,note:v.note})),approvedByMe:r.votes.some(v=>v.uid===uid),
 postReviewRequired:r.urgency==="emergency"&&r.status==="applied"&&!r.post,postReview:r.post?{by:names[r.post.uid],at:r.post.at,note:r.post.note}:null,...(full?{}:{package:undefined})});
const apply=r=>{r.status="applied";r.appliedAt=now();db.active[r.app]={package:r.package,checksum:r.checksum,packageVersion:r.packageVersion,requestId:r.id,appliedAt:r.appliedAt}};
window.PortalMetadataAPI={async request(action,args){const uid=window.__metaUser,p=perms[uid];
 for(const r of db.requests)if(r.status==="scheduled"&&new Date(r.applyAt)<=new Date())apply(r);
 if(action==="active")return {configured:true,apps:["insight","projects"],packages:JSON.parse(JSON.stringify(db.active))};
 if(action==="state")return {configured:true,changeControl:2,...p,approverCount:3,policies:{...db.policies},active:Object.fromEntries(Object.entries(db.active).map(([a,x])=>[a,{packageVersion:x.packageVersion,checksum:x.checksum,requestId:x.requestId}])),
  open:db.requests.filter(r=>["review","scheduled"].includes(r.status)).map(r=>view(r,uid,true)),postReview:db.requests.filter(r=>r.urgency==="emergency"&&r.status==="applied"&&!r.post).map(r=>view(r,uid)),
  history:db.requests.filter(r=>!["review","scheduled"].includes(r.status)).reverse().map(r=>view(r,uid))};
 if(action==="policy"){if(!p.canPolicy)fail("정책 권한 없음");db.policies[args.app]=args.requiredApprovals;return {app:args.app,requiredApprovals:args.requiredApprovals}}
 if(action==="submit"){if(!p.canRequest)fail("요청 권한 없음");if(args.urgency==="emergency"&&!p.canEmergency)fail("긴급 권한 없음");const cur=db.active[args.app];let pkg=args.package||null,kind=args.kind;if(kind==="rollback"){pkg=db.requests.find(r=>r.id===args.target).package;if(!pkg)kind="reset"}
  const urgency=args.urgency||"normal",r={id:"m7-"+(db.requests.length+1),app:args.app,kind,urgency,requiredApprovals:urgency==="emergency"?1:db.policies[args.app],applyAt:args.applyAt||null,status:"review",package:pkg,packageVersion:pkg?.packageVersion,checksum:pkg?.checksum,baseVersion:cur?.package?cur.packageVersion:"default",changes:args.changes||[],reason:args.reason,by:uid,requestedAt:now(),decisionNote:"",outcomeNote:"",votes:[]};db.requests.push(r);return view(r,uid)}
 const r=db.requests.find(x=>x.id===args.id);
 if(action==="cancel"){r.status="withdrawn";r.outcomeNote=args.note;return view(r,uid)}
 if(!p.canApprove)fail("승인 권한 없음");if(r.by===uid)fail("본인 요청");
 if(action==="post_review"){r.post={uid,at:now(),note:args.note};return view(r,uid)}
 if(action==="reject"){r.status="rejected";r.decider=uid;r.decidedAt=now();r.decisionNote=args.note;return view(r,uid)}
 r.votes.push({uid,at:now(),note:args.note||""});
 if(r.votes.length>=r.requiredApprovals){r.decider=uid;r.decidedAt=now();r.decisionNote=args.note||"";if(r.applyAt&&new Date(r.applyAt)>new Date())r.status="scheduled";else apply(r)}
 return view(r,uid)}};})();
</script><iframe src="/portal01/apps/insight/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'''

def check_metadata_m7(b,base,tmp):
 import json,os
 c=b.new_context(viewport={'width':1400,'height':1000});page=c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 answers=[];page.on('dialog',lambda d:d.accept(answers.pop(0)) if d.type=='prompt' else d.accept())
 c.route('**/insight-m7-host',lambda r:r.fulfill(content_type='text/html',body=M7_HOST))
 page.goto(base+'/insight-m7-host');f=page.frame_locator('iframe');f.locator('#board .board-card').first.wait_for(state='attached');fr=page.frames[1]
 fr.wait_for_function('()=>window.PortalMetadata&&typeof loadMetadataOrg==="function"')
 f.locator('nav button[data-page=settings]').click();mode=f.locator('#metadataMode');status=f.locator('#metadataStatus')
 def as_user(u):page.evaluate(f"window.__metaUser='{u}'");fr.evaluate('loadMetadataOrg()')
 # Policy: the admin (meta.policy) sets a CAB of two approvers for Project Management; the max follows the approvers.
 expect(mode).to_contain_text('긴급 변경 있음 · 승인 정책 있음');policy=f.locator('#metadataPolicy');expect(policy).to_contain_text('승인 권한자 3명 중 최대 2명')
 row=policy.locator('[data-metadata-app=projects]');assert row.get_by_role('combobox').locator('option[value="3"]').is_disabled()
 row.get_by_role('combobox').select_option('2');row.get_by_role('button',name='Project Management 필요 승인 수 저장').click()
 expect(status).to_contain_text('필요 승인을 2명으로');expect(mode).to_contain_text('Project Management 2명')
 # The requester (no meta.emergency) schedules a normal change one day ahead.
 as_user('req');expect(policy).to_be_empty();expect(mode).to_contain_text('긴급 변경 없음')
 pkg=json.loads(fr.evaluate("PortalMetadata.exportPackage('projects')"));pkg.pop('checksum');pkg['packageVersion']='1.2.0';pkg['definitions']['policies']['delayGapPoints']['value']=6
 path=os.path.join(tmp,'m7.json');open(path,'w',encoding='utf-8').write(json.dumps(pkg,ensure_ascii=False))
 f.get_by_role('button',name='Project Management 패키지 가져오기').click();f.locator('#metadataFile').set_input_files(path)
 draft=f.locator('#metadataDrafts .metadata-draft');urg=draft.get_by_role('combobox',name='projects 변경 유형')
 expect(urg.locator('option')).to_have_count(1);expect(urg).to_contain_text('일반 변경 · 승인 2명')
 when=fr.evaluate("(()=>{const d=new Date(Date.now()+864e5);d.setSeconds(0,0);const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`})()")
 draft.get_by_label('projects 적용 예정 시각').fill(when);draft.get_by_label('projects 변경 사유').fill('월말 마감 후 지연 기준 6%p')
 draft.get_by_role('button',name='projects 초안 승인 요청').click();expect(status).to_contain_text('승인자 2명이 승인하면');expect(status).to_contain_text('에 조직 전체에 적용')
 req=f.locator('#metadataRequests .metadata-request');expect(req).to_contain_text('승인 대기 (0/2)');expect(req).to_contain_text('적용 예정')
 # CAB: the first approver records a vote; the second completes it and the change waits for its time.
 as_user('a1');req.get_by_role('button',name='projects 요청 승인').click();expect(status).to_contain_text('승인했습니다(1/2)')
 expect(req).to_contain_text('승인 대기 (1/2)');expect(req).to_contain_text('다른 승인자 1명의 승인을 기다립니다');expect(req.get_by_role('button',name='projects 요청 반려')).to_have_count(0)
 as_user('a2');btn=req.get_by_role('button',name='projects 요청 승인');expect(btn).to_have_text('승인·예약');btn.click();expect(status).to_contain_text('에 적용됩니다')
 expect(req).to_contain_text('적용 예약');expect(req.get_by_role('button',name='projects 예약 취소')).to_have_count(1);assert fr.evaluate("PortalMetadata.source('projects')")=='default'
 req.get_by_role('button',name='projects 예약 취소').click();expect(status).to_contain_text('예약 취소 사유')
 # When the time comes, the first call applies it.
 page.evaluate("window.__metaDb.requests[0].applyAt=new Date(Date.now()-6e4).toISOString()");fr.evaluate('loadMetadataOrg()')
 rows=f.locator('#metadataRows tr');expect(rows.nth(1)).to_contain_text('1.2.0');expect(req).to_have_count(0)
 hist=f.locator('#metadataHistory tr');expect(hist.first).to_contain_text('배포 · 적용');expect(hist.first).to_contain_text('승인 승인1·승인2');expect(hist.first).to_contain_text('예약')
 # Emergency: the admin requests a reset as an emergency; one approver applies it at once; another reviews afterwards.
 as_user('admin');answers.append('운영 장애로 즉시 원복');rows.nth(1).get_by_role('button',name='Project Management 기본 정의로 되돌리기').click()
 expect(status).to_contain_text('긴급 변경 요청을 올렸습니다');expect(req).to_contain_text('긴급 기본으로 요청 · 승인 대기 (0/1)');expect(req).to_contain_text('본인 요청은 승인할 수 없습니다')
 as_user('a1');btn=req.get_by_role('button',name='projects 요청 승인');expect(btn).to_have_text('승인·적용');btn.click();expect(status).to_contain_text('사후 검토가 필요합니다')
 post=f.locator('#metadataRequests [data-status=post-review]');expect(post).to_contain_text('사후 검토 필요');expect(rows.nth(1)).to_contain_text('기본 정의(조직)')
 as_user('admin');expect(post).to_contain_text('다른 승인자가 사후 검토합니다');expect(post.get_by_role('button')).to_have_count(0)
 as_user('a2');post.get_by_role('button',name='projects 긴급 변경 사후 검토').click();expect(status).to_contain_text('사후 검토 의견을 입력')
 post.get_by_role('textbox').fill('장애 원인 확인, 변경 기록 등록');post.get_by_role('button',name='projects 긴급 변경 사후 검토').click()
 expect(status).to_contain_text('사후 검토를 기록');expect(post).to_have_count(0);expect(hist.first).to_contain_text('긴급 기본으로 · 적용 · 사후 검토 완료');expect(hist.first).to_contain_text('사후 검토 승인2')
 assert not errors,errors;c.close()
 print('PASS M7 change control: CAB policy and votes, scheduled apply, emergency change with post-implementation review',flush=True)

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
  with tempfile.TemporaryDirectory() as tmp:check_metadata_admin(f,fr,tmp);check_metadata_org(b,base,tmp);check_metadata_m7(b,base,tmp)
  print('PASS M3 metric saved from Chart Studio, reused on two dashboards, edit updates both, delete keeps values and unlinks',flush=True)
  assert not errors,errors;c.close();b.close()

if __name__=='__main__':
 s=ThreadingHTTPServer(('127.0.0.1',0),StudioHandler);Thread(target=s.serve_forever,daemon=True).start()
 try:run('http://127.0.0.1:'+str(s.server_port))
 finally:s.shutdown()
