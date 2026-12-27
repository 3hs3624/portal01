#!/usr/bin/env python3
"""Build a per-customer deployment kit (web files, database SQL, Edge Functions, guide) from one settings file."""
from pathlib import Path
from urllib.parse import urlsplit
import argparse,base64,hashlib,json,re,shutil,subprocess,sys
from stage_release import public_files
ROOT=Path(__file__).resolve().parents[1]
KIT=ROOT/'customer-kit'
BASE_PATH='/portal01/' # Absolute paths in the web files require this folder name.
DEFAULT_ORIGIN='https://3hs3624.github.io'
FIELDS={'name','siteOrigin','supabaseUrl','publishableKey'}
DOCKER_FIELDS={'target','name','siteOrigin'} # The site and its API share one address; keys are created on the server.
FUNCTIONS=['portal-user-invite','portal-user-delete','portal-project-assets']

def https_origin(value,label):
 u=urlsplit(value if isinstance(value,str) else '')
 if u.scheme!='https' or not re.fullmatch(r'[a-z0-9.-]+(:\d+)?',u.netloc) or u.path or u.query or u.fragment:raise ValueError(label+': https:// 주소만, 경로와 끝 슬래시 없이 소문자로 적으세요.')
 return value

def check_key(key):
 """Only a browser-safe key may enter the web files."""
 if not isinstance(key,str) or 'REPLACE' in key:raise ValueError('publishableKey: 고객사 Supabase의 공개 키를 넣으세요.')
 if key.startswith('sb_secret_'):raise ValueError('publishableKey: 비밀 키(sb_secret_)는 넣을 수 없습니다.')
 if re.fullmatch(r'sb_publishable_[A-Za-z0-9_-]{10,}',key):return key
 parts=key.split('.')
 try:role=json.loads(base64.urlsafe_b64decode(parts[1]+'='*(-len(parts[1])%4))).get('role') if len(parts)==3 else None
 except (ValueError,AttributeError):role=None
 if role!='anon':raise ValueError('publishableKey: 공개 키(sb_publishable_ 또는 anon)만 넣을 수 있습니다.')
 return key

def load_config(path):
 c=json.loads(Path(path).read_text(encoding='utf-8'))
 docker=isinstance(c,dict) and 'target' in c;fields=DOCKER_FIELDS if docker else FIELDS
 if not isinstance(c,dict) or set(c)!=fields:raise ValueError('설정 항목은 '+', '.join(sorted(fields))+' '+str(len(fields))+'개여야 합니다.')
 if docker and c['target'] not in ('docker','docker-pc'):raise ValueError('target: docker 또는 docker-pc만 쓸 수 있습니다. Supabase 클라우드 설치에는 이 항목을 넣지 않습니다.')
 if not isinstance(c['name'],str) or not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,40}',c['name']):raise ValueError('name: 영문 소문자·숫자·하이픈으로 41자 이내여야 합니다.')
 if docker and c['target']=='docker-pc':
  if not re.fullmatch(r'http://localhost:[1-9]\d{3,4}',c['siteOrigin'] if isinstance(c['siteOrigin'],str) else '') or not 1024<=int(c['siteOrigin'].rsplit(':',1)[1])<65535:raise ValueError('siteOrigin: PC용은 http://localhost:포트 형식이며 포트는 1024~65534입니다.')
  return c
 https_origin(c['siteOrigin'],'siteOrigin')
 if docker:return c
 https_origin(c['supabaseUrl'],'supabaseUrl');check_key(c['publishableKey']);return c

def steps():return json.loads((KIT/'install-order.json').read_text(encoding='utf-8'))['steps']

def step_body(text,name):
 """Drop a script's own transaction so that all steps can commit or fail together."""
 begins=re.findall(r'^begin;$',text,re.M);commits=re.findall(r'^commit;$',text,re.M)
 if (len(begins),len(commits)) not in {(1,1),(0,0)}:raise ValueError('Unexpected transaction boundaries: '+name)
 return re.sub(r'^(?:begin|commit);\n?','',text,flags=re.M)

def once(text,pattern,value,label):
 text,n=re.subn(pattern,lambda _:value,text,flags=re.M|re.S)
 if n!=1:raise ValueError('Docker용으로 바꿀 부분을 찾지 못했습니다: '+label)
 return text

def docker_sql(text):
 """Standard PostgreSQL has no pg_cron; the maintenance container calls the same function instead."""
 text=once(text,r'^create extension if not exists pg_cron[^\n]*\nselect cron\.schedule\([^\n]*\n','','pg_cron')
 return once(text,r'^-- Cron wakes daily[^\n]*\n','-- The maintenance container on the DB server calls portal_private.cleanup_logs every hour; it runs once a day.\n','cron comment')

def docker_check(text):
 text=once(text,r"^ union all select '예약 작업'.*?^  else [^\n]* end\n",'','예약 작업 확인')
 return once(text,re.escape('(select count(*) from expected)+1||'),'(select count(*) from expected)||','항목 수')

def install_sql():
 out=["-- 빈 서버용 전체 설치. SQL Editor 또는 psql에서 postgres 권한으로 한 번 실행합니다.",
  "-- 한 트랜잭션이므로 중간에 실패하면 아무것도 남지 않습니다. 이미 설치된 서버에서는 실행을 거부합니다.","begin;",
  "do $guard$begin",
  " if to_regclass('public.portal_workspaces') is not null or exists(select 1 from pg_namespace where nspname in('portal_private','portal_sharing','portal_metadata')) then",
  "  raise exception '이미 포털이 설치된 서버입니다. install-check.sql로 빠진 단계만 확인하세요.';"," end if;","end $guard$;"]
 for s in steps():out+=['','-- ===== '+s['id']+' '+s['title']+' ('+s['file']+') =====',step_body((ROOT/s['file']).read_text(encoding='utf-8'),s['file']).strip()]
 return '\n'.join(out+['','commit;',''])

def source():
 sha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
 return sha,bool(subprocess.check_output(['git','status','--porcelain'],cwd=ROOT,text=True).strip())

def write(path,data):path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(data if isinstance(data,bytes) else data.encode())

def write_web(web,url,key):
 original=json.loads((ROOT/'auth-config.json').read_text())['supabaseUrl']
 for p,relative in public_files(ROOT):
  data=p.read_bytes()
  if p.suffix=='.html':
   if original.encode() in data and ("connect-src 'self' "+original+';').encode() not in data:raise ValueError('접속 허용 정책 형식이 예상과 다릅니다: '+str(relative))
   data=data.replace(original.encode(),url.encode())
  if relative.as_posix()=='auth-config.json':data=(json.dumps({'supabaseUrl':url,'publishableKey':key},indent=2)+'\n').encode()
  if original.encode() in data and original!=url:raise ValueError('기존 접속 주소가 남았습니다: '+str(relative))
  write(web/relative,data)

def fill(text,values,label):
 for key,value in values.items():text=text.replace('{{'+key+'}}',value)
 if re.search(r'\{\{[A-Z_]+\}\}',text):raise ValueError(label+'에 채우지 못한 값이 있습니다.')
 return text

def finish(destination,config,url,sha,dirty):
 files=[{'path':p.relative_to(destination).as_posix(),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in sorted(destination.rglob('*')) if p.is_file()]
 manifest={'schema':1,'name':config['name'],'target':config.get('target','supabase'),'source_sha':sha,'uncommitted_changes':dirty,'siteOrigin':config['siteOrigin'],'supabaseUrl':url,'files':files}
 write(destination/'kit.json',json.dumps(manifest,ensure_ascii=False,indent=2)+'\n');return manifest

def build_docker(c,destination,sha,dirty):
 """AP server (web, sign-in, data API, files) and DB server (standard PostgreSQL) as two Docker Compose folders."""
 origin=c['siteOrigin'];pc=c['target']=='docker-pc';port=urlsplit(origin).port or 443
 values={'NAME':c['name'],'SITE_ORIGIN':origin,'SITE_URL':origin+BASE_PATH,'SITE_HOST':urlsplit(origin).netloc,'SITE_SCHEME':urlsplit(origin).scheme,'SITE_PORT':str(port),'MAIL_PORT':str(port+1),'SOURCE':sha[:12]+(' (커밋되지 않은 변경 포함)' if dirty else '')}
 for source_dir in [KIT/'docker',*([KIT/'docker-pc'] if pc else [])]: # The PC edition adds to and replaces files of the server edition.
  for p in sorted(source_dir.rglob('*')):
   if not p.is_file():continue
   text=fill(p.read_text(encoding='utf-8'),values,p.name)
   # Windows PowerShell 5.1 reads Korean correctly only with a BOM; cmd.exe needs CRLF.
   write(destination/p.relative_to(source_dir),text.replace('\n','\r\n').encode('utf-8-sig' if p.suffix=='.ps1' else 'utf-8') if p.suffix in ('.ps1','.cmd') else text)
 write_web(destination/'ap/web'/BASE_PATH.strip('/'),origin,'provided-by-the-web-server')
 for name in FUNCTIONS:write(destination/'ap/functions'/name/'handler.mjs',(ROOT/'supabase/functions'/name/'handler.mjs').read_bytes())
 sql=destination/'db/sql';write(sql/'install.sql',docker_sql(install_sql()))
 write(sql/'install-check.sql',docker_check((KIT/'install-check.sql').read_text(encoding='utf-8')))
 write(sql/'first-admin.sql',(KIT/'first-admin.sql').read_text(encoding='utf-8').replace('Authentication > Users의 계정 생성','create-user.sh의 계정 생성').replace('Authentication > Users에 % 계정','% 계정'))
 for s in steps():
  text=(ROOT/s['file']).read_text(encoding='utf-8');write(sql/'steps'/(s['id']+'.sql'),docker_sql(text) if 'pg_cron' in text else text)
 # Only these steps may be applied to an installed server: running them again changes no data.
 write(sql/'rerun.txt',''.join(s['id']+'\n' for s in steps() if s.get('rerun')))
 write(destination/'db/tools/backup.mjs',(KIT/'backup.mjs').read_bytes())
 return finish(destination,c,origin,sha,dirty)

def build(config,destination):
 c=config;destination=Path(destination).resolve()
 if destination.exists():raise ValueError('출력 폴더가 이미 있습니다: '+str(destination))
 sha,dirty=source()
 if 'target' in c:return build_docker(c,destination,sha,dirty)
 write_web(destination/'web'/BASE_PATH.strip('/'),c['supabaseUrl'],c['publishableKey'])
 write(destination/'database/install.sql',install_sql())
 for name in ['install-check.sql','first-admin.sql']:write(destination/'database'/name,(KIT/name).read_bytes())
 for s in steps():write(destination/'database/steps'/(s['id']+'.sql'),(ROOT/s['file']).read_bytes())
 write(destination/'supabase/config.toml',(ROOT/'supabase/config.toml').read_bytes())
 for name in FUNCTIONS:
  for p in sorted((ROOT/'supabase/functions'/name).iterdir()):
   text=p.read_text(encoding='utf-8')
   if DEFAULT_ORIGIN not in text:raise ValueError('기본 접속 주소를 찾지 못했습니다: '+name+'/'+p.name)
   write(destination/'supabase/functions'/name/p.name,text.replace(DEFAULT_ORIGIN,c['siteOrigin']))
 write(destination/'tools/backup.mjs',(KIT/'backup.mjs').read_bytes())
 write(destination/'tools/env.example',(KIT/'env.example').read_bytes())
 guide=(KIT/'INSTALL.md').read_text(encoding='utf-8');host=urlsplit(c['supabaseUrl']).netloc
 write(destination/'INSTALL.md',fill(guide,{'NAME':c['name'],'SITE_ORIGIN':c['siteOrigin'],'SITE_URL':c['siteOrigin']+BASE_PATH,'SUPABASE_URL':c['supabaseUrl'],'SUPABASE_HOST':host,'PROJECT_REF':host.split('.')[0],'SOURCE':sha[:12]+(' (커밋되지 않은 변경 포함)' if dirty else '')},'설치 안내서'))
 return finish(destination,c,c['supabaseUrl'],sha,dirty)

def verify(directory):
 directory=Path(directory).resolve();m=json.loads((directory/'kit.json').read_text(encoding='utf-8'));listed=set()
 for f in m['files']:
  p=directory/f['path']
  if not p.resolve().is_relative_to(directory) or not p.is_file() or hashlib.sha256(p.read_bytes()).hexdigest()!=f['sha256']:raise ValueError('바뀌었거나 없는 파일: '+f['path'])
  listed.add(f['path'])
 extra={p.relative_to(directory).as_posix() for p in directory.rglob('*') if p.is_file()}-listed-{'kit.json'}
 if extra:raise ValueError('목록에 없는 파일: '+', '.join(sorted(extra)))
 return m

def main():
 p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group(required=True)
 g.add_argument('--config',type=Path);g.add_argument('--verify',type=Path);g.add_argument('--install-sql',action='store_true',help='print the combined install script');p.add_argument('--output',type=Path);a=p.parse_args()
 try:
  if a.install_sql:sys.stdout.buffer.write(install_sql().encode());return 0
  if a.verify:m=verify(a.verify);print('VERIFIED '+m['name']+' '+m['source_sha'][:12]+' / '+str(len(m['files']))+' files');return 0
  c=load_config(a.config);out=a.output or ROOT/'work/customer'/c['name'];fresh=not out.exists()
  try:m=build(c,out)
  except Exception:
   if fresh:shutil.rmtree(out,ignore_errors=True)
   raise
  print('BUILT '+str(out)+' / '+str(len(m['files']))+' files'+(' / 주의: 커밋되지 않은 변경이 포함됐습니다.' if m['uncommitted_changes'] else ''));return 0
 except (ValueError,OSError) as error:print('실패: '+str(error),file=sys.stderr);return 1
if __name__=='__main__':sys.exit(main())
