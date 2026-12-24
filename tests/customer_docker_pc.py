"""Install the PC edition with its own script and use it: local mailbox sign-in over http://localhost, saving, attachment, repeat install, backup and restore.
Needs a running Docker engine, PowerShell (pwsh or PWSH_BIN) and CHROMIUM_BIN."""
from playwright.sync_api import sync_playwright
import json,os,re,secrets,shutil,subprocess,sys,time,urllib.request
from customer_docker import ROOT,SAVE,kit
WORK=ROOT/'work/customer-docker-pc';PORT=18480;ORIGIN=f'http://localhost:{PORT}';MAIL=f'http://localhost:{PORT+1}';ADMIN='me@example.com'
ENV={**os.environ,'COMPOSE_PROJECT_NAME':'portal-test-pc-'+secrets.token_hex(3)};FOLDER=WORK/'내 포털' # Spaces and Korean are common in Windows paths.
def sh(*args,expect=0):
 r=subprocess.run([str(a) for a in args],cwd=FOLDER,capture_output=True,text=True,env=ENV)
 assert expect is None or r.returncode==expect,f'{args} -> {r.returncode}\n{r.stdout[-3000:]}\n{r.stderr[-3000:]}';return r.stdout
def compose(*args,**kw):return sh('docker','compose',*args,**kw)
def script(*args):return sh(os.environ.get('PWSH_BIN','pwsh'),'-NoProfile','-File','pc/run.ps1',*args)
def get(url):
 with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(url,timeout=10) as r:return r.read().decode()
def sign_in(browser):
 seen={m['ID'] for m in json.loads(get(MAIL+'/api/v1/messages'))['messages']}
 page=browser.new_context().new_page();page.goto(ORIGIN);assert page.url==ORIGIN+'/portal01/',page.url
 page.fill('#email',ADMIN);page.click('#email-form button');end=time.time()+20
 while not (new:=[m for m in json.loads(get(MAIL+'/api/v1/messages'))['messages'] if m['ID'] not in seen]):assert time.time()<end,'no mail';time.sleep(.2)
 page.fill('#otp',re.search(r'>(\d{8})<',json.loads(get(MAIL+'/api/v1/message/'+new[0]['ID']))['HTML'])[1]);page.click('#code-form button')
 page.locator('#workspace-shell').wait_for(timeout=20000);return page
def main():
 shutil.rmtree(WORK,ignore_errors=True);WORK.mkdir(parents=True)
 (WORK/'c.json').write_text(json.dumps({'target':'docker-pc','name':'pc','siteOrigin':ORIGIN}));kit.build(kit.load_config(WORK/'c.json'),FOLDER)
 script_bytes=(FOLDER/'pc/run.ps1').read_bytes();assert script_bytes.startswith(b'\xef\xbb\xbf') and b'\r\n' in script_bytes and b'\r\n' in (FOLDER/'install.cmd').read_bytes()
 assert (FOLDER/'install.cmd').read_bytes().isascii() and b'\r' not in (FOLDER/'setup.sh').read_bytes()+(FOLDER/'pc/installer.sh').read_bytes()
 try:
  out=script('install',ADMIN);assert '설치가 끝났습니다' in out and '상태: 정상' in out,out
  secrets_before=(FOLDER/'ap/.env').read_text();again=script('install');assert '설치가 끝났습니다' in again and '첫 관리자' not in again,again
  assert (FOLDER/'ap/.env').read_text()==secrets_before
  published=[p for line in compose('ps','--format','json').splitlines() for p in json.loads(line)['Publishers'] if p['PublishedPort']]
  assert len(published)==3 and all(p['URL']=='127.0.0.1' for p in published),'only this PC can connect: '+str(published)
  doc={'format':'md-editor-workspace','version':1,'documents':[{'id':'d1','title':'문서','content':'# 내 PC','createdAt':'2026-12-24T00:00:00Z','updatedAt':'2026-12-24T00:00:00Z','tags':[],'pageComments':[]}],'folders':[],'activeId':'d1'}
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ['CHROMIUM_BIN'],args=['--no-sandbox','--no-proxy-server']);page=sign_in(browser)
   assert page.evaluate('PortalAdminAPI.context()')['isAdmin'] is True;assert page.evaluate(SAVE,['markdown',doc])['documents'][0]['content']=='# 내 PC'
   files=page.evaluate(SAVE,['projects',page.evaluate("()=>({format:'wbs-pm-cloud',version:1,directories:[],files:[{path:'a.xlsx',data:btoa('PK'+'x'.repeat(5000))}]})")])['files']
   if os.environ.get('SCREENSHOT'):page.screenshot(path=os.environ['SCREENSHOT'])
   script('backup');folder=next((FOLDER/'db/backup').iterdir()).name
   compose('down','-v');compose('up','-d','--wait');assert '정상' in compose('run','--rm','-T','installer','schema')
   assert '첨부 파일 복원 완료: 1개' in compose('run','--rm','-T','tools','restore','/backup/'+folder,'--confirm','localhost:8080')
   compose('exec','-T','db','psql','-U','postgres','-c','update auth.users set recovery_sent_at=null');assert '설치가 끝났습니다' in script('install')
   page=sign_in(browser);assert page.evaluate("PortalCloudAPI.load('markdown')")['workspace']['documents'][0]['content']=='# 내 PC';assert page.evaluate("PortalCloudAPI.load('projects')")['workspace']['files']==files;browser.close()
  print('PASS PC edition: one-command install, loopback-only ports, local mailbox sign-in, save, attachment, repeat install, backup and restore')
 except BaseException:print(compose('logs','--tail','15',expect=None)[-6000:],file=sys.stderr);raise
 finally:compose('--profile','tools','down','-v',expect=None);shutil.rmtree(WORK,ignore_errors=True)
if __name__=='__main__':main()
