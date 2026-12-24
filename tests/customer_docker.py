"""Run the Docker edition for real: standard PostgreSQL, sign-in by mailed code, saving, attachments, sharing, invitation, deletion, backup and restore.
Needs a running Docker engine, openssl and CHROMIUM_BIN. Uses its own Compose project names and removes only those."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import html,json,os,re,secrets,shutil,socketserver,subprocess,sys,threading,time
from email import message_from_string,policy
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'scripts'))
import build_customer_kit as kit
WORK=ROOT/'work/customer-docker';HTTPS,HTTP,DB=18443,18080,15432;HOST='portal.test';ORIGIN=f'https://{HOST}:{HTTPS}';SITE=ORIGIN+'/portal01/'
ADMIN,MEMBER='admin@portal.test','member@portal.test';mails=[]
RUN=secrets.token_hex(3);NAMES={'ap':'portal-test-ap-'+RUN,'db':'portal-test-db-'+RUN}
def sh(*args,cwd=WORK,expect=0,input=None):
 r=subprocess.run([str(a) for a in args],cwd=cwd,capture_output=True,text=True,input=input,env={**os.environ,**({'COMPOSE_PROJECT_NAME':NAMES[Path(cwd).name]} if Path(cwd).name in NAMES else {})})
 assert expect is None or r.returncode==expect,f'{args} -> {r.returncode}\n{r.stdout[-3000:]}\n{r.stderr[-3000:]}';return r
def compose(where,*args,**kw):return sh('docker','compose',*args,cwd=WORK/'kit'/where,**kw)
def psql(sql):return compose('db','exec','-T','db','psql','-XAtq','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres','-c',sql).stdout.strip()
class Mail(socketserver.StreamRequestHandler):
 def handle(self):
  say=lambda s:self.wfile.write((s+'\r\n').encode());say('220 test');to=''
  while line:=self.rfile.readline().decode().strip():
   verb=line.upper()
   if verb.startswith('RCPT'):to=re.search(r'<([^>]+)',line)[1];say('250 ok')
   elif verb=='DATA':
    say('354 go');data=[]
    while (l:=self.rfile.readline().decode())!='.\r\n':data.append(l[1:] if l.startswith('..') else l)
    m=message_from_string(''.join(data),policy=policy.default);mails.append((to,str(m['subject']),m.get_body(('html','plain')).get_content()));say('250 ok')
   elif verb=='QUIT':say('221 bye');return
   else:say('250 ok')
def start():
 compose('db','up','-d','--wait');compose('ap','up','-d','--wait')
 return sh('sh','install.sh',cwd=WORK/'kit/db').stdout
def wait_mail(to,after,seconds=20):
 end=time.time()+seconds
 while time.time()<end:
  found=[m for m in mails[after:] if m[0]==to]
  if found:return found[-1]
  time.sleep(.2)
 raise AssertionError('no mail for '+to)
def sign_in(browser,email):
 context=browser.new_context(ignore_https_errors=True);page=context.new_page();outside=[]
 page.on('request',lambda q:None if q.url.startswith((ORIGIN,'data:','blob:')) else outside.append(q.url))
 before=len(mails);page.goto(SITE);page.fill('#email',email);page.click('#email-form button');to,subject,body=wait_mail(email,before)
 assert subject=='포털 로그인 인증코드',subject;code=re.search(r'>(\d{8})<',body)[1]
 page.fill('#otp',code);page.click('#code-form button');page.locator('#workspace-shell').wait_for(timeout=20000)
 assert not outside,outside;return page
SAVE='''async([app,w])=>{const a=PortalCloudAPI,before=await a.info(app);await a.save(app,w,before.revision??null);return (await a.load(app)).workspace}'''
def main():
 shutil.rmtree(WORK,ignore_errors=True);WORK.mkdir(parents=True)
 (WORK/'c.json').write_text(json.dumps({'target':'docker','name':'smoke','siteOrigin':ORIGIN}));k=WORK/'kit';kit.build(kit.load_config(WORK/'c.json'),k)
 gateway=sh('docker','network','inspect','bridge','-f','{{(index .IPAM.Config 0).Gateway}}').stdout.strip()
 assert sh('sh','setup.sh','localhost',cwd=k,expect=1).stderr
 sh('sh','setup.sh',gateway,cwd=k);assert '이미 만든' in sh('sh','setup.sh',gateway,cwd=k,expect=1).stderr
 server=socketserver.ThreadingTCPServer((gateway,0),Mail);server.daemon_threads=True;threading.Thread(target=server.serve_forever,daemon=True).start()
 env=(k/'ap/.env').read_text()
 for name,value in {'SMTP_HOST':gateway,'SMTP_PORT':server.server_address[1],'SMTP_FROM':'portal@portal.test','HTTP_PORT':HTTP,'HTTPS_PORT':HTTPS,'DB_PORT':DB}.items():env=re.sub(rf'^{name}=.*$',f'{name}={value}',env,flags=re.M)
 (k/'ap/.env').write_text(env);dbenv=k/'db/.env';dbenv.write_text(dbenv.read_text().replace('DB_PORT=5432',f'DB_PORT={DB}'))
 sh('openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','2','-subj','/CN='+HOST,'-addext','subjectAltName=DNS:'+HOST,'-keyout',k/'ap/certs/privkey.pem','-out',k/'ap/certs/fullchain.pem')
 shutil.copy(k/'ap/certs/fullchain.pem',k/'db/tools-ca.pem')
 (k/'db/compose.override.yml').write_text(f"services: {{tools: {{extra_hosts: ['{HOST}:{gateway}']}}}}\n")
 try:
  out=start();assert '정상' in out and '설치 완료' in out,out
  assert '이미 설치되어' in sh('sh','install.sh',cwd=k/'db').stdout
  assert psql("select string_agg(extname,',') from pg_extension")=='plpgsql','standard PostgreSQL without extra extensions'
  # The network accepts only encrypted connections, and each AP part has its own unprivileged account.
  assert psql("select count(*) from pg_stat_activity a left join pg_stat_ssl s using(pid) where a.usename in('authenticator','supabase_auth_admin','supabase_storage_admin') and s.ssl is not true")=='0'
  assert psql("select count(*) from pg_roles where rolsuper and rolname<>'postgres'")=='0'
  dbpass=re.search('REST_DB_PASSWORD=(.*)',env)[1]
  plain=sh('docker','run','--rm','postgres:17-bookworm','psql',f'postgresql://authenticator:{dbpass}@{gateway}:{DB}/postgres?sslmode=disable','-c','select 1',expect=None);assert plain.returncode and 'no encryption' in plain.stderr,plain.stderr
  curl=lambda path,*a:sh('curl','-s','--path-as-is','--noproxy','*','--cacert',k/'ap/certs/fullchain.pem','--resolve',f'{HOST}:{HTTPS}:127.0.0.1','-w','\n%{http_code}',*a,ORIGIN+path).stdout.rsplit('\n',1)
  service=re.search('SERVICE_ROLE_KEY=(.*)',env)[1]
  for path in ['/auth/v1/admin/users','/auth/v1//admin/users','/auth/v1/%61dmin/users','/auth/v1/x/../invite']:assert curl(path,'-H','Authorization: Bearer '+service)[1]=='403',path
  assert curl('/portal01/none')[1]=='404' and curl('/portal01/')[1]=='200'
  config=json.loads(curl('/portal01/auth-config.json')[0]);assert config['supabaseUrl']==ORIGIN;kit.check_key(config['publishableKey'])
  assert curl('/rest/v1/rpc/portal_auth_context','-X','POST','-H','apikey: '+config['publishableKey'],'-H','Authorization: Bearer '+config['publishableKey'])[1] in('401','403')
  signup=curl('/auth/v1/signup','-X','POST','-H','Content-Type: application/json','-d','{"email":"x@portal.test","password":"abcdefgh1!"}');assert 'signup_disabled' in signup[0],signup
  assert '만들었습니다' in sh('sh','create-user.sh',ADMIN,cwd=k/'ap').stdout;assert '이미 있는' in sh('sh','create-user.sh',ADMIN,cwd=k/'ap',expect=1).stderr
  sh('sh','first-admin.sh',"a'@b.c",cwd=k/'db',expect=1);sh('sh','first-admin.sh',ADMIN,cwd=k/'db')
  attachment='PK'+'표준 PostgreSQL 첨부 '*2000
  doc={'format':'md-editor-workspace','version':1,'documents':[{'id':'d1','title':'문서','content':'# 자체 서버\n"본문"','createdAt':'2026-12-24T00:00:00Z','updatedAt':'2026-12-24T00:00:00Z','tags':[],'pageComments':[]}],'folders':[],'activeId':'d1'}
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ['CHROMIUM_BIN'],args=['--no-sandbox','--no-proxy-server',f'--host-resolver-rules=MAP {HOST} 127.0.0.1'])
   admin=sign_in(browser,ADMIN);assert admin.evaluate('PortalAdminAPI.context()')['isAdmin'] is True
   loaded=admin.evaluate(SAVE,['markdown',doc]);assert loaded['documents'][0]['content']==doc['documents'][0]['content']
   project='''async text=>{const C=PortalProjectCloud,data=C.base64(new TextEncoder().encode(text));return {format:'wbs-pm-cloud',version:1,directories:['projects'],files:[{path:'projects/a.xlsx',data}]}}'''
   workspace=admin.evaluate(project,attachment);assert admin.evaluate(SAVE,['projects',workspace])['files']==workspace['files'],'attachment round trip'
   assert int(psql('select count(*) from storage.objects'))==1
   before=len(mails);admin.evaluate('e=>PortalAdminAPI.invite({email:e,display_name:"구성원"})',MEMBER);_,subject,body=wait_mail(MEMBER,before);assert '초대' in subject and SITE in body
   opened=browser.new_context(ignore_https_errors=True).new_page();opened.goto(html.unescape(re.search(r'href="([^"]+)',body)[1]));assert opened.url==SITE,opened.url;opened.get_by_text('초대받은 이메일로 새 인증코드를 받아').first.wait_for()
   member=sign_in(browser,MEMBER);assert member.evaluate('PortalAdminAPI.context()')['isAdmin'] is False
   assert member.evaluate("PortalAdminAPI.read('users').then(()=>'allowed',()=>'refused')")=='refused'
   assert member.evaluate("PortalAdminAPI.invite({email:'z@portal.test',display_name:'z'}).then(()=>'allowed',e=>e.message)").startswith('사용자 관리 권한')
   assert member.evaluate("PortalCloudAPI.load('markdown')")['hasWorkspace'] is False,'other people\'s data stays hidden'
   shared=admin.evaluate("w=>PortalSharingAPI.request('ensure',{app:'markdown',key:'d1',title:'문서',workspace:w})",doc);assert shared['id']
   sh_out=WORK/'kit/db/backup';made=compose('db','run','--rm','tools','backup','--out','/backup').stdout;assert '백업 완료' in made and '첨부 1개' in made,made
   folder=next(sh_out.iterdir()).name
   user=psql(f"select id from auth.users where email='{MEMBER}'");admin.evaluate("async([id,email])=>{await PortalAdminAPI.deleteUser({action:'preview',id});return PortalAdminAPI.deleteUser({action:'delete',id,confirm_email:email})}",[user,MEMBER])
   assert psql(f"select count(*) from auth.users where email='{MEMBER}'")=='0'
   # The day's log cleanup ran without pg_cron.
   end=time.time()+10;compose('db','restart','maintenance')
   while psql('select last_run is not null from portal_private.log_retention')!='t':assert time.time()<end,'cleanup';time.sleep(.5)
   # Lose both servers' data, install again and restore.
   compose('ap','down','-v');compose('db','down','-v');start()
   sh('docker','compose','run','--rm','tools','restore','/backup/'+folder,'--confirm','wrong',cwd=k/'db',expect=1)
   restored=compose('db','run','--rm','tools','restore','/backup/'+folder,'--confirm',f'{HOST}:{HTTPS}').stdout;assert '첨부 파일 복원 완료: 1개' in restored,restored
   assert '정상' in sh('sh','install.sh',cwd=k/'db').stdout
   psql('update auth.users set recovery_sent_at=null') # The restored one-minute limit between two mails still applies to this account.
   again=sign_in(browser,ADMIN);assert again.evaluate("PortalCloudAPI.load('markdown')")['workspace']['documents'][0]['content']==doc['documents'][0]['content']
   assert again.evaluate("PortalCloudAPI.load('projects')")['workspace']['files']==workspace['files'];assert again.evaluate('PortalAdminAPI.context()')['isAdmin'] is True
   assert psql(f"select count(*) from auth.users where email='{MEMBER}'")=='1','the member deleted after the backup is back'
   browser.close()
  print('PASS Docker edition on standard PostgreSQL: install, TLS, closed admin API, mailed code sign-in, save, attachment, sharing, invite, delete, log cleanup, backup and full restore')
 except BaseException:
  for where in NAMES:print(compose(where,'logs','--tail','25',expect=None).stdout[-6000:],file=sys.stderr)
  raise
 finally:
  for where in NAMES:compose(where,'--profile','tools','down','-v',expect=None)
 shutil.rmtree(WORK,ignore_errors=True)
if __name__=='__main__':main()
