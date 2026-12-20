'use strict';
// E04 test entry point only (Linux + X11 with xdotool); excluded from packaged files. Fixture account id and fixture
// document, no real users or data. Picks a real folder in the OS (GTK) folder dialog from the Write Studio storage
// screen, turns on folder auto backup, and checks that the recovery file was written to that folder on disk.
// Usage: xvfb-run -a npx electron [--no-sandbox] scripts/folder-smoke.cjs   (needs xdotool)
const {app,BrowserWindow}=require('electron');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
require('../src/main.cjs');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'portal01-folder-')),profile=path.join(temp,'profile'),target=path.join(temp,'backup-target');
fs.mkdirSync(profile);fs.mkdirSync(target);
app.setPath('userData',profile);
const USER='desktop-folder-fixture-user';
const done=code=>{try{fs.rmSync(temp,{recursive:true,force:true});}catch{}app.exit(code);};
const timeout=setTimeout(()=>{console.error('Desktop folder smoke timeout');done(1);},120000);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const xdo=(...args)=>execFileSync('xdotool',args,{encoding:'utf8'}).trim();
// Answer the GTK folder dialog: type the folder in the location bar, then press the dialog's Open button.
async function pickFolder(folder){
 let id='';for(let i=0;i<100&&!id;i++){try{id=xdo('search','--onlyvisible','--name','save changes').split('\n')[0];}catch{}if(!id)await sleep(200);}
 if(!id)throw Error('OS folder dialog did not appear');
 // No window manager under Xvfb: focus the dialog directly instead of activating it.
 try{xdo('windowfocus','--sync',id);}catch{}await sleep(300);
 xdo('key','ctrl+l');await sleep(300);xdo('type','--delay','20',folder+'/');await sleep(500);
 const geo=Object.fromEntries(xdo('getwindowgeometry','--shell',id).split('\n').map(l=>l.split('=')));
 // Open is the bottom-right button of the dialog.
 xdo('mousemove',String(Number(geo.X)+Number(geo.WIDTH)-50),String(Number(geo.Y)+Number(geo.HEIGHT)-24),'click','1');
 for(let i=0;i<50;i++){try{xdo('search','--onlyvisible','--name','save changes');}catch{return;}await sleep(200);}
 throw Error('OS folder dialog did not close');
}
app.whenReady().then(async()=>{
 try{
  const win=BrowserWindow.getAllWindows()[0];if(!win)throw Error('Application window was not created');
  const wc=win.webContents;if(wc.isLoading())await new Promise((resolve,reject)=>{wc.once('did-finish-load',resolve);wc.once('did-fail-load',(_e,code,text)=>reject(Error(code+': '+text)));});
  win.show();win.focus();
  // Fixture session: only the parent flags the apps check are set, as in the E02 recovery smoke.
  await wc.executeJavaScript(`(()=>{window.__portalAuthenticated=true;window.PortalUserId=${JSON.stringify(USER)};const f=document.createElement('iframe');f.src='/portal01/apps/markdown/';f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:99999;background:#fff';document.body.append(f);})()`);
  let frame;for(let i=0;i<300&&!frame;i++){frame=wc.mainFrame.framesInSubtree.find(f=>f!==wc.mainFrame&&f.url.includes('/portal01/apps/markdown/'));if(!frame)await sleep(100);}
  if(!frame)throw Error('Write Studio frame did not load');
  const helpers=`const wait=async(fn,ms=30000)=>{const end=Date.now()+ms;for(;;){try{const v=await fn();if(v)return v;}catch{}if(Date.now()>end)throw Error('timeout waiting: '+fn);await new Promise(r=>setTimeout(r,100));}};
   const dialog=()=>document.querySelector('.studio-storage-dialog[open]'),byText=t=>[...(dialog()?.querySelectorAll('button')||[])].find(b=>b.textContent===t&&!b.disabled),status=()=>dialog()?.querySelector('.portal-cloud-status')?.textContent||'';`;
  const before=await frame.executeJavaScript(`(async()=>{${helpers}
   await wait(()=>typeof APP!=="undefined"&&!APP.loading&&document.querySelector(".block-editor-content"));
   document.querySelector('#portal-cloud-open').click();await wait(dialog);(await wait(()=>byText('백업·복구 목록'))).click();
   const sec=await wait(()=>dialog().querySelector('.studio-storage-recovery-auto'));
   return {state:sec.dataset.recoveryAuto,pick:!!byText('백업 폴더 선택')};})()`);
  if(before.state!=='off'||!before.pick)throw Error('Desktop folder auto backup is not offered: '+JSON.stringify(before));
  // The click must carry a user gesture for showDirectoryPicker; the picker opens and waits for the OS dialog.
  await frame.executeJavaScript(`(()=>{${helpers}byText('백업 폴더 선택').click();})()`,true);
  await pickFolder(target);
  const result=await frame.executeJavaScript(`(async()=>{${helpers}
   await wait(()=>status().includes('자동 백업 폴더를'));const chosen=status();
   (await wait(()=>byText('자동 백업 켜기'))).click();await wait(()=>status().includes('자동 백업을 켰습니다')||status().includes('실패'));
   return {chosen,enabled:status(),state:dialog().querySelector('.studio-storage-recovery-auto').dataset.recoveryAuto};})()`,true);
  if(!result.enabled.includes('자동 백업을 켰습니다')||result.state!=='on')throw Error('Auto backup failed: '+JSON.stringify(result));
  const files=fs.readdirSync(target).filter(n=>n.endsWith('.json'));
  if(files.length!==1)throw Error('Expected one recovery file in the picked folder: '+JSON.stringify(files));
  const pkg=JSON.parse(fs.readFileSync(path.join(target,files[0]),'utf8'));
  if(pkg.app!=='markdown')throw Error('Unexpected recovery file: '+JSON.stringify(Object.keys(pkg)));
  console.log('PASS desktop folder auto backup: OS folder dialog picked, write permission granted, '+files[0]+' written and verified');
  clearTimeout(timeout);done(0);
 }catch(error){console.error(error);clearTimeout(timeout);done(1);}
}).catch(error=>{console.error(error);clearTimeout(timeout);done(1);});
