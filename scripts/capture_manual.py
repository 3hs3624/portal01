#!/usr/bin/env python3
"""Capture the user-manual screenshots from the real apps with synthetic data only.

Login, cloud storage, sharing and administration are replaced by in-page fixtures, so no
account, server or business data is used. Output: apps/manual-assets/<name>.jpg
Usage: python scripts/capture_manual.py [--apps insight] [--only home,ws-main]
The home summary is filled only when all apps are captured in the same run.
"""
import argparse,json,sys
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import quote
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tests'))
from playwright.sync_api import sync_playwright
from write_studio_blocks import StudioHandler,chromium_executable
OUT=ROOT/'apps/manual-assets'
LOGIN="""
window.__portalAuthenticated=true;window.PortalUserId='manual-sample';
const P=['app.markdown.read','app.projects.read','app.insight.read','app.markdown.write','app.projects.write','app.insight.write','system.access','system.users.read','system.users.manage','system.groups.read','system.groups.manage','system.roles.read','system.roles.manage','system.permissions.read','system.logs.read','system.logs.manage','system.audit.read'];
window.PortalAccess={configured:true,isAdmin:true,permissions:P};
window.PortalStorage={getItem:k=>localStorage.getItem('m:'+k),setItem:(k,v)=>localStorage.setItem('m:'+k,v)};
window.PortalRefreshAccess=async()=>{};
const C={};window.PortalCloudAPI={info:async a=>({hasWorkspace:!!C[a],revision:C[a]?.revision??null,savedAt:C[a]?.savedAt??null}),load:async a=>structuredClone(C[a]||{hasWorkspace:false,revision:null}),save:async(a,w)=>{C[a]={workspace:structuredClone(w),revision:crypto.randomUUID(),hasWorkspace:true,savedAt:new Date().toISOString()};return {revision:C[a].revision,savedAt:C[a].savedAt}}};
const people=[{id:'u2',name:'박지호',email:'jiho@example.com'},{id:'u3',name:'최하은',email:'haeun@example.com'},{id:'u4',name:'정민재',email:'minjae@example.com'}],S={},M={};
const NAMES={markdown:'2027년 운영 정책 초안',projects:'데이터센터 이전 사업',insight:'지역별 매출 현황'};
window.PortalSharingAPI={request:async(action,a)=>{
 if(action==='users')return people.filter(p=>(p.name+p.email).includes(a.query||''));
 if(action==='list')return [...Object.values(S).filter(x=>x.app===a.app).map(x=>({...x,owner:true,owner_name:'나'})),{id:'11111111-1111-4111-8111-111111111111',app:a.app,source_key:'received',title:NAMES[a.app],permission:'view',owner:false,owner_name:'최하은',updated_at:'2026-12-22T01:20:00Z'}];
 if(action==='ensure'){const x={id:crypto.randomUUID(),app:a.app,source_key:a.key,title:a.title,owner:true,permission:'owner',updated_at:'2026-12-23T02:00:00Z'};S[x.id]=x;M[x.id]=[];return x;}
 if(action==='grant'){const p=people.find(x=>x.id===a.user);M[a.id]=M[a.id].filter(x=>x.id!==a.user).concat({...p,permission:a.permission,enabled:true});}
 if(action==='members'||action==='grant')return M[a.id]||[];
 throw Error('예시 화면에서는 지원하지 않습니다.');}};
const perms=[['app.markdown.read','Write Studio 조회','app'],['app.markdown.write','Write Studio 편집','app'],['app.projects.read','Project Management 조회','app'],['app.projects.write','Project Management 편집','app'],['app.insight.read','Insight BI 조회','app'],['app.insight.write','Insight BI 편집','app'],['system.users.read','사용자 조회','system'],['system.users.manage','사용자 관리','system']].map(([code,name,scope])=>({code,name,scope}));
const rows={users:[['kim','kim@example.com','김도윤',['시스템 관리자']],['u2','jiho@example.com','박지호',['일반 사용자']],['u3','haeun@example.com','최하은',['일반 사용자']],['u4','minjae@example.com','정민재',[]]].map(([id,email,display_name,role_names],i)=>({id,email,display_name,role_names,role_ids:role_names.map(r=>r==='일반 사용자'?'r2':'r1'),enabled:i<3,last_sign_in_at:i<3?'2026-12-2'+(3-i)+'T00:1'+i+':00Z':null})),
 groups:[{id:'g1',name:'사업관리팀',description:'프로젝트 일정과 산출물 관리',member_ids:['u2','u3'],role_ids:['r2']},{id:'g2',name:'데이터분석팀',description:'Insight BI 대시보드 운영',member_ids:['u4'],role_ids:['r2']}],
 roles:[{id:'r1',code:'system_admin',name:'시스템 관리자',description:'모든 관리 권한',permissions:P,builtin:true},{id:'r2',code:'member',name:'일반 사용자',description:'세 앱 조회와 편집',permissions:P.slice(0,6),builtin:true},{id:'r3',code:'viewer_only',name:'조회 전용',description:'세 앱 조회만 허용',permissions:P.slice(0,3)}],permissions:perms,
 access:['login','session_restore','logout'].map((event,i)=>({id:'l'+i,created_at:'2026-12-23T0'+(3-i)+':12:00Z',email:'jiho@example.com',actor_id:'u2',event,user_agent:'Chrome · Windows'})),audit:[]};
window.PortalAdminAPI={read:async s=>s==='overview'?{users:4,enabledUsers:3,groups:2,roles:3,recentAccess:12}:({items:rows[s]||[],total:(rows[s]||[]).length}),change:async()=>{},invite:async()=>({ok:true}),logSettings:async()=>({retention_days:180,enabled:true,last_run:'2026-12-22T18:00:00Z'})};
document.querySelector('#account-name').textContent='kim@example.com';
document.querySelector('#auth-loading').hidden=true;document.querySelector('#workspace-shell').hidden=false;
for(const a of ['markdown','projects','insight'])localStorage.setItem('3hs-user:manual-sample:'+(a==='markdown'?'studio-storage-choice':'portal-storage-choice-'+a),'supabase');
import('./app.js');"""
DOC="""# 주간 운영 회의록

2026년 12월 4주차 운영 회의 내용입니다. **결정 사항**과 *할 일*을 구분해 정리했습니다.

> 다음 회의는 12월 30일 오전 10시입니다.

## 결정 사항

- 그룹웨어 전환 일정을 1월 둘째 주로 확정
- 장애 접수 창구를 서비스데스크로 통합

## 할 일

- [x] 전환 대상 목록 정리
- [ ] 사용자 안내문 작성
- [ ] 교육 일정 공지

## 담당 현황

| 업무 | 담당 | 마감일 | 상태 |
| --- | --- | --- | --- |
| 안내문 작성 | 박지호 | 12-28 | 진행 중 |
| 교육 자료 | 최하은 | 12-30 | 준비 |
| 전환 점검 | 정민재 | 01-08 | 준비 |
"""
FIELDS=[{'id':'title','name':'업무','type':'text'},{'id':'status','name':'상태','type':'select'},{'id':'owner','name':'담당자','type':'text'},{'id':'date','name':'시작일','type':'date'},{'id':'end','name':'종료일','type':'date'}]
ROWS=[{'id':'r%d'%i,'title':t,'status':s,'owner':o,'date':a,'end':b} for i,(t,s,o,a,b) in enumerate([('요구사항 정리','완료','박지호','2026-12-01','2026-12-04'),('화면 설계','완료','최하은','2026-12-07','2026-12-11'),('기능 개발','진행 중','정민재','2026-12-14','2026-12-24'),('사용자 시험','대기','박지호','2026-12-28','2026-12-30'),('교육과 전환','대기','최하은','2026-12-30','2026-12-31')])]
def widget(kind,value,text):return '<section data-studio-widget="%s" data-studio-data="%s"><p>%s</p></section>'%(kind,quote(json.dumps(value,ensure_ascii=False),safe=''),text)

def run(base,only,apps):
 errors=[];missed=[]
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=chromium_executable(),args=['--no-sandbox','--disable-dev-shm-usage','--lang=ko-KR'])
  c=b.new_context(viewport={'width':1360,'height':850},color_scheme='light',locale='ko-KR',timezone_id='Asia/Seoul',device_scale_factor=1.5)
  c.route('**/portal01/login.js*',lambda r:r.fulfill(content_type='application/javascript',body=LOGIN))
  c.set_default_timeout(10000);pg=c.new_page();pg.on('pageerror',lambda e:errors.append(str(e)))
  def shot(name,target=None,**kw):
   if only and name not in only:return
   (target or pg).screenshot(path=str(OUT/(name+'.jpg')),type='jpeg',quality=78,**kw);print('SAVED',name,flush=True)
  def step(name,fn,group):
   if group not in apps:return
   try:fn()
   except Exception as e:missed.append(name);print('MISSED',name,str(e).split('\n')[0][:300],flush=True)
  def frame(app):return next(f for f in pg.frames if '/apps/'+app+'/' in f.url)
  def app(name,ready):
   pg.goto(base+'/portal01/#'+name);fl=pg.frame_locator('iframe[src*="/apps/%s/"]'%name);fl.locator(ready).first.wait_for(timeout=20000);pg.wait_for_timeout(2500);return fl,frame(name)
  # Write Studio
  if 'markdown' in apps:f,fr=app('markdown','.block-editor-content');fr.wait_for_function('()=>!APP.loading&&ST.ready')
  def content(text,title=None):
   fr.evaluate("""([text,title])=>{closeBlockMenus();if(title)currentDoc().title=title;currentDoc().content=text;$('#editor').value=text;RICH.markdown=null;renderEditor();setView('preview');renderDocList();}""",[text,title]);pg.wait_for_timeout(700)
  def ws():
   for title in ['서비스 전환 계획','2027년 교육 일정','주간 운영 회의록']:
    f.get_by_role('button',name='＋ 새 문서').click();pg.wait_for_timeout(400);content(DOC if '회의록' in title else '# '+title+'\n\n작성 중입니다.',title)
   t=f.locator('#documentTitle, #docTitle').first
   if t.count():t.fill('주간 운영 회의록')
   pg.wait_for_timeout(2500);shot('ws-main')
  step('ws-main',ws,'markdown')
  def split():f.get_by_role('button',name='분할',exact=True).click();pg.wait_for_timeout(700);shot('ws-split');f.get_by_role('button',name='문서',exact=True).last.click()
  step('ws-split',split,'markdown')
  def slash():
   content('회의에서 나온 내용을 정리합니다.\n\n');fr.evaluate("RICH.editor.commands.focus('end')");pg.keyboard.press('Enter');pg.keyboard.type('/');pg.wait_for_timeout(600);shot('ws-slash');pg.keyboard.press('Escape')
  step('ws-slash',slash,'markdown')
  def db():
   content(widget('database',{'title':'전환 업무 목록','view':'table','fields':FIELDS,'rows':ROWS},'전환 업무 목록'));shot('ws-database')
   content(widget('database',{'title':'전환 업무 목록','view':'board','fields':FIELDS,'rows':ROWS,'groupBy':'status'},'전환 업무 목록'));shot('ws-board')
  step('ws-database',db,'markdown')
  def chart():
   content('[embed: node/sample]');w=f.locator('[data-studio-widget="portable-chart"]');w.get_by_role('button',name='데이터·이미지 편집').click();d=f.locator('dialog.studio-dialog')
   d.get_by_label('위젯 제목',exact=True).fill('월별 계획 대비 실적');d.get_by_label('데이터 (CSV·TSV 또는 JSON)',exact=True).fill('월,계획,실적\n9월,20,18\n10월,45,41\n11월,70,66\n12월,90,84');d.get_by_role('button',name='열 확인·데이터 읽기').click();pg.wait_for_timeout(400);shot('ws-widget-edit');d.get_by_role('button',name='적용',exact=True).click();pg.wait_for_timeout(600);shot('ws-widget')
  step('ws-widget',chart,'markdown')
  def share():
   content(DOC);f.locator('.portal-share-item-row .portal-share-button').first.click();d=f.locator('.portal-share-dialog');d.get_by_role('checkbox',name='박지호 선택').check();d.get_by_role('button',name='선택한 사용자에게 공유',exact=True).click();d.get_by_role('button',name='박지호 공유 해제').wait_for();pg.wait_for_timeout(400);shot('share');d.get_by_role('button',name='닫기',exact=True).click()
  step('share',share,'markdown')
  def storage():f.locator('#portal-cloud-open').click();pg.wait_for_timeout(1500);shot('storage');pg.keyboard.press('Escape')
  step('storage',storage,'markdown')
  # Project Management and the WBS window
  if 'projects' in apps:f,fr=app('projects','#btn-new')
  def register(v,keep):
   f.locator('#btn-new').click()
   for k,x in v.items():f.locator('#p-'+k).fill(x)
   if keep:shot('pm-register')
   with c.expect_page() as e:f.locator('#pm-ok').click()
   d=e.value;d.on('pageerror',lambda e:errors.append(str(e)));d.set_viewport_size({'width':1440,'height':900});d.locator('[data-view=status]').wait_for();d.wait_for_timeout(2500);return d
  def pm():
   register({'name':'사내 포털 유지관리','client':'한빛물산','start':'2026-01-05','end':'2026-12-31','pm':'이서연'},False).close()
   d=register({'name':'그룹웨어 고도화 구축','client':'가온테크','start':'2026-07-01','end':'2026-12-31','pm':'김도윤','pl':'이서연','members':'박지호, 최하은, 정민재','desc':'전자결재와 근태 기능 전환'},True)
   d.locator('input[type=date]').first.fill('2026-10-23');d.keyboard.press('Tab');d.wait_for_timeout(800)
   shot('wbs-status',d);g=d.locator('h2',has_text='WBS 간트 차트');g.evaluate('e=>e.scrollIntoView({block:"start"})');d.mouse.wheel(0,-110)
   if d.get_by_role('button',name='기준일로 이동').count():d.get_by_role('button',name='기준일로 이동').first.click()
   d.wait_for_timeout(700);shot('wbs-gantt',d)
   d.get_by_text('일정·진척 입력',exact=True).first.click();d.wait_for_timeout(600);shot('wbs-edit',d)
   d.locator('#btn-save').click();d.wait_for_timeout(600);shot('wbs-save',d);d.keyboard.press('Escape');d.wait_for_timeout(300)
   for view in ['baseline','excel','versions','compare']:
    d.evaluate('scrollTo(0,0)');d.locator(f'[data-view={view}]').first.click();d.wait_for_timeout(600);shot('wbs-'+view,d,clip={'x':0,'y':0,'width':1440,'height':{'excel':540,'baseline':660,'versions':700}.get(view,900)})
   d.close();pg.wait_for_timeout(1200);shot('pm-list')
  step('projects',pm,'projects')
  # Insight BI
  if 'insight' in apps:f,fr=app('insight','#createDashboard')
  def bi():
   f.locator('#createDashboard').click();pg.wait_for_timeout(700);shot('bi-create');d=f.locator('dialog[open]')
   if d.locator('input[type=text],input:not([type])').count():d.locator('input[type=text],input:not([type])').first.fill('월간 영업 현황')
   d.get_by_text('데이터를 조회하여 선택하세요').click();pg.wait_for_timeout(700);shot('bi-lookup');f.locator('dialog[open] tbody button').first.click();pg.wait_for_timeout(500)
   d.get_by_role('button',name='만들기',exact=True).click();pg.wait_for_timeout(2500);fr.add_style_tag(content='#toast,.toast{display:none!important}');shot('bi-board');f.locator('#board').evaluate('e=>e.scrollIntoView({block:"start"})');pg.wait_for_timeout(700);shot('bi-cards')
   if f.locator('#editDashboard').get_attribute('aria-pressed')!='true':f.locator('#editDashboard').click()
   f.locator('#openStudio').click();pg.wait_for_timeout(1200);shot('bi-studio');f.locator('#closeStudio').click()
   f.locator('#save').click();pg.wait_for_timeout(900)
   if f.locator('dialog[open] button.primary').count():f.locator('dialog[open] button.primary').last.click();pg.wait_for_timeout(700)
   f.locator('nav button[data-page=data]').click();pg.wait_for_timeout(1000);shot('bi-data')
   with c.expect_page() as e:f.locator('#catalogRows button').first.click()
   w=e.value;w.set_viewport_size({'width':1360,'height':850});w.wait_for_timeout(2500);shot('bi-detail',w);w.close()
   f.locator('nav button[data-page=dashboards]').click();pg.wait_for_timeout(1000);shot('bi-list')
   f.locator('nav button[data-page=settings]').click();pg.wait_for_timeout(1000);shot('bi-settings')
  step('insight',bi,'insight')
  # Portal home and administration last, so the summaries are filled
  def home():
   if len(apps)==1:pg.goto(base+'/portal01/#home')
   pg.evaluate("location.hash='#home'");pg.wait_for_timeout(1500);shot('home')
  step('home',home,'portal')
  def admin():
   pg.locator('#sidebar-system a,#sidebar-system button').first.click();pg.locator('[data-admin-section=users]').click();pg.wait_for_timeout(700);shot('admin-users');pg.locator('[data-admin-section=roles]').click();pg.wait_for_timeout(500);shot('admin-roles');pg.locator('[data-admin-section=access]').click();pg.wait_for_timeout(500);shot('admin-logs')
  step('admin',admin,'portal')
  b.close()
 if errors:print('PAGE ERRORS',errors[:5])
 if missed or errors:raise SystemExit('Capture incomplete: '+', '.join(missed))

if __name__=='__main__':
 a=argparse.ArgumentParser(description=__doc__);a.add_argument('--only',default='',help='screenshot names to save');a.add_argument('--apps',default='markdown,projects,insight,portal');o=a.parse_args();OUT.mkdir(parents=True,exist_ok=True)
 with ThreadingHTTPServer(('127.0.0.1',0),StudioHandler) as server:
  server.handle_error=lambda *x:None
  Thread(target=server.serve_forever,daemon=True).start()
  try:run('http://127.0.0.1:'+str(server.server_port),set(filter(None,o.only.split(','))),o.apps.split(','))
  finally:server.shutdown()
