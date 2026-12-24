"""Vendored browser libraries: diagrams keep visible labels, untrusted HTML stays inert, charts and PDF/PNG export work."""
from pathlib import Path
from threading import Thread
from http.server import ThreadingHTTPServer
import csv,tempfile
from playwright.sync_api import sync_playwright,expect
from write_studio_blocks import StudioHandler,chromium_executable
import insight_metadata

HOST='<script>window.__portalAuthenticated=true;window.PortalUserId="vendor-libraries"</script><iframe src="/portal01/apps/markdown/" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'
DIAGRAMS={
 'flowchart':('flowchart TD\n A[요청 접수] -->|검토| B{승인 여부}\n B --> C[배포]',['요청 접수','검토','승인 여부','배포']),
 'sequence':('sequenceDiagram\n participant U as 사용자\n participant S as 서버\n U->>S: 저장 요청',['사용자','서버','저장 요청']),
 'state':('stateDiagram-v2\n [*] --> 초안\n 초안 --> 완료: 승인',['초안','완료','승인']),
 'class':('classDiagram\n class Project {\n +String name\n }\n Project <|-- Task',['Project','name','Task']),
 'gantt':('gantt\n title 일정표\n dateFormat YYYY-MM-DD\n section 준비\n 분석 :a1, 2026-11-01, 5d',['일정표','준비','분석']),
 'pie':('pie title 비율\n "완료" : 60\n "진행" : 40',['비율','완료','진행']),
 'er':('erDiagram\n CUSTOMER ||--o{ ORDER : places',['CUSTOMER','ORDER','places']),
}

def studio(browser,base):
 c=browser.new_context(viewport={'width':1400,'height':1000});page=c.new_page();errors=[];alerts=[]
 page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:(alerts.append(d.message),d.dismiss()))
 c.route('**/vendor-host',lambda r:r.fulfill(content_type='text/html',body=HOST))
 page.goto(base+'/vendor-host');page.frame_locator('iframe').locator('.block-editor-content').wait_for();fr=page.frames[1];fr.wait_for_function('()=>!APP.loading')
 fr.evaluate("()=>{const d=document.createElement('div');d.id='vendorProbe';d.style.cssText='position:fixed;left:0;top:0;width:900px;z-index:99999;background:#fff';document.body.append(d)}")
 for name,(source,labels) in DIAGRAMS.items():
  result=fr.evaluate("""async source=>{const d=document.querySelector('#vendorProbe');await renderStudioMermaid(d,source);
   return {error:d.querySelector('.studio-widget-error')?.textContent||'',svg:!!d.querySelector('svg'),html:!!d.querySelector('foreignObject'),
    visible:[...d.querySelectorAll('svg text')].filter(t=>t.getBoundingClientRect().width>0).map(t=>t.textContent).join(' ')}}""",source)
  assert result['svg'] and not result['error'],(name,result)
  assert not result['html'],(name,'labels must be SVG text so sanitizing keeps them')
  for label in labels:assert label in result['visible'],(name,label,result)
 print('PASS Mermaid diagrams render with visible SVG labels: '+', '.join(DIAGRAMS),flush=True)
 fr.evaluate("""async()=>{const d=document.querySelector('#vendorProbe');
  await renderStudioMermaid(d,'flowchart TD\\n A["<img src=x onerror=alert(1)>"] --> B\\n click A "javascript:alert(1)"');}""")
 assert fr.evaluate("""()=>[...document.querySelectorAll('#vendorProbe *')].filter(n=>[...n.attributes].some(a=>/^on/i.test(a.name)||/^\\s*javascript:/i.test(a.value))||n.localName==='script').length""")==0
 for html in ['<img src=x onerror=alert(1)>','<svg><script>alert(1)</script></svg>','<a href="javascript:alert(1)">x</a>','<math><mtext><table><mglyph><style><img src=x onerror=alert(1)></style></mglyph></table></mtext></math>','<form><input name=attributes onfocus=alert(1) autofocus></form>']:
  left=fr.evaluate("""html=>{const d=document.querySelector('#vendorProbe');d.innerHTML=DOMPurify.sanitize(html);return [...d.querySelectorAll('*')].filter(n=>n.localName==='script'||[...n.attributes].some(a=>/^on/i.test(a.name)||/^\\s*javascript:/i.test(a.value))).length}""",html)
  assert left==0,html
 page.wait_for_timeout(200);assert not alerts,alerts;assert not errors,errors;c.close()
 print('PASS untrusted diagram and HTML content stays inert',flush=True)

def insight(browser,base):
 c,page,f,fr,errors=insight_metadata.open_app(browser,base)
 fr.evaluate("showPage('dashboard')");expect(f.locator('#board .board-card canvas').first).to_be_visible();page.wait_for_timeout(300)
 for kind,magic in [('pdf',b'%PDF-'),('png',b'\x89PNG')]:
  with page.expect_download() as d:fr.evaluate('k=>exportDashboard(k)',kind)
  data=Path(d.value.path()).read_bytes();assert data.startswith(magic) and len(data)>5000,(kind,len(data))
 print('PASS dashboard charts draw and export to PDF and PNG',flush=True)
 fr.evaluate("()=>{window.__notes=[];const show=notify;window.notify=m=>{__notes.push(m);show(m)}}")
 with tempfile.TemporaryDirectory() as tmp:
  for rows,accepted in [(100000,True),(100001,False)]:
   path=Path(tmp)/f'rows-{rows}.csv'
   with path.open('w',newline='') as out:w=csv.writer(out);w.writerow(['구분','값']);w.writerows([f'c{i%9}',i] for i in range(rows))
   fr.evaluate('()=>{__notes.length=0}');f.locator('#file').set_input_files(str(path));fr.wait_for_function('()=>__notes.length>0',timeout=60000)
   if accepted:assert fr.evaluate('dataset().rows.length')==rows,fr.evaluate('__notes')
   else:assert '100,000행' in fr.evaluate('__notes[0]') and fr.evaluate('dataset().rows.length')==100000,fr.evaluate('__notes')
 assert not errors,errors;c.close()
 print('PASS CSV accepts exactly 100,000 data rows below the header and rejects one more',flush=True)

if __name__=='__main__':
 with ThreadingHTTPServer(('127.0.0.1',0),StudioHandler) as server:
  Thread(target=server.serve_forever,daemon=True).start()
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage']);base='http://127.0.0.1:'+str(server.server_port)
   studio(browser,base);insight(browser,base);browser.close()
  server.shutdown()
