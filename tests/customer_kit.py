"""Customer kit: settings validation, address replacement, no secrets or leftovers, and tamper detection."""
from pathlib import Path
import base64,json,re,shutil,subprocess,sys
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'scripts'))
import build_customer_kit as kit
work=ROOT/'work/customer-kit-test';shutil.rmtree(work,ignore_errors=True);work.mkdir(parents=True)
good={'name':'demo-corp','siteOrigin':'https://portal.demo.example','supabaseUrl':'https://zyxwvutsrqponmlkjihg.supabase.co','publishableKey':'sb_publishable_demo-key_0123456789'}
def load(**changes):
 p=work/'c.json';p.write_text(json.dumps({**good,**changes}));return kit.load_config(p)
jwt=lambda role:'.'.join(base64.urlsafe_b64encode(json.dumps(x).encode()).decode().rstrip('=') for x in [{'alg':'HS256'},{'role':role}])+'.sig'
assert load()==good and load(publishableKey=jwt('anon'))
for bad in [{'publishableKey':'sb_secret_0123456789abcdef'},{'publishableKey':jwt('service_role')},{'publishableKey':'a.b.c'},{'publishableKey':'sb_publishable_REPLACE_ME'},{'siteOrigin':'http://portal.demo.example'},{'siteOrigin':'https://portal.demo.example/portal01/'},{'supabaseUrl':good['supabaseUrl']+'/'},{'supabaseUrl':"https://x.example; script-src *"},{'name':'../up'},{'extra':1}]:
 try:load(**bad)
 except ValueError:continue
 raise AssertionError('accepted '+str(bad))
try:kit.load_config(ROOT/'customer-kit/customer.example.json')
except ValueError:pass
else:raise AssertionError('the example must not be deployable')
(work/'c.json').write_text(json.dumps(good));out=work/'out'
run=lambda *a:subprocess.run([sys.executable,'scripts/build_customer_kit.py',*map(str,a)],cwd=ROOT,capture_output=True,text=True)
r=run('--config',work/'c.json','--output',out);assert r.returncode==0,r.stderr
r=run('--config',work/'c.json','--output',out);assert r.returncode==1 and '이미 있습니다' in r.stderr and (out/'kit.json').exists()
original=json.loads((ROOT/'auth-config.json').read_text());web=out/'web/portal01'
assert json.loads((web/'auth-config.json').read_text())=={k:good[k] for k in ['supabaseUrl','publishableKey']}
pages=[p for p in web.rglob('*.html') if ("connect-src 'self' "+good['supabaseUrl']+';') in p.read_text()];assert len(pages)==7,pages
for p in out.rglob('*'):
 if not p.is_file():continue
 data=p.read_bytes();name=str(p.relative_to(out))
 assert original['supabaseUrl'].split('//')[1].split('.')[0].encode() not in data,name+' still names the original project'
 assert original['publishableKey'].encode() not in data,name
 if name.startswith('supabase/'):assert b'3hs3624.github.io' not in data,name
for p in (ROOT/'apps').rglob('*.js'):assert (web/p.relative_to(ROOT)).read_bytes()==p.read_bytes(),p # Only addresses change.
for name in kit.FUNCTIONS:assert good['siteOrigin'] in (out/'supabase/functions'/name/'handler.mjs').read_text()
guide=(out/'INSTALL.md').read_text();assert 'https://portal.demo.example/portal01/' in guide and '--project-ref zyxwvutsrqponmlkjihg' in guide and '{{ .Token }}' in guide
for f in re.findall(r'`((?:database|tools|web)/?[\w./-]*)`',guide):assert (out/f).exists(),f
steps=[p.name for p in sorted((out/'database/steps').iterdir())];assert steps==[s['id']+'.sql' for s in kit.steps()]
assert (out/'database/install.sql').read_text()==kit.install_sql()
assert run('--verify',out).returncode==0
with (web/'app.js').open('a') as f:f.write(' ')
r=run('--verify',out);assert r.returncode==1 and 'app.js' in r.stderr
shutil.copyfile(ROOT/'app.js',web/'app.js');(web/'extra.js').write_text('');r=run('--verify',out);assert r.returncode==1 and 'extra.js' in r.stderr
# Docker edition: one address, the same SQL without pg_cron, no keys or passwords inside the kit.
example=json.loads((ROOT/'customer-kit/customer.docker.example.json').read_text());docker={**example,'siteOrigin':good['siteOrigin']}
def load_docker(c):
 p=work/'d.json';p.write_text(json.dumps(c));return kit.load_config(p)
for bad in [{**docker,'target':'other'},{**docker,'supabaseUrl':good['supabaseUrl']},{**good,'target':'docker'},{**docker,'siteOrigin':'http://portal.demo.example'}]:
 try:load_docker(bad)
 except ValueError:continue
 raise AssertionError('accepted '+str(bad))
d=work/'docker';load_docker(docker);r=run('--config',work/'d.json','--output',d);assert r.returncode==0,r.stderr
text={str(p.relative_to(d)):p.read_text(encoding='utf-8') for p in d.rglob('*') if p.is_file() and p.suffix in {'.sql','.yml','.sh','.md','.mjs','.json','.template','.inc','.html','.conf'}}
for name,data in text.items():
 assert original['supabaseUrl'] not in data and original['publishableKey'] not in data,name
 assert not re.search(r'\{\{[A-Z_]+\}\}',data),name
 if name.startswith('db/sql'):assert 'cron.' not in data and 'pg_cron' not in data,name
assert 'image: postgres:17-bookworm' in text['db/compose.yml'] and 'supabase/postgres' not in text['db/compose.yml']
assert (d/'db/sql/rerun.txt').read_text().split()==['14-config-bundle'] and (d/'db/sql/steps/14-config-bundle.sql').is_file()
assert not list(d.rglob('.env')) and not (d/'db/tls').exists()
hosted=kit.install_sql().splitlines();assert set(hosted)-set(text['db/sql/install.sql'].splitlines())=={l for l in hosted if 'pg_cron' in l or 'cron.schedule' in l or l.startswith('-- Cron wakes')}
for name in kit.FUNCTIONS:assert text['ap/functions/'+name+'/handler.mjs']==(ROOT/'supabase/functions'/name/'handler.mjs').read_text()
assert run('--verify',d).returncode==0
pc=json.loads((ROOT/'customer-kit/customer.docker-pc.example.json').read_text());assert load_docker(pc)==pc
for origin in ['https://localhost:8480','http://localhost','http://localhost:80','http://localhost:65535','http://192.168.0.2:8480','http://localhost:8480/']:
 try:load_docker({**pc,'siteOrigin':origin})
 except ValueError:continue
 raise AssertionError('accepted '+origin)
# The operating portal itself must keep one address across its settings and every page policy.
for p in [ROOT/'index.html',ROOT/'404.html',ROOT/'cloud-setup.html',*(ROOT/'apps').glob('*/*.html')]:
 assert set(re.findall(r'https://[a-z0-9]{20}\.supabase\.co',p.read_text()))=={original['supabaseUrl']},p
shutil.rmtree(work);print('PASS settings validation, secret refusal, address replacement, guide values, integrity check and single operating address')
