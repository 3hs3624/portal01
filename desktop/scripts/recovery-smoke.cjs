'use strict';
// E02 test entry point only; excluded from packaged files. Fixture data and a fixture account id, no real users.
// Phase "restore": a brand-new desktop profile (empty userData) restores recovery files made elsewhere through the real storage dialog.
// Phase "reopen": the same profile is launched again and the restored work must still be there (app restart).
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path');
require('../src/main.cjs');
const profile=process.env.PORTAL01_RECOVERY_PROFILE,phase=process.env.PORTAL01_RECOVERY_PHASE||'restore',packages=process.env.PORTAL01_RECOVERY_PACKAGES;
if(!profile||!packages){console.error('PORTAL01_RECOVERY_PROFILE and PORTAL01_RECOVERY_PACKAGES are required');process.exit(2);}
app.setPath('userData',profile);
const USER='desktop-recovery-fixture-user';
const timeout=setTimeout(()=>{console.error('Desktop recovery smoke timeout');app.exit(1);},90000);
// Same semantic views as tests/write_studio_recovery.py and tests/pm_bi_recovery.py.
const semantic={
 markdown:'w=>({documents:w.documents.map(d=>[d.id,d.title,d.content,d.folderId||"",d.createdAt,d.updatedAt]).sort(),folders:(w.folders||[]).map(f=>[f.id,f.name,f.parentId||""]).sort()})',
 insight:'w=>({dashboards:w.dashboards.map(d=>[d.id,d.name,d.dataSource.id,JSON.stringify(d.board)]).sort(),sources:[...w.sources,...w.detached].map(s=>[s.id,s.name,JSON.stringify(s.sheets)]).sort()})'
};
const capture={markdown:'captureWorkspace()',insight:'captureWorkspace()'};
const ready={markdown:'()=>typeof APP!=="undefined"&&!APP.loading&&document.querySelector(".block-editor-content")',insight:'()=>typeof storageState!=="undefined"&&storageState.ready'};
app.whenReady().then(async()=>{
 try{
  const win=BrowserWindow.getAllWindows()[0];if(!win)throw Error('Application window was not created');
  const wc=win.webContents;if(wc.isLoading())await new Promise((resolve,reject)=>{wc.once('did-finish-load',resolve);wc.once('did-fail-load',(_e,code,text)=>reject(Error(code+': '+text)));});
  const input=JSON.parse(await fs.readFile(packages,'utf8')),report={phase,platform:process.platform,arch:process.arch,electron:process.versions.electron,apps:{}};
  for(const appId of Object.keys(input)){
   const {text,expected}=input[appId];
   // Fixture session: the shell's real login is not used; only the parent flags the apps check are set, as in the browser fixtures.
   await wc.executeJavaScript(`(()=>{window.__portalAuthenticated=true;window.PortalUserId=${JSON.stringify(USER)};document.querySelector('#desktop-recovery-frame')?.remove();const f=document.createElement('iframe');f.id='desktop-recovery-frame';f.src='/portal01/apps/${appId}/';f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:99999;background:#fff';document.body.append(f);})()`);
   let frame;for(let i=0;i<300&&!frame;i++){frame=wc.mainFrame.framesInSubtree.find(f=>f!==wc.mainFrame&&f.url.includes('/portal01/apps/'+appId+'/'));if(!frame)await new Promise(r=>setTimeout(r,100));}
   if(!frame)throw Error(appId+' frame did not load');
   // Runs inside the app frame (its own globals); WebFrameMain.executeJavaScript is not subject to the page CSP.
   const result=await frame.executeJavaScript(`(async()=>{
    const wait=async(fn,ms=30000)=>{const end=Date.now()+ms;for(;;){try{const v=await fn();if(v)return v;}catch{}if(Date.now()>end)throw Error('timeout waiting: '+fn);await new Promise(r=>setTimeout(r,100));}};
    await wait(${ready[appId]});
    const view=${semantic[appId]},expected=${JSON.stringify(expected)},same=x=>JSON.stringify(view(x))===JSON.stringify(expected),capture=()=>${capture[appId]};
    const before=capture();
    if(${JSON.stringify(phase)}==='reopen')return {restored:same(before),fresh:false};
    if(same(before))throw Error('profile is not fresh');
    const started=performance.now();
    document.querySelector('#portal-cloud-open').click();const dialog=await wait(()=>document.querySelector('.studio-storage-dialog[open]'));
    const byText=t=>[...dialog.querySelectorAll('button')].find(b=>b.textContent===t&&!b.disabled);
    (await wait(()=>byText('백업·복구 목록'))).click();
    const restoreInput=(await wait(()=>byText('복구본에서 복원'))).nextElementSibling;
    // The desktop preview denies folder write permission, so folder auto backup must be shown as unsupported, not as a usable picker.
    const autoSec=await wait(()=>dialog.querySelector('.studio-storage-recovery-auto'));
    if(autoSec.dataset.recoveryAuto!=='unsupported'||[...autoSec.querySelectorAll('button')].length||!autoSec.textContent.includes('설치형 미리보기'))throw Error('desktop auto backup is not marked unsupported: '+autoSec.dataset.recoveryAuto);
    const choose=(name,body)=>{const dt=new DataTransfer();dt.items.add(new File([body],name,{type:'application/json'}));restoreInput.files=dt.files;restoreInput.dispatchEvent(new Event('change'));};
    const status=()=>dialog.querySelector('.portal-cloud-status')?.textContent||'';
    // A tampered file is refused before anything changes.
    const bad=JSON.parse(${JSON.stringify(text)});bad.createdAt='2000-01-01T00:00:00.000Z';choose('tampered.json',JSON.stringify(bad));
    await wait(()=>status().includes('무결성 불일치'));
    if(JSON.stringify(view(capture()))!==JSON.stringify(view(before)))throw Error('tampered file changed work');
    choose('fixture-recovery.json',${JSON.stringify(text)});await wait(()=>status().includes('복구본 검사 통과'));
    (await wait(()=>dialog.querySelector('[data-storage-action=apply]'))).click();await wait(()=>status().includes('불러오기 완료'));
    const ms=Math.round(performance.now()-started);dialog.close();
    // Wait for the browser working copy to be written so a restart reads the restored work.
    await new Promise(r=>setTimeout(r,1500));
    return {restored:same(capture()),fresh:true,ms};
   })()`);
   if(!result.restored)throw Error(appId+' '+phase+' failed: '+JSON.stringify(result));
   report.apps[appId]=result;
   console.log('PASS desktop '+phase+' '+appId+(result.ms!=null?' in '+result.ms+'ms':'')+(phase==='restore'?' (fresh profile, tampered file refused, folder auto backup shown as unsupported)':' (restored work kept after app restart)'));
  }
  await fs.writeFile(path.resolve(__dirname,'../recovery-report-'+phase+'.json'),JSON.stringify({...report,scope:'Fixture account and data in a fresh Electron userData profile; real login, native file dialogs and automatic folder backup are not covered.'},null,2));
  clearTimeout(timeout);app.exit(0);
 }catch(error){console.error(error);clearTimeout(timeout);app.exit(1);}
}).catch(error=>{console.error(error);clearTimeout(timeout);app.exit(1);});
