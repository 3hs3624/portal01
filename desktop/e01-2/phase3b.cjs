// Phase 3b: Insight data detail window (D6), download file name (D7), folder picker end-to-end with xdotool (C7).
const fs=require('fs');const path=require('path');const {execSync}=require('child_process');
const {launch,record,shot,OUT}=require('./lib.cjs');
const step=async(id,fn)=>{try{await fn()}catch(e){record(id,'오류(하네스)',String(e.message||e).split('\n')[0])}};
(async()=>{
 const {app,page,errors}=await launch();
 page.on('dialog',d=>{console.log('dialog',d.type(),d.message());d.dismiss().catch(()=>{})});
 await app.evaluate(({session},dir)=>{session.defaultSession.on('will-download',(_e,item)=>{globalThis.__downloads=(globalThis.__downloads||[]).concat({name:item.getFilename(),url:item.getURL().slice(0,40),mime:item.getMimeType()});item.setSavePath(dir+'/dl-'+Date.now())})},OUT);
 const windows=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().map(w=>w.webContents.getURL()));
 await page.waitForFunction(()=>window.__portalAuthenticated===true,null,{timeout:20000});await page.waitForTimeout(1500);
 await step('D6',async()=>{
  await page.locator('#sidebar a[href$="#insight"]').first().click();
  const f=page.frameLocator('#frames iframe[src*="insight"]');await f.getByText('데이터 탐색').first().click();await page.waitForTimeout(1500);
  await shot(page,'D6-catalog');
  const b=await windows();const opened=app.waitForEvent('window',{timeout:8000}).catch(()=>null);
  await f.locator('.catalog-row-actions button').first().click({timeout:8000});
  const w=await opened;const a=await windows();let rows=0;
  if(w){await w.waitForLoadState();await w.waitForTimeout(3000);await w.screenshot({path:path.join(OUT,'D6-detail.png')});rows=await w.locator('table tr').count().catch(()=>0)}
  record('D6',w&&rows>1?'통과':(w?'확인 필요':'실패'),'상세 창 열림 '+!!w+', 창 수 '+b.length+'→'+a.length+', 상세 표 행 '+rows);
  if(w)await w.close();
 });
 await step('D7-파일명',async()=>{
  await page.locator('#sidebar a[href$="#projects"]').first().click();
  const f=page.frameLocator('#frames iframe[src*="projects"]');await f.locator('#btn-xlsx').waitFor();await page.waitForTimeout(1000);
  await f.locator('#btn-xlsx').click();await page.waitForTimeout(3000);
  // control: a blob download with a Korean name from the top-level shell page
  await page.evaluate(()=>{const u=URL.createObjectURL(new Blob(['x'],{type:'text/plain'}));const a=document.createElement('a');a.href=u;a.download='대조군_파일.txt';document.body.append(a);a.click();a.remove()});
  await page.waitForTimeout(2000);
  const dl=await app.evaluate(()=>globalThis.__downloads||[]);
  record('D7-파일명',dl[0]&&/\.xlsx$/.test(dl[0].name)?'통과':'실패','PM 목록 엑셀 → 제안 파일명 '+JSON.stringify(dl[0]?.name)+' (앱 지정 이름 "프로젝트목록_YYYYMMDD.xlsx"), 대조군(셸 페이지) → '+JSON.stringify(dl[1]?.name),{downloads:dl});
 });
 await step('C7',async()=>{
  const target='/tmp/e012-folder';fs.mkdirSync(target,{recursive:true});
  await page.locator('#sidebar a[href$="#markdown"]').first().click();await page.waitForTimeout(2000);
  const fr=page.frames().find(x=>x.url().includes('/apps/markdown/'));
  const result=fr.evaluate(async()=>{const b=document.createElement('button');b.id='e012-folder';document.body.append(b);
   return await new Promise(res=>{b.onclick=async()=>{try{const info=await PortalFolderStorage.connect('local','E01-2 폴더');res({state:'connected',info})}catch(e){res({state:'error',message:e.message,name:e.name})}};b.click()})});
  await page.waitForTimeout(2500);execSync('import -window root '+path.join(OUT,'C7-picker.png'));
  execSync('xdotool key ctrl+l && sleep 0.5 && xdotool type --delay 30 "'+target+'" && sleep 1 && xdotool mousemove 1074 797 click 1');
  const r=await Promise.race([result,new Promise(r=>setTimeout(()=>r({state:'no answer in 10s'}),10000))]);
  await shot(page,'C7-after');
  const files=fs.readdirSync(target);
  record('C7',r.state==='connected'?'통과':(r.name==='AbortError'?'차단(알려진 제한)':'실패'),'폴더 선택 대화상자에서 '+target+' 선택(C7-picker). 결과 '+JSON.stringify(r).slice(0,220)+(r.name==='AbortError'?'. 앱 권한 정책이 fileSystem 권한을 거부한 것이며, 화면 문구는 storage-flow.js 규칙상 "폴더 선택을 취소했습니다."로 표시되어 원인과 다름':'')+'. 폴더 안 파일 '+JSON.stringify(files));
 });
 console.log('errors',errors.filter(e=>!e.includes('404')));
 await Promise.race([app.close(),new Promise(r=>setTimeout(r,8000))]);process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
