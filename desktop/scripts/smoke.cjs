'use strict';
// Test entry point only; excluded from packaged files. No real accounts or data.
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path');
require('../src/main.cjs');
const timeout=setTimeout(()=>{console.error('Desktop smoke timeout');app.exit(1);},45000);
app.whenReady().then(async()=>{
 try{
  const win=BrowserWindow.getAllWindows()[0];
  if(!win)throw new Error('Application window was not created');
  const wc=win.webContents;
  if(wc.isLoading())await new Promise((resolve,reject)=>{wc.once('did-finish-load',resolve);wc.once('did-fail-load',(_e,code,text)=>reject(Error(code+': '+text)));});
  const result=await wc.executeJavaScript(`(async()=>{
    const delay=()=>new Promise(r=>setTimeout(r,100));
    for(let i=0;i<150 && document.querySelector('#login-panel').hidden;i++)await delay();
    const paths=['/portal01/modules.json','/portal01/apps/markdown/','/portal01/apps/projects/','/portal01/apps/insight/','/portal01/manual.js','/portal01/manual.css','/portal01/manual-content.json','/portal01/apps/markdown/portable-widgets.js','/portal01/apps/markdown/portable-widgets.css'];
    const responses=await Promise.all(paths.map(async p=>{const r=await fetch(p);return {path:p,status:r.status,size:(await r.text()).length}}));
    const missing=await fetch('/portal01/does-not-exist');
    const prefs=await (async()=>{localStorage.setItem('desktop-smoke','ok');const stored=localStorage.getItem('desktop-smoke');localStorage.removeItem('desktop-smoke');return stored})();
    return {url:location.href,origin:location.origin,login:!document.querySelector('#login-panel').hidden,authenticated:window.__portalAuthenticated===true,responses,missing:missing.status,storage:prefs,node:typeof require};
  })()`);
  const preferences=wc.getLastWebPreferences();
  if(!result.login||result.authenticated||result.node!=='undefined'||result.storage!=='ok'||result.missing!==404||result.responses.some(r=>r.status!==200||r.size<20))throw Error(JSON.stringify(result));
  if(!preferences.sandbox||!preferences.contextIsolation||preferences.nodeIntegration||!preferences.webSecurity)throw Error('Unsafe renderer configuration');
  // Read-only manual fixture: render and search without authenticating a real user.
  const manual=await wc.executeJavaScript(`(async()=>{
    const root=document.querySelector('#manual-view');root.hidden=false;
    location.hash='#manual/pm-excel';await window.PortalManual.open();
    const title=root.querySelector('#manual-article h1')?.textContent;
    const input=root.querySelector('#manual-search');input.value='조건부 서식';input.dispatchEvent(new Event('input'));
    const found=!!root.querySelector('#manual-list a[href="#manual/pm-excel"]');
    const above=!!(document.querySelector('.sidebar-manual').compareDocumentPosition(document.querySelector('#sidebar-system')) & Node.DOCUMENT_POSITION_FOLLOWING);
    root.hidden=true;return {title,found,above};
  })()`);
  if(manual.title!=='WBS Excel 업로드·다운로드'||!manual.found||!manual.above)throw Error('Manual fixture failed: '+JSON.stringify(manual));
  console.log('PASS Electron manual assets, article rendering, search and menu order fixture');
  // Exercise the shared outline resizer using native Electron mouse input.
  // This isolated UI fixture does not authenticate or open real documents.
  const handle=await wc.executeJavaScript(`(()=>{
    localStorage.removeItem('3hs-sidebar-width:desktop-test-outline');
    const style=document.createElement('style');style.textContent='#outlinePane{position:fixed;right:0;top:60px;bottom:60px;width:166px;background:white}';document.head.append(style);
    const pane=document.createElement('aside');pane.id='outlinePane';document.body.append(pane);
    window.PortalSidebarResize(pane,{id:'desktop-test-outline',storage:localStorage,edge:'left',widthProperty:'--portal-outline-width',customClass:'portal-outline-custom-width',label:'ON THIS PAGE 폭 조절',minimum:135,maximum:480});
    const r=document.querySelector('[aria-controls="outlinePane"]').getBoundingClientRect();return {x:Math.round(r.x+4),y:Math.round(r.y+80)};
  })()`);
  const pause=()=>new Promise(resolve=>setTimeout(resolve,100));
  win.show();win.focus();wc.focus();await pause();
  wc.sendInputEvent({type:'mouseMove',...handle});await pause();
  wc.sendInputEvent({type:'mouseDown',...handle,button:'left',clickCount:1});await pause();
  wc.sendInputEvent({type:'mouseMove',x:handle.x-60,y:handle.y,movementX:-60,movementY:0,button:'left',modifiers:['leftButtonDown']});await pause();
  wc.sendInputEvent({type:'mouseUp',x:handle.x-60,y:handle.y,button:'left',clickCount:1});await pause();
  const outline=await wc.executeJavaScript(`(()=>{const width=document.querySelector('#outlinePane').getBoundingClientRect().width,saved=localStorage.getItem('3hs-sidebar-width:desktop-test-outline');localStorage.removeItem('3hs-sidebar-width:desktop-test-outline');return {width,saved}})()`);
  if(outline.width!==226||outline.saved!=='226')throw Error('Native outline drag failed: '+JSON.stringify(outline));
  console.log('PASS native Electron outline drag and width persistence');
  const report={...result,outline,manual,platform:process.platform,arch:process.arch,electron:process.versions.electron,sandbox:preferences.sandbox,scope:'Login shell, local assets, storage and read-only manual fixture; authenticated editing and native file workflows require further validation.'};
  const output=path.resolve(__dirname,'../smoke-report.json');await fs.writeFile(output,JSON.stringify(report,null,2));
  console.log('PASS desktop protocol, login guard, app assets, storage and renderer isolation');clearTimeout(timeout);app.exit(0);
 }catch(error){console.error(error);clearTimeout(timeout);app.exit(1);}
}).catch(error=>{console.error(error);clearTimeout(timeout);app.exit(1);});
