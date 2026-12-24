'use strict';
// E04 test entry point only; excluded from packaged files. Fixture account id and fixture project, no real users or data.
// Checks the desktop window policy with the real app code: the PM WBS dashboard window (window.open('', 'wbs_<id>') + document.write),
// the shell "별도 창" button (about:blank, then the app address), and that other windows and outside addresses stay blocked.
const electron=require('electron');
const {app,BrowserWindow,dialog,shell}=electron;
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
// http(s) links go to the OS browser; record them instead of launching one on the test machine.
const external=[];shell.openExternal=async url=>{external.push(url);};
require('../src/main.cjs');
app.setPath('userData',require('node:fs').mkdtempSync(path.join(os.tmpdir(),'portal01-window-profile-')));
const USER='desktop-window-fixture-user';
const timeout=setTimeout(()=>{console.error('Desktop window smoke timeout');app.exit(1);},90000);
const wait=async(fn,ms=30000)=>{const end=Date.now()+ms;for(;;){const v=await fn();if(v)return v;if(Date.now()>end)throw Error('timeout waiting: '+fn);await new Promise(r=>setTimeout(r,100));}};
const others=main=>BrowserWindow.getAllWindows().filter(w=>w!==main);
app.whenReady().then(async()=>{
 try{
  const win=BrowserWindow.getAllWindows()[0];if(!win)throw Error('Application window was not created');
  const wc=win.webContents;if(wc.isLoading())await new Promise((resolve,reject)=>{wc.once('did-finish-load',resolve);wc.once('did-fail-load',(_e,code,text)=>reject(Error(code+': '+text)));});
  // Fixture session: only the parent flags the apps check are set, as in the browser fixtures and the E02 recovery smoke.
  await wc.executeJavaScript(`(()=>{window.__portalAuthenticated=true;window.PortalUserId=${JSON.stringify(USER)};const f=document.createElement('iframe');f.id='desktop-window-frame';f.src='/portal01/apps/projects/';f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:99999;background:#fff';document.body.append(f);})()`);
  const frame=await wait(()=>wc.mainFrame.framesInSubtree.find(f=>f!==wc.mainFrame&&f.url.includes('/portal01/apps/projects/')));
  // The PM list script is private (IIFE), so the fixture drives it only through its buttons and form fields.
  await frame.executeJavaScript(`new Promise((resolve,reject)=>{const end=Date.now()+30000;(function check(){if(document.querySelector('.portal-app-external')&&document.body.innerText.includes('등록된 프로젝트가 없습니다'))return resolve(true);if(Date.now()>end)return reject(Error('PM not ready'));setTimeout(check,100);})();})`);

  // 1. PM project registration opens the WBS dashboard window and fills it (user gesture, as a click).
  await frame.executeJavaScript(`(()=>{document.querySelector('#btn-new').click();const set=(k,v)=>{document.querySelector('#p-'+k).value=v};set('name','데스크톱 창 시험');set('client','시험 기관');set('start','2026-01-01');set('end','2026-12-31');document.querySelector('#pm-ok').click();})()`,true);
  const dash=await wait(()=>others(win).find(w=>!w.isDestroyed()));
  const dashState=await wait(async()=>{try{return await dash.webContents.executeJavaScript(`(()=>{const ok=!!document.getElementById('app-markup')&&document.title!=='불러오는 중…';return ok?{origin:location.origin,href:location.href,name:window.name,title:document.title,hasOpener:!!window.opener}:null})()`);}catch{return null;}});
  if(dashState.origin!=='portal01://workspace'||!dashState.name.startsWith('wbs_')||!dashState.hasOpener)throw Error('WBS dashboard window failed: '+JSON.stringify(dashState));
  const dashPrefs=dash.webContents.getLastWebPreferences();
  if(!dashPrefs.sandbox||!dashPrefs.contextIsolation||dashPrefs.nodeIntegration||!dashPrefs.webSecurity)throw Error('Unsafe dashboard window configuration');
  // A second click on the same project focuses the open window instead of opening another one.
  const id=dashState.name.slice(4);
  await frame.executeJavaScript(`document.querySelector('[data-open="'+${JSON.stringify(id)}+'"]').click()`,true);await new Promise(r=>setTimeout(r,500));
  if(others(win).length!==1)throw Error('Second open created another window');
  // The dashboard window itself cannot open unrelated windows or leave the app origin.
  const blocked=await dash.webContents.executeJavaScript(`(()=>({named:!!window.open('','other_name'),app:!!window.open('/portal01/apps/markdown/','_blank'),file:!!window.open('file:///etc/hosts','_blank')}))()`,true);
  if(blocked.named||blocked.app||blocked.file)throw Error('Dashboard window opened a blocked window: '+JSON.stringify(blocked));
  console.log('PASS desktop PM WBS dashboard window: opened, filled, reused on second open, sandboxed, further windows blocked');
  dash.close();await wait(()=>others(win).length===0);

  // 2. Shell "별도 창" button: about:blank first, then the app address with appWindow=projects.
  await frame.executeJavaScript(`document.querySelector('.portal-app-external').click()`,true);
  const sep=await wait(()=>others(win).find(w=>!w.isDestroyed()&&w.webContents.getURL().includes('appWindow=projects')));
  const sepURL=new URL(sep.webContents.getURL());
  if(sepURL.protocol!=='portal01:'||sepURL.host!=='workspace'||sepURL.pathname!=='/portal01/'||sepURL.hash!=='#projects')throw Error('Separate window address: '+sepURL.href);
  const sepState=await sep.webContents.executeJavaScript('({opener:window.opener===null,login:!!document.querySelector("#login-panel")})');
  if(!sepState.opener||!sepState.login)throw Error('Separate window state: '+JSON.stringify(sepState));
  console.log('PASS desktop shell "별도 창": opens the app address in its own window without an opener and shows the shell login');
  sep.close();await wait(()=>others(win).length===0);

  // 3. Outside addresses: http(s) goes to the OS browser, other schemes and arbitrary app pages are refused in the app.
  const tried=await frame.executeJavaScript(`(()=>({https:!!window.open('https://example.com/e04','_blank','noopener'),mail:!!window.open('mailto:a@example.com','_blank'),page:!!window.open('/portal01/apps/insight/','_blank'),named:!!window.open('about:blank','evil')}))()`,true);
  await new Promise(r=>setTimeout(r,300));
  if(Object.values(tried).some(Boolean)||others(win).length||external.length!==1||external[0]!=='https://example.com/e04')throw Error('Outside window policy: '+JSON.stringify({tried,external,windows:others(win).length}));
  console.log('PASS desktop outside links: https handed to the OS browser, mailto/app pages/other names refused');
  // 4. Unsaved changes: closing asks first. "계속 편집" keeps the window, "저장하지 않고 닫기" closes it.
  await frame.executeJavaScript(`document.querySelector('[data-open="'+${JSON.stringify(id)}+'"]').click()`,true);
  const edited=await wait(()=>others(win).find(w=>!w.isDestroyed()));
  await wait(async()=>{try{return await edited.webContents.executeJavaScript(`!!document.getElementById('app-markup')&&document.title!=='불러오는 중…'`);}catch{return false;}});
  await edited.webContents.executeJavaScript(`window.addEventListener('beforeunload',e=>{e.preventDefault();e.returnValue=''})`,true);
  const asked=[];let answer=0;dialog.showMessageBoxSync=(...args)=>{asked.push(args.at(-1).message);return answer;};
  edited.close();await wait(()=>asked.length===1);await new Promise(r=>setTimeout(r,300));
  if(edited.isDestroyed())throw Error('Window closed although the person chose to keep editing');
  answer=1;edited.close();await wait(()=>others(win).length===0);
  if(asked.length!==2||!asked[0].includes('저장되지 않은 변경'))throw Error('Unsaved close prompt: '+JSON.stringify(asked));
  console.log('PASS desktop unsaved close: asks before closing, keeps editing or closes as chosen');
  await fs.writeFile(path.resolve(__dirname,'../window-report.json'),JSON.stringify({platform:process.platform,arch:process.arch,electron:process.versions.electron,dashboard:dashState,separate:sepURL.href,external,scope:'Fixture account and project in a fresh profile; real login and native folder dialogs are not covered.'},null,2));
  clearTimeout(timeout);app.exit(0);
 }catch(error){console.error(error);clearTimeout(timeout);app.exit(1);}
}).catch(error=>{console.error(error);clearTimeout(timeout);app.exit(1);});
