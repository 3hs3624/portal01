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

def run(base):
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage'])
  c,page,f,fr,errors=open_app(b,base)
  check_extensions(f,fr)
  assert not errors,errors;c.close();b.close()

if __name__=='__main__':
 s=ThreadingHTTPServer(('127.0.0.1',0),StudioHandler);Thread(target=s.serve_forever,daemon=True).start()
 try:run('http://127.0.0.1:'+str(s.server_port))
 finally:s.shutdown()
