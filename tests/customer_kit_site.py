"""Serve a built customer kit and prove that sign-in contacts only the customer's server."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from functools import partial
import json,os,shutil,sys,threading
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'scripts'))
import build_customer_kit as kit
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*_):pass
config={'name':'site-test','siteOrigin':'https://portal.demo.example','supabaseUrl':'https://zyxwvutsrqponmlkjihg.supabase.co','publishableKey':'sb_publishable_demo-key_0123456789'}
out=ROOT/'work/customer-kit-site';shutil.rmtree(out,ignore_errors=True);kit.build(config,out)
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(out/'web')));threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}';sent=[];outside=[];blocked=[]
def route(r):
 url=r.request.url
 if url.startswith(base):return r.continue_()
 if url.startswith(config['supabaseUrl']+'/'):
  cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'}
  if r.request.method!='OPTIONS':sent.append((url,r.request.headers.get('apikey')))
  return r.fulfill(status=200,headers=cors,content_type='application/json',body='{}')
 outside.append(url);r.abort()
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN'));page=browser.new_page();page.route('**/*',route)
 page.on('console',lambda m:blocked.append(m.text) if 'Content Security Policy' in m.text else None)
 page.goto(base+'/portal01/');page.locator('#login-panel').wait_for(state='visible')
 page.locator('#login-panel input[type=email]').fill('user@example.test');page.locator('#login-panel button[type=submit]').first.click()
 page.locator('#otp').wait_for(state='visible')
 browser.close()
server.shutdown();shutil.rmtree(out)
assert any('/auth/v1/otp' in u for u,_ in sent),sent
assert all(k==config['publishableKey'] for _,k in sent),sent
assert not outside,outside;assert not blocked,blocked
print('PASS built kit signs in through the customer address and key only, within its page policy')
