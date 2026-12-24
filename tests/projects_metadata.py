"""Metadata engine M4: Project Management status codes and schedule thresholds come from the metadata package.

1. With the packaged default, the status pickers and status() keep the pre-M4 values.
2. With a changed package (one code retired, a new code, a lower delay gap), the pickers and status() follow it
   without code changes, and a project that already uses the retired code keeps it in its form.
"""
from threading import Thread
from http.server import ThreadingHTTPServer
import base64,json
from pathlib import Path
from playwright.sync_api import sync_playwright
from write_studio_blocks import StudioHandler,chromium_executable

ROOT=Path(__file__).resolve().parents[1]
BEFORE=['제안','착수 준비','진행 중','검수','완료','보류']
HOST='<script>window.__portalAuthenticated=true;window.PortalUserId="projects-metadata-test"</script><iframe src="/portal01/apps/projects/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'


def changed_defaults():
 data={f.stem:json.loads(f.read_text(encoding='utf-8')) for f in sorted((ROOT/'metadata').glob('*.json'))}
 d=data['projects']['definitions'];vals=d['codeSets']['projectStatus']['values']
 for v in vals:
  if v['code']=='보류':v['active']=False
 vals.append({'code':'재착수','tone':'warn','order':7,'active':True})
 d['policies']['delayGapPoints']['value']=5;d['policies']['wbsWarnGapPoints']['value']=3;d['policies']['wbsDangerGapPoints']['value']=7
 return 'window.PortalMetadataDefaults='+json.dumps(data,ensure_ascii=False)+';'


def open_app(browser,base,override=None):
 c=browser.new_context(viewport={'width':1400,'height':900});page=c.new_page();errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 c.route('**/projects-host',lambda r:r.fulfill(content_type='text/html',body=HOST))
 if override:c.route('**/metadata-defaults.js*',lambda r:r.fulfill(content_type='text/javascript',body=override))
 page.goto(base+'/portal01/projects-host');page.frame_locator('iframe').locator('#p-pstat').wait_for(state='attached')
 fr=page.frames[1];fr.wait_for_function("document.querySelectorAll('#p-pstat option').length>0")
 return c,fr,errors


def restore(fr,projects):
 rows=[{'id':'PRJ20261214'+str(i).zfill(6)+'m','name':name,'client':'고객사','startDate':'2000-01-01','endDate':'2999-12-31','pstatus':pst,'createdAt':'2026-12-14T00:00:00Z','summary':{'base':'2026-12-14','plan':plan,'actual':actual}} for i,(name,pst,plan,actual) in enumerate(projects)]
 workspace={'format':'wbs-pm-cloud','version':1,'directories':['projects'],'files':[{'path':'projects/'+r['id']+'.meta.json','data':base64.b64encode(json.dumps({'format':'wbs-pm-meta','version':1,**r},ensure_ascii=False).encode()).decode()} for r in rows]}
 fr.evaluate('(w)=>PortalWorkspaceAdapter.restore(w)',workspace);fr.wait_for_function('n=>document.querySelectorAll("#list tbody tr").length===n',arg=len(rows))
 return fr.evaluate("()=>[...document.querySelectorAll('#list tbody tr')].map(r=>r.textContent)")


PROJECTS=[('갭6','진행 중',0.5,0.44),('갭4','검수',0.5,0.46),('완료근접','보류',1,0.9995),('미완','진행 중',1,0.999)]


def label(rows,name,word):
 return any(name in t and word in t for t in rows)


def options(fr):
 return fr.evaluate("()=>({form:[...document.querySelectorAll('#p-pstat option')].map(o=>o.value),filter:[...document.querySelectorAll('#f-pstat option')].map(o=>o.value).filter(Boolean)})")


def run(base):
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
  c,fr,errors=open_app(browser,base)
  o=options(fr);assert o=={'form':BEFORE,'filter':BEFORE},o
  rows=restore(fr,PROJECTS)
  # Default delay gap 10%p: gaps of 6 and 4 points are not late; 0.9995 counts as complete.
  assert not any('지연' in t for t in rows) and label(rows,'완료근접','완료'),rows
  # M5: a package released in the metadata registry (same origin, e.g. from Insight BI settings) applies when PM is opened again.
  fr.evaluate("""async()=>{const p=JSON.parse(PortalMetadata.exportPackage('projects'));delete p.checksum;p.packageVersion='1.1.0';p.definitions.policies.delayGapPoints.value=5;
   await PortalMetadata.importDraft('projects',p);PortalMetadata.submitReview('projects');PortalMetadata.release('projects','테스트')}""")
  page=fr.page;page.reload();page.frame_locator('iframe').locator('#p-pstat').wait_for(state='attached');fr=page.frames[1]
  rows=restore(fr,PROJECTS);assert label(rows,'갭6','지연') and not label(rows,'갭4','지연'),rows
  fr.evaluate("PortalMetadata.reset('projects','테스트 종료')")
  assert not errors,errors;c.close()
  print('PASS M5 released override package applies to PM on reopen',flush=True)
  print('PASS M4 default package keeps pre-M4 status codes, defaults and schedule thresholds',flush=True)

  c,fr,errors=open_app(browser,base,changed_defaults())
  o=options(fr);assert o=={'form':['제안','착수 준비','진행 중','검수','완료','재착수'],'filter':BEFORE+['재착수']},o
  rows=restore(fr,PROJECTS)
  # Delay gap lowered to 5%p: the 6-point gap is late, the 4-point gap is not.
  assert label(rows,'갭6','지연') and not label(rows,'갭4','지연'),rows
  # A project already in the retired code keeps it as an option of its own form only.
  fr.evaluate("()=>[...document.querySelectorAll('#list tbody tr')].find(r=>r.textContent.includes('완료근접')).querySelector('[data-edit]').click()")
  form=options(fr)['form'];assert form[-1]=='보류' and fr.evaluate("document.querySelector('#p-pstat').value")=='보류',form
  fr.evaluate("()=>[...document.querySelectorAll('#list tbody tr')].find(r=>r.textContent.includes('갭4')).querySelector('[data-edit]').click()")
  assert '보류' not in options(fr)['form']
  # A new project starts with the package's WBS warning points; the restored projects above are not rewritten.
  f=fr.page.frame_locator('iframe');f.locator('#pm-cancel').click();f.locator('#btn-new').click();f.locator('#p-name').fill('새 경보 기준');f.locator('#p-client').fill('고객사');f.locator('#p-start').fill('2026-11-01');f.locator('#p-end').fill('2026-12-31')
  with c.expect_page() as event:f.locator('#pm-ok').click()
  w=event.value;w.locator('[data-view=excel]').wait_for(timeout=15000);got=[w.locator('#st-warn').input_value(),w.locator('#st-danger').input_value()];assert got==['3','7'],got
  assert not errors,errors;c.close();browser.close()
  print('PASS M4 changed package retires a code, adds a code and lowers the delay gap without code changes',flush=True)


if __name__=='__main__':
 server=ThreadingHTTPServer(('127.0.0.1',0),StudioHandler);Thread(target=server.serve_forever,daemon=True).start()
 try:run('http://127.0.0.1:%d'%server.server_port)
 finally:server.shutdown()
